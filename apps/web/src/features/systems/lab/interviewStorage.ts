import { STORAGE_KEYS } from "../../../lib/progress";
import type { Design } from "./model";
import { cleanDesign } from "./storage";

/** Where a learner is in one interview, kept in this browser only. */
export type InterviewState = {
  round: number;
  estimates: Record<string, string>;
  draft: Design;
  best?: number;
};

type Saved = Record<string, Partial<InterviewState>>;

function readAll(): Saved {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.labInterview);
    const data: unknown = raw ? JSON.parse(raw) : {};
    return data && typeof data === "object" && !Array.isArray(data) ? (data as Saved) : {};
  } catch {
    return {};
  }
}

function writeAll(data: Saved): void {
  try {
    window.localStorage.setItem(STORAGE_KEYS.labInterview, JSON.stringify(data));
  } catch {
    // Private windows and blocked storage: progress just isn't remembered.
  }
}

export function readInterview(id: string, rounds: number): InterviewState {
  const s = readAll()[id] ?? {};
  const round =
    typeof s.round === "number" && Number.isInteger(s.round) && s.round >= 0 && s.round <= rounds
      ? s.round
      : 0;
  const estimates: Record<string, string> = {};
  if (s.estimates && typeof s.estimates === "object") {
    for (const [k, v] of Object.entries(s.estimates)) {
      if (typeof v === "string") estimates[k] = v.slice(0, 40);
    }
  }
  return {
    round,
    estimates,
    draft: cleanDesign(s.draft),
    ...(typeof s.best === "number" ? { best: s.best } : {}),
  };
}

export function saveInterview(id: string, state: InterviewState): void {
  const all = readAll();
  const best = Math.max(state.best ?? -1, all[id]?.best ?? -1);
  all[id] = { ...state, ...(best >= 0 ? { best } : {}) };
  writeAll(all);
}

export function readInterviewBest(id: string): number | undefined {
  const best = readAll()[id]?.best;
  return typeof best === "number" ? best : undefined;
}
