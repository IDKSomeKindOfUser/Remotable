import { expect, test } from "vitest";
import { extractSkills } from "@/skills/extract";

const title = "Разработчик серверных приложений";

test.each([
  "Будет плюсом:",
  "Плюсом будет:",
  "Будет преимуществом:",
  "Преимуществом будет:",
  "Как плюс:",
  "Желательно:",
  "Приветствуется:",
  "Не обязательно:",
  "Необязательно:",
])("15.3 rules 8 and 14: %s makes the following skill optional", (header) => {
  expect(extractSkills(title, `${header}\nDocker`)).toEqual([{ name: "Docker", required: false }]);
});

test("15.3 rules 8 and 14: known section headers work without colons", () => {
  const description = "Будет плюсом\nDocker\n🧩 Что нужно знать\nPython";
  expect(extractSkills(title, description)).toHaveLength(2);
  expect(extractSkills(title, description)).toEqual(
    expect.arrayContaining([
      { name: "Docker", required: false },
      { name: "Python", required: true },
    ]),
  );
});

test.each([
  ". ",
  "; ",
])("15.3 rule 14: an inline marker after %j applies from that sentence to the end of the line", (separator) => {
  const description = [
    "Требования",
    `Обязательно знание Python${separator}Опыт с Docker и Redis плюсом будет. Также полезен React.`,
    "Для работы нужно знание Django.",
  ].join("\n");

  expect(extractSkills(title, description)).toEqual(
    expect.arrayContaining([
      { name: "Python", required: true },
      { name: "Docker", required: false },
      { name: "Redis", required: false },
      { name: "React", required: false },
      { name: "Django", required: true },
    ]),
  );
});

test("15.3 rule 14: a Russian optional mention overrides intro and duties, while requirements take precedence", () => {
  const description = [
    "У нас есть сервисы на Docker.",
    "Обязанности",
    "Поддерживать React-приложения.",
    "Требования",
    "Знание Python.",
    "Плюсом будут Docker, React и Python.",
  ].join("\n");

  expect(extractSkills(title, description)).toEqual(
    expect.arrayContaining([
      { name: "Docker", required: false },
      { name: "React", required: false },
      { name: "Python", required: true },
    ]),
  );
});

test("15.3 rule 14: a required mention still wins in an English post", () => {
  const description =
    "We deploy all of our services with Docker.\nNice to have:\nDocker and Redis.";
  expect(extractSkills("Software Engineer", description)).toEqual(
    expect.arrayContaining([
      { name: "Docker", required: true },
      { name: "Redis", required: false },
    ]),
  );
});
