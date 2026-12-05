"use client";

import { useFormStatus } from "react-dom";

/** A form's submit button that shows it's working while the server action runs (audits take a while). */
export function SubmitButton({ children, pending, className = "btn btn-primary btn-small" }: { children: React.ReactNode; pending: string; className?: string }) {
  const status = useFormStatus();
  return (
    <button className={className} type="submit" disabled={status.pending} aria-busy={status.pending}>
      {status.pending ? (
        <>
          <span className="spinner" aria-hidden="true" /> {pending}
        </>
      ) : (
        children
      )}
    </button>
  );
}
