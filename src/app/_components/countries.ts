import { countries } from "countries-list";

export type CountryOption = { code: string; name: string };

/** Every country from the list, sorted by its English name. */
export const COUNTRY_OPTIONS: CountryOption[] = Object.entries(countries)
  .map(([code, country]) => ({ code, name: country.name }))
  .sort((a, b) => a.name.localeCompare(b.name));

const NAME_BY_CODE = new Map(COUNTRY_OPTIONS.map((country) => [country.code, country.name]));

/** The English name of an ISO 3166-1 alpha-2 code, if the list knows it. */
export function countryName(code: string): string | undefined {
  return NAME_BY_CODE.get(code.toUpperCase());
}
