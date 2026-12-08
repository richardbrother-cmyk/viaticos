import { AlarmClock, AlertTriangle } from "lucide-react"

/**
 * Por qué un comprobante quedó fuera de la solicitud (duplicado o factura vencida). Va completo,
 * sin tachar y sin recortar, para que la persona sepa qué pasó con ese renglón.
 */
export function MotivoExcluido({ item }: { item: { duplicado?: boolean; vencida?: boolean; motivoDup?: string } }) {
  if (!item.duplicado) return null
  const Icono = item.vencida ? AlarmClock : AlertTriangle
  return (
    <div style={{ display: "inline-block", textDecoration: "none", whiteSpace: "normal", marginTop: 3,
      fontSize: 11, fontWeight: 600, lineHeight: 1.35, color: item.vencida ? "var(--warn)" : "var(--danger)" }}>
      <Icono size={12} strokeWidth={2} style={{ verticalAlign: "-0.15em" }}/> No cuenta: {item.motivoDup || "comprobante repetido"}. Quítalo con la ✕.
    </div>
  )
}
