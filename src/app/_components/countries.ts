import { countries } from "countries-list";
import type { Lang } from "@/i18n/messages";

export type CountryOption = { code: string; name: string };

/** Every country from the list, sorted by its English name. */
export const COUNTRY_OPTIONS: CountryOption[] = Object.entries(countries)
  .map(([code, country]) => ({ code, name: country.name }))
  .sort((a, b) => a.name.localeCompare(b.name, "en"));

const NAME_BY_CODE = new Map(COUNTRY_OPTIONS.map((country) => [country.code, country.name]));

let ruRegions: Intl.DisplayNames | undefined;

function ruRegionNames(): Intl.DisplayNames {
  ruRegions ??= new Intl.DisplayNames(["ru"], { type: "region" });
  return ruRegions;
}

/** The name of an ISO 3166-1 alpha-2 code, if the list knows it. */
export function countryName(code: string, lang: Lang = "en"): string | undefined {
  const upper = code.toUpperCase();
  if (!NAME_BY_CODE.has(upper)) return undefined;
  if (lang === "ru") return ruRegionNames().of(upper) ?? NAME_BY_CODE.get(upper);
  return NAME_BY_CODE.get(upper);
}

/** The country list with names in the given language, sorted by those names. */
export function countryOptions(lang: Lang = "en"): CountryOption[] {
  if (lang === "en") return COUNTRY_OPTIONS;
  return COUNTRY_OPTIONS.map((country) => ({
    code: country.code,
    name: countryName(country.code, lang) ?? country.name,
  })).sort((a, b) => a.name.localeCompare(b.name, lang));
}
