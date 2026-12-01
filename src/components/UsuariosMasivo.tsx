"use client"
import { useRef, useState } from "react"
import { Download, Upload, FileSpreadsheet, CheckCircle2, AlertTriangle } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { Dialog } from "@/components/ui/Dialog"
import { aCSV, descargarCSV, leerCSV, leerTexto, normalizarEncabezado } from "@/lib/csv"
import { importarUsuarios, type ResultadoImportacion } from "@/lib/api"
import { COLUMNAS_USUARIOS } from "../../server/core/importar"

const COLUMNAS: readonly string[] = COLUMNAS_USUARIOS
// Columnas que Excel debe conservar como texto: números de empleado y CLABE
const COMO_TEXTO = ["numero_empleado", "gerente_numero_empleado", "administrado_por_numero_empleado", "clabe"].map(c => COLUMNAS.indexOf(c))
const PREFIJO_EJEMPLO = "EJEMPLO"

// Otras formas comunes de titular las columnas, por si el archivo no viene del layout
const ALIAS: Record<string, string> = {
  numero_de_empleado: "numero_empleado", no_empleado: "numero_empleado", num_empleado: "numero_empleado", no_de_empleado: "numero_empleado", empleado: "numero_empleado",
  nombre_completo: "nombre", email: "correo", correo_electronico: "correo",
  centro_id: "centro", centro_de_beneficio: "centro", division_sap: "division",
  gerente: "gerente_numero_empleado", gerente_no_empleado: "gerente_numero_empleado", gerente_numero_de_empleado: "gerente_numero_empleado",
  administrado_por: "administrado_por_numero_empleado", administrado_por_numero_de_empleado: "administrado_por_numero_empleado",
  polizas: "acceso_polizas", acceso_a_polizas: "acceso_polizas",
}

const LAYOUT: string[][] = [
  [...COLUMNAS],
  ["EJEMPLO-1", "María Gerente Ejemplo", "maria.gerente@zapata.com.mx", "gerente", "CB-100", "4105", "", "", "012180001234567895", "BBVA", "no", "si"],
  ["EJEMPLO-2", "Juan Vendedor Ejemplo", "juan.vendedor@zapata.com.mx", "usuario", "CB-100", "4105", "EJEMPLO-1", "", "", "", "no", "si"],
  ["EJEMPLO-3", "Pedro Chofer Sin Correo", "", "usuario", "CB-100", "4105", "EJEMPLO-1", "EJEMPLO-2", "", "", "no", "si"],
]

const AYUDA: [string, string][] = [
  ["numero_empleado", "Obligatorio. Identifica a la persona: si ya existe, la fila la actualiza; si no, la crea."],
  ["nombre", "Obligatorio. Nombre completo."],
  ["correo", "Su cuenta de Google de la empresa. Vacío solo si otra persona administra sus viáticos."],
  ["rol", "usuario, gerente, tesoreria, contador o admin. Vacío = usuario."],
  ["centro", "Obligatorio. Clave de un centro de beneficio que ya exista."],
  ["division", "Código de división. Opcional."],
  ["gerente_numero_empleado", "Número de empleado de su gerente directo. Puede venir en el mismo archivo."],
  ["administrado_por_numero_empleado", "Solo para quien no tiene correo: número de empleado de quien captura sus viáticos."],
  ["clabe", "18 dígitos, con la columna en formato Texto. Opcional."],
  ["banco", "Opcional."],
  ["acceso_polizas", "si o no. Vacío = no."],
  ["activo", "si o no. Vacío = si. Con \"no\" la persona deja de poder entrar."],
]

/** Exporta a CSV todos los usuarios, con las mismas columnas del layout de carga. */
export async function exportarUsuarios(): Promise<number> {
  const { data } = await createClient().from("usuarios").select("*").order("nombre")
  const us = data || []
  const numero = (id: string | null) => us.find((u: any) => u.id === id)?.numero_empleado || ""
  const filas = us.map((u: any) => [
    u.numero_empleado || "", u.nombre || "", u.correo || "", u.rol || "", u.centro_id || "", u.division || "",
    numero(u.gerente_id), numero(u.administrado_por), u.clabe || "", u.banco || "",
    u.acceso_polizas === true ? "si" : "no", u.activo === false ? "no" : "si",
  ])
  descargarCSV(`usuarios_${new Date().toISOString().slice(0, 10)}.csv`, aCSV([[...COLUMNAS], ...filas], COMO_TEXTO))
  return filas.length
}

export function CargaMasivaUsuarios({ open, onClose, onListo }: { open: boolean; onClose: () => void; onListo: (r: ResultadoImportacion) => void }) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [archivo, setArchivo] = useState("")
  const [filas, setFilas] = useState<Record<string, string>[]>([])
  const [revision, setRevision] = useState<ResultadoImportacion | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const limpiar = () => { setArchivo(""); setFilas([]); setRevision(null); setError(null); if (fileRef.current) fileRef.current.value = "" }
  const cerrar = () => { if (!ocupado) { limpiar(); onClose() } }

  const elegir = async (f: File | undefined) => {
    if (!f) return
    limpiar(); setArchivo(f.name); setOcupado(true)
    try {
      if (/\.xlsx?$/i.test(f.name)) throw new Error('Ese archivo es de Excel. Guárdalo como "CSV UTF-8 (delimitado por comas)" y súbelo de nuevo.')
      const tabla = leerCSV(await leerTexto(f))
      if (tabla.length < 2) throw new Error("El archivo no trae filas de usuarios")
      const encabezados = tabla[0].map(normalizarEncabezado).map(h => ALIAS[h] || h)
      const faltan = ["numero_empleado", "nombre"].filter(c => !encabezados.includes(c))
      if (faltan.length) throw new Error(`Al archivo le faltan las columnas: ${faltan.join(", ")}. Usa el layout tal como se descarga.`)
      const leidas = tabla.slice(1)
        .map(f => Object.fromEntries(encabezados.map((h, j) => [h, f[j] ?? ""]).filter(([h]) => COLUMNAS.includes(h))) as Record<string, string>)
        .filter(f => !String(f.numero_empleado || "").toUpperCase().startsWith(PREFIJO_EJEMPLO)) // las filas de ejemplo del layout no se cargan
      if (!leidas.length) throw new Error("El archivo solo trae las filas de ejemplo: sustitúyelas por los usuarios reales")
      setFilas(leidas)
      setRevision(await importarUsuarios(leidas, false))
    } catch (e) { setError((e as Error).message) }
    setOcupado(false)
  }

  const cargar = async () => {
    if (!revision?.ok || ocupado) return
    setOcupado(true)
    try {
      const r = await importarUsuarios(filas, true)
      if (r.aplicado) { limpiar(); onListo(r) } else setRevision(r)
    } catch (e) { setError((e as Error).message) }
    setOcupado(false)
  }

  return (
    <Dialog open={open} onClose={cerrar} size="lg" dismissible={!ocupado} title="Carga masiva de usuarios"
      description="Sube un archivo CSV con una persona por fila. Primero se revisa completo; no se guarda nada si alguna fila tiene un error."
      footer={<>
        <button className="btn ghost" onClick={cerrar} disabled={ocupado}>Cerrar</button>
        <button className="btn primary" onClick={cargar} disabled={!revision?.ok || ocupado}>
          {ocupado && revision?.ok ? "Cargando…" : revision?.ok ? `Cargar ${revision.total} ${revision.total === 1 ? "usuario" : "usuarios"}` : "Cargar"}
        </button>
      </>}>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn" onClick={() => descargarCSV("layout_usuarios.csv", aCSV(LAYOUT, COMO_TEXTO))}>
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
            <div><b>{archivo} está listo para cargarse.</b> {revision.nuevos} {revision.nuevos === 1 ? "usuario nuevo" : "usuarios nuevos"} y {revision.actualizados} que ya {revision.actualizados === 1 ? "existe y se actualizará" : "existen y se actualizarán"}.</div>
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
              {AYUDA.map(([c, t]) => [
                <dt key={c} className="mono" style={{ fontSize: 12, color: "var(--text)" }}>{c}</dt>,
                <dd key={c + "d"} style={{ margin: 0, color: "var(--text-2)" }}>{t}</dd>,
              ])}
            </dl>
            <p style={{ color: "var(--text-3)", margin: "12px 0 0" }}>
              El layout trae tres filas de ejemplo (número EJEMPLO-…) que se ignoran al cargar. En Excel, guarda como
              &ldquo;CSV UTF-8 (delimitado por comas)&rdquo;. El archivo de Exportar tiene estas mismas columnas: puedes editarlo y volver a subirlo.
            </p>
          </details>
        )}
      </div>
    </Dialog>
  )
}
