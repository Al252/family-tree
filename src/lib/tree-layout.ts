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

export type TreeView = "everyone" | "ancestors" | "descendants" | "hourglass";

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
  /** Long parent-to-child links between separately laid-out branches (drawn dashed). */
  links: [number, number][][];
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
  /** "familyId:childId" pairs whose connector is already drawn. */
  drawn?: string[];
}

function translate(b: Block, dx: number, dy: number): Block {
  return {
    width: b.width,
    anchorX: b.anchorX + dx,
    nodes: b.nodes.map((n) => ({ id: n.id, x: n.x + dx, y: n.y + dy })),
    lines: b.lines.map((l) => l.map(([x, y]) => [x + dx, y + dy] as [number, number])),
    dots: b.dots.map(([x, y]) => [x + dx, y + dy] as [number, number]),
    drawn: b.drawn,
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
  const drawn: string[] = [];
  for (const gr of groups) {
    const anchors: number[] = [];
    for (const b of gr.blocks) {
      const placed = translate(b, cursor, ROW);
      nodes.push(...placed.nodes);
      lines.push(...placed.lines);
      dots.push(...placed.dots);
      drawn.push(`${fams[gr.famIndex].id}:${b.nodes[0].id}`, ...(b.drawn ?? []));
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

  return { width, anchorX: coupleX0 + CARD_W / 2, nodes, lines, dots, drawn };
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

function finish(block: Block, links: [number, number][][] = []): Layout {
  if (!block.nodes.length) return { nodes: [], lines: [], dots: [], links: [], width: 0, height: 0 };
  const xs = block.nodes.map((n) => n.x);
  const ys = block.nodes.map((n) => n.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const t = translate(block, PAD - minX, PAD - minY);
  const maxX = Math.max(...t.nodes.map((n) => n.x)) + CARD_W + PAD;
  const maxY = Math.max(...t.nodes.map((n) => n.y)) + CARD_H + PAD;
  const tl = links.map((l) => l.map(([x, y]) => [x + PAD - minX, y + PAD - minY] as [number, number]));
  return { nodes: t.nodes, lines: t.lines, dots: t.dots, links: tl, width: maxX, height: maxY };
}

export interface LayoutOptions {
  view: TreeView;
  generationsUp?: number;
  generationsDown?: number;
}

export function layoutTree(g: FamilyGraph, focusId: string, opts: LayoutOptions): Layout {
  if (opts.view === "everyone") return layoutEveryone(g);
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

/** Generation number per person: parents one above their children, partners level. */
function generations(g: FamilyGraph): Map<string, number> {
  const gen = new Map<string, number>();
  for (const start of g.people.keys()) {
    if (gen.has(start)) continue;
    gen.set(start, 0);
    const queue = [start];
    while (queue.length) {
      const cur = queue.shift()!;
      const c = gen.get(cur)!;
      const visit = (id: string, v: number) => {
        if (!gen.has(id) && g.has(id)) {
          gen.set(id, v);
          queue.push(id);
        }
      };
      g.parents(cur).forEach((p) => visit(p, c - 1));
      g.children(cur).forEach((k) => visit(k, c + 1));
      g.partners(cur).forEach((p) => visit(p, c));
    }
  }
  return gen;
}

/**
 * The whole tree with no focus person: every family line laid out from its oldest
 * ancestors down, branches side by side, rows lined up by generation. Where someone's
 * parents are drawn in another branch (in-laws), a dashed link joins them.
 */
export function layoutEveryone(g: FamilyGraph): Layout {
  const gen = generations(g);
  const seen = new Set<string>();
  const descCount = new Map<string, number>();
  const countDesc = (id: string, stack = new Set<string>()): number => {
    if (descCount.has(id)) return descCount.get(id)!;
    if (stack.has(id)) return 0;
    stack.add(id);
    const n = g.children(id).reduce((s, c) => s + 1 + countDesc(c, stack), 0);
    descCount.set(id, n);
    return n;
  };
  // Roots: people with no known parents, oldest generation first, biggest family lines first.
  const roots = [...g.people.keys()]
    .filter((id) => g.parents(id).filter((p) => g.has(p)).length === 0)
    .sort((a, b) => gen.get(a)! - gen.get(b)! || countDesc(b) - countDesc(a));

  // Lay out each component's branches together so in-laws sit next to the branch they marry into.
  const component = new Map<string, number>();
  let compIdx = 0;
  for (const id of g.people.keys()) {
    if (component.has(id)) continue;
    const stack = [id];
    component.set(id, compIdx);
    while (stack.length) {
      const cur = stack.pop()!;
      for (const n of [...g.parents(cur), ...g.children(cur), ...g.partners(cur)]) {
        if (g.has(n) && !component.has(n)) {
          component.set(n, compIdx);
          stack.push(n);
        }
      }
    }
    compIdx++;
  }
  const compSize = new Map<number, number>();
  for (const c of component.values()) compSize.set(c, (compSize.get(c) ?? 0) + 1);
  roots.sort((a, b) => compSize.get(component.get(b)!)! - compSize.get(component.get(a)!)! || component.get(a)! - component.get(b)!);

  const compMinGen = new Map<number, number>();
  for (const [id, v] of gen) {
    const c = component.get(id)!;
    compMinGen.set(c, Math.min(compMinGen.get(c) ?? Infinity, v));
  }

  const all: Block = { width: 0, anchorX: 0, nodes: [], lines: [], dots: [], drawn: [] };
  let cursor = 0;
  let lastComp = -1;
  for (const r of roots) {
    if (seen.has(r)) continue;
    const comp = component.get(r)!;
    if (lastComp !== -1 && comp !== lastComp) cursor += CARD_W; // extra room between unrelated families
    lastComp = comp;
    const b = descendants(g, r, 100, seen);
    const y = (gen.get(r)! - compMinGen.get(comp)!) * ROW;
    const placed = translate(b, cursor, y);
    all.nodes.push(...placed.nodes);
    all.lines.push(...placed.lines);
    all.dots.push(...placed.dots);
    all.drawn!.push(...(b.drawn ?? []));
    cursor += b.width + SIBLING_GAP * 3;
  }
  // Anyone missed (only possible with loops in the data) goes at the end.
  for (const id of g.people.keys()) {
    if (seen.has(id)) continue;
    seen.add(id);
    all.nodes.push({ id, x: cursor, y: 0 });
    cursor += CARD_W + SIBLING_GAP;
  }

  // Dashed links for parent-child connections that crossed between branches.
  const pos = new Map(all.nodes.map((n) => [n.id, n]));
  const drawn = new Set(all.drawn);
  const links: [number, number][][] = [];
  for (const f of g.families) {
    const parents = [f.partner1Id, f.partner2Id].map((p) => (p ? pos.get(p) : undefined)).filter((p): p is PlacedNode => !!p);
    if (!parents.length) continue;
    let ux: number, uy: number;
    if (parents.length === 2 && parents[0].y === parents[1].y) {
      const [l, r] = parents[0].x < parents[1].x ? parents : [parents[1], parents[0]];
      ux = (l.x + CARD_W + r.x) / 2;
      uy = l.y + CARD_H / 2;
    } else {
      ux = parents[0].x + CARD_W / 2;
      uy = parents[0].y + CARD_H;
    }
    for (const c of f.childIds) {
      const child = pos.get(c);
      if (!child || drawn.has(`${f.id}:${c}`) || child.y <= uy) continue;
      const cx = child.x + CARD_W / 2;
      const midY = child.y - (ROW - BAR) + 6;
      links.push([
        [ux, uy],
        [ux, Math.max(uy, midY)],
        [cx, Math.max(uy, midY)],
        [cx, child.y],
      ]);
    }
  }
  return finish(all, links);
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
