import { NextRequest } from 'next/server';
import { z } from 'zod';
import { sql } from '@/lib/db';
import { fail, ok, errorResponse } from '@/lib/http';
import { requireRoles, requireStepUp } from '@/lib/auth/adminGuard';
import { enqueueNotification } from '@/lib/orders/notify';

// Whitelist — the ONLY fields an admin can change. No role fields, no secrets.
const Body = z.object({
  totpCode: z.string().regex(/^\d{6}$/, 'Enter your 6-digit authenticator code'),
  esewaNumber: z.string().trim().max(30).nullable().optional(),
  esewaQrAssetUrl: z.string().url().max(500).nullable().optional(),
  adminPhoneE164: z.string().trim().min(10).max(16).optional(),
  localHetaudaFeeNpr: z.number().int().min(0).max(10000).optional(),
  outsideValleyFeeNpr: z.number().int().min(0).max(10000).optional(),
  freeDeliveryThresholdNpr: z.number().int().positive().max(100000).nullable().optional(),
  codMaxPendingPerPhone: z.number().int().min(0).max(10).optional(),
});

/**
 * Store settings update — REQUIRES TOTP step-up (admin only).
 * Every changed field is audited (old→new) and an outbox alert is enqueued.
 */
export async function POST(req: NextRequest) {
  try {
    const guard = await requireRoles(req, ['admin']);
    if ('error' in guard) return guard.error;
    const admin = guard.user;

    const parsed = Body.safeParse(await req.json());
    if (!parsed.success) return fail(400, 'Check the settings values.');
    const { totpCode, ...changes } = parsed.data;

    const stepUp = await requireStepUp(admin, totpCode);
    if ('error' in stepUp) return stepUp.error;

    const fieldMap: Record<string, { col: string; val: unknown }> = {
      esewaNumber: { col: 'esewa_number', val: changes.esewaNumber },
      esewaQrAssetUrl: { col: 'esewa_qr_asset_url', val: changes.esewaQrAssetUrl },
      adminPhoneE164: { col: 'admin_phone_e164', val: changes.adminPhoneE164 },
      localHetaudaFeeNpr: { col: 'local_hetauda_fee_npr', val: changes.localHetaudaFeeNpr },
      outsideValleyFeeNpr: { col: 'outside_valley_fee_npr', val: changes.outsideValleyFeeNpr },
      freeDeliveryThresholdNpr: { col: 'free_delivery_threshold_npr', val: changes.freeDeliveryThresholdNpr },
      codMaxPendingPerPhone: { col: 'cod_max_pending_per_phone', val: changes.codMaxPendingPerPhone },
    };

    const changedFields: string[] = [];

    await sql.begin(async (tx) => {
      const [current] = await tx`SELECT * FROM store_settings WHERE id = 1 FOR UPDATE`;
      if (!current) throw new Error('Settings row missing');

      // Column names are whitelisted constants above (never user input).
      // Per-field UPDATEs keep full audit granularity.
      for (const { col, val } of Object.values(fieldMap)) {
        if (val === undefined) continue;
        const oldVal = (current as any)[col];
        if (String(oldVal ?? '') === String(val ?? '')) continue;
        await tx.unsafe(
          `UPDATE store_settings SET ${col} = $1, updated_at = now() WHERE id = 1`,
          [val] as any[],
        );
        changedFields.push(col);
        await tx`
          INSERT INTO store_settings_audit (field_name, old_value, new_value, changed_by_user_id)
          VALUES (${col}, ${String(oldVal ?? '')}, ${String(val ?? '')}, ${admin.userId})`;
      }
    });

    if (changedFields.length) {
      await enqueueNotification(sql, `settings_changed:${Date.now()}`, 'settings_changed', {
        by: 'admin',
        link: '/admin/settings',
        changedFields,
      });
      return ok({ changed: changedFields.length });
    }
    return ok({ noChanges: true });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Read current settings (admin only) + whether TOTP is enrolled. */
export async function GET(req: NextRequest) {
  const guard = await requireRoles(req, ['admin']);
  if ('error' in guard) return guard.error;
  const [settings] = await sql`SELECT * FROM store_settings WHERE id = 1`;
  const hasTotp = await import('@/lib/auth/totp').then((m) => m.adminHasTotp(guard.user.userId));
  return Response.json({ ok: true, settings, hasTotp });
}
