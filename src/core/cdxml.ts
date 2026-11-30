/**
 * CDXML 解析 / 颜色写入核心（对应 pywfn/tools/xml.py）
 *
 * 对应关系：
 *   Node(nid, x, y)              -> CdxNode  (y 取反：ChemDraw 的 y 轴向上，屏幕向下)
 *   Edge(eid, B, E, color)       -> CdxBond  (color = 属性值 - 2 即 colortable 索引)
 *   Tool.get_color(idx)          -> resolveColor()
 *   Tool.set_color((n1,n2), rgb) -> CdxDocument.setBondColor()   // 追加新的 <color> 并改写 color 属性
 *   Tool.save(path)              -> CdxDocument.serialize()
 */

/** 元素符号表（1..118 精简版，够 CDXML 用） */
const SYMBOLS = [
  "H", "He", "Li", "Be", "B", "C", "N", "O", "F", "Ne",
  "Na", "Mg", "Al", "Si", "P", "S", "Cl", "Ar", "K", "Ca",
  "Sc", "Ti", "V", "Cr", "Mn", "Fe", "Co", "Ni", "Cu", "Zn",
  "Ga", "Ge", "As", "Se", "Br", "Kr", "Rb", "Sr", "Y", "Zr",
  "Nb", "Mo", "Tc", "Ru", "Rh", "Pd", "Ag", "Cd", "In", "Sn",
  "Sb", "Te", "I", "Xe", "Cs", "Ba", "La", "Ce", "Pr", "Nd",
  "Pm", "Sm", "Eu", "Gd", "Tb", "Dy", "Ho", "Er", "Tm", "Yb",
  "Lu", "Hf", "Ta", "W", "Re", "Os", "Ir", "Pt", "Au", "Hg",
  "Tl", "Pb", "Bi", "Po", "At", "Rn", "Fr", "Ra", "Ac", "Th",
  "Pa", "U", "Np", "Pu", "Am", "Cm", "Bk", "Cf", "Es", "Fm",
  "Md", "No", "Lr", "Rf", "Db", "Sg", "Bh", "Hs", "Mt", "Ds",
  "Rg", "Cn", "Nh", "Fl", "Mc", "Lv", "Ts", "Og",
];

export function elementSymbol(z: number): string {
  return SYMBOLS[z - 1] ?? `Z${z}`;
}

export interface CdxColor {
  index: number;
  r: number;
  g: number;
  b: number;
  hex: string;
}

export interface CdxNode {
  id: number;
  /** CDXML 的 y 轴向下（与 SVG/屏幕一致），这里直接用原值 */
  x: number;
  y: number;
  /** 原子序数，未知为 null */
  element: number | null;
  /** 需要显示的文字标签（碳氢默认不显示） */
  label: string;
}

export interface CdxBond {
  id: number;
  begin: number;
  end: number;
  /** 键级：1 / 2 / 3 / 1.5(芳香) */
  order: number;
  /** 文件里的 color 属性原始值，null 表示没有该属性 */
  colorValue: number | null;
  /** colortable 中的索引 */
  colorIndex: number;
  /** 解析后的颜色 */
  hex: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface Snapshot {
  nodes: CdxNode[];
  nodeMap: Map<number, CdxNode>;
  bonds: CdxBond[];
  colors: CdxColor[];
  bounds: Bounds;
  pageName: string;
}

const DEFAULT_COLOR_INDEX = 1; // 和 xml.py 一致：没有 color 属性时用 colortable[1]（黑色）

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

export function rgbToHex(r: number, g: number, b: number): string {
  const to2 = (v: number) =>
    Math.round(clamp01(v) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${to2(r)}${to2(g)}${to2(b)}`;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return { r: 0, g: 0, b: 0 };
  let s = m[1];
  if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
  return {
    r: parseInt(s.slice(0, 2), 16) / 255,
    g: parseInt(s.slice(2, 4), 16) / 255,
    b: parseInt(s.slice(4, 6), 16) / 255,
  };
}

function pairKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

export class CdxDocument {
  readonly doc: Document;

  constructor(text: string) {
    const parsed = new DOMParser().parseFromString(text, "text/xml");
    const err = parsed.getElementsByTagName("parsererror")[0];
    if (err) {
      throw new Error("XML 解析失败：" + (err.textContent || "").slice(0, 200));
    }
    if (parsed.documentElement.tagName !== "CDXML") {
      throw new Error(`不是 CDXML 文件（根节点是 <${parsed.documentElement.tagName}>）`);
    }
    this.doc = parsed;
  }

  get root(): Element {
    return this.doc.documentElement;
  }

  get colortable(): Element | null {
    return this.root.querySelector("colortable");
  }

  /** colortable 下的 color 元素（只取直属子节点） */
  colorElements(): Element[] {
    const table = this.colortable;
    if (!table) return [];
    return Array.from(table.children).filter((el) => el.tagName === "color");
  }

  allNodes(): Element[] {
    return Array.from(this.root.getElementsByTagName("n"));
  }

  allBonds(): Element[] {
    return Array.from(this.root.getElementsByTagName("b"));
  }

  readColors(): CdxColor[] {
    return this.colorElements().map((el, index) => {
      const r = Number(el.getAttribute("r") ?? 0);
      const g = Number(el.getAttribute("g") ?? 0);
      const b = Number(el.getAttribute("b") ?? 0);
      return { index, r, g, b, hex: rgbToHex(r, g, b) };
    });
  }

  /** 取 colortable 中 idx 对应的颜色（等价 xml.py 的 get_color） */
  resolveColor(idx: number, colors: CdxColor[]): string {
    return colors[idx]?.hex ?? "#000000";
  }

  private static colorKey(r: string, g: string, b: string): string {
    return `${Number(r).toFixed(4)}|${Number(g).toFixed(4)}|${Number(b).toFixed(4)}`;
  }

  /**
   * 找到 colortable 里同色的颜色，没有就在末尾追加一个。
   * @returns CDXML 的 color 属性值（= 索引 + 2）
   */
  findOrAddColor(hex: string): number {
    const { r, g, b } = hexToRgb(hex);
    const key = CdxDocument.colorKey(
      r.toFixed(4),
      g.toFixed(4),
      b.toFixed(4)
    );
    const colors = this.colorElements();
    for (let i = 0; i < colors.length; i++) {
      const el = colors[i];
      if (
        CdxDocument.colorKey(
          el.getAttribute("r") ?? "0",
          el.getAttribute("g") ?? "0",
          el.getAttribute("b") ?? "0"
        ) === key
      ) {
        return i + 2;
      }
    }
    const table = this.colortable;
    if (!table) return 3;
    const colorEl = this.doc.createElement("color");
    colorEl.setAttribute("r", r.toFixed(4));
    colorEl.setAttribute("g", g.toFixed(4));
    colorEl.setAttribute("b", b.toFixed(4));
    this.appendColorEl(colorEl);
    return colors.length + 2;
  }

  /** 往 colortable 末尾追加一个 color，顺带保持换行格式 */
  private appendColorEl(colorEl: Element) {
    const table = this.colortable;
    if (!table) return;
    const last = table.lastChild;
    const hasNewline = last && last.nodeType === 3 && /\n/.test(last.textContent ?? "");
    if (!hasNewline) table.appendChild(this.doc.createTextNode("\n"));
    table.appendChild(colorEl);
  }

  snapshot(): Snapshot {
    const colors = this.readColors();

    const nodes: CdxNode[] = [];
    const nodeMap = new Map<number, CdxNode>();
    for (const el of this.allNodes()) {
      const id = Number(el.getAttribute("id"));
      if (!Number.isFinite(id)) continue;
      const p = (el.getAttribute("p") ?? "").trim().split(/\s+/);
      const x = Number(p[0] ?? 0);
      const y = Number(p[1] ?? 0);
      const elementAttr = el.getAttribute("Element");
      const element = elementAttr === null ? null : Number(elementAttr);
      const t = Array.from(el.children).find((c) => c.tagName === "t");
      let label = (t?.textContent ?? "").trim();
      if (!label && element !== null && Number.isFinite(element) && element !== 6) {
        label = elementSymbol(element);
      }
      const node: CdxNode = {
        id,
        x,
        y,
        element: element !== null && Number.isFinite(element) ? element : null,
        label,
      };
      nodes.push(node);
      nodeMap.set(id, node);
    }

    const bonds: CdxBond[] = [];
    for (const el of this.allBonds()) {
      const id = Number(el.getAttribute("id"));
      const begin = Number(el.getAttribute("B"));
      const end = Number(el.getAttribute("E"));
      if (!Number.isFinite(id) || !Number.isFinite(begin) || !Number.isFinite(end)) continue;
      const rawColor = el.getAttribute("color");
      const colorValue = rawColor === null ? null : Number(rawColor);
      // xml.py: color = int(attrib['color']) - 2，缺省为 1
      const colorIndex =
        colorValue === null || !Number.isFinite(colorValue)
          ? DEFAULT_COLOR_INDEX
          : colorValue - 2;
      const orderAttr = Number(el.getAttribute("Order") ?? 1);
      const nb = nodeMap.get(begin);
      const ne = nodeMap.get(end);
      if (!nb || !ne) continue; // 端点缺失的键无法绘制，跳过
      bonds.push({
        id,
        begin,
        end,
        order: Number.isFinite(orderAttr) && orderAttr > 0 ? orderAttr : 1,
        colorValue,
        colorIndex,
        hex: this.resolveColor(colorIndex, colors),
        x1: nb.x,
        y1: nb.y,
        x2: ne.x,
        y2: ne.y,
      });
    }

    const bounds = this.computeBounds(nodes);
    const pageName = this.root.getAttribute("Name") ?? "";
    return { nodes, nodeMap, bonds, colors, bounds, pageName };
  }

  private computeBounds(nodes: CdxNode[]): Bounds {
    if (!nodes.length) return { minX: 0, minY: 0, maxX: 100, maxY: 100 };
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of nodes) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x);
      maxY = Math.max(maxY, n.y);
    }
    if (maxX - minX < 1e-6) maxX = minX + 1;
    if (maxY - minY < 1e-6) maxY = minY + 1;
    return { minX, minY, maxX, maxY };
  }

  /**
   * 设置键颜色，逻辑与 xml.py 的 set_color 对齐：
   * 1. 在 colortable 末尾追加一个 <color>，其编号 = 现有颜色数 + 2
   * 2. 把匹配键的 color 属性改成该编号
   * 3. 匹配按原子对 (B,E) / (E,B) 进行，同一对原子间的所有键都会被染色
   *
   * @returns 被修改的键的 id 列表
   */
  setBondColor(bondIds: number[], hex: string): number[] {
    const keys = new Set<string>();
    for (const b of this.snapshot().bonds) {
      if (bondIds.includes(b.id)) keys.add(pairKey(b.begin, b.end));
    }
    if (!keys.size) return [];

    const table = this.colortable;
    if (!table) return [];

    const { r, g, b } = hexToRgb(hex);
    let cidx = this.colorElements().length + 2;
    const changed: number[] = [];

    for (const el of this.allBonds()) {
      const begin = Number(el.getAttribute("B"));
      const end = Number(el.getAttribute("E"));
      if (!keys.has(pairKey(begin, end))) continue;
      const colorEl = this.doc.createElement("color");
      colorEl.setAttribute("r", r.toFixed(4));
      colorEl.setAttribute("g", g.toFixed(4));
      colorEl.setAttribute("b", b.toFixed(4));
      this.appendColorEl(colorEl);
      el.setAttribute("color", String(cidx));
      cidx += 1;
      changed.push(Number(el.getAttribute("id")));
    }
    return changed;
  }

  /**
   * 批量按「原子对 -> 颜色」上色（CSV 导入用）。
   * 与 setBondColor 的区别：相同颜色会复用 colortable 里已有的条目，不会每次追加。
   */
  applyColorPairs(entries: { begin: number; end: number; hex: string }[]): {
    changed: number;
    added: number;
    unmatched: string[];
  } {
    const wanted = new Map<string, string>(); // pairKey -> hex
    for (const e of entries) wanted.set(pairKey(e.begin, e.end), e.hex);

    const valueByKey = new Map<string, number>();
    const before = this.colorElements().length;
    const changedIds = new Set<number>();

    for (const el of this.allBonds()) {
      const key = pairKey(Number(el.getAttribute("B")), Number(el.getAttribute("E")));
      const hex = wanted.get(key);
      if (!hex) continue;
      let value = valueByKey.get(key);
      if (value === undefined) {
        value = this.findOrAddColor(hex);
        valueByKey.set(key, value);
      }
      el.setAttribute("color", String(value));
      changedIds.add(Number(el.getAttribute("id")));
    }

    const unmatched = [...wanted.keys()].filter((k) => !valueByKey.has(k));
    return {
      changed: changedIds.size,
      added: this.colorElements().length - before,
      unmatched,
    };
  }

  /** 清除键的 color 属性（回到文件默认颜色） */
  clearBondColor(bondIds: number[]): number[] {    const ids = new Set(bondIds);
    const changed: number[] = [];
    for (const el of this.allBonds()) {
      const id = Number(el.getAttribute("id"));
      if (!ids.has(id)) continue;
      if (el.hasAttribute("color")) {
        el.removeAttribute("color");
        changed.push(id);
      }
    }
    return changed;
  }

  /**
   * 让 color 属性和 colortable 对得上（pywfn 里 color 值 = 索引 + 2）
   * 返回被修正的键的数量
   */
  fixColorIndex(): number {
    const count = this.colorElements().length;
    let fixed = 0;
    for (const el of this.allBonds()) {
      const raw = el.getAttribute("color");
      if (raw === null) continue;
      const value = Number(raw);
      if (!Number.isFinite(value)) continue;
      const idx = value - 2;
      if (idx < 0 || idx >= count) {
        const next = Math.min(Math.max(idx, 0), Math.max(count - 1, 0)) + 2;
        el.setAttribute("color", String(next));
        fixed += 1;
      }
    }
    return fixed;
  }

  /**
   * 合并 colortable 中重复的颜色，并重写所有键的 color 属性（索引 = 新位置 + 2）。
   * 反复用 setBondColor 会不断追调颜色，用这个把表压缩回去。
   */
  compactColors(): { before: number; after: number } {
    const table = this.colortable;
    const colors = this.colorElements();
    if (!table || !colors.length) return { before: colors.length, after: colors.length };

    const seen = new Map<string, number>();
    const remap = new Map<number, number>();
    const kept: Element[] = [];

    colors.forEach((el, idx) => {
      const r = el.getAttribute("r") ?? "0";
      const g = el.getAttribute("g") ?? "0";
      const b = el.getAttribute("b") ?? "0";
      // 按数值归一化比较（"1" 和 "1.0000" 视为同一种颜色）
      const key = `${Number(r).toFixed(4)}|${Number(g).toFixed(4)}|${Number(b).toFixed(4)}`;
      let ni = seen.get(key);
      if (ni === undefined) {
        ni = kept.length;
        seen.set(key, ni);
        const copy = this.doc.createElement("color");
        copy.setAttribute("r", r);
        copy.setAttribute("g", g);
        copy.setAttribute("b", b);
        kept.push(copy);
      }
      remap.set(idx, ni);
    });

    while (table.firstChild) table.removeChild(table.firstChild);
    for (const el of kept) {
      table.appendChild(this.doc.createTextNode("\n"));
      table.appendChild(el);
    }
    table.appendChild(this.doc.createTextNode("\n"));

    for (const el of this.allBonds()) {
      const raw = el.getAttribute("color");
      if (raw === null) continue;
      const value = Number(raw);
      if (!Number.isFinite(value)) continue;
      const ni = remap.get(value - 2);
      if (ni === undefined) continue; // 越界属性原样保留，交给“修复索引”处理
      el.setAttribute("color", String(ni + 2));
    }

    return { before: colors.length, after: kept.length };
  }

  serialize(): string {
    const text = new XMLSerializer().serializeToString(this.doc);
    return text.startsWith("<?xml") ? text : `<?xml version="1.0" encoding="UTF-8" ?>\n${text}`;
  }
}
