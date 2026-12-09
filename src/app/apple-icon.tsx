import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/**
 * The apple-touch mark — the sounding line on the instrument's night plate:
 * a shelf that holds, then drops. Same geometry as the in-app DepthMark.
 */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <svg width="180" height="180" viewBox="0 0 180 180">
        <rect width="180" height="180" fill="#07090b" />
        <rect x="14" y="14" width="152" height="152" fill="none" stroke="#2c3742" strokeWidth="2" />
        {/* the sound line: holds, then drops */}
        <path d="M38 72h52" stroke="#f0a63e" strokeWidth="7" strokeLinecap="square" />
        <path d="M90 72v18" stroke="#f0a63e" strokeWidth="7" />
        <path d="M90 90l34 34" stroke="#f0a63e" strokeWidth="7" strokeLinecap="square" />
        <circle cx="90" cy="72" r="7" fill="#ffc76e" />
      </svg>
    ),
    size,
  );
}
