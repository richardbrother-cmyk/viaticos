"use client"
import { useState, useEffect, useCallback } from "react"
import { createClient } from "@/lib/supabase/client"
import { useUsuario } from "@/lib/UsuarioContext"
import { esDemo, MSG_DEMO_BLOQUEADO, rolesAsignables } from "@/lib/permisos"
import { Toast } from "@/components/ui/Toast"
import { Dialog } from "@/components/ui/Dialog"
import { useConfirm } from "@/components/ui/Confirm"
import { Plus, X, Download, Upload } from "lucide-react"
import { SkeletonList } from "@/components/ui/Skeleton"
import { adminUsuarios } from "@/lib/api"
import { CargaMasivaUsuarios, exportarUsuarios } from "@/components/UsuariosMasivo"


// Alta y baja de usuarios pasan por el servidor, que aplica las reglas de administración.
const callWorker = (action: string, payload: any) => adminUsuarios(action, payload)

const ROL_COLOR: Record<string,string> = {
  admin:"var(--accent)",gerente:"var(--success)",tesoreria:"#60a5fa",contador:"#c084fc",usuario:"var(--text-3)"
}


const FormField = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="field">
    <label>{label}</label>
    {children}
  </div>
)

export default function AdminUsuariosPage() {
  const usuarioActual = useUsuario()
  const soyDemo = esDemo(usuarioActual.rol)
  const ROLES = rolesAsignables(usuarioActual.rol)
  const confirm = useConfirm()
  const [usuarios, setUsuarios] = useState<any[]>([])
  const [centros, setCentros] = useState<any[]>([])
  const [divisiones, setDivisiones] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [editando, setEditando] = useState<any|null>(null)
  const [creando, setCreando] = useState(false)
  const [nuevoForm, setNuevoForm] = useState({ numero_empleado:"", nombre:"", correo:"", rol:"usuario", centro_id:"", gerente_id:"", division:"4105", sinCorreo:false, administrado_por:"", acceso_polizas:false, ver_todo:false, ver_arbol:false, divisiones_admin:"" })
  const [guardando, setGuardando] = useState(false)
  const [cargaMasiva, setCargaMasiva] = useState(false)
  const [busqueda, setBusqueda] = useState("")
  const [toast, setToast] = useState<string|null>(null)

  const showToast = (m:string) => { setToast(m); setTimeout(()=>setToast(null),3500) }

  const load = useCallback(async () => {
    const sb = createClient()
    const [u,c] = await Promise.all([
      sb.from("usuarios").select("*").eq("activo",true).order("nombre"),
      sb.from("centros").select("id,nombre").eq("activo",true).order("nombre"),
    ])
    setUsuarios(u.data||[]); setCentros(c.data||[]); const { data: dataD } = await sb.from("divisiones").select("*").eq("activo", true).order("codigo"); setDivisiones(dataD || []); setLoading(false)
  },[])
  useEffect(()=>{ load() },[load])

  const guardar = async () => {
    if (!editando) return
    if (!editando.centro_id) { showToast("⚠ Debe asignar un Centro de beneficio al usuario"); return }
    // Quien no tenía correo puede recibir uno (y entonces ya nadie le administra) o seguir administrado
    const correoNuevo = String(editando.correoNuevo || "").trim().toLowerCase()
    if (!editando.correo && correoNuevo && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correoNuevo)) { showToast("⚠ El correo no es válido"); return }
    if (!editando.correo && !correoNuevo && !editando.administrado_por) { showToast("⚠ Escribe su correo o elige quién administra sus viáticos"); return }
    setGuardando(true)
    const sb = createClient()
    const row = {
      nombre:editando.nombre, rol:editando.rol, numero_empleado:(editando.numero_empleado||"").trim()||null,
      centro_id:editando.centro_id||null, gerente_id:editando.gerente_id||null,
      ...(!editando.correo ? (correoNuevo ? { correo: correoNuevo, administrado_por: null } : { administrado_por: editando.administrado_por || null }) : {}),
      acceso_polizas: !!editando.correo && editando.acceso_polizas === true,
      ver_todo: !!editando.correo && editando.ver_todo === true,
      ver_arbol: !!editando.correo && editando.ver_arbol === true,
      divisiones_admin: ["admin", "tesoreria"].includes(editando.rol) ? (editando.divisiones_admin || null) : null,
      division:editando.division||"4105", clabe:editando.clabe||null, banco:editando.banco||null,
      iniciales:editando.nombre.split(" ").map((p:string)=>p[0]).slice(0,2).join("").toUpperCase(),
    }
    const { error } = await sb.from("usuarios").update(row).eq("id",editando.id)
    if (error) showToast("⚠ "+error.message)
    else { showToast("✓ Actualizado"); await load() }
    setEditando(null); setGuardando(false)
  }

  const crearUsuario = async () => {
    const { numero_empleado,nombre,correo,rol,centro_id,gerente_id,division,sinCorreo,administrado_por,acceso_polizas,ver_todo,ver_arbol,divisiones_admin } = nuevoForm
    if (!centro_id) { showToast("⚠ Debe asignar un Centro de beneficio al usuario"); return }
    if (!numero_empleado.trim()) { showToast("⚠ El número de empleado es obligatorio"); return }
    if (!nombre.trim()) { showToast("⚠ El nombre es obligatorio"); return }
    if (sinCorreo ? !administrado_por : !correo.trim()) { showToast(sinCorreo ? "⚠ Elige quién administra sus viáticos" : "⚠ El correo es obligatorio"); return }
    setGuardando(true)
    try {
      await callWorker("createUser", { numero_empleado:numero_empleado.trim(),nombre,email:sinCorreo?"":correo,rol:sinCorreo?"usuario":rol,administrado_por:sinCorreo?administrado_por:null,acceso_polizas:!sinCorreo&&acceso_polizas,ver_todo:!sinCorreo&&ver_todo,ver_arbol:!sinCorreo&&ver_arbol,centro:centro_id||null,gerente:gerente_id||null,division })
      showToast("✓ Usuario creado")
      setCreando(false)
      setNuevoForm({ numero_empleado:"",nombre:"",correo:"",rol:"usuario",centro_id:"",gerente_id:"",division:"4105",sinCorreo:false,administrado_por:"",acceso_polizas:false,ver_todo:false, ver_arbol:false,divisiones_admin:"" })
      await load()
    } catch(e:any) { showToast("⚠ "+e.message) }
    setGuardando(false)
  }

  const desactivar = async (id:string, nombre:string) => {
    if (soyDemo) { showToast(MSG_DEMO_BLOQUEADO); return }
    if (!(await confirm({ title:`¿Desactivar a ${nombre}?`, text:"Dejará de poder entrar; puedes reactivarle después.", confirmLabel:"Desactivar", tone:"danger" }))) return
    const sb = createClient()
    await sb.from("usuarios").update({ activo:false }).eq("id",id)
    showToast("Usuario desactivado")
    await load()
  }

  const filtrados = usuarios.filter(u =>
    !busqueda || u.nombre?.toLowerCase().includes(busqueda.toLowerCase()) ||
    u.correo?.toLowerCase().includes(busqueda.toLowerCase()) ||
    String(u.numero_empleado||"").includes(busqueda) ||
    u.rol?.toLowerCase().includes(busqueda.toLowerCase()))



  return (
    <>
      <div className="page-head">
        <div><h1 className="page-title">Usuarios</h1><div className="page-sub">{usuarios.length} registrados</div></div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
          <button className="btn" onClick={async()=>{ const n = await exportarUsuarios(); showToast(`✓ ${n} usuarios exportados`) }} title="Descarga todos los usuarios, activos e inactivos, en un archivo CSV">
            <Download size={15} strokeWidth={2}/> Exportar
          </button>
          {!soyDemo && <button className="btn" onClick={()=>setCargaMasiva(true)}><Upload size={15} strokeWidth={2}/> Carga masiva</button>}
          <button className="btn primary" onClick={()=>setCreando(true)}><Plus size={15} strokeWidth={2}/> Nuevo usuario</button>
        </div>
      </div>

      <CargaMasivaUsuarios open={cargaMasiva} onClose={()=>setCargaMasiva(false)}
        onListo={async r => { setCargaMasiva(false); showToast(`✓ Carga terminada: ${r.nuevos} nuevos, ${r.actualizados} actualizados`); await load() }}/>

      <Toast message={toast}/>

      {/* Modal nuevo usuario */}
      <Dialog open={creando} onClose={()=>setCreando(false)} title="Nuevo usuario" dismissible={!guardando}
        footer={<>
          <button className="btn ghost" onClick={()=>setCreando(false)}>Cancelar</button>
          <button className="btn primary" onClick={crearUsuario} disabled={guardando}>{guardando?"Guardando…":"Guardar"}</button>
        </>}>
        <div className="form-grid cols-2">
          <FormField label="Número de empleado *">
            <input className="input mono" inputMode="numeric" value={nuevoForm.numero_empleado} onChange={e=>setNuevoForm({...nuevoForm,numero_empleado:e.target.value})}/>
          </FormField>
          <FormField label="Nombre completo">
            <input className="input" value={nuevoForm.nombre} onChange={e=>setNuevoForm({...nuevoForm,nombre:e.target.value})}/>
          </FormField>
          {nuevoForm.sinCorreo ? (
            <FormField label="Quién administra sus viáticos *">
              <select className="select" value={nuevoForm.administrado_por} onChange={e=>setNuevoForm({...nuevoForm,administrado_por:e.target.value})} style={{borderColor:!nuevoForm.administrado_por?"var(--danger)":"var(--border)"}}>
                <option value="">— Elegir —</option>
                {usuarios.filter(u=>u.correo).map((u:any)=><option key={u.id} value={u.id}>{u.nombre}</option>)}
              </select>
            </FormField>
          ) : (
            <FormField label="Correo de Google de la organización">
              <input className="input" type="email" placeholder="nombre@empresa.com" value={nuevoForm.correo} onChange={e=>setNuevoForm({...nuevoForm,correo:e.target.value})}/>
            </FormField>
          )}
          <label style={{gridColumn:"1 / -1",display:"flex",gap:8,alignItems:"flex-start",fontSize:13,color:"var(--text-2)",cursor:"pointer"}}>
            <input type="checkbox" checked={nuevoForm.sinCorreo} onChange={e=>setNuevoForm({...nuevoForm,sinCorreo:e.target.checked,rol:e.target.checked?"usuario":nuevoForm.rol})} style={{marginTop:3}}/>
            <span>No tiene correo de la empresa. Otra persona capturará sus viáticos a su nombre; no podrá autorizarlos.</span>
          </label>
          {!nuevoForm.sinCorreo && (
            <label style={{gridColumn:"1 / -1",display:"flex",gap:8,alignItems:"flex-start",fontSize:13,color:"var(--text-2)",cursor:"pointer"}}>
              <input type="checkbox" checked={nuevoForm.acceso_polizas} onChange={e=>setNuevoForm({...nuevoForm,acceso_polizas:e.target.checked})} style={{marginTop:3}}/>
              <span>Acceso a pólizas. Podrá consultar y exportar las pólizas de todas las solicitudes, aunque su rol no sea contador.</span>
            </label>
          )}
          {!nuevoForm.sinCorreo && (
            <label style={{gridColumn:"1 / -1",display:"flex",gap:8,alignItems:"flex-start",fontSize:13,color:"var(--text-2)",cursor:"pointer"}}>
              <input type="checkbox" checked={nuevoForm.ver_todo} onChange={e=>setNuevoForm({...nuevoForm,ver_todo:e.target.checked})} style={{marginTop:3}}/>
              <span>Consulta general. Ve todas las solicitudes y los reportes completos, sin poder autorizar ni modificar nada fuera de lo que su rol ya le permite. Pensado para directores.</span>
            </label>
          )}
          {!nuevoForm.sinCorreo && (
            <label style={{gridColumn:"1 / -1",display:"flex",gap:8,alignItems:"flex-start",fontSize:13,color:"var(--text-2)",cursor:"pointer"}}>
              <input type="checkbox" checked={nuevoForm.ver_arbol} onChange={e=>setNuevoForm({...nuevoForm,ver_arbol:e.target.checked})} style={{marginTop:3}}/>
              <span>Equipo completo. Además de sus reportes directos, consulta las solicitudes de quienes reportan a ellos, en todos los niveles. Solo es de consulta: cada solicitud la sigue autorizando el gerente directo.</span>
            </label>
          )}
          <FormField label="Rol">
            <select className="select" value={nuevoForm.rol} disabled={nuevoForm.sinCorreo} onChange={e=>setNuevoForm({...nuevoForm,rol:e.target.value})}>
              {ROLES.map(r=><option key={r} value={r}>{r}</option>)}
            </select>
          </FormField>
          <FormField label="División SAP">
            <select className="select" value={nuevoForm.division} onChange={e=>setNuevoForm({...nuevoForm,division:e.target.value})}>
              {divisiones.map((d:any)=><option key={d.codigo} value={d.codigo}>{d.codigo} · {d.nombre}</option>)}
            </select>
          </FormField>
          <FormField label="Centro de beneficio *">
            <select className="select" required value={nuevoForm.centro_id} onChange={e=>setNuevoForm({...nuevoForm,centro_id:e.target.value})} style={{borderColor:!nuevoForm.centro_id?"var(--danger)":"var(--border)"}}>
              <option value="">— Sin centro —</option>
              {centros.map((c:any)=><option key={c.id} value={c.id}>{c.id} · {c.nombre}</option>)}
            </select>
          </FormField>
          <FormField label="Gerente directo">
            <select className="select" value={nuevoForm.gerente_id} onChange={e=>setNuevoForm({...nuevoForm,gerente_id:e.target.value})}>
              <option value="">— Sin gerente —</option>
              {usuarios.filter(u=>["gerente","admin"].includes(u.rol)).map((u:any)=><option key={u.id} value={u.id}>{u.nombre}</option>)}
            </select>
          </FormField>
        </div>
      </Dialog>

      {/* Modal editar */}
      <Dialog open={!!editando} onClose={()=>setEditando(null)} title={`Editar · ${editando?.nombre ?? ""}`} dismissible={!guardando}
        footer={<>
          <button className="btn ghost" onClick={()=>setEditando(null)}>Cancelar</button>
          <button className="btn primary" onClick={guardar} disabled={guardando}>{guardando?"Guardando…":"Guardar"}</button>
        </>}>
        {editando && <div className="form-grid cols-2">
          <FormField label="Número de empleado">
            <input className="input mono" inputMode="numeric" value={editando.numero_empleado||""} onChange={e=>setEditando({...editando,numero_empleado:e.target.value})}/>
          </FormField>
          <FormField label="Nombre">
            <input className="input" value={editando.nombre||""} onChange={e=>setEditando({...editando,nombre:e.target.value})}/>
          </FormField>
          {editando.correo ? (
            <FormField label="Correo">
              <input className="input" type="email" value={editando.correo} disabled/>
            </FormField>
          ) : (
            <>
            <FormField label="Quién administra sus viáticos">
              <select className="select" value={editando.correoNuevo ? "" : (editando.administrado_por||"")} disabled={!!editando.correoNuevo} onChange={e=>setEditando({...editando,administrado_por:e.target.value||null})}>
                <option value="">— Nadie (tiene correo propio) —</option>
                {usuarios.filter(u=>u.correo&&u.id!==editando.id).map((u:any)=><option key={u.id} value={u.id}>{u.nombre}</option>)}
              </select>
            </FormField>
            <FormField label="Correo de Google de la organización">
              <input className="input" type="email" placeholder="Si ya tiene correo, escríbelo aquí" value={editando.correoNuevo||""}
                onChange={e=>setEditando({...editando,correoNuevo:e.target.value,...(e.target.value.trim()?{administrado_por:null}:{})})}/>
              <div style={{fontSize:11,color:"var(--text-3)",marginTop:4}}>Al guardar con correo, la persona entra con su propia cuenta y deja de ser administrada. Después podrás cambiar su rol y permisos.</div>
            </FormField>
            </>
          )}
          <FormField label="Rol">
            <select className="select" value={editando.rol} disabled={!editando.correo} onChange={e=>setEditando({...editando,rol:e.target.value})}>
              {ROLES.map(r=><option key={r}>{r}</option>)}
            </select>
          </FormField>
          <FormField label="División">
            <select className="select" value={editando.division||"4105"} onChange={e=>setEditando({...editando,division:e.target.value})}>
              {divisiones.map((d:any)=><option key={d.codigo} value={d.codigo}>{d.codigo} · {d.nombre}</option>)}
            </select>
          </FormField>
          <FormField label="Centro">
            <select className="select" required value={editando.centro_id||""} onChange={e=>setEditando({...editando,centro_id:e.target.value||null})} style={{borderColor:!editando.centro_id?"var(--danger)":"var(--border)"}}>
              <option value="">— Sin centro —</option>
              {centros.map((c:any)=><option key={c.id} value={c.id}>{c.id} · {c.nombre}</option>)}
            </select>
          </FormField>
          <FormField label="Gerente">
            <select className="select" value={editando.gerente_id||""} onChange={e=>setEditando({...editando,gerente_id:e.target.value||null})}>
              <option value="">— Sin gerente —</option>
              {usuarios.filter(u=>["gerente","admin"].includes(u.rol)&&u.id!==editando.id).map((u:any)=><option key={u.id} value={u.id}>{u.nombre}</option>)}
            </select>
          </FormField>
          <FormField label="CLABE">
            <input className="input mono" value={editando.clabe||""} onChange={e=>setEditando({...editando,clabe:e.target.value})}/>
          </FormField>
          <FormField label="Banco">
            <input className="input" value={editando.banco||""} onChange={e=>setEditando({...editando,banco:e.target.value})}/>
          </FormField>
          {["admin", "tesoreria"].includes(editando.rol) && divisiones.length > 0 && (
            <div style={{gridColumn:"1 / -1"}}>
              <div style={{fontSize:13,fontWeight:500,marginBottom:6}}>{editando.rol === "tesoreria" ? "Divisiones cuyos pagos libera" : "Divisiones que autoriza y valida"}</div>
              <div style={{display:"flex",gap:14,flexWrap:"wrap"}}>
                {divisiones.map((d:any)=>{
                  const elegidas = String(editando.divisiones_admin||"").split(",").filter(Boolean)
                  return (
                    <label key={d.codigo} style={{display:"flex",gap:6,alignItems:"center",fontSize:13,cursor:"pointer"}}>
                      <input type="checkbox" checked={elegidas.includes(d.codigo)}
                        onChange={e=>setEditando({...editando,divisiones_admin:(e.target.checked?[...elegidas,d.codigo]:elegidas.filter(x=>x!==d.codigo)).join(",")})}/>
                      {d.codigo} · {d.nombre}
                    </label>
                  )
                })}
              </div>
              <div className="field-hint" style={{marginTop:6}}>Sin marcar ninguna atiende todas. Solo le llegan los avisos y solo ve en sus bandejas las solicitudes de las divisiones marcadas.</div>
            </div>
          )}
          {editando.correo && (
            <label style={{gridColumn:"1 / -1",display:"flex",gap:8,alignItems:"flex-start",fontSize:13,color:"var(--text-2)",cursor:"pointer"}}>
              <input type="checkbox" checked={editando.acceso_polizas===true} onChange={e=>setEditando({...editando,acceso_polizas:e.target.checked})} style={{marginTop:3}}/>
              <span>Acceso a pólizas. Podrá consultar y exportar las pólizas de todas las solicitudes, aunque su rol no sea contador.</span>
            </label>
          )}
          {editando.correo && (
            <label style={{gridColumn:"1 / -1",display:"flex",gap:8,alignItems:"flex-start",fontSize:13,color:"var(--text-2)",cursor:"pointer"}}>
              <input type="checkbox" checked={editando.ver_todo===true} onChange={e=>setEditando({...editando,ver_todo:e.target.checked})} style={{marginTop:3}}/>
              <span>Consulta general. Ve todas las solicitudes y los reportes completos, sin poder autorizar ni modificar nada fuera de lo que su rol ya le permite. Pensado para directores.</span>
            </label>
          )}
          {editando.correo && (
            <label style={{gridColumn:"1 / -1",display:"flex",gap:8,alignItems:"flex-start",fontSize:13,color:"var(--text-2)",cursor:"pointer"}}>
              <input type="checkbox" checked={editando.ver_arbol===true} onChange={e=>setEditando({...editando,ver_arbol:e.target.checked})} style={{marginTop:3}}/>
              <span>Equipo completo. Además de sus reportes directos, consulta las solicitudes de quienes reportan a ellos, en todos los niveles. Solo es de consulta: cada solicitud la sigue autorizando el gerente directo.</span>
            </label>
          )}
        </div>}
      </Dialog>

      <input className="input" placeholder="Buscar por nombre, número, correo o rol…" value={busqueda}
        onChange={e=>setBusqueda(e.target.value)} style={{marginBottom:14,maxWidth:380}}/>

      <div className="card" style={{padding:0,overflow:"hidden"}}>
        {loading ? (
          <SkeletonList rows={6} card={false}/>
        ) : (
          <table className="t cards">
            <thead><tr><th>Usuario</th><th>No. empleado</th><th>Correo</th><th>Rol</th><th>División</th><th>Centro</th><th></th></tr></thead>
            <tbody>
              {filtrados.map((u:any)=>(
                <tr key={u.id}>
                  <td className="cell-title"><div style={{display:"flex",alignItems:"center",gap:10}}>
                    <div style={{width:30,height:30,borderRadius:"50%",background:"var(--surface-2)",border:"1px solid var(--border)",display:"grid",placeItems:"center",fontSize:11,fontWeight:700,flexShrink:0}}>{u.iniciales||"??"}</div>
                    <span style={{fontWeight:500}}>{u.nombre}</span>
                  </div></td>
                  <td className="mono" data-label="No. empleado" style={{fontSize:12,color:u.numero_empleado?"var(--text-2)":"var(--warn)"}}>{u.numero_empleado || "Falta"}</td>
                  <td className="cell-sub" style={{fontSize:12,color:"var(--text-3)"}}>{u.correo || <>Sin correo · lo administra {usuarios.find((x:any)=>x.id===u.administrado_por)?.nombre || "nadie"}</>}</td>
                  <td data-label="Rol"><span style={{fontSize:11,padding:"2px 10px",borderRadius:12,background:ROL_COLOR[u.rol]+"22",color:ROL_COLOR[u.rol],fontWeight:600}}>{u.rol}</span>{["admin","tesoreria"].includes(u.rol) && u.divisiones_admin && <span title={u.rol==="tesoreria" ? "Divisiones cuyos pagos libera" : "Divisiones que autoriza y valida"} style={{fontSize:11,padding:"2px 8px",borderRadius:12,marginLeft:6,background:"var(--surface-2)",color:"var(--text-2)",fontWeight:600}}>Div. {String(u.divisiones_admin).split(",").join(", ")}</span>}{u.ver_todo===true && <span title="Consulta general: ve todas las solicitudes y reportes" style={{fontSize:11,padding:"2px 8px",borderRadius:12,marginLeft:6,background:"var(--accent-soft)",color:"var(--accent)",fontWeight:600}}>Ve todo</span>}{u.acceso_polizas===true && <span style={{fontSize:11,padding:"2px 8px",borderRadius:12,marginLeft:6,background:"var(--accent-soft)",color:"var(--accent)",fontWeight:600}}>Pólizas</span>}</td>
                  <td className="mono" data-label="División" style={{fontSize:12}}>{u.division||"4105"}</td>
                  <td data-label="Centro" style={{fontSize:12,color:"var(--text-3)"}}>{centros.find((c:any)=>c.id===u.centro_id)?.nombre||"—"}</td>
                  <td className="cell-actions"><div style={{display:"flex",gap:4}}>
                    <button className="btn sm ghost" onClick={()=>setEditando({...u})}>Editar</button>
                    <button className="icon-btn" style={{color:"var(--danger)"}} onClick={()=>desactivar(u.id,u.nombre)} title="Desactivar usuario" aria-label="Desactivar usuario"><X size={15} strokeWidth={1.75}/></button>
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  )
}


