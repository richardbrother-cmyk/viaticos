import { ShieldAlert } from "lucide-react"
import { BRAND } from "@/lib/brand"
import logo from "@/assets/logo.png"
import type { Sesion } from "@/lib/sesion"

const TEXTOS: Record<string, { titulo: string; texto: string }> = {
  sin_alta: {
    titulo: "Tu cuenta aún no tiene acceso",
    texto: "Pide a Administración que te dé de alta en Usuarios con este correo. En cuanto lo hagan, vuelve a abrir esta página.",
  },
  sin_correo: {
    titulo: "No pudimos identificar tu cuenta",
    texto: "Entra con tu cuenta de Google de la organización. Si ya lo hiciste, avisa a quien administra la app: la aplicación web debe estar publicada para las personas de la organización.",
  },
  sin_configurar: {
    titulo: "La instalación no está terminada",
    texto: "Falta preparar la base de datos. Quien administra la app debe ejecutar la función setup en el editor de Apps Script.",
  },
}

/** Pantalla para quien entra sin estar dado de alta. Sustituye al inicio de sesión con contraseña. */
export function SinAcceso({ sesion, error }: { sesion?: Sesion | null; error?: string }) {
  const t = error
    ? { titulo: "No se pudo abrir la app", texto: error }
    : TEXTOS[sesion?.motivo || "sin_alta"] || TEXTOS.sin_alta
  return (
    <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: "var(--bg)" }}>
      <div className="card" style={{ maxWidth: 440, width: "100%", textAlign: "center", padding: "32px 28px" }}>
        <img src={logo} alt={BRAND.producto} width={56} height={56} style={{ borderRadius: 14, marginBottom: 16 }} />
        <div style={{ fontSize: 13, color: "var(--text-3)", marginBottom: 18 }}>{BRAND.producto}</div>
        <ShieldAlert size={26} strokeWidth={1.75} style={{ color: "var(--warn)", marginBottom: 10 }} />
        <h1 style={{ fontSize: 20, fontWeight: 700, letterSpacing: "-0.02em", margin: "0 0 10px" }}>{t.titulo}</h1>
        <p style={{ fontSize: 14, color: "var(--text-2)", lineHeight: 1.5, margin: 0 }}>{t.texto}</p>
        {sesion?.email && (
          <p style={{ fontSize: 13, color: "var(--text-3)", marginTop: 18, marginBottom: 0 }}>
            Entraste como <b style={{ color: "var(--text)" }}>{sesion.email}</b>
          </p>
        )}
      </div>
    </div>
  )
}
