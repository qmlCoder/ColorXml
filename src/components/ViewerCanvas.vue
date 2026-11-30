<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { bondSegments, clamp, type Segment } from "../core/geometry";
import type { CdxBond } from "../core/cdxml";
import {
  bondWidth,
  docToken,
  hoveredBond,
  selectBond,
  selectionSet,
  showElementLabels,
  showNodeIds,
  showNodes,
  snapshot,
} from "../store";

const wrap = ref<HTMLDivElement | null>(null);
const size = ref({ w: 900, h: 700 });
const view = ref({ scale: 1, tx: 0, ty: 0 });
const panning = ref(false);
let ro: ResizeObserver | null = null;
let drag: { sx: number; sy: number; tx: number; ty: number; moved: boolean } | null = null;
/** 按下时命中的键，抬起且未拖动才算“点选” */
let pressedBond: { id: number; additive: boolean } | null = null;

/** 反缩放系数：让线宽、字号在屏幕上保持恒定 */
const inv = computed(() => 1 / view.value.scale);

const bonds = computed(() => {
  const snap = snapshot.value;
  if (!snap) return [] as (CdxBond & { segs: Segment[] })[];
  // 芳香键虚线朝向分子中心（近似 ChemDraw 的“内侧”效果）
  const nodes = snap.nodes;
  let cx = 0;
  let cy = 0;
  for (const n of nodes) {
    cx += n.x;
    cy += n.y;
  }
  cx /= Math.max(nodes.length, 1);
  cy /= Math.max(nodes.length, 1);

  return snap.bonds.map((b) => {
    const mx = (b.x1 + b.x2) / 2;
    const my = (b.y1 + b.y2) / 2;
    const dx = b.x2 - b.x1;
    const dy = b.y2 - b.y1;
    const side = -dy * (cx - mx) + dx * (cy - my);
    return { ...b, segs: bondSegments(b, side) };
  });
});

const nodes = computed(() => snapshot.value?.nodes ?? []);

function measure() {
  const el = wrap.value;
  if (!el) return;
  size.value = { w: Math.max(1, el.clientWidth), h: Math.max(1, el.clientHeight) };
}

function fit() {
  const snap = snapshot.value;
  const { w, h } = size.value;
  if (!snap) {
    view.value = { scale: 1, tx: w / 2, ty: h / 2 };
    return;
  }
  const b = snap.bounds;
  const bw = Math.max(b.maxX - b.minX, 1);
  const bh = Math.max(b.maxY - b.minY, 1);
  const pad = 70;
  const scale = clamp(
    Math.min((w - pad * 2) / bw, (h - pad * 2) / bh),
    0.15,
    40
  );
  view.value = {
    scale,
    tx: w / 2 - ((b.minX + b.maxX) / 2) * scale,
    ty: h / 2 - ((b.minY + b.maxY) / 2) * scale,
  };
}

function zoomAt(cx: number, cy: number, factor: number) {
  const v = view.value;
  const ns = clamp(v.scale * factor, 0.12, 80);
  const k = ns / v.scale;
  view.value = { scale: ns, tx: cx - (cx - v.tx) * k, ty: cy - (cy - v.ty) * k };
}

function zoomCenter(factor: number) {
  zoomAt(size.value.w / 2, size.value.h / 2, factor);
}

function onWheel(e: WheelEvent) {
  const rect = wrap.value!.getBoundingClientRect();
  zoomAt(e.clientX - rect.left, e.clientY - rect.top, Math.exp(-e.deltaY * 0.0015));
}

function onPointerDown(e: PointerEvent) {
  if (e.button !== 0 && e.button !== 1) return;
  const el = wrap.value!;
  const rect = el.getBoundingClientRect();
  drag = {
    sx: e.clientX - rect.left,
    sy: e.clientY - rect.top,
    tx: view.value.tx,
    ty: view.value.ty,
    moved: false,
  };
  // 指针捕获会把事件重定向到容器，所以命中测试放在 pointerdown 里做
  const hit = (e.target as Element | null)?.closest?.("[data-bond-id]");
  pressedBond = hit
    ? {
        id: Number(hit.getAttribute("data-bond-id")),
        additive: e.shiftKey || e.ctrlKey || e.metaKey,
      }
    : null;
  panning.value = true;
  el.setPointerCapture(e.pointerId);
}

function onPointerMove(e: PointerEvent) {
  if (!drag) return;
  const rect = wrap.value!.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const y = e.clientY - rect.top;
  const dx = x - drag.sx;
  const dy = y - drag.sy;
  if (!drag.moved && Math.hypot(dx, dy) > 3) {
    drag.moved = true;
  }
  view.value = { ...view.value, tx: drag.tx + dx, ty: drag.ty + dy };
}

function onPointerUp(e: PointerEvent) {
  if (wrap.value?.hasPointerCapture(e.pointerId)) {
    wrap.value.releasePointerCapture(e.pointerId);
  }
  if (drag && !drag.moved && pressedBond) {
    selectBond(pressedBond.id, pressedBond.additive);
  }
  pressedBond = null;
  drag = null;
  panning.value = false;
}

function isSelected(id: number) {
  return selectionSet.value.has(id);
}

onMounted(() => {
  measure();
  ro = new ResizeObserver(() => {
    measure();
  });
  if (wrap.value) ro.observe(wrap.value);
  fit();
});

onBeforeUnmount(() => {
  ro?.disconnect();
  ro = null;
});

watch(
  () => docToken.value,
  () => fit()
);

defineExpose({ fit, zoomIn: () => zoomCenter(1.25), zoomOut: () => zoomCenter(0.8) });
</script>

<template>
  <div class="viewer">
    <div class="canvas-toolbar">
      <el-button-group size="small">
        <el-button title="放大" @click="zoomCenter(1.25)">＋</el-button>
        <el-button title="缩小" @click="zoomCenter(0.8)">－</el-button>
      </el-button-group>
      <el-button size="small" @click="fit">适应窗口</el-button>
      <span class="zoom-text">{{ Math.round(view.scale * 100) }}%</span>
    </div>

    <div
      ref="wrap"
      class="canvas"
      :class="{ panning }"
      @wheel.prevent="onWheel"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
    >
      <svg :width="size.w" :height="size.h" class="stage">
        <g :transform="`translate(${view.tx} ${view.ty}) scale(${view.scale})`">
          <!-- 选中 / 悬停高亮 -->
          <g>
            <template v-for="bond in bonds" :key="'hl' + bond.id">
              <line
                v-if="isSelected(bond.id) || hoveredBond === bond.id"
                :x1="bond.x1"
                :y1="bond.y1"
                :x2="bond.x2"
                :y2="bond.y2"
                :stroke="isSelected(bond.id) ? '#3b82f6' : '#93c5fd'"
                :stroke-width="(isSelected(bond.id) ? 14 : 10) * inv"
                :stroke-opacity="isSelected(bond.id) ? 0.22 : 0.16"
                stroke-linecap="round"
              />
            </template>
          </g>

          <!-- 键 -->
          <g>
            <template v-for="bond in bonds" :key="bond.id">
              <!-- 命中区域 -->
              <line
                :x1="bond.x1"
                :y1="bond.y1"
                :x2="bond.x2"
                :y2="bond.y2"
                :stroke-width="Math.max(10 * inv, 0.6)"
                stroke="transparent"
                class="hit"
                :data-bond-id="bond.id"
                @pointerenter="hoveredBond = bond.id"
                @pointerleave="hoveredBond === bond.id && (hoveredBond = null)"
              />
              <line
                v-for="(seg, i) in bond.segs"
                :key="bond.id + '-' + i"
                :x1="seg.x1"
                :y1="seg.y1"
                :x2="seg.x2"
                :y2="seg.y2"
                :stroke="bond.hex"
                :stroke-width="bondWidth * inv"
                :stroke-dasharray="seg.dash ? `${seg.dash[0]} ${seg.dash[1]}` : undefined"
                stroke-linecap="round"
                class="bond-line"
              />
            </template>
          </g>

          <!-- 节点与编号 -->
          <g v-if="showNodes || showNodeIds || showElementLabels" class="nodes">
            <template v-for="node in nodes" :key="'n' + node.id">
              <circle
                v-if="showNodes"
                :cx="node.x"
                :cy="node.y"
                :r="3.2 * inv"
                fill="#1f2937"
                :stroke="'#ffffff'"
                :stroke-width="1.2 * inv"
              />
              <text
                v-if="showElementLabels && node.label"
                :x="node.x + 5 * inv"
                :y="node.y + 5 * inv"
                :font-size="13 * inv"
                fill="#111827"
                :stroke="'rgba(255,255,255,0.9)'"
                :stroke-width="3 * inv"
                paint-order="stroke"
                class="elem-label"
              >
                {{ node.label }}
              </text>
              <text
                v-if="showNodeIds"
                :x="node.x - 4 * inv"
                :y="node.y - 5 * inv"
                :font-size="11 * inv"
                text-anchor="end"
                fill="#e11d48"
                :stroke="'rgba(255,255,255,0.9)'"
                :stroke-width="2.6 * inv"
                paint-order="stroke"
                class="node-id"
              >
                {{ node.id }}
              </text>
            </template>
          </g>
        </g>
      </svg>

      <div v-if="!snapshot" class="placeholder">
        <div class="ph-title">还没有打开文件</div>
        <div class="ph-sub">拖拽 .cdxml 到窗口，或点击左上角「打开 CDXML」</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.viewer {
  position: relative;
  height: 100%;
  display: flex;
  flex-direction: column;
  background:
    radial-gradient(circle at 1px 1px, #d8dee9 1px, transparent 0) 0 0 / 18px 18px,
    #fbfcfe;
  border-right: 1px solid var(--el-border-color-light);
}

.canvas-toolbar {
  position: absolute;
  top: 12px;
  left: 12px;
  z-index: 5;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 8px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.9);
  box-shadow: 0 1px 6px rgba(15, 23, 42, 0.12);
  backdrop-filter: blur(4px);
}

.zoom-text {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  min-width: 42px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.canvas {
  flex: 1;
  position: relative;
  overflow: hidden;
  cursor: grab;
  touch-action: none;
}

.canvas.panning {
  cursor: grabbing;
}

.stage {
  display: block;
  user-select: none;
}

.hit {
  cursor: pointer;
}

.bond-line {
  pointer-events: none;
}

.elem-label {
  font-family: Arial, Helvetica, sans-serif;
  pointer-events: none;
}

.node-id {
  font-family: "JetBrains Mono", Consolas, monospace;
  pointer-events: none;
}

.nodes {
  pointer-events: none;
}

.placeholder {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: var(--el-text-color-secondary);
  pointer-events: none;
}

.ph-title {
  font-size: 16px;
  font-weight: 600;
  color: var(--el-text-color-regular);
}

.ph-sub {
  font-size: 13px;
}
</style>
