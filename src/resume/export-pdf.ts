import React from "react";
import type { ResumeBlock } from "@/resume/document";

type ResumeFonts = { regular: string; bold: string };

const registeredFamilies = new Map<string, string>();
let familyCount = 0;

function hyphenate(word: string): string[] {
  if (word.length <= 40) return [word];
  return Array.from(word).flatMap((char) => [char, ""]);
}

export async function resumePdf(
  blocks: ResumeBlock[],
  fonts: ResumeFonts = {
    regular: "/fonts/NotoSans-Regular.ttf",
    bold: "/fonts/NotoSans-Bold.ttf",
  },
): Promise<Blob> {
  const { Document, Font, Page, StyleSheet, Text, View, pdf } = await import("@react-pdf/renderer");

  Font.registerHyphenationCallback(hyphenate);

  const fontKey = `${fonts.regular}\n${fonts.bold}`;
  let fontFamily = registeredFamilies.get(fontKey);
  if (fontFamily === undefined) {
    familyCount += 1;
    fontFamily = `ResumeFont${familyCount}`;
    Font.register({
      family: fontFamily,
      fonts: [
        { src: fonts.regular, fontWeight: "normal" },
        { src: fonts.bold, fontWeight: "bold" },
      ],
    });
    registeredFamilies.set(fontKey, fontFamily);
  }

  const styles = StyleSheet.create({
    page: {
      padding: 48,
      fontFamily,
      fontSize: 10,
      color: "#000000",
    },
    name: {
      fontSize: 20,
      fontWeight: "bold",
      marginBottom: 8,
    },
    heading: {
      fontSize: 12,
      fontWeight: "bold",
      marginTop: 12,
      marginBottom: 4,
    },
    paragraph: {
      fontSize: 10,
      marginBottom: 2,
    },
    bullet: {
      flexDirection: "row",
      marginBottom: 2,
    },
    bulletText: {
      flex: 1,
    },
    space: {
      height: 8,
    },
  });

  const children = blocks.map((block, index) => {
    const key = String(index);
    if (block.kind === "space") {
      return React.createElement(View, { key, style: styles.space });
    }
    if (block.kind === "name") {
      return React.createElement(Text, { key, style: styles.name }, block.text);
    }
    if (block.kind === "heading") {
      return React.createElement(Text, { key, style: styles.heading }, block.text);
    }
    if (block.kind === "bullet") {
      return React.createElement(
        View,
        { key, style: styles.bullet },
        React.createElement(Text, null, "• "),
        React.createElement(Text, { style: styles.bulletText }, block.text),
      );
    }
    return React.createElement(Text, { key, style: styles.paragraph }, block.text);
  });

  const document = React.createElement(
    Document,
    null,
    React.createElement(Page, { size: "A4", style: styles.page }, children),
  );

  return pdf(document).toBlob();
}
