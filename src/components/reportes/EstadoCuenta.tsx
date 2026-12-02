"use client"
import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { FileDown, ExternalLink, AlertTriangle } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { BUCKET_COMPROBANTES, urlFirmada } from "@/lib/archivos"
import { fmtMXN, fmtFecha } from "@/lib/format"
import { StatCards } from "@/components/ui/StatCards"
import { SkeletonTable } from "@/components/ui/Skeleton"
import { Toast } from "@/components/ui/Toast"
import { useUsuario } from "@/lib/UsuarioContext"
import { estadoDeCuenta, type SolicitudEC } from "@/lib/estadoCuenta"

/** Estado de cuenta de anticipos de un empleado, con PDF. */
export function EstadoCuenta() {
  const router = useRouter()
  const yo = useUsuario()
  const [usuarios, setUsuarios] = useState<any[]>([])
  const [centros, setCentros] = useState<Record<string, any>>({})
  const [solicitudes, setSolicitudes] = useState<any[]>([])
  const [pagos, setPagos] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [elegido, setElegido] = useState("")
  const [generando, setGenerando] = useState(false)
  const [enlace, setEnlace] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    const sb = createClient()
    Promise.all([
      sb.from("usuarios").select("id,nombre,numero_empleado,centro_id").order("nombre"),
      sb.from("centros").select("id,nombre"),
      sb.from("solicitudes").select("id,tipo,status,monto,saldo_pendiente,fecha,concepto,anticipo_ref,notas,origen,usuario_id"),
      sb.from("bitacora").select("solicitud_id,detalle,ts").in("accion", ["liberado", "comprobado"]),
    ]).then(([u, c, s, b]) => {
      setUsuarios(u.data || [])
      const cm: Record<string, any> = {}; (c.data || []).forEach((x: any) => { cm[x.id] = x }); setCentros(cm)
      setSolicitudes(s.data || [])
      const p: Record<string, string> = {}
      ;(b.data || []).forEach((x: any) => { if (String(x.detalle || "").startsWith("Liberado por tesorería")) p[x.solicitud_id] = x.ts })
      setPagos(p)
      setLoading(false)
    })
  }, [])

  // Solo aparecen en la lista quienes tienen algún anticipo entregado, con su saldo
  const conAnticipos = useMemo(() => {
    const saldo: Record<string, number> = {}, tiene = new Set<string>()
    solicitudes.forEach(s => {
      if (s.tipo !== "anticipo" || !["liberado", "parcial", "comprobado"].includes(s.status)) return
      tiene.add(s.usuario_id)
      if (s.status !== "comprobado") saldo[s.usuario_id] = (saldo[s.usuario_id] || 0) + (parseFloat(s.saldo_pendiente) || 0)
    })
    return usuarios.filter(u => tiene.has(u.id)).map(u => ({ ...u, saldo: saldo[u.id] || 0 }))
  }, [usuarios, solicitudes])

  const empleado = usuarios.find(u => u.id === elegido)
  const ec = useMemo(() => {
    if (!elegido) return null
    const suyas: SolicitudEC[] = solicitudes.filter(s => s.usuario_id === elegido)
      .map(s => ({ ...s, monto: parseFloat(s.monto) || 0, saldo_pendiente: parseFloat(s.saldo_pendiente) || 0 }))
    return estadoDeCuenta(suyas, pagos)
  }, [elegido, solicitudes, pagos])
  const descuadre = ec ? Math.abs(ec.saldo - ec.saldoSistema) > 0.01 : false

  const pdf = async () => {
    if (!ec || !empleado || generando) return
    setGenerando(true); setEnlace(null)
    const ventana = window.open("", "_blank")
    if (ventana) { ventana.opener = null; ventana.document.body.innerHTML = '<p style="font-family:sans-serif;padding:24px">Generando estado de cuenta…</p>' }
    try {
      const { generarEstadoCuentaPdf } = await import("@/lib/reporteEstadoCuenta")
      const archivo = await generarEstadoCuentaPdf({
        ec, generadoPor: yo.nombre,
        empleado: { nombre: empleado.nombre, numero: empleado.numero_empleado || "", area: centros[empleado.centro_id]?.nombre || "" },
      })
      const sb = createClient()
      const { data, error } = await sb.storage.from(BUCKET_COMPROBANTES).upload(`reportes/${archivo.name}`, archivo, { upsert: true })
      if (error || !data) throw new Error(error?.message || "No se pudo guardar el PDF")
      const url = await urlFirmada(sb, data.path)
      if (!url) throw new Error("No se pudo obtener el enlace del PDF")
      setEnlace(url)
      if (ventana) ventana.location.href = url
    } catch (e) { ventana?.close(); setToast(`⚠ ${(e as Error).message}`); setTimeout(() => setToast(null), 6000) }
    setGenerando(false)
  }

  if (loading) return <SkeletonTable rows={6} cols={5}/>

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Toast message={toast}/>
      <div className="card" style={{ padding: 12, display: "flex", alignItems: "flex-end", gap: 12, flexWrap: "wrap" }}>
        <div className="field" style={{ margin: 0, flex: "1 1 280px", maxWidth: 460 }}>
          <label htmlFor="ec-empleado">Empleado</label>
          <select id="ec-empleado" className="select" value={elegido} onChange={e => { setElegido(e.target.value); setEnlace(null) }}>
            <option value="">— Elige a una persona —</option>
            {conAnticipos.map(u => (
              <option key={u.id} value={u.id}>{u.nombre}{u.numero_empleado ? ` · ${u.numero_empleado}` : ""} · saldo {fmtMXN(u.saldo)}</option>
            ))}
          </select>
        </div>
        <div style={{ flex: 1 }}/>
        {enlace && <a href={enlace} target="_blank" rel="noopener" className="btn"><ExternalLink size={15} strokeWidth={2}/> Abrir PDF</a>}
        <button className="btn primary" onClick={pdf} disabled={!ec || !ec.movimientos.length || generando}>
          <FileDown size={15} strokeWidth={2}/> {generando ? "Generando…" : "Estado de cuenta PDF"}
        </button>
      </div>

      {!ec ? (
        <div className="card" style={{ padding: 40, textAlign: "center", color: "var(--text-3)", fontSize: 13 }}>
          {conAnticipos.length ? "Elige a una persona para ver todo lo que se le ha entregado, lo que ha comprobado y lo que debe." : "Todavía nadie tiene anticipos entregados."}
        </div>
      ) : (
        <>
          <StatCards items={[
            { label: "Entregado", value: fmtMXN(ec.entregado) },
            { label: "Comprobado", value: fmtMXN(ec.comprobado), color: "var(--success)" },
            { label: "Reintegrado", value: fmtMXN(ec.reintegrado) },
            { label: "En revisión", value: fmtMXN(ec.enRevision), color: ec.enRevision ? "var(--accent)" : undefined },
            { label: "Saldo por comprobar", value: fmtMXN(ec.saldo), color: ec.saldo > 0 ? "var(--warn)" : "var(--success)" },
          ]}/>
          {descuadre && (
            <div className="notice warn" role="alert">
              <AlertTriangle size={16} strokeWidth={2}/>
              <div>Los movimientos dan un saldo de <b>{fmtMXN(ec.saldo)}</b>, pero los anticipos tienen registrado <b>{fmtMXN(ec.saldoSistema)}</b>. Conviene revisar los anticipos de esta persona.</div>
            </div>
          )}
          {ec.reembolsos.n > 0 && (
            <div style={{ fontSize: 12.5, color: "var(--text-3)" }}>Además se le han pagado {ec.reembolsos.n} {ec.reembolsos.n === 1 ? "reembolso" : "reembolsos"} por {fmtMXN(ec.reembolsos.monto)}, que no forman parte de este saldo.</div>
          )}
          <div className="card" style={{ padding: 0, overflow: "auto" }}>
            <table className="t cards" style={{ minWidth: 820 }}>
              <thead>
                <tr><th>Fecha</th><th>Folio</th><th>Movimiento</th><th>Concepto</th><th className="num">Cargo</th><th className="num">Abono</th><th className="num">Saldo</th></tr>
              </thead>
              <tbody>
                {ec.movimientos.map(m => (
                  <tr key={m.folio} style={{ cursor: "pointer" }} title="Abrir la solicitud" onClick={() => router.push(`/solicitudes/${m.folio}`)}>
                    <td className="cell-sub" style={{ whiteSpace: "nowrap", fontSize: 12 }}>{fmtFecha(m.fecha)}</td>
                    <td className="mono cell-sub" style={{ fontSize: 11 }}>{m.folio}{m.folio !== m.anticipo && <div style={{ color: "var(--text-3)" }}>de {m.anticipo}</div>}</td>
                    <td data-label="Movimiento" style={{ fontSize: 12.5 }}>
                      <div style={{ fontWeight: 500 }}>{m.tipo}</div>
                      {m.abono > 0 && <div style={{ fontSize: 11.5, color: m.estado.startsWith("Aplicada") ? "var(--text-3)" : "var(--accent)" }}>{m.estado}</div>}
                    </td>
                    <td className="cell-title" style={{ fontSize: 12.5, maxWidth: 260 }}>{m.concepto || "—"}</td>
                    <td className="num" data-label="Cargo">{m.cargo ? fmtMXN(m.cargo) : "—"}</td>
                    <td className="num" data-label="Abono" style={{ color: m.abono ? "var(--success)" : undefined }}>{m.abono ? fmtMXN(m.abono) : "—"}</td>
                    <td className="num cell-amount" data-label="Saldo" style={{ fontWeight: 600 }}>{fmtMXN(m.saldo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
