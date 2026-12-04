"use client"
import { fmtMXN } from "@/lib/format"
import type { CfdItem } from "@/types"

/** Un comprobante sin XML (escaneo, foto o PDF): su importe no viene de un CFDI. */
export const sinCfdi = (uuid?: string | null) => !uuid || /^(OCR|IMG|PDF|SIN)-/.test(uuid)

/** Cambia el importe de un comprobante sin CFDI. No es deducible, así que no se desglosa IVA. */
export function conMonto<T extends CfdItem>(it: T, texto: string): T {
  const n = Math.round((parseFloat(texto) || 0) * 100) / 100
  const total = n > 0 && n < 10000000 ? n : 0
  return { ...it, total, subtotal: total, iva: 0, montoManual: true }
}

/**
 * Importe de un comprobante en los formularios. El de un CFDI viene del XML y no se toca;
 * el de un escaneo o foto se puede capturar o corregir a mano, porque la lectura automática
 * del ticket falla a menudo.
 */
export function MontoComprobante({ item, onChange }: { item: CfdItem; onChange: (texto: string) => void }) {
  if (!sinCfdi(item.uuid) || item.duplicado) return <>{fmtMXN(item.total)}</>
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, justifyContent: "flex-end" }}>
      <span style={{ color: "var(--text-3)", fontSize: 12 }}>$</span>
      <input className="input" type="number" inputMode="decimal" min={0} step="0.01"
        aria-label={`Monto de ${item.emisor || "comprobante"}`} title="Sin XML: captura o corrige el monto"
        value={item.total || ""} placeholder="0.00"
        onChange={e => onChange(e.target.value)}
        style={{ width: 92, textAlign: "right", fontSize: 12.5, padding: "5px 6px", fontVariantNumeric: "tabular-nums",
          borderColor: item.total > 0 ? "var(--border)" : "var(--warn)" }}/>
    </span>
  )
}
