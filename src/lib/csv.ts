// Lectura y escritura de CSV compatibles con Excel.

/** Una celda entre comillas, con las comillas internas duplicadas. */
const celda = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`

/** Arma el texto CSV. `comoTexto` marca columnas (por índice) que Excel debe tratar como texto. */
export function aCSV(filas: unknown[][], comoTexto: number[] = []): string {
  return filas.map((f, n) => f.map((v, j) => {
    const s = String(v ?? "")
    // ="0123" evita que Excel quite ceros a la izquierda o pase una CLABE a notación científica
    return n > 0 && comoTexto.includes(j) && s ? `"=""${s.replace(/"/g, '""')}"""` : celda(s)
  }).join(",")).join("\r\n")
}

export function descargarCSV(nombre: string, texto: string) {
  const a = document.createElement("a")
  a.href = URL.createObjectURL(new Blob(["﻿" + texto], { type: "text/csv;charset=utf-8" }))
  a.download = nombre
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}

/** Lee el archivo como texto: UTF-8 si lo es; si no, la codificación de Excel en Windows. */
export async function leerTexto(archivo: File): Promise<string> {
  const bytes = await archivo.arrayBuffer()
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes) }
  catch { return new TextDecoder("windows-1252").decode(bytes) }
}

/** Convierte el texto en filas de celdas. Detecta si el separador es coma, punto y coma o tabulador. */
export function leerCSV(texto: string): string[][] {
  const t = texto.replace(/^﻿/, "")
  const primera = t.split(/\r?\n/, 1)[0] || ""
  const sep = [",", ";", "\t"].map(s => [s, primera.split(s).length] as const).sort((a, b) => b[1] - a[1])[0][0]
  const filas: string[][] = []
  let fila: string[] = [], cur = "", enComillas = false
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]
    if (enComillas) {
      if (ch === '"') { if (t[i + 1] === '"') { cur += '"'; i++ } else enComillas = false }
      else cur += ch
    } else if (ch === '"') enComillas = true
    else if (ch === sep) { fila.push(cur); cur = "" }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && t[i + 1] === "\n") i++
      fila.push(cur); cur = ""; filas.push(fila); fila = []
    } else cur += ch
  }
  if (cur !== "" || fila.length) { fila.push(cur); filas.push(fila) }
  // ="texto" es como Excel guarda una celda forzada a texto
  return filas.map(f => f.map(c => c.trim().replace(/^="?(.*?)"?$/, "$1").trim())).filter(f => f.some(c => c !== ""))
}

/** Encabezado a nombre de columna: minúsculas, sin acentos y con guion bajo. */
export const normalizarEncabezado = (h: string) =>
  h.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")
