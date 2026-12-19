import type { Job } from "@/jobs/job";
import * as aidevjobs from "./aidevjobs";
import * as arbeitnow from "./arbeitnow";
import * as aijobs from "./artificialintelligencejobs";
import * as company from "./company-sites";
import * as himalayas from "./himalayas";
import * as hn from "./hn";
import * as level from "./level-jobs";
import * as remoteok from "./remoteok";
import * as telegram from "./telegram";
import * as wwr from "./wwr";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function boardFromUrl(boards: company.Board[], url: string): company.Board {
  const token = decodeURIComponent(new URL(url).pathname.split("/").filter(Boolean)[0] ?? "");
  const board = boards.find((item) => item.token.toLowerCase() === token.toLowerCase());
  if (!board) throw new Error(`Unknown company board for ${url}`);
  return board;
}

function parseCompany(raw: unknown): Job {
  if (!isRecord(raw)) throw new Error("Company item is not an object");
  if ("absolute_url" in raw) {
    const item = company.greenhouseJobSchema.parse(raw);
    return company.toGreenhouseJob(
      item,
      boardFromUrl(company.GREENHOUSE_BOARDS, item.absolute_url),
    );
  }
  if ("hostedUrl" in raw) {
    const item = company.leverJobSchema.parse(raw);
    return company.toLeverJob(item, boardFromUrl(company.LEVER_BOARDS, item.hostedUrl));
  }
  if ("jobUrl" in raw) {
    const item = company.ashbyJobSchema.parse(raw);
    return company.toAshbyJob(item, boardFromUrl(company.ASHBY_BOARDS, item.jobUrl));
  }
  throw new Error("Company item has an unknown board shape");
}

function parseWwr(raw: unknown): Job {
  if (typeof raw !== "string") throw new Error("WWR item is not a string");
  const parsed = wwr.parser.parse(raw) as { item?: unknown };
  const items = Array.isArray(parsed.item) ? parsed.item : [parsed.item];
  return wwr.toJob(wwr.itemSchema.parse(items[0]));
}

function parseTelegram(raw: unknown): Job | null {
  if (isRecord(raw)) {
    const { id, date, text } = raw;
    if (typeof id !== "string" || typeof date !== "string" || typeof text !== "string") {
      throw new Error("Telegram post object needs string id, date and text");
    }
    return telegram.fromChannelPost({ id, date, text });
  }
  if (typeof raw !== "string") throw new Error("Telegram item is not a string");
  const [post] = telegram.messages(raw);
  if (!post) throw new Error("Telegram item has no message block");
  const channel = post.id.split("/")[0];
  return channel === "Remoteit" ? telegram.fromRemoteit(post) : telegram.fromRemotejobss(post);
}

/** Parses one raw source item with the adapter's own schema and conversion, without network. */
export function parseRaw(source: string, raw: unknown): Job | null {
  switch (source) {
    case "himalayas":
      return himalayas.toJob(himalayas.jobSchema.parse(raw));
    case "wwr":
      return parseWwr(raw);
    case "hn": {
      const item = hn.commentSchema.parse(raw);
      return item.text === null ? null : hn.toJob({ ...item, text: item.text });
    }
    case "remoteok":
      return remoteok.toJob(remoteok.jobSchema.parse(raw));
    case "company":
      return parseCompany(raw);
    case "arbeitnow":
      return arbeitnow.toJob(arbeitnow.jobSchema.parse(raw));
    case "aidevjobs":
      return aidevjobs.toJob(aidevjobs.jobSchema.parse(raw));
    case "level":
      return level.toJob(level.detailSchema.parse(raw));
    case "aijobs":
      return aijobs.toJob(aijobs.jobSchema.parse(raw));
    case "telegram":
      return parseTelegram(raw);
    default:
      throw new Error(`Unknown source: ${source}`);
  }
}
