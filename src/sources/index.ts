import { collectCompanySites } from "./company-sites";
import { collectHimalayas } from "./himalayas";
import { collectHn } from "./hn";
import { collectRemoteOk } from "./remoteok";
import type { Source } from "./source";
import { collectWwr } from "./wwr";

/** When several sources have the same job, the first one wins. */
export const sources: Record<string, Source> = {
  himalayas: collectHimalayas,
  wwr: collectWwr,
  hn: collectHn,
  remoteok: collectRemoteOk,
  company: collectCompanySites,
};
