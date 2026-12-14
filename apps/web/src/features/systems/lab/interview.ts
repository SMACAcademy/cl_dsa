import type { Level } from "../model";
import { grade, type Grade } from "./grade";
import type { Check, Design, PaletteItem } from "./model";

/** A number the candidate works out before drawing, marked within a tolerance. */
export type Estimate = {
  id: string;
  label: string;
  unit: string;
  answer: number;
  /** Accepted relative error, e.g. 0.2 for ±20%. */
  tolerance: number;
  /** The working, shown after marking. */
  working: string;
};

/** A follow-up the interviewer springs on the design; it adds checks. */
export type Curveball = { id: string; title: string; prompt: string; checks: readonly Check[] };

/** What each level of answer typically adds. */
export type Rubric = {
  mid: readonly string[];
  senior: readonly string[];
  staff: readonly string[];
};

/** An interview: estimates, a base design, then curveballs, then a report. */
export type InterviewProblem = {
  id: string;
  title: string;
  tagline: string;
  level: Level;
  minutes: number;
  brief: readonly string[];
  requirements: readonly string[];
  estimates: readonly Estimate[];
  palette: readonly PaletteItem[];
  /** The base design's checks. */
  checks: readonly Check[];
  curveballs: readonly Curveball[];
  /** A model answer that passes the base checks and every curveball. */
  answer: Design;
  explain: readonly string[];
  rubric: Rubric;
  concepts: readonly string[];
  caseId?: string;
};

/**
 * Reads a number as people type it: "400,000", "400k", "2.5M", "1.2 billion", "128 MB".
 * Returns NaN when there's no number.
 */
export function parseNumber(text: string): number {
  const m = text
    .trim()
    .toLowerCase()
    .replace(/,/g, "")
    .match(/^(-?\d+(?:\.\d+)?)\s*(k|thousand|m|million|mn|b|bn|billion)?\b/);
  if (!m) return Number.NaN;
  const base = Number(m[1]);
  const unit = m[2] ?? "";
  const scale =
    unit.startsWith("k") || unit === "thousand"
      ? 1e3
      : unit === "m" || unit === "mn" || unit === "million"
        ? 1e6
        : unit.startsWith("b")
          ? 1e9
          : 1;
  return base * scale;
}

/** Whether a typed value is within the estimate's tolerance. */
export function estimateOk(e: Estimate, typed: string): boolean {
  const value = parseNumber(typed);
  return Number.isFinite(value) && Math.abs(value - e.answer) <= e.tolerance * e.answer;
}

export type RoundScore = { id: string; title: string; score: number };

/** Scores every round of an interview for a final design and a set of typed estimates. */
export function interviewReport(
  p: InterviewProblem,
  estimates: Readonly<Record<string, string>>,
  design: Design,
): { rounds: RoundScore[]; overall: number; design: Grade } {
  const est = p.estimates.length
    ? Math.round(
        (100 * p.estimates.filter((e) => estimateOk(e, estimates[e.id] ?? "")).length) /
          p.estimates.length,
      )
    : 0;
  const base = grade({ checks: p.checks }, design);
  const rounds: RoundScore[] = [
    { id: "estimates", title: "estimates", score: est },
    { id: "design", title: "design", score: base.score },
    ...p.curveballs.map((c) => ({
      id: c.id,
      title: c.title,
      score: grade({ checks: c.checks }, design).score,
    })),
  ];
  const overall = Math.round(rounds.reduce((s, r) => s + r.score, 0) / rounds.length);
  return { rounds, overall, design: base };
}
