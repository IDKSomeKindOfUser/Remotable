const TECH_TITLE =
  /developer|engineer|programmer|devops|\bsre\b|architect|data scien|machine learning|\bqa\b/i;

const OPEN_APPLICATION =
  /general (?:job )?(?:inquiry|application)|always hiring|(?:open|speculative) application|talent (?:pool|community|network)/i;

/** An invitation to send a resume "just in case", with no vacancy behind it. */
export function isOpenApplication(title: string): boolean {
  return OPEN_APPLICATION.test(title);
}

export function isTechTitle(title: string): boolean {
  return TECH_TITLE.test(title);
}
