export const MIN_SALARY = 1000;

export function checkSalary(raw: string): { value: number | null; error: "nan" | "low" | null } {
  const cleaned = raw.replace(/[\s,]/g, "");
  if (cleaned === "") return { value: null, error: null };
  if (!/^\d+$/.test(cleaned)) return { value: null, error: "nan" };
  const value = Number(cleaned);
  if (value < MIN_SALARY) return { value: null, error: "low" };
  return { value, error: null };
}
