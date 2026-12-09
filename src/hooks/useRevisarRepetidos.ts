"use client"
import { useEffect } from "react"
import { revisarRepetidos } from "@/lib/pdfDeFactura"
import type { CfdItem } from "@/types"

/** Mantiene al día qué archivos de la lista son copia de otro, también al quitar o cambiar renglones. */
export function useRevisarRepetidos<T extends CfdItem>(items: T[], setItems: (f: (prev: T[]) => T[]) => void) {
  const firma = items.map(i => `${i.uuid}:${i.huella || ""}:${i.duplicado ? 1 : 0}`).join("|")
  useEffect(() => { setItems(prev => revisarRepetidos(prev)) }, [firma]) // eslint-disable-line react-hooks/exhaustive-deps
}
