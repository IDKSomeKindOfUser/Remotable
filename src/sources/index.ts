import { collectAiDevJobs } from "./aidevjobs";
import { collectArbeitnow } from "./arbeitnow";
import { collectArtificialIntelligenceJobs } from "./artificialintelligencejobs";
import { collectCompanySites } from "./company-sites";
import { collectEpam } from "./epam";
import { collectHimalayas } from "./himalayas";
import { collectHn } from "./hn";
import { collectLevelJobs } from "./level-jobs";
import { collectRemoteOk } from "./remoteok";
import type { Source } from "./source";
import { collectTelegram } from "./telegram";
import { collectWwr } from "./wwr";

/** When several sources have the same job, the first one wins. */
export const sources: Record<string, Source> = {
  himalayas: collectHimalayas,
  wwr: collectWwr,
  hn: collectHn,
  remoteok: collectRemoteOk,
  company: collectCompanySites,
  epam: collectEpam,
  arbeitnow: collectArbeitnow,
  aidevjobs: collectAiDevJobs,
  level: collectLevelJobs,
  aijobs: collectArtificialIntelligenceJobs,
  telegram: collectTelegram,
};
