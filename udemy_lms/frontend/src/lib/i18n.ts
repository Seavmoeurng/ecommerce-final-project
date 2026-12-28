import { km, kmPatterns } from "@/lib/locales/km";

export type Language = "en" | "km";

export const LANGUAGE_COOKIE = "udemy_lang";
// Some browsers have no Khmer date format; en-GB keeps the day before the month there too.
export const LOCALES: Record<Language, string[]> = { en: ["en-US"], km: ["km-KH", "en-GB"] };

type Value = string | number | null | undefined;

export function parseLanguage(value: string | undefined): Language {
  return value === "km" ? "km" : "en";
}

function fill(template: string, values: Value[]): string {
  return template.replace(/\{(\d)\}/g, (_, index) => String(values[Number(index)] ?? ""));
}

/**
 * The English sentence is the key, so a missing translation still shows readable English.
 * {0}, {1}... are filled with the extra arguments, in whatever order the language needs.
 */
export function translate(language: Language, text: string, ...values: Value[]): string {
  if (language === "km") {
    if (Object.hasOwn(km, text)) return fill(km[text], values);
    for (const [pattern, template] of kmPatterns) {
      const match = pattern.exec(text);
      if (match) return fill(template, match.slice(1));
    }
  }
  return values.length > 0 ? fill(text, values) : text;
}
