import { expect, test, vi } from "vitest";

const deleted: string[] = [];
const store = {
  get: (name: string) => (name === "remotable_session" ? { value: "token" } : undefined),
  delete: (name: string) => {
    deleted.push(name);
  },
};

vi.mock("next/headers", () => ({ cookies: async () => store }));
vi.mock("@/db/client", () => ({ sharedDatabase: async () => ({}) }));
vi.mock("@/account/session", async (original) => ({
  ...(await original<typeof import("@/account/session")>()),
  deleteSession: async () => {},
}));

test("signing out clears the session and the skills of this browser", async () => {
  const { signOutAction } = await import("@/app/actions");
  await signOutAction();
  expect(deleted).toContain("remotable_session");
  expect(deleted).toContain("remotable_skills");
});
