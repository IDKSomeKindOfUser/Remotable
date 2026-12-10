import { collectHimalayas } from "./himalayas";
import type { Source } from "./source";

export const sources: Record<string, Source> = {
  himalayas: collectHimalayas,
};
