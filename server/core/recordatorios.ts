// Recordatorios preventivos de anticipos sin comprobar.
//
// Una vez al día (disparador de Apps Script, ver server/gas/main.ts) se revisan los anticipos
// ya pagados que siguen con saldo y sin comprobación en proceso. A los N días de liberado se
// manda un primer aviso y a los M días un segundo. N y M se cambian en Ajustes del sistema;
// con 0 el aviso queda desactivado. Cada aviso se manda una sola vez por anticipo.

import type { Platform } from "./platform"
import type { Row } from "./schema"
import { anticiposSinComprobar, leerDiasAlerta, AJUSTES, adminsPara } from "./negocio"

export interface ResumenRecordatorios {
  /** Anticipos a los que les toca aviso en esta corrida. */ anticipos: number
  /** Personas a las que se les escribe. */ personas: number
  /** Correos enviados (0 en una simulación). */ correos: number
  /** Personas con aviso pendiente que no tienen a dónde recibirlo. */ sinCorreo: number
  /** Anticipos que se quedaron para la siguiente corrida por falta de cuota de correo. */ pendientes: number
  dias1: number; dias2: number
  motivos: string[]
}

const DIA = 86400000
const esc = (s: any) => String(s ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch] as string))
const num = (v: any) => parseFloat(String(v ?? 0)) || 0
const mxn = (n: number) => "$" + n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",")

export function recordatoriosAnticipos(p: Platform, o: { simular?: boolean } = {}): ResumenRecordatorios {
  const store = p.store, ahora = p.now()
  const ajuste = (clave: string) => store.rows("ajustes").find(a => a.clave === clave)?.valor
  const dias1 = leerDiasAlerta(ajuste("alerta_anticipo_dias_1"), AJUSTES.alerta_anticipo_dias_1.defecto)
  const dias2 = leerDiasAlerta(ajuste("alerta_anticipo_dias_2"), AJUSTES.alerta_anticipo_dias_2.defecto)
  const res: ResumenRecordatorios = { anticipos: 0, personas: 0, correos: 0, sinCorreo: 0, pendientes: 0, dias1, dias2, motivos: [] }
  if (!dias1 && !dias2) return res

  const solicitudes = store.rows("solicitudes")
  const usuarios = new Map(store.rows("usuarios").map(u => [String(u.id), u] as [string, Row]))
  // Fecha de pago: el último "liberado" de la bitácora (para un saldo inicial, el día en que se cargó)
  const liberado = new Map<string, number>()
  for (const b of store.rows("bitacora")) {
    if (b.accion !== "liberado") continue
    const t = new Date(String(b.ts)).getTime()
    if (Number.isFinite(t) && t > (liberado.get(String(b.solicitud_id)) || 0)) liberado.set(String(b.solicitud_id), t)
  }

  // Qué aviso le toca a cada anticipo, agrupado por persona
  const porPersona = new Map<string, { idx: number; s: Row; dias: number; nivel: 1 | 2 }[]>()
  const deCada = new Map<string, Row[]>()
  solicitudes.forEach(s => { const k = String(s.usuario_id); if (!deCada.has(k)) deCada.set(k, []); deCada.get(k)!.push(s) })
  deCada.forEach((lista, uid) => {
    const u = usuarios.get(uid)
    if (!u || u.activo === false) return
    for (const s of anticiposSinComprobar(lista as any) as Row[]) {
      const desde = liberado.get(String(s.id)) || new Date(String(s.fecha || s.created_at)).getTime()
      if (!Number.isFinite(desde)) continue
      const dias = Math.floor((ahora.getTime() - desde) / DIA)
      const nivel = dias2 && dias >= dias2 && !s.alerta_2_at ? 2 : dias1 && dias >= dias1 && !s.alerta_1_at && !s.alerta_2_at ? 1 : 0
      if (!nivel) continue
      if (!porPersona.has(uid)) porPersona.set(uid, [])
      porPersona.get(uid)!.push({ idx: solicitudes.indexOf(s), s, dias, nivel })
      res.anticipos++
    }
  })
  res.personas = porPersona.size

  const cambios: { idx: number; fila: Row }[] = [], avisos: Row[] = []
  const sello = ahora.toISOString()
  let sinCuota = false
  porPersona.forEach((lista, uid) => {
    const u = usuarios.get(uid) as Row
    // A quien no tiene correo se le avisa a través de quien administra sus viáticos
    const delegado = !u.correo && u.administrado_por ? usuarios.get(String(u.administrado_por)) : null
    const dest = delegado || u
    const puedeRecibir = !!dest.correo && dest.activo !== false && dest.notif_correo !== false
    if (!puedeRecibir) res.sinCorreo++
    if (o.simular) return
    if (sinCuota) { res.pendientes += lista.length; return }

    const segundo = lista.some(x => x.nivel === 2)
    const uno = lista.length === 1
    const titulo = `${delegado ? u.nombre + ": " : ""}${segundo ? "Segundo aviso · " : ""}${uno ? "Tienes un anticipo sin comprobar" : `Tienes ${lista.length} anticipos sin comprobar`}`
    if (puedeRecibir) {
      if (p.mailQuota() <= 0) {
        sinCuota = true; res.pendientes += lista.length
        res.motivos.push("Se agotó la cuota diaria de correo de Google; los avisos restantes salen en la siguiente corrida")
        return
      }
      const enlace = `${p.appUrl()}?p=${encodeURIComponent(uno ? `/solicitudes/${lista[0].s.id}` : "/solicitudes")}`
      const renglon = (x: { s: Row; dias: number }) =>
        `${x.s.id} · ${x.s.concepto || "Anticipo"} · liberado hace ${x.dias} días · por comprobar ${mxn(num(x.s.saldo_pendiente))}`
      const intro = `${delegado ? `${u.nombre} tiene` : "Tienes"} ${uno ? "un anticipo que ya fue pagado y sigue" : "anticipos que ya fueron pagados y siguen"} sin comprobar.`
      const cierre = "Sube la comprobación con tus facturas o, si te sobró dinero, devuelve el saldo desde la app. Mientras siga pendiente no podrás solicitar otro anticipo."
      try {
        p.sendMail({
          to: dest.correo,
          subject: `Viáticos Zapata · ${titulo}`,
          text: `${titulo}\n\n${intro}\n\n${lista.map(x => "- " + renglon(x)).join("\n")}\n\n${cierre}\n\nAbrir en la app: ${enlace}`,
          html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#1d1d1f">
<h2 style="font-size:18px;margin:0 0 12px">${esc(titulo)}</h2>
<p style="font-size:14px;line-height:1.5;margin:0 0 12px">${esc(intro)}</p>
<ul style="font-size:14px;line-height:1.6;margin:0 0 16px;padding-left:20px">${lista.map(x => `<li>${esc(renglon(x))}</li>`).join("")}</ul>
<p style="font-size:14px;line-height:1.5;margin:0 0 20px">${esc(cierre)}</p>
<p style="margin:0 0 24px"><a href="${esc(enlace)}" style="background:#0b8f78;color:#fff;text-decoration:none;padding:10px 18px;border-radius:999px;font-size:14px;font-weight:bold">Abrir en la app</a></p>
<p style="font-size:12px;color:#6e6e73;margin:0">Recordatorio automático del sistema de viáticos.</p>
</div>`,
        })
        res.correos++
      } catch (e: any) {
        // No se marca como avisado: se reintenta en la siguiente corrida
        res.motivos.push(`${dest.correo}: ${e?.message || e}`); res.pendientes += lista.length
        return
      }
    }
    for (const x of lista) {
      const fila: Row = { ...x.s, alerta_1_at: x.s.alerta_1_at || sello }
      if (x.nivel === 2) fila.alerta_2_at = sello
      cambios.push({ idx: x.idx, fila })
      avisos.push({
        id: p.uuid(), usuario_id: dest.id, tipo: "recordatorio", leida: false,
        titulo: `${delegado ? u.nombre + ": " : ""}${x.nivel === 2 ? "Segundo aviso · " : ""}Anticipo sin comprobar`,
        cuerpo: `${x.s.id} se liberó hace ${x.dias} días y tiene ${mxn(num(x.s.saldo_pendiente))} por comprobar.`,
        solicitud_id: x.s.id, ref_id: x.s.id, created_at: sello,
      })
    }
  })
  if (cambios.length) store.update("solicitudes", cambios)
  if (avisos.length) store.insert("notificaciones", avisos)
  return res
}

// ── Solicitudes detenidas en una bandeja ─────────────────────────────────────
// A quien le toca autorizar (gerente), validar (administración) o pagar (tesorería) una
// solicitud que lleva N días esperando se le manda un correo con la lista. Mientras siga
// detenida, el aviso se repite cada N días. N se cambia en Ajustes; con 0 queda desactivado.

export interface ResumenPendientes {
  /** Solicitudes detenidas a las que les toca aviso en esta corrida. */ solicitudes: number
  personas: number; correos: number; sinCorreo: number; pendientes: number; dias: number; motivos: string[]
}

const PASO: Record<string, string> = { solicitado: "por autorizar", autorizado: "por validar", validado: "por pagar" }
const TIPO: Record<string, string> = { anticipo: "Anticipo", comprobacion: "Comprobación", reembolso: "Reembolso" }

export function recordatoriosPendientes(p: Platform, o: { simular?: boolean } = {}): ResumenPendientes {
  const store = p.store, ahora = p.now()
  const dias = leerDiasAlerta(store.rows("ajustes").find(a => a.clave === "alerta_autorizacion_dias")?.valor, AJUSTES.alerta_autorizacion_dias.defecto)
  const res: ResumenPendientes = { solicitudes: 0, personas: 0, correos: 0, sinCorreo: 0, pendientes: 0, dias, motivos: [] }
  if (!dias) return res

  const solicitudes = store.rows("solicitudes")
  const lista = store.rows("usuarios"), usuarios = new Map(lista.map(u => [String(u.id), u] as [string, Row]))
  const activos = lista.filter(u => u.activo !== false)
  const admins = activos.filter(u => u.rol === "admin"), tesoreria = activos.filter(u => u.rol === "tesoreria")
  // Desde cuándo espera: el último movimiento de la solicitud en la bitácora
  const ultimo = new Map<string, number>()
  for (const b of store.rows("bitacora")) {
    const t = new Date(String(b.ts)).getTime()
    if (Number.isFinite(t) && t > (ultimo.get(String(b.solicitud_id)) || 0)) ultimo.set(String(b.solicitud_id), t)
  }

  const porPersona = new Map<string, { idx: number; s: Row; dias: number; dueno: Row | undefined }[]>()
  const tocadas = new Set<number>()
  solicitudes.forEach((s, idx) => {
    if (!PASO[String(s.status)]) return
    const desde = ultimo.get(String(s.id)) || new Date(String(s.fecha || s.created_at)).getTime()
    if (!Number.isFinite(desde)) return
    const espera = Math.floor((ahora.getTime() - desde) / DIA)
    if (espera < dias) return
    // Ya se avisó en esta espera hace menos de N días: todavía no toca repetir
    const sello = s.alerta_pend_at ? new Date(String(s.alerta_pend_at)).getTime() : 0
    if (sello > desde && ahora.getTime() - sello < dias * DIA - DIA / 2) return
    const dueno = usuarios.get(String(s.usuario_id))
    let responsables: Row[]
    if (s.status === "validado") responsables = adminsPara(tesoreria, dueno?.division)
    else {
      const g = dueno?.gerente_id ? usuarios.get(String(dueno.gerente_id)) : undefined
      const gerenteValido = g && g.activo !== false && g.id !== dueno?.administrado_por && g.id !== s.usuario_id
      responsables = s.status === "solicitado" && gerenteValido ? [g as Row] : adminsPara(admins, dueno?.division).filter(a => a.id !== s.usuario_id)
    }
    if (!responsables.length) return
    res.solicitudes++; tocadas.add(idx)
    for (const r of responsables) {
      const k = String(r.id)
      if (!porPersona.has(k)) porPersona.set(k, [])
      porPersona.get(k)!.push({ idx, s, dias: espera, dueno })
    }
  })
  res.personas = porPersona.size

  const avisadas = new Set<number>(), avisos: Row[] = []
  const selloNuevo = ahora.toISOString()
  let sinCuota = false
  porPersona.forEach((items, uid) => {
    const u = usuarios.get(uid) as Row
    const puedeRecibir = !!u.correo && u.notif_correo !== false
    if (!puedeRecibir) res.sinCorreo++
    if (o.simular) return
    if (sinCuota) return
    items.sort((a, b) => b.dias - a.dias)
    const uno = items.length === 1
    const titulo = uno ? `Tienes una solicitud detenida desde hace ${items[0].dias} días` : `Tienes ${items.length} solicitudes detenidas, la más antigua desde hace ${items[0].dias} días`
    const ruta = items.every(x => x.s.status === "validado") ? "/tesoreria" : items.every(x => x.s.status === "autorizado") ? "/admin/validar" : "/gerente"
    if (puedeRecibir) {
      if (p.mailQuota() <= 0) {
        sinCuota = true
        res.motivos.push("Se agotó la cuota diaria de correo de Google; los avisos restantes salen en la siguiente corrida")
        return
      }
      const enlace = `${p.appUrl()}?p=${encodeURIComponent(uno ? `/solicitudes/${items[0].s.id}` : ruta)}`
      const renglon = (x: { s: Row; dias: number; dueno: Row | undefined }) =>
        `${x.s.id} · ${TIPO[String(x.s.tipo)] || x.s.tipo} de ${x.dueno?.nombre || "—"} · ${mxn(num(x.s.monto))} · ${PASO[String(x.s.status)]} desde hace ${x.dias} días`
      const intro = `${uno ? "Esta solicitud espera" : "Estas solicitudes esperan"} tu respuesta desde hace ${dias} días o más. Quien la pidió no puede avanzar hasta que la atiendas.`
      try {
        p.sendMail({
          to: u.correo,
          subject: `Viáticos Zapata · ${titulo}`,
          text: `${titulo}\n\n${intro}\n\n${items.map(x => "- " + renglon(x)).join("\n")}\n\nAbrir en la app: ${enlace}`,
          html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#1d1d1f">
<h2 style="font-size:18px;margin:0 0 12px">${esc(titulo)}</h2>
<p style="font-size:14px;line-height:1.5;margin:0 0 12px">${esc(intro)}</p>
<ul style="font-size:14px;line-height:1.6;margin:0 0 20px;padding-left:20px">${items.map(x => `<li>${esc(renglon(x))}</li>`).join("")}</ul>
<p style="margin:0 0 24px"><a href="${esc(enlace)}" style="background:#0b8f78;color:#fff;text-decoration:none;padding:10px 18px;border-radius:999px;font-size:14px;font-weight:bold">Abrir en la app</a></p>
<p style="font-size:12px;color:#6e6e73;margin:0">Recordatorio automático del sistema de viáticos.</p>
</div>`,
        })
        res.correos++
      } catch (e: any) {
        res.motivos.push(`${u.correo}: ${e?.message || e}`)
        return
      }
    }
    for (const x of items) {
      avisadas.add(x.idx)
      avisos.push({
        id: p.uuid(), usuario_id: u.id, tipo: "recordatorio", leida: false,
        titulo: `Solicitud detenida · ${PASO[String(x.s.status)]}`,
        cuerpo: `${x.s.id} de ${x.dueno?.nombre || "—"} (${mxn(num(x.s.monto))}) espera desde hace ${x.dias} días.`,
        solicitud_id: x.s.id, ref_id: x.s.id, created_at: selloNuevo,
      })
    }
  })
  if (!o.simular) res.pendientes = [...tocadas].filter(i => !avisadas.has(i)).length
  if (avisadas.size) store.update("solicitudes", [...avisadas].map(idx => ({ idx, fila: { ...solicitudes[idx], alerta_pend_at: selloNuevo } })))
  if (avisos.length) store.insert("notificaciones", avisos)
  return res
}

// ── Pólizas pendientes de capturar en SAP ────────────────────────────────────
// Martes, viernes y el último día del mes (si cae en domingo, el sábado anterior) se manda a
// quienes registran pólizas la lista de comprobaciones y reembolsos sin documento de SAP,
// separada por división.

export interface ResumenPolizas {
  /** Por qué toca hoy ("martes", "viernes", "cierre de mes"); null si hoy no toca. */ motivo: string | null
  /** Pólizas sin capturar. */ polizas: number
  divisiones: number; personas: number; correos: number; motivos: string[]
}

/** ¿Toca hoy el aviso de pólizas? Devuelve el motivo o null. */
export function tocaAvisoPolizas(hoy: Date): string | null {
  const ultimo = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0)
  // Si el mes termina en domingo, el cierre se adelanta al sábado
  const cierre = ultimo.getDay() === 0 ? ultimo.getDate() - 1 : ultimo.getDate()
  if (hoy.getDate() === cierre) return "cierre de mes"
  return hoy.getDay() === 2 ? "martes" : hoy.getDay() === 5 ? "viernes" : null
}

export function recordatoriosPolizas(p: Platform, o: { simular?: boolean; forzar?: boolean } = {}): ResumenPolizas {
  const store = p.store, ahora = p.now()
  const motivo = tocaAvisoPolizas(ahora)
  const res: ResumenPolizas = { motivo, polizas: 0, divisiones: 0, personas: 0, correos: 0, motivos: [] }
  const usuarios = store.rows("usuarios"), porId = new Map(usuarios.map(u => [String(u.id), u] as [string, Row]))
  // Las mismas que muestra la sección de Pólizas: gasto con factura, ya autorizado, sin documento de SAP
  const pendientes = store.rows("solicitudes").filter(s =>
    (s.tipo === "comprobacion" || s.tipo === "reembolso")
    && !["solicitado", "rechazado", "borrador", "devuelto"].includes(String(s.status))
    && !String(s.concepto || "").includes("[CIERRE]") && !String(s.notas || "").includes("CIERRE_DEPOSITO")
    && !s.excedente_de && !String(s.poliza_sap || "").trim())
  res.polizas = pendientes.length
  const porDivision = new Map<string, Row[]>()
  for (const s of pendientes) {
    const d = String(s.division || porId.get(String(s.usuario_id))?.division || "4105")
    if (!porDivision.has(d)) porDivision.set(d, [])
    porDivision.get(d)!.push(s)
  }
  res.divisiones = porDivision.size
  const destinatarios = usuarios.filter(u => u.activo !== false && u.correo && (u.rol === "admin" || u.rol === "contador" || u.acceso_polizas === true))
  res.personas = destinatarios.length
  if (o.simular || !pendientes.length || (!motivo && !o.forzar)) return res

  const nombres = new Map(store.rows("divisiones").map(d => [String(d.codigo ?? ""), String(d.nombre || "")] as [string, string]))
  const t = (s: Row) => new Date(String(s.fecha || s.created_at)).getTime() || 0
  const grupos = [...porDivision.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([d, lista]) => ({
    titulo: `División ${d}${nombres.get(d) ? " · " + nombres.get(d) : ""}`,
    lista: lista.sort((a, b) => t(a) - t(b)), total: lista.reduce((a, s) => a + num(s.monto), 0),
  }))
  const fecha = (s: Row) => { const d = new Date(String(s.fecha || s.created_at)); return Number.isFinite(d.getTime()) ? `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}` : "" }
  const renglon = (s: Row) => `${s.id} · ${TIPO[String(s.tipo)] || s.tipo} de ${porId.get(String(s.usuario_id))?.nombre || "—"} · ${mxn(num(s.monto))} · ${fecha(s)}`
  const MAX = 60 // por división; el resto se consulta en la app
  const titulo = `${res.polizas === 1 ? "Hay 1 póliza pendiente" : `Hay ${res.polizas} pólizas pendientes`} de capturar en SAP${motivo === "cierre de mes" ? " · cierre de mes" : ""}`
  const intro = "Comprobaciones y reembolsos que todavía no tienen documento de SAP registrado, por división y de la más antigua a la más reciente."
  const enlace = `${p.appUrl()}?p=${encodeURIComponent("/contador/polizas")}`
  const texto = grupos.map(g => `${g.titulo} — ${g.lista.length} ${g.lista.length === 1 ? "póliza" : "pólizas"} · ${mxn(g.total)}\n${g.lista.slice(0, MAX).map(s => "- " + renglon(s)).join("\n")}${g.lista.length > MAX ? `\n… y ${g.lista.length - MAX} más` : ""}`).join("\n\n")
  const html = grupos.map(g => `<h3 style="font-size:15px;margin:18px 0 6px">${esc(g.titulo)} <span style="font-weight:normal;color:#6e6e73">— ${g.lista.length} ${g.lista.length === 1 ? "póliza" : "pólizas"} · ${esc(mxn(g.total))}</span></h3>
<ul style="font-size:13px;line-height:1.6;margin:0;padding-left:20px">${g.lista.slice(0, MAX).map(s => `<li>${esc(renglon(s))}</li>`).join("")}${g.lista.length > MAX ? `<li>… y ${g.lista.length - MAX} más</li>` : ""}</ul>`).join("")
  for (const u of destinatarios) {
    if (p.mailQuota() <= 0) { res.motivos.push("Se agotó la cuota diaria de correo de Google; no se alcanzó a avisar a todos"); break }
    try {
      p.sendMail({
        to: u.correo, subject: `Viáticos Zapata · ${titulo}`,
        text: `${titulo}\n\n${intro}\n\n${texto}\n\nAbrir Pólizas en la app: ${enlace}`,
        html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:640px;margin:0 auto;color:#1d1d1f">
<h2 style="font-size:18px;margin:0 0 12px">${esc(titulo)}</h2>
<p style="font-size:14px;line-height:1.5;margin:0 0 8px">${esc(intro)}</p>
${html}
<p style="margin:22px 0 24px"><a href="${esc(enlace)}" style="background:#0b8f78;color:#fff;text-decoration:none;padding:10px 18px;border-radius:999px;font-size:14px;font-weight:bold">Abrir Pólizas</a></p>
<p style="font-size:12px;color:#6e6e73;margin:0">Recordatorio automático del sistema de viáticos: martes, viernes y cierre de mes.</p>
</div>`,
      })
      res.correos++
    } catch (e: any) { res.motivos.push(`${u.correo}: ${e?.message || e}`) }
  }
  return res
}
