import { countries } from "countries-list";

/** ISO names that differ from the ones in countries-list. */
export const OTHER_NAMES: Record<string, string> = {
  "Bonaire, Sint Eustatius and Saba": "BQ",
  "Brunei Darussalam": "BN",
  Congo: "CG",
  "Congo, The Democratic Republic of the": "CD",
  Curaçao: "CW",
  "Côte d'Ivoire": "CI",
  "Falkland Islands (Malvinas)": "FK",
  "Holy See (Vatican City State)": "VA",
  "Lao People's Democratic Republic": "LA",
  "Micronesia, Federated States of": "FM",
  "Palestine, State of": "PS",
  Pitcairn: "PN",
  "Russian Federation": "RU",
  Réunion: "RE",
  "Saint Barthélemy": "BL",
  "Saint Helena, Ascension and Tristan da Cunha": "SH",
  "Saint Martin (French part)": "MF",
  "Sint Maarten (Dutch part)": "SX",
  "Syrian Arab Republic": "SY",
  "Timor-Leste": "TL",
  Turkey: "TR",
  "United States Minor Outlying Islands": "UM",
  "Virgin Islands, British": "VG",
  "Virgin Islands, U.S.": "VI",
  "Åland Islands": "AX",
};

const codeByName = new Map([
  ...Object.entries(countries).map(([code, country]) => [country.name, code] as const),
  ...Object.entries(OTHER_NAMES),
]);

export function countryCode(name: string): string | undefined {
  return codeByName.get(name.trim());
}
