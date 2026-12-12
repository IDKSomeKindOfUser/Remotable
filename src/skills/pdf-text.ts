type TextPiece = { str?: string; hasEOL?: boolean };

/**
 * Reads the text layer of a PDF. Scanned pages have no text layer and give
 * an empty string. Runs in the browser and in Node; the parser works in the
 * same thread, so no worker file has to be served.
 */
export async function pdfText(data: Uint8Array): Promise<string> {
  const scope = globalThis as { pdfjsWorker?: unknown };
  // The worker module sets globalThis.pdfjsWorker, which pdf.js then uses in this thread.
  if (scope.pdfjsWorker === undefined) await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");

  // pdf.js takes ownership of the buffer, so it gets a copy.
  const task = getDocument({ data: data.slice() });
  try {
    const pdf = await task.promise;
    const pages: string[] = [];
    for (let number = 1; number <= pdf.numPages; number += 1) {
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      pages.push(
        (content.items as TextPiece[])
          .map((item) => (item.str ?? "") + (item.hasEOL ? "\n" : ""))
          .join(""),
      );
    }
    return pages.join("\n").trim();
  } finally {
    await task.destroy();
  }
}
