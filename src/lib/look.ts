/** The background each person picks for themselves: a pattern behind the tree, and the colours of the light behind every page. */

export const PATTERNS = [
  { id: "rings", label: "Rings" },
  { id: "hills", label: "Hills" },
  { id: "fans", label: "Fans" },
  { id: "quilt", label: "Quilt" },
  { id: "plain", label: "Plain" },
] as const;
export type Pattern = (typeof PATTERNS)[number]["id"];

/** Three hues, and how strong they are. */
const PRESETS = {
  meadow: { label: "Meadow", hues: [155, 65, 250], strength: 1 },
  ocean: { label: "Ocean", hues: [235, 195, 280], strength: 1 },
  rose: { label: "Rose", hues: [10, 60, 330], strength: 1 },
  lavender: { label: "Lavender", hues: [300, 345, 255], strength: 1 },
  sand: { label: "Sand", hues: [85, 60, 110], strength: 0.65 },
  stone: { label: "Stone", hues: [250, 250, 250], strength: 0.14 },
} as const;
type Preset = keyof typeof PRESETS;
export const COLOURS = (Object.keys(PRESETS) as Preset[]).map((id) => ({ id, label: PRESETS[id].label }));

/** A preset, or a hue of their own: h0 to h359. */
export type Colour = Preset | `h${number}`;
export type Look = { pattern: Pattern; colour: Colour };
export const DEFAULT_LOOK: Look = { pattern: "rings", colour: "meadow" };

export const ownHue = (c: Colour): number | null => {
  const m = /^h(\d{1,3})$/.exec(c);
  return m && Number(m[1]) < 360 ? Number(m[1]) : null;
};

/** Reads what was saved, or sent by a browser. Null when it isn't a look. */
export function parseLook(s: unknown): Look | null {
  if (typeof s !== "string") return null;
  const [pattern, colour, ...rest] = s.split(".");
  if (rest.length || !colour || !PATTERNS.some((p) => p.id === pattern)) return null;
  if (!Object.hasOwn(PRESETS, colour) && ownHue(colour as Colour) === null) return null;
  return { pattern: pattern as Pattern, colour: colour as Colour };
}
export const writeLook = (l: Look) => `${l.pattern}.${l.colour}`;

/** OKLCH to hex. Even steps of lightness to the eye, so words stay as easy to read on any hue. */
export function oklch(l: number, c: number, h: number): string {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ];
  return `#${rgb
    .map((x) => Math.min(1, Math.max(0, x)))
    .map((x) => Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055)))
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("")}`;
}

const LIGHT = [
  [0.885, 0.072],
  [0.915, 0.068],
  [0.9, 0.055],
];
const DARK = [
  [0.325, 0.07],
  [0.27, 0.045],
  [0.285, 0.07],
];

/** On a dark screen the glows are too dim to tell apart in a small dot, so the dots there are brighter. */
const DARK_DOT = [
  [0.56, 0.1],
  [0.5, 0.09],
  [0.46, 0.1],
];

/** The three glows of a colour, for light and for dark screens. */
export function glows(colour: Colour): { light: string[]; dark: string[]; darkDot: string[] } {
  const own = ownHue(colour);
  const { hues, strength } = own === null ? PRESETS[colour as Preset] : { hues: [own, own + 50, own - 50], strength: 1 };
  const mix = (steps: number[][]) => steps.map(([l, c], i) => oklch(l, c * strength, hues[i]));
  return { light: mix(LIGHT), dark: mix(DARK), darkDot: mix(DARK_DOT) };
}

/** Both sets as CSS variables; the stylesheet picks by the device's light or dark setting. */
export function glowVars(colour: Colour): Record<`--${string}`, string> {
  const { light, dark } = glows(colour);
  return Object.fromEntries([...light.map((c, i) => [`--l${i + 1}`, c]), ...dark.map((c, i) => [`--d${i + 1}`, c])]);
}
