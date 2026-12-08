import { describe, it, expect, beforeAll } from "vitest"
import { compilarServidor, crearGas } from "./gas-falso"

let codigo: string
beforeAll(() => { codigo = compilarServidor() })
const eq = (col: string, val: any) => ({ col, op: "eq", val })

describe("servidor compilado dentro de un Apps Script simulado", () => {
  it("expone doGet, api y setup como funciones globales", () => {
    const g = crearGas(codigo)
    expect(["doGet", "api", "setup"].map(f => typeof g.ctx[f])).toEqual(["function", "function", "function"])
    const html = g.ctx.doGet({})
    expect(html.archivo).toBe("index"); expect(html.metas.viewport).toContain("width=device-width")
  })

  it("antes de setup avisa que falta configurar; setup crea hojas, catálogos y al primer administrador", () => {
    const g = crearGas(codigo)
    expect(g.api([{ fn: "boot" }])[0].error).toMatch(/setup/)
    g.ctx.setup()
    expect(g.estado.props).toMatchObject({ SPREADSHEET_ID: "libro-1", FOLDER_ID: "carpeta-1" })
    expect(Object.keys(g.libro.hojas).sort()).toEqual(["ajustes", "archivos", "bitacora", "centros", "comprobantes_cfdi", "cuentas_contables",
      "divisiones", "limites_gasto", "notificaciones", "solicitud_items", "solicitudes", "usuarios"])
    const [boot] = g.api([{ fn: "boot" }])
    expect(boot.data.usuario).toMatchObject({ correo: "admin@empresa.com", rol: "admin", activo: true })
    g.ctx.setup() // repetirlo no duplica nada
    expect(g.estado.disparadores).toEqual([{ fn: "recordatorios", dias: 1, hora: 8 }])
    expect(g.ctx.recordatorios()).toMatchObject({ anticipos: 0, correos: 0, dias1: 7, dias2: 20 })
    expect(g.libro.hojas.usuarios.getLastRow()).toBe(2)
    expect(g.libro.hojas.cuentas_contables.getLastRow()).toBe(9)
  })

  it("recorre el flujo completo sobre las hojas: alta, anticipo, autorización, archivo en Drive, correo y SAT", () => {
    const g = crearGas(codigo)
    g.ctx.setup()
    const [, , alta] = g.api([
      { fn: "q", args: { table: "centros", op: "insert", values: { id: "CB-1", nombre: "Ventas", depto: "Comercial", division: "4105" } } },
      { fn: "adminUsuarios", args: { accion: "createUser", body: { numero_empleado: "E1", nombre: "Gema Gerente", email: "gema@empresa.com", rol: "gerente", centro: "CB-1" } } },
      { fn: "boot" },
    ])
    expect(alta.data.usuario.rol).toBe("admin")
    const gerente = g.libro.hojas.usuarios.celdas[2][0]
    g.api([{ fn: "adminUsuarios", args: { accion: "createUser", body: { numero_empleado: "E2", nombre: "Luis Viajero", email: "luis@empresa.com", rol: "usuario", centro: "CB-1", gerente } } }])
    const candadosAntes = g.estado.candados

    g.estado.email = "luis@empresa.com"
    const [yo] = g.api([{ fn: "boot" }])
    expect(g.estado.candados).toBe(candadosAntes) // leer no toma el candado
    const luis = yo.data.usuario.id
    const [ins, , aviso] = g.api([
      { fn: "q", args: { table: "solicitudes", op: "insert", values: { id: "ANT-2026-0001", tipo: "anticipo", concepto: "Visita a planta", usuario_id: luis, monto: 4500.5, status: "solicitado", saldo_pendiente: 4500.5, centro_id: "CB-1" } } },
      { fn: "q", args: { table: "bitacora", op: "insert", values: { solicitud_id: "ANT-2026-0001", accion: "solicitado", usuario_id: luis, detalle: "Anticipo creado" } } },
      { fn: "avisar", args: { userIds: [gerente], title: "Nuevo anticipo por autorizar", body: "Luis solicitó $4,500.50", path: "/solicitudes/ANT-2026-0001" } },
    ])
    expect(ins.data.error).toBeNull()
    expect(g.estado.candados).toBe(candadosAntes + 1)
    expect(aviso.data.enviados).toBe(1)
    expect(g.estado.correos[0]).toMatchObject({ to: "gema@empresa.com", subject: "Viáticos Zapata · Nuevo anticipo por autorizar", name: "Viáticos Zapata" })
    expect(g.estado.correos[0].htmlBody).toContain("https://script.google.com/a/macros/empresa.com/s/ABC/exec?p=%2Fsolicitudes%2FANT-2026-0001")
    // Luis no puede aprobarse
    expect(g.api([{ fn: "q", args: { table: "solicitudes", op: "update", values: { status: "liberado" }, filters: [eq("id", "ANT-2026-0001")] } }])[0].data.error).toBeTruthy()

    g.estado.email = "gema@empresa.com"
    const [, leida] = g.api([
      { fn: "q", args: { table: "solicitudes", op: "update", values: { status: "autorizado" }, filters: [eq("id", "ANT-2026-0001")] } },
      { fn: "q", args: { table: "solicitudes", op: "select", select: "id,status,monto, quien:usuarios!usuario_id(nombre), bitacora(accion)", filters: [eq("id", "ANT-2026-0001")], single: "single" } },
    ])
    expect(leida.data.data).toEqual({ id: "ANT-2026-0001", status: "autorizado", monto: 4500.5, quien: { nombre: "Luis Viajero" }, bitacora: [{ accion: "solicitado" }] })
    const hoja = g.libro.hojas.solicitudes
    expect(hoja.celdas[1][hoja.celdas[0].indexOf("status")]).toBe("autorizado")
    expect(hoja.celdas[1][hoja.celdas[0].indexOf("monto")]).toBe("4500.5") // texto plano en la hoja

    // Archivo: va a una subcarpeta de Drive con el folio y solo se entrega a quien puede ver la solicitud
    g.estado.email = "luis@empresa.com"
    const [sub] = g.api([{ fn: "subir", args: { ruta: "ANT-2026-0001/1.xml", nombre: "factura.xml", mime: "text/xml", base64: Buffer.from("<x/>").toString("base64") } }])
    expect(sub.data.path).toBe("drive:f" + sub.data.path.slice(7))
    const archivo: any = Object.values(g.estado.archivos)[0]
    expect(archivo).toMatchObject({ carpeta: "carpeta-1/ANT-2026-0001", acceso: "DOMAIN_WITH_LINK" })
    expect(archivo.blob.bytes.toString()).toBe("<x/>")
    const [url, ajena] = g.api([{ fn: "urlsDeArchivos", args: { refs: [sub.data.path] } }, { fn: "urlsDeArchivos", args: { refs: ["drive:id-de-otro-archivo"] } }])
    expect(url.data.urls[sub.data.path]).toBe(`https://drive.google.com/file/d/${archivo.id}/view`)
    expect(ajena.data.urls["drive:id-de-otro-archivo"]).toBeNull()

    // ZIP con todos los archivos de la solicitud: se crea en Drive y se entrega un enlace de descarga
    g.api([{ fn: "q", args: { table: "solicitudes", op: "insert", values: { id: "REE-2026-0002", tipo: "reembolso", concepto: "Taxi", usuario_id: luis, monto: 100, status: "solicitado" } } }])
    const [sub2] = g.api([{ fn: "subir", args: { ruta: "REE-2026-0002/2.pdf", nombre: "ticket.pdf", mime: "application/pdf", base64: Buffer.from("PDF").toString("base64") } }])
    g.api([{ fn: "q", args: { table: "comprobantes_cfdi", op: "insert", values: [
      { solicitud_id: "REE-2026-0002", uuid: "U-1", emisor: "Taxis Unidos", total: 60, cuenta: "x", archivo_url: sub.data.path },
      { solicitud_id: "REE-2026-0002", uuid: "U-2", emisor: "Caseta", total: 40, cuenta: "x", archivo_url: sub2.data.path } ] } }])
    const [zip, zip2] = g.api([{ fn: "zipComprobantes", args: { solicitudId: "REE-2026-0002" } }, { fn: "zipComprobantes", args: { solicitudId: "REE-2026-0002" } }])
    expect(zip.data).toMatchObject({ nombre: "comprobantes_REE-2026-0002.zip", archivos: 2 })
    expect(zip.data.url).toMatch(/^https:\/\/drive\.google\.com\/file\/d\/f\d+\/view$/)
    // el ZIP viaja en la respuesta: la descarga no depende de la sesión de Drive del navegador
    expect(Buffer.from(zip.data.datos, "base64").toString()).toBe("ZIP:comprobantes_REE-2026-0002.zip")
    const zips: any[] = Object.values(g.estado.archivos).filter((f: any) => f.blob.esZip)
    expect(zips.map(z => [z.carpeta, z.papelera])).toEqual([["carpeta-1/descargas", true], ["carpeta-1/descargas", false]]) // el anterior va a la papelera
    expect(zips[1].blob.contenido.map((x: any) => [x.nombre, x.bytes.toString()])).toEqual([["01_Taxis_Unidos_factura.xml", "<x/>"], ["02_Caseta_ticket.pdf", "PDF"]])
    expect(zip2.data.url).toContain(zips[1].id)

    const [sat] = g.api([{ fn: "validarSat", args: { cfdis: [{ uuid: "9F8E7D6C-1111-4222-8333-444455556666", rfcEmisor: "HSA010101AB1", rfcReceptor: "EMP010101AB1", total: 3480 }] } }])
    expect(sat.data.resultados[0]).toMatchObject({ estado: "Vigente", vigente: true, metodo: "sat-soap" })
    expect(g.estado.fetch[0]).toMatchObject({ method: "post", muteHttpExceptions: true, headers: { SOAPAction: "http://tempuri.org/IConsultaCFDIService/Consulta" } })
    expect(g.estado.fetch[0].payload).toContain("tt=3480.00")
  })

  it("una cuenta que no está dada de alta no puede leer ni escribir", () => {
    const g = crearGas(codigo)
    g.ctx.setup()
    g.estado.email = "intruso@empresa.com"
    const [boot, leer, escribir] = g.api([{ fn: "boot" }, { fn: "q", args: { table: "usuarios", op: "select" } },
      { fn: "q", args: { table: "notificaciones", op: "insert", values: { usuario_id: "x", titulo: "hola" } } }])
    expect(boot.data).toMatchObject({ usuario: null, motivo: "sin_alta" })
    expect(leer.data.error.message).toMatch(/Sesión/); expect(escribir.data.error.message).toMatch(/Sesión/)
    expect(g.api("no es una lista" as any)[0].error).toBeTruthy()
  })
})
