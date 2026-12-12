export const THEME_COOKIE = "remotable_theme";

export type Theme = "light" | "dark";

/** The saved choice, or undefined when the visitor has not chosen and the system decides. */
export function parseTheme(raw: string | undefined): Theme | undefined {
  return raw === "light" || raw === "dark" ? raw : undefined;
}
