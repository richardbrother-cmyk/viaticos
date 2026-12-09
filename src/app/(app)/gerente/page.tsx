"use client"

import { useState, useEffect, useCallback } from "react"
import { useRouter } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { fmtMXN, fmtFecha } from "@/lib/format"
import { registrarPaso } from "@/lib/notify"
import { sesion } from "@/lib/sesion"
import { recalcularAnticipo } from "@/lib/anticipos"
import { adminsPara, adminCubre, divisionesDe } from "../../../../server/core/negocio"
import { TipoBadge } from "@/components/ui/StatusBadge"
import { ResumenGasto, useResumenes } from "@/components/ui/ResumenGasto"
import { EmptyState } from "@/components/ui/EmptyState"
import { CheckCircle2, Check, RefreshCw, RotateCcw, Inbox, Banknote, Clock } from "lucide-react"
import { StatCards } from "@/components/ui/StatCards"
import { Dialog } from "@/components/ui/Dialog"
import type { Solicitud } from "@/types"
import { SkeletonList } from "@/components/ui/Skeleton"

function Separador({ titulo, n }: { titulo: string; n: number }) {
  return (
    <div style={{display:"flex",alignItems:"center",gap:10,margin:"6px 2px 0",fontSize:12,fontWeight:600,color:"var(--text-2)"}}>
      <span>{titulo} · {n}</span>
      <span style={{flex:1,height:1,background:"var(--border)"}}/>
    </div>
  )
}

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
  const [alcance, setAlcance] = useState<string[]>([])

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
    const { data: usrData } = await sb.from("usuarios").select("id, nombre, iniciales, rol, activo, administrado_por, division, gerente_id, divisiones_admin")
    const usrMap: Record<string,any> = {}
    ;(usrData||[]).forEach((u:any) => { usrMap[u.id] = u })
    setUsuarios(usrMap)

    let query = sb.from("solicitudes")
      .select("id, tipo, concepto, monto, fecha, status, usuario_id, saldo_pendiente, anticipo_ref")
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
    // Un administrador con divisiones asignadas ve las de esas divisiones y las de su propio equipo
    const yoRow = usrMap[user.id]
    const visibles = (data || []).filter((s: any) => userRol !== "admin" || usrMap[s.usuario_id]?.gerente_id === user.id || adminCubre(yoRow, usrMap[s.usuario_id]?.division))
    setAlcance(userRol === "admin" ? divisionesDe(yoRow) : [])
    const mapped: Solicitud[] = visibles.map((s: any) => ({
      id: s.id, tipo: s.tipo, concepto: s.concepto, usuario: s.usuario_id,
      monto: parseFloat(s.monto) || 0, fecha: new Date(s.fecha),
      status: s.status, saldoPendiente: parseFloat(s.saldo_pendiente) || 0, anticipoRef: s.anticipo_ref, cfdi: [],
    }))
    setSolicitudes(mapped)
    setLoading(false)
  }, [])

  useEffect(() => { loadPendientes() }, [loadPendientes])

  const aprobar = async (id: string) => {
    const s = solicitudes.find(x => x.id === id)
    if (!s) return
    setProcesando(id)
    const { error } = await createClient().from("solicitudes")
      .update({ status: "autorizado", ...(s.tipo === "anticipo" ? { saldo_pendiente: s.monto } : {}) })
      .eq("id", id)
    // El servidor la rechaza, por ejemplo, si quien autoriza es quien capturó la solicitud
    if (error) { setProcesando(null); await loadPendientes(); return }

    const solicitante = usuarios[s.usuario]
    // Se avisa a los administradores que tienen asignada la división del solicitante
    const admins = adminsPara(Object.values(usuarios).filter((u: any) => u.rol === "admin" && u.activo !== false), solicitante?.division).map((u: any) => u.id)
    // Bitácora y avisos (solicitante y administración) salen juntos, en un solo viaje
    const registro = registrarPaso(id, "autorizado", "Aprobado por gerente", [
      { ids: [s.usuario], titulo: "Solicitud autorizada", ruta: `/solicitudes/${id}`,
        cuerpo: `Tu ${s.tipo} de ${fmtMXN(s.monto)} fue autorizado por tu gerente. Pasa a validación de administración.` },
      { ids: admins, titulo: "Nueva solicitud por validar", ruta: "/admin/validar",
        cuerpo: `${solicitante?.nombre || "Usuario"} · ${fmtMXN(s.monto)} · ${s.concepto} · autorizada por gerente, requiere validación de administración` },
    ])
    setSolicitudes(prev => prev.filter(x => x.id !== id))
    setProcesando(null)
    await registro
  }

  const rechazar = async (id: string, devolver = false) => {
    if (!motivoRechazo.trim()) { setMotivoError(true); return }
    const s = solicitudes.find(x => x.id === id)
    if (!s) return
    setProcesando(id)
    const motivo = motivoRechazo.trim()
    const newStatus = devolver ? "devuelto" : "rechazado"
    const { error } = await createClient().from("solicitudes")
      .update({
        status: newStatus,
        motivo_rechazo: motivo,
        // Un anticipo rechazado ya no tiene saldo por comprobar
        ...(newStatus === "rechazado" && s.tipo === "anticipo" ? { saldo_pendiente: 0 } : {}),
      })
      .eq("id", id)
    if (error) { setProcesando(null); await loadPendientes(); return }
    // Una comprobación rechazada deja de contar: el anticipo recupera ese saldo
    if (newStatus === "rechazado" && s.tipo === "comprobacion" && s.anticipoRef) await recalcularAnticipo(s.anticipoRef)

    const registro = registrarPaso(id, newStatus, (s.tipo === "comprobacion" ? "Devuelto para corrección: " : "Rechazado: ") + motivo, [
      { ids: [s.usuario], tipo: "rechazo", ruta: `/solicitudes/${id}`,
        titulo: devolver ? "Solicitud devuelta para corrección" : "Solicitud rechazada",
        cuerpo: `Tu gerente ${devolver ? "devolvió" : "rechazó"} tu ${s.tipo} de ${fmtMXN(s.monto)}: ${motivo}` },
    ])
    setSolicitudes(prev => prev.filter(x => x.id !== id))
    setRechazandoId(null); setMotivoRechazo(""); setProcesando(null)
    await registro
  }

  // Primero lo de la gente que me reporta directamente; después el resto de lo que me toca
  const mias = solicitudes.filter(s => usuarios[s.usuario]?.gerente_id === userId)
  const otras = solicitudes.filter(s => usuarios[s.usuario]?.gerente_id !== userId)
  const grupos = [{ titulo: "Personas a tu cargo", items: mias }, { titulo: alcance.length > 0 ? "Resto de tus divisiones" : "Demás solicitudes", items: otras }].filter(g => g.items.length > 0)

  const resumenes = useResumenes(solicitudes.map(s => s.id))
  const totalPendiente = solicitudes.reduce((a, s) => a + s.monto, 0)
  const diasPromedio = solicitudes.length > 0
    ? Math.round(solicitudes.reduce((a, s) => a + (Date.now() - s.fecha.getTime()) / 86400000, 0) / solicitudes.length)
    : 0

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Por aprobar</h1>
          <div className="page-sub">{solicitudes.length} solicitudes pendientes{alcance.length > 0 && ` · división ${alcance.join(", ")} y tu equipo`}</div>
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
          {grupos.map(g => [
            grupos.length > 1 && <Separador key={g.titulo} titulo={g.titulo} n={g.items.length}/>,
            ...g.items.map(s => {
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
                    <ResumenGasto compacto rol={u?.rol || "usuario"} datos={resumenes[s.id]}/>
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
          }),
          ])}
        </div>
      )}
    </>
  )
}


