import type { FeedItem, SendContacts } from "@/jobs/feed";

function encodeBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

function decodeBase64(value: string): string {
  const binary = atob(value);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

/** Replaces the plain send contacts of each card with a packed contact string. */
export function packSend(items: FeedItem[]): FeedItem[] {
  return items.map((item) => {
    if (item.send === undefined) return item;
    const { send, ...rest } = item;
    const payload: SendContacts = {
      email: send.email,
      telegram: send.telegram,
      ...(send.spam === undefined ? {} : { spam: send.spam }),
    };
    return { ...rest, contact: encodeBase64(JSON.stringify(payload)) };
  });
}

/** Reads a packed contact string, or null when it is missing, broken or empty. */
export function unpackContact(contact: string | undefined): SendContacts | null {
  if (typeof contact !== "string" || contact === "") return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(decodeBase64(contact));
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const data = parsed as Record<string, unknown>;
  const { email, telegram, spam } = data;
  if (email !== null && typeof email !== "string") return null;
  if (telegram !== null && typeof telegram !== "string") return null;
  if (spam !== undefined && typeof spam !== "string") return null;
  const hasEmail = typeof email === "string" && email.trim() !== "";
  const hasTelegram = typeof telegram === "string" && telegram.trim() !== "";
  if (!hasEmail && !hasTelegram) return null;
  return {
    email: hasEmail ? (email as string) : null,
    telegram: hasTelegram ? (telegram as string) : null,
    ...(typeof spam === "string" && spam.trim() !== "" ? { spam } : {}),
  };
}
