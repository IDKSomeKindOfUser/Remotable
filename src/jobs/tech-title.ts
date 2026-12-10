const TECH_TITLE =
  /developer|engineer|programmer|devops|\bsre\b|architect|data scien|machine learning|\bqa\b/i;

export function isTechTitle(title: string): boolean {
  return TECH_TITLE.test(title);
}
