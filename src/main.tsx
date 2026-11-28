import { StrictMode, useSyncExternalStore } from "react"
import { createRoot } from "react-dom/client"
import "./app/globals.css"
import { ThemeProvider } from "@/contexts/ThemeContext"
import { iniciarSesion, sesion, suscribirSesion } from "@/lib/sesion"
import { iniciarRouter } from "@/router"
import App from "./App"
import { SinAcceso } from "./SinAcceso"
import { SkeletonPage } from "@/components/ui/Skeleton"
import { BarraDemo } from "@/demo/BarraDemo"

const raiz = createRoot(document.getElementById("root")!)
const pintar = (nodo: React.ReactNode) => raiz.render(
  <StrictMode>
    <ThemeProvider>
      {nodo}
      {__DEMO__ && <BarraDemo />}
    </ThemeProvider>
  </StrictMode>,
)

/** Se vuelve a montar completa cuando cambia a nombre de quién se trabaja. */
function Raiz() {
  const s = useSyncExternalStore(suscribirSesion, sesion)
  if (!s?.usuario) return <SinAcceso sesion={s} />
  return <App key={s.usuario.id} usuario={s.usuario} />
}

pintar(<div style={{ padding: 24, maxWidth: 900, margin: "0 auto" }}><SkeletonPage /></div>)

Promise.all([iniciarSesion(), iniciarRouter()])
  .then(() => pintar(<Raiz />))
  .catch((e: Error) => pintar(<SinAcceso error={e.message} />))
