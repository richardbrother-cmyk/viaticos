"use client"

import { useState, useEffect, useCallback } from "react"
import { useRouter } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { fmtMXN, fmtFecha } from "@/lib/format"
import { notifyUsers } from "@/lib/notify"
import { sesion } from "@/lib/sesion"
import { TipoBadge } from "@/components/ui/StatusBadge"
import { EmptyState } from "@/components/ui/EmptyState"
import { CheckCircle2, Check, RefreshCw, RotateCcw, Inbox, Banknote, Clock } from "lucide-react"
import { StatCards } from "@/components/ui/StatCards"
import { Dialog } from "@/components/ui/Dialog"
import type { Solicitud } from "@/types"
import { SkeletonList } from "@/components/ui/Skeleton"

export default function GerenteBandejaPage() {
  const router = useRouter()
  const [solicitudes, setSolicitudes] = useState<Solicitud[]>([])
  const [usuarios, setUsuarios] = useState<Record<string,any>>({})
  const [loading, setLoading] = useState(true)
  const [procesando, setProcesando] = useState<string | null>(null)
  const [motivoRechazo, setMotivoRechazo] = useState("")
  const [motivoError, setMotivoError] = useState(false)
  const [rechazandoId, setRechazandoId] = useState<string | null>(null)
  const [userId, setUserId] = useState<string | null>(null)
  const [rol, setRol] = useState<string>("")

  const loadPendientes = useCallback(async () => {
    const sb = createClient()
    const { data: { user } } = await sb.auth.getUser()
    if (!user) return

    setUserId(user.id)
    const { data: perfil } = await sb.from("usuarios")
      .select("rol").eq("id", user.id).single()
    const userRol = perfil?.rol || ""
    setRol(userRol)

    // Load all users map for name lookup
    const { data: usrData } = await sb.from("usuarios").select("id, nombre, iniciales, rol, administrado_por")
    const usrMap: Record<string,any> = {}
    ;(usrData||[]).forEach((u:any) => { usrMap[u.id] = u })
    setUsuarios(usrMap)

    let query = sb.from("solicitudes")
      .select("id, tipo, concepto, monto, fecha, status, usuario_id, saldo_pendiente")
      .eq("status", "solicitado")
      .order("fecha", { ascending: true })

    if (userRol !== "admin") {
      const { data: equipo } = await sb.from("usuarios")
        .select("id").eq("gerente_id", user.id)
      const teamIds = (equipo || []).map((u: any) => u.id)
      if (teamIds.length === 0) { setLoading(false); return }
      query = query.in("usuario_id", teamIds)
    }

    const { data } = await query
    const mapped: Solicitud[] = (data || []).map((s: any) => ({
      id: s.id, tipo: s.tipo, concepto: s.concepto, usuario: s.usuario_id,
      monto: parseFloat(s.monto) || 0, fecha: new Date(s.fecha),
      status: s.status, saldoPendiente: parseFloat(s.saldo_pendiente) || 0, cfdi: [],
    }))
    setSolicitudes(mapped)
    setLoading(false)
  }, [])

  useEffect(() => { loadPendientes() }, [loadPendientes])

  const aprobar = async (id: string) => {
    setProcesando(id)
    const sb = createClient()
    const s = solicitudes.find(x => x.id === id)
    if (!s) return
    const { error } = await sb.from("solicitudes")
      .update({ status: "autorizado", ...(s.tipo === "anticipo" ? { saldo_pendiente: s.monto } : {}) })
      .eq("id", id)
    // El servidor la rechaza, por ejemplo, si quien autoriza es quien capturó la solicitud
    if (error) { setProcesando(null); await loadPendientes(); return }
    await sb.from("bitacora").insert({
      solicitud_id: id, accion: "autorizado", usuario_id: userId,
      detalle: "Aprobado por gerente", ts: new Date().toISOString(),
    })
    // Notify solicitante — en la app y por correo
    const cuerpoSolicitante = `Tu ${s.tipo} de ${fmtMXN(s.monto)} fue autorizado por tu gerente. Pasa a validación de administración.`
    try {
      await sb.from("notificaciones").insert({
        usuario_id: s.usuario, titulo: "Solicitud autorizada",
        cuerpo: cuerpoSolicitante, tipo: "aprobacion",
        leida: false, solicitud_id: id, created_at: new Date().toISOString(),
      })
    } catch {}
    await notifyUsers([s.usuario], "Solicitud autorizada", cuerpoSolicitante, `/solicitudes/${id}`)

    // Notify all admins — por correo y en la app
    try {
      const { data: admins } = await sb.from("usuarios")
        .select("id").eq("rol","admin").eq("activo",true)
      if (admins?.length) {
        const solicitante = usuarios[s.usuario]
        // Aviso por correo
        await notifyUsers(
          admins.map((a:any) => a.id),
          "Nueva solicitud por validar",
          `${solicitante?.nombre || "Usuario"} · ${fmtMXN(s.monto)} · autorizada por gerente, requiere validación de administración`,
          "/admin/validar"
        )
        // In-app bell notification for each admin
        await sb.from("notificaciones").insert(
          admins.map((a:any) => ({
            usuario_id: a.id,
            titulo: "Pendiente: validación admin",
            cuerpo: `${solicitante?.nombre || "Usuario"} · ${fmtMXN(s.monto)} · ${s.concepto}`,
            tipo: "aprobacion",
            leida: false,
            solicitud_id: id,
            created_at: new Date().toISOString(),
          }))
        )
      }
    } catch(e) { console.warn("[Notify admins]", e) }

    setSolicitudes(prev => prev.filter(x => x.id !== id))
    setProcesando(null)
  }

  const rechazar = async (id: string, devolver = false) => {
    if (!motivoRechazo.trim()) { setMotivoError(true); return }
    setProcesando(id)
    const sb = createClient()
    const s = solicitudes.find(x => x.id === id)
    const newStatus = devolver ? "devuelto" : "rechazado"
    await sb.from("solicitudes")
      .update({
        status: newStatus,
        motivo_rechazo: motivoRechazo.trim(),
        // Reset saldo_pendiente to 0 on rejected anticipos
        ...(newStatus === "rechazado" && s?.tipo === "anticipo" ? { saldo_pendiente: 0 } : {}),
      })
      .eq("id", id)
    await sb.from("bitacora").insert({
      solicitud_id: id, accion: newStatus, usuario_id: userId,
      detalle: (s?.tipo==="comprobacion"?"Devuelto para corrección: ":"Rechazado: ") + motivoRechazo.trim(), ts: new Date().toISOString(),
    })
    const tituloRechazo = devolver ? "Solicitud devuelta para corrección" : "Solicitud rechazada"
    const cuerpoRechazo = `Tu gerente ${devolver ? "devolvió" : "rechazó"} tu ${s?.tipo || "solicitud"} de ${fmtMXN(s?.monto || 0)}: ${motivoRechazo.trim()}`
    try {
      await sb.from("notificaciones").insert({
        usuario_id: s?.usuario, titulo: tituloRechazo,
        cuerpo: cuerpoRechazo, tipo: "rechazo",
        leida: false, solicitud_id: id, created_at: new Date().toISOString(),
      })
    } catch {}
    if (s?.usuario) await notifyUsers([s.usuario], tituloRechazo, cuerpoRechazo, `/solicitudes/${id}`)
    setSolicitudes(prev => prev.filter(x => x.id !== id))
    setRechazandoId(null); setMotivoRechazo(""); setProcesando(null)
  }

  const totalPendiente = solicitudes.reduce((a, s) => a + s.monto, 0)
  const diasPromedio = solicitudes.length > 0
    ? Math.round(solicitudes.reduce((a, s) => a + (Date.now() - s.fecha.getTime()) / 86400000, 0) / solicitudes.length)
    : 0

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Por aprobar</h1>
          <div className="page-sub">{solicitudes.length} solicitudes pendientes</div>
        </div>
        <button className="btn ghost" onClick={loadPendientes}><RefreshCw size={15} strokeWidth={2}/> Actualizar</button>
      </div>

      {/* KPIs */}
      <StatCards loading={loading} items={[
        { label:"Pendientes",    icon:Inbox,    value:solicitudes.length,    color:solicitudes.length>0?"var(--warn)":"var(--success)" },
        { label:"Monto total",   icon:Banknote, value:fmtMXN(totalPendiente) },
        { label:"Días en espera", icon:Clock,   value:`${diasPromedio} d`,  color:diasPromedio>3?"var(--danger)":undefined, hint:"promedio" },
      ]}/>

      {/* Modal rechazo */}
      <Dialog open={!!rechazandoId} size="md" dismissible={!procesando}
        onClose={()=>{setRechazandoId(null);setMotivoRechazo("");setMotivoError(false)}}
        title="Rechazar solicitud"
        description={solicitudes.find(s=>s.id===rechazandoId)?.concepto}
        footer={<>
          <button className="btn ghost" onClick={()=>{setRechazandoId(null);setMotivoRechazo("");setMotivoError(false)}}>Cancelar</button>
          {rechazandoId && solicitudes.find(s=>s.id===rechazandoId)?.tipo !== "anticipo" && (
            <button className="btn warn" onClick={()=>rechazar(rechazandoId, true)} disabled={!!procesando}>
              <RotateCcw size={15} strokeWidth={2}/> Devolver para corrección
            </button>
          )}
          <button className="btn danger" onClick={()=>rechazandoId && rechazar(rechazandoId, false)} disabled={!!procesando}>
            {procesando?"Procesando…":"Rechazar definitivo"}
          </button>
        </>}>
        <div className="field">
          <label htmlFor="motivo-rechazo">Motivo<span className="req">*</span></label>
          <textarea id="motivo-rechazo" className="input" rows={3} value={motivoRechazo}
            onChange={e=>{setMotivoRechazo(e.target.value); if (e.target.value.trim()) setMotivoError(false)}}
            placeholder="Explica brevemente el motivo; la persona lo verá en su solicitud."
            aria-invalid={motivoError}
            style={{resize:"vertical", borderColor: motivoError ? "var(--danger)" : undefined}}/>
          {motivoError && <div className="field-hint" style={{color:"var(--danger)"}}>Escribe el motivo para continuar.</div>}
        </div>
      </Dialog>

      {/* Lista */}
      {loading ? (
        <SkeletonList rows={5}/>
      ) : solicitudes.length===0 ? (
        <EmptyState icon={CheckCircle2} tone="success" title="Bandeja al día" text="No hay solicitudes pendientes de autorizar"/>
      ) : (
        <div style={{display:"flex",flexDirection:"column",gap:10}}>
          {solicitudes.map(s => {
            const u = usuarios[s.usuario]
            const dias = Math.floor((Date.now()-s.fecha.getTime())/86400000)
            return (
              <div key={s.id} className="card" style={{cursor:"pointer"}}
                onClick={()=>router.push(`/solicitudes/${s.id}`)}>
                <div className="aprob-fila" style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:12}}>
                  <div style={{flex:1,minWidth:0}}>
                    {/* Tipo + folio + días */}
                    <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:6,flexWrap:"wrap"}}>
                      <TipoBadge tipo={s.tipo}/>
                      <span className="mono" style={{fontSize:11,color:"var(--text-3)"}}>{s.id}</span>
                      {dias>2&&(
                        <span style={{fontSize:10,padding:"1px 7px",borderRadius:10,
                          background:"var(--danger-soft)",color:"var(--danger)",fontWeight:600}}>
                          {dias}d esperando
                        </span>
                      )}
                    </div>
                    {/* Usuario */}
                    {u && (
                      <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:4}}>
                        <div style={{width:22,height:22,borderRadius:"50%",background:"var(--accent-soft)",
                          color:"var(--accent)",display:"grid",placeItems:"center",fontSize:9,fontWeight:700,flexShrink:0}}>
                          {u.iniciales}
                        </div>
                        <span style={{fontSize:12,fontWeight:600,color:"var(--text-2)"}}>{u.nombre}</span>
                        <span style={{fontSize:10,color:"var(--text-3)",textTransform:"capitalize"}}>{u.rol}</span>
                      </div>
                    )}
                    {/* Concepto */}
                    <div className="aprob-concepto" style={{fontSize:13,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                      {s.concepto}
                    </div>
                    <div style={{fontSize:11,color:"var(--text-3)",marginTop:2}}>{fmtFecha(s.fecha)}</div>
                  </div>
                  <div className="aprob-lado" style={{textAlign:"right",flexShrink:0}}>
                    <div className="aprob-monto" style={{fontSize:18,fontWeight:700,marginBottom:8}}>{fmtMXN(s.monto)}</div>
                    <div style={{display:"flex",gap:6}} onClick={e=>e.stopPropagation()}>
                      <button className="btn sm ghost"
                        style={{color:"var(--danger)",borderColor:"var(--danger)"}}
                        disabled={procesando===s.id}
                        onClick={()=>setRechazandoId(s.id)}>
                        Rechazar
                      </button>
{u?.administrado_por && u.administrado_por === sesion()?.real?.id ? (
                        <span style={{fontSize:12,color:"var(--text-3)",maxWidth:170,textAlign:"left",lineHeight:1.35}}>
                          Tú capturas sus viáticos: debe autorizarla otra persona
                        </span>
                      ) : (
                      <button className="btn sm primary"
                        disabled={procesando===s.id}
                        onClick={()=>aprobar(s.id)}>
                        {procesando===s.id?"…":<><Check size={14} strokeWidth={2}/> Aprobar</>}
                      </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </>
  )
}


