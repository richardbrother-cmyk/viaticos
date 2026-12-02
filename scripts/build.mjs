// Genera en dist/ los tres archivos que se suben a Apps Script:
//   index.html       la app completa (React + estilos) en un solo archivo
//   Code.js          el servidor
//   appsscript.json  el manifiesto del proyecto
import { build as vite } from "vite"
import { build as esbuild } from "esbuild"
import { rm, mkdir, copyFile, stat } from "node:fs/promises"

await rm("dist", { recursive: true, force: true })
await mkdir("dist", { recursive: true })

await vite({ logLevel: "warn" })

await esbuild({
  entryPoints: ["server/gas/main.ts"],
  bundle: true,
  format: "iife",
  globalName: "App",
  target: "es2020",
  outfile: "dist/Code.js",
  banner: { js: "// Generado por `npm run build` a partir de server/. No editar aquí: los cambios se pierden.\n" },
  // Apps Script solo ve las funciones declaradas en el nivel superior del archivo
  footer: { js: [
    "function doGet(e) { return App.doGet(e) }",
    "function api(json) { return App.api(json) }",
    "function setup() { return App.setup() }",
    "function recordatorios() { return App.recordatorios() }",
    "function activarRecordatorios() { return App.activarRecordatorios() }",
  ].join("\n") + "\n" },
})

await copyFile("appsscript.json", "dist/appsscript.json")

for (const f of ["index.html", "Code.js", "appsscript.json"]) {
  const { size } = await stat("dist/" + f)
  console.log(`dist/${f}`.padEnd(24), (size / 1024).toFixed(0).padStart(6), "KB")
}
