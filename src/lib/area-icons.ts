// The drawn icons an area can use, and how one is chosen when nobody picked.
// Paths sit in a 32x32 box and are drawn with a 2px black outline.

export const ICON_PATHS = {
  feed: "M3 4h26v18H15l-7 7v-7H3zM8 10h16M8 16h10",
  home: "M3 3h26v26H3zM3 9h26M8 14h16M8 19h16M8 24h9",
  today: "M4 5h24v24H4zM4 11h24M10 19l4 5 8-9",
  calendar: "M4 6h24v23H4zM4 12h24M10 2v7M22 2v7M12 12v17M20 12v17M4 20h24",
  book: "M4 6q6-2 12 2q6-4 12-2v20q-6-2-12 2q-6-4-12-2zM16 8v20",
  heart: "M16 28L4 16V9l5-5h4l3 4 3-4h4l5 5v7zM7 15h6l2-4 3 8 2-4h5",
  blocks: "M4 28V16h11v12zM17 28V16h11v12zM10 15V4h12v11z",
  flag: "M7 29V3M7 4h20l-5 6 5 6H7",
  swim: "M3 21q3-4 6.5 0t6.5 0 6.5 0 6.5 0v8H3zM7 16l8-7 6 7M22 5h5v5h-5z",
  house: "M3 16L16 4l13 12h-4v13H7V16zM13 29v-9h6v9",
  briefcase: "M3 10h26v18H3zM11 10V5h10v5M3 18h26M14 16h4v5h-4z",
  people: "M7 4h6v7H7zM19 4h6v7h-6zM3 28V15h12v13zM17 28V15h12v13z",
  folder: "M3 7h10l3 4h13v17H3zM3 14h26",
  star: "M16 3l4 9 9 1-7 6 2 10-8-5-8 5 2-10-7-6 9-1z",
  flask: "M12 3h8v9l8 16H4l8-16zM9 20h14",
  money: "M3 8h26v17H3zM12 13h8v7h-8zM6 11v3M26 19v3",
  music: "M12 24V6h15v15M12 11h15M5 21h7v7H5zM20 18h7v7h-7z",
  globe: "M10 3h12l7 7v12l-7 7H10l-7-7V10zM3 16h26M16 3q-8 13 0 26M16 3q8 13 0 26",
  face: "M16 3a13 13 0 1 0 .1 0zM11 12v3M21 12v3M10 19q6 6 12 0",
  page: "M6 3h13l7 7v19H6zM19 3v7h7M10 16h12M10 21h12",
  mail: "M3 7h26v19H3zM3 7l13 11L29 7",
  map: "M16 11V8M12 19l-3 3M20 19l3 3M12 3h8v6h-8zM3 22h8v7H3zM21 22h8v7h-8zM12 11h8v8h-8z",
  find: "M13 4a9 9 0 1 0 .1 0zM19 20l9 9",
  pencil: "M4 28l2-8L21 4l7 7-15 15zM18 8l7 7",
} as const;

export type IconName = keyof typeof ICON_PATHS;

/** The icons a person or an agent may give an area. */
export const AREA_ICONS = [
  "folder", "book", "flask", "heart", "blocks", "flag", "swim", "house", "briefcase",
  "people", "star", "money", "music", "globe", "pencil",
] as const satisfies readonly IconName[];
export type AreaIcon = (typeof AREA_ICONS)[number];

const TINTS: Record<AreaIcon, string> = {
  folder: "#ffe45c",
  book: "#ff4b3e",
  flask: "#b48cff",
  heart: "#ff8fc0",
  blocks: "#ffc21a",
  flag: "#5bd15b",
  swim: "#4cc4ff",
  house: "#ff9a3d",
  briefcase: "#d59a5b",
  people: "#7fd9c4",
  star: "#ffee00",
  money: "#8be08b",
  music: "#ff7ad9",
  globe: "#6fa8ff",
  pencil: "#ffd27a",
};

const WORDS: [RegExp, AreaIcon][] = [
  [/school|class|course|study|studies|college|university|learn/i, "book"],
  [/research|lab|science/i, "flask"],
  [/build|project|code|software|startup|side/i, "blocks"],
  [/lead|club|volunteer|service/i, "flag"],
  [/train|sport|fitness|gym|exercise|swim|run/i, "swim"],
  [/health|medical|wellness/i, "heart"],
  [/career|work|job|business|office/i, "briefcase"],
  [/people|family|friend|social|relationship/i, "people"],
  [/money|financ|budget/i, "money"],
  [/music|band|piano|guitar/i, "music"],
  [/travel|trip|world/i, "globe"],
  [/writ|journal|blog|art|design/i, "pencil"],
  [/life|home|house|personal/i, "house"],
];

/** The area's chosen icon, else one that suits its name, else a folder. */
export function areaIcon(area: { name: string; icon?: string | null }): AreaIcon {
  const picked = AREA_ICONS.find((i) => i === area.icon);
  return picked ?? WORDS.find(([re]) => re.test(area.name))?.[1] ?? "folder";
}

export const NAMED_COLORS: Record<string, string> = {
  red: "#ff4b3e",
  orange: "#ff9a3d",
  yellow: "#ffee00",
  green: "#5bd15b",
  cyan: "#4cc4ff",
  blue: "#6fa8ff",
  violet: "#b48cff",
  magenta: "#ff7ad9",
  brown: "#d59a5b",
};

/** Black or white, whichever reads better on a color. Anything but a hex color counts as light. */
export function inkOn(hex: string): "#000" | "#fff" {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return "#000";
  const full = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(full.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  // Where black and white have the same contrast.
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#000" : "#fff";
}

/** The area's color when it has a usable one, else its icon's own. */
export function areaTint(area: { name: string; icon?: string | null; color?: string | null }): string {
  const c = area.color?.trim().toLowerCase();
  if (c && NAMED_COLORS[c]) return NAMED_COLORS[c];
  if (c && /^#([0-9a-f]{3}|[0-9a-f]{6})$/.test(c)) return c;
  return TINTS[areaIcon(area)];
}
