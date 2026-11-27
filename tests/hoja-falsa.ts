// Imitación mínima de una hoja de Google Sheets para probar SheetsStore sin Google.
export class HojaFalsa {
  celdas: any[][] = []
  maxFilas = 5
  maxCols = 26
  constructor(public nombre: string) {}
  getMaxRows() { return this.maxFilas }
  getMaxColumns() { return this.maxCols }
  getLastRow() { for (let i = this.celdas.length; i > 0; i--) if ((this.celdas[i - 1] || []).some(v => v !== "" && v != null)) return i; return 0 }
  insertRowsAfter(_d: number, n: number) { this.maxFilas += n }
  insertColumnsAfter(_d: number, n: number) { this.maxCols += n }
  deleteColumns() {}
  setFrozenRows() {}
  deleteRow(n: number) { this.celdas.splice(n - 1, 1); this.maxFilas-- }
  getDataRange() {
    const filas = this.getLastRow(), cols = Math.max(1, ...this.celdas.map(f => (f || []).length))
    return { getValues: () => Array.from({ length: Math.max(filas, 1) }, (_, i) => Array.from({ length: cols }, (_, j) => this.celdas[i]?.[j] ?? "")) }
  }
  getRange(fila: number, col: number, nf = 1, nc = 1) {
    if (fila + nf - 1 > this.maxFilas || col + nc - 1 > this.maxCols) throw new Error("Rango fuera de la hoja")
    const r = {
      setNumberFormat: () => r,
      setFontWeight: () => r,
      setValues: (m: any[][]) => {
        if (m.length !== nf || m.some(f => f.length !== nc)) throw new Error("Las dimensiones no coinciden con el rango")
        m.forEach((f, i) => f.forEach((v, j) => { (this.celdas[fila - 1 + i] ||= [])[col - 1 + j] = v }))
        return r
      },
    }
    return r
  }
}

export class LibroFalso {
  hojas: Record<string, HojaFalsa> = {}
  getSheetByName(n: string) { return this.hojas[n] || null }
  insertSheet(n: string) { return (this.hojas[n] = new HojaFalsa(n)) }
  getSheets() { return Object.values(this.hojas) }
  deleteSheet(h: HojaFalsa) { delete this.hojas[h.nombre] }
  getId() { return "libro-1" }
  getUrl() { return "https://docs.google.com/spreadsheets/d/libro-1" }
}
