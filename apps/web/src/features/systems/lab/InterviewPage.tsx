import {
  ArrowLeft,
  ArrowRight,
  Check,
  ClipboardCheck,
  Flag,
  RotateCcw,
  X,
  Zap,
} from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { useDocumentTitle } from "../../../lib/useDocumentTitle";
import { findCase } from "../cases";
import { markDone } from "../progress";
import { backLink } from "./DesignLabPage";
import { button, DesignEditor, primary, Scene3D } from "./DesignEditor";
import { bandOf, PASS_SCORE } from "./grade";
import { estimateOk, interviewReport, type InterviewProblem } from "./interview";
import { findInterview } from "./interviews";
import { readInterview, saveInterview } from "./interviewStorage";
import { type Design, toScene } from "./model";

const fmt = (n: number) => n.toLocaleString("en-IN");

export function InterviewPage() {
  const { interviewId = "" } = useParams();
  const { t } = useTranslation();
  const p = findInterview(interviewId);
  useDocumentTitle(p ? p.title : t("lab.interview.title"));
  if (!p) {
    return (
      <div className="space-y-4">
        <Link to="/systems/lab" className={backLink}>
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t("lab.back")}
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">{t("catalog.missing.title")}</h1>
        <p className="text-muted">{t("lab.interview.missing", { id: interviewId })}</p>
      </div>
    );
  }
  return <Interview key={p.id} p={p} />;
}

function Interview({ p }: { p: InterviewProblem }) {
  const { t } = useTranslation();
  const id = useId();
  const reportRound = 2 + p.curveballs.length;
  const [saved] = useState(() => readInterview(p.id, reportRound));
  const [round, setRound] = useState(saved.round);
  const [estimates, setEstimates] = useState(saved.estimates);
  const [estimatesChecked, setEstimatesChecked] = useState(false);
  const [draft, setDraft] = useState<Design>(saved.draft);
  const [editorKey, setEditorKey] = useState(0);
  const [confirmReset, setConfirmReset] = useState(false);
  const [best, setBest] = useState(saved.best);

  useEffect(() => {
    saveInterview(p.id, { round, estimates, draft, ...(best !== undefined ? { best } : {}) });
  }, [p.id, round, estimates, draft, best]);

  const onChange = useCallback((d: Design) => setDraft(d), []);

  // Base checks plus every curveball revealed so far, with ids kept unique.
  const shown = Math.max(0, Math.min(round, reportRound - 1) - 1);
  const checks = useMemo(
    () => [
      ...p.checks,
      ...p.curveballs
        .slice(0, shown)
        .flatMap((c) => c.checks.map((k) => ({ ...k, id: `${c.id}:${k.id}` }))),
    ],
    [p, shown],
  );

  const steps = [
    t("lab.interview.round.estimates"),
    t("lab.interview.round.design"),
    ...p.curveballs.map((_, i) => t("lab.interview.round.curveball", { n: i + 1 })),
    t("lab.interview.round.report"),
  ];

  function go(next: number) {
    if (next === reportRound) {
      const r = interviewReport(p, estimates, draft);
      if (best === undefined || r.overall > best) setBest(r.overall);
      if (r.overall >= PASS_SCORE) markDone(`lab:${p.id}`);
    }
    setRound(next);
    window.scrollTo?.({ top: 0 });
  }

  function reset() {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setConfirmReset(false);
    setRound(0);
    setEstimates({});
    setEstimatesChecked(false);
    setDraft({ nodes: [], links: [] });
    setEditorKey((k) => k + 1);
  }

  const curveball = round >= 2 && round < reportRound ? p.curveballs[round - 2] : undefined;

  return (
    <article className="space-y-5">
      <Link to="/systems/lab" className={backLink}>
        <ArrowLeft className="size-4" aria-hidden="true" />
        {t("lab.back")}
      </Link>

      <header className="space-y-2">
        <p className="text-sm text-muted">{t("lab.interview.title")}</p>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{p.title}</h1>
        <p className="max-w-prose text-muted">{p.tagline}</p>
        <p className="flex flex-wrap gap-2 text-xs text-muted">
          <span>{t(`catalog.level.${p.level}`)}</span>
          <span aria-hidden="true">·</span>
          <span>{t("systems.minutes", { count: p.minutes })}</span>
          <span aria-hidden="true">·</span>
          <span>{best === undefined ? t("lab.notTried") : t("lab.best", { score: best })}</span>
        </p>
      </header>

      <nav aria-label={t("lab.interview.stepsLabel")}>
        <ol className="flex flex-wrap gap-2">
          {steps.map((label, i) => (
            <li key={label}>
              <span
                aria-current={i === round ? "step" : undefined}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                  i === round
                    ? "border-accent bg-accent-soft text-accent-ink"
                    : i < round
                      ? "border-line text-fg"
                      : "border-line text-muted"
                }`}
              >
                {i < round && <Check className="size-3" aria-hidden="true" />}
                {i + 1}. {label}
              </span>
            </li>
          ))}
        </ol>
      </nav>

      <section className="grid gap-4 rounded-panel border border-line bg-raised p-4 md:grid-cols-2">
        <div className="space-y-2">
          <h2 className="font-semibold">{t("lab.brief")}</h2>
          {p.brief.map((b) => (
            <p key={b} className="text-sm">
              {b}
            </p>
          ))}
        </div>
        <div className="space-y-2">
          <h2 className="font-semibold">{t("lab.requirements")}</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {p.requirements.map((req) => (
              <li key={req}>{req}</li>
            ))}
          </ul>
        </div>
      </section>

      {round === 0 && (
        <section aria-labelledby={`${id}-est`} className="space-y-4">
          <h2 id={`${id}-est`} className="text-lg font-semibold">
            {t("lab.interview.round.estimates")}
          </h2>
          <p className="max-w-prose text-sm text-muted">{t("lab.interview.estimatesIntro")}</p>
          <ul className="space-y-3">
            {p.estimates.map((e) => {
              const ok = estimateOk(e, estimates[e.id] ?? "");
              return (
                <li key={e.id} className="space-y-1 rounded-panel border border-line bg-raised p-3">
                  <label htmlFor={`${id}-${e.id}`} className="block text-sm font-medium">
                    {e.label}
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      id={`${id}-${e.id}`}
                      inputMode="decimal"
                      value={estimates[e.id] ?? ""}
                      maxLength={40}
                      onChange={(ev) => {
                        setEstimates((s) => ({ ...s, [e.id]: ev.target.value }));
                        setEstimatesChecked(false);
                      }}
                      className="w-40 rounded-control border border-line bg-surface px-2 py-1 text-sm"
                    />
                    <span className="text-xs text-muted">{e.unit}</span>
                  </div>
                  {estimatesChecked && (
                    <p className="flex items-start gap-1.5 text-sm">
                      {ok ? (
                        <Check
                          className="mt-0.5 size-4 shrink-0 text-found-ink"
                          aria-hidden="true"
                        />
                      ) : (
                        <X className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden="true" />
                      )}
                      <span>
                        <span className="font-medium">
                          {ok ? t("lab.interview.correct") : t("lab.interview.wrong")}
                        </span>{" "}
                        · {t("lab.interview.expected", { value: fmt(e.answer) })}
                        <span className="block text-muted">{e.working}</span>
                      </span>
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap gap-3">
            <button type="button" className={button} onClick={() => setEstimatesChecked(true)}>
              <ClipboardCheck className="size-4" aria-hidden="true" />
              {t("lab.interview.checkEstimates")}
            </button>
            <button type="button" className={primary} onClick={() => go(1)}>
              {t("lab.interview.nextDesign")}
              <ArrowRight className="size-4" aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      {round >= 1 && round < reportRound && (
        <>
          {curveball ? (
            <section
              aria-labelledby={`${id}-cb`}
              className="space-y-2 rounded-panel border border-compare/50 bg-compare-soft/40 p-4"
            >
              <p className="text-xs font-semibold text-compare-ink uppercase">
                {t("lab.interview.curveballOf", { n: round - 1, total: p.curveballs.length })}
              </p>
              <h2 id={`${id}-cb`} className="flex items-center gap-2 text-lg font-semibold">
                <Zap className="size-5 text-compare-ink" aria-hidden="true" />
                {curveball.title}
              </h2>
              <p className="max-w-prose text-sm">{curveball.prompt}</p>
              <p className="text-xs text-muted">{t("lab.interview.curveballHelp")}</p>
            </section>
          ) : (
            <p className="max-w-prose text-sm text-muted">{t("lab.interview.designIntro")}</p>
          )}

          <DesignEditor
            key={editorKey}
            palette={p.palette}
            checks={checks}
            initial={draft}
            onChange={onChange}
            regions
          />

          <div className="flex flex-wrap gap-3 border-t border-line pt-4">
            <button type="button" className={button} onClick={() => go(round - 1)}>
              <ArrowLeft className="size-4" aria-hidden="true" />
              {t("lab.interview.previous")}
            </button>
            <button type="button" className={primary} onClick={() => go(round + 1)}>
              {round + 1 === reportRound ? (
                <>
                  <Flag className="size-4" aria-hidden="true" />
                  {t("lab.interview.finish")}
                </>
              ) : (
                <>
                  {t("lab.interview.nextCurveball", { n: round })}
                  <ArrowRight className="size-4" aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        </>
      )}

      {round === reportRound && (
        <Report p={p} estimates={estimates} draft={draft} onBack={() => go(reportRound - 1)} />
      )}

      <div>
        <button
          type="button"
          className={button}
          onClick={reset}
          onBlur={() => setConfirmReset(false)}
        >
          <RotateCcw className="size-4" aria-hidden="true" />
          {confirmReset ? t("lab.interview.confirmReset") : t("lab.interview.startAgain")}
        </button>
      </div>
    </article>
  );
}

function Report({
  p,
  estimates,
  draft,
  onBack,
}: {
  p: InterviewProblem;
  estimates: Record<string, string>;
  draft: Design;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const report = useMemo(() => interviewReport(p, estimates, draft), [p, estimates, draft]);
  const mine = useMemo(() => toScene(draft), [draft]);
  const answer = useMemo(() => toScene(p.answer), [p.answer]);
  const caseStudy = p.caseId ? findCase(p.caseId)?.cs : undefined;
  const roundTitle = (rid: string, title: string) =>
    rid === "estimates" || rid === "design" ? t(`lab.interview.round.${rid}`) : title;
  const levels = ["mid", "senior", "staff"] as const;

  return (
    <section
      aria-labelledby={`${id}-report`}
      className="space-y-5 rounded-panel border border-line bg-raised p-4"
    >
      <div className="flex flex-wrap items-baseline gap-3">
        <h2 id={`${id}-report`} className="text-lg font-semibold">
          {t("lab.interview.report")}
        </h2>
        <p className="text-3xl font-semibold tabular-nums">
          {t("lab.score", { score: report.overall })}
        </p>
        <p className="font-medium text-accent-ink">{t(`lab.band.${bandOf(report.overall)}`)}</p>
      </div>

      <div className="space-y-2">
        <h3 className="font-semibold">{t("lab.interview.roundScores")}</h3>
        <ul className="grid gap-2 sm:grid-cols-2">
          {report.rounds.map((r) => (
            <li
              key={r.id}
              className="flex items-center justify-between gap-3 rounded-control border border-line px-3 py-2 text-sm"
            >
              <span>{roundTitle(r.id, r.title)}</span>
              <span className="font-semibold tabular-nums">
                {t("lab.score", { score: r.score })}
              </span>
            </li>
          ))}
        </ul>
      </div>

      {report.design.results.some((r) => r.applies && !r.passed) && (
        <div className="space-y-1">
          <h3 className="font-semibold">{t("lab.interview.missedBase")}</h3>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {report.design.results
              .filter((r) => r.applies && !r.passed)
              .map((r) => (
                <li key={r.check.id}>{r.check.hint}</li>
              ))}
          </ul>
        </div>
      )}

      <div className="space-y-2">
        <h3 className="font-semibold">{t("lab.interview.levels")}</h3>
        <div className="grid gap-3 md:grid-cols-3">
          {levels.map((lv) => (
            <div key={lv} className="space-y-1 rounded-control border border-line p-3">
              <h4 className="text-sm font-semibold">{t(`lab.interview.level.${lv}`)}</h4>
              <ul className="list-disc space-y-1 pl-4 text-sm">
                {p.rubric[lv].map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        <h3 className="font-semibold">{t("lab.why")}</h3>
        {p.explain.map((e) => (
          <p key={e} className="text-sm">
            {e}
          </p>
        ))}
        <div className="grid gap-3 md:grid-cols-2">
          <Scene3D title={t("lab.yours")} scene={mine} />
          <Scene3D title={t("lab.answer")} scene={answer} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={button} onClick={onBack}>
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t("lab.interview.backToDesign")}
        </button>
        {caseStudy && (
          <Link
            to={`/systems/case/${caseStudy.id}`}
            className="text-sm text-accent-ink underline underline-offset-2"
          >
            {t("lab.readCase", { title: caseStudy.title })}
          </Link>
        )}
      </div>
    </section>
  );
}
