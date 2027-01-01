/** Client-safe asset URL helper (no server-only imports). */
export function publicAssetUrl(key: string): string {
  const base = process.env.NEXT_PUBLIC_ASSET_BASE || '';
  if (base) return `${base.replace(/\/$/, '')}/${key}`;
  return `/api/dev-file?key=${encodeURIComponent(key)}`;
}
