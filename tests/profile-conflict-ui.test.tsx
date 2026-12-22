// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { type SkillsAccount, SkillsEditor } from "@/app/_components/skills-editor";
import { DETAILS_KEY, EMPTY_DETAILS } from "@/letters/details";
import { parseUserSkills, serializeUserSkills, USER_SKILLS_COOKIE } from "@/skills/user-skills";

const { refresh, showToast } = vi.hoisted(() => ({ refresh: vi.fn(), showToast: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/app/_components/toast", () => ({ showToast }));

const conflict =
  "Your profile was changed in another tab or on another device. Your edits are still here.";
const overwrite = "Save my version anyway";
const localDetails = JSON.stringify({ ...EMPTY_DETAILS, name: "Browser name" });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  localStorage.removeItem(DETAILS_KEY);
  // biome-ignore lint/suspicious/noDocumentCookie: clear the skills cookie written by the test.
  document.cookie = `${USER_SKILLS_COOKIE}=; Path=/; Max-Age=0`;
});

function savedSkills() {
  const pair = document.cookie
    .split("; ")
    .find((part) => part.startsWith(`${USER_SKILLS_COOKIE}=`));
  return parseUserSkills(pair?.slice(USER_SKILLS_COOKIE.length + 1));
}

function openEditor(version?: string | null) {
  const onSave = vi.fn<(payload: unknown) => Promise<boolean | "conflict">>();
  const onDelete = vi.fn(async () => {});
  const page = (
    version: string | null | undefined,
    skills: string[],
    resume: string,
    name: string,
  ) => {
    const account = {
      resume,
      details: { ...EMPTY_DETAILS, name },
      ...(version === undefined ? {} : { version }),
      onSave,
      onDelete,
    } as SkillsAccount;
    return <SkillsEditor lang="en" skills={skills} account={account} />;
  };
  const view = render(page(version, ["Python"], "Original server resume", "Original server name"));
  const open = () => fireEvent.click(screen.getByRole("button", { name: "Edit skills" }));
  open();
  const dialog = screen.getByRole<HTMLDialogElement>("dialog", { name: "Your skills" });
  const fields = within(dialog);

  return {
    onSave,
    open,
    dialog,
    fields,
    resume: fields.getByLabelText<HTMLTextAreaElement>("Paste your resume"),
    name: fields.getByLabelText<HTMLInputElement>("Name"),
    save: () => fields.getByRole<HTMLButtonElement>("button", { name: "Save skills" }),
    update: (version: string) =>
      view.rerender(page(version, ["Go"], "New server resume", "New server name")),
  };
}

async function click(button: HTMLElement) {
  await act(async () => {
    fireEvent.click(button);
  });
}

it.each([
  [null, { version: null }],
  [undefined, {}],
])("includes the optional version in the save payload (%s)", async (version, versionField) => {
  const editor = openEditor(version);
  editor.onSave.mockResolvedValue(true);

  await click(editor.save());

  expect(editor.onSave).toHaveBeenCalledExactlyOnceWith({
    skills: ["Python"],
    resume: "Original server resume",
    details: { ...EMPTY_DETAILS, name: "Original server name" },
    ...versionField,
  });
});

it("keeps the opening version and draft on conflict, and only overwrites with explicit confirmation", async () => {
  // biome-ignore lint/suspicious/noDocumentCookie: prime the skills cookie to detect changes on failure.
  document.cookie = `${USER_SKILLS_COOKIE}=${serializeUserSkills(["Go"])}; Path=/`;
  localStorage.setItem(DETAILS_KEY, localDetails);
  const editor = openEditor("opening-version");
  editor.onSave.mockResolvedValue("conflict");
  fireEvent.change(editor.resume, { target: { value: "Laptop draft resume" } });
  fireEvent.change(editor.name, { target: { value: "Laptop draft name" } });
  fireEvent.change(editor.fields.getByLabelText("Add a skill"), { target: { value: "react" } });
  fireEvent.click(editor.fields.getByRole("button", { name: "Add" }));
  const draft = {
    skills: ["Python", "React"],
    resume: "Laptop draft resume",
    details: { ...EMPTY_DETAILS, name: "Laptop draft name" },
  };

  editor.update("refreshed-while-open");
  await click(editor.save());

  expect(editor.onSave).toHaveBeenNthCalledWith(1, { ...draft, version: "opening-version" });
  expect(editor.dialog.open).toBe(true);
  expect(editor.resume.value).toBe(draft.resume);
  expect(editor.name.value).toBe(draft.details.name);
  expect(editor.fields.getByRole("button", { name: "Remove React" })).toBeTruthy();
  expect(editor.fields.getByRole("status").textContent).toBe(conflict);
  expect(savedSkills()).toEqual(["Go"]);
  expect(localStorage.getItem(DETAILS_KEY)).toBe(localDetails);
  expect(showToast).not.toHaveBeenCalled();
  expect(refresh).toHaveBeenCalledTimes(1);

  editor.update("refreshed-after-conflict");
  await click(editor.save());
  expect(editor.onSave).toHaveBeenNthCalledWith(2, { ...draft, version: "opening-version" });

  const overwriteButton = () =>
    editor.fields.getByRole<HTMLButtonElement>("button", { name: overwrite });
  const pending = Promise.withResolvers<boolean | "conflict">();
  editor.onSave.mockReturnValueOnce(pending.promise);
  overwriteButton().focus();
  expect(document.activeElement).toBe(overwriteButton());
  await click(overwriteButton());
  expect(editor.onSave).toHaveBeenNthCalledWith(3, {
    ...draft,
    version: "refreshed-after-conflict",
  });
  expect(overwriteButton().disabled).toBe(true);
  await act(async () => pending.resolve("conflict"));

  expect(editor.dialog.open).toBe(true);
  expect(editor.fields.getByRole("status").textContent).toBe(conflict);
  expect(editor.resume.value).toBe(draft.resume);
  expect(editor.name.value).toBe(draft.details.name);
  expect(savedSkills()).toEqual(["Go"]);
  expect(localStorage.getItem(DETAILS_KEY)).toBe(localDetails);
  expect(showToast).not.toHaveBeenCalled();
  expect(refresh).toHaveBeenCalledTimes(3);

  editor.update("refreshed-after-second-conflict");
  editor.onSave.mockResolvedValueOnce(true);
  await click(overwriteButton());
  expect(editor.onSave).toHaveBeenNthCalledWith(4, {
    ...draft,
    version: "refreshed-after-second-conflict",
  });
  expect(editor.dialog.open).toBe(false);
  expect(savedSkills()).toEqual(draft.skills);
  expect(localStorage.getItem(DETAILS_KEY)).toBeNull();
  expect(showToast).toHaveBeenCalledExactlyOnceWith("Skills saved");
  expect(refresh).toHaveBeenCalledTimes(4);
});

it("opens with the latest saved profile after cancelling a conflicted draft", async () => {
  const editor = openEditor("old");
  editor.onSave.mockResolvedValueOnce("conflict");
  fireEvent.change(editor.resume, { target: { value: "Abandoned draft" } });

  await click(editor.save());
  expect(editor.fields.getByRole("button", { name: overwrite })).toBeTruthy();
  editor.update("new");
  fireEvent.click(editor.fields.getByRole("button", { name: "Cancel" }));
  editor.open();

  expect(editor.fields.getByLabelText<HTMLTextAreaElement>("Paste your resume").value).toBe(
    "New server resume",
  );
  expect(editor.fields.getByLabelText<HTMLInputElement>("Name").value).toBe("New server name");
  expect(editor.fields.getByRole("button", { name: "Remove Go" })).toBeTruthy();
  expect(editor.fields.queryByRole("button", { name: overwrite })).toBeNull();
  expect(editor.fields.getByRole("status").textContent).toBe("");
  editor.onSave.mockResolvedValueOnce(true);
  await click(editor.save());
  expect(editor.onSave).toHaveBeenNthCalledWith(2, expect.objectContaining({ version: "new" }));
});

it("keeps the draft and reports the existing error if the save request rejects", async () => {
  localStorage.setItem(DETAILS_KEY, localDetails);
  const editor = openEditor("old");
  editor.onSave.mockRejectedValueOnce(new Error("Database unavailable"));
  fireEvent.change(editor.resume, { target: { value: "Draft after network failure" } });
  fireEvent.change(editor.name, { target: { value: "Draft name" } });

  await click(editor.save());

  expect(editor.dialog.open).toBe(true);
  expect(editor.resume.value).toBe("Draft after network failure");
  expect(editor.name.value).toBe("Draft name");
  expect(editor.fields.getByRole("status").textContent).toBe(
    "Could not save. Sign in again and retry.",
  );
  expect(editor.fields.queryByRole("button", { name: overwrite })).toBeNull();
  expect(savedSkills()).toEqual([]);
  expect(localStorage.getItem(DETAILS_KEY)).toBe(localDetails);
  expect(showToast).not.toHaveBeenCalled();
  expect(refresh).not.toHaveBeenCalled();
});

it("announces the conflict and offers overwrite in Russian", async () => {
  const onSave = vi.fn<(payload: unknown) => Promise<boolean | "conflict">>();
  onSave.mockResolvedValue("conflict");
  const account = {
    resume: null,
    version: null,
    onSave,
    onDelete: vi.fn(async () => {}),
  } as SkillsAccount;
  render(<SkillsEditor lang="ru" skills={["Python"]} account={account} />);
  fireEvent.click(screen.getByRole("button", { name: "Изменить навыки" }));
  const dialog = within(screen.getByRole("dialog", { name: "Ваши навыки" }));

  await click(dialog.getByRole("button", { name: "Сохранить навыки" }));

  expect(dialog.getByRole("status").textContent).toBe(
    "Профиль изменён в другой вкладке или на другом устройстве. Ваши правки остались здесь.",
  );
  expect(dialog.getByRole("button", { name: "Всё равно сохранить мою версию" })).toBeTruthy();
});
