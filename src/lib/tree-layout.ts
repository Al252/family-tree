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
  /** Lines from a couple (or single parent) down to each child. */
  limbs: Limb[];
  /** The line two partners share, from one's portrait to the other's. */
  perches: Limb[];
  /** Union markers between partners. */
  dots: [number, number][];
  /** Long parent-to-child links between separately laid-out branches, and siblings whose parents are unknown (drawn dashed). */
  links: Limb[];
  width: number;
  height: number;
}

/** A line between two points, [x, y] to [x, y], and what it stands for. */
export interface Limb {
  from: [number, number];
  to: [number, number];
  family: string;
  /** Missing on the line between two partners. */
  child?: string;
  /** Who `child` is joined to when their parents are unknown: a brother or sister beside them. */
  sibling?: string;
}

/** One person: a round portrait with their name and years below it. */
export const CARD_W = 156;
export const CARD_H = 154;
export const FACE = 88;
/** Height of the middle of the portrait, where lines meet it, from the top of the card. */
export const PERCH = FACE / 2;
const PARTNER_GAP = 16;
const SIBLING_GAP = 20;
export const ROW = 228;
const PAD = 56;

interface Block {
  width: number;
  /** x of the centre of the block's root card, relative to the block's left edge. */
  anchorX: number;
  nodes: PlacedNode[];
  limbs: Limb[];
  perches: Limb[];
  dots: [number, number][];
  /** "familyId:childId" pairs whose connector is already drawn. */
  drawn?: string[];
}

const shiftLimb = (l: Limb, dx: number, dy: number): Limb => ({ ...l, from: [l.from[0] + dx, l.from[1] + dy], to: [l.to[0] + dx, l.to[1] + dy] });

function translate(b: Block, dx: number, dy: number): Block {
  return {
    width: b.width,
    anchorX: b.anchorX + dx,
    nodes: b.nodes.map((n) => ({ id: n.id, x: n.x + dx, y: n.y + dy })),
    limbs: b.limbs.map((l) => shiftLimb(l, dx, dy)),
    perches: b.perches.map((l) => shiftLimb(l, dx, dy)),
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

  /** Brothers and sisters known only as such: the family they share has no parents in it. */
  orphanSiblings(id: string): string[] {
    return this.parentFamilies(id).flatMap((f) => (f.partner1Id || f.partner2Id ? [] : f.childIds.filter((c) => c !== id)));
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
  const limbs: Limb[] = [];
  const perches: Limb[] = [];
  const dots: [number, number][] = [];

  // Union point for each family.
  const unionX: number[] = fams.map((_, i) => {
    const spouse = shownSpouses[i];
    if (!spouse) return coupleX0 + CARD_W / 2; // single parent or spouse shown elsewhere
    const slot = slots.indexOf(spouse);
    return coupleX0 + slot * (CARD_W + PARTNER_GAP) - PARTNER_GAP / 2;
  });
  fams.forEach((f, i) => {
    const spouse = shownSpouses[i];
    if (!spouse) return;
    const slot = slots.indexOf(spouse);
    // One line from the root person to the spouse, passing behind any partner in between.
    perches.push({
      family: f.id,
      from: [coupleX0 + CARD_W / 2, PERCH],
      to: [coupleX0 + slot * (CARD_W + PARTNER_GAP) + CARD_W / 2, PERCH],
    });
    dots.push([unionX[i], PERCH]);
  });

  let cursor = childX0;
  const drawn: string[] = [];
  for (const gr of groups) {
    for (const b of gr.blocks) {
      const placed = translate(b, cursor, ROW);
      nodes.push(...placed.nodes);
      limbs.push(...placed.limbs);
      perches.push(...placed.perches);
      dots.push(...placed.dots);
      drawn.push(`${fams[gr.famIndex].id}:${b.nodes[0].id}`, ...(b.drawn ?? []));
      limbs.push({
        family: fams[gr.famIndex].id,
        child: b.nodes[0].id,
        // Under a couple the line starts between them; under a single parent, below their name.
        from: [unionX[gr.famIndex], shownSpouses[gr.famIndex] ? PERCH : CARD_H],
        to: [placed.anchorX, ROW + PERCH],
      });
      cursor += b.width + SIBLING_GAP;
    }
  }

  return { width, anchorX: coupleX0 + CARD_W / 2, nodes, limbs, perches, dots, drawn };
}

/** Ancestor block: root card at row 0, parents above, their parents above them. */
function ancestors(g: FamilyGraph, id: string, depth: number, seen: Set<string>): Block & { union: [number, number] | null } {
  seen.add(id);
  const single: Block & { union: null } = {
    width: CARD_W,
    anchorX: CARD_W / 2,
    nodes: [{ id, x: 0, y: 0 }],
    limbs: [],
    perches: [],
    dots: [],
    union: null,
  };
  const pf = g.parentFamily(id);
  if (!pf || depth <= 0) return single;

  const father = pf.partner1Id && g.has(pf.partner1Id) && !seen.has(pf.partner1Id) ? pf.partner1Id : null;
  const mother = pf.partner2Id && g.has(pf.partner2Id) && !seen.has(pf.partner2Id) ? pf.partner2Id : null;
  if (!father && !mother) return single;

  const left = father ? ancestors(g, father, depth - 1, seen) : null;
  const right = mother ? ancestors(g, mother, depth - 1, seen) : null;

  const nodes: PlacedNode[] = [];
  const limbs: Limb[] = [];
  const perches: Limb[] = [];
  const dots: [number, number][] = [];
  let ux: number;
  let parentsWidth: number;
  const py = -ROW;

  if (left && right) {
    const l = translate(left, 0, py);
    const r = translate(right, left.width + PARTNER_GAP, py);
    nodes.push(...l.nodes, ...r.nodes);
    limbs.push(...l.limbs, ...r.limbs);
    perches.push(...l.perches, ...r.perches);
    dots.push(...l.dots, ...r.dots);
    const fatherRight = l.anchorX + CARD_W / 2;
    const motherLeft = r.anchorX - CARD_W / 2;
    ux = (fatherRight + motherLeft) / 2;
    perches.push({ family: pf.id, from: [l.anchorX, py + PERCH], to: [r.anchorX, py + PERCH] });
    dots.push([ux, py + PERCH]);
    parentsWidth = left.width + PARTNER_GAP + right.width;
  } else {
    const only = translate((left ?? right)!, 0, py);
    nodes.push(...only.nodes);
    limbs.push(...only.limbs);
    perches.push(...only.perches);
    dots.push(...only.dots);
    ux = only.anchorX;
    parentsWidth = only.width;
  }

  let rootX = ux - CARD_W / 2;
  let shift = 0;
  if (rootX < 0) {
    shift = -rootX;
    rootX = 0;
  }
  nodes.push({ id, x: rootX - shift, y: 0 });
  const uy = py + (left && right ? PERCH : CARD_H);
  limbs.push({ family: pf.id, child: id, from: [ux, uy], to: [ux, PERCH] });
  const block: Block = { width: Math.max(parentsWidth, rootX + CARD_W), anchorX: ux, nodes, limbs, perches, dots };
  const out = shift ? translate(block, shift, 0) : block;
  return { ...out, width: Math.max(parentsWidth + shift, rootX + CARD_W), union: [ux + shift, uy] };
}

function mergeBlocks(a: Block, b: Block): Block {
  const ids = new Set(a.nodes.map((n) => n.id));
  return {
    width: Math.max(a.width, b.width),
    anchorX: a.anchorX,
    nodes: [...a.nodes, ...b.nodes.filter((n) => !ids.has(n.id))],
    limbs: [...a.limbs, ...b.limbs],
    perches: [...a.perches, ...b.perches],
    dots: [...a.dots, ...b.dots],
  };
}

function finish(block: Block, links: Limb[] = []): Layout {
  if (!block.nodes.length) return { nodes: [], limbs: [], perches: [], dots: [], links: [], width: 0, height: 0 };
  const xs = block.nodes.map((n) => n.x);
  const ys = block.nodes.map((n) => n.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const t = translate(block, PAD - minX, PAD - minY);
  const maxX = Math.max(...t.nodes.map((n) => n.x)) + CARD_W + PAD;
  const maxY = Math.max(...t.nodes.map((n) => n.y)) + CARD_H + PAD;
  const tl = links.map((l) => shiftLimb(l, PAD - minX, PAD - minY));
  return { nodes: t.nodes, limbs: t.limbs, perches: t.perches, dots: t.dots, links: tl, width: maxX, height: maxY };
}

export interface LayoutOptions {
  view: TreeView;
  generationsUp?: number;
  generationsDown?: number;
}

export function layoutTree(g: FamilyGraph, focusId: string, opts: LayoutOptions): Layout {
  if (opts.view === "everyone") return layoutEveryone(g);
  if (!g.has(focusId)) return finish({ width: 0, anchorX: 0, nodes: [], limbs: [], perches: [], dots: [] });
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

  // Siblings sit to the right of everything on the focus row, joined to the parents' union,
  // or to the focus person when nobody knows who the parents are.
  const joint = anc.union;
  const links: Limb[] = [];
  const beside = joint ? g.siblings(focusId) : g.orphanSiblings(focusId);
  if (beside.length) {
    const shown = new Set(block.nodes.map((n) => n.id));
    const sibs = beside.filter((s) => g.has(s) && !shown.has(s));
    if (sibs.length) {
      const rowRight = Math.max(...block.nodes.filter((n) => n.y === 0).map((n) => n.x + CARD_W));
      const focusX = block.nodes.find((n) => n.id === focusId)!.x + CARD_W / 2;
      let x = rowRight + SIBLING_GAP * 2;
      for (const s of sibs) {
        block.nodes.push({ id: s, x, y: 0 });
        const family = g.parentFamily(focusId)!.id;
        const to: [number, number] = [x + CARD_W / 2, PERCH];
        if (joint) block.limbs.push({ family, child: s, from: joint, to });
        else links.push({ family, child: s, sibling: focusId, from: [focusX, PERCH], to });
        x += CARD_W + SIBLING_GAP;
      }
    }
  }

  return finish(block, links);
}

/** Generation number per person: parents one above their children, partners and siblings level. */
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
      g.orphanSiblings(cur).forEach((s) => visit(s, c));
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
      for (const n of [...g.parents(cur), ...g.children(cur), ...g.partners(cur), ...g.orphanSiblings(cur)]) {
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

  const all: Block = { width: 0, anchorX: 0, nodes: [], limbs: [], perches: [], dots: [], drawn: [] };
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
    all.limbs.push(...placed.limbs);
    all.perches.push(...placed.perches);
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
  const links: Limb[] = [];
  for (const f of g.families) {
    const parents = [f.partner1Id, f.partner2Id].map((p) => (p ? pos.get(p) : undefined)).filter((p): p is PlacedNode => !!p);
    if (!f.partner1Id && !f.partner2Id) {
      // Unknown parents: join each sibling to the next along.
      const row = f.childIds.flatMap((c) => pos.get(c) ?? []).sort((a, b) => a.x - b.x);
      for (let i = 1; i < row.length; i++) {
        const [a, b] = [row[i - 1], row[i]];
        links.push({ family: f.id, child: b.id, sibling: a.id, from: [a.x + CARD_W / 2, a.y + PERCH], to: [b.x + CARD_W / 2, b.y + PERCH] });
      }
      continue;
    }
    if (!parents.length) continue;
    let ux: number, uy: number;
    if (parents.length === 2 && parents[0].y === parents[1].y) {
      const [l, r] = parents[0].x < parents[1].x ? parents : [parents[1], parents[0]];
      ux = (l.x + CARD_W + r.x) / 2;
      uy = l.y + PERCH;
    } else {
      ux = parents[0].x + CARD_W / 2;
      uy = parents[0].y + CARD_H;
    }
    for (const c of f.childIds) {
      const child = pos.get(c);
      if (!child || drawn.has(`${f.id}:${c}`) || child.y <= uy) continue;
      links.push({ family: f.id, child: c, from: [ux, uy], to: [child.x + CARD_W / 2, child.y + PERCH] });
    }
  }
  return finish(all, links);
}

/** The corners of a line from parents to a child: down, across just above the child, and down again. */
export function corners(l: Limb, lane = 30): [number, number][] {
  const across = l.to[1] - PERCH - lane;
  return [l.from, [l.from[0], across], [l.to[0], across], l.to];
}

/** An SVG path through the points, with rounded corners. Always the same commands for the same number of points, so it can be animated. */
export function roundPath(points: [number, number][], radius = 16): string {
  const n = (v: number) => Math.round(v * 10) / 10;
  let d = `M${n(points[0][0])} ${n(points[0][1])}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [p, c, q] = [points[i - 1], points[i], points[i + 1]];
    const before = Math.hypot(c[0] - p[0], c[1] - p[1]);
    const after = Math.hypot(q[0] - c[0], q[1] - c[1]);
    const r = Math.min(radius, before / 2, after / 2);
    const a = before ? r / before : 0;
    const b = after ? r / after : 0;
    d += `L${n(c[0] + (p[0] - c[0]) * a)} ${n(c[1] + (p[1] - c[1]) * a)}Q${n(c[0])} ${n(c[1])} ${n(c[0] + (q[0] - c[0]) * b)} ${n(c[1] + (q[1] - c[1]) * b)}`;
  }
  const end = points[points.length - 1];
  return `${d}L${n(end[0])} ${n(end[1])}`;
}

/** The line to light up from person to person along `chain`, and how far along it (0 to 1) each of them sits. */
export function tracePath(g: FamilyGraph, layout: Layout, chain: string[]): { points: [number, number][]; reached: number[] } | null {
  const at = new Map(layout.nodes.map((n) => [n.id, [n.x + CARD_W / 2, n.y + PERCH] as [number, number]]));
  if (chain.length < 2 || chain.some((id) => !at.has(id))) return null;
  const lines = [...layout.limbs, ...layout.links];
  const points: [number, number][] = [at.get(chain[0])!];
  const stops = [0];
  const down = (parent: string, child: string) => {
    const l = lines.find((x) => x.child === child && g.partnerFamilies(parent).some((f) => f.id === x.family));
    return l ? [at.get(parent)!, ...corners(l).slice(0, 3), at.get(child)!] : [at.get(parent)!, at.get(child)!];
  };
  for (let i = 1; i < chain.length; i++) {
    const [a, b] = [chain[i - 1], chain[i]];
    const step = g.children(a).includes(b) ? down(a, b) : g.parents(a).includes(b) ? down(b, a).reverse() : [at.get(a)!, at.get(b)!];
    points.push(...step.slice(1));
    stops.push(points.length - 1);
  }
  const run = [0];
  for (let i = 1; i < points.length; i++) run.push(run[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  const total = run[run.length - 1] || 1;
  return { points, reached: stops.map((i) => run[i] / total) };
}
