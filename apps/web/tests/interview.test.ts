import { describe, expect, it } from "vitest";
import { findCase } from "../src/features/systems/cases";
import { grade } from "../src/features/systems/lab/grade";
import { estimateOk, interviewReport, parseNumber } from "../src/features/systems/lab/interview";
import { INTERVIEWS } from "../src/features/systems/lab/interviews";
import { type Design, toScene } from "../src/features/systems/lab/model";
import {
  crossRegionLinked,
  everyRegionHas,
  inRegions,
  kinds,
  noCrossRegionWait,
  reachesRegions,
} from "../src/features/systems/lab/rules";
import { findLesson } from "../src/features/systems/lessons";

const EMPTY: Design = { nodes: [], links: [] };

describe("reading typed numbers", () => {
  it("understands commas, k, M, billion and units", () => {
    expect(parseNumber("400,000")).toBe(400_000);
    expect(parseNumber("400k")).toBe(400_000);
    expect(parseNumber("2.5M")).toBe(2_500_000);
    expect(parseNumber("1.2 billion")).toBe(1_200_000_000);
    expect(parseNumber("128 MB")).toBe(128);
    expect(parseNumber("65 nodes")).toBe(65);
    expect(parseNumber("about ten")).toBeNaN();
  });

  it("accepts answers within the tolerance only", () => {
    const e = { id: "x", label: "", unit: "", answer: 200, tolerance: 0.25, working: "" };
    expect(estimateOk(e, "160")).toBe(true);
    expect(estimateOk(e, "250")).toBe(true);
    expect(estimateOk(e, "100")).toBe(false);
    expect(estimateOk(e, "")).toBe(false);
  });
});

describe("region rules", () => {
  const D: Design = {
    nodes: [
      { id: "a", kind: "server", label: "A", col: 0, row: 0, region: "A" },
      { id: "b", kind: "server", label: "B", col: 2, row: 0, region: "B" },
      { id: "da", kind: "db", label: "DA", col: 0, row: 2, region: "A" },
      { id: "db", kind: "db", label: "DB", col: 2, row: 2, region: "B" },
      { id: "g", kind: "dns", label: "G", col: 4, row: 0 },
    ],
    links: [
      { from: "a", to: "da", mode: "sync" },
      { from: "b", to: "db", mode: "sync" },
      { from: "da", to: "db", mode: "sync" },
      { from: "g", to: "a", mode: "sync" },
      { from: "g", to: "b", mode: "sync" },
    ],
  };

  it("count regions, cross-region links and waiting", () => {
    expect(inRegions(D, kinds("server"), 2)).toBe(true);
    expect(inRegions(D, kinds("server"), 3)).toBe(false);
    expect(everyRegionHas(D, kinds("db"))).toBe(true);
    expect(crossRegionLinked(D, kinds("db"), kinds("db"))).toBe(true);
    expect(noCrossRegionWait(D)).toBe(false);
    expect(noCrossRegionWait(D, kinds("db"))).toBe(true);
    expect(reachesRegions(D, kinds("dns"), kinds("server"), 2)).toBe(true);
    expect(noCrossRegionWait(EMPTY)).toBe(false);
  });

  it("draw regions as zones in 3D", () => {
    const zones = toScene(D).zones ?? [];
    expect(zones).toHaveLength(4);
    expect(zones.map((z) => z.label).filter(Boolean)).toEqual(["Region A", "Region B"]);
  });
});

describe("interview problems", () => {
  it("have unique ids", () => {
    const ids = INTERVIEWS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(5);
  });

  it.each(INTERVIEWS.map((p) => [p.id, p] as const))("%s is well formed", (_, p) => {
    // The model answer passes the base design and every curveball; an empty canvas passes none.
    expect(grade({ checks: p.checks }, p.answer).score, "base").toBe(100);
    expect(grade({ checks: p.checks }, EMPTY).score).toBe(0);
    for (const c of p.curveballs) {
      const g = grade({ checks: c.checks }, p.answer);
      expect(
        g.results.filter((x) => !x.passed).map((x) => x.check.id),
        c.id,
      ).toEqual([]);
      expect(grade({ checks: c.checks }, EMPTY).score, c.id).toBe(0);
      expect(
        c.checks.reduce((s, x) => s + x.points, 0),
        c.id,
      ).toBe(100);
    }
    expect(p.checks.reduce((s, x) => s + x.points, 0)).toBe(100);
    expect(p.curveballs).toHaveLength(3);

    // Estimates accept their own answers.
    for (const e of p.estimates) expect(estimateOk(e, String(e.answer)), e.id).toBe(true);
    const all = Object.fromEntries(p.estimates.map((e) => [e.id, String(e.answer)]));
    expect(interviewReport(p, all, p.answer).overall).toBe(100);
    expect(interviewReport(p, {}, EMPTY).overall).toBe(0);

    // Every answer box is on offer, boxes don't overlap, and links join real boxes.
    for (const n of p.answer.nodes) {
      const offered = p.palette.some((i) => i.kind === n.kind && i.role === n.role);
      expect(offered, `${n.id} (${n.kind}/${n.role ?? "-"})`).toBe(true);
      expect(n.col).toBeGreaterThanOrEqual(0);
      expect(n.col).toBeLessThanOrEqual(11);
      expect(n.row).toBeGreaterThanOrEqual(0);
      expect(n.row).toBeLessThanOrEqual(7);
    }
    const nodes = p.answer.nodes;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const x = nodes[i]!;
        const y = nodes[j]!;
        expect(Math.abs(x.col - y.col) < 1 && Math.abs(x.row - y.row) < 1, `${x.id}/${y.id}`).toBe(
          false,
        );
      }
    }
    const ids = new Set(nodes.map((n) => n.id));
    for (const l of p.answer.links)
      expect(ids.has(l.from) && ids.has(l.to), `${l.from}→${l.to}`).toBe(true);
    for (const c of p.concepts) expect(findLesson(c), c).toBeDefined();
    if (p.caseId) expect(findCase(p.caseId), p.caseId).toBeDefined();
    expect(p.rubric.mid.length && p.rubric.senior.length && p.rubric.staff.length).toBeTruthy();
  });
});
