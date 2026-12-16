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

// State codes that are also country codes ("Berlin, DE", "Remote, IN") are left out:
// they are more often the country than the state.
const US_STATES =
  "AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC"
    .split(" ")
    .filter((code) => !(code in countries));

const PLACES: [RegExp, string[]][] = [
  ...Object.entries(countries).map(([code, { name }]): [RegExp, string[]] => [
    new RegExp(`(?<!\\bnew )\\b${name.replace(/[.()]/g, "\\$&")}(?!\\p{L})`, "iu"),
    [code],
  ]),
  [new RegExp(`,(?:\\s*)(?:${US_STATES.join("|")})\\b`), ["US"]],
  [/\b(?:Berlin|Munich|Hamburg|Frankfurt|Cologne|Leipzig|Dusseldorf|Stuttgart)\b/i, ["DE"]],
  [/\b(?:London|Manchester|Edinburgh)\b/i, ["GB"]],
  [/\bParis\b/i, ["FR"]],
  [/\b(?:Amsterdam|Rotterdam)\b/i, ["NL"]],
  [/\b(?:Madrid|Barcelona)\b/i, ["ES"]],
  [/\bLisbon\b/i, ["PT"]],
  [/\bDublin\b/i, ["IE"]],
  [/\bZurich\b/i, ["CH"]],
  [/\bVienna\b/i, ["AT"]],
  [/\bStockholm\b/i, ["SE"]],
  [/\b(?:Warsaw|Krakow)\b/i, ["PL"]],
  [/\b(?:Toronto|Vancouver|Montreal)\b/i, ["CA"]],
  [/\b(?:New York|San Francisco|Los Angeles|Seattle|Austin|Boston|Chicago|Denver)\b/i, ["US"]],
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
