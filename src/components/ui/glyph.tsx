import { ICON_PATHS, areaIcon, areaTint, type IconName } from "@/lib/area-icons";

/** One of the drawn icons: flat color, thick black line. */
export function Glyph({ name, tint = "#fff", size = 36 }: { name: IconName; tint?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill={tint} stroke="#000" strokeWidth={2} strokeLinejoin="round" aria-hidden="true">
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}

export function AreaGlyph({ area, size }: { area: { name: string; icon?: string | null; color?: string | null }; size?: number }) {
  return <Glyph name={areaIcon(area)} tint={areaTint(area)} size={size} />;
}

/** The mailbox on Today. The flag is up while something is due. */
export function Mailbox({ full }: { full: boolean }) {
  return (
    <svg width="118" height="104" viewBox="0 0 132 116" aria-hidden="true">
      <rect x="54" y="74" width="16" height="42" fill="#7a4a1c" />
      <path d="M62 74v42h8V74z" fill="#54310f" />
      <path d="M10 76V44a24 24 0 0 1 24-24h62a24 24 0 0 1 24 24v32z" fill="#dfe6ee" />
      <path d="M58 76V44a24 24 0 0 0-24-24h62a24 24 0 0 1 24 24v32z" fill="#aebccb" />
      <path d="M10 76V44a24 24 0 0 1 48 0v32z" fill="#26313d" />
      {full && (
        <>
          <path d="M18 74V50h50v24z" fill="#ffde2e" />
          <path d="M24 57h34M24 64h24" stroke="#000" strokeWidth="3" />
        </>
      )}
      <path d={full ? "M96 52V10h22v16h-14v26z" : "M96 44h30v18h-16v-10H96z"} fill="#e2231a" />
    </svg>
  );
}
