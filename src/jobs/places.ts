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

/** CIS member states named by СНГ in Russian job posts. */
export const CIS_COUNTRIES = ["AM", "AZ", "BY", "KG", "KZ", "MD", "RU", "TJ", "UZ"];

function withWordBounds(source: string): RegExp {
  return new RegExp(`(?<![\\p{L}])(?:${source})(?![\\p{L}])`, "iu");
}

const RU_COUNTRIES: [code: string, pattern: RegExp][] = [
  ["RU", withWordBounds("Росси(?:я|и|ю|ей|е)|РФ")],
  ["BY", withWordBounds("Беларус\\p{L}*|Белорусс\\p{L}*|РБ")],
  ["KZ", withWordBounds("Казахстан\\p{L}*")],
  ["KG", withWordBounds("Кыргызстан\\p{L}*|Киргиз\\p{L}*")],
  ["UZ", withWordBounds("Узбекистан\\p{L}*")],
  ["AM", withWordBounds("Армени(?:я|и|ю|ей|е)")],
  ["GE", withWordBounds("Грузи(?:я|и|ю|ей|е)")],
  ["RS", withWordBounds("Серби(?:я|и|ю|ей|е)")],
  ["CY", withWordBounds("Кипр\\p{L}*")],
  ["TR", withWordBounds("Турци(?:я|и|ю|ей|е)")],
  ["AE", withWordBounds("ОАЭ")],
  ["PL", withWordBounds("Польш(?:а|и|у|ей|е)")],
  ["UA", withWordBounds("Украин(?:а|ы|е|у|ой)")],
];

/** ISO codes of the countries written in Russian in the text. */
export function russianCountriesIn(text: string): string[] {
  return [
    ...new Set(RU_COUNTRIES.filter(([, pattern]) => pattern.test(text)).map(([code]) => code)),
  ].sort();
}

export type City = { name: string; country: string };

const CITIES: [name: string, country: string, source: string][] = [
  ["Москва", "RU", "Москв(?:а|е|ы|у|ой|ою)"],
  ["Санкт-Петербург", "RU", "(?:Санкт[\\s-]?Петербург\\p{L}*|СПб|Питер\\p{L}*)"],
  ["Новосибирск", "RU", "Новосибирск\\p{L}*"],
  ["Екатеринбург", "RU", "Екатеринбург\\p{L}*"],
  ["Казань", "RU", "Казан(?:ь|и|ью)"],
  ["Нижний Новгород", "RU", "Нижн(?:ий|его|ем|яя|ей)\\s+Новгород\\p{L}*"],
  ["Краснодар", "RU", "Краснодар\\p{L}*"],
  ["Минск", "BY", "Минск\\p{L}*"],
  ["Бишкек", "KG", "Бишкек\\p{L}*"],
  ["Ош", "KG", "Ош(?:а|е|у|ем|и)?"],
  ["Алматы", "KZ", "Алматы|Алма-Ат(?:а|ы|е)"],
  ["Астана", "KZ", "Астан(?:а|е|ы|у|ой)"],
  ["Ташкент", "UZ", "Ташкент\\p{L}*"],
  ["Ереван", "AM", "Ереван\\p{L}*"],
  ["Тбилиси", "GE", "Тбилиси"],
  ["Белград", "RS", "Белград\\p{L}*"],
  ["Лимассол", "CY", "Лимассол\\p{L}*"],
];

const CITY_PATTERNS = CITIES.map(([name, country, source]) => ({
  name,
  country,
  pattern: withWordBounds(source),
  full: new RegExp(`^(?:${source})$`, "iu"),
}));

/** The first city from the Russian city list in the text. */
export function findCity(text: string): (City & { index: number }) | null {
  let found: (City & { index: number }) | null = null;
  for (const city of CITY_PATTERNS) {
    const match = city.pattern.exec(text);
    if (match && (found === null || match.index < found.index)) {
      found = { name: city.name, country: city.country, index: match.index };
    }
  }
  return found;
}

/** Whether the whole text is one city from the Russian city list. */
export function isCityName(text: string): boolean {
  const trimmed = text.trim();
  return CITY_PATTERNS.some((city) => city.full.test(trimmed));
}
