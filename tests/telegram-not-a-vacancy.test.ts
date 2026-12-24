import { expect, test } from "vitest";
import { fromChannelPost } from "@/sources/telegram";

const post = (text: string) =>
  fromChannelPost({ id: "jobs/1", date: "2026-12-20T10:00:00Z", text });

test.each([
  "Сегодня мы нашли для вас 4115 вакансий из них для:\n🪲 QA engineer - 602\n📋 Project manager - 600\n⚙️ DevOps - 601",
  "Ищем в команду:\n1. Python разработчик\n2. QA инженер\nУдалённо",
  "Ищу работу, Python разработчик, удалённо, опыт 3 года",
  "Python разработчик\nВ поиске работы, рассматриваю предложения",
])("skips a post that is not one vacancy: %s", (text) => {
  expect(post(text)).toBeNull();
});

test("keeps a vacancy with a numbered list of tasks", () => {
  expect(
    post("Python разработчик\nУдалённо\nЗадачи:\n1. Писать код\n2. Помогать QA инженерам")?.title,
  ).toBe("Python разработчик");
});

test.each([
  ["QA инженер\nГород: Бишкек\nФормат: офис, удалённо не рассматриваем", "office"],
  ["QA инженер\nМосква, первый месяц офис, далее гибрид. Полной удаленки нет", "hybrid"],
  ["Python разработчик\nМосква, не удалёнка, офис", "office"],
  ["Системный администратор\nФормат: офис\nПоддержка удалённых серверов", "office"],
  ["Backend Developer\nLocation: Berlin, office\nExperience with remote teams is a plus", "office"],
  ["Backend Developer\nBerlin office, no remote", "office"],
])("does not call a job remote in %s", (text, format) => {
  expect(post(text)?.workFormat).toBe(format);
});

test.each([
  "Go разработчик\nУдалённо, не офис",
  "Backend Developer\nJoin our remote team",
  "Python разработчик\nОфис в Москве не обязателен, можно удалённо",
])("still calls the job remote in %s", (text) => {
  const job = post(text);
  expect(job).not.toBeNull();
  expect(job?.workFormat).toBeUndefined();
});
