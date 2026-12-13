import { MessageCircleQuestion } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import followups from "./followups.json" with { type: "json" };

/** Three curveballs per case study: scale, failure, and a twist. */
export const FOLLOW_UPS: Readonly<Record<string, readonly string[]>> = followups;

const KINDS = ["scale", "failure", "twist"] as const;

/**
 * The questions an interviewer asks after you present a design: pushing its scale, breaking
 * part of it, and changing the brief. Shown at the end of every case study.
 */
export function FollowUps({ id }: { id: string }) {
  const { t } = useTranslation();
  const headingId = useId();
  const questions = FOLLOW_UPS[id];
  if (!questions?.length) return null;
  return (
    <section
      aria-labelledby={headingId}
      className="space-y-3 rounded-panel border border-line bg-raised p-4"
    >
      <h2 id={headingId} className="flex items-center gap-2 text-base font-semibold">
        <MessageCircleQuestion className="size-5 text-accent-ink" aria-hidden="true" />
        {t("cases.followUps.title")}
      </h2>
      <p className="max-w-prose text-sm text-muted">{t("cases.followUps.intro")}</p>
      <ol className="space-y-2">
        {questions.map((q, i) => (
          <li key={q} className="flex gap-3 text-sm">
            <span className="mt-0.5 h-fit shrink-0 rounded-full border border-line px-2 py-0.5 text-[11px] font-semibold tracking-wide text-muted uppercase">
              {t(`cases.followUps.kind.${KINDS[i] ?? "twist"}`)}
            </span>
            <span className="max-w-prose">{q}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
