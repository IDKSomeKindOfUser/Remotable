export type ResumeBlock =
  | { kind: "name" | "heading" | "bullet" | "paragraph"; text: string }
  | { kind: "space" };

const NO_SPACE_BULLETS = new Set(["•", "◦", "▪", "·", "●"]);
const SPACE_BULLETS = new Set(["-", "–", "—", "*"]);
const UPPERCASE_HEADING = /^\p{Lu}+(?: +(?:&|\p{Lu}+))+:?$/u;

const KNOWN_HEADINGS = new Set(
  [
    "Summary",
    "About",
    "Profile",
    "Experience",
    "Work experience",
    "Employment",
    "Education",
    "Skills",
    "Technical skills",
    "Projects",
    "Languages",
    "Contacts",
    "Certificates",
    "Achievements",
    "Courses",
    "О себе",
    "Профиль",
    "Опыт",
    "Опыт работы",
    "Образование",
    "Навыки",
    "Ключевые навыки",
    "Проекты",
    "Языки",
    "Контакты",
    "Сертификаты",
    "Достижения",
    "Курсы",
    "Дополнительная информация",
  ].map((title) => title.toLowerCase()),
);

function headingKey(text: string): string {
  const trimmed = text.trim();
  return (trimmed.endsWith(":") ? trimmed.slice(0, -1).trim() : trimmed).toLowerCase();
}

function isHeading(text: string): boolean {
  const parts = text.split("/");
  if (parts.length > 1 && parts.every((part) => KNOWN_HEADINGS.has(headingKey(part)))) return true;
  if (KNOWN_HEADINGS.has(headingKey(text))) return true;
  return text.length <= 40 && UPPERCASE_HEADING.test(text);
}

function nameText(text: string): string | null {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized === "" || normalized.length > 60) return null;
  const words = normalized.split(" ");
  if (words.length > 6 || /[@,\d]/.test(normalized)) return null;
  return normalized;
}

function stripInvalidCharacters(text: string, keepBullet = false): string {
  let result = "";
  for (const char of text) {
    const code = char.charCodeAt(0);
    const control = code < 0x20 && char !== "\t" && char !== "\n" && char !== "\r";
    const privateUse = code >= 0xe000 && code <= 0xf8ff && !(keepBullet && char === "\uF0B7");
    if (!control && !privateUse) result += char;
  }
  return result;
}

function cleanLine(line: string): string {
  const withoutControls = stripInvalidCharacters(line, true).trim();
  const marker = withoutControls.startsWith("\uF0B7")
    ? `•${withoutControls.slice(1)}`
    : withoutControls;
  return stripInvalidCharacters(marker).trim();
}

function readBullet(line: string): string | "lone" | null {
  const first = line.charAt(0);
  if (NO_SPACE_BULLETS.has(first)) {
    const text = line.slice(first.length).trim();
    return text === "" ? "lone" : text;
  }
  if (!SPACE_BULLETS.has(first)) return null;
  if (line.length === 1) return "lone";
  if (!/^\s/.test(line.slice(1))) return null;
  const text = line.slice(first.length).trim();
  return text === "" ? "lone" : text;
}

export function resumeBlocks(rawText: string): ResumeBlock[] {
  const blocks: ResumeBlock[] = [];
  let hasContent = false;
  let pendingBullet = false;
  let pendingSpace = false;

  for (const rawLine of rawText.split(/\r\n|\r|\n/)) {
    const line = cleanLine(rawLine);
    if (line === "") {
      if (blocks.length > 0) pendingSpace = true;
      continue;
    }

    const bullet = readBullet(line);
    if (bullet === "lone") {
      pendingBullet = true;
      continue;
    }

    const isBullet = pendingBullet || bullet !== null;
    const text = typeof bullet === "string" ? bullet : line;
    if (pendingSpace) blocks.push({ kind: "space" });

    if (isBullet) {
      blocks.push({ kind: "bullet", text });
    } else if (isHeading(text)) {
      blocks.push({ kind: "heading", text });
    } else {
      const name = hasContent ? null : nameText(text);
      blocks.push(name === null ? { kind: "paragraph", text } : { kind: "name", text: name });
    }

    hasContent = true;
    pendingBullet = false;
    pendingSpace = false;
  }

  return blocks;
}

export function resumeFileName(blocks: ResumeBlock[], extension: "pdf" | "docx"): string {
  const name = blocks.find((block) => block.kind === "name");
  const raw = name?.kind === "name" ? name.text : "";
  const base = stripInvalidCharacters(raw)
    .replace(/[\\/:*?"<>|]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[ .]+|[ .]+$/g, "")
    .slice(0, 60)
    .replace(/[ .]+$/g, "");
  return `${base === "" ? "resume" : base}.${extension}`;
}
