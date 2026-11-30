// 把 vite-plugin-singlefile 产出的 dist/index.html 复制成根目录下可双击的 ColorXml.html
import { copyFileSync, statSync } from "node:fs";
import { resolve } from "node:path";

const src = resolve("dist/index.html");
const dst = resolve("ColorXml.html");
copyFileSync(src, dst);
const kb = (statSync(dst).size / 1024).toFixed(0);
console.log(`\n单文件网页已生成: ColorXml.html (${kb} KB) —— 双击即可在浏览器中打开`);
