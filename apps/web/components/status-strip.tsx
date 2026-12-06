import { nextStep, type Milestone, type MilestoneState } from "@/lib/status";

const STATE_LABEL: Record<MilestoneState, string> = { done: "Live", progress: "In progress", todo: "To do" };

export function StateIcon({ state, size = 22 }: { state: MilestoneState; size?: number }) {
  if (state === "done") {
    return (
      <svg className="state-icon done" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="11" fill="currentColor" />
        <path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (state === "progress") {
    return (
      <svg className="state-icon progress" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2" opacity="0.35" />
        <path d="M12 2a10 10 0 0 1 10 10" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M12 7v5l3 2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg className="state-icon todo" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="3 3" />
    </svg>
  );
}

function ActionLink({ action, primary = false }: { action: NonNullable<Milestone["action"]>; primary?: boolean }) {
  return (
    <a
      className={primary ? "btn btn-primary btn-small" : "status-action"}
      href={action.href}
      {...(action.external ? { target: "_blank", rel: "noreferrer" } : {})}
    >
      {action.label}
      {action.external ? " ↗" : " →"}
    </a>
  );
}

/**
 * The "working for you" strip at the top of a dashboard: what's live (green), what's on its way,
 * and the one next step. `example` renders it as a labelled sample (landing page).
 */
export function StatusStrip({
  milestones,
  example = false,
  showNext = true,
  quiet = false,
}: {
  milestones: Milestone[];
  example?: boolean;
  showNext?: boolean;
  /** The setup checklist above already shows progress: no second progress bar or count. */
  quiet?: boolean;
}) {
  const done = milestones.filter((m) => m.state === "done").length;
  const progress = milestones.filter((m) => m.state === "progress").length;
  // While the setup checklist is open it owns "the next step": never show two.
  const next = showNext ? nextStep(milestones) : null;
  const title = done === milestones.length ? "Everything is live" : quiet ? "What’s live so far" : "Working for you";
  const summary = [`${done} of ${milestones.length} live`, progress ? `${progress} in progress` : null].filter(Boolean).join(" · ");

  return (
    <section className="status" aria-label="What Gotmar has set up">
      <div className="status-head">
        <div>
          <h2 className="status-title">{title}</h2>
          {quiet ? (
            <div className="status-summary">These turn green on evidence: real visits, real crawls.</div>
          ) : (
            <>
              <div className="status-summary">{summary}</div>
              <div className="status-bar" role="img" aria-label={summary}>
                {milestones.map((m) => (
                  <span key={m.id} className={`seg ${m.state}`} title={`${m.short}: ${STATE_LABEL[m.state]}`} />
                ))}
              </div>
            </>
          )}
        </div>
        {next ? (
          <div className="status-next">
            <div className="stat-label">{example ? "Next step, for example" : "Your next step"}</div>
            <div className="status-next-title">{next.headline}</div>
            {next.action ? <ActionLink action={next.action} primary /> : null}
          </div>
        ) : null}
      </div>
      <div className="status-grid">
        {milestones.map((m) => (
          <div key={m.id} className={`status-tile ${m.state}`}>
            <div className="status-tile-top">
              <StateIcon state={m.state} />
              <span className={`state-tag ${m.state}`}>{STATE_LABEL[m.state]}</span>
            </div>
            <h3>{m.headline}</h3>
            <p>{m.detail}</p>
            {m.action && m !== next ? <ActionLink action={m.action} /> : null}
          </div>
        ))}
      </div>
    </section>
  );
}

/** Compact chips for the Your sites list. */
export function StatusChips({ milestones }: { milestones: Milestone[] }) {
  return (
    <ul className="status-chips" aria-label="Status">
      {milestones.map((m) => (
        <li key={m.id} className={`chip ${m.state}`} title={`${m.headline}: ${m.detail}`}>
          <StateIcon state={m.state} size={14} />
          {m.short}
        </li>
      ))}
    </ul>
  );
}
