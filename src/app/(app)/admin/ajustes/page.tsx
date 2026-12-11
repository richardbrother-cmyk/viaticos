"use client"
import { useState, useEffect } from "react"
import { createClient } from "@/lib/supabase/client"
import { clearAjustesCache } from "@/lib/ajustes"
import { llamar } from "@/lib/gas"
import { AJUSTES, errorDeAjuste, type DefAjuste } from "../../../../../server/core/negocio"
import { Toast } from "@/components/ui/Toast"
import { Skeleton } from "@/components/ui/Skeleton"

interface Ajuste { clave: string; valor: string; descripcion?: string }
interface Resumen { anticipos: number; personas: number; correos: number; sinCorreo: number; pendientes: number; dias1: number; dias2: number; motivos: string[]
  polizas?: { motivo: string | null; polizas: number; divisiones: number; personas: number; correos: number; motivos: string[] }
  detenidas?: { solicitudes: number; personas: number; correos: number; sinCorreo: number; pendientes: number; dias: number; motivos: string[] } }
const CONOCIDOS = AJUSTES as Record<string, DefAjuste>

const orden = (clave: string) => { const i = Object.keys(CONOCIDOS).indexOf(clave); return i < 0 ? 99 : i }

export default function AjustesPage() {
  const [ajustes,  setAjustes]  = useState<Record<string, Ajuste>>({})
  const [loading,  setLoading]  = useState(true)
  const [saving,   setSaving]   = useState(false)
  const [toast,    setToast]    = useState<string | null>(null)
  const [resumen,  setResumen]  = useState<Resumen | null>(null)
  const [enviando, setEnviando] = useState(false)

  const load = async () => {
    const sb = createClient()
    const { data } = await sb.from("ajustes").select("*").order("clave")
    const map: Record<string,Ajuste> = {}
    // Los ajustes que la app conoce aparecen siempre, aunque la hoja todavía no tenga su fila
    Object.entries(CONOCIDOS).forEach(([clave, d]) => { map[clave] = { clave, valor: d.defecto, descripcion: d.descripcion } })
    ;(data || []).forEach((a: any) => { map[a.clave] = { ...a, valor: String(a.valor ?? ""), descripcion: CONOCIDOS[a.clave]?.descripcion || a.descripcion } })
    setAjustes(map)
    setLoading(false)
  }
  const revisar = async () => {
    try { setResumen(await llamar<Resumen>("recordatorios", { enviar: false })) } catch { setResumen(null) }
  }
  useEffect(()=>{ load(); revisar() },[])

  const enviarAhora = async () => {
    setEnviando(true)
    try {
      const r = await llamar<Resumen>("recordatorios", { enviar: true })
      const correos = r.correos + (r.detenidas?.correos || 0), quedan = r.pendientes + (r.detenidas?.pendientes || 0)
      const motivo = r.motivos[0] || r.detenidas?.motivos[0]
      avisar(correos
        ? `✓ ${correos} ${correos === 1 ? "correo enviado" : "correos enviados"}${quedan ? ` · ${quedan} quedaron para mañana` : ""}`
        : motivo ? `⚠ ${motivo}` : "No había recordatorios por enviar")
    } catch (e) { avisar(`⚠ ${(e as Error).message}`) }
    await revisar()
    setEnviando(false)
  }
  const enviarPolizas = async () => {
    setEnviando(true)
    try {
      const r = (await llamar<Resumen>("recordatorios", { enviar: false, polizas: true })).polizas
      avisar(r?.correos ? `✓ Lista de pólizas enviada a ${r.correos === 1 ? "1 persona" : `${r.correos} personas`}` : r?.motivos[0] ? `⚠ ${r.motivos[0]}` : "No hay pólizas pendientes o nadie a quien avisar")
    } catch (e) { avisar(`⚠ ${(e as Error).message}`) }
    setEnviando(false)
  }
  const avisar = (m: string) => { setToast(m); setTimeout(()=>setToast(null),4000) }

  const guardar = async (clave: string) => {
    const a = ajustes[clave]
    const mal = errorDeAjuste(clave, a.valor)
    if (mal) { avisar(`⚠ ${mal}`); return }
    setSaving(true)
    const sb = createClient()
    const { error } = await sb.from("ajustes").upsert({
      clave, valor: a.valor.trim(), descripcion: a.descripcion,
      updated_at: new Date().toISOString(),
    })
    clearAjustesCache()
    setSaving(false)
    avisar(error ? `⚠ ${error.message}` : `✓ ${CONOCIDOS[clave]?.etiqueta || clave} actualizado`)
    if (!error && clave.startsWith("alerta_")) revisar()
  }

  const update = (clave: string, valor: string) => {
    setAjustes(prev => ({...prev, [clave]: { ...prev[clave], valor }}))
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Ajustes del sistema</h1>
          <div className="page-sub">Configuración global de reglas de negocio</div>
        </div>
      </div>

      <Toast message={toast}/>

      {loading ? (
        <div role="status" aria-label="Cargando" style={{display:"grid",gap:14,maxWidth:600}}>
          {Array.from({length:4}).map((_, i) => (
            <div key={i} className="card" style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:14}}>
              <div style={{flex:1,minWidth:0,display:"grid",gap:10}}>
                <Skeleton w={`${40 + ((i * 17) % 25)}%`} h={14}/>
                <Skeleton w={`${60 + ((i * 13) % 30)}%`} h={11}/>
                <Skeleton w={200} h={38} r={10}/>
              </div>
              <Skeleton w={84} h={34} r={10}/>
            </div>
          ))}
        </div>
      ) : (
        <div style={{display:"grid",gap:14,maxWidth:600}}>
          {Object.values(ajustes).sort((x, y) => orden(x.clave) - orden(y.clave)).map(a => (
            <div key={a.clave} className="card">
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:14}}>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontWeight:600,fontSize:14,marginBottom:4}}>{CONOCIDOS[a.clave]?.etiqueta || a.clave}</div>
                  {a.descripcion && (
                    <div style={{fontSize:12,color:"var(--text-3)",marginBottom:10,lineHeight:1.5}}>
                      {a.descripcion}
                    </div>
                  )}
                  <div style={{display:"flex",alignItems:"center",gap:8}}>
                    <input className="input" aria-label={CONOCIDOS[a.clave]?.etiqueta || a.clave}
                      type={CONOCIDOS[a.clave] ? "number" : "text"} inputMode={CONOCIDOS[a.clave] ? "decimal" : undefined}
                      min={CONOCIDOS[a.clave]?.min} max={CONOCIDOS[a.clave]?.max} value={a.valor}
                      onChange={e => update(a.clave, e.target.value)}
                      style={{maxWidth:CONOCIDOS[a.clave] ? 110 : 200}}/>
                    {CONOCIDOS[a.clave] && <span style={{fontSize:13,color:"var(--text-3)"}}>{CONOCIDOS[a.clave].unidad}</span>}
                  </div>
                </div>
                <button className="btn primary" disabled={saving}
                  onClick={()=>guardar(a.clave)}>
                  Guardar
                </button>
              </div>
            </div>
          ))}
          <div className="card">
            <div style={{fontWeight:600,fontSize:14,marginBottom:4}}>Recordatorios de anticipos sin comprobar</div>
            <div style={{fontSize:12,color:"var(--text-3)",marginBottom:12,lineHeight:1.5}}>
              Salen solos una vez al día, por la mañana. Cada aviso se manda una sola vez por anticipo, a quien lo pidió
              (o a quien administra sus viáticos si no tiene correo).
            </div>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:14,flexWrap:"wrap"}}>
              <div style={{fontSize:13}}>
                {!resumen ? "Sin información de avisos pendientes."
                  : !resumen.dias1 && !resumen.dias2 ? "Los dos avisos están desactivados."
                  : resumen.anticipos === 0 ? "Hoy no hay avisos por enviar."
                  : `Hoy ${resumen.anticipos === 1 ? "hay 1 anticipo" : `hay ${resumen.anticipos} anticipos`} con aviso por enviar, de ${resumen.personas === 1 ? "1 persona" : `${resumen.personas} personas`}${resumen.sinCorreo ? ` (${resumen.sinCorreo} sin correo a dónde avisar)` : ""}.`}
              </div>
              <button className="btn" disabled={enviando || !(resumen?.anticipos || resumen?.detenidas?.solicitudes)} onClick={enviarAhora}>
                {enviando ? "Enviando…" : "Enviar ahora"}
              </button>
            </div>
            <div style={{borderTop:"1px solid var(--border)",marginTop:14,paddingTop:14}}>
              <div style={{fontWeight:600,fontSize:14,marginBottom:4}}>Recordatorios de solicitudes detenidas</div>
              <div style={{fontSize:12,color:"var(--text-3)",marginBottom:8,lineHeight:1.5}}>
                A quien le toca autorizar (gerente), validar (administración) o pagar (tesorería) se le avisa cuando una solicitud
                lleva esperando los días configurados, y se le repite cada tantos días mientras siga detenida. Salen junto con los anteriores.
              </div>
              <div style={{fontSize:13}}>
                {!resumen?.detenidas ? "Sin información de avisos pendientes."
                  : !resumen.detenidas.dias ? "El aviso está desactivado."
                  : resumen.detenidas.solicitudes === 0 ? `Hoy no hay solicitudes con ${resumen.detenidas.dias} días o más de espera por avisar.`
                  : `Hoy ${resumen.detenidas.solicitudes === 1 ? "hay 1 solicitud detenida" : `hay ${resumen.detenidas.solicitudes} solicitudes detenidas`} por avisar, a ${resumen.detenidas.personas === 1 ? "1 persona" : `${resumen.detenidas.personas} personas`}${resumen.detenidas.sinCorreo ? ` (${resumen.detenidas.sinCorreo} sin correo: solo les llega el aviso en la app)` : ""}.`}
              </div>
            </div>
            <div style={{borderTop:"1px solid var(--border)",marginTop:14,paddingTop:14}}>
              <div style={{fontWeight:600,fontSize:14,marginBottom:4}}>Aviso de pólizas pendientes de capturar</div>
              <div style={{fontSize:12,color:"var(--text-3)",marginBottom:8,lineHeight:1.5}}>
                Martes, viernes y el último día del mes (si cae en domingo, el sábado anterior) se manda la lista de comprobaciones y
                reembolsos sin documento de SAP, separada por división, a administración, contadores y quienes tienen acceso a pólizas.
              </div>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:14,flexWrap:"wrap"}}>
                <div style={{fontSize:13}}>
                  {!resumen?.polizas ? "Sin información."
                    : resumen.polizas.polizas === 0 ? "No hay pólizas pendientes de capturar."
                    : `${resumen.polizas.polizas === 1 ? "Hay 1 póliza pendiente" : `Hay ${resumen.polizas.polizas} pólizas pendientes`} en ${resumen.polizas.divisiones === 1 ? "1 división" : `${resumen.polizas.divisiones} divisiones`}; la lista le llega a ${resumen.polizas.personas === 1 ? "1 persona" : `${resumen.polizas.personas} personas`}. ${resumen.polizas.motivo ? `Hoy toca envío (${resumen.polizas.motivo}).` : "Hoy no toca envío."}`}
                </div>
                <button className="btn" disabled={enviando || !resumen?.polizas?.polizas} onClick={enviarPolizas}>
                  {enviando ? "Enviando…" : "Enviar ahora"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

