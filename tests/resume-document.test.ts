import { expect, test } from "vitest";
import { resumeBlocks, resumeFileName } from "@/resume/document";

test.each(["", " \t\r\n\r \n", "\u0000\u000B\uE000"])("blank input %j gives no blocks", (text) => {
  expect(resumeBlocks(text)).toEqual([]);
});

test("keeps every line in order, including repeated text, wrapped lines and internal spaces", () => {
  const text =
    "\r\n \t\r  Алёна\tОрлова  \r\n\r\n \t\rО себе:\n" +
    "  Пишу  на C++ & Go — «Ёж»  \rза 50 000 ₽.\nза 50 000 ₽.\n\n" +
    "•Без пробела\r\n  -  C++ - main\n\t\n";

  expect(resumeBlocks(text)).toEqual([
    { kind: "name", text: "Алёна Орлова" },
    { kind: "space" },
    { kind: "heading", text: "О себе:" },
    { kind: "paragraph", text: "Пишу  на C++ & Go — «Ёж»" },
    { kind: "paragraph", text: "за 50 000 ₽." },
    { kind: "paragraph", text: "за 50 000 ₽." },
    { kind: "space" },
    { kind: "bullet", text: "Без пробела" },
    { kind: "bullet", text: "C++ - main" },
  ]);
});

test("removes all invalid XML controls and private-use characters inside text", () => {
  const controls = Array.from({ length: 32 }, (_, code) => String.fromCharCode(code))
    .filter((char) => !["\t", "\n", "\r"].includes(char))
    .join("");
  expect(resumeBlocks(`Skills\nA${controls}B\uE000C\uF0B7D\uF8FFE`)).toEqual([
    { kind: "heading", text: "Skills" },
    { kind: "paragraph", text: "ABCDE" },
  ]);
});

test.each([
  "•",
  "◦",
  "▪",
  "·",
  "●",
  "\uF0B7",
])("recognizes %s with or without a space", (marker) => {
  expect(resumeBlocks(`  ${marker}Skills\n${marker} Опыт работы:`)).toEqual([
    { kind: "bullet", text: "Skills" },
    { kind: "bullet", text: "Опыт работы:" },
  ]);
});

test.each(["-", "–", "—", "*"])("requires a space after the %s prefix", (marker) => {
  expect(resumeBlocks(`${marker} 5%\n${marker}5%\n${marker}\tGo`)).toEqual([
    { kind: "bullet", text: "5%" },
    { kind: "paragraph", text: `${marker}5%` },
    { kind: "bullet", text: "Go" },
  ]);
});

test.each([
  "•",
  "◦",
  "▪",
  "·",
  "●",
  "-",
  "–",
  "—",
  "*",
  "\uF0B7",
])("attaches a lone %s to the next non-blank line and drops a trailing marker", (marker) => {
  expect(resumeBlocks(` ${marker} \r\n\n \t\nProjects\nNext line\n\n${marker}\n \n`)).toEqual([
    { kind: "bullet", text: "Projects" },
    { kind: "paragraph", text: "Next line" },
  ]);
});

test.each([
  "Summary",
  "About",
  "Profile",
  "Experience",
  "Work experience",
  "Employment",
  "Education",
  "Skills",
  "Technical skills",
  "Projects",
  "Languages",
  "Contacts",
  "Certificates",
  "Achievements",
  "Courses",
  "О себе",
  "Профиль",
  "Опыт",
  "Опыт работы",
  "Образование",
  "Навыки",
  "Ключевые навыки",
  "Проекты",
  "Языки",
  "Контакты",
  "Сертификаты",
  "Достижения",
  "Курсы",
  "Дополнительная информация",
])("recognizes the section %s and preserves spelling and punctuation", (title) => {
  const variant = `${title.toLowerCase()}:`;
  expect(resumeBlocks(`${title}\n${variant}`)).toEqual([
    { kind: "heading", text: title },
    { kind: "heading", text: variant },
  ]);
});

test.each([
  "оПыТ рАбОтЫ / Work EXPERIENCE:",
  "Навыки / Skills",
  "Языки / Languages:",
])("preserves the bilingual heading %s", (text) => {
  expect(resumeBlocks(text)).toEqual([{ kind: "heading", text }]);
});

test("accepts uppercase headings through 40 characters", () => {
  const limit = `A ${"B".repeat(38)}`;
  expect(resumeBlocks(`ПРОЧИЙ ОПЫТ\nOTHER WORK:\n${limit}\n${limit}B`)).toEqual([
    { kind: "heading", text: "ПРОЧИЙ ОПЫТ" },
    { kind: "heading", text: "OTHER WORK:" },
    { kind: "heading", text: limit },
    { kind: "paragraph", text: `${limit}B` },
  ]);
});

test.each([
  "TOOLS",
  "Other WORK",
  "OTHER WORK 2",
  "OTHER, WORK",
  "OTHER @WORK",
  "OTHER WORK.",
  "OTHER WORK;",
  "Skills and tools",
  "Опыт работы в команде",
])("keeps %s as a paragraph after the first line", (text) => {
  expect(resumeBlocks(`Profile\n${text}`)).toEqual([
    { kind: "heading", text: "Profile" },
    { kind: "paragraph", text },
  ]);
});

test.each([
  "One Two Three Four Five Six",
  "А".repeat(60),
  "ИВАН",
  "Ирина О’Нил",
])("allows %s as a name only on the first non-blank line", (text) => {
  expect(resumeBlocks(`\n \t\r\n${text}\n${text}`)).toEqual([
    { kind: "name", text },
    { kind: "paragraph", text },
  ]);
});

test.each([
  "One Two Three Four Five Six Seven",
  "А".repeat(61),
  "Иван 2",
  "Иван, Петров",
  "a@b.test",
])("rejects %s as a name without promoting the next line", (text) => {
  expect(resumeBlocks(`${text}\nЛена Орлова`)).toEqual([
    { kind: "paragraph", text },
    { kind: "paragraph", text: "Лена Орлова" },
  ]);
});

test.each(["pdf", "docx"] as const)("sanitizes the name before adding .%s", (extension) => {
  const text = ' . ..  Алё\u0000на\\/:*?"<>|   Ор\u001Fлова ...  ';
  expect(resumeFileName([{ kind: "name", text }], extension)).toBe(`Алёна Орлова.${extension}`);
  expect(resumeFileName([{ kind: "name", text: "А".repeat(61) }], extension)).toBe(
    `${"А".repeat(60)}.${extension}`,
  );
  expect(resumeFileName([{ kind: "name", text: ' .\\/:*?"<>|\u0000. ' }], extension)).toBe(
    `resume.${extension}`,
  );
  expect(resumeFileName([{ kind: "paragraph", text: "Алёна" }], extension)).toBe(
    `resume.${extension}`,
  );
  expect(resumeFileName([], extension)).toBe(`resume.${extension}`);
});
