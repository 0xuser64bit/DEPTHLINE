import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/**
 * The touch icon: the Depthline mark — a depth line that holds a shelf, then
 * breaks and drops, with a sounding at the break. iOS rounds the corners.
 */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <svg width="180" height="180" viewBox="0 0 24 24">
        <rect width="24" height="24" fill="#0f4c75" />
        <path
          d="M4 8.75h7.4c1.3 0 2.1.7 2.6 1.9l3.2 8.6"
          fill="none"
          stroke="#ffffff"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="11.4" cy="8.75" r="2.1" fill="#ffffff" />
      </svg>
    ),
    size,
  );
}
