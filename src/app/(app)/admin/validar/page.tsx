"use client"
import { useState, useEffect, useCallback } from "react"
import { useRouter } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { fmtMXN, fmtFecha } from "@/lib/format"
import { TipoBadge } from "@/components/ui/StatusBadge"
import { registrarPaso } from "@/lib/notify"
import { sesion } from "@/lib/sesion"
import { recalcularAnticipo, generarReembolsoExcedente } from "@/lib/anticipos"
import { adminCubre, adminsPara, divisionesDe } from "../../../../../server/core/negocio"
import { ResumenGasto, useResumenes } from "@/components/ui/ResumenGasto"
import { EmptyState } from "@/components/ui/EmptyState"
import { CheckCircle2, Check, RefreshCw, Inbox, Banknote, Clock, RotateCcw } from "lucide-react"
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

export default function AdminValidarPage() {
  const router = useRouter()
  const [solicitudes, setSolicitudes] = useState<Solicitud[]>([])
  const [usuarios,    setUsuarios]    = useState<Record<string,any>>({})
  const [loading,     setLoading]     = useState(true)
  const [procesando,  setProcesando]  = useState<string|null>(null)
  const [rechazandoId,setRechazandoId]= useState<string|null>(null)
  const [motivo,      setMotivo]      = useState("")
  const [motivoError, setMotivoError] = useState(false)
  const [userId,      setUserId]      = useState<string|null>(null)
  const [alcance,     setAlcance]     = useState<string[]>([])

  const load = useCallback(async () => {
    const sb = createClient()
    const { data: { user } } = await sb.auth.getUser()
    if (!user) return
    setUserId(user.id)
    const [solRes, usrRes] = await Promise.all([
      sb.from("solicitudes")
        .select("id,tipo,concepto,monto,fecha,status,usuario_id,saldo_pendiente,anticipo_ref")
        .eq("status","autorizado")
        .order("fecha",{ascending:true}),
      sb.from("usuarios").select("id,nombre,iniciales,rol,activo,gerente_id,administrado_por,division,divisiones_admin"),
    ])
    const map: Record<string,any> = {}
    ;(usrRes.data||[]).forEach((u:any)=>{ map[u.id]=u })
    setUsuarios(map)
    // Con divisiones asignadas, solo se muestran las solicitudes de esas divisiones
    const yoRow = map[user.id]
    setAlcance(divisionesDe(yoRow))
    setSolicitudes((solRes.data||[]).filter((s:any)=>adminCubre(yoRow, map[s.usuario_id]?.division)).map((s:any)=>({
      id:s.id,tipo:s.tipo,concepto:s.concepto,usuario:s.usuario_id,
      monto:parseFloat(s.monto)||0,fecha:new Date(s.fecha),
      status:s.status,saldoPendiente:parseFloat(s.saldo_pendiente)||0,anticipoRef:s.anticipo_ref,cfdi:[],
    })))
    setLoading(false)
  },[])

  useEffect(()=>{ load() },[load])

  const validar = async (id: string) => {
    const s = solicitudes.find(x=>x.id===id)
    if (!s) return
    setProcesando(id)
    const { error } = await createClient().from("solicitudes")
      .update({ status:"validado", ...(s.tipo==="anticipo"?{saldo_pendiente:s.monto}:{}) })
      .eq("id",id)
    // El servidor la rechaza, por ejemplo, si quien valida es quien capturó la solicitud
    if (error) { setProcesando(null); await load(); return }
    await generarReembolsoExcedente(id)

    // Solo los tesoreros que tienen asignada la división del solicitante (todos, si ninguno la tiene)
    const tesoreria = adminsPara(Object.values(usuarios).filter((u:any)=>u.rol==="tesoreria" && u.activo!==false) as any[], usuarios[s.usuario]?.division).map((u:any)=>u.id)
    // Bitácora y avisos (tesorería y solicitante) salen juntos, en un solo viaje
    const registro = registrarPaso(id, "validado", "Validado por administrador — listo para tesorería", [
      { ids: tesoreria, titulo: "Nueva solicitud para liberar", ruta: "/tesoreria", tipo: "liberacion",
        cuerpo: `${usuarios[s.usuario]?.nombre||"Usuario"} · ${fmtMXN(s.monto)} · ${s.concepto}` },
      { ids: [s.usuario], titulo: "Solicitud validada", ruta: `/solicitudes/${id}`,
        cuerpo: `Administración validó tu ${s.tipo} de ${fmtMXN(s.monto)}. Tesorería procederá con el pago.` },
    ])
    setSolicitudes(prev=>prev.filter(x=>x.id!==id))
    setProcesando(null)
    await registro
  }

  const rechazar = async (id: string, devolver = false) => {
    if (!motivo.trim()) { setMotivoError(true); return }
    const s = solicitudes.find(x=>x.id===id)
    if (!s) return
    setProcesando(id)
    const texto = motivo.trim()
    const newStatus = devolver ? "devuelto" : "rechazado"
    const esComp = s.tipo === "comprobacion"
    const { error } = await createClient().from("solicitudes")
      .update({
        status: newStatus,
        motivo_rechazo: `[Admin] ${texto}`,
        ...(newStatus === "rechazado" && s.tipo === "anticipo" ? { saldo_pendiente: 0 } : {}),
      })
      .eq("id",id)
    if (error) { setProcesando(null); await load(); return }
    // Una comprobación rechazada deja de contar: el anticipo recupera ese saldo
    if (newStatus === "rechazado" && esComp && s.anticipoRef) await recalcularAnticipo(s.anticipoRef)

    const registro = registrarPaso(id, devolver ? "devuelto" : "rechazado", `${devolver?"Devuelto para corrección":"Rechazado"} por admin: ${texto}`, [
      { ids: [s.usuario], tipo: "rechazo", ruta: `/solicitudes/${id}`,
        titulo: devolver ? "Solicitud devuelta para corrección" : "Solicitud rechazada por administración",
        cuerpo: `Administración ${devolver ? "devolvió" : "rechazó"} tu ${s.tipo} de ${fmtMXN(s.monto)}: ${texto}${devolver ? ". Entra a la solicitud para corregirla y reenviarla." : ""}` },
    ])
    setSolicitudes(prev=>prev.filter(x=>x.id!==id))
    setRechazandoId(null); setMotivo(""); setMotivoError(false); setProcesando(null)
    await registro
  }

  // Primero lo de la gente que me reporta directamente; después el resto de lo que me toca
  const mias = solicitudes.filter(s => usuarios[s.usuario]?.gerente_id === userId)
  const otras = solicitudes.filter(s => usuarios[s.usuario]?.gerente_id !== userId)
  const grupos = [{ titulo: "Personas a tu cargo", items: mias }, { titulo: alcance.length > 0 ? "Resto de tus divisiones" : "Demás solicitudes", items: otras }].filter(g => g.items.length > 0)

  const resumenes = useResumenes(solicitudes.map(s => s.id))
  const totalPendiente = solicitudes.reduce((a,s)=>a+s.monto,0)
  const diasPromedio = solicitudes.length>0
    ? Math.round(solicitudes.reduce((a,s)=>a+(Date.now()-s.fecha.getTime())/86400000,0)/solicitudes.length) : 0

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Validación Admin</h1>
          <div className="page-sub">Aprobación final antes de tesorería · {solicitudes.length} pendientes{alcance.length > 0 && ` · ${alcance.length === 1 ? "división" : "divisiones"} ${alcance.join(", ")}`}</div>
        </div>
        <button className="btn ghost" onClick={load}><RefreshCw size={15} strokeWidth={2}/> Actualizar</button>
      </div>

      {/* KPIs */}
      <StatCards loading={loading} items={[
        {label:"Pendientes",     icon:Inbox,    value:solicitudes.length,    color:solicitudes.length>0?"var(--warn)":"var(--success)"},
        {label:"Monto total",    icon:Banknote, value:fmtMXN(totalPendiente)},
        {label:"Días en espera", icon:Clock,    value:`${diasPromedio} d`,  color:diasPromedio>2?"var(--danger)":undefined, hint:"promedio"},
      ]}/>

      {/* Modal rechazo */}
      <Dialog open={!!rechazandoId} size="md" dismissible={!procesando}
        onClose={()=>{setRechazandoId(null);setMotivo("");setMotivoError(false)}}
        title="Rechazar solicitud"
        description={solicitudes.find(s=>s.id===rechazandoId)?.concepto}
        footer={<>
          <button className="btn ghost" onClick={()=>{setRechazandoId(null);setMotivo("");setMotivoError(false)}}>Cancelar</button>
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
          <label htmlFor="motivo-rechazo-admin">Motivo<span className="req">*</span></label>
          <textarea id="motivo-rechazo-admin" className="input" rows={3} value={motivo}
            onChange={e=>{setMotivo(e.target.value); if (e.target.value.trim()) setMotivoError(false)}}
            placeholder="Motivo del rechazo…"
            aria-invalid={motivoError}
            style={{resize:"vertical", borderColor: motivoError ? "var(--danger)" : undefined}}/>
          {motivoError && <div className="field-hint" style={{color:"var(--danger)"}}>Escribe el motivo para continuar.</div>}
        </div>
      </Dialog>

      {loading?(
        <SkeletonList rows={5}/>
      ):solicitudes.length===0?(
        <EmptyState icon={CheckCircle2} tone="success" title="Todo validado" text="No hay solicitudes pendientes de validación admin"/>
      ):(
        <div style={{display:"flex",flexDirection:"column",gap:10}}>
          {grupos.map(g => [
            grupos.length > 1 && <Separador key={g.titulo} titulo={g.titulo} n={g.items.length}/>,
            ...g.items.map(s=>{
            const u = usuarios[s.usuario]
            const gerente = u?.gerente_id ? usuarios[u.gerente_id] : null
            const dias = Math.floor((Date.now()-s.fecha.getTime())/86400000)
            return (
              <div key={s.id} className="card" style={{cursor:"pointer"}}
                onClick={()=>router.push(`/solicitudes/${s.id}`)}>
                <div className="aprob-fila" style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:12}}>
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:6,flexWrap:"wrap"}}>
                      <TipoBadge tipo={s.tipo}/>
                      <span className="mono" style={{fontSize:11,color:"var(--text-3)"}}>{s.id}</span>
                      {dias>1&&<span style={{fontSize:10,padding:"1px 7px",borderRadius:10,
                        background:"var(--warn-soft)",color:"var(--warn)",fontWeight:600}}>
                        {dias}d
                      </span>}
                      {/* Already approved by gerente badge */}
                      <span style={{fontSize:10,padding:"1px 7px",borderRadius:10,display:"inline-flex",alignItems:"center",gap:3,
                        background:"var(--success-soft)",color:"var(--success)",fontWeight:600}}>
                        <Check size={11} strokeWidth={2.5}/> Aut. Gerente
                      </span>
                    </div>
                    {/* Solicitante */}
                    {u&&(
                      <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:4}}>
                        <div style={{width:22,height:22,borderRadius:"50%",background:"var(--accent-soft)",
                          color:"var(--accent)",display:"grid",placeItems:"center",fontSize:9,fontWeight:700}}>
                          {u.iniciales}
                        </div>
                        <span style={{fontSize:12,fontWeight:600,color:"var(--text-2)"}}>{u.nombre}</span>
                        {gerente&&<span style={{fontSize:10,color:"var(--text-3)"}}>· Ger: {gerente.nombre}</span>}
                      </div>
                    )}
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
                        onClick={()=>setRechazandoId(s.id)}>Rechazar</button>
{u?.administrado_por && u.administrado_por === sesion()?.real?.id ? (
                        <span style={{fontSize:12,color:"var(--text-3)",maxWidth:170,textAlign:"left",lineHeight:1.35}}>
                          Tú capturas sus viáticos: debe validarla otra persona
                        </span>
                      ) : (
                      <button className="btn sm primary"
                        disabled={procesando===s.id}
                        onClick={()=>validar(s.id)}>
                        {procesando===s.id?"…":<><Check size={14} strokeWidth={2}/> Validar</>}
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


