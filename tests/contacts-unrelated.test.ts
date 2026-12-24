import { expect, test } from "vitest";
import { contactsFromText } from "@/letters/template";

const none = { email: null, telegram: null, applyUrl: null };

test.each([
  "If you need an accommodation during the application process, contact accommodations@acme.com.",
  "To request assistance because of a disability, email your resume and request to people@acme.com.",
  "Our recruiters only write to you from addresses ending in @acme.com.",
  "After you apply, we contact you only by email: messages originate from an @acme.com email address (e.g jsmith@acme.com).",
  "Contact us only through @acme-group.com emails.",
  "Applying? Questions about personal data go to privacy@acme.com.",
  "Report recruitment fraud: contact security@acme.com.",
  "By applying you accept our notice: https://acme.com/legal/privacy-policy",
  "Связаться по вопросам обработки персональных данных: dpo@acme.ru",
])("does not offer a contact that is not for applications: %s", (text) => {
  expect(contactsFromText(text)).toEqual(none);
});

test("keeps the recruiter when the same line also mentions accommodations", () => {
  expect(
    contactsFromText(
      "Need an accommodation? Contact access@acme.com. Send your resume to jobs@acme.com.",
    ),
  ).toEqual({ ...none, email: "jobs@acme.com" });
});

test("keeps a Telegram name at the end of a sentence", () => {
  expect(contactsFromText("Резюме присылайте @anna_hr. Ждём!").telegram).toBe("@anna_hr");
});
