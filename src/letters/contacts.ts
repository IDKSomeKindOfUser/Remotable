export type LetterContacts = {
  email: string | null;
  telegram: string | null;
  applyUrl: string | null;
};

export const EMPTY_CONTACTS: LetterContacts = {
  email: null,
  telegram: null,
  applyUrl: null,
};

const EMAIL =
  /[A-Za-z0-9][A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]*@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+/g;
const LINK = /https?:\/\/[^\s<>"'`]+|(?<![\p{L}\p{N}._/:@-])t\.me\/[^\s<>"'`]+/giu;
/** A name after "@", but not the domain in "write from @acme.com". */
const MENTION = /(?<![A-Za-z0-9_])@([A-Za-z0-9_]+)(?![A-Za-z0-9_]|-[A-Za-z0-9]|\.[A-Za-z]{2,})/g;

/** Mailboxes and pages for something other than an application. */
const OTHER_MAILBOX =
  /accom+odat|disab|accessib|^access$|^ada$|privacy|gdpr|^dpo$|security|fraud|legal|abuse|phish|compliance|integrity|^no-?reply|^press$/i;
const OTHER_PAGE = /privacy|\blegal\b|policy|policies|\bterms\b|eeoc?\b|accommodation/i;
const OTHER_PURPOSE =
  /accommodat|disabilit|personal data|privacy|originate from|fraud|scam|phishing|инвалид|персональных данных|мошенни/i;

/** The sentence around a match: one long line often holds both a recruiter and legal notes. */
function sentenceAt(line: string, index: number): string {
  let start = 0;
  for (const end of line.matchAll(/[.!?]\s+/g)) {
    const next = (end.index ?? 0) + end[0].length;
    if (next > index) return line.slice(start, next);
    start = next;
  }
  return line.slice(start);
}

const REJECT = new RegExp(
  [
    String.raw`(?:^|[^\p{L}\p{N}])(?:реклама|рекламн\p{L}*|промо|промокод|розыгрыш|спонсор\p{L}*|advertising|advert|ads?)\s*[:—–-]`,
    String.raw`(?:^|[^\p{L}\p{N}])(?:реклама|промо|розыгрыш)(?![\p{L}])`,
    String.raw`бесплатно\s+постим|постинг\s+вакансий|разместить\s+вакансию|публикация\s+вакансий|post\s+(?:a\s+)?job`,
    String.raw`(?:^|[^\p{L}\p{N}])(?:support|help\s*desk|тех(?:ническая)?\s*поддержка|поддержка|служба\s+поддержки)\s*[:—–-]`,
    String.raw`(?:^|[^\p{L}\p{N}])(?:support|helpdesk)@`,
    String.raw`(?:^|[^\p{L}\p{N}])поддержк\p{L}*(?:\s*[:@—–-]|\s+(?:по|для)(?![\p{L}]))`,
    `подпис[а-яё]*`,
    String.raw`subscribe(?![\p{L}])`,
    String.raw`(?:вакансия|вакансии|пост|резюме)\s+опубликован\p{L}*`,
    String.raw`опубликован\p{L}*\s+в(?![\p{L}])`,
    String.raw`published\s+(?:in|on|by)(?![\p{L}])|posted\s+(?:in|on|by)(?![\p{L}])`,
    String.raw`(?:наш|наши|our|телеграм|тг|tg)[\s-]*(?:канал|channel)`,
    String.raw`(?:наш|наши|our)\s+(?:telegram|телеграм\p{L}*)`,
    String.raw`(?:канал|channel)\s*[:@]`,
    String.raw`join\s+(?:our|us|the)(?![\p{L}])|follow\s+(?:us|our|the)(?![\p{L}])`,
    String.raw`больше\s+вакансий|другие\s+вакансии|все\s+вакансии|more\s+(?:jobs|vacanc)`,
    String.raw`читайте\s+также|see\s+also`,
  ].join("|"),
  "iu",
);

const CONTACT_INVITE = new RegExp(
  [
    String.raw`контакт\p{L}*`,
    `связ[а-яё]*`,
    `напис[а-яё]*`,
    `пиш[а-яё]*`,
    `отправ[а-яё]*`,
    `резюме`,
    `отклик[а-яё]*`,
    `присыл[а-яё]*`,
    `обращ[а-яё]*`,
    `вопрос`,
    `заявк[а-яё]*`,
    `анкет[а-яё]*`,
    String.raw`почт(?:а|у|е)(?![\p{L}])`,
    `телеграм[а-яё]*`,
    String.raw`(?<![\p{L}])тг(?![\p{L}])`,
    `личк[а-яё]*`,
    String.raw`форм[а-яё]*\s+(?:отклика|заявки|регистрации|обратной)`,
    String.raw`заполн[а-яё]*\s+форм`,
    String.raw`contact\p{L}*`,
    String.raw`reach\s+(?:me|us|out)(?![\p{L}])`,
    String.raw`write\s+(?:to|me|us)(?![\p{L}])|write\s*:`,
    String.raw`send\s+(?:your\s+|us\s+)?(?:updated\s+)?(?:cv|resume|r[eé]sum[eé]|application)`,
    String.raw`share\s+(?:your\s+|their\s+)?(?:updated\s+)?(?:cv|resumes?|r[eé]sum[eé]s?)`,
    String.raw`(?:send|share|submit|email|mail|post)\p{L}*[^\n]{0,60}?(?:cv|resumes?|r[eé]sum[eé]s?)(?![\p{L}])`,
    String.raw`e-?mail\s*(?::|to|us|me|your|at)|(?:via|by)\s+e-?mail`,
    String.raw`telegram(?![\p{L}])`,
    String.raw`(?<![\p{L}])tg(?![\p{L}])`,
    String.raw`(?<![\p{L}])dm(?![\p{L}])`,
    String.raw`message\s+(?:me|us)(?![\p{L}])`,
  ].join("|"),
  "iu",
);

const APPLY_INVITE = new RegExp(
  [
    `отклик[а-яё]*`,
    `заявк[а-яё]*`,
    `анкет[а-яё]*`,
    `резюме`,
    String.raw`форм[а-яё]*\s+(?:отклика|заявки|регистрации|обратной)`,
    String.raw`заполн[а-яё]*\s+форм`,
    String.raw`подавай(?:те)?(?![\p{L}])`,
    String.raw`apply(?:ing)?(?![\p{L}])`,
    String.raw`application\s*(?:form|:)`,
    String.raw`(?:send|share|submit|email|mail|post)\p{L}*[^\n]{0,60}?(?:cv|resumes?|r[eé]sum[eé]s?|application)`,
    String.raw`(?:cv|resume|r[eé]sum[eé])\s*(?::|to\s|at\s)`,
  ].join("|"),
  "iu",
);

/** Whether a link label is a contact or application call to action. */
export function isContactLabel(label: string): boolean {
  return APPLY_INVITE.test(label) || CONTACT_INVITE.test(label);
}

const SOCIAL_HOSTS = [
  "linkedin.com",
  "facebook.com",
  "fb.com",
  "instagram.com",
  "vk.com",
  "vk.ru",
  "twitter.com",
  "x.com",
  "youtube.com",
  "youtu.be",
  "tiktok.com",
  "ok.ru",
  "reddit.com",
  "pinterest.com",
  "snapchat.com",
  "discord.com",
  "discord.gg",
  "github.com",
  "gitlab.com",
  "telegram.me",
  "telegram.dog",
];

function validEmail(value: string): string | null {
  const at = value.lastIndexOf("@");
  if (at <= 0 || at === value.length - 1) return null;
  const local = value.slice(0, at);
  const domain = value.slice(at + 1);
  if (local.length > 64 || local.endsWith(".") || local.includes("..")) return null;
  const labels = domain.split(".");
  if (labels.length < 2) return null;
  if (!labels.every((label) => /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(label))) {
    return null;
  }
  if (!/^(?:[A-Za-z]{2,}|xn--[A-Za-z0-9-]+)$/.test(labels[labels.length - 1] ?? "")) return null;
  return value;
}

function telegramHandle(name: string): string | null {
  if (!/^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(name)) return null;
  if (/bot$/i.test(name)) return null;
  return `@${name}`;
}

function count(text: string, char: string): number {
  let result = 0;
  for (const current of text) if (current === char) result += 1;
  return result;
}

function trimTrailing(value: string): string {
  let result = value;
  while (result.length > 0) {
    const last = result.charAt(result.length - 1);
    if (!/[.,;:!?)\]}>"'»]/.test(last)) break;
    if (last === ")" && count(result, "(") >= count(result, ")")) break;
    if (last === "]" && count(result, "[") >= count(result, "]")) break;
    result = result.slice(0, -1);
  }
  return result;
}

function parseLink(raw: string): URL | null {
  const cleaned = trimTrailing(raw);
  const withScheme = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
  try {
    return new URL(withScheme);
  } catch {
    return null;
  }
}

function telegramFromUrl(url: URL): string | null {
  if (url.protocol !== "https:" || url.hostname.toLowerCase() !== "t.me") return null;
  if (url.username !== "" || url.password !== "") return null;
  const path = url.pathname.replace(/\/+$/, "");
  const match = /^\/([A-Za-z0-9_]+)$/.exec(path);
  if (!match) return null;
  return telegramHandle(match[1] ?? "");
}

function isSocialHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === "t.me" || host.startsWith("t.me.") || host.endsWith(".t.me")) return true;
  return SOCIAL_HOSTS.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

function isApplyUrl(url: URL): boolean {
  if (url.protocol !== "https:") return false;
  if (url.username !== "" || url.password !== "") return false;
  const host = url.hostname.toLowerCase();
  if (host === "" || !host.includes(".") || host.startsWith(".") || host.endsWith(".")) {
    return false;
  }
  return !isSocialHost(host) && !OTHER_PAGE.test(url.pathname);
}

function canCarry(line: string): boolean {
  return !/доступно|в\s+источнике|original\s+post|кнопк|button|javascript:|data:|vbscript:/i.test(
    line,
  );
}

function hasLinkTokens(line: string): boolean {
  return (
    /[a-z][a-z0-9+.-]*:\/\//i.test(line) ||
    /(?:javascript|data|vbscript):/i.test(line) ||
    /(?<![\p{L}\p{N}._/:@-])t\.me\//iu.test(line)
  );
}

function overlap(
  start: number,
  end: number,
  ranges: Array<{ start: number; end: number }>,
): boolean {
  return ranges.some((range) => start < range.end && end > range.start);
}

/** First valid email, Telegram handle and HTTPS application link in a posting text. */
export function contactsFromText(text: string): LetterContacts {
  const result: LetterContacts = { ...EMPTY_CONTACTS };
  let carryGeneral = false;
  let carryApply = false;

  for (const rawLine of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = rawLine.trim();
    if (line === "") continue;

    if (REJECT.test(line)) {
      carryGeneral = false;
      carryApply = false;
      continue;
    }

    const ownApply = APPLY_INVITE.test(line);
    const ownGeneral = ownApply || CONTACT_INVITE.test(line);
    const general = ownGeneral || carryGeneral;
    const apply = ownApply || carryApply;

    const emailMatches = [...line.matchAll(EMAIL)];
    const linkMatches = [...line.matchAll(LINK)];
    const mentionMatches = [...line.matchAll(MENTION)];

    const ranges = [
      ...emailMatches.map((match) => ({
        start: match.index ?? 0,
        end: (match.index ?? 0) + match[0].length,
      })),
      ...linkMatches.map((match) => ({
        start: match.index ?? 0,
        end: (match.index ?? 0) + match[0].length,
      })),
    ];

    const links = linkMatches.map((match) => {
      const raw = trimTrailing(match[0]);
      return { index: match.index ?? 0, raw, url: parseLink(match[0]) };
    });

    if (general && result.email === null) {
      for (const match of emailMatches) {
        const email = validEmail(match[0]);
        if (
          email !== null &&
          !OTHER_MAILBOX.test(email.slice(0, email.lastIndexOf("@"))) &&
          !OTHER_PURPOSE.test(sentenceAt(line, match.index ?? 0))
        ) {
          result.email = email;
          break;
        }
      }
    }

    if (general && result.telegram === null) {
      const candidates: Array<{ index: number; handle: string | null }> = [];
      for (const match of mentionMatches) {
        const start = match.index ?? 0;
        if (overlap(start, start + match[0].length, ranges)) continue;
        candidates.push({ index: start, handle: telegramHandle(match[1] ?? "") });
      }
      for (const link of links) {
        if (link.url === null) continue;
        candidates.push({ index: link.index, handle: telegramFromUrl(link.url) });
      }
      candidates.sort((left, right) => left.index - right.index);
      for (const candidate of candidates) {
        if (candidate.handle !== null) {
          result.telegram = candidate.handle;
          break;
        }
      }
    }

    if (apply && result.applyUrl === null) {
      for (const link of links) {
        if (link.url === null || !isApplyUrl(link.url)) continue;
        result.applyUrl = link.raw;
        break;
      }
    }

    const hadTokens =
      emailMatches.length > 0 ||
      linkMatches.length > 0 ||
      mentionMatches.length > 0 ||
      hasLinkTokens(line);

    if (hadTokens) {
      carryGeneral = false;
      carryApply = false;
    } else if (ownGeneral && canCarry(line)) {
      carryGeneral = true;
      carryApply = ownApply;
    } else {
      carryGeneral = false;
      carryApply = false;
    }
  }

  return result;
}
