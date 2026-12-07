"use client"
import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { fmtMXN } from "@/lib/format"
import { EmptyState } from "@/components/ui/EmptyState"
import { Users } from "lucide-react"
import { SkeletonCards } from "@/components/ui/Skeleton"
import { subordinados } from "../../../../../server/core/negocio"

export default function GerenteEquipoPage() {
  const router = useRouter()
  const [equipo, setEquipo] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  // Con el permiso "equipo completo" se incluye a quienes reportan a mis reportes, a cualquier nivel
  const [yo, setYo] = useState<string>("")
  const [nombres, setNombres] = useState<Record<string,string>>({})

  useEffect(()=>{
    const sb = createClient()
    sb.auth.getUser().then(async ({data:{user}})=>{
      if(!user) return
      setYo(user.id)
      const { data: todos } = await sb.from("usuarios").select("id,nombre,gerente_id,ver_arbol")
      const mapa: Record<string,string> = {}
      ;(todos||[]).forEach((u:any)=>{ mapa[u.id]=u.nombre })
      setNombres(mapa)
      const completo = (todos||[]).find((u:any)=>u.id===user.id)?.ver_arbol === true
      const ids = completo
        ? [...subordinados(todos||[], user.id)]
        : (todos||[]).filter((u:any)=>u.gerente_id===user.id).map((u:any)=>u.id)
      if (ids.length === 0) { setLoading(false); return }
      const { data } = await sb.from("usuarios").select("id,nombre,iniciales,correo,rol,division,gerente_id,solicitudes(id,status,monto,saldo_pendiente,tipo)")
        .in("id",ids).eq("activo",true).order("nombre")
      // Primero los reportes directos, luego el resto
      setEquipo((data||[]).sort((a:any,b:any)=>Number(b.gerente_id===user.id)-Number(a.gerente_id===user.id)))
      setLoading(false)
    })
  },[])

  return (
    <>
      <div className="page-head">
        <div><h1 className="page-title">Mi equipo</h1><div className="page-sub">{equipo.length} personas</div></div>
      </div>
      {loading ? (
        <SkeletonCards count={6} h={140} min={280}/>
      ) : equipo.length===0 ? (
        <EmptyState icon={Users} title="Sin equipo asignado" text="No tienes usuarios bajo tu gerencia"/>
      ) : (
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(280px,1fr))",gap:12}}>
          {equipo.map((u:any)=>{
            const sols = u.solicitudes||[]
            const activas = sols.filter((s:any)=>["solicitado","autorizado","liberado","parcial"].includes(s.status))
            const saldo = sols.filter((s:any)=>s.tipo==="anticipo"&&parseFloat(s.saldo_pendiente)>0)
              .reduce((a:number,s:any)=>a+(parseFloat(s.saldo_pendiente)||0),0)
            return (
              <div key={u.id} className="card">
                <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:12}}>
                  <div style={{width:40,height:40,borderRadius:"50%",background:"var(--accent-soft)",color:"var(--accent)",
                    display:"grid",placeItems:"center",fontSize:14,fontWeight:700,flexShrink:0}}>
                    {u.iniciales}
                  </div>
                  <div>
                    <div style={{fontWeight:600,fontSize:14}}>{u.nombre}</div>
                    <div style={{fontSize:11,color:"var(--text-3)"}}>{u.correo}</div>
                    {u.gerente_id!==yo && <div style={{fontSize:11,color:"var(--text-3)"}}>Reporta a {nombres[u.gerente_id]||"otra persona"}</div>}
                  </div>
                </div>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
                  {[
                    {label:"Solicitudes activas",value:activas.length,color:activas.length>0?"var(--warn)":undefined},
                    {label:"Saldo por comprobar",value:fmtMXN(saldo),color:saldo>0?"var(--danger)":undefined},
                  ].map(k=>(
                    <div key={k.label} style={{padding:"8px 10px",background:"var(--surface-2)",borderRadius:8}}>
                      <div style={{fontSize:16,fontWeight:700,color:k.color}}>{k.value}</div>
                      <div style={{fontSize:10,color:"var(--text-3)",marginTop:2}}>{k.label}</div>
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </>
  )
}

