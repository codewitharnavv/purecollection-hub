import { NextRequest } from 'next/server';
import { z } from 'zod';
import { sql } from '@/lib/db';
import { fail, errorResponse, clientIp } from '@/lib/http';
import { getSessionUser, originOk } from '@/lib/auth/session';
import { quoteDelivery } from '@/lib/delivery';
import { orderTotal } from '@/lib/money';
import { enqueueNotification } from '@/lib/orders/notify';
import { nanoid } from 'nanoid';

const Body = z.object({
  items: z
    .array(z.object({ variantId: z.string().uuid(), qty: z.number().int().min(1).max(10) }))
    .min(1)
    .max(20),
  municipalityId: z.number().int().positive(),
  ward: z.number().int().positive().max(35),
  areaTole: z.string().trim().min(3).max(200),
  landmark: z.string().trim().max(200).default(''),
  receiverPhone: z.string().trim().min(7).max(20),
  paymentMethod: z.enum(['esewa', 'cod']),
  savedAddressId: z.string().uuid().optional(),
});

/**
 * Order placement — ONE transaction:
 * revalidate cart server-side → snapshot address + money → create order + items
 * → enqueue non-PII notification. Stock is NOT decremented here (on approval),
 * but COD abuse limits + blocklist are enforced.
 */
export async function POST(req: NextRequest) {
  try {
    if (!originOk(req)) return fail(403, 'Invalid request origin.');
    const user = await getSessionUser();
    if (!user) return fail(401, 'Please log in to place an order.');

    const parsed = Body.safeParse(await req.json());
    if (!parsed.success) return fail(400, 'Please complete all delivery fields.');
    const b = parsed.data;

    const result = await sql.begin(async (tx) => {
      // Blocklist check
      const receiverPhone = b.receiverPhone.replace(/[\s-]/g, '');
      const [blocked] = await tx`SELECT 1 FROM phone_blocklist WHERE phone_e164 = ${receiverPhone}`;
      if (blocked) {
        return { error: 'We cannot accept orders for this number right now. Please contact us for help.' };
      }

      // COD abuse limit: max pending_approval COD orders per phone
      const settings = (await tx`SELECT cod_max_pending_per_phone FROM store_settings WHERE id = 1`)[0];
      if (b.paymentMethod === 'cod') {
        const [{ n }] = await tx<{ n: number }[]>`
          SELECT count(*)::int AS n FROM orders
          WHERE receiver_phone_e164 = ${receiverPhone}
            AND payment_method = 'cod' AND order_status = 'pending_approval'`;
        if (n >= (settings?.cod_max_pending_per_phone ?? 2)) {
          return { error: 'You already have orders waiting for confirmation. Please wait until they are approved, or choose eSewa payment.' };
        }
      }

      // Re-validate items & prices (server is the only source of truth)
      const variantIds = b.items.map((i) => i.variantId);
      const rows = await tx<
        { id: string; product_id: string; title: string; size: string; color: string; price_npr: number; stock_qty: number; is_available: boolean; is_published: boolean }[]
      >`
        SELECT v.id, v.product_id, p.title, v.size, v.color, v.price_npr, v.stock_qty, v.is_available, p.is_published
        FROM product_variants v JOIN products p ON p.id = v.product_id
        WHERE v.id IN ${sql(variantIds)} FOR UPDATE`; // lock variants: prevents stock flip mid-tx
      const byId = new Map(rows.map((r) => [r.id, r]));

      let subtotal = 0;
      const lineItems: any[] = [];
      for (const item of b.items) {
        const v = byId.get(item.variantId);
        if (!v || !v.is_available || !v.is_published || v.stock_qty < item.qty) {
          return { error: 'Sorry, some items just sold out or are unavailable. Please review your cart.' };
        }
        subtotal += v.price_npr * item.qty;
        lineItems.push({
          variantId: v.id,
          productId: v.product_id,
          title: v.title,
          label: `${v.size} / ${v.color}`,
          unitPrice: v.price_npr,
          qty: item.qty,
        });
      }

      // Delivery fee recomputed server-side from municipality + ward
      const [mun] = await tx<{ name: string; kind: string }[]>`
        SELECT m.name, m.kind FROM municipalities m WHERE m.id = ${b.municipalityId}`;
      if (!mun) return { error: 'Please choose a valid municipality.' };
      const [distProv] = await tx<{ district: string; province: string }[]>`
        SELECT d.name AS district, p.name AS province
        FROM municipalities m JOIN districts d ON d.id = m.district_id JOIN provinces p ON p.id = d.province_id
        WHERE m.id = ${b.municipalityId}`;
      const quote = await quoteDelivery(b.municipalityId, b.ward);
      let delivery = quote.fee_npr;
      const [s] = await tx`SELECT free_delivery_threshold_npr FROM store_settings WHERE id = 1`;
      if (s?.free_delivery_threshold_npr && subtotal >= s.free_delivery_threshold_npr) delivery = 0;

      const total = orderTotal(subtotal, delivery);
      const orderCode = `PCH-${nanoid(8).toUpperCase().replace(/[^A-Z0-9]/g, 'X')}`;
      // eSewa orders start 'unpaid' — they become 'pending_verification' only
      // when the customer submits the transaction reference code.
      const paymentStatus = 'unpaid';

      const [order] = await tx`
        INSERT INTO orders (
          order_code, user_id,
          ship_province, ship_district, ship_municipality, ship_ward,
          ship_area_tole, ship_landmark, receiver_phone_e164,
          items_subtotal_npr, delivery_charge_npr, total_amount_npr,
          payment_method, payment_status
        ) VALUES (
          ${orderCode}, ${user.userId},
          ${distProv.province}, ${distProv.district}, ${mun.name}, ${b.ward},
          ${b.areaTole}, ${b.landmark}, ${receiverPhone},
          ${subtotal}, ${delivery}, ${total},
          ${b.paymentMethod}, ${paymentStatus}
        ) RETURNING id, order_code`;

      for (const li of lineItems) {
        await tx`
          INSERT INTO order_items (order_id, product_id, variant_id, product_title, variant_label, unit_price_npr, qty)
          VALUES (${order.id}, ${li.productId}, ${li.variantId}, ${li.title}, ${li.label}, ${li.unitPrice}, ${li.qty})`;
      }

      await tx`
        INSERT INTO order_audit_logs (order_id, actor_user_id, actor_role, from_status, to_status, note)
        VALUES (${order.id}, ${user.userId}, 'customer', NULL, 'pending_approval', 'order placed')`;

      // Non-PII outbox notification — same transaction, idempotent
      await enqueueNotification(tx, `new_order:${order.id}`, 'new_order', {
        orderCode: order.order_code,
        totalNpr: total,
        paymentMethod: b.paymentMethod,
        paymentStatus,
        link: `/admin/orders/${order.id}`,
      });

      return { orderId: order.id, orderCode: order.order_code, total };
    });

    if ('error' in result && result.error) return fail(409, result.error);

    // Nudge the worker so the outbox alert goes out immediately instead of
    // waiting for the (possibly daily) cron. Fire-and-forget: a missed ping
    // is harmless — the cron picks the job up later regardless.
    if (process.env.WORKER_SECRET && process.env.SITE_ORIGIN) {
      fetch(`${process.env.SITE_ORIGIN}/api/cron/worker`, {
        method: 'GET',
        headers: { authorization: `Bearer ${process.env.WORKER_SECRET}` },
        cache: 'no-store',
      }).catch(() => {});
    }

    return Response.json({ ok: true, ...result });
  } catch (e) {
    return errorResponse(e);
  }
}
