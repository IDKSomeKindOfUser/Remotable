import { countries, type TContinentCode, type TCountryCode } from "countries-list";

const onContinents = (...continents: TContinentCode[]) =>
  Object.keys(countries).filter((code) =>
    continents.includes(countries[code as TCountryCode].continent),
  );

const EUROPE = onContinents("EU");
const EUROPEAN_UNION =
  "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE".split(" ");
const MIDDLE_EAST = "AE BH IL IQ IR JO KW LB OM PS QA SA SY TR YE".split(" ");
const NORTHERN_AMERICA = ["BM", "CA", "GL", "PM", "US"];
const AMERICAS = onContinents("NA", "SA");

const PLACES: [RegExp, string[]][] = [
  ...Object.entries(countries).map(([code, { name }]): [RegExp, string[]] => [
    new RegExp(`(?<!\\bnew )\\b${name.replace(/[.()]/g, "\\$&")}(?!\\p{L})`, "iu"),
    [code],
  ]),
  [/\bUSA?\b|\bU\.S\.|\bUnited States\b/, ["US"]],
  [/\bUK\b|\bU\.K\.|\bGreat Britain\b/, ["GB"]],
  [/\bUAE\b/, ["AE"]],
  [/\bEU\b|\bEuropean Union\b/i, EUROPEAN_UNION],
  [/\bEurope\b/i, EUROPE],
  [/\bEMEA\b/i, [...EUROPE, ...onContinents("AF"), ...MIDDLE_EAST]],
  [/(?<!\bSouth )\bAfrica\b/i, onContinents("AF")],
  [/\bAsia\b/i, onContinents("AS")],
  [/\bAPAC\b/i, onContinents("AS", "OC")],
  [/\bOceania\b/i, onContinents("OC")],
  [/\bNorth America\b/i, ["CA", "MX", "US"]],
  [/\bAmericas\b/i, AMERICAS],
  [
    /\bLatin America\b|\bLATAM\b/i,
    AMERICAS.filter((country) => !NORTHERN_AMERICA.includes(country)),
  ],
];

/** ISO codes of all countries and regions named in the text, in alphabetical order. */
export function countriesIn(text: string): string[] {
  return [
    ...new Set(PLACES.filter(([pattern]) => pattern.test(text)).flatMap(([, codes]) => codes)),
  ].sort();
}
