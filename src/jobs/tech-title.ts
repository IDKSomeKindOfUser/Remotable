const TECH_TITLE =
  /developer|engineer|programmer|devops|\bsre\b|architect|data scien|machine learning|\bqa\b/i;

const RU_TECH_TITLE =
  /разработ|программист|тестировщик|аналитик|архитектор|тимлид|техлид|(?:системн|сетев)\p{L}*\s+администратор|администратор\p{L}*\s+баз\s+данных/iu;

const ENGINEER = /(?<![\p{L}])инженер\p{L}*/iu;
const ENGINEER_CONTEXT =
  /devops|(?<![\p{L}])qa(?![\p{L}])|(?<![\p{L}])sre(?![\p{L}])|сетев|систем|данных|программ|тестир|автоматиз|linux|облач|инфраструктур/iu;
const ENGINEER_IT = /(?<![A-Za-zА-Яа-яЁё])(?:IT|ИТ)(?![A-Za-zА-Яа-яЁё])/u;
const ENGINEER_PO = /(?<![\p{L}])ПО(?![\p{L}])/u;
const ENGINEER_ML = /(?<![A-Za-z])ML(?![A-Za-z])/u;

const OPEN_APPLICATION =
  /general (?:job )?(?:inquiry|application)|always hiring|(?:open|speculative) application|talent (?:pool|community|network)/i;

/** An invitation to send a resume "just in case", with no vacancy behind it. */
export function isOpenApplication(title: string): boolean {
  return OPEN_APPLICATION.test(title);
}

export function isTechTitle(title: string): boolean {
  if (TECH_TITLE.test(title) || RU_TECH_TITLE.test(title)) return true;
  return (
    ENGINEER.test(title) &&
    (ENGINEER_CONTEXT.test(title) ||
      ENGINEER_IT.test(title) ||
      ENGINEER_PO.test(title) ||
      ENGINEER_ML.test(title))
  );
}
