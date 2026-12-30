export type LetterProfile = {
  name: string;
  /** One or two sentences the user writes about themselves. */
  about: string;
  github: string;
  portfolio: string;
};

export { contactsFromText, EMPTY_CONTACTS, type LetterContacts } from "./contacts";

export type LetterLang = "en" | "ru";

export type LetterInput = {
  title: string;
  company: string;
  /** Skills the user has that the job asks for. */
  matched: string[];
  /** Required skills of the job the user does not have. Never named in the letter. */
  missingRequired: string[];
  /** The country chosen in the filter. */
  country?: string;
  /** The country name to show in the letter when it differs from the English one. */
  countryLabel?: string;
  profile?: LetterProfile;
  /** The posting text, read only for the anti-spam word some boards ask for. */
  description?: string;
  lang?: LetterLang;
};

const MAX_MATCHED = 5;

/** Countries with one time zone and no daylight saving time. */
const UTC_OFFSETS: Record<string, string> = {
  Kyrgyzstan: "UTC+6",
  Kazakhstan: "UTC+5",
  Uzbekistan: "UTC+5",
  Tajikistan: "UTC+5",
  Turkmenistan: "UTC+5",
  Armenia: "UTC+4",
  Georgia: "UTC+4",
  Azerbaijan: "UTC+4",
  "United Arab Emirates": "UTC+4",
  Belarus: "UTC+3",
  Turkey: "UTC+3",
  India: "UTC+5:30",
  Pakistan: "UTC+5",
  Bangladesh: "UTC+6",
  Vietnam: "UTC+7",
  Thailand: "UTC+7",
  Philippines: "UTC+8",
  Singapore: "UTC+8",
  Malaysia: "UTC+8",
  Argentina: "UTC-3",
};

/** RemoteOK: "Please mention the word **WORD** and tag TAG when applying". */
const ANTI_SPAM = /Please mention the word \**([A-Za-z]+)\** and tag ([A-Za-z0-9+/=]+)/i;

/** The whole RemoteOK anti-spam sentence, or null when the posting has none. */
export function antiSpamSentence(text: string): string | null {
  const match = ANTI_SPAM.exec(text);
  if (match === null) return null;
  const rest = text.slice(match.index);
  const end = /[.!?](?=\s|$)/.exec(rest);
  if (end !== null) return rest.slice(0, end.index + 1).trim();
  const lineEnd = rest.search(/[\r\n]/);
  return (lineEnd === -1 ? rest : rest.slice(0, lineEnd)).trim();
}

/** "A", "A and B", "A, B and C". */
function joinList(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** "A", "A и B", "A, B и C". */
function joinListRu(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} и ${items[items.length - 1]}`;
}

/** A short cover letter built only from facts the site knows and the user wrote. */
export function templateLetter(input: LetterInput): string {
  const company = input.company.trim();
  const matched = input.matched.slice(0, MAX_MATCHED);
  const profile = input.profile;
  const clean = (value: string | undefined) => value?.trim() ?? "";
  const spam = input.description?.match(ANTI_SPAM);

  if (input.lang === "ru") {
    const fit =
      matched.length > 0
        ? `В работе использую ${joinListRu(matched)}, это совпадает с вашими требованиями.`
        : "То, что вы описываете, близко к тому, чем я хочу заниматься дальше.";
    // The author's choice: never list gaps, only say new tools are picked up fast.
    const gap =
      input.missingRequired.length > 0
        ? " С новыми инструментами разбираюсь быстро и быстро освою остальной стек."
        : "";

    const country = clean(input.country);
    const offset = UTC_OFFSETS[country];
    const label = clean(input.countryLabel) || country;
    const where = country
      ? `Работаю удалённо, страна: ${label}${offset ? ` (${offset})` : ""}.`
      : "";
    const aboutLine = [clean(profile?.about), where].filter(Boolean).join(" ");

    const signature = [
      clean(profile?.name) || "[Ваше имя]",
      clean(profile?.github),
      clean(profile?.portfolio),
    ].filter(Boolean);

    return [
      "Здравствуйте!",
      `Откликаюсь на вакансию «${input.title.trim()}»${company ? ` в компании ${company}` : ""}. ${fit}${gap}`,
      aboutLine,
      "С удовольствием обсужу, чем могу помочь вашей команде. Спасибо за внимание!",
      `С уважением,\n${signature.join("\n")}`,
      spam ? `P.S. ${spam[1]} #${spam[2]}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");
  }

  const fit =
    matched.length > 0
      ? `In my work I use ${joinList(matched)}, which is what you list for this role.`
      : "The work you describe is close to what I want to do next.";
  // The author's choice: never list gaps, only say new tools are picked up fast.
  const gap =
    input.missingRequired.length > 0
      ? " I pick up new tools quickly and can get productive with the rest of your stack fast."
      : "";

  const country = clean(input.country);
  const offset = UTC_OFFSETS[country];
  const where = country ? `I work remotely from ${country}${offset ? ` (${offset})` : ""}.` : "";
  const aboutLine = [clean(profile?.about), where].filter(Boolean).join(" ");

  const signature = [
    clean(profile?.name) || "[Your name]",
    clean(profile?.github),
    clean(profile?.portfolio),
  ].filter(Boolean);

  return [
    company ? `Hello ${company} team,` : "Hello,",
    `I would like to apply for the ${input.title.trim()} position${company ? ` at ${company}` : ""}. ${fit}${gap}`,
    aboutLine,
    "I would be glad to talk about how I can help your team. Thank you for your time.",
    `Best regards,\n${signature.join("\n")}`,
    spam ? `P.S. ${spam[1]} #${spam[2]}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
