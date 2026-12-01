"use client"
import { useRef, useState } from "react"
import { Upload, FileSpreadsheet, CheckCircle2, AlertTriangle } from "lucide-react"
import { Dialog } from "@/components/ui/Dialog"
import { aCSV, descargarCSV, leerCSV, leerTexto, normalizarEncabezado } from "@/lib/csv"
import type { ResultadoImportacion } from "@/lib/api"

const PREFIJO_EJEMPLO = "EJEMPLO"

export interface DefinicionCarga {
  titulo: string
  /** Sustantivo en singular y plural para los mensajes: ["usuario", "usuarios"] */
  que: [string, string]
  columnas: readonly string[]
  obligatorias: string[]
  /** Columnas que Excel debe conservar como texto */
  comoTexto: string[]
  /** Otras formas de titular una columna */
  alias?: Record<string, string>
  /** Encabezado y filas de ejemplo; el número de empleado de los ejemplos empieza con EJEMPLO */
  layout: string[][]
  nombreLayout: string
  ayuda: [string, string][]
  nota: string
  importar: (filas: Record<string, string>[], aplicar: boolean) => Promise<ResultadoImportacion>
}

/**
 * Ventana de carga masiva desde CSV: descarga el layout, revisa el archivo completo en el
 * servidor y solo deja cargar si no hay ningún problema.
 */
export function CargaCSV({ def, open, onClose, onListo }: { def: DefinicionCarga; open: boolean; onClose: () => void; onListo: (r: ResultadoImportacion) => void }) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [archivo, setArchivo] = useState("")
  const [filas, setFilas] = useState<Record<string, string>[]>([])
  const [revision, setRevision] = useState<ResultadoImportacion | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [uno, varios] = def.que
  const idxTexto = def.comoTexto.map(c => def.columnas.indexOf(c))

  const limpiar = () => { setArchivo(""); setFilas([]); setRevision(null); setError(null); if (fileRef.current) fileRef.current.value = "" }
  const cerrar = () => { if (!ocupado) { limpiar(); onClose() } }

  const elegir = async (f: File | undefined) => {
    if (!f) return
    limpiar(); setArchivo(f.name); setOcupado(true)
    try {
      if (/\.xlsx?$/i.test(f.name)) throw new Error('Ese archivo es de Excel. Guárdalo como "CSV UTF-8 (delimitado por comas)" y súbelo de nuevo.')
      const tabla = leerCSV(await leerTexto(f))
      if (tabla.length < 2) throw new Error("El archivo no trae filas de datos")
      const encabezados = tabla[0].map(normalizarEncabezado).map(h => def.alias?.[h] || h)
      const faltan = def.obligatorias.filter(c => !encabezados.includes(c))
      if (faltan.length) throw new Error(`Al archivo le faltan las columnas: ${faltan.join(", ")}. Usa el layout tal como se descarga.`)
      const leidas = tabla.slice(1)
        .map(f => Object.fromEntries(encabezados.map((h, j) => [h, f[j] ?? ""]).filter(([h]) => def.columnas.includes(h))) as Record<string, string>)
        .filter(f => !String(f.numero_empleado || "").toUpperCase().startsWith(PREFIJO_EJEMPLO)) // las filas de ejemplo del layout no se cargan
      if (!leidas.length) throw new Error("El archivo solo trae las filas de ejemplo: sustitúyelas por los datos reales")
      setFilas(leidas)
      setRevision(await def.importar(leidas, false))
    } catch (e) { setError((e as Error).message) }
    setOcupado(false)
  }

  const cargar = async () => {
    if (!revision?.ok || ocupado) return
    setOcupado(true)
    try {
      const r = await def.importar(filas, true)
      if (r.aplicado) { limpiar(); onListo(r) } else setRevision(r)
    } catch (e) { setError((e as Error).message) }
    setOcupado(false)
  }

  return (
    <Dialog open={open} onClose={cerrar} size="lg" dismissible={!ocupado} title={def.titulo}
      description="Sube un archivo CSV con un registro por fila. Primero se revisa completo; no se guarda nada si alguna fila tiene un error."
      footer={<>
        <button className="btn ghost" onClick={cerrar} disabled={ocupado}>Cerrar</button>
        <button className="btn primary" onClick={cargar} disabled={!revision?.ok || ocupado}>
          {ocupado && revision?.ok ? "Cargando…" : revision?.ok ? `Cargar ${revision.total} ${revision.total === 1 ? uno : varios}` : "Cargar"}
        </button>
      </>}>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn" onClick={() => descargarCSV(def.nombreLayout, aCSV(def.layout, idxTexto))}>
            <FileSpreadsheet size={15} strokeWidth={2}/> Descargar layout
          </button>
          <button className="btn primary" onClick={() => fileRef.current?.click()} disabled={ocupado}>
            <Upload size={15} strokeWidth={2}/> {archivo ? "Elegir otro archivo" : "Elegir archivo CSV"}
          </button>
          <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={e => elegir(e.target.files?.[0])}/>
        </div>

        {ocupado && !revision && <div style={{ fontSize: 13, color: "var(--text-2)" }}>Revisando {archivo}…</div>}

        {error && <div className="notice danger" role="alert"><AlertTriangle size={16} strokeWidth={2}/><div>{error}</div></div>}

        {revision?.ok && (
          <div className="notice" role="status" style={{ background: "var(--success-soft)", color: "var(--success)" }}>
            <CheckCircle2 size={16} strokeWidth={2}/>
            <div>
              <b>{archivo} está listo para cargarse.</b> {revision.nuevos} {revision.nuevos === 1 ? `${uno} nuevo` : `${varios} nuevos`}
              {revision.actualizados > 0 && <> y {revision.actualizados} que ya {revision.actualizados === 1 ? "existe y se actualizará" : "existen y se actualizarán"}</>}.
            </div>
          </div>
        )}

        {revision && !revision.ok && (
          <div>
            <div className="notice danger" role="alert" style={{ marginBottom: 8 }}>
              <AlertTriangle size={16} strokeWidth={2}/>
              <div><b>No se cargó nada.</b> {revision.errores.length} {revision.errores.length === 1 ? "problema" : "problemas"} en {archivo}. Corrígelos en el archivo y vuelve a elegirlo.</div>
            </div>
            <div style={{ maxHeight: 220, overflowY: "auto", border: "1px solid var(--border)", borderRadius: 10 }}>
              <table className="t" style={{ fontSize: 12.5 }}>
                <thead><tr><th style={{ width: 70 }}>Fila</th><th>Problema</th></tr></thead>
                <tbody>{revision.errores.map((e, i) => <tr key={i}><td className="mono">{e.fila}</td><td>{e.mensaje}</td></tr>)}</tbody>
              </table>
            </div>
          </div>
        )}

        {!revision && !error && !ocupado && (
          <details open style={{ fontSize: 13 }}>
            <summary style={{ cursor: "pointer", fontWeight: 600, marginBottom: 8 }}>Columnas del layout</summary>
            <dl style={{ display: "grid", gridTemplateColumns: "minmax(150px, auto) 1fr", gap: "6px 14px", margin: 0 }}>
              {def.ayuda.map(([c, t]) => [
                <dt key={c} className="mono" style={{ fontSize: 12, color: "var(--text)" }}>{c}</dt>,
                <dd key={c + "d"} style={{ margin: 0, color: "var(--text-2)" }}>{t}</dd>,
              ])}
            </dl>
            <p style={{ color: "var(--text-3)", margin: "12px 0 0" }}>{def.nota}</p>
          </details>
        )}
      </div>
    </Dialog>
  )
}
