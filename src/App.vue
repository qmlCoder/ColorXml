<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { notify } from "./core/notify";
import ViewerCanvas from "./components/ViewerCanvas.vue";
import BondPanel from "./components/BondPanel.vue";
import {
  canRedo,
  canUndo,
  docRef,
  download,
  exportCsv,
  importCsv,
  isDirty,
  loadSample,
  openText,
  redo,
  snapshot,
  undo,
} from "./store";

const viewer = ref<InstanceType<typeof ViewerCanvas> | null>(null);
const fileInput = ref<HTMLInputElement | null>(null);
const csvInput = ref<HTMLInputElement | null>(null);
const dragging = ref(false);

function triggerOpen() {
  fileInput.value?.click();
}

function triggerCsv() {
  csvInput.value?.click();
}

async function readCsv(file: File) {
  if (!docRef.value) {
    notify("请先打开一个 CDXML 文件，再导入 CSV", "warning");
    return;
  }
  try {
    const text = await file.text();
    const res = importCsv(text);
    if (!res) return;
    notify(`CSV ${res.rows} 行 → ${res.changed} 条键已上色`);
    if (res.unmatched.length) {
      const sample = res.unmatched.slice(0, 6).join("、");
      notify(
        `${res.unmatched.length} 个原子对在文件中找不到：${sample}${res.unmatched.length > 6 ? " …" : ""}`,
        "warning"
      );
    }
    if (res.errors.length) {
      const first = res.errors[0];
      notify(`${res.errors.length} 行无法解析，如第 ${first.line} 行：${first.reason}`, "warning");
    }
  } catch (err) {
    notify(err instanceof Error ? err.message : "CSV 读取失败", "error");
  }
}

async function readFile(file: File) {
  if (/\.(csv|txt)$/i.test(file.name)) {
    await readCsv(file);
    return;
  }
  if (!/\.(cdxml|xml)$/i.test(file.name)) {
    notify("请选择 .cdxml / .xml 文件，或用于上色的 .csv", "warning");
    return;
  }
  try {
    const text = await file.text();
    const snap = openText(text, file.name);
    notify(`已载入 ${snap.nodes.length} 个节点 / ${snap.bonds.length} 条键`);
  } catch (err) {
    notify(err instanceof Error ? err.message : "文件读取失败", "error");
  }
}

async function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) await readFile(file);
  input.value = "";
}

async function onCsvChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) await readCsv(file);
  input.value = "";
}

function onDrop(e: DragEvent) {
  dragging.value = false;
  const file = e.dataTransfer?.files?.[0];
  if (file) void readFile(file);
}

function onDragOver(e: DragEvent) {
  if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
  dragging.value = true;
}

function onDragLeave(e: DragEvent) {
  if (e.relatedTarget === null) dragging.value = false;
}

function onSample(quiet = false) {
  loadSample();
  if (!quiet) notify("已载入示例苯环，试着选中一条键再点调色板", "info");
}

async function onExport() {
  if (!docRef.value) return;
  download();
}

function onKeydown(e: KeyboardEvent) {
  const mod = e.ctrlKey || e.metaKey;
  if (!mod) return;
  const key = e.key.toLowerCase();
  if (key === "z" && !e.shiftKey) {
    e.preventDefault();
    undo();
  } else if ((key === "z" && e.shiftKey) || key === "y") {
    e.preventDefault();
    redo();
  } else if (key === "s") {
    e.preventDefault();
    void onExport();
  } else if (key === "o") {
    e.preventDefault();
    triggerOpen();
  }
}

async function onBeforeUnload(e: BeforeUnloadEvent) {
  if (!isDirty.value) return;
  e.preventDefault();
  e.returnValue = "";
}

onMounted(() => {
  window.addEventListener("keydown", onKeydown);
  window.addEventListener("beforeunload", onBeforeUnload);
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKeydown);
  window.removeEventListener("beforeunload", onBeforeUnload);
});

// 首次进入给一个示例，避免空白页
onMounted(() => {
  if (!snapshot.value) onSample(true);
});

function onExportCsv() {
  exportCsv();
}
</script>

<template>
  <div
    class="app"
    :class="{ dragging }"
    @dragenter.prevent="dragging = true"
    @dragover.prevent="onDragOver"
    @dragleave="onDragLeave"
    @drop.prevent="onDrop"
  >
    <header class="topbar">
      <div class="brand">
        <span class="logo">CDXML</span>
        <span class="title">键颜色编辑器</span>
        <span class="sub">pywfn · tools/xml.py 的网页版</span>
      </div>
      <div class="actions">
        <el-button-group size="small">
          <el-button :disabled="!canUndo" title="撤销 (Ctrl+Z)" @click="undo">撤销</el-button>
          <el-button :disabled="!canRedo" title="重做 (Ctrl+Y)" @click="redo">重做</el-button>
        </el-button-group>
        <el-button size="small" @click="triggerOpen">打开 CDXML</el-button>
        <el-button size="small" @click="onSample">示例</el-button>
        <el-button size="small" type="primary" :disabled="!snapshot" @click="onExport">
          导出 CDXML
        </el-button>
      </div>
    </header>

    <main class="body">
      <section class="left">
        <ViewerCanvas ref="viewer" />
      </section>
      <aside class="right">
        <BondPanel @open="triggerOpen" @open-csv="triggerCsv" @export="onExport" @export-csv="onExportCsv" />
      </aside>
    </main>

    <div v-if="dragging" class="drop-mask">
      <div class="drop-card">
        <div class="drop-title">松开鼠标</div>
        <div class="drop-sub">.cdxml / .xml 直接打开；.csv 导入键颜色</div>
      </div>
    </div>

    <input
      ref="fileInput"
      type="file"
      accept=".cdxml,.xml,text/xml,application/xml"
      hidden
      @change="onFileChange"
    />
    <input ref="csvInput" type="file" accept=".csv,.txt,text/csv" hidden @change="onCsvChange" />
  </div>
</template>

<style scoped>
.app {
  height: 100vh;
  display: flex;
  flex-direction: column;
  background: var(--el-bg-color-page);
  position: relative;
}

.topbar {
  height: 54px;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 0 16px;
  background: #fff;
  border-bottom: 1px solid var(--el-border-color-light);
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04);
  z-index: 10;
}

.brand {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}

.logo {
  font-family: "JetBrains Mono", Consolas, monospace;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: #fff;
  background: linear-gradient(135deg, #3b82f6, #8b5cf6);
  padding: 3px 8px;
  border-radius: 6px;
}

.title {
  font-size: 15px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.sub {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}

.body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 384px;
}

.left {
  min-width: 0;
  min-height: 0;
}

.right {
  min-height: 0;
  border-left: 1px solid var(--el-border-color-light);
}

.drop-mask {
  position: absolute;
  inset: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(59, 130, 246, 0.12);
  backdrop-filter: blur(1px);
}

.drop-card {
  padding: 18px 32px;
  border-radius: 12px;
  border: 2px dashed var(--el-color-primary);
  background: #fff;
  text-align: center;
}

.drop-title {
  font-size: 16px;
  font-weight: 600;
  color: var(--el-color-primary);
}

.drop-sub {
  margin-top: 4px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

@media (max-width: 900px) {
  .body {
    grid-template-columns: 1fr;
    grid-template-rows: minmax(240px, 1fr) auto;
  }

  .right {
    border-left: none;
    border-top: 1px solid var(--el-border-color-light);
    max-height: 52vh;
  }

  .sub {
    display: none;
  }
}
</style>
