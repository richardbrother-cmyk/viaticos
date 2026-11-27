import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import "./app/globals.css"
import { ThemeProvider } from "@/contexts/ThemeContext"
import { iniciarSesion } from "@/lib/sesion"
import { iniciarRouter } from "@/router"
import App from "./App"
import { SinAcceso } from "./SinAcceso"
import { SkeletonPage } from "@/components/ui/Skeleton"
import { BarraDemo } from "@/demo/BarraDemo"

declare const __DEMO__: boolean

const raiz = createRoot(document.getElementById("root")!)
const pintar = (nodo: React.ReactNode) => raiz.render(
  <StrictMode>
    <ThemeProvider>
      {nodo}
      {__DEMO__ && <BarraDemo />}
    </ThemeProvider>
  </StrictMode>,
)

pintar(<div style={{ padding: 24, maxWidth: 900, margin: "0 auto" }}><SkeletonPage /></div>)

Promise.all([iniciarSesion(), iniciarRouter()])
  .then(([s]) => pintar(s.usuario ? <App usuario={s.usuario} /> : <SinAcceso sesion={s} />))
  .catch((e: Error) => pintar(<SinAcceso error={e.message} />))
