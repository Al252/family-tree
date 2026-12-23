/**
 * Every relative without a photo is drawn as a bird. The bird follows from the name alone, so the same
 * person looks the same everywhere (tree, lists, inbox, the "add person" form) with nothing extra stored.
 */

export const SPECIES = ["robin", "owl", "toucan", "parrot", "penguin", "duck", "cockatoo", "cardinal", "puffin", "peacock", "bluetit", "hummingbird"] as const;
export type Species = (typeof SPECIES)[number];

export const EXTRAS = ["glasses", "scarf", "bowtie", "hat", "flower", "headphones"] as const;
export type Extra = (typeof EXTRAS)[number];

export interface BirdLook {
  species: Species;
  /** Main plumage, its shaded side, the belly, and the wing and crest. */
  body: string;
  shade: string;
  belly: string;
  wing: string;
  beak: string;
  /** A light and a strong backdrop that suit this bird. Ink text is readable on both. */
  tint: string;
  field: string;
  extra: Extra | null;
}

type Plumage = [body: string, shade: string, belly: string, wing: string, beak: string, tint: string, field: string];

const PLUMAGE: Record<Species, Plumage[]> = {
  robin: [
    ["#9a6b4a", "#7d5338", "#ff7a4d", "#6f4830", "#ffc52e", "#ffe3d6", "#ffb08f"],
    ["#5f86a8", "#486c8c", "#ff9166", "#3f607d", "#ffc52e", "#dcedfb", "#9fd0f5"],
    ["#6f8f55", "#587441", "#ffd25e", "#4b6437", "#ff8a3d", "#eaf5d9", "#bfe08d"],
  ],
  owl: [
    ["#8d6bc4", "#7152a6", "#e9dcff", "#5f4391", "#ffc52e", "#ece2ff", "#c9b0f5"],
    ["#c58a4f", "#a66f39", "#ffe9c7", "#8e5c2d", "#ff9b3d", "#ffecd0", "#ffcd85"],
    ["#4f9c94", "#3a7f78", "#d8f5ec", "#306b65", "#ffc52e", "#d9f4ee", "#93dccd"],
  ],
  toucan: [
    ["#2f3f55", "#212e40", "#fff3d1", "#212e40", "#ff9b2e", "#ffefc4", "#ffd35c"],
    ["#23635a", "#184a43", "#fff6c9", "#184a43", "#ff7a4d", "#d6f3e6", "#8edfbd"],
    ["#5b3a78", "#442a5c", "#fff3d1", "#442a5c", "#ffb52e", "#ffe3d2", "#ffb592"],
  ],
  parrot: [
    ["#ef4f4a", "#cc3834", "#ffd24a", "#2f8fd8", "#3b4252", "#ffe0dc", "#ffada5"],
    ["#35b86b", "#239653", "#ffe36e", "#ef6a3c", "#3b4252", "#d8f6e2", "#93e3b0"],
    ["#2f9be8", "#1f7fc6", "#ffd24a", "#1f63a8", "#3b4252", "#d8eeff", "#94d1ff"],
  ],
  penguin: [
    ["#33507a", "#24395a", "#ffffff", "#24395a", "#ffa62e", "#dce9fb", "#a3c8f5"],
    ["#4a3f66", "#352c4c", "#ffffff", "#352c4c", "#ff8a4d", "#e9e2f8", "#c4b3ec"],
    ["#2c7a86", "#1d5d67", "#ffffff", "#1d5d67", "#ffc52e", "#ffe6dd", "#ffbda8"],
  ],
  duck: [
    ["#ffd23f", "#f2b41d", "#fff1b3", "#f2b41d", "#ff8a2e", "#fff3c2", "#ffdc5e"],
    ["#f6f4ee", "#dcd8cb", "#ffffff", "#dcd8cb", "#ffa62e", "#d9f1ff", "#8fd6ff"],
    ["#a9744b", "#8a5a36", "#e8c9a5", "#2f8f6b", "#ffc52e", "#e2f4e4", "#a5dcae"],
  ],
  cockatoo: [
    ["#fff4ee", "#f0d9ce", "#ffffff", "#f0d9ce", "#59616e", "#ffdfe9", "#ff9fc0"],
    ["#ffb3cb", "#f08fae", "#ffe3ec", "#f08fae", "#59616e", "#fff0c9", "#ffd566"],
    ["#a9c7f7", "#83a8e4", "#e3eeff", "#83a8e4", "#59616e", "#e4f7dc", "#b2e39c"],
  ],
  cardinal: [
    ["#e23d4b", "#bd2937", "#ff8f8a", "#a92230", "#ffb52e", "#ffdfe1", "#ffaab0"],
    ["#f0862f", "#cf6a18", "#ffd19a", "#b75a10", "#ffd23f", "#ffe9cf", "#ffc387"],
    ["#3f74d8", "#2c5bb6", "#a9c8ff", "#264d9c", "#ffc52e", "#dde9ff", "#a9c8ff"],
  ],
  puffin: [
    ["#38434f", "#28313b", "#ffffff", "#28313b", "#ff6f3d", "#dff2f7", "#9bdcea"],
    ["#5a4654", "#43333f", "#ffffff", "#43333f", "#ff5a5a", "#fbe4ef", "#f7b2d3"],
    ["#2f5d50", "#20453a", "#ffffff", "#20453a", "#ff7a3d", "#fff0c4", "#ffd866"],
  ],
  peacock: [
    ["#2a7fd1", "#1c66b0", "#8ed8ff", "#1c66b0", "#ffc52e", "#d3f3ea", "#7fdcc0"],
    ["#8a4fc9", "#6f39aa", "#dcb8ff", "#6f39aa", "#ffc52e", "#efe0ff", "#d2aaff"],
    ["#12908f", "#0c7170", "#9cecdf", "#0c7170", "#ff9b3d", "#ffe9d2", "#ffc999"],
  ],
  bluetit: [
    ["#4aa8e0", "#338cc2", "#ffe25e", "#2b79aa", "#3b4252", "#d9f0ff", "#9ad8ff"],
    ["#7cc255", "#62a63d", "#fff08a", "#4f8a30", "#3b4252", "#e7f7da", "#bbe79a"],
    ["#e88a4a", "#cb6f31", "#ffe3b0", "#a95722", "#3b4252", "#ffe8d5", "#ffc299"],
  ],
  hummingbird: [
    ["#1fae96", "#148d79", "#ffc7dc", "#117465", "#3b4252", "#d3f5ee", "#84e3d1"],
    ["#e35aa0", "#c2408a", "#ffe0a8", "#a43473", "#3b4252", "#ffe0f0", "#ffa9d3"],
    ["#5b6fe0", "#4456c2", "#ffd1e6", "#3848a6", "#3b4252", "#e3e6ff", "#b4bfff"],
  ],
};

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // Mix, so that names differing only in the last letters still land far apart.
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  return h >>> 0;
}

export function birdFor(name: string): BirdLook {
  const h = hash(name.normalize("NFC").trim().toLowerCase());
  const species = SPECIES[h % SPECIES.length];
  const looks = PLUMAGE[species];
  const [body, shade, belly, wing, beak, tint, field] = looks[(h >>> 5) % looks.length];
  const e = (h >>> 11) % 9;
  return { species, body, shade, belly, wing, beak, tint, field, extra: EXTRAS[e] ?? null };
}

export const SPECIES_NAMES: Record<Species, string> = {
  robin: "robin",
  owl: "owl",
  toucan: "toucan",
  parrot: "parrot",
  penguin: "penguin",
  duck: "duck",
  cockatoo: "cockatoo",
  cardinal: "cardinal",
  puffin: "puffin",
  peacock: "peacock",
  bluetit: "blue tit",
  hummingbird: "hummingbird",
};
