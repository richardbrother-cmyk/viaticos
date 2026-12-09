# Viáticos Zapata — versión Google Apps Script

Sistema de gestión de viáticos y gastos corporativos (anticipos, reembolsos, comprobación con CFDI, autorización por gerente y administración, liberación de pagos por tesorería y pólizas para contabilidad) que corre **completo dentro de Google Workspace**:

| Pieza | Dónde vive |
| --- | --- |
| Aplicación web | Google Apps Script (una sola implementación, una URL) |
| Base de datos | Un libro de Google Sheets, una hoja por tabla |
| Comprobantes (XML, PDF, fotos) | Una carpeta de Google Drive |
| Inicio de sesión | La cuenta de Google de la organización; no hay contraseñas |
| Avisos | Correo de Gmail, además de las notificaciones dentro de la app |

Es una adaptación de la app original (Next.js + Supabase + Cloudflare). Las pantallas, el flujo de autorización, los roles y las reglas de negocio son los mismos; lo que cambió es la infraestructura de abajo.

## Instalación

Conviene hacerla con una cuenta de la organización que vaya a ser la "dueña" del sistema (por ejemplo una cuenta de servicio como `viaticos@…`): esa cuenta será propietaria del libro y de la carpeta, y los correos de aviso saldrán a su nombre.

1. **Compilar (opcional).** El repositorio ya trae en `dist/` los tres archivos que se suben a Google (`index.html`, `Code.js` y `appsscript.json`), así que puedes saltarte este paso. Solo hace falta si cambias el código, y se hace en la terminal de una computadora con [Node.js](https://nodejs.org) 20 o superior, dentro de la carpeta del repositorio; no se ejecuta en Google Apps Script:

   ```bash
   npm install
   ```

   ```bash
   npm run build
   ```

2. **Crear el proyecto de Apps Script** en [script.google.com](https://script.google.com) → Nuevo proyecto, y copiar su ID (Configuración del proyecto → ID de la secuencia de comandos).

3. **Subir los archivos con clasp** (la herramienta oficial de Google):

   ```bash
   npm install -g @google/clasp
   ```

   ```bash
   clasp login
   ```

   Copia `.clasp.json.example` como `.clasp.json`, pega el ID del proyecto y sube:

   ```bash
   clasp push
   ```

   Sin clasp también se puede: en el editor de Apps Script pega `dist/Code.js` en `Código.gs`, crea un archivo HTML llamado `index` con el contenido de `dist/index.html`, y en Configuración activa "Mostrar el archivo de manifiesto" para pegar `dist/appsscript.json`.

4. **Preparar la base**: en el editor elige la función `setup` y pulsa Ejecutar. Google pedirá autorizar el acceso a Sheets, Drive, Gmail y conexiones externas (el SAT). `setup` crea el libro "Viáticos Zapata — Base de datos" y la carpeta "Viáticos Zapata — Comprobantes", carga un catálogo inicial y da de alta como administrador a quien lo ejecuta. Los enlaces a ambos aparecen en el registro de ejecución. Se puede volver a correr sin perder datos.

5. **Publicar**: Implementar → Nueva implementación → Aplicación web, con *Ejecutar como: Yo* y *Quién tiene acceso: Cualquier usuario de la organización*. La URL que entrega es la dirección de la app.

6. **Dar de alta a las personas**: entra a la URL, ve a Administración → Usuarios y registra a cada quien con su correo de Google, rol, centro y gerente. Quien no esté dado de alta ve una pantalla de "sin acceso". Después ajusta Centros, Divisiones, Catálogo de gastos y Límites: los que carga `setup` son solo de ejemplo.

Para publicar una actualización sin que cambie la URL: `npm run push` y luego Implementar → Administrar implementaciones → editar → Versión: Nueva versión.

## Qué cambia frente a la versión original

- **No es instalable como app ni manda notificaciones push.** Apps Script muestra la app dentro de un marco de Google y no admite service workers. Los avisos llegan por correo (cada persona puede desactivarlos en Mi perfil) y a la sección Notificaciones.
- **Es más lenta.** Cada consulta al servidor tarda del orden de uno a tres segundos. La app agrupa en un solo viaje todas las consultas que una pantalla hace al mismo tiempo, pero no se sentirá tan inmediata como la original.
- **Sin tiempo real.** Las notificaciones se consultan al abrir la pantalla, no aparecen solas.
- **La dirección es la de Google** (`script.google.com/…/exec`). Los enlaces de los correos abren directo la solicitud.
- **Solo entran cuentas de la organización** dadas de alta en Usuarios. No hay contraseñas, ni "olvidé mi contraseña", ni cierre de sesión propio.
- **Cuotas de Google.** Seis minutos por ejecución, 30 ejecuciones simultáneas por usuario y un tope diario de correos (1,500 destinatarios en Workspace). Sobran para el uso normal de viáticos.
- **Volumen.** Cada consulta lee la hoja completa. Va bien con miles de solicitudes; si el libro llega a decenas de miles de filas conviene archivar años anteriores o mover la base a Cloud SQL.
- **Archivos.** Cada comprobante se guarda en Drive, en una subcarpeta con el folio. Por defecto queda visible para quien tenga el enlace dentro de la organización, y el enlace solo lo entrega la app a quien puede ver la solicitud. Para que cada archivo sea privado y se comparta persona por persona, agrega la propiedad de script `ARCHIVOS_COMPARTIR` con valor `privado`.

## Seguridad

- El navegador nunca toca la hoja: todo pasa por la función `api` del servidor, que identifica a la persona por su cuenta de Google y aplica las reglas de `server/core/engine.ts`. Esas reglas equivalen a las políticas RLS de la versión Supabase: cada quien ve sus solicitudes, el gerente las de su equipo, tesorería y contabilidad todas, y solo administración escribe catálogos.
- Dos reglas son más estrictas que en la original: quien solicita no puede ponerse a sí mismo un estado de aprobación, y el banco y la CLABE de otra persona solo los ven administración, tesorería y contabilidad.
- **Quien tenga permiso de edición sobre el libro de Sheets puede cambiar cualquier dato sin pasar por la app.** Comparte el libro solo con quien deba administrarlo; los usuarios normales no necesitan acceso a él.
- La bitácora queda siempre a nombre de quien hizo la acción y no se puede editar desde la app.
- Las escrituras toman un candado para que dos personas no pisen la misma fila al mismo tiempo.

## Personas sin correo de la empresa

Quien no tiene cuenta de Google de la organización no puede entrar a la app, pero sí puede tener viáticos: otra persona los captura a su nombre.

- En Administración → Usuarios → Nuevo usuario se marca "No tiene correo de la empresa" y se elige quién administra sus viáticos. Esa persona debe tener correo. El usuario sin correo siempre tiene rol `usuario`, con su propio centro, gerente, banco y CLABE.
- Quien administra ve en el menú el selector **Capturar a nombre de**. Al elegir a la persona, trabaja como ella: pide anticipos, sube comprobaciones y ve solo lo de esa persona. Una franja lo recuerda en todas las pantallas.
- Las solicitudes quedan a nombre del usuario sin correo (reportes, pólizas, pago a su CLABE, regla del anticipo sin comprobar). La columna `capturado_por` y la bitácora registran quién las capturó.
- Quien captura **no puede autorizar ni validar** esas solicitudes, aunque sea su gerente o administrador: las autoriza otra persona. Si quien captura es además el gerente, el aviso de autorización va a administración.
- Los avisos dirigidos al usuario sin correo le llegan a quien lo administra, por correo y en Notificaciones, con el nombre de la persona al inicio.

## Exportar y cargar usuarios en lote

En Administración → Usuarios:

- **Exportar** descarga un CSV con todos los usuarios, activos e inactivos.
- **Carga masiva** recibe un CSV con una persona por fila. El layout se descarga desde esa misma ventana (hay una copia en `plantillas/layout_usuarios.csv`) y tiene las mismas columnas que la exportación, así que el archivo exportado se puede editar y volver a subir.
- Cada fila actualiza a quien ya tenga ese número de empleado, o lo crea si no existe. Gerente y administrador se indican por número de empleado y pueden venir en el mismo archivo. La carga nunca borra usuarios: quien no venga en el archivo queda igual.
- Primero se revisa el archivo completo y se muestran los problemas con su número de fila. Si hay uno solo, no se guarda nada.
- En Excel hay que guardar como "CSV UTF-8 (delimitado por comas)" y dar formato de Texto a las columnas de número de empleado y CLABE.

## Consulta general (directores)

En Administración → Usuarios hay una casilla **Consulta general** (columna `ver_todo`). Quien la tiene ve todas las solicitudes, sus comprobantes y los reportes completos, y le aparece "Todas las sol." en el menú. Es de solo lectura: no cambia a quién autoriza ni qué avisos recibe. Un director se configura con rol `gerente`, como gerente directo de sus gerentes, y con esta casilla marcada: autoriza solo a sus gerentes y ve a toda la empresa.

La casilla **Equipo completo** (columna `ver_arbol`) es para gerentes que tienen a otros gerentes a su cargo: además de sus reportes directos, consultan las solicitudes de quienes reportan a ellos, en todos los niveles, y los ven en "Mi equipo" con la leyenda "Reporta a …". Es solo de consulta: cada solicitud la sigue autorizando el gerente directo.

Las bandejas "Por aprobar" y "Validar (Admin)" de un administrador se dividen en dos bloques: primero **Personas a tu cargo** (quienes le reportan directamente) y después el resto de lo que le toca por división.

## Administradores por división

En Administración → Usuarios → Editar, a un usuario con rol admin se le pueden marcar las **divisiones que autoriza y valida** (columna `divisiones_admin`, códigos separados por coma). Sin marcar ninguna atiende todas. Con divisiones asignadas, a ese administrador solo le llegan los avisos de las solicitudes de esas divisiones, solo las ve en Validar y en Por aprobar, y el servidor rechaza que autorice o valide las de otra división. La división de una solicitud es la del solicitante. Si ninguna persona tiene asignada una división, el aviso llega a todos los administradores para que no se pierda.

### Tesoreros por división

Lo mismo aplica a tesorería: en Usuarios, a cada tesorero se le marcan las divisiones cuyos pagos libera. En **Liberar pagos** solo ve esas, solo a él le llega el aviso de "nueva solicitud para liberar" y el servidor no le deja liberar un pago de otra división. Sin ninguna marcada atiende todas.

## Pólizas capturadas en SAP

En Pólizas, cada póliza tiene la casilla **Capturada en SAP** y un campo para el número de documento. Al marcarla se guarda el documento, quién la capturó y cuándo (columnas `poliza_sap`, `poliza_capturada_por` y `poliza_capturada_at` de la solicitud) y queda en la línea de tiempo. Se puede filtrar por pendientes o capturadas, y el CSV incluye ambas columnas. Puede marcar quien tenga rol contador o admin, o el permiso de acceso a pólizas.

## Saldos iniciales

Para arrancar con los anticipos que ya se habían entregado antes de usar el sistema. En Tesorería → Deudores, el rol admin tiene el botón **Saldos iniciales**, que carga un CSV con una fila por anticipo pendiente: número de empleado, saldo por comprobar, fecha, concepto y referencia (layout en `plantillas/layout_saldos_iniciales.csv`).

- Cada fila queda como un anticipo **ya liberado**, con folio `SI-año-consecutivo` y su saldo pendiente. La persona lo ve en Comprobaciones y lo comprueba como cualquier otro.
- No pasa por autorización, no aparece en el reporte de liberaciones y **no genera póliza de dispersión**, porque esa salida de banco ya está contabilizada en el sistema anterior. Sus comprobaciones sí generan la póliza de gasto.
- Cuenta para la regla del anticipo sin comprobar: quien tenga un saldo inicial no puede pedir otro anticipo hasta tener su comprobación en proceso.
- El mismo saldo no se carga dos veces: se compara la referencia o, si no hay, empleado, fecha e importe.

## Reportes

La pantalla de Reportes está organizada en cinco secciones:

| Sección | Reportes |
| --- | --- |
| Resumen | Cifras y tendencia del año |
| Gasto | Comparativo contra el periodo anterior (por división, área, cuenta o empleado, con cruce al desplegar), por división, por área, por cuenta, por usuario, y límites con gasto no deducible |
| Deudores | Antigüedad con detalle por persona, anticipos sin comprobar por área, y estado de cuenta por empleado en PDF |
| Flujo | Pendientes por responsable, tiempos de cada paso, y rechazos y devoluciones con sus motivos |
| Contabilidad | Calidad de comprobantes (con XML, tickets, estado SAT), correcciones de cuenta contable, y avance de captura en SAP |

En los reportes de gasto nuevos, "gasto" son los comprobantes de comprobaciones y reembolsos ya pagados o aplicados; lo que sigue en revisión no cuenta. La división y el área son las del empleado. Los cálculos están en `src/lib/gasto.ts`, `src/lib/reportesFlujo.ts` y `src/lib/estadoCuenta.ts`, con sus pruebas en `tests/reportes.test.ts`.

## Reporte de liberaciones (tesorería)

En Tesorería → Pagados se elige un rango de fechas (por fecha de liberación del pago) y el botón **Reporte PDF** genera el reporte de lo que muestra la tabla: número de solicitud, tipo, solicitante con su número de empleado, fecha de liberación, quién autorizó, concepto y monto, con el total al final. El PDF se guarda en la carpeta de comprobantes de Drive, dentro de `reportes`, y se abre en una pestaña nueva. La fecha de liberación y quién autorizó salen de la bitácora.

## La base de datos en Sheets

Una hoja por tabla: `usuarios`, `centros`, `divisiones`, `cuentas_contables`, `limites_gasto`, `ajustes`, `solicitudes`, `solicitud_items`, `comprobantes_cfdi`, `notificaciones`, `bitacora` y `archivos`. La fila 1 son los nombres de las columnas (no los cambies) y todas las celdas tienen formato de texto, para que no se pierdan ceros a la izquierda ni los 18 dígitos de una CLABE. Los catálogos se pueden cargar pegando filas directamente en la hoja. El esquema está en `server/core/schema.ts`.

## Desarrollo

```bash
npm run dev
```

Abre la app en modo demostración: el mismo código del servidor corre dentro del navegador con datos de ejemplo, y un selector abajo a la derecha permite cambiar de usuario para probar cada rol. Nada de esto se incluye en lo que se sube a Google.

```bash
npm test
```

Corre las pruebas del servidor: consultas, reglas de acceso por rol, el almacén sobre Sheets y el servidor ya compilado dentro de un Apps Script simulado (`tests/gas-falso.ts`).

```bash
npm run typecheck
```

### Estructura

```
server/core     lógica del servidor, independiente de Google: consultas, reglas de acceso, acciones
server/gas      lo específico de Apps Script: Sheets, Drive, Gmail, SAT, doGet/api/setup
server/mock     servidor en memoria para el modo demostración y las pruebas
src/app         las pantallas, agrupadas por rol (las mismas de la versión original)
src/lib         reglas de negocio (CFDI, pólizas, límites, permisos) y el canal con el servidor
src/routes.tsx  tabla de rutas y roles que pueden entrar a cada área
src/shims       sustitutos de next/link y next/navigation
dist            lo que se sube a Apps Script (generado por npm run build)
```

Las pantallas se escribieron contra el cliente de Supabase. `src/lib/supabase/client.ts` conserva esa misma interfaz (`from().select().eq()…`) y manda cada consulta al servidor, que la resuelve sobre las hojas; por eso las pantallas y su lógica quedaron prácticamente iguales.

### Marca

El nombre de la empresa y del producto están en `src/lib/brand.ts`; el logotipo es `src/assets/logo.png`. El título de la pestaña y el nombre del remitente de los correos están en `NOMBRE_APP`, en `server/gas/main.ts`.

## Anticipos: gastar de menos o de más

- **De menos.** Desde el anticipo (liberado o parcial) el colaborador usa **Devolver saldo**: captura la referencia y la fecha del depósito y sube el comprobante (obligatorio). El cierre recorre el flujo de autorización y deja el anticipo en cero; si se rechaza, el saldo se restituye.
- **De más.** Si las facturas rebasan el saldo, la empresa reembolsa la diferencia hasta una tolerancia sobre el monto del anticipo (ajuste `tolerancia_comprobacion_pct`, 10 por defecto). Al validar Administración la comprobación, se genera solo un reembolso ya validado a favor del colaborador, que Tesorería paga. Lo que pase de la tolerancia no se reconoce: en la póliza se resta de la cuenta de gasto de mayor importe.
- Para cambiar la tolerancia en una instalación existente, agrega en la hoja `ajustes` una fila con clave `tolerancia_comprobacion_pct` y el porcentaje en `valor`.

Las pólizas se pueden filtrar por **división** (la de la persona), además de centro, tipo y captura en SAP.

## Recordatorios de anticipos sin comprobar

Una vez al día el sistema revisa los anticipos ya pagados que siguen con saldo y sin comprobación en proceso, y manda un correo a quien lo pidió (o a quien administra sus viáticos, si no tiene correo): el primer aviso a los 7 días de liberado y el segundo a los 20. Cada aviso se manda una sola vez por anticipo; los días se cuentan desde que tesorería lo liberó (en un saldo inicial, desde que se cargó).

- Los días de cada aviso y la tolerancia por comprobar de más se cambian en **Ajustes del sistema**. Con 0 un aviso queda apagado.
- En esa misma pantalla, administración ve cuántos avisos hay por enviar y puede mandarlos en el momento con **Enviar ahora**.
- Para que salgan solos hay que programarlos una vez: en el editor de Apps Script, ejecutar la función `activarRecordatorios` (pide autorizar el permiso para crear disparadores). Corren todos los días entre 8 y 9 de la mañana. En una instalación nueva lo hace `setup`.

## Borrador de comprobación

Al subir comprobantes en **Nueva comprobación** el avance se guarda solo como borrador (uno por anticipo). La persona puede cerrar la pantalla, volver otro día desde **Mis solicitudes → Continuar**, agregar más facturas y enviarlo a autorización cuando esté completo. Mientras es borrador nadie más lo ve, no descuenta saldo del anticipo, no avisa a quien autoriza y no cuenta como comprobación en proceso (el anticipo sigue bloqueando uno nuevo y los recordatorios siguen llegando). Se puede descartar en cualquier momento.

## Comensales, fechas de viaje y resumen para quien autoriza

- En consumo de alimentos cada factura pide el **número de comensales** (columna `comensales` de `comprobantes_cfdi`), además de sus nombres.
- Un límite de gasto puede marcarse **por persona** (columna `por_persona` de `limites_gasto`): se compara contra lo gastado entre los comensales de cada factura. El límite diario se revisa por fecha de factura.
- Comprobaciones y reembolsos piden las **fechas del viaje** (`fecha_salida`, `fecha_regreso` en `solicitudes`); el anticipo las guarda si se capturan y la comprobación las hereda.
- En "Por aprobar", "Validar (Admin)" y el detalle de la solicitud aparece un **resumen del gasto**: días de viaje, importe por concepto (sin número de cuenta) y aviso si rebasa un límite. Las solicitudes anteriores, sin fechas, estiman los días con la primera y la última factura.
- Los límites avisan, no bloquean: quien autoriza decide.
