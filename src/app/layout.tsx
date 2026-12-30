import type { Metadata } from "next";
import { Geologica, Onest } from "next/font/google";
import { cookies } from "next/headers";
import { LANG_COOKIE, messages, parseLang } from "@/i18n/messages";
import { parseTheme, THEME_COOKIE } from "./_components/theme";
import { Toaster } from "./_components/toast";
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

export async function generateMetadata(): Promise<Metadata> {
  const lang = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  return { description: messages(lang).meta.description };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const store = await cookies();
  const theme = parseTheme(store.get(THEME_COOKIE)?.value);
  const lang = parseLang(store.get(LANG_COOKIE)?.value);

  return (
    <html lang={lang} className={`${display.variable} ${body.variable}`} data-theme={theme}>
      <body>
        {/* Not in the metadata: Next.js drops that title for a moment on every navigation. */}
        <title>Remotable</title>
        {children}
        <Toaster />
      </body>
    </html>
  );
}
