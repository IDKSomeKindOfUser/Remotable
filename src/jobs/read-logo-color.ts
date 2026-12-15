import sharp from "sharp";
import { brandColor } from "./brand-color";

export async function readLogoColor(url: string): Promise<string | null> {
  const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`Logo request failed: ${response.status}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  const bytes = await sharp(buffer)
    .resize(32, 32, { fit: "inside" })
    .ensureAlpha()
    .raw()
    .toBuffer();
  return brandColor(bytes);
}
