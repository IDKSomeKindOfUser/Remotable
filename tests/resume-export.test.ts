import { resolve } from "node:path";
import { strFromU8, unzipSync } from "fflate";
import { expect, test } from "vitest";
import type { ResumeBlock } from "@/resume/document";
import { resumeDocx } from "@/resume/export-docx";
import { resumePdf } from "@/resume/export-pdf";
import { pdfText } from "@/skills/pdf-text";

const fonts = {
  regular: resolve("public/fonts/NotoSans-Regular.ttf"),
  bold: resolve("public/fonts/NotoSans-Bold.ttf"),
};

const blocks: ResumeBlock[] = [
  { kind: "name", text: "Алёна Орлова" },
  { kind: "heading", text: "Опыт работы / Experience:" },
  { kind: "bullet", text: "Проект «Ёж» — 50 000 ₽" },
  { kind: "bullet", text: "C++ & Go < 5% > 2%" },
  { kind: "space" },
  { kind: "paragraph", text: "Проверила отчёт." },
  { kind: "heading", text: "Skills" },
  { kind: "paragraph", text: "Go, SQL" },
];

async function docxXml(input: ResumeBlock[]) {
  const blob = await resumeDocx(input);
  expect(blob).toBeInstanceOf(Blob);
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  expect(files["[Content_Types].xml"]).toBeDefined();
  const document = files["word/document.xml"];
  if (!document) throw new Error("Missing word/document.xml");
  const xml = strFromU8(document);
  expect(xml).toMatch(/<w:document\b[\s\S]*<w:body>[\s\S]*<\/w:body>\s*<\/w:document>/);
  const size = xml.match(/<w:pgSz\b[^>]*>/)?.[0];
  expect(size).toMatch(/\bw:w="11906"/);
  expect(size).toMatch(/\bw:h="168(?:38|39|40)"/);
  return xml;
}

function paragraphText(paragraph: string) {
  return Array.from(paragraph.matchAll(/<w:t\b[^>]*>([^<]*)<\/w:t>/g), (match) => match[1])
    .join("")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

test("DOCX preserves text and uses heading styles and Word numbering on the corresponding paragraphs", async () => {
  const xml = await docxXml(blocks);
  const paragraphs = xml.match(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g) ?? [];
  const content = paragraphs.filter(paragraphText);
  expect(content.map(paragraphText)).toEqual(
    blocks.flatMap((block) => (block.kind === "space" ? [] : [block.text])),
  );
  for (const index of [0, 1, 5]) {
    expect(content[index]).toMatch(/<w:pStyle\b[^>]*\bw:val="Heading[1-9]"/);
  }
  for (const index of [2, 3]) {
    expect(content[index]).toMatch(
      /<w:numPr>[\s\S]*?<w:numId\b[^>]*\bw:val="[1-9]\d*"[\s\S]*?<\/w:numPr>/,
    );
  }
  for (const index of [0, 1, 4, 5, 6]) {
    expect(content[index]).not.toContain("<w:numPr");
  }
});

test("an empty DOCX still has an A4 document body", async () => {
  const xml = await docxXml([]);
  expect(paragraphText(xml)).toBe("");
});

async function readPdf(input: ResumeBlock[]) {
  const blob = await resumePdf(input, fonts);
  expect(blob).toBeInstanceOf(Blob);
  const data = new Uint8Array(await blob.arrayBuffer());
  const text = await pdfText(data);
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data });
  try {
    const pdf = await task.promise;
    expect(pdf.numPages).toBeGreaterThan(0);
    for (let number = 1; number <= pdf.numPages; number += 1) {
      const { width, height } = (await pdf.getPage(number)).getViewport({ scale: 1 });
      expect(width).toBeCloseTo((210 * 72) / 25.4, 0);
      expect(height).toBeCloseTo((297 * 72) / 25.4, 0);
    }
    return { text, pages: pdf.numPages };
  } finally {
    await task.destroy();
  }
}

test("A4 PDF contains the original text in order and a visible marker for each bullet", async () => {
  const { text } = await readPdf(blocks);
  expect(text.replace(/\s+/g, " ").replace(/• /g, "•")).toBe(
    "Алёна Орлова Опыт работы / Experience: •Проект «Ёж» — 50 000 ₽ •C++ & Go < 5% > 2% Проверила отчёт. Skills Go, SQL",
  );
});

test("a long PDF spans multiple A4 pages and retains every numbered line in order", async () => {
  const lines = Array.from({ length: 180 }, (_, index) => `Строка ${index + 1} — отчёт`);
  const { text, pages } = await readPdf(lines.map((line) => ({ kind: "paragraph", text: line })));
  expect(pages).toBeGreaterThan(1);
  expect(text.replace(/\s+/g, " ")).toBe(lines.join(" "));
}, 20_000);

test("both exporters retain a long unbroken word", async () => {
  const word = "x".repeat(1000);
  const input: ResumeBlock[] = [{ kind: "paragraph", text: word }];
  expect(paragraphText(await docxXml(input))).toBe(word);
  const { text } = await readPdf(input);
  expect(text.replace(/\s/g, "")).toBe(word);
});

test("an empty PDF still has a readable A4 page", async () => {
  const { text } = await readPdf([]);
  expect(text).toBe("");
});
