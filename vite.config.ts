import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import { viteSingleFile } from "vite-plugin-singlefile"
import { fileURLToPath } from "node:url"

const ruta = (p: string) => fileURLToPath(new URL(p, import.meta.url))

// `vite` (desarrollo) y `VITE_DEMO=1 vite build` usan el servidor simulado en el navegador.
// `vite build` normal genera un único index.html listo para Apps Script.
export default defineConfig(({ command }) => ({
  plugins: [react(), viteSingleFile()],
  resolve: {
    alias: [
      { find: "next/navigation", replacement: ruta("./src/shims/navigation.tsx") },
      { find: "next/link", replacement: ruta("./src/shims/link.tsx") },
      { find: "@", replacement: ruta("./src") },
    ],
  },
  define: { __DEMO__: JSON.stringify(command === "serve" || process.env.VITE_DEMO === "1") },
  build: {
    outDir: process.env.VITE_DEMO === "1" ? "dist-demo" : "dist", emptyOutDir: false, chunkSizeWarningLimit: 3000,
    // jsPDF trae, para funciones que la app no usa (HTML y SVG a PDF), tres bibliotecas que
    // casi duplicarían el tamaño del archivo. Se dejan fuera: nunca llegan a cargarse.
    rollupOptions: { external: ["html2canvas", "dompurify", "canvg"] },
  },
  test: { include: ["tests/**/*.test.ts"] },
}))
