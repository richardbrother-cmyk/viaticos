"use client"
import { CargaCSV, type DefinicionCarga } from "@/components/CargaCSV"
import { importarSaldos, type ResultadoImportacion } from "@/lib/api"
import { COLUMNAS_SALDOS } from "../../server/core/importar"

const DEF: DefinicionCarga = {
  titulo: "Carga de saldos iniciales", que: ["saldo", "saldos"],
  columnas: COLUMNAS_SALDOS, obligatorias: ["numero_empleado", "saldo_pendiente"],
  comoTexto: ["numero_empleado", "referencia"],
  alias: {
    numero_de_empleado: "numero_empleado", no_empleado: "numero_empleado", num_empleado: "numero_empleado", empleado: "numero_empleado",
    saldo: "saldo_pendiente", importe: "saldo_pendiente", monto: "saldo_pendiente", saldo_por_comprobar: "saldo_pendiente",
    fecha_del_anticipo: "fecha", fecha_anticipo: "fecha", descripcion: "concepto",
    folio: "referencia", folio_anterior: "referencia", numero_de_anticipo: "referencia", anticipo: "referencia",
  },
  layout: [
    [...COLUMNAS_SALDOS],
    ["EJEMPLO-1", "8500.00", "2026-10-15", "Anticipo viaje a Monterrey", "ANT-0981"],
    ["EJEMPLO-1", "1200.50", "2026-11-03", "Anticipo ruta Bajío", "ANT-1002"],
    ["EJEMPLO-2", "3000", "20/11/2026", "", ""],
  ],
  nombreLayout: "layout_saldos_iniciales.csv",
  ayuda: [
    ["numero_empleado", "Obligatorio. Debe existir como usuario activo."],
    ["saldo_pendiente", "Obligatorio. Lo que le falta por comprobar de ese anticipo, mayor a cero."],
    ["fecha", "Fecha en que se le entregó el anticipo (AAAA-MM-DD o DD/MM/AAAA). Vacía = hoy."],
    ["concepto", "Para qué fue el anticipo. Vacío = \"Saldo inicial de anticipo\"."],
    ["referencia", "Folio del anticipo en el sistema anterior. Sirve para no cargarlo dos veces."],
  ],
  nota: "Una fila por anticipo pendiente: si alguien debe dos anticipos, van dos filas. Cada saldo queda como un anticipo ya pagado, con folio SI-…, listo para comprobarse; no pasa por autorización ni genera póliza de dispersión. Las filas de ejemplo (EJEMPLO-…) se ignoran al cargar.",
  importar: importarSaldos,
}

export function CargaSaldosIniciales(p: { open: boolean; onClose: () => void; onListo: (r: ResultadoImportacion) => void }) {
  return <CargaCSV def={DEF} {...p}/>
}
