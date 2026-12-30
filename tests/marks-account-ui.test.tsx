// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AccountControls } from "@/app/_components/account-controls";
import { SkillsEditor } from "@/app/_components/skills-editor";
import { ACCOUNT_KEY } from "@/marks/account";
import { MARKS_KEY, saveMarks } from "@/marks/browser";
import { HIDDEN_COOKIE, type Mark } from "@/marks/marks";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const owner = "42";
const mark: Mark = {
  kind: "hidden",
  at: Date.UTC(2026, 11, 30),
  keys: ["a"],
  title: "Developer",
  company: "Acme",
  url: "https://example.com/1",
};
const queue = [{ time: mark.at, keys: mark.keys, mark }];
const reply = () => Response.json({ marks: [{ ...mark, changed: mark.at }] });
const snapshot = () => [
  localStorage.getItem(MARKS_KEY),
  localStorage.getItem(ACCOUNT_KEY),
  // With a stopped clock happy-dom keeps a removed cookie, but empty.
  new RegExp(`${HIDDEN_COOKIE}=[^;]`).test(document.cookie),
];

beforeEach(() => {
  vi.useFakeTimers({ now: mark.at });
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  saveMarks([mark], mark.at);
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify({ owner, queue }));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  // biome-ignore lint/suspicious/noDocumentCookie: clear the test cookie between cases.
  document.cookie = `${HIDDEN_COOKIE}=; Path=/; Max-Age=0`;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function submitSignOut(send: typeof fetch) {
  vi.stubGlobal("fetch", send);
  const atAction: ReturnType<typeof snapshot>[] = [];
  const signOut = vi.fn(async () => {
    atAction.push(snapshot());
  });
  const account = { owner, login: "octo", signOut };
  render(<AccountControls lang="en" enabled {...account} />);
  const button = screen.getByRole<HTMLButtonElement>("button", { name: "Sign out" });
  if (!button.form) throw new Error("Missing sign-out form");
  const form = button.form;
  await act(async () => {
    fireEvent.submit(form);
  });
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith(
    "/marks",
    expect.objectContaining({
      body: JSON.stringify({ owner, ops: queue }),
    }),
  );
  return atAction;
}

test("successful sign-out forgets marks before the server action", async () => {
  const calls = await submitSignOut(vi.fn(async () => reply()));
  expect(calls).toEqual([[null, null, false]]);
});

test.each([401, 500])("sign-out after %s keeps marks and still runs the action", async (status) => {
  const before = snapshot();
  const calls = await submitSignOut(vi.fn(async () => new Response(null, { status })));
  expect(calls).toEqual([before]);
  expect(snapshot()).toEqual(before);
});

test("sign-out waits at most three seconds and a late success cannot forget marks", async () => {
  const before = snapshot();
  let resolve!: (response: Response) => void;
  const pending = new Promise<Response>((done) => {
    resolve = done;
  });
  const calls = await submitSignOut(vi.fn(() => pending));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(2999);
  });
  expect(calls).toEqual([]);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });
  expect(calls).toEqual([before]);
  await act(async () => {
    resolve(reply());
  });
  expect(calls).toEqual([before]);
  expect(localStorage.getItem(MARKS_KEY)).toBe(before[0]);
  expect(localStorage.getItem(ACCOUNT_KEY)).not.toBeNull();
  expect(document.cookie).toContain(HIDDEN_COOKIE);
});

test("a successful sync with a new queued edit keeps the marks on sign-out", async () => {
  const edit = { ...mark, kind: "applied" as const };
  const next = { time: mark.at + 1, keys: edit.keys, mark: edit };
  const calls = await submitSignOut(
    vi.fn(async () => {
      saveMarks([edit], mark.at);
      localStorage.setItem(ACCOUNT_KEY, JSON.stringify({ owner, queue: [...queue, next] }));
      return reply();
    }),
  );
  expect(calls).toEqual([
    [JSON.stringify([edit]), JSON.stringify({ owner, queue: [next] }), false],
  ]);
});

test.each([
  {
    lang: "en",
    open: "Add skills",
    remove: "Delete my data",
    confirm: "Delete everything",
    word: /\bmarks\b/i,
    fails: false,
  },
  {
    lang: "ru",
    open: "Добавить навыки",
    remove: "Удалить мои данные",
    confirm: "Удалить всё",
    word: /отметки/i,
    fails: false,
  },
  {
    lang: "en",
    open: "Add skills",
    remove: "Delete my data",
    confirm: "Delete everything",
    word: /\bmarks\b/i,
    fails: true,
  },
] as const)("deletion in $lang, failure $fails", async ({
  lang,
  open,
  remove,
  confirm,
  word,
  fails,
}) => {
  const before = snapshot();
  if (fails) vi.spyOn(console, "error").mockImplementation(() => {});
  const onDelete = vi.fn(async () => {
    if (fails) throw new Error("database down");
  });
  render(
    <SkillsEditor
      lang={lang}
      skills={[]}
      account={{ resume: null, onSave: async () => true, onDelete }}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: open }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.click(dialog.getByRole("button", { name: remove }));
  expect(dialog.getByText(word, { selector: "p" })).toBeTruthy();
  expect(snapshot()).toEqual(before);
  await act(async () => {
    fireEvent.click(dialog.getByRole("button", { name: confirm }));
  });
  expect(onDelete).toHaveBeenCalledTimes(1);
  expect(snapshot()).toEqual(fails ? before : [null, null, false]);
});
