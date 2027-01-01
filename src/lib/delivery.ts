import 'server-only';
import { sql } from './db';

export interface DeliveryQuote {
  fee_npr: number;
  zone: 'local_hetauda' | 'courier';
  municipality_kind: string;
}

/**
 * Server-only delivery fee calculation.
 * Keyed by municipality + ward — NEVER district alone. Hetauda local fee applies
 * only to Hetauda Sub-Metropolitan City wards 1-19; rural Makwanpur municipalities
 * (Manahari, Bhimphedi, Indrasarowar, ...) fall through to the courier zone.
 */
export async function quoteDelivery(municipalityId: number, ward: number): Promise<DeliveryQuote> {
  const rows = await sql<{ id: number; name: string; kind: string }[]>`
    SELECT id, name, kind FROM municipalities WHERE id = ${municipalityId}`;
  if (!rows.length) throw new Error('Unknown municipality');

  // Zone lookup: ward-matched local zone, else any local zone (ward-less), else fallback courier
  const zones = await sql<{ fee_npr: number; municipality_id: number | null; ward_from: number | null; ward_to: number | null }[]>`
    SELECT municipality_id, ward_from, ward_to, fee_npr
    FROM delivery_zones
    WHERE is_active = true
      AND (municipality_id = ${municipalityId} OR municipality_id IS NULL)
    ORDER BY municipality_id NULLS LAST`;

  for (const z of zones) {
    if (z.municipality_id === null) continue; // fallback considered last
    const wardOk =
      (z.ward_from === null && z.ward_to === null) ||
      (ward >= (z.ward_from ?? 1) && ward <= (z.ward_to ?? 999));
    if (wardOk) {
      return { fee_npr: z.fee_npr, zone: 'local_hetauda', municipality_kind: rows[0].kind };
    }
  }
  const fallback = zones.find((z) => z.municipality_id === null);
  if (!fallback) throw new Error('No delivery zone configured');
  return { fee_npr: fallback.fee_npr, zone: 'courier', municipality_kind: rows[0].kind };
}
