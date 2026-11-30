<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { ElMessageBox } from "element-plus";
import { notify } from "../core/notify";
import { COLOR_PALETTE } from "../core/geometry";
import { elementSymbol } from "../core/cdxml";
import {
  applyColor,
  bondWidth,
  clearColor,
  clearSelection,
  compactColors,
  currentColor,
  fileName,
  fixColorIndex,
  hoveredBond,
  selectAll,
  selectionSet,
  setSelection,
  showElementLabels,
  showNodeIds,
  showNodes,
  snapshot,
} from "../store";

const emit = defineEmits<{
  (e: "open"): void;
  (e: "open-csv"): void;
  (e: "export"): void;
  (e: "export-csv"): void;
}>();

const filter = ref("");
const onlyColored = ref(false);

const bonds = computed(() => {
  const all = snapshot.value?.bonds ?? [];
  const kw = filter.value.trim().toLowerCase();
  return all.filter((b) => {
    if (onlyColored.value && b.colorValue === null) return false;
    if (!kw) return true;
    return (
      String(b.id).includes(kw) ||
      String(b.begin).includes(kw) ||
      String(b.end).includes(kw) ||
      `${b.begin}-${b.end}`.includes(kw)
    );
  });
});

const stats = computed(() => {
  const snap = snapshot.value;
  const bonds = snap?.bonds ?? [];
  const colored = bonds.filter((b) => b.colorValue !== null).length;
  return {
    nodes: snap?.nodes.length ?? 0,
    bonds: bonds.length,
    colored,
    colors: snap?.colors.length ?? 0,
  };
});

const selectedCount = computed(() => selectionSet.value.size);

const elementSummary = computed(() => {
  const snap = snapshot.value;
  if (!snap) return [] as { sym: string; count: number }[];
  const map = new Map<number, number>();
  for (const n of snap.nodes) {
    if (n.element === null) continue;
    map.set(n.element, (map.get(n.element) ?? 0) + 1);
  }
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([z, count]) => ({ sym: elementSymbol(z), count }));
});

function onRowClick(id: number, e: MouseEvent) {
  if (e.shiftKey || e.ctrlKey || e.metaKey) {
    const set = new Set(selectionSet.value);
    if (set.has(id)) set.delete(id);
    else set.add(id);
    setSelection([...set]);
  } else {
    setSelection([id]);
  }
}

function applyToSelection(hex: string) {
  if (!selectedCount.value) {
    notify("请先选择要上色的键", "warning");
    return;
  }
  const n = applyColor(hex);
  if (n) notify(`已给 ${n} 条键设置颜色`);
}

function onClear() {
  const n = clearColor();
  if (n) notify(`已恢复 ${n} 条键的默认颜色`);
  else notify("选中的键本来就是默认颜色", "info");
}

async function onFix() {
  try {
    await ElMessageBox.confirm(
      "会检查每条键的 color 属性是否落在 colortable 范围内，越界时钳制到最近的颜色。",
      "修复颜色索引",
      { confirmButtonText: "开始修复", cancelButtonText: "取消", type: "info" }
    );
  } catch {
    return;
  }
  const n = fixColorIndex();
  notify(n ? `修正了 ${n} 条键的颜色索引` : "所有颜色索引都正常");
}

function onCompact() {
  const { before, after } = compactColors();
  if (before === after) notify("颜色表里没有重复颜色", "info");
  else notify(`颜色表 ${before} → ${after}，已重写键的颜色索引`);
}

function bondLabel(begin: number, end: number) {
  return `${begin}–${end}`;
}

function colorValueText(v: number | null) {
  return v === null ? "默认" : String(v);
}

watch(
  () => snapshot.value,
  () => {
    if (!snapshot.value) {
      filter.value = "";
      onlyColored.value = false;
    }
  }
);

defineExpose({ applyToSelection });
</script>

<template>
  <div class="panel">
    <!-- 文件 -->
    <section class="block">
      <header class="block-title">文件</header>
      <div class="file-row">
        <el-icon class="file-icon"><Document /></el-icon>
        <span class="file-name" :title="fileName">{{ fileName || "未打开文件" }}</span>
      </div>
      <div class="stats">
        <div class="stat"><b>{{ stats.nodes }}</b><span>节点</span></div>
        <div class="stat"><b>{{ stats.bonds }}</b><span>键</span></div>
        <div class="stat"><b>{{ stats.colored }}</b><span>已上色</span></div>
        <div class="stat"><b>{{ stats.colors }}</b><span>颜色表</span></div>
      </div>
      <div class="btn-row">
        <el-button size="small" @click="emit('open')">打开 CDXML</el-button>
        <el-button size="small" type="primary" plain :disabled="!snapshot" @click="emit('export')">
          导出
        </el-button>
        <el-button size="small" text :disabled="!snapshot" @click="onFix">修复索引</el-button>
        <el-button size="small" text :disabled="!snapshot" @click="onCompact">压缩颜色表</el-button>
      </div>

      <div class="csv-row">
        <el-button size="small" :disabled="!snapshot" @click="emit('open-csv')">
          导入 CSV 颜色
        </el-button>
        <el-button size="small" :disabled="!snapshot" @click="emit('export-csv')">
          导出 CSV
        </el-button>
        <el-popover placement="left" :width="280" trigger="hover">
          <template #reference>
            <el-button size="small" text class="help-btn">格式?</el-button>
          </template>
          <div class="csv-help">
            <p><b>每行一条键：</b><code>节点1,节点2,颜色</code></p>
            <pre>3,4,#ff0000
4,5,blue
5,6,rgb(0,160,255)
6,7,1 0 0</pre>
            <p>颜色支持 <code>#rrggbb</code>、<code>#f00</code>、<code>rgb()</code>、颜色名、或 3 列 0~1 / 0~255 的 RGB。</p>
            <p>分隔符可用逗号 / 分号 / 空格；<code>#</code> 开头为注释行；首行表头会被忽略。</p>
            <p>原子对顺序无所谓，与键同一对原子的键会一起上色；同色会复用颜色表里已有条目。</p>
          </div>
        </el-popover>
      </div>
      <div v-if="elementSummary.length" class="elements">
        <el-tag
          v-for="e in elementSummary"
          :key="e.sym"
          size="small"
          type="info"
          effect="plain"
          round
        >
          {{ e.sym }}<span class="tag-count">{{ e.count }}</span>
        </el-tag>
      </div>
    </section>

    <!-- 颜色 -->
    <section class="block">
      <header class="block-title">
        键颜色
        <span class="title-hint">选中 {{ selectedCount }} 条</span>
      </header>

      <div class="color-row">
        <el-color-picker v-model="currentColor" size="default" />
        <el-input v-model="currentColor" size="small" class="hex-input" placeholder="#ff0000" />
        <span class="preview-chip" :style="{ background: currentColor }" />
      </div>

      <div class="palette">
        <el-tooltip
          v-for="c in COLOR_PALETTE"
          :key="c.hex"
          :content="`${c.name} ${c.hex}`"
          placement="top"
          :show-after="300"
        >
          <button
            class="swatch"
            :style="{ background: c.hex }"
            :class="{ active: currentColor.toLowerCase() === c.hex.toLowerCase() }"
            @click="applyToSelection(c.hex)"
          />
        </el-tooltip>
      </div>

      <div class="btn-row">
        <el-button
          type="primary"
          size="small"
          :disabled="!selectedCount"
          @click="applyToSelection(currentColor)"
        >
          应用到选中键
        </el-button>
        <el-button size="small" :disabled="!selectedCount" @click="onClear">恢复默认色</el-button>
      </div>

      <p class="hint">
        写入方式与 <code>xml.py</code> 一致：在 <code>colortable</code> 末尾追加
        <code>&lt;color&gt;</code>，把键的 <code>color</code> 属性设为「颜色数 + 2」。
        同一对原子之间的所有键会一起变色。
      </p>
    </section>

    <!-- 键列表 -->
    <section class="block grow">
      <header class="block-title">
        键列表
        <span class="title-hint">{{ bonds.length }} / {{ stats.bonds }}</span>
      </header>

      <div class="filter-row">
        <el-input
          v-model="filter"
          size="small"
          placeholder="搜索编号 / 原子，如 12 或 3-4"
          clearable
        />
        <el-checkbox v-model="onlyColored" size="small">只看已上色</el-checkbox>
      </div>

      <div class="list-actions">
        <el-button size="small" text @click="selectAll">全选</el-button>
        <el-button size="small" text @click="clearSelection">清空</el-button>
      </div>

      <el-empty v-if="!snapshot" description="暂无键数据" :image-size="60" />
      <div v-else class="bond-list">
        <div
          v-for="b in bonds"
          :key="b.id"
          class="bond-row"
          :class="{ active: selectionSet.has(b.id), hovered: hoveredBond === b.id }"
          @click="onRowClick(b.id, $event)"
          @pointerenter="hoveredBond = b.id"
          @pointerleave="hoveredBond === b.id && (hoveredBond = null)"
        >
          <span
            class="swatch-sm"
            :style="{
              background: b.hex,
              borderColor: b.colorValue === null ? '#d0d7e2' : 'transparent',
            }"
          />
          <span class="bond-id">#{{ b.id }}</span>
          <span class="bond-pair">{{ bondLabel(b.begin, b.end) }}</span>
          <span class="bond-order">×{{ b.order }}</span>
          <span class="bond-color">{{ colorValueText(b.colorValue) }}</span>
        </div>
        <div v-if="!bonds.length" class="list-empty">没有匹配的键</div>
      </div>
    </section>

    <!-- 显示 -->
    <section class="block">
      <header class="block-title">显示</header>
      <div class="switch-row">
        <span>节点编号</span>
        <el-switch v-model="showNodeIds" size="small" />
      </div>
      <div class="switch-row">
        <span>节点圆点</span>
        <el-switch v-model="showNodes" size="small" />
      </div>
      <div class="switch-row">
        <span>元素符号</span>
        <el-switch v-model="showElementLabels" size="small" />
      </div>
      <div class="slider-row">
        <span>线宽</span>
        <el-slider v-model="bondWidth" :min="1" :max="6" :step="0.5" size="small" />
      </div>
    </section>
  </div>
</template>

<style scoped>
.panel {
  height: 100%;
  overflow-y: auto;
  padding: 12px 14px 24px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  background: #fff;
}

.block {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.block.grow {
  min-height: 220px;
  flex: 1;
}

.block-title {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-primary);
  padding-bottom: 6px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}

.title-hint {
  font-size: 12px;
  font-weight: 400;
  color: var(--el-text-color-secondary);
}

.file-row {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--el-text-color-regular);
}

.file-icon {
  color: var(--el-color-primary);
}

.file-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.stats {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}

.stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 6px 4px;
  border-radius: 8px;
  background: var(--el-fill-color-lighter);
}

.stat b {
  font-size: 16px;
  font-variant-numeric: tabular-nums;
}

.stat span {
  font-size: 11px;
  color: var(--el-text-color-secondary);
}

.btn-row {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.elements {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.csv-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.help-btn {
  padding: 4px;
  height: auto;
  color: var(--el-color-primary);
}

.csv-help {
  font-size: 12px;
  line-height: 1.7;
  color: var(--el-text-color-regular);
}

.csv-help p {
  margin: 0 0 6px;
}

.csv-help pre {
  margin: 0 0 6px;
  padding: 6px 8px;
  border-radius: 6px;
  background: var(--el-fill-color-light);
  font-family: "JetBrains Mono", Consolas, monospace;
  font-size: 11px;
  line-height: 1.6;
  overflow-x: auto;
}

.csv-help code {
  padding: 1px 4px;
  border-radius: 4px;
  background: var(--el-fill-color);
  font-size: 11px;
}

.tag-count {
  margin-left: 4px;
  opacity: 0.65;
  font-size: 11px;
}

.color-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.hex-input {
  flex: 1;
  font-family: "JetBrains Mono", Consolas, monospace;
}

.preview-chip {
  width: 26px;
  height: 26px;
  border-radius: 6px;
  border: 1px solid var(--el-border-color);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.6);
}

.palette {
  display: grid;
  grid-template-columns: repeat(8, 1fr);
  gap: 6px;
}

.swatch {
  aspect-ratio: 1;
  border-radius: 6px;
  border: 1px solid rgba(15, 23, 42, 0.14);
  cursor: pointer;
  padding: 0;
  transition: transform 0.12s ease, box-shadow 0.12s ease;
}

.swatch:hover {
  transform: translateY(-1px);
  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.18);
}

.swatch.active {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 1px;
}

.hint {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
}

.hint code {
  padding: 1px 4px;
  border-radius: 4px;
  background: var(--el-fill-color);
  font-size: 11px;
}

.filter-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.list-actions {
  display: flex;
  gap: 2px;
}

.bond-list {
  flex: 1;
  overflow-y: auto;
  min-height: 140px;
  max-height: 38vh;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  padding: 4px;
}

.bond-row {
  display: grid;
  grid-template-columns: 14px 52px 1fr 34px 44px;
  align-items: center;
  gap: 6px;
  padding: 5px 6px;
  border-radius: 6px;
  font-size: 12px;
  cursor: pointer;
  color: var(--el-text-color-regular);
}

.bond-row:nth-child(even) {
  background: #fafbfd;
}

.bond-row.hovered {
  background: #eff6ff;
}

.bond-row.active {
  background: #e0edff;
  color: #1d4ed8;
  font-weight: 600;
}

.swatch-sm {
  width: 12px;
  height: 12px;
  border-radius: 3px;
  border: 1px solid transparent;
}

.bond-id {
  font-family: "JetBrains Mono", Consolas, monospace;
}

.bond-pair {
  font-family: "JetBrains Mono", Consolas, monospace;
  color: inherit;
  opacity: 0.85;
}

.bond-order {
  text-align: right;
  color: var(--el-text-color-secondary);
  font-size: 11px;
}

.bond-color {
  text-align: right;
  font-family: "JetBrains Mono", Consolas, monospace;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}

.list-empty {
  padding: 16px;
  text-align: center;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
  color: var(--el-text-color-regular);
}

.slider-row {
  display: grid;
  grid-template-columns: 36px 1fr;
  align-items: center;
  gap: 10px;
  font-size: 13px;
  color: var(--el-text-color-regular);
}
</style>
