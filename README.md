# ColorXml · CDXML 键颜色编辑器

把 `pywfn/tools/xml.py`（用 matplotlib 显示 CDXML 并给键上色）改造成网页版：
**左侧预览分子结构并显示节点编号，右侧查看 / 设置每条键的颜色，最后导出 CDXML。**

整个程序就是 **一个 `index.html`**：原生 HTML + CSS + JavaScript，**没有 Vue、没有 Element Plus、没有 npm / 构建步骤**，
双击即可打开，断网也能用。

## 使用

1. 双击 `index.html`（或拖到浏览器窗口），默认载入一个示例苯环。
2. 点「打开 CDXML」或直接把 `.cdxml` / `.xml` **拖进窗口**。
3. 在左侧点键（`Shift` / `Ctrl` 多选）或用右侧「键列表」，选颜色后「应用到选中键」。
4. 「导出 CDXML」得到 `原名-colored.cdxml`，可继续用 pywfn 的 `xmlShow` / `xmlEdit` 处理。

## 功能

- **打开**：文件按钮、拖拽窗口、`Ctrl+O`；拖入 `.csv` 则给当前文件的键批量上色。
- **左侧预览**（SVG）：拖拽平移、滚轮以光标为中心缩放、适应窗口、线宽可调。
  - 键：按 `colortable` 解析真实颜色；`Order = 1 / 2 / 3 / 1.5(芳香)` → 单键 / 双键 / 三键 / 实线+虚线。
  - 节点：显示编号（红色，带白色描边）、元素符号（碳不显示）、可选节点圆点。
  - 坐标系与 CDXML 一致（**y 轴向下**），和 ChemDraw 里看到的方向相同。
- **右侧面板**
  - 文件信息：节点数、键数、已上色数量、颜色表长度、元素统计。
  - 颜色：取色器 / 十六进制输入 / 12 色快捷色板；「应用到选中键」「恢复默认色」。
  - 键列表：按编号或原子对搜索、只看已上色、全选 / 清空。
  - 显示：节点编号、节点圆点、元素符号开关，线宽滑块。
  - 工具：**修复索引**（`color` 越界钳制回表内）、**压缩颜色表**（合并重复颜色并重写索引）。
- **撤销 / 重做**（`Ctrl+Z` / `Ctrl+Y`）、**导出**（`Ctrl+S`）、`Esc` 清空选择。
- **CSV 导入 / 导出**（见下）。

## CSV 颜色表

每行一条键：`节点1,节点2,颜色`（原子对顺序无所谓），示例见 `examples/sample-bonds.csv`。

```csv
# 节点1,节点2,颜色
3,4,#ff0000
4,5,blue
5,6,rgb(0,160,255)
6,7,1 0 0
```

- 颜色写法：`#ff0000`、`ff0000`、`#f00`、`rgb()` / `rgba()`、颜色名（red / blue / purple …），
  或同一行再带 3 个数字的 RGB（0~1 或 0~255）。
- 分隔符：逗号 / 分号 / 空格 / 制表符；`#` 与 `//` 开头是注释行；首行表头会被忽略。
- 按原子对匹配（`n1-n2` ≡ `n2-n1`），同一对原子之间的键一起上色；文件里找不到的原子对会提示出来。
- 导入时**相同颜色复用 `colortable` 已有条目**，新颜色才追加；「导出 CSV」按每条键的实际颜色导出，可改完再导回。

## 与 xml.py 的对应关系

| xml.py | 本项目（`index.html`） |
| --- | --- |
| `Node(nid, x, y)` | `CdxDocument.prototype.snapshot()` → `nodes` |
| `Edge(eid, B, E, color)`，`color = 属性值 - 2` | `bonds[].colorValue / colorIndex` |
| `Tool.get_color(idx)` | `resolveColor()` |
| `Tool.set_color((n1,n2), (r,g,b))` | `setBondColor()`（CSV 导入用 `applyColorPairs`） |
| `Tool.show()`（plt 画线 + 红色编号） | `<svg>` 渲染（`renderSvg()`） |
| `Tool.save(path)` | `serialize()` + 浏览器下载 |

写入逻辑与 `xml.py` 一致：

1. 在 `colortable` 末尾追加 `<color r g b/>`，其编号 = **现有颜色数 + 2**；
2. 把目标键的 `color` 属性设为该编号；
3. 匹配以原子对 `(B,E)` / `(E,B)` 为单位 —— 同一对原子之间的所有键会一起变色。

> 坐标：`xml.py` 里的 `-float(y)` 是为了适配 matplotlib（y 轴向上）；
> CDXML 本身的 y 轴是**向下**的，所以网页版直接用原值，否则图会上下颠倒。

## 文件结构

```
index.html                  全部代码（HTML + CSS + JS，约 60 KB，零依赖）
examples/sample-bonds.csv   示例颜色表，可直接拖进网页
README.md
```

`index.html` 内的 JS 分 8 段，按顺序阅读即可：

1. CDXML 核心（解析 / 颜色 / 写色，对应 `xml.py`）
2. 绘图几何（单/双/三/芳香键的线段）
3. CSV 解析（颜色写法容错）
4. 内置示例分子
5. 状态与操作（打开、撤销、上色、导入导出）
6. 渲染（SVG、键列表、面板）
7. 交互（平移 / 缩放 / 点选 / 拖拽 / 快捷键）
8. 启动
