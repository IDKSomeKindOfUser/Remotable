export function brandColor(rgba: Uint8Array): string | null {
  type Bucket = { count: number; r: number; g: number; b: number };
  const buckets = new Map<number, Bucket>();
  let counted = 0;
  let coloured = 0;
  let best: Bucket | null = null;

  for (let i = 0; i + 3 < rgba.length; i += 4) {
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    const a = rgba[i + 3];
    if (r === undefined || g === undefined || b === undefined || a === undefined) continue;
    if (a < 128) continue;
    counted += 1;
    if (Math.max(r, g, b) - Math.min(r, g, b) < 40) continue;
    coloured += 1;
    const key = ((r >> 5) << 10) | ((g >> 5) << 5) | (b >> 5);
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.count += 1;
      bucket.r += r;
      bucket.g += g;
      bucket.b += b;
    } else {
      buckets.set(key, { count: 1, r, g, b });
    }
  }

  if (counted === 0 || coloured * 20 < counted) return null;

  for (const bucket of buckets.values()) {
    if (best === null || bucket.count > best.count) best = bucket;
  }
  if (best === null) return null;

  const hex = (value: number) =>
    Math.round(value / best.count)
      .toString(16)
      .padStart(2, "0");
  return `#${hex(best.r)}${hex(best.g)}${hex(best.b)}`;
}
