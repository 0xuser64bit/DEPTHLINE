import { ImageResponse } from "next/og";

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_ALT = "DEPTHLINE — collateral preflight for Solana lending";
export const OG_CONTENT_TYPE = "image/png";

/**
 * The social card is the landing thesis on one plate: product name, the
 * question, and the evidence discipline. Dark instrument palette, square
 * rules, one signal colour. Rendered by next/og (satori subset: flex only).
 */
export function renderOgCard() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#080a0c",
          color: "#eaeef1",
          padding: "64px 72px",
          fontFamily: "monospace",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", fontSize: 30, letterSpacing: -0.5 }}>
            <span>DEPTH</span>
            <span style={{ color: "#eaa23c" }}>LINE</span>
          </div>
          <div style={{ display: "flex", fontSize: 18, letterSpacing: 3, color: "#7d8894" }}>
            COLLATERAL PREFLIGHT · SOLANA LENDING
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          <div style={{ display: "flex", fontSize: 66, lineHeight: 1.06, letterSpacing: -1.6, maxWidth: 1000 }}>
            Before a token becomes collateral, prove it can be sold.
          </div>
          <div style={{ display: "flex", fontSize: 23, color: "#a7b1bb" }}>
            Live executable quotes at your size · the largest sale inside your cost limit · the cliff · what stays uncovered
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: "1px solid #29333c", paddingTop: 26 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div style={{ display: "flex", width: 54, height: 3, background: "#eaa23c" }} />
            <div style={{ display: "flex", fontSize: 19, color: "#eaa23c", letterSpacing: 2 }}>OBSERVED, NEVER EXTRAPOLATED</div>
          </div>
          <div style={{ display: "flex", fontSize: 17, color: "#7d8894", letterSpacing: 1.5 }}>READ-ONLY · NO WALLET</div>
        </div>
      </div>
    ),
    OG_SIZE,
  );
}
