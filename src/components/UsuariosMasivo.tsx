"use client"
import { createClient } from "@/lib/supabase/client"
import { CargaCSV, type DefinicionCarga } from "@/components/CargaCSV"
import { aCSV, descargarCSV } from "@/lib/csv"
import { importarUsuarios, type ResultadoImportacion } from "@/lib/api"
import { COLUMNAS_USUARIOS } from "../../server/core/importar"

const COLUMNAS: readonly string[] = COLUMNAS_USUARIOS
// Columnas que Excel debe conservar como texto: números de empleado y CLABE
const COMO_TEXTO = ["numero_empleado", "gerente_numero_empleado", "administrado_por_numero_empleado", "clabe"].map(c => COLUMNAS.indexOf(c))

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
  ["EJEMPLO-1", "María Gerente Ejemplo", "maria.gerente@zapata.com.mx", "gerente", "CB-100", "4105", "", "", "012180001234567895", "BBVA", "no", "no", "", "si"],
  ["EJEMPLO-2", "Juan Vendedor Ejemplo", "juan.vendedor@zapata.com.mx", "usuario", "CB-100", "4105", "EJEMPLO-1", "", "", "", "no", "no", "", "si"],
  ["EJEMPLO-3", "Pedro Chofer Sin Correo", "", "usuario", "CB-100", "4105", "EJEMPLO-1", "EJEMPLO-2", "", "", "no", "no", "", "si"],
]

const AYUDA: [string, string][] = [
  ["numero_empleado", "Obligatorio. Identifica a la persona: si ya existe, la fila la actualiza; si no, la crea."],
  ["nombre", "Obligatorio. Nombre completo."],
  ["correo", "Su cuenta de Google de la empresa. Vacío solo si otra persona administra sus viáticos."],
  ["rol", "usuario, gerente, tesoreria, contador o admin. Vacío = usuario."],
  ["centro", "Obligatorio. Clave de un centro de beneficio que ya exista."],
  ["division", "Código de división. Opcional."],
  ["gerente_numero_empleado", "Número de empleado de su gerente directo. Puede venir en el mismo archivo. Vacío conserva el que ya tiene; un guion (-) lo quita."],
  ["administrado_por_numero_empleado", "Solo para quien no tiene correo: número de empleado de quien captura sus viáticos."],
  ["clabe", "18 dígitos, con la columna en formato Texto. Opcional."],
  ["banco", "Opcional."],
  ["acceso_polizas", "si o no. Vacío = no."],
  ["ver_todo", "si o no. Consulta general: ve todas las solicitudes y reportes (directores). Vacío = no."],
  ["ver_arbol", "si o no. Equipo completo: además de sus reportes directos ve a quienes reportan a ellos, en todos los niveles. Vacío = no."],
  ["divisiones_admin", "Solo para rol admin o tesoreria: divisiones que atiende (autorizar y validar, o liberar pagos), separadas por coma. Vacío = todas."],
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
    u.acceso_polizas === true ? "si" : "no", u.ver_todo === true ? "si" : "no", u.ver_arbol === true ? "si" : "no", u.divisiones_admin || "", u.activo === false ? "no" : "si",
  ])
  descargarCSV(`usuarios_${new Date().toISOString().slice(0, 10)}.csv`, aCSV([[...COLUMNAS], ...filas], COMO_TEXTO))
  return filas.length
}

const DEF: DefinicionCarga = {
  titulo: "Carga masiva de usuarios", que: ["usuario", "usuarios"],
  columnas: COLUMNAS, obligatorias: ["numero_empleado", "nombre"],
  comoTexto: ["numero_empleado", "gerente_numero_empleado", "administrado_por_numero_empleado", "clabe"],
  alias: ALIAS, layout: LAYOUT, nombreLayout: "layout_usuarios.csv", ayuda: AYUDA,
  nota: 'El layout trae tres filas de ejemplo (número EJEMPLO-…) que se ignoran al cargar. En Excel, guarda como "CSV UTF-8 (delimitado por comas)". El archivo de Exportar tiene estas mismas columnas: puedes editarlo y volver a subirlo.',
  importar: importarUsuarios,
}

export function CargaMasivaUsuarios(p: { open: boolean; onClose: () => void; onListo: (r: ResultadoImportacion) => void }) {
  return <CargaCSV def={DEF} {...p}/>
}
