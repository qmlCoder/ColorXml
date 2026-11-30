import { computed, ref, shallowRef } from "vue";
import { CdxDocument, type Snapshot } from "./core/cdxml";
import { SAMPLE_CDXML } from "./core/sample";
import { notify } from "./core/notify";
import { parseCsv, type CsvError } from "./core/csv";

export const fileName = ref("");
export const docRef = shallowRef<CdxDocument | null>(null);
export const snapshot = ref<Snapshot | null>(null);
/** 每载入一个新文件 +1，预览层据此重新适应窗口（改颜色时不重置视图） */
export const docToken = ref(0);

/** 当前选中的键 id */
export const selection = ref<number[]>([]);
/** 鼠标悬停的键 id（预览与列表联动高亮） */
export const hoveredBond = ref<number | null>(null);
export const currentColor = ref("#ff0000");

export const showNodeIds = ref(true);
export const showElementLabels = ref(true);
export const showNodes = ref(true);
export const bondWidth = ref(2);

const undoStack = ref<string[]>([]);
const redoStack = ref<string[]>([]);
export const canUndo = computed(() => undoStack.value.length > 0);
export const canRedo = computed(() => redoStack.value.length > 0);

export const selectionSet = computed(() => new Set(selection.value));
export const isDirty = ref(false);

function refresh() {
  const doc = docRef.value;
  snapshot.value = doc ? doc.snapshot() : null;
}

function resetHistory() {
  undoStack.value = [];
  redoStack.value = [];
  isDirty.value = false;
}

export function openText(text: string, name: string) {
  const doc = new CdxDocument(text);
  docRef.value = doc;
  fileName.value = name;
  selection.value = [];
  hoveredBond.value = null;
  resetHistory();
  refresh();
  docToken.value += 1;
  return doc.snapshot();
}

export function loadSample() {
  return openText(SAMPLE_CDXML, "sample.cdxml");
}

/** 在每次改动 XML 之前调用，记录可回滚的快照 */
function pushHistory() {
  const doc = docRef.value;
  if (!doc) return;
  undoStack.value.push(doc.serialize());
  if (undoStack.value.length > 80) undoStack.value.shift();
  redoStack.value = [];
}

export function undo() {
  const doc = docRef.value;
  if (!doc || !undoStack.value.length) return;
  redoStack.value.push(doc.serialize());
  docRef.value = new CdxDocument(undoStack.value.pop()!);
  selection.value = [];
  refresh();
  isDirty.value = true;
}

export function redo() {
  const doc = docRef.value;
  if (!doc || !redoStack.value.length) return;
  undoStack.value.push(doc.serialize());
  docRef.value = new CdxDocument(redoStack.value.pop()!);
  selection.value = [];
  refresh();
  isDirty.value = true;
}

/** 给选中的键上色（或指定 ids），返回实际被改动的键数量 */
export function applyColor(hex: string, ids?: number[]): number {
  const doc = docRef.value;
  if (!doc) return 0;
  const targets = ids ?? selection.value;
  if (!targets.length) {
    notify("请先在左侧或列表中选择要上色的键", "warning");
    return 0;
  }
  pushHistory();
  const changed = doc.setBondColor(targets, hex);
  currentColor.value = hex;
  refresh();
  isDirty.value = true;
  return changed.length;
}

/** 清除选中键的 color 属性（恢复文件默认颜色） */
export function clearColor(ids?: number[]): number {
  const doc = docRef.value;
  if (!doc) return 0;
  const targets = ids ?? selection.value;
  if (!targets.length) {
    notify("请先选择要恢复默认颜色的键", "warning");
    return 0;
  }
  pushHistory();
  const changed = doc.clearBondColor(targets);
  refresh();
  isDirty.value = true;
  return changed.length;
}

/** 修正 color 属性与 colortable 不对应的问题 */
export function fixColorIndex(): number {
  const doc = docRef.value;
  if (!doc) return 0;
  pushHistory();
  const fixed = doc.fixColorIndex();
  refresh();
  isDirty.value = true;
  return fixed;
}

/** 合并颜色表里的重复颜色（反复上色会让表越来越长） */
export function compactColors(): { before: number; after: number } {
  const doc = docRef.value;
  if (!doc) return { before: 0, after: 0 };
  pushHistory();
  const res = doc.compactColors();
  refresh();
  isDirty.value = true;
  return res;
}

export function serialize(): string {
  return docRef.value?.serialize() ?? "";
}

export function selectBond(id: number, additive = false) {
  if (!additive) {
    selection.value = [id];
    return;
  }
  const set = new Set(selection.value);
  if (set.has(id)) set.delete(id);
  else set.add(id);
  selection.value = [...set];
}

export function setSelection(ids: number[]) {
  selection.value = ids;
}

export function selectAll() {
  selection.value = snapshot.value?.bonds.map((b) => b.id) ?? [];
}

export function clearSelection() {
  selection.value = [];
}

export function download() {
  const doc = docRef.value;
  if (!doc) return;
  const text = doc.serialize();
  const base = (fileName.value || "untitled.cdxml").replace(/\.(cdxml|xml)$/i, "");
  saveFile(`${base}-colored.cdxml`, text, "application/xml;charset=utf-8");
  notify("已导出 CDXML");
}

function saveFile(name: string, text: string, mime: string) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export interface CsvImportResult {
  rows: number;
  changed: number;
  added: number;
  unmatched: string[];
  errors: CsvError[];
}

/** 导入「节点1,节点2,颜色」表，按原子对给键上色（相同颜色复用 colortable） */
export function importCsv(text: string): CsvImportResult | null {
  const doc = docRef.value;
  if (!doc) {
    notify("请先打开一个 CDXML 文件，再导入 CSV", "warning");
    return null;
  }
  const { entries, errors } = parseCsv(text);
  if (!entries.length) {
    notify(errors.length ? `CSV 没有可用行（${errors.length} 行出错）` : "CSV 里没有数据", "warning");
    return null;
  }

  pushHistory();
  const res = doc.applyColorPairs(entries);
  refresh();
  isDirty.value = true;

  return {
    rows: entries.length,
    changed: res.changed,
    added: res.added,
    unmatched: res.unmatched,
    errors,
  };
}

/** 把当前每条键的颜色导成 CSV（节点1,节点2,#rrggbb） */
export function exportCsv() {
  const snap = snapshot.value;
  if (!snap || !snap.bonds.length) {
    notify("还没有可导出的键", "warning");
    return;
  }
  const base = (fileName.value || "untitled.cdxml").replace(/\.(cdxml|xml)$/i, "");
  const lines = ["# 节点1,节点2,颜色", ...snap.bonds.map((b) => `${b.begin},${b.end},${b.hex}`)];
  saveFile(`${base}-bonds.csv`, lines.join("\n"), "text/csv;charset=utf-8");
  notify(`已导出 ${snap.bonds.length} 条键的颜色到 CSV`);
}
