import { expect, test } from "vitest";
import { mailLink } from "@/letters/send";

const email = "hr@example.com";

test("encodes each mailto component and keeps the address separator literal", () => {
  const subject = "Отклик & ? # =";
  const body = "Привет 👋 & ? # =";
  expect(mailLink("hr+jobs?x&y#z@example.com", subject, body)).toBe(
    `mailto:hr%2Bjobs%3Fx%26y%23z@example.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`,
  );
});

test("sends mixed LF and CRLF line breaks as single CRLF pairs", () => {
  expect(mailLink(email, "Developer", "First\nSecond\r\n\nLast\r\n")).toBe(
    `mailto:${email}?subject=Developer&body=First%0D%0ASecond%0D%0A%0D%0ALast%0D%0A`,
  );
});

test("never cuts a long Russian letter", () => {
  const body = "Добрый день! ".repeat(400);
  expect(mailLink(email, "Developer", body)).toBe(
    `mailto:${email}?subject=Developer&body=${encodeURIComponent(body)}`,
  );
});

test.each([
  { field: "subject", subject: "Job\uD800", body: "Hello" },
  { field: "body", subject: "Job", body: "Hello\uDC00" },
])("tolerates a lone surrogate in the $field", ({ subject, body }) => {
  expect(() => mailLink(email, subject, body)).not.toThrow();
});
