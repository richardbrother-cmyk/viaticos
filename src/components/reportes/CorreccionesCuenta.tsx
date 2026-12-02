"use client"
import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { Download } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { fmtFecha } from "@/lib/format"
import { aCSV, descargarCSV } from "@/lib/csv"
import { StatCards } from "@/components/ui/StatCards"
import { SkeletonTable } from "@/components/ui/Skeleton"
import { leerCorreccion, type Correccion } from "@/lib/reportesFlujo"

/** Cuentas contables que administración tuvo que corregir: a quién y de qué a qué. */
export function CorreccionesCuenta({ anio }: { anio: number }) {
  const router = useRouter()
  const [correcciones, setCorrecciones] = useState<Correccion[]>([])
  const [duenos, setDuenos] = useState<Record<string, string>>({})
  const [usuarios, setUsuarios] = useState<Record<string, string>>({})
  const [comprobantes, setComprobantes] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const sb = createClient()
    Promise.all([
      sb.from("bitacora").select("solicitud_id,accion,usuario_id,detalle,ts").eq("accion", "cuenta_corregida").order("ts", { ascending: false }),
      sb.from("solicitudes").select("id,usuario_id,fecha"),
      sb.from("usuarios").select("id,nombre"),
      sb.from("comprobantes_cfdi").select("solicitud_id"),
    ]).then(([b, s, u, c]) => {
      setCorrecciones((b.data || []).map(leerCorreccion))
      const dm: Record<string, string> = {}, anioDe: Record<string, number> = {}
      ;(s.data || []).forEach((x: any) => { dm[x.id] = x.usuario_id; anioDe[x.id] = new Date(x.fecha).getFullYear() })
      setDuenos(dm)
      const um: Record<string, string> = {}; (u.data || []).forEach((x: any) => { um[x.id] = x.nombre }); setUsuarios(um)
      // Comprobantes enviados por persona en el año, para sacar la proporción de corregidos
      const cm: Record<string, number> = {}
      ;(c.data || []).forEach((x: any) => { const d = dm[x.solicitud_id]; if (d && anioDe[x.solicitud_id] === anio) cm[d] = (cm[d] || 0) + 1 })
      setComprobantes(cm)
      setLoading(false)
    })
  }, [anio])

  const delAnio = useMemo(() => correcciones.filter(c => new Date(c.ts).getFullYear() === anio), [correcciones, anio])
  const porPersona = useMemo(() => {
    const m: Record<string, number> = {}
    delAnio.forEach(c => { const d = duenos[c.solicitudId] || "?"; m[d] = (m[d] || 0) + 1 })
    return Object.entries(m).map(([id, n]) => ({ id, n, enviados: comprobantes[id] || 0 })).sort((a, b) => b.n - a.n)
  }, [delAnio, duenos, comprobantes])
  const porCambio = useMemo(() => {
    const m: Record<string, { de: string; a: string; n: number }> = {}
    delAnio.forEach(c => { if (!c.de) return; (m[c.de + "→" + c.a] ||= { de: c.de, a: c.a, n: 0 }).n++ })
    return Object.values(m).sort((a, b) => b.n - a.n)
  }, [delAnio])
  const totalComprobantes = Object.values(comprobantes).reduce((a, b) => a + b, 0)

  const exportar = () => descargarCSV(`correcciones_de_cuenta_${anio}.csv`, aCSV([
    ["Fecha", "Solicitud", "Solicitante", "Comprobante", "Cuenta original", "Cuenta corregida", "Corrigió"],
    ...delAnio.map(c => [String(c.ts).slice(0, 10), c.solicitudId, usuarios[duenos[c.solicitudId]] || "", c.emisor, c.de, c.a, usuarios[c.por] || ""]),
  ]))

  if (loading) return <SkeletonTable rows={5} cols={5}/>
  if (!delAnio.length) return (
    <div className="card" style={{ padding: 40, textAlign: "center", color: "var(--text-3)", fontSize: 13 }}>
      En {anio} administración no ha corregido ninguna cuenta contable.
    </div>
  )

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <StatCards items={[
        { label: "Cuentas corregidas", value: delAnio.length },
        { label: "Personas corregidas", value: porPersona.length },
        { label: "De los comprobantes enviados", value: totalComprobantes ? `${(delAnio.length / totalComprobantes * 100).toFixed(1)}%` : "—", hint: totalComprobantes ? `${totalComprobantes} comprobantes en ${anio}` : undefined },
        { label: "Cambio más frecuente", value: porCambio[0] ? `${porCambio[0].n} veces` : "—", hint: porCambio[0] ? `${porCambio[0].de.split(" ")[0]} → ${porCambio[0].a.split(" ")[0]}` : undefined },
      ]}/>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 16 }}>
        <div className="card" style={{ padding: 0, overflow: "auto" }}>
          <div className="card-title" style={{ padding: "14px 16px 6px" }}>A quién se le corrige más</div>
          <table className="t">
            <thead><tr><th>Solicitante</th><th className="num">Corregidas</th><th className="num">Enviados</th><th className="num">Proporción</th></tr></thead>
            <tbody>
              {porPersona.map(p => (
                <tr key={p.id}>
                  <td style={{ fontWeight: 500 }}>{usuarios[p.id] || "—"}</td>
                  <td className="num" style={{ fontWeight: 600 }}>{p.n}</td>
                  <td className="num">{p.enviados || "—"}</td>
                  <td className="num">{p.enviados ? <span style={{ fontWeight: 600, color: p.n / p.enviados > 0.3 ? "var(--danger)" : p.n / p.enviados > 0.1 ? "var(--warn)" : "var(--text-2)" }}>{(p.n / p.enviados * 100).toFixed(0)}%</span> : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card" style={{ padding: 0, overflow: "auto" }}>
          <div className="card-title" style={{ padding: "14px 16px 6px" }}>Qué cuentas se confunden</div>
          <table className="t">
            <thead><tr><th>Eligieron</th><th>Era</th><th className="num">Veces</th></tr></thead>
            <tbody>
              {porCambio.slice(0, 12).map(c => (
                <tr key={c.de + c.a}><td style={{ fontSize: 12.5 }}>{c.de}</td><td style={{ fontSize: 12.5 }}>{c.a}</td><td className="num" style={{ fontWeight: 600 }}>{c.n}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflow: "auto" }}>
        <div style={{ padding: "14px 16px 6px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div className="card-title" style={{ margin: 0 }}>Detalle</div>
          <button className="btn sm" onClick={exportar}><Download size={14} strokeWidth={2}/> Exportar CSV</button>
        </div>
        <table className="t cards" style={{ minWidth: 820 }}>
          <thead><tr><th>Fecha</th><th>Solicitud</th><th>Solicitante</th><th>Comprobante</th><th>Cuenta original</th><th>Cuenta corregida</th><th>Corrigió</th></tr></thead>
          <tbody>
            {delAnio.map((c, i) => (
              <tr key={c.solicitudId + c.ts + i} style={{ cursor: "pointer" }} title="Abrir la solicitud" onClick={() => router.push(`/solicitudes/${c.solicitudId}`)}>
                <td className="cell-sub" style={{ whiteSpace: "nowrap", fontSize: 12 }}>{fmtFecha(c.ts)}</td>
                <td className="mono cell-sub" style={{ fontSize: 11 }}>{c.solicitudId}</td>
                <td className="cell-title">{usuarios[duenos[c.solicitudId]] || "—"}</td>
                <td data-label="Comprobante" style={{ fontSize: 12.5 }}>{c.emisor || c.detalle}</td>
                <td data-label="Cuenta original" style={{ fontSize: 12.5, color: "var(--text-3)" }}>{c.de || "—"}</td>
                <td data-label="Cuenta corregida" style={{ fontSize: 12.5 }}>{c.a || "—"}</td>
                <td data-label="Corrigió" style={{ fontSize: 12.5, color: "var(--text-2)" }}>{usuarios[c.por] || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
