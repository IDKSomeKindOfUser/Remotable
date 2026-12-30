import { countryName } from "@/app/_components/countries";
import { type JobLanguage, jobLanguageOf } from "@/jobs/job";
import { type LetterProfile, templateLetter } from "./template";

export type ComposeJob = {
  title: string;
  company: string;
  language?: JobLanguage;
  description?: string;
};

export type ComposeResult = {
  matched: string[];
  missingRequired: string[];
};

export type ComposeInput = {
  job: ComposeJob;
  result: ComposeResult;
  profile?: LetterProfile;
  /** Country code or name chosen in the filter. */
  country?: string;
  /** The posting text, read for its language and the anti-spam sentence. */
  description?: string;
};

export type ComposedLetter = {
  lang: JobLanguage;
  subject: string;
  body: string;
};

/** Builds the subject and body of the letter in the language of the vacancy. */
export function composeLetter(input: ComposeInput): ComposedLetter {
  const { job, result, profile, country, description } = input;
  const posting = description ?? job.description ?? "";
  const lang = jobLanguageOf({ title: job.title, description: posting, language: job.language });
  const title = job.title.trim();
  const subject = lang === "ru" ? `Отклик на вакансию «${title}»` : `Application for ${title}`;
  const countryValue = country?.trim() || undefined;
  const englishCountry =
    countryValue === undefined ? undefined : (countryName(countryValue, "en") ?? countryValue);
  const countryLabel =
    countryValue === undefined ? undefined : (countryName(countryValue, lang) ?? countryValue);
  return {
    lang,
    subject,
    body: templateLetter({
      title: job.title,
      company: job.company,
      matched: result.matched,
      missingRequired: result.missingRequired,
      country: englishCountry,
      countryLabel,
      profile,
      description: posting,
      lang,
    }),
  };
}
