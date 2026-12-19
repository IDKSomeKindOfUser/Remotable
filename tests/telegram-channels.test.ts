import { expect, test, vi } from "vitest";
import { collectTelegram } from "@/sources/telegram";

const newChannels = [
  "wntddev",
  "jobs_in_it_remoute",
  "devops_jobs_vakansii",
  "job_python",
  "remote_devops_jobs",
  "Jobs_global_startups",
];

function previewPost(channel: string, id: number, title: string) {
  const date = new Date(Date.UTC(2026, 11, 18, 0, id)).toISOString();
  return [
    `<div data-post="${channel}/${id}">`,
    `<div class="tgme_widget_message_text js-message_text" dir="auto">${title}</div>`,
    `<time datetime="${date}"></time></div>`,
  ].join("");
}

test("collects one vacancy from each selected new Telegram channel", async () => {
  const fetchText = vi.fn(async (url: string) => {
    const channel = new URL(url).pathname.split("/").at(-1) ?? "";
    if (!newChannels.includes(channel)) return "";
    return previewPost(channel, 1, "Backend Developer<br>Location: Worldwide<br>Remote");
  });

  const jobs = await collectTelegram(fetchText);

  expect(jobs.map((job) => job.externalId).sort()).toEqual(
    newChannels.map((channel) => `${channel}/1`).sort(),
  );
  expect(jobs.map((job) => job.url).sort()).toEqual(
    newChannels.map((channel) => `https://t.me/${channel}/1`).sort(),
  );
  for (const channel of newChannels) {
    expect(
      fetchText.mock.calls.filter(([url]) => url === `https://t.me/s/${channel}`),
    ).toHaveLength(1);
  }
});

test("a failed channel leaves results from other channels available", async () => {
  const jobs = await collectTelegram(async (url) => {
    if (url.endsWith("/Remoteit")) throw new Error("offline");
    if (url.endsWith("/job_python")) {
      return previewPost("job_python", 1, "Example Studio<br>Python Developer<br>Гибрид, Бишкек");
    }
    return "";
  });

  expect(jobs).toMatchObject([
    {
      externalId: "job_python/1",
      title: "Python Developer",
      company: "Example Studio",
      workFormat: "hybrid",
      city: "Бишкек",
      location: { kind: "countries", countries: ["KG"] },
    },
  ]);
});

test("checks at most the 20 newest posts of a new channel", async () => {
  const channel = "wntddev";
  const posts = Array.from({ length: 22 }, (_, index) =>
    previewPost(channel, index + 1, "Backend Developer<br>Удалённо"),
  ).join("");

  const jobs = await collectTelegram(async (url) => (url.endsWith(`/${channel}`) ? posts : ""));

  expect(jobs).toHaveLength(20);
  expect(jobs.map((job) => Number(job.externalId.split("/")[1])).sort((a, b) => a - b)).toEqual(
    Array.from({ length: 20 }, (_, index) => index + 3),
  );
});
