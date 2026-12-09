"use client"
import { createClient } from "@/lib/supabase/client"

/** Huella (SHA-256) del contenido de un archivo. Vacía si el navegador no puede calcularla. */
export async function huellaDe(file: Blob): Promise<string> {
  try {
    const h = await crypto.subtle.digest("SHA-256", await file.arrayBuffer())
    return Array.from(new Uint8Array(h)).map(b => b.toString(16).padStart(2, "0")).join("")
  } catch { return "" }
}

/** ¿Ese mismo archivo ya se presentó en otra solicitud (que no esté rechazada)? */
export async function archivoYaUsado(huella: string, propia?: string): Promise<string | null> {
  if (!huella) return null
  const { data } = await createClient().from("comprobantes_cfdi")
    .select("solicitud_id, solicitudes!inner(status)")
    .eq("huella", huella)
    .not("solicitudes.status", "eq", "rechazado")
  const otra = (data || []).find((d: any) => d.solicitud_id !== propia) as any
  if (!otra) return null
  return `este mismo archivo ya se presentó en la solicitud ${otra.solicitud_id}`
}
