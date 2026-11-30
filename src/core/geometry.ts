import type { CdxBond } from "./cdxml";

export interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** 虚线模式（模型坐标单位） */
  dash: [number, number] | null;
  /** 主线为 1，其余为副线 */
  main: boolean;
}

/**
 * 计算一条键的绘制线段。
 * 偏移量使用模型坐标（随缩放一起放大，符合 ChemDraw 的视觉比例），
 * 线宽/字号则由调用方除以 scale 保持屏幕恒定。
 */
export function bondSegments(bond: CdxBond, side = 1): Segment[] {
  const { x1, y1, x2, y2, order } = bond;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const off = Math.min(len * 0.105, 1.9);
  const dashLen = Math.min(len * 0.13, 1.8);
  const gapLen = Math.min(len * 0.1, 1.3);
  const dash: [number, number] = [dashLen, gapLen];

  const segs: Segment[] = [];
  const push = (o: number, dashed = false) => {
    // 芳香键的虚线要缩进一些，避免超出键的两端
    const inset = dashed ? len * 0.14 : 0;
    const ux = dx / len;
    const uy = dy / len;
    segs.push({
      x1: x1 + nx * o + ux * inset,
      y1: y1 + ny * o + uy * inset,
      x2: x2 + nx * o - ux * inset,
      y2: y2 + ny * o - uy * inset,
      dash: dashed ? dash : null,
      main: o === 0,
    });
  };

  if (order >= 2.5) {
    push(-off);
    push(0);
    push(off);
  } else if (order >= 2) {
    push(-off);
    push(off);
  } else if (order > 1) {
    push(0);
    push(off * (side >= 0 ? 1 : -1), true);
  } else {
    push(0);
  }
  return segs;
}

export const COLOR_PALETTE: { hex: string; name: string }[] = [
  { hex: "#000000", name: "黑" },
  { hex: "#ff0000", name: "红" },
  { hex: "#ffff00", name: "黄" },
  { hex: "#00ff00", name: "绿" },
  { hex: "#00ffff", name: "青" },
  { hex: "#0000ff", name: "蓝" },
  { hex: "#ff00ff", name: "品红" },
  { hex: "#ffffff", name: "白" },
  { hex: "#ff8000", name: "橙" },
  { hex: "#00b050", name: "深绿" },
  { hex: "#7030a0", name: "紫" },
  { hex: "#7f7f7f", name: "灰" },
];

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}
