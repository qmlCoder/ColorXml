# ColorXml · CDXML 键颜色编辑器

把 `pywfn/tools/xml.py`（用 matplotlib 显示 CDXML 并给键上色）改造成网页版：
**左侧预览分子结构并显示节点编号，右侧查看 / 设置每条键的颜色，最后导出 CDXML。**

技术栈：Vue 3 + TypeScript + Vite + Element Plus（无后端，纯浏览器解析 XML）。

## 直接使用（单文件）

**双击 `ColorXml.html` 就能用**：JS/CSS 全部内联，不需要 node、不需要服务器、不需要联网，
拷贝这一个文件到任何 Windows/Mac 电脑上双击即可（`file://` 下已验证：打开文件、上色、导出都正常）。

## 开发 / 重新构建

```bash
npm install
npm run dev      # 开发模式 http://localhost:5273（热更新）
npm run build    # vue-tsc 检查 + vite 构建 + 内联成单文件
```

`npm run build` 会生成两个内容相同的东西：

- `dist/index.html` —— 内联后的单文件网页（vite 产物）
- `ColorXml.html` —— 从上面拷贝到项目根目录，就是双击用的那一份

> 只改了源码时重新 `npm run build` 即可更新 `ColorXml.html`。

## 功能

- **打开**：按钮选择、**直接拖拽文件到窗口**、或按 `Ctrl+O`；默认载入一个示例苯环。
  - 拖入 `.cdxml` / `.xml` → 打开文件
  - 拖入 `.csv` → 给当前文件的键批量上色
- **左侧预览**（SVG，可拖拽平移 / 滚轮缩放 / 适应窗口）
  - 键：按 `colortable` 解析出真实颜色；`Order=1 / 2 / 3 / 1.5(芳香)` 分别画成单键、双键、三键、实线+虚线。
  - 节点：显示编号（红色）、原子符号（碳不显示）、可选节点圆点。
  - 坐标系与 CDXML 一致（**y 轴向下**），与 ChemDraw 里看到的方向一致。
  - **点击键即可选中**，`Shift/Ctrl` 多选；选中/悬停与右侧列表双向联动。
- **右侧面板**
  - 文件信息：节点数、键数、已上色数量、颜色表长度、元素统计。
  - 颜色：取色器 / 十六进制输入 / 快捷色板，一键「应用到选中键」或「恢复默认色」。
  - **导入 / 导出 CSV 颜色表**（详见下一节）。
  - 键列表：按编号或原子对搜索、只看已上色、全选 / 清空。
  - 显示：节点编号、节点圆点、元素符号开关，线宽调节。
- **撤销 / 重做**（`Ctrl+Z` / `Ctrl+Y`）、**导出**（`Ctrl+S`，文件名 `原名-colored.cdxml`）。
- **修复索引**（`color` 属性越界时钳制回表内）、**压缩颜色表**（合并重复颜色并重写索引）。

## CSV 颜色表

每行描述一条键：`节点1,节点2,颜色`（顺序无所谓），示例见 `examples/sample-bonds.csv`。

```csv
# 节点1,节点2,颜色
3,4,#ff0000
4,5,blue
5,6,rgb(0,160,255)
6,7,1 0 0
```

- 颜色写法：`#ff0000`、`ff0000`、`#f00`、`rgb(255,0,0)`、颜色名（red / blue / purple …）、或同一行再带 3 个数字的 RGB（0~1 或 0~255）。
- 分隔符：逗号 / 分号 / 空格 / 制表符；`#` 或 `//` 开头是注释行；首行表头会被忽略。
- 匹配按原子对进行（`n1-n2` 与 `n2-n1` 等价），同一对原子之间的所有键一起上色；文件里找不到的原子对会提示出来。
- 导入时**相同颜色会复用 `colortable` 里已有的条目**（不重复追加）；「导出 CSV」会把当前每条键的实际颜色导出，方便改完再导回。

## 与 xml.py 的对应关系

| xml.py | 本项目 |
| --- | --- |
| `Node(nid, x, y)` | `src/core/cdxml.ts` → `CdxNode` |
| `Edge(eid, B, E, color)`，`color = 属性值 - 2` | `CdxBond.colorIndex / colorValue` |
| `Tool.get_color(idx)` | `CdxDocument.resolveColor()` |
| `Tool.set_color((n1,n2), (r,g,b))` | `CdxDocument.setBondColor()`（CSV 导入用 `applyColorPairs`） |
| `Tool.show()`（plt 画线 + 红色编号） | `src/components/ViewerCanvas.vue` |
| `Tool.save(path)` | `CdxDocument.serialize()` + 浏览器下载 |

> 坐标：`xml.py` 里 `-float(y)` 是为了适配 matplotlib（y 轴向上），
> 而 CDXML 本身的 y 轴是**向下**的，所以网页版直接用原值，否则图会上下颠倒。
> 双键间距取键长的 ~10%（上限 1.9pt），比 ChemDraw 默认的 18% 略窄一些。

写入逻辑与 `xml.py` 完全一致：

1. 在 `colortable` 末尾追加 `<color r g b/>`，其编号 = **现有颜色数 + 2**；
2. 把目标键的 `color` 属性设为该编号；
3. 匹配以原子对 `(B,E)` / `(E,B)` 为单位 —— 同一对原子之间的所有键会一起变色。

因此导出的文件可以直接再喂给 pywfn（`xmlShow` / `xmlEdit`）继续处理。
额外的「修复索引」按钮会把越界的 `color` 属性钳制回 `colortable` 范围内。

## 目录

```
src/
  core/cdxml.ts     CDXML 解析、颜色解析、写色（对应 xml.py）
  core/geometry.ts  键的绘制线段（单/双/三/芳香）、快捷色板
  core/csv.ts       「节点1,节点2,颜色」CSV 解析（颜色写法容错）
  core/sample.ts    内置示例分子
  core/notify.ts    统一的 ElMessage 封装
  store.ts          全局状态：文件、选中键、颜色、撤销栈、CSV 导入导出
  components/ViewerCanvas.vue  左侧 SVG 预览（平移/缩放/点选）
  components/BondPanel.vue     右侧颜色与键列表面板
  App.vue           顶栏、拖拽打开、整体布局
examples/sample-bonds.csv  示例 CSV
scripts/make-single.mjs  构建后拷贝出 ColorXml.html
vite.config.ts     构建时启用 vite-plugin-singlefile（内联全部资源）
```
