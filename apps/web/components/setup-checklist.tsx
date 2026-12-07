import Link from "next/link";
import { confirmGoogle, runSiteAudit, sendToBing } from "@/app/d/[key]/actions";
import { CopyButton } from "@/components/copy-button";
import { LiveRefresh, LocalTime } from "@/components/live";
import { StateIcon } from "@/components/status-strip";
import { SubmitButton } from "@/components/submit-button";
import type { Setup, SetupStep } from "@/lib/setup";

function RunForm({ step, dashKey, address, suggested }: { step: SetupStep; dashKey: string; address: string | null; suggested: string | null }) {
  if (!step.run) return null;
  if (step.run.job === "indexnow") {
    if (!address) {
      return (
        <p className="muted" style={{ margin: 0 }}>
          Add your site&rsquo;s address in <Link href={`/d/${dashKey}/settings`}>Settings</Link> first.
        </p>
      );
    }
    return (
      <form action={sendToBing}>
        <input type="hidden" name="key" value={dashKey} />
        <SubmitButton pending="Sending…">{step.run.label}</SubmitButton>
      </form>
    );
  }
  return (
    <form action={runSiteAudit} className="setup-run">
      <input type="hidden" name="key" value={dashKey} />
      {address ? (
        <input type="hidden" name="url" value={address} />
      ) : (
        <input
          className="input"
          name="url"
          defaultValue={suggested ?? undefined}
          placeholder="https://yourapp.com"
          aria-label="Your site's address"
          inputMode="url"
          required
        />
      )}
      <SubmitButton pending="Checking… about 30 seconds">{step.run.label}</SubmitButton>
      {!address && suggested ? (
        <p className="muted field-hint" style={{ margin: 0, flexBasis: "100%" }}>
          Filled in from where your visits came from. Check it&rsquo;s your site: checking it also saves it as your site&rsquo;s address.
        </p>
      ) : null}
    </form>
  );
}

/**
 * The first-run checklist at the top of the dashboard: finished steps show a green check and when
 * they happened, the current step shows what to do (with something to copy or one button), and
 * later steps stay collapsed. Disappears once every step is done.
 */
export function SetupChecklist({
  setup,
  dashKey,
  address,
  suggested = null,
}: {
  setup: Setup;
  dashKey: string;
  address: string | null;
  /** The host visits arrive on, as an address the owner can confirm when none is saved yet. */
  suggested?: string | null;
}) {
  const { steps, current, doneCount } = setup;
  if (!current) return null;
  return (
    <section className="setup" aria-label="Setup">
      {setup.live ? <LiveRefresh /> : null}
      <div className="setup-head">
        <div>
          <h2 className="status-title">Get set up</h2>
          <div className="status-summary">
            {doneCount} of {steps.length} done · one step at a time
          </div>
        </div>
        <div className="status-bar" role="img" aria-label={`${doneCount} of ${steps.length} steps done`}>
          {steps.map((s) => (
            <span key={s.id} className={`seg ${s.done ? "done" : s === current ? "progress" : ""}`} />
          ))}
        </div>
      </div>
      <ol className="setup-steps">
        {steps.map((step) => {
          const isCurrent = step === current;
          return (
            <li key={step.id} className={step.done ? "done" : isCurrent ? "current" : "later"} aria-current={isCurrent ? "step" : undefined}>
              <StateIcon state={step.done ? "done" : isCurrent ? "progress" : "todo"} size={20} />
              <div className="setup-body">
                <div className="setup-line">
                  <strong>{step.done ? step.doneText : step.title}</strong>
                  {step.done && step.at ? (
                    <span className="setup-when">
                      <LocalTime ts={step.at} />
                    </span>
                  ) : null}
                  {step.done && step.link ? (
                    <Link className="status-action" href={step.link.href}>
                      {step.link.label} →
                    </Link>
                  ) : null}
                </div>
                {isCurrent ? (
                  <div className="setup-detail">
                    {step.problem ? (
                      <div className="callout" role="alert">
                        {step.problem}
                      </div>
                    ) : null}
                    {step.body ? <p>{step.body}</p> : null}
                    {step.list ? (
                      <ol className="setup-list">
                        {step.list.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ol>
                    ) : null}
                    {step.copy ? (
                      <div className="setup-copy">
                        <code>{step.copy.text}</code>
                        <CopyButton text={step.copy.text} label={step.copy.label} />
                      </div>
                    ) : null}
                    <div className="setup-actions">
                      {step.link ? (
                        <a
                          className={step.run || step.copy ? "btn btn-small" : "btn btn-primary btn-small"}
                          href={step.link.href}
                          {...(step.link.external ? { target: "_blank", rel: "noreferrer" } : {})}
                        >
                          {step.link.label}
                          {step.link.external ? " ↗" : " →"}
                        </a>
                      ) : null}
                      <RunForm step={step} dashKey={dashKey} address={address} suggested={suggested} />
                      {step.confirm ? (
                        <form action={confirmGoogle}>
                          <input type="hidden" name="key" value={dashKey} />
                          <button className="linklike" type="submit">
                            {step.confirm.label}
                          </button>
                        </form>
                      ) : null}
                    </div>
                    {step.waiting ? (
                      <p className="setup-waiting" role="status">
                        <span className="spinner" aria-hidden="true" /> {step.waiting}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
