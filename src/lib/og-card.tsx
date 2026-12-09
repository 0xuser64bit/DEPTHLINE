import { ImageResponse } from "next/og";

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_ALT = "DEPTHLINE — collateral preflight for Solana lending";
export const OG_CONTENT_TYPE = "image/png";

/**
 * The social card is the landing thesis on one plate: product name, the
 * question, and the reading drawn. Dark instrument palette, square rules,
 * one signal colour — the same shelf→cliff shape the product itself draws.
 * Rendered by next/og (satori subset: flex only).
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
          background: "#07090b",
          color: "#edf1f4",
          padding: "60px 72px 56px",
          fontFamily: "monospace",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", fontSize: 30, letterSpacing: -0.5 }}>
            <span>DEPTH</span>
            <span style={{ color: "#f0a63e" }}>LINE</span>
          </div>
          <div style={{ display: "flex", fontSize: 18, letterSpacing: 3, color: "#8b96a3" }}>
            COLLATERAL PREFLIGHT · SOLANA LENDING
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 56 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 26, maxWidth: 660 }}>
            <div style={{ display: "flex", fontSize: 64, lineHeight: 1.06, letterSpacing: -1.6 }}>
              Before a token becomes collateral, prove it can be sold.
            </div>
            <div style={{ display: "flex", fontSize: 22, color: "#b6bfc8", lineHeight: 1.45 }}>
              Live executable quotes at your size · the largest sale inside your cost limit · the cliff · what stays
              uncovered
            </div>
          </div>

          {/* the reading, drawn */}
          <div style={{ display: "flex" }}>
            <svg width="380" height="300" viewBox="0 0 380 300">
              <rect x="8" y="8" width="364" height="284" fill="#040608" stroke="#1b232b" strokeWidth="1" />
              {[70, 120, 170, 220].map((yy) => (
                <line key={yy} x1="8" x2="372" y1={yy} y2={yy} stroke="#1b232b" strokeWidth="1" />
              ))}
              {/* constraint */}
              <line x1="8" x2="372" y1="120" y2="120" stroke="#f0a63e" strokeWidth="1.5" />
              {/* exposure marker */}
              <line x1="180" x2="180" y1="8" y2="292" stroke="#8b96a3" strokeWidth="1" />
              {/* capacity edge */}
              <line x1="240" x2="240" y1="8" y2="292" stroke="#f0a63e" strokeWidth="1" opacity="0.5" />
              {/* shelf */}
              <path
                d="M24 250 L70 244 L116 238 L162 228 L208 214 L240 196"
                fill="none"
                stroke="#f0a63e"
                strokeWidth="3"
              />
              {/* the cliff */}
              <path d="M240 196 L286 92 L332 40 L364 24" fill="none" stroke="#ec6873" strokeWidth="3" />
              {[
                [24, 250],
                [70, 244],
                [116, 238],
                [162, 228],
                [208, 214],
                [240, 196],
              ].map(([cx, cy]) => (
                <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="5" fill="#f0a63e" stroke="#040608" strokeWidth="2" />
              ))}
              {[
                [286, 92],
                [332, 40],
                [364, 24],
              ].map(([cx, cy]) => (
                <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="5" fill="#ec6873" stroke="#040608" strokeWidth="2" />
              ))}
            </svg>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid #2c3742",
            paddingTop: 26,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div style={{ display: "flex", width: 54, height: 3, background: "#f0a63e" }} />
            <div style={{ display: "flex", fontSize: 19, color: "#f0a63e", letterSpacing: 2 }}>
              OBSERVED, NEVER EXTRAPOLATED
            </div>
          </div>
          <div style={{ display: "flex", fontSize: 17, color: "#8b96a3", letterSpacing: 1.5 }}>
            READ-ONLY · NO WALLET
          </div>
        </div>
      </div>
    ),
    OG_SIZE,
  );
}
