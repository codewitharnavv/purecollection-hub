/** Store support phone for client components. Injected via env at build; no secrets. */
export function storePhoneClient(): string {
  return process.env.NEXT_PUBLIC_STORE_PHONE || '';
}
