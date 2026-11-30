import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { viteSingleFile } from "vite-plugin-singlefile";

// https://vite.dev/config/
// `npm run build` 会把 JS/CSS 全部内联进 dist/index.html，
// 得到一个可以直接双击（file://）打开的单文件网页。
export default defineConfig(({ command }) => ({
  plugins: [vue(), command === "build" && viteSingleFile()],
  base: "./",
  server: {
    port: 5273,
  },
  build: {
    outDir: "dist",
    assetsInlineLimit: 100 * 1024 * 1024,
    cssCodeSplit: false,
    chunkSizeWarningLimit: 4000,
  },
}));
