import type { LetterProfile } from "./template";

/** Browser storage key for the cover letter details of a visitor. */
export const DETAILS_KEY = "remotable_profile";

/** Longest text the "About you" field accepts, same as the server action. */
export const ABOUT_MAX = 300;

/** Puts the signed-in GitHub profile into an empty GitHub field. */
export function withGithub(details: LetterProfile, login: string): LetterProfile {
  if (details.github.trim() !== "") return details;
  return { ...details, github: `https://github.com/${login}` };
}

export const EMPTY_DETAILS: LetterProfile = {
  name: "",
  about: "",
  github: "",
  portfolio: "",
};

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function empty(): LetterProfile {
  return { ...EMPTY_DETAILS };
}

/** The details kept in this browser, empty strings when missing, broken or blocked. */
export function readDetails(): LetterProfile {
  try {
    const raw = localStorage.getItem(DETAILS_KEY);
    if (raw === null) return empty();
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== "object") return empty();
    const data = parsed as Record<string, unknown>;
    return {
      name: text(data.name),
      about: text(data.about),
      github: text(data.github),
      portfolio: text(data.portfolio),
    };
  } catch {
    return empty();
  }
}

/** Saves the details in this browser. Silently does nothing when storage is blocked. */
export function writeDetails(details: LetterProfile): void {
  try {
    localStorage.setItem(DETAILS_KEY, JSON.stringify(details));
  } catch {
    // Storage can be blocked or full; the form keeps working for this visit.
  }
}

/** Removes the details from this browser. Silently does nothing when storage is blocked. */
export function clearDetails(): void {
  try {
    localStorage.removeItem(DETAILS_KEY);
  } catch {
    // Storage can be disabled; there is nothing else to clear.
  }
}
