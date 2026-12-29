import { describe, expect, test } from "vitest";
import { isClosedPost, isPastDeadline } from "@/sources/closed";
import { collectTelegram, TELEGRAM_CHANNELS } from "@/sources/telegram";

describe("isClosedPost", () => {
  test.each([
    "Вакансия закрыта",
    "закрыто",
    "Набор завершён",
    "Position filled",
    "  CLOSED!  ",
  ])("recognizes a status on its own line: %s", (status) => {
    expect(isClosedPost(`QA Engineer\n${status}\nRemote, full time`)).toBe(true);
  });

  test.each([
    "ЗАКРЫТО: ищем инженера по тестированию",
    "[CLOSED] Frontend developer at Finch",
    "Спасибо за отклики, позиция уже закрыта.",
    "На стажировку набор закрыт, всем ответим завтра.",
    "Thanks for applying. The role has been filled.",
    "For this internship, applications are closed.",
  ])("recognizes a closure notice: %s", (text) => {
    expect(isClosedPost(text)).toBe(true);
  });

  test.each([
    "Вакансия ещё не закрыта, пишите в личку.",
    "The position is not filled yet.",
    "We have not closed the search. The role is still open.",
    "Нужен опыт с closed-source библиотеками.",
    "Мы развиваем закрытый клуб для дизайнеров.",
    "Сделка закрыта, теперь расширяем команду.",
    "As a sales engineer you will close deals.",
    "The role is filled with challenges.",
    "Help us launch a closed beta of our product.",
  ])("keeps an open vacancy: %s", (text) => {
    expect(isClosedPost(text)).toBe(false);
  });
});

const lastOpenInstant = new Date("2026-12-15T23:59:59.999Z");
const nextDay = new Date("2026-12-16T00:00:00Z");

describe("isPastDeadline", () => {
  test.each([
    "Отклики принимаются до 15 декабря 2026",
    "Дедлайн: 15.12.2026",
    "Срок актуальности вакансии — 15/12/26",
    "Apply by 2026-12-15",
    "Application deadline: 15/12/26",
    "Valid until 15.12.2026",
    "Apply by 15 December 2026",
  ])("expires at the next UTC midnight: %s", (line) => {
    const text = `Data engineer\n${line}\nRemote`;
    expect(isPastDeadline(text, lastOpenInstant)).toBe(false);
    expect(isPastDeadline(text, nextDay)).toBe(true);
  });

  test.each([
    "Apply by 2026-12-17",
    "Дедлайн: 15 декабря",
    "Отклики принимаются до 15.12",
    "Application deadline: 29/02/26",
    "Дедлайн: 31 апреля 2026",
    "Valid until 2026-13-01",
    "Apply by\n2026-12-15",
    "15 декабря 2026",
    "Start date: 2026-12-15",
    "Опубликовано 15.12.2026",
    "Salary: $15,000 per month",
    "Phone: +7 915 122 0260",
  ])("does not expire the post: %s", (text) => {
    expect(isPastDeadline(text, nextDay)).toBe(false);
  });

  test("finds a deadline after an unrelated date and an incomplete cue", () => {
    const text = "Posted 2026-12-01\nApply by 15 December\nApplication deadline: 2026-12-15";
    expect(isPastDeadline(text, nextDay)).toBe(true);
  });
});

describe("collectTelegram", () => {
  test.each(
    TELEGRAM_CHANNELS,
  )("filters each post in %s using the supplied clock", async (channel) => {
    const heading =
      channel === "Remoteit"
        ? "PYTHON DEVELOPER | GLOBAL | Finch"
        : "Python Developer<br>Location: Worldwide<br>Remote";
    const post = (id: number, status: string) =>
      [
        `<div data-post="${channel}/${id}">`,
        `<div class="tgme_widget_message_text" dir="auto">${heading}<br>${status}</div>`,
        '<time datetime="2026-12-10T12:00:00Z"></time></div>',
      ].join("");
    const page =
      post(1, "Вакансия закрыта") +
      post(2, "Apply by 2026-12-15") +
      post(3, "The position is not filled yet.");
    const fetchText = async (url: string) => (url === `https://t.me/s/${channel}` ? page : "");

    const open = await collectTelegram(fetchText, lastOpenInstant);
    const expired = await collectTelegram(fetchText, nextDay);
    expect(open.map((job) => job.externalId).sort()).toEqual([`${channel}/2`, `${channel}/3`]);
    expect(expired.map((job) => job.externalId)).toEqual([`${channel}/3`]);
  });
});
