/**
 * The living blueprint: a small dependency graph that is always being executed.
 *
 * Work items (documents, stories, tasks, decisions, milestones) are laid out left to right like a
 * delivery plan and joined by right-angled connectors. Packets of work travel along those
 * connectors; when one arrives the item lights up, ticks itself off and hands work to whatever
 * depends on it. Everything is drawn on one 2D canvas at about 30fps, so there is no library and no
 * per-node DOM.
 */
export type BlueprintTone = 'light' | 'dark';

type Kind = 'doc' | 'story' | 'task' | 'decision' | 'milestone';

interface Node {
  x: number; y: number; w: number; h: number;
  kind: Kind;
  label: string;
  /** Parallax depth, 0.4 (far) to 1 (near). */
  z: number;
  /** 0..1, how lit the node is; decays over time. */
  heat: number;
  /** Seconds left before the node un-ticks itself and is ready for another run. */
  done: number;
  tick: number;
  out: number[];
  /** Position this frame, after parallax and cursor displacement. */
  px: number; py: number;
}
interface Edge { a: number; b: number; bend: number; heat: number }
interface Packet { edge: number; d: number; speed: number }
interface Bar { x: number; y: number; w: number; fill: number; rate: number }
interface Wave { x: number; y: number; r: number }

const COL = 176;
const ROW = 98;
const RADIUS = 14;
const SIZE: Record<Kind, [number, number]> = { doc: [32, 40], story: [68, 42], task: [74, 30], decision: [34, 34], milestone: [30, 30] };
const PREFIX: Record<Kind, string> = { doc: 'PRD', story: 'US', task: 'T', decision: 'Q', milestone: 'M' };

const TONES = {
  light: { line: '96,42,197', lineA: 0.17, node: '96,42,197', nodeA: 0.34, fill: '#ffffff', lit: '#fceaff', packet: '96,42,197', halo: '239,196,247', text: '31,25,38', bar: 0.055 },
  dark: { line: '252,234,255', lineA: 0.16, node: '252,234,255', nodeA: 0.36, fill: '#292132', lit: '#602ac5', packet: '252,234,255', halo: '96,42,197', text: '252,234,255', bar: 0.045 },
} as const;

/** Small seeded generator, so the layout is stable between visits and resizes. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildGraph(width: number, height: number, seed = 11): { nodes: Node[]; edges: Edge[] } {
  const rnd = seeded(seed);
  const nodes: Node[] = [];
  const edges: Edge[] = [];
  const cols = Math.ceil(width / COL) + 2;
  const rows = Math.max(3, Math.ceil(height / ROW));
  const byCol: number[][] = [];
  const count: Record<Kind, number> = { doc: 0, story: 0, task: 0, decision: 0, milestone: 0 };

  for (let c = 0; c < cols; c++) {
    const ids: number[] = [];
    for (let r = 0; r < rows; r++) {
      if (rnd() > 0.5) continue;
      const roll = rnd();
      const kind: Kind = c === 0 || roll < 0.14 ? 'doc' : roll < 0.4 ? 'story' : roll < 0.74 ? 'task' : roll < 0.89 ? 'decision' : 'milestone';
      const [w, h] = SIZE[kind];
      count[kind] += 1;
      ids.push(nodes.length);
      nodes.push({
        x: (c - 0.6) * COL + (rnd() - 0.5) * 44,
        y: (r + 0.5) * ROW + (rnd() - 0.5) * 34,
        w, h, kind,
        label: `${PREFIX[kind]}-${String(count[kind]).padStart(2, '0')}`,
        z: 0.4 + rnd() * 0.6,
        heat: 0, done: 0, tick: 0, out: [], px: 0, py: 0,
      });
    }
    byCol.push(ids);
  }

  const link = (a: number, b: number) => {
    if (nodes[a].out.some((e) => edges[e].b === b)) return;
    nodes[a].out.push(edges.length);
    edges.push({ a, b, bend: 0.32 + rnd() * 0.36, heat: 0 });
  };
  const nearest = (from: number, pool: number[]) => [...pool].sort((p, q) => Math.abs(nodes[p].y - nodes[from].y) - Math.abs(nodes[q].y - nodes[from].y));
  for (let c = 0; c < byCol.length - 1; c++) {
    const next = byCol[c + 1].length ? byCol[c + 1] : (byCol[c + 2] ?? []);
    if (!next.length) continue;
    for (const id of byCol[c]) {
      const near = nearest(id, next);
      link(id, near[0]);
      // Decisions branch; other items sometimes unblock two things at once.
      if (near[1] !== undefined && (nodes[id].kind === 'decision' || rnd() < 0.22)) link(id, near[1]);
    }
    for (const id of byCol[c + 1]) {
      if (byCol[c].length && !edges.some((e) => e.b === id)) link(nearest(id, byCol[c])[0], id);
    }
  }
  return { nodes, edges };
}

/** A right-angled connector with rounded corners, addressable by distance for the packets. */
interface Route { x0: number; y0: number; mx: number; x1: number; y1: number; r: number; s: 1 | -1; l1: number; arc: number; l2: number; len: number }
function route(a: Node, b: Node, bend: number): Route {
  const x0 = a.px + a.w / 2;
  const x1 = b.px - b.w / 2;
  const y0 = a.py;
  const y1 = b.py;
  const mx = x0 + (x1 - x0) * bend;
  const dy = Math.abs(y1 - y0);
  const r = Math.max(0, Math.min(RADIUS, dy / 2, Math.abs(mx - x0), Math.abs(x1 - mx)));
  const l1 = Math.max(0, mx - x0 - r);
  const arc = (Math.PI * r) / 2;
  const l2 = Math.max(0, dy - 2 * r);
  return { x0, y0, mx, x1, y1, r, s: y1 >= y0 ? 1 : -1, l1, arc, l2, len: l1 + arc * 2 + l2 + Math.max(0, x1 - mx - r) };
}
function pointAt(p: Route, d: number): [number, number] {
  if (d <= p.l1) return [p.x0 + d, p.y0];
  d -= p.l1;
  if (p.r > 0 && d <= p.arc) {
    const t = d / p.r;
    return [p.mx - p.r + Math.sin(t) * p.r, p.y0 + p.s * (p.r - Math.cos(t) * p.r)];
  }
  d -= p.arc;
  if (d <= p.l2) return [p.mx, p.y0 + p.s * (p.r + d)];
  d -= p.l2;
  if (p.r > 0 && d <= p.arc) {
    const t = d / p.r;
    return [p.mx + p.r - Math.cos(t) * p.r, p.y1 - p.s * (p.r - Math.sin(t) * p.r)];
  }
  d -= p.arc;
  return [Math.min(p.x1, p.mx + p.r + d), p.y1];
}

export interface EngineOptions { tone: BlueprintTone; animate: boolean; seed?: number }

export class BlueprintEngine {
  /** 1 is ambient; higher values send more work through the graph (used while a PRD is generated). */
  energy = 1;
  private ctx: CanvasRenderingContext2D | null;
  private nodes: Node[] = [];
  private edges: Edge[] = [];
  /** Items that something else depends on: a run can begin at any of them. */
  private sources: number[] = [];
  private bars: Bar[] = [];
  private packets: Packet[] = [];
  private waves: Wave[] = [];
  private pending: { node: number; at: number }[] = [];
  private w = 0;
  private h = 0;
  private dpr = 1;
  private maxDpr = 2;
  private raf = 0;
  private last = 0;
  private time = 0;
  private nextRun = 0.4;
  private slowFrames = 0;
  private pointer = { x: -9999, y: -9999, active: false, sx: 0, sy: 0 };
  private scroll = 0;
  private scrollSmooth = 0;
  private quietSprite: HTMLCanvasElement | null = null;

  private canvas: HTMLCanvasElement;
  private opts: EngineOptions;

  constructor(canvas: HTMLCanvasElement, opts: EngineOptions) {
    this.canvas = canvas;
    this.opts = opts;
    this.ctx = canvas.getContext('2d');
  }

  resize(w: number, h: number) {
    if (!this.ctx || !w || !h) return;
    this.w = w;
    this.h = h;
    this.dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    const g = buildGraph(w, h + 160, this.opts.seed);
    this.nodes = g.nodes;
    this.edges = g.edges;
    this.sources = g.nodes.map((_, i) => i).filter((i) => g.nodes[i].out.length > 0);
    this.packets = [];
    this.pending = [];
    const rnd = seeded(29);
    this.bars = Array.from({ length: Math.ceil((w * h) / 210000) }, () => ({ x: rnd() * w * 0.9, y: Math.round((rnd() * h) / ROW) * ROW + 4, w: 160 + rnd() * 320, fill: rnd(), rate: 0.008 + rnd() * 0.018 }));
    // Start mid-story rather than from an empty board.
    this.nodes.forEach((n, i) => { if (i % 4 === 0) { n.tick = 1; n.done = 2 + (i % 7); n.heat = 0.3; } });
    if (this.opts.animate) for (let i = 0; i < Math.min(8, this.edges.length); i++) this.send(Math.floor((i + 0.5) * (this.edges.length / 8)), 0.3);
    this.draw();
  }

  start() {
    if (!this.opts.animate || this.raf || !this.ctx) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }
  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
  /** Repaints without advancing time; for the still version. */
  refresh() {
    this.draw();
  }
  setPointer(x: number, y: number, active: boolean) {
    this.pointer.x = x;
    this.pointer.y = y;
    this.pointer.active = active;
  }
  setScroll(y: number) {
    this.scroll = Math.min(y, 1400);
    if (!this.opts.animate) this.draw();
  }
  /** A ripple of completed work spreading out from a point: feedback for approvals and decisions. */
  pulse(x: number, y: number) {
    if (this.opts.animate) this.waves.push({ x, y, r: 0 });
  }

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const elapsed = now - this.last;
    if (elapsed < 28) return; // about 30fps is plenty for slow movement
    this.last = now;
    this.step(Math.min(elapsed, 80) / 1000);
    const t0 = performance.now();
    this.draw();
    // On slow machines trade sharpness for smoothness once, instead of dropping frames forever.
    this.slowFrames = performance.now() - t0 > 11 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 1);
    if (this.slowFrames > 24 && this.maxDpr > 1) {
      this.maxDpr = 1;
      this.slowFrames = 0;
      this.dpr = 1;
      this.canvas.width = this.w;
      this.canvas.height = this.h;
    }
  };

  private send(edge: number, at = 0) {
    if (this.packets.length > 14 * this.energy) return;
    this.packets.push({ edge, d: at * COL * 0.6, speed: 46 + Math.random() * 26 });
  }

  private step(dt: number) {
    this.time += dt;
    const p = this.pointer;
    const ease = 1 - Math.exp(-dt * 4);
    p.sx += ((p.active ? p.x / this.w - 0.5 : 0) - p.sx) * ease;
    p.sy += ((p.active ? p.y / this.h - 0.5 : 0) - p.sy) * ease;
    this.scrollSmooth += (this.scroll - this.scrollSmooth) * (1 - Math.exp(-dt * 10));

    if (this.time > this.nextRun && this.sources.length) {
      this.arrive(this.sources[Math.floor(Math.random() * this.sources.length)]);
      this.nextRun = this.time + (0.9 + Math.random() * 1.2) / this.energy;
    }
    for (const n of this.nodes) {
      n.heat = Math.max(0, n.heat - dt * 0.45);
      n.done = Math.max(0, n.done - dt);
      n.tick += ((n.done > 0 ? 1 : 0) - n.tick) * (1 - Math.exp(-dt * 7));
    }
    for (const e of this.edges) e.heat = Math.max(0, e.heat - dt * 0.7);
    for (const b of this.bars) b.fill = b.fill >= 1.15 ? 0 : b.fill + b.rate * dt;
    for (const w of this.waves) {
      const before = w.r;
      w.r += dt * 820;
      for (const n of this.nodes) {
        const d = Math.hypot(n.px - w.x, n.py - w.y);
        if (d >= before && d < w.r) { n.heat = 1; n.done = 5; }
      }
    }
    this.waves = this.waves.filter((w) => w.r < Math.hypot(this.w, this.h));

    const boost = 0.7 + 0.3 * this.energy;
    const keep: Packet[] = [];
    for (const k of this.packets) {
      const e = this.edges[k.edge];
      const len = route(this.nodes[e.a], this.nodes[e.b], e.bend).len;
      k.d += k.speed * boost * dt;
      e.heat = Math.max(e.heat, 0.55);
      if (k.d >= len) this.arrive(e.b);
      else keep.push(k);
    }
    this.packets = keep;
    const due = this.pending.filter((q) => q.at <= this.time);
    if (due.length) {
      this.pending = this.pending.filter((q) => q.at > this.time);
      for (const q of due) this.nodes[q.node].out.forEach((e, i) => { if (i === 0 || Math.random() < 0.7) this.send(e); });
    }
  }

  private arrive(id: number) {
    const n = this.nodes[id];
    const already = n.done > 5;
    n.heat = 1;
    n.done = 7 + Math.random() * 4;
    // Two runs meeting at one item merge into one, as dependencies do.
    if (!already) this.pending.push({ node: id, at: this.time + 0.55 });
  }

  private draw() {
    const c = this.ctx;
    if (!c) return;
    const t = TONES[this.opts.tone];
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, this.w, this.h);
    const p = this.pointer;

    // Registration marks of the drafting sheet.
    c.beginPath();
    for (let gx = COL / 2; gx < this.w; gx += COL) for (let gy = COL / 2; gy < this.h; gy += COL) {
      c.moveTo(gx - 5, gy);
      c.lineTo(gx + 5, gy);
      c.moveTo(gx, gy - 5);
      c.lineTo(gx, gy + 5);
    }
    c.strokeStyle = `rgba(${t.line},0.22)`;
    c.lineWidth = 1;
    c.stroke();

    // Far layer: roadmap bars filling up.
    const farX = -p.sx * 10;
    const farY = -p.sy * 6 - this.scrollSmooth * 0.02;
    for (const b of this.bars) {
      c.beginPath();
      c.roundRect(b.x + farX, b.y + farY, b.w, 12, 6);
      c.fillStyle = `rgba(${t.line},${t.bar})`;
      c.fill();
      const f = Math.min(1, b.fill) * b.w;
      if (f > 12) {
        c.beginPath();
        c.roundRect(b.x + farX, b.y + farY, f, 12, 6);
        c.fill();
      }
    }

    for (const n of this.nodes) {
      let x = n.x - p.sx * 34 * n.z;
      let y = n.y - p.sy * 22 * n.z - this.scrollSmooth * 0.1 * n.z;
      if (p.active) {
        const dx = p.x - x;
        const dy = p.y - y;
        const d = Math.hypot(dx, dy);
        if (d < 180 && d > 0.01) {
          const near = 1 - d / 180;
          x += (dx / d) * near * 9;
          y += (dy / d) * near * 9;
          n.heat = Math.max(n.heat, near * 0.75);
        }
      }
      n.px = x;
      n.py = y;
    }

    c.lineCap = 'round';
    for (const e of this.edges) {
      const r = route(this.nodes[e.a], this.nodes[e.b], e.bend);
      c.beginPath();
      c.moveTo(r.x0, r.y0);
      if (r.r > 0.5) {
        c.arcTo(r.mx, r.y0, r.mx, r.y1, r.r);
        c.arcTo(r.mx, r.y1, r.x1, r.y1, r.r);
      }
      c.lineTo(r.x1, r.y1);
      c.strokeStyle = `rgba(${t.line},${t.lineA + e.heat * 0.2})`;
      c.lineWidth = 1.25 + e.heat * 0.5;
      c.stroke();
    }

    for (const k of this.packets) {
      const e = this.edges[k.edge];
      const r = route(this.nodes[e.a], this.nodes[e.b], e.bend);
      c.lineWidth = 2.5;
      let [ax, ay] = pointAt(r, Math.max(0, k.d - 48));
      for (let i = 1; i <= 8; i++) {
        const [bx, by] = pointAt(r, Math.max(0, k.d - 48 + i * 6));
        c.beginPath();
        c.moveTo(ax, ay);
        c.lineTo(bx, by);
        c.strokeStyle = `rgba(${t.packet},${(i / 8) * 0.62})`;
        c.stroke();
        ax = bx;
        ay = by;
      }
      c.beginPath();
      c.arc(ax, ay, 7, 0, 7);
      c.fillStyle = `rgba(${t.halo},0.55)`;
      c.fill();
      c.beginPath();
      c.arc(ax, ay, 3.2, 0, 7);
      c.fillStyle = `rgb(${t.packet})`;
      c.fill();
    }

    // The cursor joins the graph as one more item, wired to its closest neighbours.
    if (p.active && this.opts.animate) {
      const near = this.nodes.map((n) => ({ n, d: Math.hypot(n.px - p.x, n.py - p.y) })).filter((q) => q.d < 180).sort((q, s) => q.d - s.d).slice(0, 3);
      c.setLineDash([3, 5]);
      c.lineWidth = 1.25;
      for (const { n, d } of near) {
        c.beginPath();
        c.moveTo(p.x, p.y);
        c.lineTo(n.px, n.py);
        c.strokeStyle = `rgba(${t.line},${(1 - d / 180) * 0.6})`;
        c.stroke();
      }
      c.setLineDash([]);
    }

    for (const n of this.nodes) if (n.py > -60 && n.py < this.h + 60) this.drawNode(c, n, t);
    for (const w of this.waves) {
      const fade = 1 - w.r / Math.hypot(this.w, this.h);
      c.beginPath();
      c.arc(w.x, w.y, w.r, 0, 7);
      c.strokeStyle = `rgba(${t.line},${0.22 * fade})`;
      c.lineWidth = 2;
      c.stroke();
    }
    this.clearQuietZones(c);
  }

  private drawNode(c: CanvasRenderingContext2D, n: Node, t: (typeof TONES)[BlueprintTone]) {
    const { px: x, py: y, w, h, heat } = n;
    const l = x - w / 2;
    const top = y - h / 2;
    const ink = (a: number) => `rgba(${t.node},${Math.min(1, a)})`;
    const stroke = t.nodeA + heat * 0.55;
    c.beginPath();
    if (n.kind === 'decision') {
      const s = w * 0.72;
      c.save();
      c.translate(x, y);
      c.rotate(Math.PI / 4);
      c.roundRect(-s / 2, -s / 2, s, s, 5);
      c.restore();
    } else if (n.kind === 'milestone') c.arc(x, y, w / 2, 0, 7);
    else if (n.kind === 'doc') {
      c.moveTo(l + 5, top);
      c.lineTo(l + w - 10, top);
      c.lineTo(l + w, top + 10);
      c.lineTo(l + w, top + h - 5);
      c.arcTo(l + w, top + h, l + w - 5, top + h, 5);
      c.lineTo(l + 5, top + h);
      c.arcTo(l, top + h, l, top + h - 5, 5);
      c.lineTo(l, top + 5);
      c.arcTo(l, top, l + 5, top, 5);
      c.closePath();
    } else c.roundRect(l, top, w, h, n.kind === 'task' ? 9 : 11);
    c.fillStyle = t.fill;
    c.fill();
    // Finished items keep a soft fill until their next run, so progress stays visible.
    const lit = Math.max(Math.min(1, heat * 1.1), n.tick * 0.6);
    if (lit > 0.02) {
      c.globalAlpha = lit;
      c.fillStyle = t.lit;
      c.fill();
      c.globalAlpha = 1;
    }
    c.strokeStyle = ink(stroke);
    c.lineWidth = 1.4;
    c.stroke();

    const bar = (bx: number, by: number, bw: number, a = 0.24) => {
      c.beginPath();
      c.roundRect(bx, by, bw, 3.5, 2);
      c.fillStyle = ink(a + heat * 0.25);
      c.fill();
    };
    const check = (cx: number, cy: number, s: number) => {
      if (n.tick < 0.05) return;
      c.beginPath();
      c.moveTo(cx - s, cy);
      c.lineTo(cx - s * 0.25, cy + s * 0.7);
      if (n.tick > 0.5) c.lineTo(cx + s, cy - s * 0.75);
      c.strokeStyle = ink(0.35 + n.tick * 0.35 + heat * 0.3);
      c.lineWidth = 1.8;
      c.stroke();
    };
    switch (n.kind) {
      case 'task':
        c.beginPath();
        c.roundRect(l + 9, y - 6, 12, 12, 3.5);
        c.strokeStyle = ink(stroke);
        c.lineWidth = 1.2;
        c.stroke();
        check(l + 15, y, 3.4);
        bar(l + 28, y - 5, 34);
        bar(l + 28, y + 2, 22, 0.15);
        break;
      case 'story':
        c.beginPath();
        c.arc(l + 14, top + 13, 5, 0, 7);
        c.fillStyle = ink(0.22 + heat * 0.4);
        c.fill();
        bar(l + 24, top + 11, 32);
        bar(l + 9, top + 23, 50, 0.15);
        bar(l + 9, top + 30.5, 12 + n.tick * 38);
        break;
      case 'doc':
        c.beginPath();
        c.moveTo(l + w - 10, top);
        c.lineTo(l + w - 10, top + 10);
        c.lineTo(l + w, top + 10);
        c.strokeStyle = ink(stroke * 0.8);
        c.lineWidth = 1.1;
        c.stroke();
        bar(l + 7, top + 15, 18);
        bar(l + 7, top + 22, 13, 0.15);
        bar(l + 7, top + 29, 6 + n.tick * 12, 0.2);
        break;
      case 'decision':
        c.beginPath();
        c.arc(x, y, 3 + n.tick, 0, 7);
        c.fillStyle = ink(0.3 + heat * 0.6);
        c.fill();
        break;
      case 'milestone':
        c.beginPath();
        c.arc(x, y, w / 2 - 4.5, 0, 7);
        c.strokeStyle = ink(0.16 + heat * 0.4);
        c.lineWidth = 1.2;
        c.stroke();
        check(x, y, 4.4);
    }
    if (heat > 0.12) {
      c.font = "500 10px 'Geist Mono Variable', monospace";
      c.textAlign = 'center';
      c.fillStyle = `rgba(${t.text},${heat * 0.55})`;
      c.fillText(n.label, x, top + h + 14);
    }
  }

  /** Text that sits straight on the background marks itself `data-quiet`; the drawing fades out behind it. */
  private clearQuietZones(c: CanvasRenderingContext2D) {
    const base = this.canvas.getBoundingClientRect();
    const zones = document.querySelectorAll<HTMLElement>('[data-quiet]');
    if (!zones.length) return;
    const sprite = (this.quietSprite ??= makeQuietSprite());
    c.globalCompositeOperation = 'destination-out';
    zones.forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.bottom < base.top - FADE || r.top > base.bottom + FADE || !r.width) return;
      // Nine slices, so the soft edge stays the same width whatever the size of the text block.
      const xs = [r.left - base.left - FADE, r.left - base.left, r.right - base.left, r.right - base.left + FADE];
      const ys = [r.top - base.top - FADE, r.top - base.top, r.bottom - base.top, r.bottom - base.top + FADE];
      const src = [0, FADE, FADE + 1, FADE * 2 + 1];
      for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) {
        c.drawImage(sprite, src[i], src[k], src[i + 1] - src[i], src[k + 1] - src[k], xs[i], ys[k], xs[i + 1] - xs[i], ys[k + 1] - ys[k]);
      }
    });
    c.globalCompositeOperation = 'source-over';
  }
}

const FADE = 40;
/** An opaque tile with a soft border, sliced over each quiet zone. */
function makeQuietSprite() {
  const n = FADE * 2 + 1;
  const s = document.createElement('canvas');
  s.width = s.height = n;
  const c = s.getContext('2d')!;
  const img = c.createImageData(n, n);
  const soft = (v: number) => { const t = Math.min(1, Math.min(v, n - 1 - v) / FADE); return t * t * (3 - 2 * t); };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) img.data[(y * n + x) * 4 + 3] = 244 * soft(x) * soft(y);
  c.putImageData(img, 0, 0);
  return s;
}
