import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { axe } from "vitest-axe";
import { findInterview, INTERVIEWS } from "../src/features/systems/lab/interviews";
import { readInterviewBest } from "../src/features/systems/lab/interviewStorage";
import { STORAGE_KEYS } from "../src/lib/progress";
import { renderRoute } from "./render";

const canvas = () => screen.getByRole("group", { name: "Your design" });

describe("Interview mode", () => {
  it("the Design Lab lists every interview", async () => {
    renderRoute("/systems/lab");
    const section = await screen.findByRole("region", { name: "Interview mode" });
    for (const p of INTERVIEWS) {
      expect(within(section).getByRole("link", { name: new RegExp(p.title) })).toHaveAttribute(
        "href",
        `/systems/lab/interview/${p.id}`,
      );
    }
  });

  it("marks estimates, then walks through design, curveballs and the report", async () => {
    const user = userEvent.setup();
    renderRoute("/systems/lab/interview/interview-payments");
    await screen.findByRole("heading", { level: 1, name: /national wallet/ });
    const steps = screen.getByRole("navigation", { name: "Interview rounds" });
    expect(within(steps).getByText(/1\. Estimates/)).toHaveAttribute("aria-current", "step");

    // Round 1: estimates, one right, one wrong.
    await user.type(screen.getByLabelText("Payments per second at peak"), "400k");
    await user.type(screen.getByLabelText(/Ledger row writes/), "100");
    await user.click(screen.getByRole("button", { name: "Check my estimates" }));
    expect(screen.getAllByText("Within range")).toHaveLength(1);
    expect(screen.getAllByText("Not quite")).toHaveLength(2);
    expect(screen.getByText(/400,000 payments × 2 rows/)).toBeVisible();

    // Round 2: the design, with regions.
    await user.click(screen.getByRole("button", { name: /Next: draw the design/ }));
    expect(within(steps).getByText(/2\. Design/)).toHaveAttribute("aria-current", "step");
    await user.click(screen.getByRole("button", { name: "Add App server" }));
    await user.selectOptions(screen.getByLabelText("Region"), "B");
    expect(
      within(canvas()).getByRole("button", { name: /App server \(app server\), region B/ }),
    ).toBeVisible();

    // Round 3: the first curveball, whose checks join the result.
    await user.click(screen.getByRole("button", { name: /Next: curveball 1/ }));
    expect(screen.getByRole("heading", { level: 2, name: "Region A is gone" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Check my design" }));
    const result = screen.getByRole("region", { name: "Your result" });
    expect(within(result).getByText("Every region can serve on its own")).toBeVisible();

    // On to the report.
    await user.click(screen.getByRole("button", { name: /Next: curveball 2/ }));
    await user.click(screen.getByRole("button", { name: /Next: curveball 3/ }));
    expect(
      screen.getByRole("heading", { level: 2, name: "An AI assistant pays bills" }),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: /Finish: see my report/ }));
    const report = screen.getByRole("region", { name: "Your interview report" });
    expect(within(report).getByText("Round by round")).toBeVisible();
    for (const level of ["Mid-level", "Senior", "Staff"]) {
      expect(within(report).getByRole("heading", { level: 4, name: level })).toBeVisible();
    }
    expect(readInterviewBest("interview-payments")).toBeDefined();
  });

  it("the model answer scores 100 in every round", async () => {
    const user = userEvent.setup();
    const p = findInterview("interview-dispatch");
    if (!p) throw new Error("missing interview");
    const estimates = Object.fromEntries(p.estimates.map((e) => [e.id, String(e.answer)]));
    window.localStorage.setItem(
      STORAGE_KEYS.labInterview,
      JSON.stringify({ [p.id]: { round: 4, estimates, draft: p.answer } }),
    );
    renderRoute(`/systems/lab/interview/${p.id}`);
    await screen.findByRole("heading", { level: 1, name: p.title });
    await user.click(screen.getByRole("button", { name: /Finish: see my report/ }));
    const report = screen.getByRole("region", { name: "Your interview report" });
    expect(within(report).getAllByText("100/100").length).toBeGreaterThanOrEqual(6);
    expect(readInterviewBest(p.id)).toBe(100);
  });

  it("an unknown interview says so", async () => {
    renderRoute("/systems/lab/interview/nothing-here");
    expect(await screen.findByText(/no interview called “nothing-here”/)).toBeVisible();
  });

  it("the design round has no axe violations", async () => {
    window.localStorage.setItem(
      STORAGE_KEYS.labInterview,
      JSON.stringify({
        "interview-docs": {
          round: 1,
          estimates: {},
          draft: findInterview("interview-docs")?.answer,
        },
      }),
    );
    renderRoute("/systems/lab/interview/interview-docs");
    await screen.findByRole("heading", { level: 1, name: /collaborative editor/ });
    expect(await axe(document.body)).toHaveNoViolations();
  });
});
