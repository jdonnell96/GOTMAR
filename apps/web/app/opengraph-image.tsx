import { ImageResponse } from "next/og";

export const alt = "Gotmar: go-to-market for vibe-coded apps";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The link preview shown on X, LinkedIn, Slack and iMessage. Same colours as the site. */
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          background: "#141210",
          color: "#f4efe8",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: 16,
              background: "#ff5b14",
              color: "#fff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 40,
              fontWeight: 800,
            }}
          >
            g
          </div>
          <div style={{ fontSize: 44, fontWeight: 800 }}>gotmar</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ fontSize: 72, fontWeight: 800, lineHeight: 1.05, letterSpacing: -1 }}>You shipped it. Now get it found.</div>
          <div style={{ fontSize: 34, color: "#b9b0a5", lineHeight: 1.3 }}>
            Indexing, analytics, SEO and AI search for vibe-coded apps. One command; your coding agent does the rest.
          </div>
        </div>
        <div style={{ display: "flex", fontSize: 28, color: "#ff5b14", fontWeight: 700 }}>npx gotmar init</div>
      </div>
    ),
    size,
  );
}
