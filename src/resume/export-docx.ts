import type { ResumeBlock } from "@/resume/document";

export async function resumeDocx(blocks: ResumeBlock[]): Promise<Blob> {
  const { Document, HeadingLevel, Packer, Paragraph, TextRun } = await import("docx");

  const children = blocks.map((block) => {
    if (block.kind === "space") return new Paragraph({});
    if (block.kind === "name") {
      return new Paragraph({
        heading: HeadingLevel.HEADING_1,
        children: [new TextRun(block.text)],
      });
    }
    if (block.kind === "heading") {
      return new Paragraph({
        heading: HeadingLevel.HEADING_2,
        children: [new TextRun(block.text)],
      });
    }
    if (block.kind === "bullet") {
      return new Paragraph({
        bullet: { level: 0 },
        children: [new TextRun(block.text)],
      });
    }
    return new Paragraph({ children: [new TextRun(block.text)] });
  });

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: { font: "Calibri", size: 22, color: "000000" },
        },
        heading1: {
          run: { font: "Calibri", size: 40, bold: true, color: "000000" },
          paragraph: { spacing: { after: 120 } },
        },
        heading2: {
          run: { font: "Calibri", size: 24, bold: true, color: "000000" },
          paragraph: { spacing: { before: 240, after: 80 } },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 1134, right: 1134, bottom: 1134, left: 1134 },
          },
        },
        children,
      },
    ],
  });

  return Packer.toBlob(doc);
}
