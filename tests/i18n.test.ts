import { describe, expect, test } from "vitest";
import { countryName, countryOptions } from "@/app/_components/countries";
import { locationText, postedText, salaryText } from "@/app/_components/format";
import { LANG_COOKIE, LANGS, messages, parseLang } from "@/i18n/messages";

/** Every path of the message tree with the kind of value at its end. */
function paths(node: unknown, prefix = ""): string[] {
  if (typeof node === "string") return [`${prefix}:string`];
  if (typeof node === "function") return [`${prefix}:function`];
  return Object.entries(node as Record<string, unknown>)
    .flatMap(([key, value]) => paths(value, prefix === "" ? key : `${prefix}.${key}`))
    .sort();
}

function strings(node: unknown): string[] {
  if (typeof node === "string") return [node];
  if (typeof node === "function") return [];
  return Object.values(node as Record<string, unknown>).flatMap(strings);
}

describe("parseLang", () => {
  test("knows en and ru, everything else is English", () => {
    expect(LANG_COOKIE).toBe("remotable_lang");
    expect(LANGS).toEqual(["en", "ru"]);
    expect(parseLang("ru")).toBe("ru");
    expect(parseLang("en")).toBe("en");
    expect(parseLang(undefined)).toBe("en");
    expect(parseLang("")).toBe("en");
    expect(parseLang("de")).toBe("en");
    expect(parseLang("RU")).toBe("en");
  });
});

describe("messages", () => {
  test("both languages have exactly the same keys and kinds of values", () => {
    expect(paths(messages("ru"))).toEqual(paths(messages("en")));
  });

  test("no message is empty", () => {
    for (const lang of LANGS) {
      for (const text of strings(messages(lang))) expect(text.trim()).not.toBe("");
    }
  });

  test("the Russian messages are really in Russian", () => {
    const en = strings(messages("en"));
    const ru = strings(messages("ru"));
    expect(ru).toHaveLength(en.length);
    const same = ru.filter((text, index) => text === en[index]);
    // Only names and symbols may stay as they are, such as "Remotable", "EN" or "RU".
    expect(same.length).toBeLessThanOrEqual(8);
    const cyrillic = ru.filter((text) => /\p{Script=Cyrillic}/u.test(text));
    expect(cyrillic.length).toBeGreaterThan(ru.length * 0.8);
  });
});

describe("formatting in Russian", () => {
  test("location", () => {
    expect(locationText({ kind: "worldwide" }, "ru")).toBe("Весь мир");
    expect(locationText({ kind: "unknown" }, "ru")).toBe("Место не указано");
    expect(locationText({ kind: "countries", countries: ["KG"] }, "ru")).toBe("Киргизия");
    const many = (n: number) => ({
      kind: "countries" as const,
      countries: Array.from({ length: n }, () => "US"),
    });
    expect(locationText(many(2), "ru")).toBe("2 страны");
    expect(locationText(many(5), "ru")).toBe("5 стран");
    expect(locationText(many(21), "ru")).toBe("21 страна");
    expect(locationText(many(12), "ru")).toBe("12 стран");
  });

  test("location in English is unchanged and is the default", () => {
    expect(locationText({ kind: "worldwide" })).toBe("Worldwide");
    expect(locationText({ kind: "countries", countries: ["US", "CA"] }, "en")).toBe("2 countries");
  });

  test("salary", () => {
    const pay = (min: number | null, max: number | null, period = "annual") => ({
      min,
      max,
      currency: "USD",
      period,
    });
    expect(salaryText(pay(50000, 70000), "ru")).toBe("$50k–70k / год");
    expect(salaryText(pay(50000, null, "monthly"), "ru")).toBe("от $50k / месяц");
    expect(salaryText(pay(null, 70000, "hourly"), "ru")).toBe("до $70k / час");
    expect(salaryText(pay(null, null), "ru")).toBeNull();
    expect(salaryText(pay(50000, 70000))).toBe("$50k–70k / year");
  });

  test("posted", () => {
    const now = new Date("2026-12-10T12:00:00Z");
    const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);
    expect(postedText(ago(0), "ru", now)).toBe("сегодня");
    expect(postedText(ago(1), "ru", now)).toBe("вчера");
    expect(postedText(ago(3), "ru", now)).toBe("3 дня назад");
    expect(postedText(ago(3), "en", now)).toBe("3 days ago");
  });

  test("country names", () => {
    expect(countryName("KG")).toBe("Kyrgyzstan");
    expect(countryName("kg", "ru")).toBe("Киргизия");
    expect(countryName("ZZ", "ru")).toBeUndefined();
  });

  test("country options follow the language order", () => {
    const en = countryOptions("en");
    const ru = countryOptions("ru");
    expect(ru).toHaveLength(en.length);
    const [first, last] = [en[0], en.at(-1)];
    if (!first || !last) throw new Error("no countries");
    expect(first.name < last.name).toBe(true);
    const names = ru.map((country) => country.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "ru")));
  });
});
