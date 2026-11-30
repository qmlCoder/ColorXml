/**
 * CSV 解析：每行「节点1,节点2,颜色」
 *
 * 颜色支持：
 *   #ff0000 / ff0000 / #f00
 *   rgb(255,0,0) / rgba(255,0,0,1)
 *   red / blue / green ... （常用颜色名）
 *   1 0 0 或 255 0 0（同一行再带 3 个数字的 RGB，0~1 或 0~255）
 * 分隔符支持 , ; 空格 制表符；以 # 或 // 开头的行视为注释。
 */

export interface CsvEntry {
  line: number;
  begin: number;
  end: number;
  hex: string;
  raw: string;
}

export interface CsvError {
  line: number;
  raw: string;
  reason: string;
}

export interface CsvParseResult {
  entries: CsvEntry[];
  errors: CsvError[];
}

const NAMED_COLORS: Record<string, string> = {
  black: "#000000",
  white: "#ffffff",
  gray: "#808080",
  grey: "#808080",
  silver: "#c0c0c0",
  red: "#ff0000",
  maroon: "#800000",
  orange: "#ff8000",
  yellow: "#ffff00",
  olive: "#808000",
  lime: "#00ff00",
  green: "#00a000",
  teal: "#008080",
  cyan: "#00ffff",
  aqua: "#00ffff",
  blue: "#0000ff",
  navy: "#000080",
  purple: "#800080",
  magenta: "#ff00ff",
  fuchsia: "#ff00ff",
  pink: "#ffc0cb",
  brown: "#a52a2a",
};

const HEX3 = /^#?([0-9a-f]{3})$/i;
const HEX6 = /^#?([0-9a-f]{6})$/i;

function toHex(r: number, g: number, b: number): string {
  const f = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, "0");
  return `#${f(r)}${f(g)}${f(b)}`;
}

/** 把任意受支持的写法转成 #rrggbb，失败返回 null */
export function parseColor(text: string): string | null {
  const t = text.trim();
  if (!t) return null;

  const hex3 = HEX3.exec(t);
  if (hex3) {
    const [r, g, b] = hex3[1];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  const hex6 = HEX6.exec(t);
  if (hex6) return `#${hex6[1]}`.toLowerCase();

  const rgbFn = /^rgba?\(([^)]*)\)$/i.exec(t);
  if (rgbFn) {
    const nums = rgbFn[1]
      .split(/[,\s/]+/)
      .filter(Boolean)
      .map(Number);
    if (nums.length >= 3 && nums.slice(0, 3).every((v) => Number.isFinite(v))) {
      return toHex(nums[0], nums[1], nums[2]);
    }
    return null;
  }

  const named = NAMED_COLORS[t.toLowerCase()];
  if (named) return named;

  // 3 个数字：1 0 0（0~1）或 255 0 0（0~255）
  const nums = t.split(/[,\s]+/).filter(Boolean);
  if (nums.length === 3 && nums.every((v) => /^[\d.]+$/.test(v))) {
    const rgb = nums.map(Number);
    const small = rgb.every((v) => v <= 1);
    return toHex(small ? rgb[0] * 255 : rgb[0], small ? rgb[1] * 255 : rgb[1], small ? rgb[2] * 255 : rgb[2]);
  }

  return null;
}

/** 解析文本；第一个单元格不是数字时当作表头跳过 */
export function parseCsv(text: string): CsvParseResult {
  const entries: CsvEntry[] = [];
  const errors: CsvError[] = [];
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);

  lines.forEach((raw, i) => {
    const line = i + 1;
    const lineText = raw.trim();
    if (!lineText) return;
    if (lineText.startsWith("#") || lineText.startsWith("//")) return; // 注释行

    // 前两列是数字，剩下全是颜色
    const m = /^\s*(\d+)\s*[,;\s]\s*(\d+)\s*[,;\s]\s*(.+?)\s*$/.exec(lineText);
    if (!m) {
      // 表头（n1,n2,color 之类）直接跳过
      if (/^[^\d]/.test(lineText)) return;
      errors.push({ line, raw: lineText, reason: "需要三列：节点1, 节点2, 颜色" });
      return;
    }

    const hex = parseColor(m[3]);
    if (!hex) {
      errors.push({ line, raw: lineText, reason: `无法识别的颜色：${m[3]}` });
      return;
    }
    entries.push({
      line,
      begin: Number(m[1]),
      end: Number(m[2]),
      hex,
      raw: lineText,
    });
  });

  return { entries, errors };
}
