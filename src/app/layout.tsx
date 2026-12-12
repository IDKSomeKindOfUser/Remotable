import type { Metadata } from "next";
import { Geologica, Onest } from "next/font/google";
import { cookies } from "next/headers";
import { parseTheme, THEME_COOKIE } from "./_components/theme";
import "./globals.css";

const display = Geologica({
  subsets: ["latin", "cyrillic"],
  weight: ["600", "700", "800"],
  variable: "--font-display",
  display: "swap",
});

const body = Onest({
  subsets: ["latin", "cyrillic"],
  weight: ["400", "500", "600"],
  variable: "--font-body",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Remotable",
  description: "Remote tech jobs matched to your stack.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);

  return (
    <html lang="en" className={`${display.variable} ${body.variable}`} data-theme={theme}>
      <body>{children}</body>
    </html>
  );
}
