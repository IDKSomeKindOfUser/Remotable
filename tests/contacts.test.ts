import { expect, test } from "vitest";
import { contactsFromText } from "@/letters/template";
import { messages } from "@/sources/telegram";
import samples from "../evals/contacts.json";

const none = { email: null, telegram: null, applyUrl: null };

test("contact evaluation covers 20 different posts", () => {
  expect(samples).toHaveLength(20);
  expect(new Set(samples.map((row) => row.id)).size).toBe(20);
});

test.each(samples)("contacts in $id", ({ text, expected }) => {
  expect(contactsFromText(text)).toEqual(expected);
});

test.each([
  "Реклама: @adverts\nПодписаться @vacancies\nSupport: help@example.org",
  "Контакт: @abc, @12345, @posting_bot",
  "Apply: javascript:void(0)\nApply: http://example.org/form",
  "Telegram: https://t.me/channel/234\nTelegram: https://t.me/+invite",
  "Контакт: https://t.me.example.org/recruiter",
  "More info: https://example.org\nApply: see original post",
])("ignores unrelated or unusable contacts in %s", (text) => {
  expect(contactsFromText(text)).toEqual(none);
});

test("keeps the first contact of each kind and strips sentence punctuation", () => {
  expect(
    contactsFromText(
      "Контакты:\nDev+QA@example.org, hr@example.org.\nTelegram: https://t.me/Team_HR.\nApply: https://example.org/apply?a=1&b=2",
    ),
  ).toEqual({
    email: "Dev+QA@example.org",
    telegram: "@Team_HR",
    applyUrl: "https://example.org/apply?a=1&b=2",
  });
});

test("Telegram preserves the destination of a labeled application link", () => {
  const [post] = messages(
    '<div data-post="jobs/42"><div class="tgme_widget_message_text" dir="auto">DevOps<br><a href="https://example.org/jobs/42">Откликнуться</a></div></div>',
  );
  if (!post) throw new Error("Missing Telegram post");
  expect(post.text).toContain("https://example.org/jobs/42");
  expect(contactsFromText(post.text)).toEqual({ ...none, applyUrl: "https://example.org/jobs/42" });
});
