import { expect, test } from "vitest";
import { countryName } from "@/app/_components/countries";
import type { FeedItem, SendContacts } from "@/jobs/feed";
import { composeLetter } from "@/letters/compose";
import { packSend, unpackContact } from "@/letters/pack";
import { templateLetter } from "@/letters/template";

const job = { title: "QA Engineer", company: "Acme" };
const result = { matched: ["A", "B", "C"], missingRequired: ["Docker"] };
const profile = {
  name: "Анна",
  about: "Проверяю веб-приложения.",
  github: "https://github.com/example",
  portfolio: "https://example.org",
};
const description = "Please mention the word **Sky** and tag QA42 when applying.";
const input = { ...job, ...result, profile, description, country: "Kyrgyzstan" };

test("English is the default and keeps the original letter verbatim", () => {
  const expected = [
    "Hello Acme team,",
    "I would like to apply for the QA Engineer position at Acme. In my work I use A, B and C, which is what you list for this role. I pick up new tools quickly and can get productive with the rest of your stack fast.",
    "Проверяю веб-приложения. I work remotely from Kyrgyzstan (UTC+6).",
    "I would be glad to talk about how I can help your team. Thank you for your time.",
    "Best regards,\nАнна\nhttps://github.com/example\nhttps://example.org",
    "P.S. Sky #QA42",
  ].join("\n\n");
  expect(templateLetter(input)).toBe(expected);
  expect(templateLetter({ ...input, lang: "en" })).toBe(expected);
});

test("Russian letter uses the display label, English offset lookup and the same P.S.", () => {
  expect(templateLetter({ ...input, lang: "ru", countryLabel: "Кыргызстан" })).toBe(
    [
      "Здравствуйте!",
      "Откликаюсь на вакансию «QA Engineer» в компании Acme. В работе использую A, B и C, это совпадает с вашими требованиями. С новыми инструментами разбираюсь быстро и быстро освою остальной стек.",
      "Проверяю веб-приложения. Работаю удалённо, страна: Кыргызстан (UTC+6).",
      "С удовольствием обсужу, чем могу помочь вашей команде. Спасибо за внимание!",
      "С уважением,\nАнна\nhttps://github.com/example\nhttps://example.org",
      "P.S. Sky #QA42",
    ].join("\n\n"),
  );
});

test.each([
  { matched: [], fit: "То, что вы описываете, близко к тому, чем я хочу заниматься дальше." },
  { matched: ["A"], fit: "В работе использую A, это совпадает с вашими требованиями." },
  { matched: ["A", "B"], fit: "В работе использую A и B, это совпадает с вашими требованиями." },
  {
    matched: ["A", "B", "C", "D", "E", "F"],
    fit: "В работе использую A, B, C, D и E, это совпадает с вашими требованиями.",
  },
])("Russian fit with $matched and no company, gaps, profile or country", ({ matched, fit }) => {
  expect(
    templateLetter({ lang: "ru", title: "Тестировщик", company: "", matched, missingRequired: [] }),
  ).toBe(
    [
      "Здравствуйте!",
      `Откликаюсь на вакансию «Тестировщик». ${fit}`,
      "С удовольствием обсужу, чем могу помочь вашей команде. Спасибо за внимание!",
      "С уважением,\n[Ваше имя]",
    ].join("\n\n"),
  );
});

test("Russian location omits an unknown offset and the about text stands alone without a country", () => {
  const base = { ...job, ...result, lang: "ru" as const };
  expect(
    templateLetter({ ...base, country: "Canada", countryLabel: "Канада" }).split("\n\n")[2],
  ).toBe("Работаю удалённо, страна: Канада.");
  expect(templateLetter({ ...base, profile }).split("\n\n")[2]).toBe(profile.about);
});

test.each([
  { job: { ...job, language: "ru" as const }, description, lang: "ru" as const },
  {
    job: { ...job, title: "Тестировщик", language: "en" as const },
    description,
    lang: "en" as const,
  },
  { job: { ...job, title: "Тестировщик" }, description: undefined, lang: "ru" as const },
  { job, description: "Ищем тестировщика в команду разработки.", lang: "ru" as const },
  { job, description, lang: "en" as const },
])("compose $job.title ($job.language) in $lang", ({ job, description, lang }) => {
  const letter = composeLetter({ job, result, profile, country: "KG", description });
  const countryLabel = countryName("KG", lang);
  expect(letter).toEqual({
    lang,
    subject: lang === "ru" ? `Отклик на вакансию «${job.title}»` : `Application for ${job.title}`,
    body: templateLetter({
      ...job,
      ...result,
      profile,
      description,
      lang,
      country: "Kyrgyzstan",
      countryLabel,
    }),
  });
  expect(letter.body).toContain(`${countryLabel} (UTC+6)`);
});

const item: FeedItem = {
  job: {
    ...job,
    source: "himalayas",
    externalId: "1",
    url: "https://example.org/1",
    location: { kind: "worldwide" },
    seniority: [],
    salary: null,
    publishedAt: new Date("2026-12-01"),
    expiresAt: new Date("2027-01-29"),
    skills: [],
  },
  result: { ...result, verdict: "maybe", countryBlocked: false, missingOptional: [] },
};

test("packing replaces only the top-level send data and preserves the input and variants", () => {
  const send: SendContacts = {
    email: "qa+jobs@example.org",
    telegram: "@Acme_Hiring",
    spam: "Please mention the word Sky and tag QA42 — спасибо за отклик!",
  };
  const variant = { ...item, job: { ...item.job, externalId: "2" } };
  const items = [{ ...item, send, variants: [variant] }, item];
  const original = structuredClone(items);
  const packed = packSend(items);
  expect(items).toEqual(original);
  expect(packed).toEqual([{ ...item, variants: [variant], contact: expect.any(String) }, item]);
  expect(unpackContact(packed[0]?.contact)).toEqual(send);
  const payload = JSON.stringify(packed);
  expect(payload).not.toContain(send.email);
  expect(payload).not.toContain("Acme_Hiring");
});

test.each([
  { email: "qa@example.org", telegram: null },
  { email: null, telegram: "@Acme_Hiring" },
])("single contact round-trips: %o", (send) => {
  expect(unpackContact(packSend([{ ...item, send }])[0]?.contact)).toEqual(send);
});

test.each([
  undefined,
  "",
  "%%%bad%%%",
  "not-a-contact",
  "e30=",
  "W10=",
  "bnVsbA==",
  "////",
])("invalid contact %s returns null", (contact) => {
  expect(unpackContact(contact)).toBeNull();
});
