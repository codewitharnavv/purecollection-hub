/**
 * Money helpers — NPR integers ONLY. No floats anywhere near money.
 * All arithmetic happens in integer paisa-free NPR (NPR has no subunit in practice).
 */

export function assertIntNpr(value: unknown, label = 'amount'): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) {
    throw new Error(`Invalid ${label}: must be a positive integer NPR amount`);
  }
  return n;
}

export function formatNpr(n: number): string {
  return `Rs. ${n.toLocaleString('en-IN')}`; // en-IN groups match Nepali convention (1,50,000)
}

export function orderTotal(itemsSubtotal: number, deliveryCharge: number): number {
  if (!Number.isInteger(itemsSubtotal) || !Number.isInteger(deliveryCharge)) {
    throw new Error('Non-integer money operand');
  }
  return itemsSubtotal + deliveryCharge;
}
