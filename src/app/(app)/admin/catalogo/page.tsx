"use client"
import { useState, useEffect } from "react"
import { createClient } from "@/lib/supabase/client"
import { Toast } from "@/components/ui/Toast"
import { Dialog } from "@/components/ui/Dialog"
import { Download, Plus } from "lucide-react"
import { cambiarCuenta } from "@/lib/api"

const GRUPOS = ["Transporte","Hospedaje","Alimentos","Combustible","Estacionamiento","Peaje","Servicios","No Deducibles","Otros"]

export default function AdminCatalogoPage() {
  const [cuentas, setCuentas] = useState<any[]>([])
  const [editing, setEditing] = useState<any|null>(null)
  const [busqueda, setBusqueda] = useState("")
  const [guardando, setGuardando] = useState(false)
  // Cambio de número: lleva la cuenta nueva a todo lo que usaba la anterior
  const [cambio, setCambio] = useState<{ de: any; a: string; nombre: string; grupo: string } | null>(null)
  const [errorCambio, setErrorCambio] = useState("")
  const [toast, setToast] = useState<string|null>(null)
  const [filtroGrupo, setFiltroGrupo] = useState("todos")

  const showToast = (m:string) => { setToast(m); setTimeout(()=>setToast(null),3000) }
  const load = async () => {
    const sb = createClient()
    const { data } = await sb.from("cuentas_contables").select("*").order("cuenta")
    setCuentas(data || [])
  }
  useEffect(()=>{ load() },[])

  const openNuevo = () => setEditing({ cuenta:"", nombre:"", grupo:"Transporte", activo:true })

  const guardar = async () => {
    if (!editing) return
    if (!editing.cuenta.trim() || !editing.nombre.trim()) { showToast("⚠ Cuenta y nombre requeridos"); return }
    setGuardando(true)
    const sb = createClient()
    const exists = cuentas.find(c=>c.cuenta===editing.cuenta)
    const row = { cuenta: editing.cuenta.trim(), nombre: editing.nombre, grupo: editing.grupo, activo: editing.activo ?? true }
    const { error } = exists
      ? await sb.from("cuentas_contables").update(row).eq("cuenta", editing.cuenta)
      : await sb.from("cuentas_contables").insert(row)
    if (error) showToast("⚠ " + error.message)
    else { showToast("✓ Guardado"); await load() }
    setEditing(null); setGuardando(false)
  }

  const destinoCambio = cambio ? cuentas.find(c => c.cuenta === cambio.a.trim() && c.cuenta !== cambio.de.cuenta) : null
  const aplicarCambio = async () => {
    if (!cambio) return
    setGuardando(true); setErrorCambio("")
    try {
      const r = await cambiarCuenta(cambio.de.cuenta, cambio.a.trim(), cambio.nombre.trim(), cambio.grupo)
      setCambio(null)
      showToast(`✓ ${r.de} ahora es ${r.a}${r.unida ? " (unida)" : ""}: ${r.comprobantes} comprobantes, ${r.partidas} partidas y ${r.limites} límites actualizados`)
      await load()
    } catch (e: any) { setErrorCambio(e?.message || "No se pudo cambiar la cuenta") }
    setGuardando(false)
  }

  const toggleActivo = async (c:any) => {
    const sb = createClient()
    await sb.from("cuentas_contables").update({ activo: !c.activo }).eq("cuenta", c.cuenta)
    await load()
  }

  const exportarCSV = () => {
    const rows = [["Cuenta","Nombre","Grupo","Activo"], ...cuentas.map(c=>[c.cuenta,c.nombre,c.grupo,c.activo?"Sí":"No"])]
    const csv = rows.map(r=>r.map(v=>`"${v}"`).join(",")).join("\n")
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\uFEFF"+csv],{type:"text/csv"}))
    a.download = `catalogo_gastos_${new Date().toISOString().slice(0,10)}.csv`; a.click()
  }

  const grupos = ["todos", ...Array.from(new Set(cuentas.map(c=>c.grupo))).sort()]
  const filtradas = cuentas.filter(c=>
    (filtroGrupo==="todos"||c.grupo===filtroGrupo) &&
    (!busqueda || c.cuenta?.includes(busqueda) || c.nombre?.toLowerCase().includes(busqueda.toLowerCase())))

  const esEdicion = !!editing && !!cuentas.find(c=>c.cuenta===editing.cuenta)

  return (
    <>
      <div className="page-head">
        <div><h1 className="page-title">Catálogo de gastos</h1><div className="page-sub">{cuentas.length} cuentas</div></div>
        <div style={{display:"flex",gap:8}}>
          <button className="btn ghost" onClick={exportarCSV}><Download size={15} strokeWidth={2}/> CSV</button>
          <button className="btn primary" onClick={openNuevo}><Plus size={15} strokeWidth={2}/> Nueva cuenta</button>
        </div>
      </div>

      <Toast message={toast}/>

      <Dialog
        open={!!editing}
        onClose={()=>setEditing(null)}
        title={`${esEdicion?"Editar":"Nueva"} cuenta`}
        description="Número, nombre y grupo de la cuenta contable"
        size="md"
        dismissible={!guardando}
        footer={<>
          <button className="btn ghost" onClick={()=>setEditing(null)} disabled={guardando}>Cancelar</button>
          <button className="btn primary" onClick={guardar} disabled={guardando}>{guardando?"Guardando…":"Guardar"}</button>
        </>}
      >
        {editing && (
          <div className="form-grid">
            {[
              {label:"Número de cuenta",key:"cuenta",disabled:esEdicion},
              {label:"Nombre",key:"nombre"},
            ].map(({label,key,disabled})=>(
              <div key={key} className="field">
                <label>{label}</label>
                <input className="input mono" value={editing[key]||""} disabled={disabled}
                  onChange={e=>setEditing({...editing,[key]:e.target.value})}/>
              </div>
            ))}
            <div className="field">
              <label>Grupo</label>
              <select className="select" value={editing.grupo||""} onChange={e=>setEditing({...editing,grupo:e.target.value})}>
                {GRUPOS.map(g=><option key={g}>{g}</option>)}
              </select>
            </div>
          </div>
        )}
      </Dialog>

      <Dialog open={!!cambio} size="md" dismissible={!guardando} onClose={()=>setCambio(null)}
        title="Cambiar número de cuenta"
        description={cambio ? `${cambio.de.cuenta} · ${cambio.de.nombre}` : ""}
        footer={<>
          <button className="btn ghost" onClick={()=>setCambio(null)} disabled={guardando}>Cancelar</button>
          <button className="btn primary" onClick={aplicarCambio} disabled={guardando || !cambio?.a.trim() || !cambio?.nombre.trim()}>
            {guardando ? "Cambiando…" : destinoCambio ? "Unir con esa cuenta" : "Cambiar número"}
          </button>
        </>}>
        {cambio && <>
          <div className="field">
            <label htmlFor="cta-nueva">Número nuevo<span className="req">*</span></label>
            <input id="cta-nueva" className="input mono" value={cambio.a} autoFocus
              onChange={e => { const a = e.target.value; const d = cuentas.find(c => c.cuenta === a.trim() && c.cuenta !== cambio.de.cuenta); setCambio({ ...cambio, a, ...(d ? { nombre: d.nombre, grupo: d.grupo } : {}) }) }}/>
          </div>
          <div className="field">
            <label htmlFor="cta-nombre">Nombre con el que queda<span className="req">*</span></label>
            <input id="cta-nombre" className="input" value={cambio.nombre} onChange={e => setCambio({ ...cambio, nombre: e.target.value })}/>
          </div>
          <div className="field">
            <label htmlFor="cta-grupo">Grupo</label>
            <select id="cta-grupo" className="select" value={cambio.grupo} onChange={e => setCambio({ ...cambio, grupo: e.target.value })}>
              {Array.from(new Set([...GRUPOS, cambio.grupo])).map(g => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>
          <div className="notice" style={{ marginTop: 4 }}>
            <div>{destinoCambio
              ? <><b>La cuenta {destinoCambio.cuenta} ya existe ({destinoCambio.nombre}).</b> Las dos se unen: todo lo registrado en {cambio.de.cuenta} pasa a {destinoCambio.cuenta} y {cambio.de.cuenta} desaparece del catálogo.</>
              : <>El número cambia en el catálogo y en todos los comprobantes, partidas de anticipos y límites de gasto que usan esta cuenta, incluidas las solicitudes ya aprobadas.</>}
              {" "}Las pólizas se generan con el número nuevo. No se puede deshacer; para regresar habría que cambiarlo otra vez.</div>
          </div>
          {errorCambio && <div className="notice danger" role="alert" style={{ marginTop: 8 }}><div>{errorCambio}</div></div>}
        </>}
      </Dialog>

      <div style={{display:"flex",gap:8,marginBottom:14,flexWrap:"wrap"}}>
        <input className="input" placeholder="Buscar por número o nombre…" value={busqueda}
          onChange={e=>setBusqueda(e.target.value)} style={{flex:"1 1 200px",maxWidth:320}}/>
        <select className="select" style={{width:160}} value={filtroGrupo} onChange={e=>setFiltroGrupo(e.target.value)}>
          {grupos.map(g=><option key={g} value={g}>{g==="todos"?"Todos los grupos":g}</option>)}
        </select>
      </div>

      <div className="card" style={{padding:0,overflow:"auto"}}>
        <table className="t cards" style={{minWidth:650}}>
          <thead><tr><th>Cuenta</th><th>Nombre</th><th>Grupo</th><th>Activo</th><th></th></tr></thead>
          <tbody>
            {filtradas.map((c:any)=>(
              <tr key={c.cuenta} style={{opacity:c.activo?1:.5}}>
                <td className="mono cell-sub" style={{fontWeight:700,color:"var(--accent)"}}>{c.cuenta}</td>
                <td className="cell-title" style={{fontWeight:500}}>{c.nombre}</td>
                <td data-label="Grupo"><span style={{fontSize:11,padding:"2px 8px",borderRadius:10,background:"var(--surface-2)",color:"var(--text-2)"}}>{c.grupo}</span></td>
                <td data-label="Activo"><span style={{fontSize:11,padding:"2px 8px",borderRadius:10,fontWeight:600,
                  background:c.activo?"var(--success-soft)":"var(--surface-2)",
                  color:c.activo?"var(--success)":"var(--text-3)"}}>{c.activo?"Activa":"Inactiva"}</span></td>
                <td className="cell-actions"><div style={{display:"flex",gap:6}}>
                  <button className="btn sm ghost" onClick={()=>setEditing({...c})}>Editar</button>
                  <button className="btn sm ghost" onClick={()=>{ setErrorCambio(""); setCambio({ de: c, a: "", nombre: c.nombre, grupo: c.grupo }) }}>Cambiar número</button>
                  <button className="btn sm ghost" style={{color:c.activo?"var(--danger)":"var(--success)"}} onClick={()=>toggleActivo(c)}>
                    {c.activo?"Desactivar":"Activar"}
                  </button>
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}


