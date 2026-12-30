import { ImageResponse } from "next/og";
import { ICON_PATHS } from "./area-icons";

/** The app icon: the drawn home page on link blue. */
export function appIcon(size: number) {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#0000ee" }}>
        <svg width={size * 0.72} height={size * 0.72} viewBox="0 0 32 32" fill="#ffee00" stroke="#000" strokeWidth={2} strokeLinejoin="round">
          <path d={ICON_PATHS.home} />
        </svg>
      </div>
    ),
    { width: size, height: size },
  );
}
