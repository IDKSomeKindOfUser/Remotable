import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const VERSION = "v1";

/** The resume key from RESUME_KEY: 32 random bytes in base64 (`openssl rand -base64 32`). */
export function parseResumeKey(raw: string | undefined): Buffer {
  const key = Buffer.from(raw?.trim() ?? "", "base64");
  if (key.length !== 32) throw new Error("RESUME_KEY must be 32 bytes in base64");
  return key;
}

/** `v1:` and base64 of nonce, auth tag and ciphertext. */
export function encryptText(text: string, key: Buffer): string {
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, nonce);
  const body = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return `${VERSION}:${Buffer.concat([nonce, cipher.getAuthTag(), body]).toString("base64")}`;
}

/** Throws when the value was changed or the key is wrong. */
export function decryptText(value: string, key: Buffer): string {
  const [version, payload] = value.split(":");
  if (version !== VERSION || payload === undefined) throw new Error("Unknown resume format");
  const data = Buffer.from(payload, "base64");
  const decipher = createDecipheriv(ALGORITHM, key, data.subarray(0, NONCE_BYTES));
  decipher.setAuthTag(data.subarray(NONCE_BYTES, NONCE_BYTES + TAG_BYTES));
  return Buffer.concat([
    decipher.update(data.subarray(NONCE_BYTES + TAG_BYTES)),
    decipher.final(),
  ]).toString("utf8");
}
