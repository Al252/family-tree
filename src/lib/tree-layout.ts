/**
 * Tree layout: turns people + families into card positions and connector lines.
 *
 * Model: a Family (union) joins up to two partners and lists their children,
 * the same shape GEDCOM uses. Views:
 *   - ancestors:   pedigree of the focus person (parents above, grandparents above them, ...)
 *   - descendants: the focus person, their partners, and children below, recursively
 *   - hourglass:   both at once, plus the focus person's siblings beside them
 *
 * Pure functions with no React or DB, so they are easy to test.
 */

export interface TreePerson {
  id: string;
  name: string;
  label: string;
  sex: "male" | "female" | "unknown";
  isLiving: boolean;
  photoUrl: string | null;
}

export interface TreeFamily {
  id: string;
  partner1Id: string | null;
  partner2Id: string | null;
  childIds: string[];
}

export type TreeView = "ancestors" | "descendants" | "hourglass";

export interface PlacedNode {
  id: string;
  x: number;
  y: number;
}

export interface Layout {
  nodes: PlacedNode[];
  /** Polylines, each a list of [x, y] points. */
  lines: [number, number][][];
  /** Union markers between partners. */
  dots: [number, number][];
  width: number;
  height: number;
}

export const CARD_W = 172;
export const CARD_H = 64;
const PARTNER_GAP = 32;
const SIBLING_GAP = 24;
const ROW = 160;
const PAD = 48;
const BAR = CARD_H + (ROW - CARD_H) / 2; // y of the horizontal bar below a couple, relative to its row

interface Block {
  width: number;
  /** x of the centre of the block's root card, relative to the block's left edge. */
  anchorX: number;
  nodes: PlacedNode[];
  lines: [number, number][][];
  dots: [number, number][];
}

function translate(b: Block, dx: number, dy: number): Block {
  return {
    width: b.width,
    anchorX: b.anchorX + dx,
    nodes: b.nodes.map((n) => ({ id: n.id, x: n.x + dx, y: n.y + dy })),
    lines: b.lines.map((l) => l.map(([x, y]) => [x + dx, y + dy] as [number, number])),
    dots: b.dots.map(([x, y]) => [x + dx, y + dy] as [number, number]),
  };
}

export class FamilyGraph {
  readonly people: Map<string, TreePerson>;
  readonly families: TreeFamily[];
  private asPartner = new Map<string, TreeFamily[]>();
  private asChild = new Map<string, TreeFamily[]>();

  constructor(people: TreePerson[], families: TreeFamily[]) {
    this.people = new Map(people.map((p) => [p.id, p]));
    this.families = families;
    for (const f of families) {
      for (const pid of [f.partner1Id, f.partner2Id]) {
        if (!pid) continue;
        const list = this.asPartner.get(pid) ?? [];
        list.push(f);
        this.asPartner.set(pid, list);
      }
      for (const c of f.childIds) {
        const list = this.asChild.get(c) ?? [];
        list.push(f);
        this.asChild.set(c, list);
      }
    }
  }

  partnerFamilies(id: string) {
    return this.asPartner.get(id) ?? [];
  }

  parentFamilies(id: string) {
    return this.asChild.get(id) ?? [];
  }

  parentFamily(id: string): TreeFamily | undefined {
    return this.parentFamilies(id)[0];
  }

  parents(id: string): string[] {
    const out: string[] = [];
    for (const f of this.parentFamilies(id)) {
      for (const p of [f.partner1Id, f.partner2Id]) if (p && !out.includes(p)) out.push(p);
    }
    return out;
  }

  partners(id: string): string[] {
    const out: string[] = [];
    for (const f of this.partnerFamilies(id)) {
      const other = f.partner1Id === id ? f.partner2Id : f.partner1Id;
      if (other && !out.includes(other)) out.push(other);
    }
    return out;
  }

  children(id: string): string[] {
    const out: string[] = [];
    for (const f of this.partnerFamilies(id)) for (const c of f.childIds) if (!out.includes(c)) out.push(c);
    return out;
  }

  siblings(id: string): string[] {
    const out: string[] = [];
    for (const f of this.parentFamilies(id)) for (const c of f.childIds) if (c !== id && !out.includes(c)) out.push(c);
    return out;
  }

  has(id: string) {
    return this.people.has(id);
  }
}

/** Descendant block: root card, its partners to the right, children below. */
function descendants(g: FamilyGraph, id: string, depth: number, seen: Set<string>): Block {
  seen.add(id);
  const fams = g.partnerFamilies(id);
  const spouses: (string | null)[] = fams.map((f) => (f.partner1Id === id ? f.partner2Id : f.partner1Id));
  // A spouse can only appear once in the layout.
  const shownSpouses = spouses.map((s) => (s && !seen.has(s) ? s : null));
  shownSpouses.forEach((s) => s && seen.add(s));

  const slots = [id, ...shownSpouses.filter((s): s is string => !!s)];
  const coupleWidth = slots.length * CARD_W + (slots.length - 1) * PARTNER_GAP;

  // Child blocks, grouped by family so each group hangs from its own union.
  const groups: { famIndex: number; blocks: Block[] }[] = [];
  if (depth > 0) {
    fams.forEach((f, i) => {
      const blocks: Block[] = [];
      for (const c of f.childIds) {
        if (seen.has(c) || !g.has(c)) continue;
        blocks.push(descendants(g, c, depth - 1, seen));
      }
      if (blocks.length) groups.push({ famIndex: i, blocks });
    });
  }
  const allChildren = groups.flatMap((gr) => gr.blocks);
  const childrenWidth = allChildren.length
    ? allChildren.reduce((s, b) => s + b.width, 0) + SIBLING_GAP * (allChildren.length - 1)
    : 0;

  const width = Math.max(coupleWidth, childrenWidth);
  const coupleX0 = (width - coupleWidth) / 2;
  const childX0 = (width - childrenWidth) / 2;

  const nodes: PlacedNode[] = slots.map((pid, i) => ({ id: pid, x: coupleX0 + i * (CARD_W + PARTNER_GAP), y: 0 }));
  const lines: [number, number][][] = [];
  const dots: [number, number][] = [];

  // Union point for each family.
  const unionX: number[] = fams.map((_, i) => {
    const spouse = shownSpouses[i];
    if (!spouse) return coupleX0 + CARD_W / 2; // single parent or spouse shown elsewhere
    const slot = slots.indexOf(spouse);
    return coupleX0 + slot * (CARD_W + PARTNER_GAP) - PARTNER_GAP / 2;
  });
  fams.forEach((_, i) => {
    const spouse = shownSpouses[i];
    if (!spouse) return;
    const slot = slots.indexOf(spouse);
    const y = CARD_H / 2;
    // Line from the root card's right edge to the spouse's left edge.
    lines.push([
      [coupleX0 + CARD_W, y],
      [coupleX0 + slot * (CARD_W + PARTNER_GAP), y],
    ]);
    dots.push([unionX[i], y]);
  });

  let cursor = childX0;
  const childNodes: PlacedNode[] = [];
  for (const gr of groups) {
    const anchors: number[] = [];
    for (const b of gr.blocks) {
      const placed = translate(b, cursor, ROW);
      nodes.push(...placed.nodes);
      lines.push(...placed.lines);
      dots.push(...placed.dots);
      anchors.push(placed.anchorX);
      childNodes.push(...placed.nodes);
      cursor += b.width + SIBLING_GAP;
    }
    const ux = unionX[gr.famIndex];
    const startY = shownSpouses[gr.famIndex] ? CARD_H / 2 : CARD_H;
    const minX = Math.min(ux, ...anchors);
    const maxX = Math.max(ux, ...anchors);
    lines.push([
      [ux, startY],
      [ux, BAR],
    ]);
    if (maxX > minX) lines.push([[minX, BAR], [maxX, BAR]]);
    for (const a of anchors) lines.push([[a, BAR], [a, ROW]]);
  }

  return { width, anchorX: coupleX0 + CARD_W / 2, nodes, lines, dots };
}

/** Ancestor block: root card at row 0, parents above, their parents above them. */
function ancestors(g: FamilyGraph, id: string, depth: number, seen: Set<string>): Block & { unionX: number | null } {
  seen.add(id);
  const single: Block & { unionX: null } = {
    width: CARD_W,
    anchorX: CARD_W / 2,
    nodes: [{ id, x: 0, y: 0 }],
    lines: [],
    dots: [],
    unionX: null,
  };
  const pf = g.parentFamily(id);
  if (!pf || depth <= 0) return single;

  const father = pf.partner1Id && g.has(pf.partner1Id) && !seen.has(pf.partner1Id) ? pf.partner1Id : null;
  const mother = pf.partner2Id && g.has(pf.partner2Id) && !seen.has(pf.partner2Id) ? pf.partner2Id : null;
  if (!father && !mother) return single;

  const left = father ? ancestors(g, father, depth - 1, seen) : null;
  const right = mother ? ancestors(g, mother, depth - 1, seen) : null;

  const nodes: PlacedNode[] = [];
  const lines: [number, number][][] = [];
  const dots: [number, number][] = [];
  let ux: number;
  let parentsWidth: number;
  const py = -ROW;

  if (left && right) {
    const l = translate(left, 0, py);
    const r = translate(right, left.width + PARTNER_GAP, py);
    nodes.push(...l.nodes, ...r.nodes);
    lines.push(...l.lines, ...r.lines);
    dots.push(...l.dots, ...r.dots);
    const fatherRight = l.anchorX + CARD_W / 2;
    const motherLeft = r.anchorX - CARD_W / 2;
    ux = (fatherRight + motherLeft) / 2;
    lines.push([
      [fatherRight, py + CARD_H / 2],
      [motherLeft, py + CARD_H / 2],
    ]);
    dots.push([ux, py + CARD_H / 2]);
    lines.push([
      [ux, py + CARD_H / 2],
      [ux, py + BAR],
    ]);
    parentsWidth = left.width + PARTNER_GAP + right.width;
  } else {
    const only = translate((left ?? right)!, 0, py);
    nodes.push(...only.nodes);
    lines.push(...only.lines);
    dots.push(...only.dots);
    ux = only.anchorX;
    lines.push([
      [ux, py + CARD_H],
      [ux, py + BAR],
    ]);
    parentsWidth = only.width;
  }

  let rootX = ux - CARD_W / 2;
  let shift = 0;
  if (rootX < 0) {
    shift = -rootX;
    rootX = 0;
  }
  nodes.push({ id, x: rootX - shift, y: 0 });
  lines.push([
    [ux, py + BAR],
    [ux, 0],
  ]);
  const block: Block = { width: Math.max(parentsWidth, rootX + CARD_W), anchorX: ux, nodes, lines, dots };
  const out = shift ? translate(block, shift, 0) : block;
  return { ...out, width: Math.max(parentsWidth + shift, rootX + CARD_W), unionX: ux + shift };
}

function mergeBlocks(a: Block, b: Block): Block {
  const ids = new Set(a.nodes.map((n) => n.id));
  return {
    width: Math.max(a.width, b.width),
    anchorX: a.anchorX,
    nodes: [...a.nodes, ...b.nodes.filter((n) => !ids.has(n.id))],
    lines: [...a.lines, ...b.lines],
    dots: [...a.dots, ...b.dots],
  };
}

function finish(block: Block): Layout {
  if (!block.nodes.length) return { nodes: [], lines: [], dots: [], width: 0, height: 0 };
  const xs = block.nodes.map((n) => n.x);
  const ys = block.nodes.map((n) => n.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const t = translate(block, PAD - minX, PAD - minY);
  const maxX = Math.max(...t.nodes.map((n) => n.x)) + CARD_W + PAD;
  const maxY = Math.max(...t.nodes.map((n) => n.y)) + CARD_H + PAD;
  return { nodes: t.nodes, lines: t.lines, dots: t.dots, width: maxX, height: maxY };
}

export interface LayoutOptions {
  view: TreeView;
  generationsUp?: number;
  generationsDown?: number;
}

export function layoutTree(g: FamilyGraph, focusId: string, opts: LayoutOptions): Layout {
  if (!g.has(focusId)) return finish({ width: 0, anchorX: 0, nodes: [], lines: [], dots: [] });
  const up = opts.generationsUp ?? 3;
  const down = opts.generationsDown ?? 3;

  if (opts.view === "descendants") {
    return finish(descendants(g, focusId, down, new Set()));
  }

  const anc = ancestors(g, focusId, up, new Set());
  let block: Block = anc;

  if (opts.view === "hourglass") {
    // Everyone already shown above must not be repeated below.
    const seen = new Set(anc.nodes.map((n) => n.id));
    seen.delete(focusId);
    const desc = descendants(g, focusId, down, seen);
    // Line up the focus card in both blocks.
    const shifted = translate(desc, anc.anchorX - desc.anchorX, 0);
    block = mergeBlocks(shifted, translate(anc, 0, 0));
  }

  // Siblings sit to the right of everything on the focus row, joined to the parents' union.
  if (anc.unionX !== null) {
    const shown = new Set(block.nodes.map((n) => n.id));
    const sibs = g.siblings(focusId).filter((s) => g.has(s) && !shown.has(s));
    if (sibs.length) {
      const rowRight = Math.max(...block.nodes.filter((n) => n.y === 0).map((n) => n.x + CARD_W));
      const barY = -ROW + BAR;
      let x = rowRight + SIBLING_GAP * 2;
      const anchors: number[] = [];
      for (const s of sibs) {
        block.nodes.push({ id: s, x, y: 0 });
        anchors.push(x + CARD_W / 2);
        block.lines.push([
          [x + CARD_W / 2, barY],
          [x + CARD_W / 2, 0],
        ]);
        x += CARD_W + SIBLING_GAP;
      }
      block.lines.push([
        [anc.unionX, barY],
        [Math.max(...anchors), barY],
      ]);
    }
  }

  return finish(block);
}

/** Every person reachable from `id` through any relationship, used to pick a sensible default focus. */
export function connectedCount(g: FamilyGraph, id: string): number {
  const seen = new Set<string>([id]);
  const queue = [id];
  while (queue.length) {
    const cur = queue.pop()!;
    for (const n of [...g.parents(cur), ...g.partners(cur), ...g.children(cur)]) {
      if (!seen.has(n)) {
        seen.add(n);
        queue.push(n);
      }
    }
  }
  return seen.size;
}

/**
 * Plain-English relationship of `b` to `a` for the person panel ("Parent", "Grandparent", "Cousin").
 * Covers the close relationships shown on a profile; anything further reads as "Relative".
 */
export function relationshipLabel(g: FamilyGraph, a: string, b: string): string | null {
  if (a === b) return null;
  if (g.parents(a).includes(b)) return "Parent";
  if (g.children(a).includes(b)) return "Child";
  if (g.partners(a).includes(b)) return "Partner";
  if (g.siblings(a).includes(b)) return "Sibling";
  const grandparents = g.parents(a).flatMap((p) => g.parents(p));
  if (grandparents.includes(b)) return "Grandparent";
  const grandchildren = g.children(a).flatMap((c) => g.children(c));
  if (grandchildren.includes(b)) return "Grandchild";
  const auntsUncles = g.parents(a).flatMap((p) => g.siblings(p));
  if (auntsUncles.includes(b)) return "Aunt or uncle";
  const niblings = g.siblings(a).flatMap((s) => g.children(s));
  if (niblings.includes(b)) return "Niece or nephew";
  const cousins = auntsUncles.flatMap((u) => g.children(u));
  if (cousins.includes(b)) return "Cousin";
  return null;
}
