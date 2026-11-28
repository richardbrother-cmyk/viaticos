// Servidor simulado para desarrollo y demostración: ejecuta en el navegador el mismo
// código que corre en Apps Script, con datos de ejemplo guardados en localStorage.
import { despachar, type Peticion, type Respuesta } from "../../server/core/actions"
import { MemoryStore, datosDemo, plataformaDemo, type Correo } from "../../server/mock/memory"

const K_DB = "viaticos-demo-db-v2", K_USUARIO = "viaticos-demo-usuario"

function leer(): Record<string, any[]> {
  try { const g = localStorage.getItem(K_DB); if (g) return JSON.parse(g) } catch { /* se regeneran */ }
  return datosDemo()
}
const store = new MemoryStore(leer(), () => { try { localStorage.setItem(K_DB, JSON.stringify(store.tablas)) } catch { /* sin espacio */ } })
export const correosDemo: Correo[] = []
const archivos: Record<string, { mime: string; base64: string; nombre: string }> = {}

export const usuariosDemo = () => store.rows("usuarios").filter(u => u.activo !== false && u.correo).map(u => ({ correo: u.correo as string, nombre: u.nombre as string, rol: u.rol as string }))
export const usuarioDemo = () => localStorage.getItem(K_USUARIO) || "usuario@demo.test"
export function cambiarUsuarioDemo(correo: string) { localStorage.setItem(K_USUARIO, correo); location.hash = "#/dashboard"; location.reload() }
export function reiniciarDemo() { localStorage.removeItem(K_DB); location.reload() }

const plataforma = plataformaDemo({ store, email: usuarioDemo, correos: correosDemo, archivos })

export async function apiDemo(reqs: Peticion[]): Promise<Respuesta[]> {
  await new Promise(r => setTimeout(r, 120)) // un poco de latencia, como el servidor real
  return JSON.parse(JSON.stringify(despachar(plataforma, JSON.parse(JSON.stringify(reqs)))))
}
