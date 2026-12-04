import { ImageResponse } from "next/og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Tidy Invoice: invoicing that chases late payments";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: 80, background: "#0f172a", color: "white" }}>
        <div style={{ fontSize: 72, fontWeight: 800 }}>Tidy Invoice</div>
        <div style={{ fontSize: 40, marginTop: 24, color: "#cbd5e1" }}>Get paid on time without the awkward emails</div>
      </div>
    ),
    size,
  );
}
