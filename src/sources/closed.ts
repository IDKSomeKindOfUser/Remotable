const STANDALONE_CLOSED = new Set([
  "закрыто",
  "закрыта",
  "закрыт",
  "закрыты",
  "closed",
  "position filled",
  "vacancy filled",
  "role filled",
  "набор завершен",
  "набор завершён",
  "набор закрыт",
  "набор окончен",
  "место занято",
  "вакансия закрыта",
]);

const CLOSED_PATTERNS = [
  /(?<![\p{L}\p{N}])(?:ваканси\p{L}*|позици\p{L}*|роль\p{L}*|место)\s+(?:уже\s+|давно\s+)?(?:закрыт\p{L}*|занят\p{L}*|заполнен\p{L}*)(?![\p{L}\p{N}])/iu,
  /(?<![\p{L}\p{N}])(?:набор|при[её]м(?:\s+заявок)?|отклик\p{L}*|заявк\p{L}*)\s+(?:уже\s+|успешно\s+)?(?:закрыт\p{L}*|заверш[её]н\p{L}*|окончен\p{L}*|закончен\p{L}*)(?![\p{L}\p{N}])/iu,
  /(?<![\p{L}\p{N}])(?:vacancy|position|opening|role|job)\s+(?:is\s+|has\s+been\s+|was\s+)?(?:closed|filled)(?![\p{L}\p{N}])(?!\s+with(?![\p{L}\p{N}]))/iu,
  /(?<![\p{L}\p{N}])hiring\s+(?:is\s+)?(?:closed|finished|completed)(?![\p{L}\p{N}])/iu,
  /(?<![\p{L}\p{N}])(?:applications?|intake)\s+(?:are\s+|is\s+)?(?:closed|finished)(?![\p{L}\p{N}])/iu,
];

const NEG_BEFORE =
  /(?:^|[^\p{L}\p{N}])(?:не(?:\s+совсем)?|not(?:\s+yet)?|never|isn't|no\s+longer)\s*$/iu;
/** "Until the role is filled" or "если вакансия закрыта" say nothing about today. */
const CONDITION_BEFORE =
  /(?<![\p{L}\p{N}])(?:until|till|once|when|if|если|когда|как\s+только)(?:\s+(?:the|this|our|a|an|open|эта|данная|наша))*\s*$/iu;
const CLOSED_PREFIX_RE = /^[^\p{L}\p{N}]*(?:закрыт[оа](?![\p{L}\p{N}])|\[closed\])/iu;

/** Whether a post says the vacancy is already closed. */
export function isClosedPost(text: string): boolean {
  if (CLOSED_PREFIX_RE.test(text)) return true;
  for (const line of text.toLowerCase().split("\n")) {
    const plain = line
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (plain && STANDALONE_CLOSED.has(plain)) return true;
    for (const re of CLOSED_PATTERNS) {
      const withGlobal = new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`);
      for (;;) {
        const match = withGlobal.exec(line);
        if (!match) break;
        const before = line.slice(Math.max(0, match.index - 30), match.index);
        if (NEG_BEFORE.test(before) || CONDITION_BEFORE.test(before)) continue;
        return true;
      }
    }
  }
  return false;
}

const DEADLINE_START_RE =
  /(?<![\p{L}\p{N}])(?:отклик\p{L}*|заяв(?:к\p{L}*|ок)|при[её]м\s+заявок|дедлайн|срок\s+актуальности(?:\s+вакансии)?|apply\s+(?:by|before|until)|deadline|applications?\s+(?:close|deadline)|closing\s+date|valid\s+until|open\s+until)(?![\p{L}\p{N}])/iu;

const DATE_AFTER_CONTEXT_RE =
  /^(?:[^\d\n.!?]{0,30}(?<![\p{L}\p{N}])(?:до|не\s+позднее|by|until)\s+|[\s—–:,-]*)(?:(?:(\d{1,2})\s+([a-zа-яё]+)\s+(\d{4}))|(?:(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2}))|(?:(\d{4})-(\d{2})-(\d{2})))(?!\d)/iu;

const MONTHS = [
  "января февраля марта апреля мая июня июля августа сентября октября ноября декабря".split(" "),
  "january february march april may june july august september october november december".split(
    " ",
  ),
];

function deadlineExpired(year: number, month: number, day: number, now: Date): boolean {
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return false;
  }
  return Date.UTC(year, month - 1, day + 1) <= now.getTime();
}

function deadlineMatchExpired(match: RegExpExecArray, now: Date): boolean {
  const dayName = match[1];
  const monthName = match[2];
  const namedYear = match[3];
  if (dayName !== undefined && monthName !== undefined && namedYear !== undefined) {
    const month = Math.max(...MONTHS.map((names) => names.indexOf(monthName)));
    return month >= 0 && deadlineExpired(Number(namedYear), month + 1, Number(dayName), now);
  }
  const day = match[4];
  const month = match[5];
  const year = match[6];
  if (day !== undefined && month !== undefined && year !== undefined) {
    let numericYear = Number(year);
    if (numericYear < 100) numericYear += 2000;
    return deadlineExpired(numericYear, Number(month), Number(day), now);
  }
  const isoYear = match[7];
  const isoMonth = match[8];
  const isoDay = match[9];
  if (isoYear !== undefined && isoMonth !== undefined && isoDay !== undefined) {
    return deadlineExpired(Number(isoYear), Number(isoMonth), Number(isoDay), now);
  }
  return false;
}

/** Whether the apply-by date stated in a post has passed. */
export function isPastDeadline(text: string, now: Date): boolean {
  for (const line of text.toLowerCase().split("\n")) {
    const re = new RegExp(DEADLINE_START_RE.source, "giu");
    for (;;) {
      const match = re.exec(line);
      if (!match) break;
      const rest = line.slice(match.index + match[0].length);
      const date = DATE_AFTER_CONTEXT_RE.exec(rest);
      if (date && deadlineMatchExpired(date, now)) return true;
    }
  }
  return false;
}
