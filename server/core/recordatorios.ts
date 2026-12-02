// Recordatorios preventivos de anticipos sin comprobar.
//
// Una vez al día (disparador de Apps Script, ver server/gas/main.ts) se revisan los anticipos
// ya pagados que siguen con saldo y sin comprobación en proceso. A los N días de liberado se
// manda un primer aviso y a los M días un segundo. N y M se cambian en Ajustes del sistema;
// con 0 el aviso queda desactivado. Cada aviso se manda una sola vez por anticipo.

import type { Platform } from "./platform"
import type { Row } from "./schema"
import { anticiposSinComprobar, leerDiasAlerta, AJUSTES } from "./negocio"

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
