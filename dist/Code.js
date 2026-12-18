// Generado por `npm run build` a partir de server/. No editar aquí: los cambios se pierden.

"use strict";
var App = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // server/gas/main.ts
  var main_exports = {};
  __export(main_exports, {
    activarRecordatorios: () => activarRecordatorios,
    api: () => api,
    doGet: () => doGet,
    recordatorios: () => recordatorios2,
    setup: () => setup
  });

  // server/core/schema.ts
  var SCHEMA = {
    usuarios: {
      pk: "id",
      cols: {
        id: "s",
        numero_empleado: "s",
        nombre: "s",
        iniciales: "s",
        correo: "s",
        rol: "s",
        centro_id: "s",
        gerente_id: "s",
        division: "s",
        clabe: "s",
        banco: "s",
        activo: "b",
        notif_correo: "b",
        administrado_por: "s",
        acceso_polizas: "b",
        ver_todo: "b",
        ver_arbol: "b",
        divisiones_admin: "s",
        suplente_id: "s",
        suplente_desde: "s",
        suplente_hasta: "s",
        created_at: "s"
      },
      defaults: { id: "uuid", activo: true, notif_correo: true, acceso_polizas: false, ver_todo: false, ver_arbol: false, created_at: "now" }
    },
    centros: {
      pk: "id",
      cols: { id: "s", nombre: "s", depto: "s", division: "s", ceco: "s", activo: "b" },
      defaults: { activo: true }
    },
    divisiones: {
      pk: "codigo",
      cols: { codigo: "s", nombre: "s", descripcion: "s", activo: "b" },
      defaults: { activo: true }
    },
    cuentas_contables: {
      pk: "cuenta",
      cols: { cuenta: "s", nombre: "s", grupo: "s", activo: "b" },
      defaults: { activo: true }
    },
    limites_gasto: {
      pk: "id",
      cols: { id: "s", nombre: "s", cuenta: "s", limite_monto: "n", limite_diario: "n", aplica_rol: "s", por_persona: "b", activo: "b", created_at: "s" },
      defaults: { id: "uuid", activo: true, created_at: "now" }
    },
    ajustes: {
      pk: "clave",
      cols: { clave: "s", valor: "s", descripcion: "s", updated_at: "s" },
      defaults: { updated_at: "now" }
    },
    solicitudes: {
      pk: "id",
      cols: {
        id: "s",
        tipo: "s",
        concepto: "s",
        usuario_id: "s",
        monto: "n",
        status: "s",
        saldo_pendiente: "n",
        anticipo_ref: "s",
        motivo_rechazo: "s",
        notas: "s",
        comprobantes: "n",
        centro_id: "s",
        division: "s",
        capturado_por: "s",
        origen: "s",
        anticipo_ref_externo: "s",
        poliza_sap: "s",
        poliza_capturada_por: "s",
        poliza_capturada_at: "s",
        excedente_a_favor: "n",
        excedente_no_reconocido: "n",
        excedente_de: "s",
        alerta_1_at: "s",
        alerta_2_at: "s",
        alerta_pend_at: "s",
        fecha_salida: "s",
        fecha_regreso: "s",
        fecha: "s",
        created_at: "s"
      },
      defaults: { saldo_pendiente: 0, comprobantes: 0, fecha: "now", created_at: "now" }
    },
    solicitud_items: {
      pk: "id",
      cols: { id: "s", solicitud_id: "s", cuenta: "s", descripcion: "s", monto: "n", orden: "n" },
      defaults: { id: "uuid" }
    },
    comprobantes_cfdi: {
      pk: "id",
      cols: {
        id: "s",
        solicitud_id: "s",
        uuid: "s",
        emisor: "s",
        concepto: "s",
        subtotal: "n",
        iva: "n",
        otros_impuestos: "n",
        total: "n",
        cuenta: "s",
        nombre_cuenta: "s",
        confianza: "n",
        archivo_url: "s",
        archivo_pdf_url: "s",
        archivo_xml_url: "s",
        rfc_emisor: "s",
        rfc_receptor: "s",
        sat_estado: "s",
        sat_validado_at: "s",
        observaciones: "s",
        comensales: "n",
        huella: "s",
        fecha_emision: "s",
        created_at: "s"
      },
      defaults: { id: "uuid", created_at: "now" }
    },
    notificaciones: {
      pk: "id",
      cols: {
        id: "s",
        usuario_id: "s",
        titulo: "s",
        cuerpo: "s",
        mensaje: "s",
        tipo: "s",
        leida: "b",
        solicitud_id: "s",
        ref_id: "s",
        created_at: "s"
      },
      defaults: { id: "uuid", leida: false, created_at: "now" }
    },
    bitacora: {
      pk: "id",
      cols: { id: "s", solicitud_id: "s", accion: "s", usuario_id: "s", detalle: "s", ts: "s" },
      defaults: { id: "uuid", ts: "now" }
    },
    // Registro de archivos subidos a Drive. Solo lo usa el servidor; la app no lo consulta.
    archivos: {
      pk: "id",
      cols: { id: "s", ruta: "s", nombre: "s", usuario_id: "s", created_at: "s" },
      defaults: { created_at: "now" }
    }
  };
  var TABLAS_PUBLICAS = Object.keys(SCHEMA).filter((t) => t !== "archivos");
  var RELS = {
    solicitudes: {
      comprobantes_cfdi: [{ kind: "many", fk: "solicitud_id" }],
      solicitud_items: [{ kind: "many", fk: "solicitud_id" }],
      bitacora: [{ kind: "many", fk: "solicitud_id" }],
      usuarios: [{ kind: "one", fk: "usuario_id" }],
      centros: [{ kind: "one", fk: "centro_id" }]
    },
    comprobantes_cfdi: { solicitudes: [{ kind: "one", fk: "solicitud_id" }] },
    solicitud_items: { solicitudes: [{ kind: "one", fk: "solicitud_id" }] },
    usuarios: {
      centros: [{ kind: "one", fk: "centro_id" }],
      usuarios: [{ kind: "one", fk: "gerente_id" }, { kind: "one", fk: "suplente_id" }],
      solicitudes: [{ kind: "many", fk: "usuario_id" }]
    },
    bitacora: {
      usuarios: [{ kind: "one", fk: "usuario_id" }],
      solicitudes: [{ kind: "one", fk: "solicitud_id" }]
    },
    notificaciones: {
      usuarios: [{ kind: "one", fk: "usuario_id" }],
      solicitudes: [{ kind: "one", fk: "solicitud_id" }]
    }
  };
  function leerCelda(tabla, col, v) {
    if (v === "" || v === null || v === void 0) return null;
    if (v instanceof Date) v = v.toISOString();
    const t = SCHEMA[tabla]?.cols[col];
    if (t === "n") {
      const n = typeof v === "number" ? v : parseFloat(String(v).replace(/,/g, ""));
      return Number.isFinite(n) ? n : null;
    }
    if (t === "b") return v === true || /^(true|verdadero|sí|si|1)$/i.test(String(v).trim());
    let s = String(v);
    if (s.startsWith("'=")) s = s.slice(1);
    if (!t && (s === "true" || s === "false")) return s === "true";
    return s;
  }
  function escribirCelda(v) {
    if (v === null || v === void 0) return "";
    if (typeof v === "boolean") return v ? "true" : "false";
    if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
    if (v instanceof Date) return v.toISOString();
    const s = typeof v === "object" ? JSON.stringify(v) : String(v);
    return s.startsWith("=") ? "'" + s : s;
  }

  // server/core/negocio.ts
  var EN_PROCESO = ["solicitado", "autorizado", "validado"];
  function anticiposSinComprobar(solicitudes) {
    const conComprobacionEnProceso = new Set(
      solicitudes.filter((s) => s.tipo === "comprobacion" && s.anticipo_ref && EN_PROCESO.includes(s.status)).map((s) => s.anticipo_ref)
    );
    return solicitudes.filter((s) => s.tipo === "anticipo" && ["liberado", "parcial"].includes(s.status) && (parseFloat(String(s.saldo_pendiente ?? 0)) || 0) > 0 && !conComprobacionEnProceso.has(s.id));
  }
  function mensajeAnticipoBloqueado(pendientes) {
    const folios = pendientes.map((s) => s.id).join(", ");
    return pendientes.length === 1 ? `No puedes solicitar otro anticipo: el anticipo ${folios} sigue sin comprobar. Sube su comprobaci\xF3n y podr\xE1s pedir uno nuevo en cuanto est\xE9 en proceso.` : `No puedes solicitar otro anticipo: los anticipos ${folios} siguen sin comprobar. Sube sus comprobaciones y podr\xE1s pedir uno nuevo en cuanto est\xE9n en proceso.`;
  }
  function divisionesDe(u) {
    return String(u?.divisiones_admin ?? "").split(/[,;|\s]+/).map((x) => x.trim()).filter(Boolean);
  }
  function adminCubre(admin, division) {
    const alcance = divisionesDe(admin);
    return alcance.length === 0 || alcance.includes(String(division ?? "").trim());
  }
  function adminsPara(admins, division) {
    const cubren = admins.filter((a) => adminCubre(a, division));
    return cubren.length ? cubren : admins;
  }
  var TOLERANCIA_PCT_DEFECTO = 10;
  function leerToleranciaPct(valor) {
    const n = parseFloat(String(valor ?? ""));
    return Number.isFinite(n) && n >= 0 && n <= 100 ? n : TOLERANCIA_PCT_DEFECTO;
  }
  var AJUSTES = {
    tolerancia_comprobacion_pct: {
      defecto: String(TOLERANCIA_PCT_DEFECTO),
      etiqueta: "Tolerancia al comprobar de m\xE1s",
      unidad: "%",
      min: 0,
      max: 100,
      descripcion: "Porcentaje del anticipo que se reembolsa cuando la comprobaci\xF3n lo rebasa. Lo que pase de ah\xED corre por cuenta del colaborador. Con 0 no se reembolsa ning\xFAn excedente"
    },
    alerta_anticipo_dias_1: {
      defecto: "7",
      etiqueta: "Primer aviso de anticipo sin comprobar",
      unidad: "d\xEDas",
      min: 0,
      max: 365,
      descripcion: "D\xEDas despu\xE9s de liberado el anticipo en que se manda el primer correo de recordatorio. Con 0 no se manda"
    },
    alerta_anticipo_dias_2: {
      defecto: "20",
      etiqueta: "Segundo aviso de anticipo sin comprobar",
      unidad: "d\xEDas",
      min: 0,
      max: 365,
      descripcion: "D\xEDas despu\xE9s de liberado el anticipo en que se manda el segundo correo de recordatorio. Con 0 no se manda"
    },
    alerta_autorizacion_dias: {
      defecto: "5",
      etiqueta: "Aviso de solicitudes detenidas",
      unidad: "d\xEDas",
      min: 0,
      max: 365,
      descripcion: "D\xEDas que una solicitud puede esperar a que la autoricen, validen o paguen antes de mandarle un recordatorio a quien le toca. Se repite cada tantos d\xEDas mientras siga detenida. Con 0 no se manda"
    },
    dias_max_factura: {
      defecto: "30",
      etiqueta: "Antig\xFCedad m\xE1xima de una factura",
      unidad: "d\xEDas",
      min: 1,
      max: 365,
      descripcion: "Antig\xFCedad m\xE1xima (en d\xEDas) de una factura para aceptarla en una comprobaci\xF3n"
    }
  };
  function errorDeAjuste(clave, valor) {
    const def = AJUSTES[clave];
    if (!def) return null;
    const txt2 = String(valor ?? "").trim(), n = Number(txt2);
    if (!txt2 || !Number.isFinite(n) || n < def.min || n > def.max || def.unidad === "d\xEDas" && !Number.isInteger(n))
      return `${def.etiqueta}: escribe un n\xFAmero${def.unidad === "d\xEDas" ? " entero" : ""} entre ${def.min} y ${def.max}`;
    return null;
  }
  function leerDiasAlerta(valor, defecto) {
    const n = parseInt(String(valor ?? ""), 10);
    return Number.isFinite(n) && n >= 0 && n <= 365 ? n : parseInt(defecto, 10);
  }
  function subordinados(usuarios, jefeId) {
    const porJefe = /* @__PURE__ */ new Map();
    usuarios.forEach((u) => {
      if (u.gerente_id) porJefe.set(String(u.gerente_id), [...porJefe.get(String(u.gerente_id)) || [], String(u.id)]);
    });
    const vistos = /* @__PURE__ */ new Set(), cola = [String(jefeId)];
    while (cola.length) {
      for (const id of porJefe.get(cola.pop()) || []) {
        if (id === String(jefeId) || vistos.has(id)) continue;
        vistos.add(id);
        cola.push(id);
      }
    }
    return vistos;
  }

  // server/core/engine.ts
  var ErrorApp = class extends Error {
    constructor(m, code) {
      super(m);
      this.code = code;
    }
  };
  var RLS = (t) => new ErrorApp(`No tienes permiso para esta operaci\xF3n en "${t}"`, "42501");
  var Ctx = class {
    constructor(p) {
      this.p = p;
      /** Quien entró con su cuenta de Google. */
      this.real = null;
      /**
       * A nombre de quién se trabaja. Normalmente es la misma persona; cambia cuando alguien
       * captura los viáticos de un usuario sin correo que tiene asignado (ver actuarComo).
       * Todas las reglas de acceso se evalúan contra esta identidad.
       */
      this.yo = null;
      this.cache = {};
      this.arbol = null;
      const correo = (p.email() || "").trim().toLowerCase();
      if (correo) {
        this.real = p.store.rows("usuarios").find((u) => String(u.correo || "").trim().toLowerCase() === correo && u.activo !== false) || null;
      }
      this.yo = this.real;
    }
    /**
     * Pasa a trabajar a nombre de un usuario administrado, o vuelve a la cuenta propia.
     * Solo se puede con usuarios activos, sin correo, que tengan a quien entró como administrador.
     */
    actuarComo(id) {
      this.yo = this.real;
      if (!id || !this.real || id === this.real.id) return;
      const u = this.porId("usuarios").get(String(id));
      if (!u || u.activo === false || u.correo || u.administrado_por !== this.real.id)
        throw new ErrorApp("No administras los vi\xE1ticos de esa persona", "403");
      this.yo = u;
    }
    get realId() {
      return this.real?.id || "";
    }
    get delegado() {
      return !!this.real && !!this.yo && this.yo.id !== this.real.id;
    }
    /** Usuarios sin correo cuyos viáticos captura quien entró. */
    administrados() {
      if (!this.real) return [];
      return this.store.rows("usuarios").filter((u) => u.administrado_por === this.realId && u.activo !== false && !u.correo);
    }
    get store() {
      return this.p.store;
    }
    get uid() {
      return this.yo?.id || "";
    }
    get rol() {
      return this.yo?.rol || "";
    }
    get esAdmin() {
      return this.rol === "admin" || this.rol === "demo";
    }
    /** Staff para consultar: el auditor ve todo igual que las áreas, pero no escribe (ver `despachar`). */
    get esStaff() {
      return ["admin", "demo", "tesoreria", "contador", "auditor"].includes(this.rol);
    }
    /** Rol de solo consulta: puede leer toda la operación y nada más. */
    get esAuditor() {
      return this.real?.rol === "auditor" || this.rol === "auditor";
    }
    /**
     * Puede consultar todas las solicitudes: las áreas que pagan y contabilizan, y además
     * quien tenga el permiso de pólizas o el de consulta general (un director, por ejemplo).
     * Los permisos son de solo lectura: no dejan autorizar ni modificar nada.
     */
    get veTodas() {
      return this.esStaff || this.yo?.acceso_polizas === true || this.yo?.ver_todo === true;
    }
    /** Índice por llave primaria, recalculado cuando la tabla cambia. */
    porId(tabla) {
      if (!this.cache[tabla]) {
        const pk = SCHEMA[tabla].pk, m = /* @__PURE__ */ new Map();
        this.store.rows(tabla).forEach((r) => m.set(String(r[pk]), r));
        this.cache[tabla] = m;
      }
      return this.cache[tabla];
    }
    invalidar(tabla) {
      delete this.cache[tabla];
      if (tabla === "usuarios") this.arbol = null;
    }
    /**
     * Con el permiso "ve a su equipo completo", ¿esta persona está debajo de mí a cualquier nivel?
     * Es solo de consulta: autorizar sigue siendo cosa del gerente directo.
     */
    enMiArbol(usuarioId) {
      if (!this.uid || this.yo?.ver_arbol !== true) return false;
      if (!this.arbol) this.arbol = subordinados(this.store.rows("usuarios"), this.uid);
      return this.arbol.has(String(usuarioId));
    }
    /** ¿Soy el gerente de este usuario? */
    esMiEquipo(usuarioId) {
      const u = this.porId("usuarios").get(String(usuarioId));
      return !!u && !!this.uid && u.gerente_id === this.uid;
    }
    esMia(solicitudId) {
      const s = this.porId("solicitudes").get(String(solicitudId));
      return !!s && s.usuario_id === this.uid;
    }
    puedoVerSolicitud(solicitudId) {
      const s = this.porId("solicitudes").get(String(solicitudId));
      if (!s) return false;
      if (s.status === "borrador") return s.usuario_id === this.uid;
      return s.usuario_id === this.uid || this.veTodas || this.esMiEquipo(s.usuario_id) || this.enMiArbol(s.usuario_id);
    }
  };
  var CATALOGOS = ["centros", "divisiones", "limites_gasto", "cuentas_contables", "ajustes"];
  var ESTADOS_DE_APROBACION = ["autorizado", "validado", "liberado"];
  function ajusteValido(r) {
    const error = errorDeAjuste(String(r.clave), r.valor);
    if (error) throw new ErrorApp(error, "23514");
  }
  function excedenteDentroDelTope(c, r) {
    const aFavor = parseFloat(String(r.excedente_a_favor ?? 0)) || 0;
    if (aFavor <= 0) return;
    const ant = r.tipo === "comprobacion" && r.anticipo_ref ? c.porId("solicitudes").get(String(r.anticipo_ref)) : null;
    if (!ant || ant.usuario_id !== r.usuario_id) throw new ErrorApp("El excedente a favor solo aplica a la comprobaci\xF3n de un anticipo propio", "42501");
    const pct = leerToleranciaPct(c.store.rows("ajustes").find((a) => a.clave === "tolerancia_comprobacion_pct")?.valor);
    if (aFavor > (parseFloat(String(ant.monto)) || 0) * pct / 100 + 0.01)
      throw new ErrorApp(`El reembolso por excedente no puede pasar del ${pct}% del anticipo`, "42501");
  }
  function reembolsoDeExcedenteValido(c, r) {
    if (!["admin", "demo"].includes(c.rol) || r.tipo !== "reembolso" || r.status !== "validado") return false;
    const comp = c.porId("solicitudes").get(String(r.excedente_de || ""));
    if (!comp || comp.tipo !== "comprobacion" || comp.status !== "validado" || comp.usuario_id !== r.usuario_id) return false;
    const aFavor = parseFloat(String(comp.excedente_a_favor ?? 0)) || 0;
    if (aFavor <= 0 || Math.abs(aFavor - (parseFloat(String(r.monto)) || 0)) > 0.01) return false;
    return !c.store.rows("solicitudes").some((s) => s.origen === "excedente" && s.excedente_de === comp.id);
  }
  var Reglas = {
    ver(c, t, r) {
      if (CATALOGOS.includes(t) || t === "usuarios") return true;
      if (t === "solicitudes") return r.usuario_id === c.uid || r.status !== "borrador" && (c.veTodas || c.esMiEquipo(r.usuario_id) || c.enMiArbol(r.usuario_id));
      if (t === "solicitud_items" || t === "comprobantes_cfdi") return c.puedoVerSolicitud(r.solicitud_id);
      if (t === "notificaciones") return r.usuario_id === c.uid;
      if (t === "bitacora") return r.solicitud_id ? c.puedoVerSolicitud(r.solicitud_id) : c.esStaff;
      return false;
    },
    insertar(c, t, r) {
      if (t === "ajustes" && c.esAdmin) ajusteValido(r);
      if (CATALOGOS.includes(t)) return c.esAdmin;
      if (t === "solicitudes") {
        if (r.alerta_1_at || r.alerta_2_at || r.alerta_pend_at) return false;
        if (r.origen === "excedente") return reembolsoDeExcedenteValido(c, r);
        const borrador = r.status === "borrador" && r.tipo === "comprobacion";
        if (r.usuario_id !== c.uid || r.status !== "solicitado" && !borrador) return false;
        excedenteDentroDelTope(c, r);
        return true;
      }
      if (t === "solicitud_items") return c.esMia(r.solicitud_id);
      if (t === "comprobantes_cfdi") return c.esMia(r.solicitud_id) || c.esAdmin;
      if (t === "notificaciones") return true;
      if (t === "bitacora") return !r.solicitud_id || c.puedoVerSolicitud(r.solicitud_id);
      return false;
    },
    /** `antes` es la fila actual; `despues`, cómo quedaría. */
    actualizar(c, t, antes, despues) {
      if (t === "ajustes" && c.esAdmin) ajusteValido(despues);
      if (CATALOGOS.includes(t)) return c.esAdmin || "omitir";
      if (t === "usuarios") {
        if (!c.esAdmin) return "omitir";
        if (despues.id !== antes.id) return false;
        if (despues.numero_empleado && c.store.rows("usuarios").some((u) => u.id !== antes.id && String(u.numero_empleado || "").trim() === String(despues.numero_empleado).trim()))
          throw new ErrorApp(`Ya existe un usuario con el n\xFAmero de empleado ${despues.numero_empleado}`, "23505");
        if (despues.correo && String(despues.correo).toLowerCase() !== String(antes.correo || "").toLowerCase()) {
          const correo = String(despues.correo).trim().toLowerCase();
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) throw new ErrorApp("El correo no es v\xE1lido", "23514");
          if (c.store.rows("usuarios").some((u) => u.id !== antes.id && String(u.correo || "").toLowerCase() === correo))
            throw new ErrorApp("Ya existe un usuario con ese correo", "23505");
        }
        if (despues.divisiones_admin) {
          if (!["admin", "demo", "tesoreria"].includes(despues.rol)) return false;
          const validas = new Set(c.store.rows("divisiones").map((d) => String(d.codigo)));
          const mal = divisionesDe(despues).filter((d) => !validas.has(d));
          if (mal.length) throw new ErrorApp(`No existe la divisi\xF3n ${mal.join(", ")}`, "23503");
        }
        if (despues.administrado_por) {
          const adm = c.porId("usuarios").get(String(despues.administrado_por));
          if (despues.correo || despues.administrado_por === despues.id || !adm || !adm.correo || adm.activo === false) return false;
          if (despues.rol !== "usuario") return false;
        }
        return c.rol === "admin" || despues.rol !== "admin" && antes.rol !== "admin";
      }
      if (t === "solicitudes") {
        const privilegiado = ["admin", "demo", "tesoreria"].includes(c.rol) || c.esMiEquipo(antes.usuario_id);
        if (!privilegiado && antes.usuario_id !== c.uid) return "omitir";
        if (despues.id !== antes.id || despues.usuario_id !== antes.usuario_id) return false;
        if (antes.status === "borrador" && (antes.usuario_id !== c.uid || !["borrador", "solicitado"].includes(despues.status) || despues.tipo !== antes.tipo)) return false;
        if (antes.status !== "borrador" && despues.status === "borrador") return false;
        if ((despues.alerta_pend_at ?? null) !== (antes.alerta_pend_at ?? null)) return false;
        if ((despues.alerta_1_at ?? null) !== (antes.alerta_1_at ?? null) || (despues.alerta_2_at ?? null) !== (antes.alerta_2_at ?? null)) return false;
        if ((despues.origen ?? null) !== (antes.origen ?? null) || (despues.excedente_de ?? null) !== (antes.excedente_de ?? null)) return false;
        if ((parseFloat(String(despues.excedente_a_favor ?? 0)) || 0) > (parseFloat(String(antes.excedente_a_favor ?? 0)) || 0) + 0.01) excedenteDentroDelTope(c, despues);
        const dueno = c.porId("usuarios").get(String(antes.usuario_id));
        if (despues.status !== antes.status && ["autorizado", "validado"].includes(despues.status) && dueno?.administrado_por && dueno.administrado_por === c.realId) return false;
        if (despues.poliza_sap !== antes.poliza_sap || despues.poliza_capturada_por !== antes.poliza_capturada_por || despues.poliza_capturada_at !== antes.poliza_capturada_at) return false;
        if (c.esAdmin && despues.status !== antes.status && ["autorizado", "validado"].includes(despues.status) && !c.esMiEquipo(antes.usuario_id) && !adminCubre(c.yo, dueno?.division))
          throw new ErrorApp(`Esta solicitud es de la divisi\xF3n ${dueno?.division || "sin divisi\xF3n"}, que no tienes asignada (${divisionesDe(c.yo).join(", ")})`, "42501");
        if (c.rol === "tesoreria" && antes.status === "validado" && despues.status !== antes.status && !adminCubre(c.yo, dueno?.division))
          throw new ErrorApp(`Este pago es de la divisi\xF3n ${dueno?.division || "sin divisi\xF3n"}, que no tienes asignada (${divisionesDe(c.yo).join(", ")})`, "42501");
        if (antes.tipo === "reembolso" && antes.status === "validado" && ["comprobado", "liberado"].includes(despues.status) && !antes.excedente_de && !String(antes.poliza_sap || "").trim())
          throw new ErrorApp("Este reembolso todav\xEDa no tiene su p\xF3liza capturada en SAP: no se puede liberar", "42501");
        if (!privilegiado && despues.status !== antes.status && ESTADOS_DE_APROBACION.includes(despues.status)) return false;
        return true;
      }
      if (t === "comprobantes_cfdi") {
        const area = ["admin", "demo", "contador"].includes(c.rol), mia = c.esMia(antes.solicitud_id);
        if (!area && !mia) return "omitir";
        const abierta = ["borrador", "solicitado", "autorizado", "devuelto"].includes(c.porId("solicitudes").get(String(antes.solicitud_id))?.status);
        if (!area && !abierta) return false;
        if (despues.cuenta !== antes.cuenta) {
          if (!abierta) throw new ErrorApp("La solicitud ya fue validada: la cuenta contable ya no se puede cambiar", "42501");
          if (!c.esAdmin && !mia) return false;
          const cuenta = c.porId("cuentas_contables").get(String(despues.cuenta));
          if (!cuenta || cuenta.activo === false) throw new ErrorApp(`La cuenta ${despues.cuenta} no existe en el cat\xE1logo o est\xE1 inactiva`, "23503");
        }
        return true;
      }
      if (t === "notificaciones") return antes.usuario_id === c.uid ? despues.usuario_id === c.uid : "omitir";
      return "omitir";
    },
    borrar(c, t, r) {
      if (CATALOGOS.includes(t)) return c.rol === "admin";
      if (t === "solicitudes") return r.status === "borrador" ? r.usuario_id === c.uid : c.rol === "admin";
      if (t === "solicitud_items") return c.esMia(r.solicitud_id) || c.esAdmin;
      if (t === "comprobantes_cfdi") return c.esMia(r.solicitud_id) || c.rol === "admin";
      if (t === "notificaciones") return r.usuario_id === c.uid;
      return false;
    }
  };
  function ocultarSensibles(c, t, r) {
    if (t !== "usuarios" || r.id === c.uid || c.esStaff) return r;
    return { ...r, clabe: null, banco: null };
  }
  function partir(s) {
    const out = [];
    let nivel = 0, cur = "";
    for (const ch of s) {
      if (ch === "(") nivel++;
      if (ch === ")") nivel--;
      if (ch === "," && nivel === 0) {
        out.push(cur);
        cur = "";
      } else cur += ch;
    }
    if (cur.trim()) out.push(cur);
    return out.map((x) => x.trim()).filter(Boolean);
  }
  function parseSelect(s) {
    const sel = { cols: [], embeds: [] };
    for (const parte of partir(s && s.trim() ? s : "*")) {
      const m = parte.match(/^(?:(\w+)\s*:\s*)?(\w+)((?:!\w+)*)\s*\(([\s\S]*)\)$/);
      if (m) {
        const hints = m[3].split("!").filter(Boolean);
        sel.embeds.push({
          nombre: m[1] || m[2],
          tabla: m[2],
          inner: hints.includes("inner"),
          fk: hints.find((h) => h !== "inner" && h !== "left"),
          sel: parseSelect(m[4])
        });
      } else if (parte === "*") sel.cols = "*";
      else if (sel.cols !== "*") sel.cols.push(parte.includes(":") ? parte.split(":")[1].trim() : parte);
    }
    return sel;
  }
  function listaPg(v) {
    if (Array.isArray(v)) return v;
    return String(v).trim().replace(/^\(|\)$/g, "").split(",").map((x) => x.trim().replace(/^"|"$/g, ""));
  }
  function comparar(a, b) {
    const na = typeof a === "number" ? a : Number(a), nb = typeof b === "number" ? b : Number(b);
    if (a !== "" && b !== "" && typeof a !== "boolean" && typeof b !== "boolean" && Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
    const sa = String(a), sb = String(b);
    return sa < sb ? -1 : sa > sb ? 1 : 0;
  }
  function igual(a, b) {
    if (typeof a === "boolean" || typeof b === "boolean") return String(a) === String(b);
    if (typeof a === "number" || typeof b === "number") return comparar(a, b) === 0;
    return String(a) === String(b);
  }
  function comoRegex(patron, i) {
    const esc3 = String(patron).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, "[\\s\\S]*").replace(/_/g, "[\\s\\S]");
    return new RegExp("^" + esc3 + "$", i ? "i" : "");
  }
  function cumple(r, f) {
    const v = r[f.col];
    if (f.op === "is") {
      const r1 = f.val === null || f.val === "null" ? v === null || v === void 0 : igual(v, f.val);
      return f.neg ? !r1 : r1;
    }
    if (v === null || v === void 0) return false;
    let ok;
    switch (f.op) {
      case "eq":
        ok = igual(v, f.val);
        break;
      case "neq":
        ok = !igual(v, f.val);
        break;
      case "gt":
        ok = comparar(v, f.val) > 0;
        break;
      case "gte":
        ok = comparar(v, f.val) >= 0;
        break;
      case "lt":
        ok = comparar(v, f.val) < 0;
        break;
      case "lte":
        ok = comparar(v, f.val) <= 0;
        break;
      case "like":
        ok = comoRegex(f.val, false).test(String(v));
        break;
      case "ilike":
        ok = comoRegex(f.val, true).test(String(v));
        break;
      case "in":
        ok = listaPg(f.val).some((x) => igual(v, x));
        break;
      default:
        throw new ErrorApp(`Operador no soportado: ${f.op}`);
    }
    return f.neg ? !ok : ok;
  }
  function validarTabla(t) {
    if (!TABLAS_PUBLICAS.includes(t)) throw new ErrorApp(`La tabla "${t}" no existe`, "42P01");
  }
  function proyectar(c, tabla, filas, sel, filtros) {
    const propios = filtros.filter((f) => !f.col.includes("."));
    const base = filas.filter((r) => propios.every((f) => cumple(r, f)));
    const anidados = sel.embeds.map((e) => {
      validarTabla(e.tabla);
      const rels = RELS[tabla]?.[e.tabla];
      if (!rels) throw new ErrorApp(`No hay relaci\xF3n entre "${tabla}" y "${e.tabla}"`);
      const rel = e.fk && rels.find((r) => r.fk === e.fk) || rels[0];
      const fs = filtros.filter((f) => f.col.startsWith(e.nombre + ".") || f.col.startsWith(e.tabla + ".")).map((f) => ({ ...f, col: f.col.slice(f.col.indexOf(".") + 1) }));
      const visibles = c.store.rows(e.tabla).filter((r) => Reglas.ver(c, e.tabla, r));
      const hijos = proyectarConOrigen(c, e.tabla, visibles, e.sel, fs);
      const indice = /* @__PURE__ */ new Map();
      const clave = rel.kind === "many" ? rel.fk : SCHEMA[e.tabla].pk;
      hijos.forEach((h) => {
        const k = String(h.origen[clave]);
        if (!indice.has(k)) indice.set(k, []);
        indice.get(k).push(h.salida);
      });
      return { e, rel, indice };
    });
    const pk = SCHEMA[tabla].pk;
    const salida = [];
    for (const r0 of base) {
      const r = ocultarSensibles(c, tabla, r0);
      let o = {};
      if (sel.cols === "*") o = { ...r };
      else for (const col of sel.cols) o[col] = r[col] === void 0 ? null : r[col];
      let descartar = false;
      for (const { e, rel, indice } of anidados) {
        if (rel.kind === "many") {
          const lista = indice.get(String(r[pk])) || [];
          if (e.inner && !lista.length) {
            descartar = true;
            break;
          }
          o[e.nombre] = lista;
        } else {
          const uno = r[rel.fk] == null ? null : (indice.get(String(r[rel.fk])) || [])[0] || null;
          if (e.inner && !uno) {
            descartar = true;
            break;
          }
          o[e.nombre] = uno;
        }
      }
      if (!descartar) salida.push(o);
    }
    return salida;
  }
  function proyectarConOrigen(c, tabla, filas, sel, filtros) {
    const propios = filtros.filter((f) => !f.col.includes("."));
    return filas.filter((r) => propios.every((f) => cumple(r, f))).map((origen) => {
      const salida = proyectar(c, tabla, [origen], sel, filtros.filter((f) => f.col.includes(".")))[0];
      return { origen, salida };
    }).filter((x) => x.salida);
  }
  function ordenar(filas, orden) {
    if (!orden?.length) return filas;
    return filas.slice().sort((a, b) => {
      for (const o of orden) {
        const va = a[o.col], vb = b[o.col];
        const na = va === null || va === void 0, nb = vb === null || vb === void 0;
        if (na && nb) continue;
        if (na) return o.asc ? 1 : -1;
        if (nb) return o.asc ? -1 : 1;
        const d = comparar(va, vb);
        if (d) return o.asc ? d : -d;
      }
      return 0;
    });
  }
  function conDefaults(c, tabla, v) {
    const def = SCHEMA[tabla].defaults || {};
    const r = { ...v };
    for (const k of Object.keys(def)) {
      if (r[k] !== void 0 && r[k] !== null && r[k] !== "") continue;
      const d = def[k];
      r[k] = d === "uuid" ? c.p.uuid() : d === "now" ? c.p.now().toISOString() : d;
    }
    for (const k of Object.keys(r)) if (r[k] === void 0) r[k] = null;
    return r;
  }
  function insertar(c, tabla, valores) {
    const pk = SCHEMA[tabla].pk;
    const nuevas = valores.map((v) => {
      const r = conDefaults(c, tabla, v);
      if (tabla === "bitacora") {
        r.usuario_id = c.uid;
        if (c.delegado) r.detalle = `${r.detalle || ""} \xB7 capturado por ${c.real.nombre}`.replace(/^ · /, "");
      }
      if (tabla === "solicitudes") r.capturado_por = c.delegado ? c.realId : null;
      if (tabla === "notificaciones") {
        const dest = c.porId("usuarios").get(String(r.usuario_id));
        if (dest && !dest.correo && dest.administrado_por) {
          r.titulo = `${dest.nombre}: ${r.titulo || ""}`;
          r.usuario_id = dest.administrado_por;
        }
      }
      if (r[pk] === null || r[pk] === void 0 || r[pk] === "") throw new ErrorApp(`Falta "${pk}" en ${tabla}`, "23502");
      if (!Reglas.insertar(c, tabla, r)) throw RLS(tabla);
      return r;
    });
    if (tabla === "solicitudes" && nuevas.some((r) => r.tipo === "anticipo")) {
      const pendientes = anticiposSinComprobar(c.store.rows("solicitudes").filter((s) => s.usuario_id === c.uid));
      if (pendientes.length) throw new ErrorApp(mensajeAnticipoBloqueado(pendientes), "ANTICIPO_PENDIENTE");
    }
    const existentes = c.porId(tabla), vistos = /* @__PURE__ */ new Set();
    for (const r of nuevas) {
      const k = String(r[pk]);
      if (existentes.has(k) || vistos.has(k)) throw new ErrorApp(`duplicate key: ya existe un registro con ${pk} = ${k}`, "23505");
      vistos.add(k);
    }
    c.store.insert(tabla, nuevas);
    c.invalidar(tabla);
    return nuevas;
  }
  function actualizar(c, tabla, cambios, filtros) {
    const filas = c.store.rows(tabla);
    const aplicar = [];
    filas.forEach((r, idx) => {
      if (!Reglas.ver(c, tabla, r) || !filtros.every((f) => cumple(r, f))) return;
      const despues = { ...r, ...cambios };
      const permiso = Reglas.actualizar(c, tabla, r, despues);
      if (permiso === "omitir") return;
      if (!permiso) throw RLS(tabla);
      aplicar.push({ idx, fila: despues });
    });
    if (aplicar.length) {
      c.store.update(tabla, aplicar);
      c.invalidar(tabla);
    }
    return aplicar.map((a) => a.fila);
  }
  function borrar(c, tabla, filtros) {
    const filas = c.store.rows(tabla);
    const idxs = [], borradas = [];
    filas.forEach((r, idx) => {
      if (Reglas.ver(c, tabla, r) && filtros.every((f) => cumple(r, f)) && Reglas.borrar(c, tabla, r)) {
        idxs.push(idx);
        borradas.push(r);
      }
    });
    if (!idxs.length) return [];
    c.store.remove(tabla, idxs);
    c.invalidar(tabla);
    if (tabla === "solicitudes") {
      const ids = new Set(borradas.map((r) => r.id));
      for (const hija of ["solicitud_items", "comprobantes_cfdi"]) {
        const hs = c.store.rows(hija).map((r, i) => ids.has(r.solicitud_id) ? i : -1).filter((i) => i >= 0);
        if (hs.length) {
          c.store.remove(hija, hs);
          c.invalidar(hija);
        }
      }
    }
    return borradas;
  }
  function ejecutar(c, q) {
    try {
      if (!c.yo) throw new ErrorApp("Sesi\xF3n no v\xE1lida", "401");
      validarTabla(q.table);
      const filtros = q.filters || [];
      filtros.forEach((f) => {
        if (!/^[\w.]+$/.test(f.col)) throw new ErrorApp("Filtro inv\xE1lido");
      });
      const sel = parseSelect(q.select);
      let filas;
      if (q.op === "select") {
        filas = c.store.rows(q.table).filter((r) => Reglas.ver(c, q.table, r));
      } else {
        if (q.op === "delete" || q.op === "update") {
          if (!filtros.length) throw new ErrorApp("Falta el filtro: no se permite modificar toda la tabla");
        }
        if (q.op === "insert") filas = insertar(c, q.table, [].concat(q.values || []));
        else if (q.op === "update") filas = actualizar(c, q.table, q.values || {}, filtros);
        else if (q.op === "delete") filas = borrar(c, q.table, filtros);
        else if (q.op === "upsert") {
          const col = q.onConflict || SCHEMA[q.table].pk;
          filas = [];
          for (const v of [].concat(q.values || [])) {
            const existe = c.store.rows(q.table).some((r3) => igual(r3[col], v[col]));
            const r = existe ? actualizar(c, q.table, v, [{ col, op: "eq", val: v[col] }]) : insertar(c, q.table, [v]);
            if (existe && !r.length) throw RLS(q.table);
            filas.push(...r);
          }
        } else throw new ErrorApp("Operaci\xF3n no soportada");
        if (!q.returning) return { data: null, error: null };
      }
      let data = proyectar(c, q.table, ordenarAntes(filas, q), sel, q.op === "select" ? filtros : []);
      if (q.limit != null) data = data.slice(0, q.limit);
      if (q.single) {
        if (data.length === 1) return { data: data[0], error: null };
        if (q.single === "maybe" && data.length === 0) return { data: null, error: null };
        return { data: null, error: { message: data.length ? "Se esperaba un solo registro y hay varios" : "No se encontr\xF3 el registro", code: "PGRST116" } };
      }
      return { data, error: null };
    } catch (e) {
      if (!(e instanceof ErrorApp)) c.p.log("Error en consulta", q.table, q.op, e && e.stack || e);
      return { data: null, error: { message: e?.message || String(e), code: e?.code } };
    }
  }
  function ordenarAntes(filas, q) {
    return ordenar(filas, q.order);
  }

  // server/core/cfdiImpuestos.ts
  var r2 = (n) => Math.round(n * 100) / 100;
  var attr = (tag, nombre) => (tag.match(new RegExp(`\\s${nombre}="([^"]*)"`, "i")) || [])[1] || "";
  var num = (tag, nombre) => parseFloat(attr(tag, nombre)) || 0;
  var esIva = (tag) => {
    const i = attr(tag, "Impuesto").toUpperCase();
    return i === "002" || i === "IVA";
  };
  var etiquetas = (texto, nombre) => texto.match(new RegExp(`<(?:\\w+:)?${nombre}\\b[^>]*>`, "gi")) || [];
  function traslados(bloque) {
    const t = bloque.match(/<(?:\w+:)?Traslados\b[^>]*>([\s\S]*?)<\/(?:\w+:)?Traslados>/i);
    return t ? etiquetas(t[1], "Traslado") : [];
  }
  function impuestosDeCfdi(xml) {
    if (!/<(?:\w+:)?Comprobante\b/i.test(xml || "")) return null;
    const conceptos = xml.match(/<(?:\w+:)?Concepto\b[^>]*?(?:\/>|>[\s\S]*?<\/(?:\w+:)?Concepto>)/gi) || [];
    const fin = xml.search(/<\/(?:\w+:)?Conceptos>/i);
    const resto = fin >= 0 ? xml.slice(fin) : "";
    const resumen = resto.match(/<(?:\w+:)?Impuestos\b[^>]*>[\s\S]*?<\/(?:\w+:)?Impuestos>/i);
    let lista = resumen ? traslados(resumen[0]) : [];
    if (!lista.length) lista = conceptos.flatMap((c) => traslados(c));
    let iva = 0, otros = 0;
    lista.forEach((t) => {
      if (esIva(t)) iva += num(t, "Importe");
      else otros += num(t, "Importe");
    });
    const locales = etiquetas(xml, "ImpuestosLocales")[0];
    if (locales) otros += num(locales, "TotaldeTraslados");
    const conHidrocarburos = /HidroYPetro/i.test(xml);
    conceptos.forEach((c) => {
      const cab = c.match(/^<[^>]*>/)[0];
      if (!conHidrocarburos && !/^1510/.test(attr(cab, "ClaveProdServ"))) return;
      const base = traslados(c).filter(esIva).reduce((a, t) => a + num(t, "Base"), 0);
      const dif = num(cab, "Importe") - num(cab, "Descuento") - base;
      if (base > 0 && dif > 5e-3) otros += dif;
    });
    return { iva: r2(iva), otros: r2(otros) };
  }

  // server/core/importar.ts
  var ROLES = ["usuario", "gerente", "tesoreria", "contador", "admin", "demo", "auditor"];
  var MAX_FILAS = 1e3;
  var txt = (v) => String(v ?? "").trim();
  var siNo = (v, porDefecto) => {
    const s = txt(v).toLowerCase();
    if (!s) return porDefecto;
    if (["si", "s\xED", "s", "1", "true", "verdadero", "x", "yes"].includes(s)) return true;
    if (["no", "n", "0", "false", "falso"].includes(s)) return false;
    return null;
  };
  var iniciales = (nombre) => nombre.split(/\s+/).filter(Boolean).map((w) => w[0]).join("").toUpperCase().slice(0, 3);
  function importarUsuarios(c, a) {
    if (!c.yo) throw new Error("Sesi\xF3n no v\xE1lida");
    if (c.rol !== "admin") throw new Error("Solo administraci\xF3n puede hacer cargas masivas de usuarios");
    const filas = Array.isArray(a.filas) ? a.filas : [];
    if (!filas.length) throw new Error("El archivo no trae filas de usuarios");
    if (filas.length > MAX_FILAS) throw new Error(`El archivo trae ${filas.length} filas; el m\xE1ximo por carga es ${MAX_FILAS}`);
    const existentes = c.store.rows("usuarios");
    const centros = new Set(c.store.rows("centros").map((x) => txt(x.id).toUpperCase()));
    const divisiones = new Set(c.store.rows("divisiones").map((x) => txt(x.codigo)));
    const errores = [];
    const err = (i, mensaje) => errores.push({ fila: i + 2, mensaje });
    const plan = filas.map((f, i) => {
      const numero = txt(f.numero_empleado), correo = txt(f.correo).toLowerCase();
      let actual = numero ? existentes.find((u) => txt(u.numero_empleado) === numero) : void 0;
      if (!actual && correo) {
        const porCorreo = existentes.find((u) => txt(u.correo).toLowerCase() === correo);
        if (porCorreo && !txt(porCorreo.numero_empleado)) actual = porCorreo;
      }
      return { f, i, numero, correo, actual, id: actual?.id || c.p.uuid() };
    });
    const idPorNumero = /* @__PURE__ */ new Map(), correoFinal = /* @__PURE__ */ new Map(), conCorreo = /* @__PURE__ */ new Set();
    const tocados = new Set(plan.filter((p) => p.actual).map((p) => p.id));
    existentes.forEach((u) => {
      if (tocados.has(u.id)) return;
      if (txt(u.numero_empleado)) idPorNumero.set(txt(u.numero_empleado), u.id);
      if (txt(u.correo)) {
        correoFinal.set(txt(u.correo).toLowerCase(), u.id);
        conCorreo.add(u.id);
      }
    });
    plan.forEach((p) => {
      if (!p.numero) return;
      if (idPorNumero.has(p.numero)) err(p.i, `El n\xFAmero de empleado ${p.numero} est\xE1 repetido`);
      else idPorNumero.set(p.numero, p.id);
      const administrado = !!txt(p.f.administrado_por_numero_empleado);
      if (p.correo && !administrado) {
        if (correoFinal.has(p.correo)) err(p.i, `El correo ${p.correo} est\xE1 repetido o ya lo usa otra persona`);
        else {
          correoFinal.set(p.correo, p.id);
          conCorreo.add(p.id);
        }
      }
    });
    const resultado = plan.map((p) => {
      const { f, i, numero, correo, actual } = p;
      const nombre = txt(f.nombre);
      if (!numero) err(i, "Falta el n\xFAmero de empleado");
      if (!nombre) err(i, "Falta el nombre");
      const numAdmin = txt(f.administrado_por_numero_empleado);
      let administrado_por = null;
      if (numAdmin) {
        if (correo) err(i, "Una persona administrada por otra no lleva correo: deja vac\xEDa una de las dos columnas");
        const idAdmin = idPorNumero.get(numAdmin);
        if (!idAdmin) err(i, `No existe el n\xFAmero de empleado ${numAdmin} indicado en administrado_por`);
        else if (idAdmin === p.id) err(i, "Una persona no puede administrarse a s\xED misma");
        else if (!conCorreo.has(idAdmin)) err(i, `Quien administra (${numAdmin}) debe tener correo`);
        else administrado_por = idAdmin;
      } else if (!correo) err(i, "Falta el correo (o indica qui\xE9n administra sus vi\xE1ticos)");
      else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) err(i, `El correo "${correo}" no es v\xE1lido`);
      let rol = txt(f.rol).toLowerCase() || (actual ? txt(actual.rol) : "usuario") || "usuario";
      if (rol === "tesorer\xEDa") rol = "tesoreria";
      if (!ROLES.includes(rol)) err(i, `Rol "${txt(f.rol)}" no v\xE1lido. Usa: ${ROLES.filter((r) => r !== "demo").join(", ")}`);
      if (administrado_por && rol !== "usuario") err(i, "Una persona sin correo solo puede tener rol usuario");
      const centro = txt(f.centro).toUpperCase();
      if (!centro) err(i, "Falta el centro de beneficio");
      else if (!centros.has(centro)) err(i, `No existe el centro "${centro}". Dalo de alta primero en Centros`);
      const division = txt(f.division) || (actual ? txt(actual.division) : "");
      if (division && divisiones.size && !divisiones.has(division)) err(i, `No existe la divisi\xF3n "${division}"`);
      const numGerente = txt(f.gerente_numero_empleado);
      let gerente_id = actual ? actual.gerente_id ?? null : null;
      if (/^(-|ninguno|sin gerente)$/i.test(numGerente)) gerente_id = null;
      else if (numGerente) {
        const idG = idPorNumero.get(numGerente);
        if (!idG) err(i, `No existe el n\xFAmero de empleado ${numGerente} indicado como gerente`);
        else if (idG === p.id) err(i, "Una persona no puede ser su propio gerente");
        else gerente_id = idG;
      }
      let clabe = txt(f.clabe).replace(/^="?|"$/g, "").replace(/[\s-]/g, "");
      if (/e\+?\d+$/i.test(clabe)) err(i, "La CLABE viene en notaci\xF3n cient\xEDfica: da formato de Texto a esa columna en Excel y vuelve a escribirla");
      else if (clabe && !/^\d{18}$/.test(clabe)) err(i, "La CLABE debe tener 18 d\xEDgitos");
      const acceso = siNo(f.acceso_polizas, actual ? actual.acceso_polizas === true : false);
      const verTodo = siNo(f.ver_todo, actual ? actual.ver_todo === true : false);
      if (verTodo === null) err(i, 'ver_todo debe ser "si" o "no"');
      if (verTodo && administrado_por) err(i, "Una persona sin correo no puede tener consulta general");
      const verArbol = siNo(f.ver_arbol, actual ? actual.ver_arbol === true : false);
      if (verArbol === null) err(i, 'ver_arbol debe ser "si" o "no"');
      if (verArbol && administrado_por) err(i, "Una persona sin correo no puede ver a un equipo");
      const activo = siNo(f.activo, actual ? actual.activo !== false : true);
      if (acceso === null) err(i, 'acceso_polizas debe ser "si" o "no"');
      if (activo === null) err(i, 'activo debe ser "si" o "no"');
      if (acceso && administrado_por) err(i, "Una persona sin correo no puede tener acceso a p\xF3lizas");
      const divs = f.divisiones_admin === void 0 ? txt(actual?.divisiones_admin) : txt(f.divisiones_admin).split(/[,;|\s]+/).filter(Boolean).join(",");
      if (divs && rol !== "admin" && rol !== "tesoreria") err(i, "divisiones_admin solo aplica a usuarios con rol admin o tesoreria");
      else if (divs && divisiones.size) {
        const mal = divs.split(",").filter((d) => !divisiones.has(d));
        if (mal.length) err(i, `No existe la divisi\xF3n ${mal.join(", ")} indicada en divisiones_admin`);
      }
      if (actual && actual.id === c.realId && (rol !== "admin" || activo === false)) err(i, "No puedes quitarte el rol admin ni desactivarte en una carga masiva");
      const fila = {
        ...actual || { notif_correo: true, suplente_id: null, suplente_desde: null, suplente_hasta: null, created_at: c.p.now().toISOString() },
        id: p.id,
        numero_empleado: numero,
        nombre,
        iniciales: iniciales(nombre),
        correo: administrado_por ? null : correo || null,
        rol,
        centro_id: centro || null,
        division: division || null,
        gerente_id,
        administrado_por,
        clabe: clabe || (actual ? actual.clabe ?? null : null),
        banco: txt(f.banco) || (actual ? actual.banco ?? null : null),
        acceso_polizas: acceso === true,
        ver_todo: verTodo === true,
        ver_arbol: verArbol === true,
        activo: activo !== false,
        divisiones_admin: divs || null
      };
      return { fila, actual };
    });
    resultado.forEach(({ fila }, i) => {
      if (!fila.correo && resultado.some((r) => r.fila.administrado_por === fila.id)) err(i, "Esta persona administra a otras: necesita correo");
    });
    const nuevos = resultado.filter((r) => !r.actual).length;
    const base = { total: filas.length, nuevos, actualizados: filas.length - nuevos };
    errores.sort((x, y) => x.fila - y.fila);
    if (errores.length || !a.aplicar) return { ok: !errores.length, aplicado: false, ...base, errores: errores.slice(0, 200) };
    const cambios = resultado.filter((r) => r.actual).map((r) => ({ idx: existentes.indexOf(r.actual), fila: r.fila }));
    if (cambios.length) c.store.update("usuarios", cambios);
    const altas = resultado.filter((r) => !r.actual).map((r) => r.fila);
    if (altas.length) c.store.insert("usuarios", altas);
    c.invalidar("usuarios");
    return { ok: true, aplicado: true, ...base, errores: [] };
  }
  var ORIGEN_SALDO_INICIAL = "saldo_inicial";
  function aNumero(v) {
    const s = txt(v).replace(/[$\s]/g, "").replace(/,(?=\d{3}(\D|$))/g, "");
    return /^\d+(\.\d{1,2})?$/.test(s) ? parseFloat(s) : NaN;
  }
  function aFecha(v) {
    const s = txt(v);
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/), y = 0, mes = 0, d = 0;
    if (m) {
      y = +m[1];
      mes = +m[2];
      d = +m[3];
    } else if (m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/)) {
      d = +m[1];
      mes = +m[2];
      y = +m[3];
    } else return null;
    const f = new Date(Date.UTC(y, mes - 1, d, 18));
    return f.getUTCFullYear() === y && f.getUTCMonth() === mes - 1 && f.getUTCDate() === d ? f.toISOString() : null;
  }
  function importarSaldos(c, a) {
    if (!c.yo) throw new Error("Sesi\xF3n no v\xE1lida");
    if (c.rol !== "admin") throw new Error("Solo administraci\xF3n puede cargar saldos iniciales");
    const filas = Array.isArray(a.filas) ? a.filas : [];
    if (!filas.length) throw new Error("El archivo no trae filas de saldos");
    if (filas.length > MAX_FILAS) throw new Error(`El archivo trae ${filas.length} filas; el m\xE1ximo por carga es ${MAX_FILAS}`);
    const usuarios = c.store.rows("usuarios"), solicitudes = c.store.rows("solicitudes");
    const yaCargados = solicitudes.filter((s) => s.origen === ORIGEN_SALDO_INICIAL);
    const errores = [];
    const err = (i, mensaje) => errores.push({ fila: i + 2, mensaje });
    const ahora = c.p.now();
    const anio = ahora.getFullYear();
    let consecutivo = yaCargados.reduce((mx, s) => Math.max(mx, parseInt(String(s.id).split("-").pop() || "0", 10) || 0), 0);
    const clave = (uid, ref, fecha, saldo) => ref ? `${uid}|ref|${ref.toLowerCase()}` : `${uid}|${fecha.slice(0, 10)}|${saldo}`;
    const vistos = new Set(yaCargados.map((s) => clave(s.usuario_id, txt(s.anticipo_ref_externo), txt(s.fecha), Number(s.monto))));
    const nuevas = [];
    filas.forEach((f, i) => {
      const numero = txt(f.numero_empleado);
      const u = numero ? usuarios.find((x) => txt(x.numero_empleado) === numero) : void 0;
      if (!numero) err(i, "Falta el n\xFAmero de empleado");
      else if (!u) err(i, `No existe un usuario con el n\xFAmero de empleado ${numero}`);
      else if (u.activo === false) err(i, `El usuario ${numero} est\xE1 desactivado`);
      const saldo = aNumero(f.saldo_pendiente);
      if (!txt(f.saldo_pendiente)) err(i, "Falta el saldo pendiente");
      else if (!Number.isFinite(saldo) || saldo <= 0) err(i, `El saldo "${txt(f.saldo_pendiente)}" no es un importe v\xE1lido mayor a cero`);
      const fecha = txt(f.fecha) ? aFecha(f.fecha) : ahora.toISOString();
      if (!fecha) err(i, `La fecha "${txt(f.fecha)}" no es v\xE1lida. Usa AAAA-MM-DD o DD/MM/AAAA`);
      else if (new Date(fecha).getTime() > ahora.getTime() + 864e5) err(i, "La fecha no puede ser futura");
      const ref = txt(f.referencia).slice(0, 80);
      if (!u || !fecha || !Number.isFinite(saldo) || saldo <= 0) return;
      const k = clave(u.id, ref, fecha, saldo);
      if (vistos.has(k)) {
        err(i, ref ? `El saldo con referencia "${ref}" de ${numero} ya est\xE1 cargado o viene repetido` : `Ya hay un saldo inicial de ${numero} con esa fecha e importe (o viene repetido). Si son dos anticipos distintos, dist\xEDnguelos con la columna referencia`);
        return;
      }
      vistos.add(k);
      const concepto = txt(f.concepto).slice(0, 200) || "Saldo inicial de anticipo";
      nuevas.push({
        id: `SI-${anio}-${String(++consecutivo).padStart(4, "0")}`,
        tipo: "anticipo",
        concepto,
        usuario_id: u.id,
        monto: saldo,
        status: "liberado",
        saldo_pendiente: saldo,
        comprobantes: 0,
        centro_id: u.centro_id ?? null,
        fecha,
        created_at: ahora.toISOString(),
        capturado_por: c.realId,
        origen: ORIGEN_SALDO_INICIAL,
        anticipo_ref_externo: ref || null,
        notas: `SALDO_INICIAL${ref ? " \xB7 Ref: " + ref : ""}`
      });
    });
    const base = { total: filas.length, nuevos: nuevas.length, actualizados: 0 };
    errores.sort((x, y) => x.fila - y.fila);
    if (errores.length || !a.aplicar) return { ok: !errores.length, aplicado: false, ...base, errores: errores.slice(0, 200) };
    c.store.insert("solicitudes", nuevas);
    c.store.insert("bitacora", nuevas.map((s) => ({
      id: c.p.uuid(),
      solicitud_id: s.id,
      accion: "liberado",
      usuario_id: c.realId,
      ts: ahora.toISOString(),
      detalle: `Saldo inicial cargado por ${c.real.nombre}${s.anticipo_ref_externo ? " \xB7 Ref: " + s.anticipo_ref_externo : ""}`
    })));
    c.store.insert("notificaciones", nuevas.map((s) => {
      const u = usuarios.find((x) => x.id === s.usuario_id);
      const delegado = !u.correo && u.administrado_por;
      return {
        id: c.p.uuid(),
        usuario_id: delegado ? u.administrado_por : u.id,
        tipo: "liberacion",
        leida: false,
        titulo: `${delegado ? u.nombre + ": " : ""}Tienes un saldo de anticipo por comprobar`,
        cuerpo: `Se registr\xF3 un saldo de ${s.monto.toLocaleString("es-MX", { style: "currency", currency: "MXN" })} \xB7 ${s.concepto}. Sube tu comprobaci\xF3n.`,
        solicitud_id: s.id,
        ref_id: s.id,
        created_at: ahora.toISOString()
      };
    }));
    c.invalidar("solicitudes");
    return { ok: true, aplicado: true, ...base, errores: [] };
  }

  // server/core/recordatorios.ts
  var DIA = 864e5;
  var esc = (s) => String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  var num2 = (v) => parseFloat(String(v ?? 0)) || 0;
  var mxn = (n) => "$" + n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  function recordatoriosAnticipos(p, o = {}) {
    const store = p.store, ahora = p.now();
    const ajuste = (clave) => store.rows("ajustes").find((a) => a.clave === clave)?.valor;
    const dias1 = leerDiasAlerta(ajuste("alerta_anticipo_dias_1"), AJUSTES.alerta_anticipo_dias_1.defecto);
    const dias2 = leerDiasAlerta(ajuste("alerta_anticipo_dias_2"), AJUSTES.alerta_anticipo_dias_2.defecto);
    const res = { anticipos: 0, personas: 0, correos: 0, sinCorreo: 0, pendientes: 0, dias1, dias2, motivos: [] };
    if (!dias1 && !dias2) return res;
    const solicitudes = store.rows("solicitudes");
    const usuarios = new Map(store.rows("usuarios").map((u) => [String(u.id), u]));
    const liberado = /* @__PURE__ */ new Map();
    for (const b of store.rows("bitacora")) {
      if (b.accion !== "liberado") continue;
      const t = new Date(String(b.ts)).getTime();
      if (Number.isFinite(t) && t > (liberado.get(String(b.solicitud_id)) || 0)) liberado.set(String(b.solicitud_id), t);
    }
    const porPersona = /* @__PURE__ */ new Map();
    const deCada = /* @__PURE__ */ new Map();
    solicitudes.forEach((s) => {
      const k = String(s.usuario_id);
      if (!deCada.has(k)) deCada.set(k, []);
      deCada.get(k).push(s);
    });
    deCada.forEach((lista, uid) => {
      const u = usuarios.get(uid);
      if (!u || u.activo === false) return;
      for (const s of anticiposSinComprobar(lista)) {
        const desde = liberado.get(String(s.id)) || new Date(String(s.fecha || s.created_at)).getTime();
        if (!Number.isFinite(desde)) continue;
        const dias = Math.floor((ahora.getTime() - desde) / DIA);
        const nivel = dias2 && dias >= dias2 && !s.alerta_2_at ? 2 : dias1 && dias >= dias1 && !s.alerta_1_at && !s.alerta_2_at ? 1 : 0;
        if (!nivel) continue;
        if (!porPersona.has(uid)) porPersona.set(uid, []);
        porPersona.get(uid).push({ idx: solicitudes.indexOf(s), s, dias, nivel });
        res.anticipos++;
      }
    });
    res.personas = porPersona.size;
    const cambios = [], avisos = [];
    const sello = ahora.toISOString();
    let sinCuota = false;
    porPersona.forEach((lista, uid) => {
      const u = usuarios.get(uid);
      const delegado = !u.correo && u.administrado_por ? usuarios.get(String(u.administrado_por)) : null;
      const dest = delegado || u;
      const puedeRecibir = !!dest.correo && dest.activo !== false && dest.notif_correo !== false;
      if (!puedeRecibir) res.sinCorreo++;
      if (o.simular) return;
      if (sinCuota) {
        res.pendientes += lista.length;
        return;
      }
      const segundo = lista.some((x) => x.nivel === 2);
      const uno = lista.length === 1;
      const titulo = `${delegado ? u.nombre + ": " : ""}${segundo ? "Segundo aviso \xB7 " : ""}${uno ? "Tienes un anticipo sin comprobar" : `Tienes ${lista.length} anticipos sin comprobar`}`;
      if (puedeRecibir) {
        if (p.mailQuota() <= 0) {
          sinCuota = true;
          res.pendientes += lista.length;
          res.motivos.push("Se agot\xF3 la cuota diaria de correo de Google; los avisos restantes salen en la siguiente corrida");
          return;
        }
        const enlace = `${p.appUrl()}?p=${encodeURIComponent(uno ? `/solicitudes/${lista[0].s.id}` : "/solicitudes")}`;
        const renglon = (x) => `${x.s.id} \xB7 ${x.s.concepto || "Anticipo"} \xB7 liberado hace ${x.dias} d\xEDas \xB7 por comprobar ${mxn(num2(x.s.saldo_pendiente))}`;
        const intro = `${delegado ? `${u.nombre} tiene` : "Tienes"} ${uno ? "un anticipo que ya fue pagado y sigue" : "anticipos que ya fueron pagados y siguen"} sin comprobar.`;
        const cierre = "Sube la comprobaci\xF3n con tus facturas o, si te sobr\xF3 dinero, devuelve el saldo desde la app. Mientras siga pendiente no podr\xE1s solicitar otro anticipo.";
        try {
          p.sendMail({
            to: dest.correo,
            subject: `Vi\xE1ticos Zapata \xB7 ${titulo}`,
            text: `${titulo}

${intro}

${lista.map((x) => "- " + renglon(x)).join("\n")}

${cierre}

Abrir en la app: ${enlace}`,
            html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#1d1d1f">
<h2 style="font-size:18px;margin:0 0 12px">${esc(titulo)}</h2>
<p style="font-size:14px;line-height:1.5;margin:0 0 12px">${esc(intro)}</p>
<ul style="font-size:14px;line-height:1.6;margin:0 0 16px;padding-left:20px">${lista.map((x) => `<li>${esc(renglon(x))}</li>`).join("")}</ul>
<p style="font-size:14px;line-height:1.5;margin:0 0 20px">${esc(cierre)}</p>
<p style="margin:0 0 24px"><a href="${esc(enlace)}" style="background:#0b8f78;color:#fff;text-decoration:none;padding:10px 18px;border-radius:999px;font-size:14px;font-weight:bold">Abrir en la app</a></p>
<p style="font-size:12px;color:#6e6e73;margin:0">Recordatorio autom\xE1tico del sistema de vi\xE1ticos.</p>
</div>`
          });
          res.correos++;
        } catch (e) {
          res.motivos.push(`${dest.correo}: ${e?.message || e}`);
          res.pendientes += lista.length;
          return;
        }
      }
      for (const x of lista) {
        const fila = { ...x.s, alerta_1_at: x.s.alerta_1_at || sello };
        if (x.nivel === 2) fila.alerta_2_at = sello;
        cambios.push({ idx: x.idx, fila });
        avisos.push({
          id: p.uuid(),
          usuario_id: dest.id,
          tipo: "recordatorio",
          leida: false,
          titulo: `${delegado ? u.nombre + ": " : ""}${x.nivel === 2 ? "Segundo aviso \xB7 " : ""}Anticipo sin comprobar`,
          cuerpo: `${x.s.id} se liber\xF3 hace ${x.dias} d\xEDas y tiene ${mxn(num2(x.s.saldo_pendiente))} por comprobar.`,
          solicitud_id: x.s.id,
          ref_id: x.s.id,
          created_at: sello
        });
      }
    });
    if (cambios.length) store.update("solicitudes", cambios);
    if (avisos.length) store.insert("notificaciones", avisos);
    return res;
  }
  var PASO = { solicitado: "por autorizar", autorizado: "por validar", validado: "por pagar" };
  var TIPO = { anticipo: "Anticipo", comprobacion: "Comprobaci\xF3n", reembolso: "Reembolso" };
  function recordatoriosPendientes(p, o = {}) {
    const store = p.store, ahora = p.now();
    const dias = leerDiasAlerta(store.rows("ajustes").find((a) => a.clave === "alerta_autorizacion_dias")?.valor, AJUSTES.alerta_autorizacion_dias.defecto);
    const res = { solicitudes: 0, personas: 0, correos: 0, sinCorreo: 0, pendientes: 0, dias, motivos: [] };
    if (!dias) return res;
    const solicitudes = store.rows("solicitudes");
    const lista = store.rows("usuarios"), usuarios = new Map(lista.map((u) => [String(u.id), u]));
    const activos = lista.filter((u) => u.activo !== false);
    const admins = activos.filter((u) => u.rol === "admin"), tesoreria = activos.filter((u) => u.rol === "tesoreria");
    const ultimo = /* @__PURE__ */ new Map();
    for (const b of store.rows("bitacora")) {
      const t = new Date(String(b.ts)).getTime();
      if (Number.isFinite(t) && t > (ultimo.get(String(b.solicitud_id)) || 0)) ultimo.set(String(b.solicitud_id), t);
    }
    const porPersona = /* @__PURE__ */ new Map();
    const tocadas = /* @__PURE__ */ new Set();
    solicitudes.forEach((s, idx) => {
      if (!PASO[String(s.status)]) return;
      const desde = ultimo.get(String(s.id)) || new Date(String(s.fecha || s.created_at)).getTime();
      if (!Number.isFinite(desde)) return;
      const espera = Math.floor((ahora.getTime() - desde) / DIA);
      if (espera < dias) return;
      const sello = s.alerta_pend_at ? new Date(String(s.alerta_pend_at)).getTime() : 0;
      if (sello > desde && ahora.getTime() - sello < dias * DIA - DIA / 2) return;
      const dueno = usuarios.get(String(s.usuario_id));
      let responsables;
      if (s.status === "validado") responsables = adminsPara(tesoreria, dueno?.division);
      else {
        const g = dueno?.gerente_id ? usuarios.get(String(dueno.gerente_id)) : void 0;
        const gerenteValido = g && g.activo !== false && g.id !== dueno?.administrado_por && g.id !== s.usuario_id;
        responsables = s.status === "solicitado" && gerenteValido ? [g] : adminsPara(admins, dueno?.division).filter((a) => a.id !== s.usuario_id);
      }
      if (!responsables.length) return;
      res.solicitudes++;
      tocadas.add(idx);
      for (const r of responsables) {
        const k = String(r.id);
        if (!porPersona.has(k)) porPersona.set(k, []);
        porPersona.get(k).push({ idx, s, dias: espera, dueno });
      }
    });
    res.personas = porPersona.size;
    const avisadas = /* @__PURE__ */ new Set(), avisos = [];
    const selloNuevo = ahora.toISOString();
    let sinCuota = false;
    porPersona.forEach((items, uid) => {
      const u = usuarios.get(uid);
      const puedeRecibir = !!u.correo && u.notif_correo !== false;
      if (!puedeRecibir) res.sinCorreo++;
      if (o.simular) return;
      if (sinCuota) return;
      items.sort((a, b) => b.dias - a.dias);
      const uno = items.length === 1;
      const titulo = uno ? `Tienes una solicitud detenida desde hace ${items[0].dias} d\xEDas` : `Tienes ${items.length} solicitudes detenidas, la m\xE1s antigua desde hace ${items[0].dias} d\xEDas`;
      const ruta = items.every((x) => x.s.status === "validado") ? "/tesoreria" : items.every((x) => x.s.status === "autorizado") ? "/admin/validar" : "/gerente";
      if (puedeRecibir) {
        if (p.mailQuota() <= 0) {
          sinCuota = true;
          res.motivos.push("Se agot\xF3 la cuota diaria de correo de Google; los avisos restantes salen en la siguiente corrida");
          return;
        }
        const enlace = `${p.appUrl()}?p=${encodeURIComponent(uno ? `/solicitudes/${items[0].s.id}` : ruta)}`;
        const renglon = (x) => `${x.s.id} \xB7 ${TIPO[String(x.s.tipo)] || x.s.tipo} de ${x.dueno?.nombre || "\u2014"} \xB7 ${mxn(num2(x.s.monto))} \xB7 ${PASO[String(x.s.status)]} desde hace ${x.dias} d\xEDas`;
        const intro = `${uno ? "Esta solicitud espera" : "Estas solicitudes esperan"} tu respuesta desde hace ${dias} d\xEDas o m\xE1s. Quien la pidi\xF3 no puede avanzar hasta que la atiendas.`;
        try {
          p.sendMail({
            to: u.correo,
            subject: `Vi\xE1ticos Zapata \xB7 ${titulo}`,
            text: `${titulo}

${intro}

${items.map((x) => "- " + renglon(x)).join("\n")}

Abrir en la app: ${enlace}`,
            html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#1d1d1f">
<h2 style="font-size:18px;margin:0 0 12px">${esc(titulo)}</h2>
<p style="font-size:14px;line-height:1.5;margin:0 0 12px">${esc(intro)}</p>
<ul style="font-size:14px;line-height:1.6;margin:0 0 20px;padding-left:20px">${items.map((x) => `<li>${esc(renglon(x))}</li>`).join("")}</ul>
<p style="margin:0 0 24px"><a href="${esc(enlace)}" style="background:#0b8f78;color:#fff;text-decoration:none;padding:10px 18px;border-radius:999px;font-size:14px;font-weight:bold">Abrir en la app</a></p>
<p style="font-size:12px;color:#6e6e73;margin:0">Recordatorio autom\xE1tico del sistema de vi\xE1ticos.</p>
</div>`
          });
          res.correos++;
        } catch (e) {
          res.motivos.push(`${u.correo}: ${e?.message || e}`);
          return;
        }
      }
      for (const x of items) {
        avisadas.add(x.idx);
        avisos.push({
          id: p.uuid(),
          usuario_id: u.id,
          tipo: "recordatorio",
          leida: false,
          titulo: `Solicitud detenida \xB7 ${PASO[String(x.s.status)]}`,
          cuerpo: `${x.s.id} de ${x.dueno?.nombre || "\u2014"} (${mxn(num2(x.s.monto))}) espera desde hace ${x.dias} d\xEDas.`,
          solicitud_id: x.s.id,
          ref_id: x.s.id,
          created_at: selloNuevo
        });
      }
    });
    if (!o.simular) res.pendientes = [...tocadas].filter((i) => !avisadas.has(i)).length;
    if (avisadas.size) store.update("solicitudes", [...avisadas].map((idx) => ({ idx, fila: { ...solicitudes[idx], alerta_pend_at: selloNuevo } })));
    if (avisos.length) store.insert("notificaciones", avisos);
    return res;
  }
  function tocaAvisoPolizas(hoy) {
    const ultimo = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0);
    const cierre = ultimo.getDay() === 0 ? ultimo.getDate() - 1 : ultimo.getDate();
    if (hoy.getDate() === cierre) return "cierre de mes";
    return hoy.getDay() === 2 ? "martes" : hoy.getDay() === 5 ? "viernes" : null;
  }
  function recordatoriosPolizas(p, o = {}) {
    const store = p.store, ahora = p.now();
    const motivo = tocaAvisoPolizas(ahora);
    const res = { motivo, polizas: 0, divisiones: 0, personas: 0, correos: 0, motivos: [] };
    const usuarios = store.rows("usuarios"), porId = new Map(usuarios.map((u) => [String(u.id), u]));
    const pendientes = store.rows("solicitudes").filter((s) => (s.tipo === "comprobacion" || s.tipo === "reembolso") && !["solicitado", "rechazado", "borrador", "devuelto"].includes(String(s.status)) && !String(s.concepto || "").includes("[CIERRE]") && !String(s.notas || "").includes("CIERRE_DEPOSITO") && !s.excedente_de && !String(s.poliza_sap || "").trim());
    res.polizas = pendientes.length;
    const porDivision = /* @__PURE__ */ new Map();
    for (const s of pendientes) {
      const d = String(s.division || porId.get(String(s.usuario_id))?.division || "4105");
      if (!porDivision.has(d)) porDivision.set(d, []);
      porDivision.get(d).push(s);
    }
    res.divisiones = porDivision.size;
    const destinatarios = usuarios.filter((u) => u.activo !== false && u.correo && (u.rol === "admin" || u.rol === "contador" || u.acceso_polizas === true));
    res.personas = destinatarios.length;
    if (o.simular || !pendientes.length || !motivo && !o.forzar) return res;
    const nombres = new Map(store.rows("divisiones").map((d) => [String(d.codigo ?? ""), String(d.nombre || "")]));
    const t = (s) => new Date(String(s.fecha || s.created_at)).getTime() || 0;
    const grupos = [...porDivision.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([d, lista]) => ({
      titulo: `Divisi\xF3n ${d}${nombres.get(d) ? " \xB7 " + nombres.get(d) : ""}`,
      lista: lista.sort((a, b) => t(a) - t(b)),
      total: lista.reduce((a, s) => a + num2(s.monto), 0)
    }));
    const fecha = (s) => {
      const d = new Date(String(s.fecha || s.created_at));
      return Number.isFinite(d.getTime()) ? `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}` : "";
    };
    const renglon = (s) => `${s.id} \xB7 ${TIPO[String(s.tipo)] || s.tipo} de ${porId.get(String(s.usuario_id))?.nombre || "\u2014"} \xB7 ${mxn(num2(s.monto))} \xB7 ${fecha(s)}`;
    const MAX = 60;
    const titulo = `${res.polizas === 1 ? "Hay 1 p\xF3liza pendiente" : `Hay ${res.polizas} p\xF3lizas pendientes`} de capturar en SAP${motivo === "cierre de mes" ? " \xB7 cierre de mes" : ""}`;
    const intro = "Comprobaciones y reembolsos que todav\xEDa no tienen documento de SAP registrado, por divisi\xF3n y de la m\xE1s antigua a la m\xE1s reciente.";
    const enlace = `${p.appUrl()}?p=${encodeURIComponent("/contador/polizas")}`;
    const texto = grupos.map((g) => `${g.titulo} \u2014 ${g.lista.length} ${g.lista.length === 1 ? "p\xF3liza" : "p\xF3lizas"} \xB7 ${mxn(g.total)}
${g.lista.slice(0, MAX).map((s) => "- " + renglon(s)).join("\n")}${g.lista.length > MAX ? `
\u2026 y ${g.lista.length - MAX} m\xE1s` : ""}`).join("\n\n");
    const html = grupos.map((g) => `<h3 style="font-size:15px;margin:18px 0 6px">${esc(g.titulo)} <span style="font-weight:normal;color:#6e6e73">\u2014 ${g.lista.length} ${g.lista.length === 1 ? "p\xF3liza" : "p\xF3lizas"} \xB7 ${esc(mxn(g.total))}</span></h3>
<ul style="font-size:13px;line-height:1.6;margin:0;padding-left:20px">${g.lista.slice(0, MAX).map((s) => `<li>${esc(renglon(s))}</li>`).join("")}${g.lista.length > MAX ? `<li>\u2026 y ${g.lista.length - MAX} m\xE1s</li>` : ""}</ul>`).join("");
    for (const u of destinatarios) {
      if (p.mailQuota() <= 0) {
        res.motivos.push("Se agot\xF3 la cuota diaria de correo de Google; no se alcanz\xF3 a avisar a todos");
        break;
      }
      try {
        p.sendMail({
          to: u.correo,
          subject: `Vi\xE1ticos Zapata \xB7 ${titulo}`,
          text: `${titulo}

${intro}

${texto}

Abrir P\xF3lizas en la app: ${enlace}`,
          html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:640px;margin:0 auto;color:#1d1d1f">
<h2 style="font-size:18px;margin:0 0 12px">${esc(titulo)}</h2>
<p style="font-size:14px;line-height:1.5;margin:0 0 8px">${esc(intro)}</p>
${html}
<p style="margin:22px 0 24px"><a href="${esc(enlace)}" style="background:#0b8f78;color:#fff;text-decoration:none;padding:10px 18px;border-radius:999px;font-size:14px;font-weight:bold">Abrir P\xF3lizas</a></p>
<p style="font-size:12px;color:#6e6e73;margin:0">Recordatorio autom\xE1tico del sistema de vi\xE1ticos: martes, viernes y cierre de mes.</p>
</div>`
        });
        res.correos++;
      } catch (e) {
        res.motivos.push(`${u.correo}: ${e?.message || e}`);
      }
    }
    return res;
  }

  // server/core/actions.ts
  var ROLES2 = ["usuario", "gerente", "tesoreria", "contador", "admin", "demo", "auditor"];
  var EXT_PERMITIDAS = /\.(xml|pdf|png|jpe?g|webp|heic|heif|gif)$/i;
  var MAX_BASE64 = 14 * 1024 * 1024;
  var ErrorAccion = class extends Error {
  };
  var exigir = (c) => {
    if (!c.yo) throw new ErrorAccion("Sesi\xF3n no v\xE1lida");
  };
  function iniciales2(nombre) {
    return (nombre || "").split(/\s+/).filter(Boolean).map((w) => w[0]).join("").toUpperCase().slice(0, 3);
  }
  function esc2(s) {
    return String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  }
  function boot(c) {
    const email = c.p.email();
    if (!c.yo) {
      return {
        email,
        usuario: null,
        motivo: !email ? "sin_correo" : c.store.rows("usuarios").length === 0 ? "sin_configurar" : "sin_alta"
      };
    }
    const centro = c.yo.centro_id ? c.porId("centros").get(String(c.yo.centro_id)) || null : null;
    const mini = (u) => ({ id: u.id, nombre: u.nombre, iniciales: u.iniciales });
    return {
      email,
      usuario: { ...c.yo, centro },
      appUrl: c.p.appUrl(),
      // Quién entró realmente y a nombre de quién más puede capturar
      real: mini(c.real),
      administrados: c.administrados().map(mini)
    };
  }
  function adminUsuarios(c, a) {
    exigir(c);
    if (!c.esAdmin) throw new ErrorAccion("No autorizado (no eres admin)");
    const body = a.body || {};
    const usuarios = c.store.rows("usuarios");
    if (a.accion === "createUser") {
      const nombre = String(body.nombre ?? body.name ?? "").trim();
      const correo = String(body.correo ?? body.email ?? "").trim().toLowerCase();
      const numero_empleado = String(body.numero_empleado ?? "").trim();
      if (!numero_empleado) throw new ErrorAccion("Falta el n\xFAmero de empleado");
      if (usuarios.some((u) => String(u.numero_empleado || "").trim() === numero_empleado)) throw new ErrorAccion(`Ya existe un usuario con el n\xFAmero de empleado ${numero_empleado}`);
      const administrado_por = body.administrado_por ? String(body.administrado_por) : null;
      const rol = administrado_por ? "usuario" : String(body.rol ?? body.role ?? "");
      if (!nombre || !rol) throw new ErrorAccion("Faltan campos requeridos: nombre y rol");
      if (!ROLES2.includes(rol)) throw new ErrorAccion("Rol inv\xE1lido");
      if (c.rol === "demo" && rol !== "usuario") throw new ErrorAccion("Modo demo: solo puedes crear usuarios con rol usuario");
      if (administrado_por) {
        if (correo) throw new ErrorAccion("Un usuario administrado por otra persona no lleva correo");
        const adm = usuarios.find((u) => u.id === administrado_por);
        if (!adm || adm.activo === false || !adm.correo) throw new ErrorAccion("Quien administra debe ser un usuario activo con correo");
      } else {
        if (!correo) throw new ErrorAccion("Falta el correo. Si la persona no tiene, indica qui\xE9n administra sus vi\xE1ticos");
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) throw new ErrorAccion("El correo no es v\xE1lido");
        if (usuarios.some((u) => String(u.correo || "").toLowerCase() === correo)) throw new ErrorAccion("Ya existe un usuario con ese correo");
      }
      const id = c.p.uuid();
      c.store.insert("usuarios", [{
        id,
        numero_empleado,
        nombre,
        iniciales: iniciales2(nombre),
        correo: correo || null,
        rol,
        administrado_por,
        centro_id: body.centro_id ?? body.centro ?? null,
        gerente_id: body.gerente_id ?? body.gerente ?? null,
        division: body.division ?? null,
        clabe: null,
        banco: null,
        activo: true,
        notif_correo: true,
        acceso_polizas: !administrado_por && body.acceso_polizas === true,
        ver_todo: !administrado_por && body.ver_todo === true,
        ver_arbol: !administrado_por && body.ver_arbol === true,
        divisiones_admin: null,
        suplente_id: null,
        suplente_desde: null,
        suplente_hasta: null,
        created_at: c.p.now().toISOString()
      }]);
      c.invalidar("usuarios");
      return { success: true, userId: id };
    }
    if (a.accion === "deleteUser") {
      if (c.rol !== "admin") throw new ErrorAccion("Modo demo: acci\xF3n no permitida");
      const idx = usuarios.findIndex((u) => u.id === body.userId);
      if (idx < 0) throw new ErrorAccion("Usuario no encontrado");
      if (usuarios[idx].id === c.uid) throw new ErrorAccion("No puedes eliminar tu propia cuenta");
      if (usuarios.some((u) => u.administrado_por === body.userId && u.activo !== false))
        throw new ErrorAccion("Esta persona administra los vi\xE1ticos de otros usuarios: reas\xEDgnalos antes de eliminarla");
      if (c.store.rows("solicitudes").some((s) => s.usuario_id === body.userId))
        throw new ErrorAccion("El usuario tiene solicitudes registradas: desact\xEDvalo en lugar de eliminarlo");
      c.store.remove("usuarios", [idx]);
      c.invalidar("usuarios");
      return { success: true };
    }
    if (a.accion === "resetPassword")
      throw new ErrorAccion("Aqu\xED no hay contrase\xF1as: cada persona entra con su cuenta de Google de la organizaci\xF3n");
    throw new ErrorAccion(`Acci\xF3n desconocida: ${a.accion}`);
  }
  function preferenciaCorreo(c, a) {
    exigir(c);
    const idx = c.store.rows("usuarios").findIndex((u) => u.id === c.realId);
    c.store.update("usuarios", [{ idx, fila: { ...c.store.rows("usuarios")[idx], notif_correo: !!a.activo } }]);
    c.invalidar("usuarios");
    return { ok: true, activo: !!a.activo };
  }
  function subir(c, a) {
    exigir(c);
    const nombre = String(a.nombre || "archivo").replace(/[\\/:*?"<>|]/g, "_").slice(0, 120);
    if (!EXT_PERMITIDAS.test(nombre)) throw new ErrorAccion("Tipo de archivo no permitido (usa XML, PDF o imagen)");
    if (!a.base64 || a.base64.length > MAX_BASE64) throw new ErrorAccion("El archivo est\xE1 vac\xEDo o pesa m\xE1s de 10 MB");
    const ruta = String(a.ruta || "tmp").replace(/[^\w./-]/g, "_").slice(0, 200);
    const ref = c.p.saveFile({ ruta, nombre, mime: a.mime || "application/octet-stream", base64: a.base64 });
    c.store.insert("archivos", [{ id: ref, ruta, nombre, usuario_id: c.uid, created_at: c.p.now().toISOString() }]);
    return { path: ref };
  }
  function puedeAbrir(c, ref) {
    const referenciado = c.store.rows("comprobantes_cfdi").some((cf) => (cf.archivo_url === ref || cf.archivo_pdf_url === ref || cf.archivo_xml_url === ref) && c.puedoVerSolicitud(cf.solicitud_id));
    if (/^https:\/\//i.test(ref)) return referenciado;
    const registro = c.store.rows("archivos").find((f) => f.id === ref);
    if (!registro) return false;
    return registro.usuario_id === c.uid || c.esStaff || referenciado;
  }
  function urlsDeArchivos(c, a) {
    exigir(c);
    const out = {};
    for (const ref of (a.refs || []).slice(0, 200)) {
      if (typeof ref !== "string" || !ref) continue;
      out[ref] = puedeAbrir(c, ref) ? c.p.fileUrl(ref, c.yo.correo) : null;
    }
    return { urls: out };
  }
  function zipComprobantes(c, a) {
    exigir(c);
    const id = String(a.solicitudId || "");
    if (!c.puedoVerSolicitud(id)) throw new ErrorAccion("No encontramos esa solicitud o no tienes permiso para verla");
    const registro = c.store.rows("archivos");
    const usados = /* @__PURE__ */ new Set(), lista = [];
    for (const cf of c.store.rows("comprobantes_cfdi").filter((x) => x.solicitud_id === id)) {
      for (const ref of [cf.archivo_url, cf.archivo_xml_url, cf.archivo_pdf_url]) {
        const reg = ref && registro.find((f) => f.id === ref);
        if (!reg || usados.has(ref)) continue;
        usados.add(ref);
        const emisor = String(cf.emisor || "").replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_|_$/g, "").slice(0, 30);
        const original = String(reg.nombre || "archivo").replace(/[\\/:*?"<>|]/g, "_");
        lista.push({ ref, nombre: `${String(lista.length + 1).padStart(2, "0")}_${emisor ? emisor + "_" : ""}${original}` });
      }
    }
    if (!lista.length) throw new ErrorAccion("Esta solicitud no tiene archivos adjuntos");
    const nombre = `comprobantes_${id.replace(/[^\w-]/g, "_")}.zip`;
    const zip = c.p.zipFiles(lista, nombre, c.real?.correo || "");
    const previos = registro.map((f, i) => f.ruta === `descargas/${nombre}` ? i : -1).filter((i) => i >= 0);
    if (previos.length) c.store.remove("archivos", previos);
    c.store.insert("archivos", [{ id: zip.ref, ruta: `descargas/${nombre}`, nombre, usuario_id: c.realId, created_at: c.p.now().toISOString() }]);
    return { url: zip.url, nombre, archivos: lista.length, datos: zip.datos };
  }
  function marcarPoliza(c, a) {
    exigir(c);
    if (!(["admin", "demo", "contador"].includes(c.rol) || c.yo.acceso_polizas === true)) throw new ErrorAccion("No tienes acceso a p\xF3lizas");
    const filas = c.store.rows("solicitudes");
    const idx = filas.findIndex((s) => s.id === a.solicitudId);
    if (idx < 0) throw new ErrorAccion("No encontramos esa solicitud");
    const documento = String(a.documento ?? "").trim().slice(0, 40);
    if (a.capturada && !documento) throw new ErrorAccion("Escribe el n\xFAmero de documento de SAP");
    const ahora = c.p.now().toISOString();
    const antes = filas[idx];
    const fila = a.capturada ? { ...antes, poliza_sap: documento, poliza_capturada_por: c.realId, poliza_capturada_at: ahora } : { ...antes, poliza_sap: null, poliza_capturada_por: null, poliza_capturada_at: null };
    c.store.update("solicitudes", [{ idx, fila }]);
    c.store.insert("bitacora", [{
      id: c.p.uuid(),
      solicitud_id: antes.id,
      accion: a.capturada ? "poliza_capturada" : "poliza_desmarcada",
      usuario_id: c.realId,
      ts: ahora,
      detalle: a.capturada ? `P\xF3liza capturada en SAP \xB7 documento ${documento}${antes.poliza_sap && antes.poliza_sap !== documento ? ` (antes ${antes.poliza_sap})` : ""}` : `Se quit\xF3 la marca de p\xF3liza capturada${antes.poliza_sap ? ` (documento ${antes.poliza_sap})` : ""}`
    }]);
    c.invalidar("solicitudes");
    return { poliza_sap: fila.poliza_sap, poliza_capturada_por: fila.poliza_capturada_por, poliza_capturada_at: fila.poliza_capturada_at, por: a.capturada ? c.real.nombre : null };
  }
  function cambiarCuenta(c, a) {
    exigir(c);
    if (c.rol !== "admin") throw new ErrorAccion("Solo administraci\xF3n puede cambiar el n\xFAmero de una cuenta");
    const de = String(a.de || "").trim(), nueva = String(a.a || "").trim();
    if (!de || !nueva) throw new ErrorAccion("Indica la cuenta actual y el n\xFAmero nuevo");
    if (!/^[0-9A-Za-z.-]{1,20}$/.test(nueva)) throw new ErrorAccion("El n\xFAmero de cuenta solo lleva letras, n\xFAmeros, puntos o guiones");
    if (de === nueva) throw new ErrorAccion("El n\xFAmero nuevo es igual al actual");
    const cat = c.store.rows("cuentas_contables");
    const iDe = cat.findIndex((x) => String(x.cuenta) === de);
    if (iDe < 0) throw new ErrorAccion(`La cuenta ${de} no est\xE1 en el cat\xE1logo`);
    const iA = cat.findIndex((x) => String(x.cuenta) === nueva);
    const destino = iA >= 0 ? cat[iA] : null;
    const nombre = String(a.nombre || "").trim() || (destino ? destino.nombre : cat[iDe].nombre);
    const grupo = String(a.grupo || "").trim() || (destino ? destino.grupo : cat[iDe].grupo);
    const mover = (tabla, conNombre) => {
      const cambios = c.store.rows(tabla).map((fila, idx) => ({ idx, fila })).filter((x) => String(x.fila.cuenta ?? "") === de || conNombre && String(x.fila.cuenta ?? "") === nueva && x.fila.nombre_cuenta !== nombre).map((x) => ({ idx: x.idx, fila: { ...x.fila, cuenta: nueva, ...conNombre ? { nombre_cuenta: nombre } : {} } }));
      if (cambios.length) {
        c.store.update(tabla, cambios);
        c.invalidar(tabla);
      }
      return cambios.length;
    };
    const comprobantes = mover("comprobantes_cfdi", true);
    const partidas = mover("solicitud_items", false);
    const limites = mover("limites_gasto", false);
    if (destino) {
      c.store.update("cuentas_contables", [{ idx: iA, fila: { ...destino, nombre, grupo, activo: true } }]);
      c.store.remove("cuentas_contables", [iDe]);
    } else {
      c.store.update("cuentas_contables", [{ idx: iDe, fila: { ...cat[iDe], cuenta: nueva, nombre, grupo } }]);
    }
    c.invalidar("cuentas_contables");
    c.p.log(`Cuenta ${de} \u2192 ${nueva} (${nombre}) por ${c.realId}: ${comprobantes} comprobantes, ${partidas} partidas, ${limites} l\xEDmites`);
    return { de, a: nueva, nombre, unida: !!destino, comprobantes, partidas, limites };
  }
  function releerImpuestos(c, a) {
    exigir(c);
    if (!(["admin", "demo", "contador"].includes(c.rol) || c.yo.acceso_polizas === true)) throw new ErrorAccion("No tienes acceso a p\xF3lizas");
    const ids = new Set((a.solicitudIds || []).slice(0, 40).map(String));
    const filas = c.store.rows("comprobantes_cfdi");
    const cambios = [];
    let leidas = 0, sinXml = 0;
    filas.forEach((cf, idx) => {
      if (!ids.has(String(cf.solicitud_id)) || !UUID_RE.test(String(cf.uuid || "").toUpperCase().trim())) return;
      let imp = null;
      for (const ref of [cf.archivo_xml_url, cf.archivo_url]) {
        const texto = ref ? c.p.readFile(String(ref)) : null;
        imp = texto && texto.length < 2e6 ? impuestosDeCfdi(texto) : null;
        if (imp) break;
      }
      if (!imp) {
        sinXml++;
        return;
      }
      leidas++;
      if ((parseFloat(String(cf.iva)) || 0) !== imp.iva || cf.otros_impuestos === null || cf.otros_impuestos === void 0 || cf.otros_impuestos === "" || (parseFloat(String(cf.otros_impuestos)) || 0) !== imp.otros)
        cambios.push({ idx, fila: { ...cf, iva: imp.iva, otros_impuestos: imp.otros } });
    });
    if (cambios.length) {
      c.store.update("comprobantes_cfdi", cambios);
      c.invalidar("comprobantes_cfdi");
    }
    return { leidas, corregidas: cambios.length, sinXml };
  }
  function borrarArchivos(c, a) {
    exigir(c);
    const registro = c.store.rows("archivos");
    const idxs = [];
    for (const ref of a.refs || []) {
      const idx = registro.findIndex((f) => f.id === ref);
      if (idx < 0 || !(registro[idx].usuario_id === c.uid || c.rol === "admin")) continue;
      c.p.removeFile(ref);
      idxs.push(idx);
    }
    if (idxs.length) c.store.remove("archivos", idxs);
    return { ok: true, borrados: idxs.length };
  }
  function avisar(c, a) {
    exigir(c);
    const ids = Array.from(new Set(a.userIds || [])).slice(0, 25);
    const titulo = String(a.title || "").slice(0, 150);
    const cuerpo = String(a.body || "").slice(0, 1e3);
    if (!ids.length || !titulo) return { ok: true, enviados: 0 };
    const ruta = /^\/[\w\-./?=&%]*$/.test(a.path || "") ? a.path : "/dashboard";
    const enlace = `${c.p.appUrl()}?p=${encodeURIComponent(ruta)}`;
    const destinatarios = ids.map((id) => c.porId("usuarios").get(String(id))).filter((u) => !!u && u.activo !== false).map((u) => {
      if (u.correo || !u.administrado_por) return { u, por: null };
      return { u: c.porId("usuarios").get(String(u.administrado_por)), por: u };
    }).filter((d) => !!d.u && d.u.activo !== false && d.u.notif_correo !== false && !!d.u.correo);
    let enviados = 0;
    const motivos = [];
    for (const { u, por } of destinatarios) {
      const asunto = por ? `${por.nombre}: ${titulo}` : titulo;
      if (c.p.mailQuota() <= 0) {
        motivos.push("Se agot\xF3 la cuota diaria de correo de Google");
        break;
      }
      try {
        c.p.sendMail({
          to: u.correo,
          subject: `Vi\xE1ticos Zapata \xB7 ${asunto}`,
          text: `${asunto}

${cuerpo}

Abrir en la app: ${enlace}

Enviado por ${c.yo.nombre}.`,
          html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;color:#1d1d1f">
<h2 style="font-size:18px;margin:0 0 12px">${esc2(asunto)}</h2>
<p style="font-size:14px;line-height:1.5;margin:0 0 20px">${esc2(cuerpo)}</p>
<p style="margin:0 0 24px"><a href="${esc2(enlace)}" style="background:#0b8f78;color:#fff;text-decoration:none;padding:10px 18px;border-radius:999px;font-size:14px;font-weight:bold">Abrir en la app</a></p>
<p style="font-size:12px;color:#6e6e73;margin:0">Aviso autom\xE1tico del sistema de vi\xE1ticos, generado por una acci\xF3n de ${esc2(c.yo.nombre)}. Puedes desactivar estos correos en Mi perfil.</p>
</div>`
        });
        enviados++;
      } catch (e) {
        motivos.push(e?.message || String(e));
      }
    }
    return { ok: true, enviados, omitidos: ids.length - destinatarios.length, motivos };
  }
  function recordatorios(c, a) {
    exigir(c);
    if (c.real?.rol !== "admin") throw new ErrorAccion("Solo administraci\xF3n puede enviar los recordatorios");
    const r = recordatoriosAnticipos(c.p, { simular: !a.enviar });
    const detenidas = recordatoriosPendientes(c.p, { simular: !a.enviar });
    if (a.enviar) {
      c.invalidar("solicitudes");
      c.invalidar("notificaciones");
    }
    const polizas = recordatoriosPolizas(c.p, { simular: !a.polizas, forzar: true });
    return { ...r, detenidas, polizas };
  }
  var RFC_RE = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/;
  var UUID_RE = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/;
  var TOTAL_RE = /^\d{1,12}(\.\d{1,6})?$/;
  function esCfdiValido(x) {
    return typeof x?.uuid === "string" && UUID_RE.test(x.uuid.toUpperCase().trim()) && typeof x.rfcEmisor === "string" && RFC_RE.test(x.rfcEmisor.toUpperCase().trim()) && typeof x.rfcReceptor === "string" && RFC_RE.test(x.rfcReceptor.toUpperCase().trim()) && TOTAL_RE.test(String(x.total).replace(/,/g, ""));
  }
  function validarSat(c, a) {
    exigir(c);
    const cfdis = (Array.isArray(a.cfdis) ? a.cfdis : []).slice(0, 60);
    const validos = cfdis.map(esCfdiValido);
    const reqs = cfdis.filter((_, i) => validos[i]).map((x) => {
      let tt = String(x.total).replace(/,/g, "");
      if (!tt.includes(".")) tt += ".00";
      else if (tt.split(".")[1].length === 1) tt += "0";
      const exp = `?re=${x.rfcEmisor.toUpperCase().trim()}&amp;rr=${x.rfcReceptor.toUpperCase().trim()}&amp;tt=${tt}&amp;id=${x.uuid.toUpperCase().trim()}`;
      return {
        url: "https://consultaqr.facturaelectronica.sat.gob.mx/ConsultaCFDIService.svc",
        method: "post",
        contentType: "text/xml;charset=utf-8",
        headers: { SOAPAction: "http://tempuri.org/IConsultaCFDIService/Consulta" },
        body: `<?xml version="1.0" encoding="utf-8"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:tem="http://tempuri.org/"><soapenv:Header/><soapenv:Body><tem:Consulta><tem:expresionImpresa>${exp}</tem:expresionImpresa></tem:Consulta></soapenv:Body></soapenv:Envelope>`
      };
    });
    let respuestas = [];
    let fallo = null;
    try {
      respuestas = reqs.length ? c.p.fetchAll(reqs) : [];
    } catch (e) {
      fallo = e?.message || String(e);
    }
    let k = 0;
    const resultados = cfdis.map((x, i) => {
      if (!validos[i]) return { uuid: x?.uuid, ok: false, metodo: "local", estado: "Error", vigente: false, satError: "Datos del CFDI inv\xE1lidos" };
      const res = respuestas[k++];
      if (fallo || !res) return { uuid: x.uuid, ok: false, metodo: "local", estado: "Error", vigente: false, satError: fallo || "Sin respuesta" };
      if (res.status < 200 || res.status >= 300) return { uuid: x.uuid, ok: false, metodo: "local", estado: "Error", vigente: false, satError: `HTTP ${res.status}` };
      const xml = res.text;
      const pick = (...tags) => {
        for (const t of tags) {
          const m = xml.match(new RegExp(`<(?:[^:>]+:)?${t}>([^<]+)<\\/(?:[^:>]+:)?${t}>`));
          if (m) return m[1].trim();
        }
        return null;
      };
      let estado = pick("Estado");
      if (!estado) estado = xml.includes("Vigente") ? "Vigente" : xml.includes("Cancelado") ? "Cancelado" : "No Encontrado";
      return { uuid: x.uuid, ok: true, metodo: "sat-soap", estado, vigente: estado === "Vigente", codigoEstatus: pick("CodigoEstatus") };
    });
    return { resultados, total: cfdis.length };
  }
  var ACCIONES = {
    boot,
    adminUsuarios,
    preferenciaCorreo,
    subir,
    urlsDeArchivos,
    borrarArchivos,
    zipComprobantes,
    marcarPoliza,
    releerImpuestos,
    cambiarCuenta,
    avisar,
    validarSat,
    recordatorios,
    importarSaldos: (c, a) => {
      try {
        return importarSaldos(c, a);
      } catch (e) {
        throw new ErrorAccion(e?.message || String(e));
      }
    },
    importarUsuarios: (c, a) => {
      try {
        return importarUsuarios(c, a);
      } catch (e) {
        throw new ErrorAccion(e?.message || String(e));
      }
    }
  };
  function soloLectura(reqs) {
    return reqs.every((r) => r.fn === "boot" || r.fn === "urlsDeArchivos" || r.fn === "validarSat" || r.fn === "recordatorios" && !r.args?.enviar && !r.args?.polizas || (r.fn === "importarUsuarios" || r.fn === "importarSaldos") && !r.args?.aplicar || r.fn === "q" && r.args?.op === "select");
  }
  function permitidoAlAuditor(r) {
    if (["boot", "urlsDeArchivos", "zipComprobantes", "preferenciaCorreo"].includes(r.fn)) return true;
    if (r.fn === "subir") return /^reportes\//.test(String(r.args?.ruta || ""));
    if (r.fn !== "q") return false;
    const q = r.args;
    return q?.op === "select" || q?.table === "notificaciones" && (q.op === "update" || q.op === "delete");
  }
  var MSG_AUDITOR = "El rol auditor es solo de consulta: no puede crear ni modificar informaci\xF3n";
  function despachar(p, reqs) {
    let c;
    try {
      c = new Ctx(p);
    } catch (e) {
      p.log("No se pudo iniciar el contexto", e && e.stack || e);
      return reqs.map(() => ({ error: "No se pudo leer la base de datos: " + (e?.message || e) }));
    }
    return reqs.map((r) => {
      try {
        try {
          c.actuarComo(r.como);
        } catch (e) {
          if (r.fn !== "boot") throw e;
        }
        if (c.esAuditor && !permitidoAlAuditor(r)) throw new ErrorAccion(MSG_AUDITOR);
        if (r.fn === "q") return { data: ejecutar(c, r.args) };
        const f = ACCIONES[r.fn];
        if (!f) return { error: `Funci\xF3n desconocida: ${r.fn}` };
        return { data: f(c, r.args || {}) };
      } catch (e) {
        if (!(e instanceof ErrorAccion) && e?.code !== "403") p.log("Error en", r.fn, e && e.stack || e);
        return { error: e?.message || String(e) };
      }
    });
  }

  // server/core/seed.ts
  var SEMILLA = {
    ajustes: Object.entries(AJUSTES).map(([clave, a]) => ({ clave, valor: a.defecto, descripcion: a.descripcion })),
    divisiones: [
      { codigo: "4105", nombre: "Divisi\xF3n 4105", descripcion: null, activo: true },
      { codigo: "4106", nombre: "Divisi\xF3n 4106", descripcion: null, activo: true }
    ],
    cuentas_contables: [
      { cuenta: "6121000001", nombre: "Alimentos y consumos en viaje", grupo: "Vi\xE1ticos", activo: true },
      { cuenta: "6121000002", nombre: "Hospedaje", grupo: "Vi\xE1ticos", activo: true },
      { cuenta: "6121000003", nombre: "Boletos de avi\xF3n", grupo: "Vi\xE1ticos", activo: true },
      { cuenta: "6121000004", nombre: "Taxis y transporte terrestre", grupo: "Vi\xE1ticos", activo: true },
      { cuenta: "6121000005", nombre: "Gasolina y combustibles", grupo: "Vi\xE1ticos", activo: true },
      { cuenta: "6121000006", nombre: "Peajes y casetas", grupo: "Vi\xE1ticos", activo: true },
      { cuenta: "6121000007", nombre: "Estacionamiento", grupo: "Vi\xE1ticos", activo: true },
      { cuenta: "6121200001", nombre: "Gastos no deducibles", grupo: "No deducibles", activo: true }
    ]
  };

  // server/gas/sheets.ts
  var SheetsStore = class {
    constructor(libro) {
      this.libro = libro;
      this.tablas = {};
    }
    /** Crea la hoja si falta y le agrega las columnas del esquema que no tenga. */
    preparar(tabla) {
      let hoja = this.libro.getSheetByName(tabla);
      const esperadas = Object.keys(SCHEMA[tabla]?.cols || {});
      if (!hoja) {
        hoja = this.libro.insertSheet(tabla);
        if (hoja.getMaxColumns() < esperadas.length) hoja.insertColumnsAfter(hoja.getMaxColumns(), esperadas.length - hoja.getMaxColumns());
        if (hoja.getMaxColumns() > esperadas.length + 2) hoja.deleteColumns(esperadas.length + 3, hoja.getMaxColumns() - esperadas.length - 2);
        hoja.getRange(1, 1, hoja.getMaxRows(), hoja.getMaxColumns()).setNumberFormat("@");
        hoja.getRange(1, 1, 1, esperadas.length).setValues([esperadas]).setFontWeight("bold");
        hoja.setFrozenRows(1);
      }
      return hoja;
    }
    cargar(tabla) {
      if (this.tablas[tabla]) return this.tablas[tabla];
      const hoja = this.preparar(tabla);
      const valores = hoja.getDataRange().getValues();
      let cols = (valores[0] || []).map((h) => String(h).trim());
      while (cols.length && !cols[cols.length - 1]) cols.pop();
      const t = { hoja, cols, filas: [], nums: [] };
      this.tablas[tabla] = t;
      this.asegurarColumnas(t, Object.keys(SCHEMA[tabla]?.cols || {}));
      for (let i = 1; i < valores.length; i++) {
        const v = valores[i];
        if (v.every((x) => x === "" || x === null)) continue;
        const fila = {};
        t.cols.forEach((col, j) => {
          if (col) fila[col] = leerCelda(tabla, col, v[j]);
        });
        t.filas.push(fila);
        t.nums.push(i + 1);
      }
      return t;
    }
    asegurarColumnas(t, nombres) {
      const faltan = nombres.filter((n) => n && !t.cols.includes(n));
      if (!faltan.length) return;
      const desde = t.cols.length + 1;
      if (desde + faltan.length - 1 > t.hoja.getMaxColumns()) t.hoja.insertColumnsAfter(t.hoja.getMaxColumns(), desde + faltan.length - 1 - t.hoja.getMaxColumns());
      t.hoja.getRange(1, desde, t.hoja.getMaxRows(), faltan.length).setNumberFormat("@");
      t.hoja.getRange(1, desde, 1, faltan.length).setValues([faltan]).setFontWeight("bold");
      t.cols.push(...faltan);
    }
    aCeldas(t, fila) {
      return t.cols.map((col) => col ? escribirCelda(fila[col]) : "");
    }
    rows(tabla) {
      return this.cargar(tabla).filas;
    }
    insert(tabla, filas) {
      if (!filas.length) return;
      const t = this.cargar(tabla);
      this.asegurarColumnas(t, Array.from(new Set(filas.flatMap((f) => Object.keys(f)))));
      const desde = Math.max(t.hoja.getLastRow(), 1) + 1;
      const hasta = desde + filas.length - 1;
      if (hasta > t.hoja.getMaxRows()) t.hoja.insertRowsAfter(t.hoja.getMaxRows(), hasta - t.hoja.getMaxRows());
      t.hoja.getRange(desde, 1, filas.length, t.cols.length).setNumberFormat("@").setValues(filas.map((f) => this.aCeldas(t, f)));
      filas.forEach((f, i) => {
        t.filas.push(this.normalizar(tabla, t, f));
        t.nums.push(desde + i);
      });
    }
    update(tabla, cambios) {
      if (!cambios.length) return;
      const t = this.cargar(tabla);
      this.asegurarColumnas(t, Array.from(new Set(cambios.flatMap((c) => Object.keys(c.fila)))));
      for (const c of cambios) {
        t.hoja.getRange(t.nums[c.idx], 1, 1, t.cols.length).setNumberFormat("@").setValues([this.aCeldas(t, c.fila)]);
        t.filas[c.idx] = this.normalizar(tabla, t, c.fila);
      }
    }
    remove(tabla, idxs) {
      const t = this.cargar(tabla);
      const orden = Array.from(new Set(idxs)).sort((a, b) => b - a);
      for (const idx of orden) {
        const num3 = t.nums[idx];
        t.hoja.deleteRow(num3);
        t.filas.splice(idx, 1);
        t.nums.splice(idx, 1);
        for (let i = 0; i < t.nums.length; i++) if (t.nums[i] > num3) t.nums[i]--;
      }
    }
    /** Deja la fila en memoria igual que si se hubiera leído de la hoja. */
    normalizar(tabla, t, fila) {
      const r = {};
      t.cols.forEach((col) => {
        if (col) r[col] = leerCelda(tabla, col, escribirCelda(fila[col]));
      });
      return r;
    }
  };

  // server/gas/main.ts
  var NOMBRE_APP = "Vi\xE1ticos Zapata";
  var props = () => PropertiesService.getScriptProperties();
  function abrirLibro() {
    const id = props().getProperty("SPREADSHEET_ID");
    if (id) return SpreadsheetApp.openById(id);
    const activo = SpreadsheetApp.getActiveSpreadsheet();
    if (activo) return activo;
    throw new Error("La instalaci\xF3n no est\xE1 preparada: ejecuta la funci\xF3n setup desde el editor de Apps Script.");
  }
  function carpeta() {
    const id = props().getProperty("FOLDER_ID");
    if (!id) throw new Error("Falta la carpeta de comprobantes: ejecuta la funci\xF3n setup.");
    return DriveApp.getFolderById(id);
  }
  function urlDeLaApp() {
    const fija = props().getProperty("APP_URL");
    if (fija) return fija;
    let actual = "";
    try {
      actual = ScriptApp.getService().getUrl() || "";
    } catch (e) {
    }
    if (/\/exec$/.test(actual)) return actual;
    return props().getProperty("APP_URL_VISTA") || actual;
  }
  function recordarUrl() {
    try {
      const actual = ScriptApp.getService().getUrl() || "";
      if (/\/exec$/.test(actual) && props().getProperty("APP_URL_VISTA") !== actual) props().setProperty("APP_URL_VISTA", actual);
    } catch (e) {
    }
  }
  function plataforma() {
    let store = null;
    return {
      get store() {
        return store || (store = new SheetsStore(abrirLibro()));
      },
      email: () => Session.getActiveUser().getEmail() || "",
      uuid: () => Utilities.getUuid(),
      now: () => /* @__PURE__ */ new Date(),
      appUrl: () => urlDeLaApp(),
      sendMail: (m) => MailApp.sendEmail({ to: m.to, subject: m.subject, body: m.text, htmlBody: m.html, name: NOMBRE_APP }),
      mailQuota: () => MailApp.getRemainingDailyQuota(),
      fetchAll: (reqs) => UrlFetchApp.fetchAll(reqs.map((r) => ({
        url: r.url,
        method: r.method,
        contentType: r.contentType,
        headers: r.headers,
        payload: r.body,
        muteHttpExceptions: true
      }))).map((r) => ({ status: r.getResponseCode(), text: r.getContentText() })),
      saveFile: (f) => {
        const raiz = carpeta();
        const sub = f.ruta.split("/")[0] || "tmp";
        const it = raiz.getFoldersByName(sub);
        const destino = it.hasNext() ? it.next() : raiz.createFolder(sub);
        const archivo = destino.createFile(Utilities.newBlob(Utilities.base64Decode(f.base64), f.mime, f.nombre));
        if (props().getProperty("ARCHIVOS_COMPARTIR") !== "privado") {
          try {
            archivo.setSharing(DriveApp.Access.DOMAIN_WITH_LINK, DriveApp.Permission.VIEW);
          } catch (e) {
          }
        }
        return "drive:" + archivo.getId();
      },
      fileUrl: (ref, email) => {
        if (/^https:\/\//i.test(ref)) return ref;
        if (!ref.startsWith("drive:")) return null;
        const id = ref.slice(6);
        try {
          const archivo = DriveApp.getFileById(id);
          if (archivo.getSharingAccess() === DriveApp.Access.PRIVATE && email && archivo.getOwner().getEmail() !== email) archivo.addViewer(email);
        } catch (e) {
          console.warn("No se pudo compartir el archivo", id, e);
        }
        return `https://drive.google.com/file/d/${id}/view`;
      },
      zipFiles: (archivos, nombreZip, email) => {
        const blobs = archivos.map((a) => DriveApp.getFileById(a.ref.slice(6)).getBlob().setName(a.nombre));
        const raiz = carpeta();
        const it = raiz.getFoldersByName("descargas");
        const destino = it.hasNext() ? it.next() : raiz.createFolder("descargas");
        const viejos = destino.getFilesByName(nombreZip);
        while (viejos.hasNext()) viejos.next().setTrashed(true);
        const comprimido = Utilities.zip(blobs, nombreZip);
        const zip = destino.createFile(comprimido);
        const bytes = comprimido.getBytes();
        const datos = bytes.length <= 20 * 1024 * 1024 ? Utilities.base64Encode(bytes) : void 0;
        if (props().getProperty("ARCHIVOS_COMPARTIR") !== "privado") {
          try {
            zip.setSharing(DriveApp.Access.DOMAIN_WITH_LINK, DriveApp.Permission.VIEW);
          } catch (e) {
          }
        }
        try {
          if (zip.getSharingAccess() === DriveApp.Access.PRIVATE && email && zip.getOwner().getEmail() !== email) zip.addViewer(email);
        } catch (e) {
        }
        return { ref: "drive:" + zip.getId(), url: `https://drive.google.com/file/d/${zip.getId()}/view`, datos };
      },
      readFile: (ref) => {
        if (!ref.startsWith("drive:")) return null;
        try {
          return DriveApp.getFileById(ref.slice(6)).getBlob().getDataAsString("UTF-8");
        } catch (e) {
          return null;
        }
      },
      removeFile: (ref) => {
        if (ref.startsWith("drive:")) try {
          DriveApp.getFileById(ref.slice(6)).setTrashed(true);
        } catch (e) {
        }
      },
      log: (...a) => console.error(...a)
    };
  }
  function doGet() {
    recordarUrl();
    return HtmlService.createHtmlOutputFromFile("index").setTitle(NOMBRE_APP).addMetaTag("viewport", "width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover");
  }
  function api(json) {
    let reqs;
    try {
      reqs = JSON.parse(json);
      if (!Array.isArray(reqs)) throw 0;
    } catch (e) {
      return JSON.stringify([{ error: "Petici\xF3n inv\xE1lida" }]);
    }
    const candado = soloLectura(reqs) ? null : LockService.getScriptLock();
    try {
      if (candado) candado.waitLock(25e3);
    } catch (e) {
      return JSON.stringify(reqs.map(() => ({ error: "El sistema est\xE1 ocupado; intenta de nuevo en unos segundos" })));
    }
    try {
      const res = despachar(plataforma(), reqs.slice(0, 40));
      if (candado) SpreadsheetApp.flush();
      return JSON.stringify(res);
    } finally {
      if (candado) candado.releaseLock();
    }
  }
  function setup() {
    const p = props();
    let libro;
    if (p.getProperty("SPREADSHEET_ID")) libro = SpreadsheetApp.openById(p.getProperty("SPREADSHEET_ID"));
    else {
      libro = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.create(`${NOMBRE_APP} \u2014 Base de datos`);
      p.setProperty("SPREADSHEET_ID", libro.getId());
    }
    if (!p.getProperty("FOLDER_ID")) p.setProperty("FOLDER_ID", DriveApp.createFolder(`${NOMBRE_APP} \u2014 Comprobantes`).getId());
    const store = new SheetsStore(libro);
    Object.keys(SCHEMA).forEach((t) => store.preparar(t));
    const sobrante = libro.getSheetByName("Hoja 1") || libro.getSheetByName("Sheet1");
    if (sobrante && sobrante.getLastRow() === 0 && libro.getSheets().length > 1) libro.deleteSheet(sobrante);
    for (const tabla of Object.keys(SEMILLA)) {
      if (store.rows(tabla).length === 0) store.insert(tabla, SEMILLA[tabla]);
    }
    const yo = Session.getEffectiveUser().getEmail();
    if (store.rows("usuarios").length === 0 && yo) {
      store.insert("usuarios", [{
        id: Utilities.getUuid(),
        nombre: yo.split("@")[0],
        iniciales: yo.slice(0, 2).toUpperCase(),
        correo: yo.toLowerCase(),
        rol: "admin",
        division: SEMILLA.divisiones[0].codigo,
        activo: true,
        notif_correo: true,
        created_at: (/* @__PURE__ */ new Date()).toISOString()
      }]);
    }
    SpreadsheetApp.flush();
    try {
      activarRecordatorios();
    } catch (e) {
      console.warn("No se pudieron programar los recordatorios; ejecuta activarRecordatorios desde el editor.", e);
    }
    console.log("Base de datos: " + libro.getUrl());
    console.log("Carpeta de comprobantes: " + DriveApp.getFolderById(p.getProperty("FOLDER_ID")).getUrl());
    console.log("Administrador inicial: " + yo);
    console.log("Siguiente paso: Implementar \u2192 Nueva implementaci\xF3n \u2192 Aplicaci\xF3n web.");
  }
  function recordatorios2() {
    const candado = LockService.getScriptLock();
    candado.waitLock(3e4);
    try {
      const pl = plataforma();
      const r = recordatoriosAnticipos(pl);
      const detenidas = recordatoriosPendientes(pl);
      SpreadsheetApp.flush();
      console.log("Recordatorios de anticipos: " + JSON.stringify(r));
      console.log("Recordatorios de solicitudes detenidas: " + JSON.stringify(detenidas));
      const polizas = recordatoriosPolizas(pl);
      console.log("Recordatorio de p\xF3lizas pendientes: " + JSON.stringify(polizas));
      return { ...r, detenidas, polizas };
    } finally {
      candado.releaseLock();
    }
  }
  function activarRecordatorios() {
    ScriptApp.getProjectTriggers().forEach((t) => {
      if (t.getHandlerFunction() === "recordatorios") ScriptApp.deleteTrigger(t);
    });
    ScriptApp.newTrigger("recordatorios").timeBased().everyDays(1).atHour(8).create();
    console.log("Recordatorios de anticipos: programados todos los d\xEDas entre 8 y 9 de la ma\xF1ana.");
  }
  return __toCommonJS(main_exports);
})();
function doGet(e) { return App.doGet(e) }
function api(json) { return App.api(json) }
function setup() { return App.setup() }
function recordatorios() { return App.recordatorios() }
function activarRecordatorios() { return App.activarRecordatorios() }

