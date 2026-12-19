// Pólizas generation logic - extracted from ContadorPolizas
// This runs server-side or client-side with real DB data

import { CUADRE_CENTAVOS } from "../../server/core/negocio"
import { fmtFecha, getBancosAccount } from "@/lib/format"
import type { Solicitud, CuentaContable, Usuario, Centro, PolizaLinea } from "@/types"


/**
 * Las pólizas se capturan en dos tandas:
 *  - "anticipos": movimientos de Deudor contra Bancos (entrega del anticipo y reintegro por cierre).
 *  - "gastos": comprobaciones y reembolsos, que llevan facturas y cuentas de gasto.
 */
export type GrupoPoliza = "anticipos" | "gastos"
/**
 * Clave del empleado como proveedor: Z + su número de empleado. Los números de hasta 4 dígitos van a
 * 5 posiciones (3062 → Z03062) y los de 5 dígitos a 6 (10281 → Z010281). Vacía si no tiene número.
 */
export function claveProveedor(numeroEmpleado?: string | null): string {
  const n = String(numeroEmpleado || "").replace(/\D/g, "").replace(/^0+(?=\d)/, "")
  return n ? "Z" + n.padStart(n.length >= 5 ? 6 : 5, "0") : ""
}

/** Centros de costo SAP por clave de centro (en la división 4105). Lo capturado en el catálogo de centros manda sobre esta tabla. */
export const CECO_BASE: Record<string, string> = {
  "100010009": "1141050601", "100020002": "1141050201", "100020007": "1141050101", "100020008": "1141050102",
  "100020010": "1141050103", "100020011": "1141050106", "100020012": "1141050104", "100020017": "1141050301",
  "100030001": "1141130501", "100030002": "1141050502", "100030033": "1141060506",
}
/**
 * Centro de costo del gasto: el del área con la división del empleado dentro del código.
 * 1141050601 (Administración en 4105) es 1141060601 en la 4106 y 1141110601 en la 4111.
 */
export function centroDeCosto(centro: { id: string; ceco?: string | null } | undefined, division: string): string {
  const base = String(centro?.ceco || (centro ? CECO_BASE[centro.id] : "") || "").replace(/\s/g, "")
  if (!base) return ""
  return /^\d{10}$/.test(base) && /^\d{4}$/.test(division) ? base.slice(0, 2) + division + base.slice(6) : base
}

/** Cuentas a las que se separan los impuestos de las facturas con XML */
export const CUENTA_IVA = "1142000002"
export const CUENTA_OTROS_IMPUESTOS = "6122700001"
const UUID_FISCAL = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/i
const r2 = (n: number) => Math.round(n * 100) / 100

/**
 * Parte el total de una factura en gasto, IVA y otros impuestos. Lo que no cuadra con el
 * subtotal (descuentos, retenciones) se queda en el gasto, así la suma siempre da el total.
 * Las facturas guardadas antes de registrar los otros impuestos traen el IVA al doble: se corrige aquí.
 */
export function desgloseImpuestos(cf: { subtotal?: number; iva?: number; otrosImpuestos?: number | null; total?: number }): { gasto: number; iva: number; otros: number } {
  const total = r2(cf.total || 0), sub = r2(cf.subtotal || 0)
  let iva = Math.max(0, r2(cf.iva || 0)), otros: number
  if (cf.otrosImpuestos === null || cf.otrosImpuestos === undefined) {
    // Guardado al doble salvo que ya cuadre exacto con subtotal y total
    if (sub > 0 && Math.abs(sub + iva - total) > 0.02) iva = r2(iva / 2)
    otros = sub > 0 ? Math.max(0, r2(total - sub - iva)) : 0
  } else otros = Math.max(0, r2(cf.otrosImpuestos))
  if (total <= 0 || iva + otros >= total) return { gasto: total, iva: 0, otros: 0 } // dato incoherente: todo al gasto
  return { gasto: r2(total - iva - otros), iva, otros }
}

const esCierreDe = (s: Solicitud) => !!(s.esCierre || (s.concepto && s.concepto.includes("[CIERRE]")))
export const grupoDe = (s: Solicitud): GrupoPoliza => (s.tipo === "anticipo" || esCierreDe(s) ? "anticipos" : "gastos")

export function generarPolizas(
  solicitudes: Solicitud[],
  usuarios: Usuario[],
  centros: Centro[],
  catalogo: CuentaContable[],
  filtros: { desde: Date; hasta: Date; centro: string; grupo?: GrupoPoliza; division?: string }
): PolizaLinea[] {
  const { desde, hasta, centro, grupo, division: divisionFiltro } = filtros
  const findUser = (id: string) => usuarios.find(u => u.id === id)
  const findCentro = (id: string) => centros.find(c => c.id === id)
  const findCuenta = (cta: string) => catalogo.find(c => c.cuenta === cta)

  const filtered = solicitudes.filter(s => {
    if (s.tipo === "anticipo") {
      if (s.saldoInicial) return false // su salida de banco se contabilizó en el sistema anterior
      if (s.status !== "liberado") return false
    } else if (s.tipo === "comprobacion" || s.tipo === "reembolso") {
      if (["rechazado", "solicitado", "devuelto", "borrador"].includes(s.status)) return false
    } else return false
    // El reembolso por excedente no lleva póliza propia: su gasto ya va en la comprobación que lo originó
    if (s.excedenteDe) return false
    if (divisionFiltro && divisionFiltro !== "todas" && (findUser(s.usuario)?.division || "4105") !== divisionFiltro) return false
    if (grupo && grupoDe(s) !== grupo) return false
    if (s.fecha < desde || s.fecha > hasta) return false
    if (centro !== "todos") {
      const u = findUser(s.usuario)
      if (!u || u.centro !== centro) return false
    }
    return true
  })

  const lineas: PolizaLinea[] = []
  let numPoliza = 1

  filtered.forEach(s => {
    const u = findUser(s.usuario)
    if (!u) return
    const c = findCentro(u.centro || "")
    const centroId = c ? c.id : u.centro || ""
    const fechaFmt = fmtFecha(s.fecha)
    const polRef = `POL-${String(numPoliza).padStart(4, "0")}`
    // La cuenta del deudor es Z + el número de empleado a 5 dígitos (Z03062); si aún no lo tiene capturado se avisa en la propia póliza
    const cuentaDeudor = claveProveedor(u.numeroEmpleado) || "SIN-NUMERO"
    const base = { poliza: polRef, folio: s.id, fecha: fechaFmt, centro: centroId, area: c?.nombre || centroId,
      ceco: centroDeCosto(c, u.division || "4105") || "SIN-CECO", claveProveedor: claveProveedor(u.numeroEmpleado) }

    if (s.tipo === "anticipo") {
      const division = u.division || "4105"
      const cuentaBanco = getBancosAccount(division)
      const cuentaBancoNombre = findCuenta(cuentaBanco)?.nombre || `Bancos ${division}`
      lineas.push({ ...base, division, cuenta: cuentaDeudor,
        nombreCuenta: `Deudor ${u.nombre}`,
        tipo: "C", debe: s.monto, haber: 0,
        concepto: s.concepto, proveedor: u.nombre, usuario: u.nombre, ref: s.id, _archivos: [] })
      lineas.push({ ...base, division, cuenta: cuentaBanco,
        nombreCuenta: cuentaBancoNombre,
        tipo: "A", debe: 0, haber: s.monto,
        concepto: `Dispersión SPEI · ${s.id}`, proveedor: u.nombre, usuario: u.nombre, ref: s.id, _archivos: [] })

    } else {
      // Comprobacion / Reembolso
      const esCierre = esCierreDe(s)
      const division = u.division || "4105"
      const cuentaBanco = getBancosAccount(division)
      const cuentaBancoNombre = findCuenta(cuentaBanco)?.nombre || `Bancos ${division}`

      if (esCierre) {
        // Cierre: Bancos (cargo) vs Deudor (abono)
        const archivos = (s.cfdi || []).map((cf, i) => ({
          nombre: `${s.id}_deposito_${i + 1}`,
          url: cf.archivoUrl || null, uuid: cf.uuid || null, total: cf.total || s.monto,
        }))
        lineas.push({ ...base, division, cuenta: cuentaBanco, nombreCuenta: cuentaBancoNombre,
          tipo: "C", debe: s.monto, haber: 0,
          concepto: `Reintegro de saldo · ${u.nombre}`, proveedor: u.nombre, usuario: u.nombre,
          ref: s.id, _archivos: archivos })
        lineas.push({ ...base, division, cuenta: cuentaDeudor,
          nombreCuenta: `Deudor ${u.nombre}`,
          tipo: "A", debe: 0, haber: s.monto,
          concepto: `Cancelación deudor por reintegro · ${s.anticipoRef || s.id}`,
          proveedor: u.nombre, usuario: u.nombre, ref: s.id, _archivos: archivos })
      } else {
        // Normal: gastos contra el deudor (número de empleado y nombre de quien comprueba)
        // Solo la factura con XML en una cuenta deducible separa sus impuestos; tickets, importes
        // a mano y gastos no deducibles van completos a su cuenta.
        const noDeducible = (cta: string) => { const m = findCuenta(cta); return /no deducible|\bnd\b/i.test(`${m?.nombre || ""} ${m?.grupo || ""}`) }
        const items = s.cfdi && s.cfdi.length > 0
          ? s.cfdi.flatMap(cf => {
              const it = { cuenta: cf.cuenta, desc: cf.concepto || cf.emisor || "", monto: cf.total || 0,
                uuid: cf.uuid, emisor: cf.emisor, archivoUrl: cf.archivoUrl }
              if (!UUID_FISCAL.test((cf.uuid || "").trim()) || noDeducible(cf.cuenta) || it.monto <= 0) return [it]
              const d = desgloseImpuestos(cf)
              return [{ ...it, monto: d.gasto },
                ...(d.iva > 0 ? [{ ...it, cuenta: CUENTA_IVA, desc: `IVA · ${it.desc}`, monto: d.iva }] : []),
                ...(d.otros > 0 ? [{ ...it, cuenta: CUENTA_OTROS_IMPUESTOS, desc: `Otros impuestos · ${it.desc}`, monto: d.otros }] : [])]
            })
          : (s.items || []).map(it => ({ cuenta: it.cuenta, desc: it.desc, monto: it.monto,
              uuid: undefined, emisor: undefined, archivoUrl: null }))

        const archivos = (s.cfdi || [])
          .filter(cf => cf.archivoUrl)
          .map((cf, i) => ({
            nombre: `${s.id}_${(cf.emisor || "cfdi").replace(/[^a-z0-9]/gi, "_").slice(0, 20)}_${i + 1}`,
            url: cf.archivoUrl || null, uuid: cf.uuid || null, emisor: cf.emisor || null, total: cf.total || 0,
          }))

        // Un renglón por cuenta de gasto: las facturas de la misma cuenta se suman para capturar
        // la póliza con menos movimientos. El detalle factura por factura sigue en la solicitud.
        const porCuenta = new Map<string, { monto: number; descs: string[]; uuids: string[] }>()
        items.forEach(it => {
          if (it.monto <= 0) return
          const g = porCuenta.get(it.cuenta) || { monto: 0, descs: [], uuids: [] }
          const folio = (it.uuid || "").trim().toUpperCase()
          if (UUID_FISCAL.test(folio) && !g.uuids.includes(folio)) g.uuids.push(folio)
          g.monto += it.monto
          if (it.desc) g.descs.push(it.desc)
          porCuenta.set(it.cuenta, g)
        })
        // Los ajustes van a la cuenta de gasto de mayor importe, nunca a la del IVA
        const cuentaMayor = () => { const e = [...porCuenta.entries()]; const g = e.filter(x => x[0] !== CUENTA_IVA); return (g.length ? g : e).reduce((m, x) => (x[1].monto > m[1].monto ? x : m))[0] }
        porCuenta.forEach((g, cuenta) => {
          const meta = findCuenta(cuenta) || { nombre: cuenta === CUENTA_IVA ? "IVA acreditable" : cuenta === CUENTA_OTROS_IMPUESTOS ? "Otros Impuestos" : cuenta }
          const n = items.filter(it => it.cuenta === cuenta && it.monto > 0).length
          lineas.push({ ...base, division, cuenta, nombreCuenta: meta.nombre,
            tipo: "C", debe: Math.round(g.monto * 100) / 100, haber: 0,
            concepto: n === 1 ? (g.descs[0] || s.concepto) : `${meta.nombre} · ${n} comprobantes · ${s.concepto}`,
            proveedor: u.nombre, usuario: u.nombre,
            ref: s.id, uuids: g.uuids.join(", "), _archivos: archivos })
        })

        // Lo que rebasó la tolerancia no es gasto de la empresa: se resta de la cuenta de mayor importe
        const noReconocido = Math.min(s.excedenteNoReconocido || 0, items.reduce((a, it) => a + Math.max(0, it.monto), 0))
        if (noReconocido > 0) {
          const mayor = { cuenta: cuentaMayor() }
          const meta = findCuenta(mayor.cuenta) || { nombre: mayor.cuenta }
          lineas.push({ ...base, division, cuenta: mayor.cuenta, nombreCuenta: meta.nombre,
            tipo: "A", debe: 0, haber: noReconocido,
            concepto: `Excedente no reconocido · a cargo de ${u.nombre}`, proveedor: u.nombre, usuario: u.nombre,
            ref: s.id, _archivos: archivos })
        }

        let totalItems = Math.round((items.reduce((a, it) => a + Math.max(0, it.monto), 0) - noReconocido) * 100) / 100
        // Comprobación de anticipo: lo que se abona al deudor es lo aplicado al anticipo (más el reembolso,
        // si lo hay). Una diferencia de centavos contra las facturas se cuadra en la cuenta de mayor gasto.
        if (s.tipo === "comprobacion" && s.anticipoRef && porCuenta.size > 0) {
          const aFavor = (s.excedenteAFavor || 0) > CUADRE_CENTAVOS ? s.excedenteAFavor || 0 : 0
          const esperado = Math.round((s.monto + aFavor) * 100) / 100
          const dif = Math.round((totalItems - esperado) * 100) / 100
          if (dif !== 0 && Math.abs(dif) <= CUADRE_CENTAVOS) {
            const cta = cuentaMayor()
            lineas.push({ ...base, division, cuenta: cta, nombreCuenta: (findCuenta(cta) || { nombre: cta }).nombre,
              tipo: dif > 0 ? "A" : "C", debe: dif < 0 ? -dif : 0, haber: dif > 0 ? dif : 0,
              concepto: "Ajuste por redondeo de centavos", proveedor: u.nombre, usuario: u.nombre, ref: s.id, _archivos: archivos })
            totalItems = esperado
          }
        }
        if (totalItems > 0) {
          lineas.push({ ...base, division, cuenta: cuentaDeudor, nombreCuenta: u.nombre,
            tipo: "A", debe: 0, haber: totalItems,
            concepto: s.concepto, proveedor: u.nombre, usuario: u.nombre,
            ref: s.id, _archivos: archivos })
        }
      }
    }
    numPoliza++
  })

  // El centro de costo va en las cuentas de gasto; el deudor y bancos no lo llevan
  return lineas.map(l => (/^(Z\d+|SIN-NUMERO)$/.test(l.cuenta) || /^1/.test(l.cuenta) ? { ...l, ceco: "" } : l))
}

// Group lineas by poliza reference
export function agruparPorPoliza(lineas: PolizaLinea[]) {
  const grupos: Record<string, PolizaLinea[]> = {}
  lineas.forEach(l => {
    if (!grupos[l.poliza]) grupos[l.poliza] = []
    grupos[l.poliza].push(l)
  })
  return Object.entries(grupos).map(([ref, movs]) => ({
    ref,
    folio: movs[0]?.folio,
    fecha: movs[0]?.fecha,
    debe: movs.reduce((a, l) => a + l.debe, 0),
    haber: movs.reduce((a, l) => a + l.haber, 0),
    movs,
  }))
}


/** Convierte una fila de solicitudes (con sus comprobantes y partidas anidados) al formato que usa generarPolizas. */
export function aSolicitudPoliza(s: any): Solicitud {
  return {
    id: s.id, tipo: s.tipo, concepto: s.concepto, usuario: s.usuario_id,
    monto: parseFloat(s.monto) || 0, fecha: new Date(s.fecha),
    status: s.status, saldoPendiente: parseFloat(s.saldo_pendiente) || 0,
    anticipoRef: s.anticipo_ref, notas: s.notas,
    esCierre: !!(s.notas && s.notas.includes("CIERRE_DEPOSITO")),
    saldoInicial: s.origen === "saldo_inicial",
    excedenteDe: s.excedente_de || null, excedenteNoReconocido: parseFloat(s.excedente_no_reconocido) || 0,
    excedenteAFavor: parseFloat(s.excedente_a_favor) || 0,
    cfdi: (s.cfdi || []).map((c: any) => ({
      uuid: c.uuid, emisor: c.emisor, concepto: c.concepto, total: parseFloat(c.total) || 0, cuenta: c.cuenta,
      subtotal: parseFloat(c.subtotal) || 0, iva: parseFloat(c.iva) || 0,
      otrosImpuestos: c.otros_impuestos === null || c.otros_impuestos === undefined || c.otros_impuestos === "" ? null : parseFloat(c.otros_impuestos) || 0,
      archivoUrl: c.archivo_url, rfcEmisor: c.rfc_emisor, rfcReceptor: c.rfc_receptor,
    })),
    items: (s.items || []).map((i: any) => ({ cuenta: i.cuenta, desc: i.descripcion, monto: parseFloat(i.monto) || 0 })),
  } as Solicitud
}
