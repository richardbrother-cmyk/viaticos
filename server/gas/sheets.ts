// Almacén sobre Google Sheets: una hoja por tabla, encabezados en la fila 1.
// Cada tabla se lee completa una vez por ejecución y se mantiene en memoria;
// las escrituras van a la hoja y a esa copia.

import type { Store } from "../core/platform"
import { SCHEMA, leerCelda, escribirCelda, type Row } from "../core/schema"

declare const SpreadsheetApp: any

interface Tabla { hoja: any; cols: string[]; filas: Row[]; /** número de fila en la hoja de cada registro */ nums: number[] }

export class SheetsStore implements Store {
  private tablas: Record<string, Tabla> = {}
  constructor(private libro: any) {}

  /** Crea la hoja si falta y le agrega las columnas del esquema que no tenga. */
  preparar(tabla: string): any {
    let hoja = this.libro.getSheetByName(tabla)
    const esperadas = Object.keys(SCHEMA[tabla]?.cols || {})
    if (!hoja) {
      hoja = this.libro.insertSheet(tabla)
      // Una hoja nueva trae 26 columnas: si la tabla tiene más, se agregan antes de escribir los encabezados
      if (hoja.getMaxColumns() < esperadas.length) hoja.insertColumnsAfter(hoja.getMaxColumns(), esperadas.length - hoja.getMaxColumns())
      if (hoja.getMaxColumns() > esperadas.length + 2) hoja.deleteColumns(esperadas.length + 3, hoja.getMaxColumns() - esperadas.length - 2)
      hoja.getRange(1, 1, hoja.getMaxRows(), hoja.getMaxColumns()).setNumberFormat("@")
      hoja.getRange(1, 1, 1, esperadas.length).setValues([esperadas]).setFontWeight("bold")
      hoja.setFrozenRows(1)
    }
    return hoja
  }

  private cargar(tabla: string): Tabla {
    if (this.tablas[tabla]) return this.tablas[tabla]
    const hoja = this.preparar(tabla)
    const valores: any[][] = hoja.getDataRange().getValues()
    let cols = (valores[0] || []).map((h: any) => String(h).trim())
    while (cols.length && !cols[cols.length - 1]) cols.pop()
    const t: Tabla = { hoja, cols, filas: [], nums: [] }
    this.tablas[tabla] = t
    this.asegurarColumnas(t, Object.keys(SCHEMA[tabla]?.cols || {}))
    for (let i = 1; i < valores.length; i++) {
      const v = valores[i]
      if (v.every(x => x === "" || x === null)) continue // fila en blanco
      const fila: Row = {}
      t.cols.forEach((col, j) => { if (col) fila[col] = leerCelda(tabla, col, v[j]) })
      t.filas.push(fila); t.nums.push(i + 1)
    }
    return t
  }

  private asegurarColumnas(t: Tabla, nombres: string[]) {
    const faltan = nombres.filter(n => n && !t.cols.includes(n))
    if (!faltan.length) return
    const desde = t.cols.length + 1
    if (desde + faltan.length - 1 > t.hoja.getMaxColumns()) t.hoja.insertColumnsAfter(t.hoja.getMaxColumns(), desde + faltan.length - 1 - t.hoja.getMaxColumns())
    t.hoja.getRange(1, desde, t.hoja.getMaxRows(), faltan.length).setNumberFormat("@")
    t.hoja.getRange(1, desde, 1, faltan.length).setValues([faltan]).setFontWeight("bold")
    t.cols.push(...faltan)
  }

  private aCeldas(t: Tabla, fila: Row): string[] { return t.cols.map(col => (col ? escribirCelda(fila[col]) : "")) }

  rows(tabla: string): Row[] { return this.cargar(tabla).filas }

  insert(tabla: string, filas: Row[]): void {
    if (!filas.length) return
    const t = this.cargar(tabla)
    this.asegurarColumnas(t, Array.from(new Set(filas.flatMap(f => Object.keys(f)))))
    const desde = Math.max(t.hoja.getLastRow(), 1) + 1
    const hasta = desde + filas.length - 1
    if (hasta > t.hoja.getMaxRows()) t.hoja.insertRowsAfter(t.hoja.getMaxRows(), hasta - t.hoja.getMaxRows())
    t.hoja.getRange(desde, 1, filas.length, t.cols.length).setNumberFormat("@").setValues(filas.map(f => this.aCeldas(t, f)))
    filas.forEach((f, i) => { t.filas.push(this.normalizar(tabla, t, f)); t.nums.push(desde + i) })
  }

  update(tabla: string, cambios: { idx: number; fila: Row }[]): void {
    if (!cambios.length) return
    const t = this.cargar(tabla)
    this.asegurarColumnas(t, Array.from(new Set(cambios.flatMap(c => Object.keys(c.fila)))))
    for (const c of cambios) {
      t.hoja.getRange(t.nums[c.idx], 1, 1, t.cols.length).setNumberFormat("@").setValues([this.aCeldas(t, c.fila)])
      t.filas[c.idx] = this.normalizar(tabla, t, c.fila)
    }
  }

  remove(tabla: string, idxs: number[]): void {
    const t = this.cargar(tabla)
    const orden = Array.from(new Set(idxs)).sort((a, b) => b - a)
    for (const idx of orden) {
      const num = t.nums[idx]
      t.hoja.deleteRow(num)
      t.filas.splice(idx, 1); t.nums.splice(idx, 1)
      for (let i = 0; i < t.nums.length; i++) if (t.nums[i] > num) t.nums[i]--
    }
  }

  /** Deja la fila en memoria igual que si se hubiera leído de la hoja. */
  private normalizar(tabla: string, t: Tabla, fila: Row): Row {
    const r: Row = {}
    t.cols.forEach(col => { if (col) r[col] = leerCelda(tabla, col, escribirCelda(fila[col])) })
    return r
  }
}
