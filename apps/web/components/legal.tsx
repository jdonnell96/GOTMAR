/** Shown on /privacy and /terms until a lawyer has reviewed them (set GOTMAR_LEGAL_REVIEWED=1). */
export function LegalDraftNotice() {
  if (process.env.GOTMAR_LEGAL_REVIEWED === "1") return null;
  return (
    <p className="callout" style={{ marginTop: 24 }}>
      Draft: this page hasn&rsquo;t been reviewed by a lawyer yet, and the parts in [brackets] still need filling in.
    </p>
  );
}
