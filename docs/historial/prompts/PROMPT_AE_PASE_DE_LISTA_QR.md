# PROMPT AE — Pase de lista con QR: app instalable del profesor, credenciales y subida por bloque

Lo redactó Claude el 2026-11-27 a partir de las respuestas del directivo (misma fecha).
Dominio: asistencia. El peso lo calculó `node scripts/diag-peso-cambio.mjs` sobre cada parte:

| Parte | Quién | Qué | Peso | Depende de |
|---|---|---|---|---|
| **A** | Claude | SQL `crear-pase-lista-qr.sql`, capacidades nuevas, matriz de permisos, pendiente «foto del alumno» | **8/14 → Claude** (ESQUEMA + IDENTIDAD) | — |
| **B** | Cline | Credencial QR del alumno: generación, Perfil › Credencial, impresión, regenerar | 4/14 → Cline | A |
| **C** | Cline | «Mis materias» (tomar / soltar / pedir cambio), «Fuera de escuela», faltas justificables hasta el fin del parcial | 2/14 → Cline | A |
| **D** | Cline | Subida desde el pase de lista: módulo puro, I/O, actions, conflicto Excel↔QR, aviso al tutor | 2/14 → Cline | A |
| **E1** | Claude | Cascarón instalable: manifest, service worker, `proxy.ts`, metadatos iOS | 5/14 → **Claude por excepción escrita** (abajo) | A |
| **E2** | Cline | Pantalla del pase de lista: escáner multi-QR, animación, resumen, cola sin conexión | 5/14 → Cline | B, C, D, E1 |

**Por qué E1 es de Claude aunque el diag diga Cline:** un service worker mal acotado no se
deshace con un `git revert`. Queda instalado en los celulares de los usuarios y sigue
sirviendo lo que tenía en caché hasta que otro worker lo reemplaza. Si su scope alcanza
`/perfil` o `/login`, el portal entero puede quedarse sirviendo páginas viejas en producción.
Es el mismo criterio que el ESQUEMA: lo que cuesta equivocarse, no el volumen.

**Ejecución (2026-11-27): la persona pidió «los prompts ejecútalos tú».** Todas las partes
las implementa Claude (la excepción de `reparto-claude-cline`): una parte por commit, con
`npm run test:ci` en verde y la medición antes/después. La columna «Quién» queda como el
reparto que habría tocado; el informe dice quién lo hizo en realidad.

---

## OBJETIVO

Una app que el **profesor** instala en su celular (Android o iPhone) desde el portal. Con ella:

1. Elige **día** (del calendario escolar), **materia** (de las suyas) y **bloque** (1.ª o 2.ª
   clase de esa materia ese día).
2. Pulsa **Iniciar escaneo**. La cámara lee **varios QR a la vez**: cada credencial detectada
   se enmarca con una animación y el nombre del alumno encima. Vibra y suena con cada alumno
   nuevo, y lleva la cuenta «27 / 31».
3. Pulsa **Terminar escaneo**. Ve quién falta y, por cada faltante, elige **Falta** o **Fuera de
   escuela**. También puede marcar presente a mano a quien no trae credencial.
4. Pulsa **Subir asistencia**. Si ya había asistencia de ese día y materia subida por Excel, se
   le avisa y se le pregunta si reemplazarla.
5. **Funciona sin internet**: escanea, guarda en el teléfono y sube cuando vuelve la red
   (wifi o datos).
6. Al subir, el **tutor** ve al instante la falta en **Perfil › Notificaciones**, con la fecha
   límite para justificarla (el fin del parcial).

Además, cada alumno tiene su **credencial con QR** en su perfil, para descargarla e imprimirla.

## ESTADO ACTUAL (lo verificó Claude el 2026-11-27: no re-investigar)

**Precedente de la app.** `Desktop\PROYECTOS-CLAUDE\registro-personal` es una PWA (Vite + React)
que escanea QR sin conexión con `qr-scanner`, guarda en IndexedDB con `idb` y genera QR con
`qrcode`. **Sirve como molde de la experiencia, no se copia el código.** Además, `qr-scanner`
**lee un solo QR por cuadro**, así que no sirve para la lectura simultánea (decisión 9).

**Cómo se guarda hoy la asistencia** (`lib/escolar/asistencia/asistencia-plantillas.ts`):
- La plantilla Excel se genera por grupo, materia y parcial. Su fila `CLASES` trae, por fecha,
  cuántos bloques tiene esa materia ese día según `horario_semanal` (`hora_inicio`,
  `hora_fin`, `dia_semana`, `materia_clave`, `grupo_id`, `periodo_id`).
- `confirmarAsistencias` (l. 813) pasa por `analizarPlantillaAsistencia`, que arma el
  **plan** `{ clasesImpartidas, asistencias }`. Después aplica `atribuirMateriaAlPlan`
  (`atribucion-profesor.ts`), que agrega `profesor_id`, `grupo_materia_id` y `periodo_id` y
  devuelve las claves de conflicto. Termina con **un upsert por tabla**: primero
  `clases_impartidas` y luego `asistencia_alumnos`.
- Claves naturales: `asistencia_alumnos` → `curp, grupo_materia_id, fecha`;
  `clases_impartidas` → `grupo_materia_id, fecha`. Ambas tablas tienen FK a `grupo_materias.id`.
- El valor guardado es `clases_asistidas` (entero por día). **Sin fila = `pendiente`, nunca
  falta** (`asistencia-estados.ts` l. 58). Con `clases <= 0` = `sin_clase`.
- `resolverOperativoYValidarParcial` (`lib/escolar/ciclo/evaluaciones.ts` l. 508) da el ciclo
  operativo y valida que el parcial pertenezca a él y esté activo. Los parciales están en
  `periodos_evaluacion` (`periodo_id, numero, nombre, fecha_inicio, fecha_fin, activo`).
- La previsualización del Excel ya detecta los registros previos de esa materia (l. 477-516).

**Identidad.** Alumno = `CURP`. `ALUMNOS.numero_control` existe pero es nullable y la mayoría
de los alumnos no lo tiene capturado, así que **no sirve como contenido del QR**. Profesor =
`PROFESORES.ID` (`sesion.profesorId`), **nunca** `CLAVE`. Alumno→grupo = `inscripciones_alumno`.
Roles: `alumno, maestro, directivo, tutor, tecnico, administracion, servicio_escolar`
(`lib/auth/types.ts`). La capacidad de subir es `asistencia.subir` (`lib/auth/capacidades.ts`).

**Propiedad de materias** (decisión del 2026-11-17): el dueño vive en `asignaciones_profesor`,
con un solo dueño activo por materia (índice de `agregar-unicidad-dueno-materia.sql`, ya
aplicado). Hasta hoy solo lo asigna el técnico desde **Técnico › Asignaciones**
(`app/actions/asignaciones-profesor.ts`). Capturar asistencia **no** traspasa la materia. **La
Parte C amplía esta regla** (decisión 6).

**Notificaciones** no es una tabla: es una lista calculada en
`lib/navegacion/notificaciones-alumno.ts` a partir de tres fuentes (`comentario`,
`justificacion`, `reporte`). Se agrega una cuarta, `asistencia` (Parte D).

**Mensajería interna** entre directivo, técnico y profesor: `app/actions/mensajes-internos.ts`.
El destinatario se valida en el servidor. La «solicitud de cambio al técnico» usa esta vía; no
se crea una tabla nueva (Parte C).

**Justificantes** (`justificaciones-puro.ts`, `justificacion-dias.ts`): **hoy no tienen
ventana de tiempo**. Una falta se puede justificar en cualquier momento.

**Rutas.** `/profesor` está retirada: redirige a `/perfil`, donde vive el portal (shell
Océano). `proxy.ts` llama a `supabase.auth.getUser()` en todo lo que no excluye su
`matcher`, y ese matcher solo excluye `_next/static`, `_next/image`, `favicon.ico` e imágenes.
**Los `.js`, `.wasm` y `.webmanifest` de `public/` pasan hoy por el proxy.**

**Sin precedente en el repo:** manifest, service worker, IndexedDB, cámara y WASM.

---

## DECISIONES TOMADAS (no las reabras)

**1. Vive dentro de mi-web-escolar.** Ruta propia **`/pase-lista`**, instalable con su propio
manifest (scope `/pase-lista/`). Usa el mismo login del portal. La entrada está en
`asistencia.pase_qr`, que **solo tiene `maestro`**. No hay un proyecto aparte ni acceso directo
del celular a Supabase: todo pasa por Server Actions (el acceso anónimo está cerrado y la llave
de servicio nunca llega al teléfono).

**2. Contenido del QR = clave opaca** con el formato `C23-XXXXXXXXD`: 8 caracteres en base32 de
Crockford (`0-9 A-H J K M N P-T V-Z`, sin I, L, O ni U) más **un dígito verificador**. Solo
lleva mayúsculas, números y guion, así que entra en el modo alfanumérico del QR, versión 1
(21×21). Es el QR más simple posible, el que se lee desde más lejos. **No lleva la CURP.**
Debajo del QR, la credencial imprime en texto el nombre completo, el grado, el grupo, la
carrera y la clave, para distinguirla a simple vista y para capturarla a mano si la cámara
falla.

**3. Una credencial activa por alumno.** Se genera sola la primera vez que se pide. El alumno
y el tutor la ven en **Perfil › Credencial**, donde la descargan e imprimen. Administración
escolar y Técnico pueden **regenerarla**, lo que revoca la anterior: un QR revocado ya no
registra a nadie. La foto del alumno **todavía no**: queda como pendiente `foto-credencial`
(Parte A).

**4. Un pase de lista por bloque.** Si la materia tiene 2 bloques ese día, cada uno se pasa por
separado. Así, quien faltó a la 1.ª y asistió a la 2.ª tiene 1 de 2. La app **sugiere el
bloque según la hora actual** (`hora_inicio`–`hora_fin` del horario) y el profesor puede
cambiarlo. **No hay retardos.**

**5. Días:** hoy o un día anterior, siempre que esté dentro de un **parcial activo** del ciclo
operativo, sea `tipo = 'clase'` en el calendario y la materia tenga bloques ese día en el
horario. Nunca días futuros.

**6. Materias del profesor («Mis materias»).** En la app el profesor ve las materias de sus
grupos y puede:
- **Tomar** una materia **sin dueño**. La toma directamente y queda como dueño activo en
  `asignaciones_profesor`.
- **Soltar** una suya. Su asignación se desactiva (nunca se borra) y la materia queda sin
  dueño.
- Si la materia **ya tiene otro dueño**, o se equivocó y necesita corregirlo, **pedir el cambio
  al técnico** con un motivo. La solicitud queda en `asignacion_solicitudes` y el técnico la ve
  y la resuelve en **Técnico › Asignaciones**, que ya existe. *(Corrección de Claude al
  ejecutar la Parte A: la mensajería interna está apagada desde 2026-11-12, pendiente
  `mensajeria-apagada`, así que no puede ser la vía.)*

**El pase de lista solo se hace en materias propias.** Esto amplía la regla del 2026-11-17:
ahora el dueño lo pone el técnico **o** el propio profesor, pero solo sobre materias sin dueño
o suyas. Quitarle una materia a otro sigue siendo exclusivo del técnico.

**7. Faltantes al terminar.** Cada alumno no escaneado se resuelve con una de estas opciones:
- **Falta** (por defecto): se guarda como ausente en ese bloque.
- **Fuera de escuela**: alumno inscrito del que no se sabe si regresará. Se le marca en su
  perfil (badge visible para quien ya ve al alumno) y **no se escribe nada de asistencia** para
  él: sus días quedan `pendiente`, nunca en falta. En los pases siguientes aparece en una
  **lista aparte y colapsada que no cuenta** para los faltantes. Si vuelve y escanea, se
  registra presente y la app le avisa al profesor que el alumno estaba marcado como fuera de
  escuela. **Quitar la marca solo lo pueden hacer Administración escolar y el Directivo.**
- **Presente (manual)**: para quien no trae credencial.

**8. Las faltas se pueden justificar hasta el fin de su parcial.** El límite es la `fecha_fin`
del `periodos_evaluacion` que contiene la fecha de la falta. Aplica a **todas** las faltas
(Excel y QR) y a **los dos** pasos del circuito: la solicitud del tutor o directivo y la
justificación del profesor o directivo. Pasada esa fecha, el sistema rechaza con un mensaje
claro.

**9. Lector de QR: `zxing-wasm`** (`readBarcodes`, formato `QRCode`, múltiples códigos por
cuadro, con la posición de cada uno). Es un solo lector para Android y iPhone: el
`BarcodeDetector` nativo no existe en Safari de iOS. El `.wasm` se sirve **desde `public/`**,
sin CDN, porque la app tiene que funcionar sin red. `qr-scanner` no se usa.

**10. Sin conexión.** Con red, al abrir, la app baja el **paquete del día** y lo guarda en
IndexedDB (`idb`):
- sus materias propias, grupos y bloques del horario;
- los días de clase del parcial activo;
- la lista de inscritos de esos grupos con su marca de fuera de escuela;
- el mapa `clave QR → { nombre, grupo }` de **todos los alumnos activos del plantel**, para que
  un QR de otro grupo se reconozca sin red.

**El teléfono nunca guarda CURPs**: la subida manda claves QR y el servidor las resuelve.
Escaneos y resúmenes se guardan localmente. Cada subida lleva un `lote_id` (uuid generado en el
celular) para que reintentar sea idempotente. Si la sesión expiró, la app pide entrar de nuevo
y la cola se conserva.

**11. Conflicto Excel↔QR: se avisa y se pregunta, en las dos direcciones.** Se agrega la
columna `origen` (`'excel' | 'qr'`, `null` = legado de Excel) a `asistencia_alumnos` y
`clases_impartidas`:
- Si el QR va a escribir un día y materia que ya tiene asistencia de Excel, la action devuelve
  `{ ok: false, conflicto: [...] }` sin escribir nada. La app pregunta «Reemplazar / Cancelar»
  y reenvía con `reemplazar: true`.
- Si el Excel trae días que ya tienen asistencia de QR, su previsualización los lista. Para
  confirmar hay que marcar la casilla «Reemplazar los días capturados con QR». Al
  reemplazarlos, **se borran las filas de `asistencia_bloques` de esos días y esa materia**. Ese
  borrado **está autorizado en este prompt** porque es el detalle del resumen que se está
  reemplazando.

**12. Cómo se escribe un bloque.** El detalle va a la tabla nueva `asistencia_bloques`
(`curp, grupo_materia_id, fecha, bloque, presente`). El resumen se **deriva** y se escribe en
las tablas de siempre, para que el calendario, el resumen por parcial, la boleta y el tutor
funcionen sin cambios:
- `asistencia_alumnos.clases_asistidas` = número de bloques con `presente = true` de ese
  alumno, ese día, en esa materia;
- `clases_impartidas.clases` = número de bloques distintos registrados ese día en esa materia,
  nunca más que los del horario.

El orden de escritura es: bloques → clases → asistencias, cada uno con un upsert. Si algo falla
a la mitad, repetir la subida con el mismo `lote_id` lo completa.

**13. Aviso al tutor.** Se agrega la fuente `asistencia` a `notificaciones-alumno.ts` (calculada,
sin tabla). Muestra, por cada día del parcial activo con `clases_asistidas < clases` y sin
justificar: «Faltó a {materia} el {fecha} ({n} de {m} clases). Puede justificarse hasta el
{fecha_fin del parcial}». Aplica a faltas de cualquier origen y aparece apenas se sube, porque
se calcula al leer.

**15. Justificantes desde la app** (pedido el 2026-11-27). La pestaña **Justificantes** de la
app lista las solicitudes pendientes de las **materias del profesor**, con la misma regla de
alcance que ya aplica Calendario › Asistencias (`justificacion.justificar_clase`, dueño =
profesor asignado). Desde ahí el profesor justifica las clases de su materia ese día, sin
abrir el portal. **Reutiliza las actions y el módulo de justificantes que ya existen**, sin un
segundo camino. Sin red, la lista se muestra desde la caché y el botón queda deshabilitado
con el texto «Necesitas conexión para justificar». La justificación no entra en la cola,
porque el directivo puede resolver el día mientras tanto.

**14. Experiencia de escaneo:**
- Cámara trasera a 1280×720, procesando unos 8–10 cuadros por segundo (decodificación en un
  Web Worker si el hilo principal se traba).
- Overlay en un `<canvas>` con un recuadro animado sobre cada QR detectado y el nombre encima.
- Vibración (`navigator.vibrate`) y sonido corto por alumno **nuevo**; los duplicados se
  ignoran en silencio.
- Un QR de otro grupo muestra un aviso ámbar «No es de este grupo» y no se registra. Uno
  desconocido o revocado muestra un aviso rojo.
- Contador grande «presentes / inscritos» y un campo para capturar la clave a mano.

---

## PARTE A — Claude: esquema y capacidades

`supabase/crear-pase-lista-qr.sql`, aditivo e idempotente:
- `alumno_credenciales` (`id uuid pk, curp text not null, clave text not null unique` con un
  CHECK del formato de la decisión 2, `activa boolean not null default true, emitida_at,
  emitida_por_profesor_id int null, revocada_at null`). Índice único parcial `(curp) where
  activa`.
- `asistencia_bloques` (`id uuid pk, curp text not null, grupo_materia_id uuid not null`
  con FK a `grupo_materias.id`, `periodo_id uuid`, `fecha date not null, bloque smallint not
  null check (bloque >= 1), presente boolean not null, profesor_id int not null, lote_id uuid
  not null, registrado_at timestamptz default now()`). Único `(curp, grupo_materia_id, fecha,
  bloque)`. Índice `(grupo_materia_id, fecha)`.
- `alumno_fuera_de_escuela` (`id uuid pk, curp text not null, periodo_id uuid not null, desde
  date not null, marcado_por_profesor_id int not null, motivo text, activo boolean not null
  default true, levantado_por_profesor_id int null, levantado_at null`). Índice único parcial
  `(curp) where activo`.
- `origen text null check (origen in ('excel','qr'))` en `asistencia_alumnos` y en
  `clases_impartidas`.
- RLS igual que las tablas recientes (`crear-registro-parciales.sql`): anon cerrado y la
  escritura solo por las actions.

Capacidades nuevas en `capacidades.ts` y `permisos.ts`:

| Capacidad | Roles |
|---|---|
| `asistencia.pase_qr` | maestro |
| `materia.tomar_propia` | maestro |
| `alumno.marcar_fuera_escuela` | maestro, administracion, directivo |
| `alumno.quitar_fuera_escuela` | administracion, directivo |
| `credencial.ver_propia` | alumno, tutor |
| `credencial.gestionar` | administracion, tecnico |

Después: `node scripts/gen-matriz-permisos.mjs`, agregar el pendiente `foto-credencial` en
`docs/sistema/pendientes.json`, y aplicar el SQL con la autorización de la persona
(`sql-lo-aplica-la-persona`).

## PARTE B — Cline: credencial QR

- `lib/escolar/alumno/credencial-qr-puro.ts`: generar la clave (con `crypto.getRandomValues`),
  calcular y validar el dígito verificador, y normalizar lo capturado a mano (mayúsculas, sin
  espacios; `O`→`0`, `I`/`L`→`1`, como manda Crockford).
- `lib/escolar/alumno/credencial-qr.ts` (I/O): obtener o crear la credencial activa, y
  regenerar (desactiva la anterior y crea una nueva en la misma action; si choca con el índice
  único, reintenta una vez).
- `app/actions/credenciales.ts`: el alumno o tutor ve solo **la suya o la de su alumno
  vinculado** (la CURP sale de la sesión, nunca del cliente). `credencial.gestionar` puede
  regenerar la de cualquier alumno.
- **Perfil › Credencial**: una tarjeta de 8.6 × 5.4 cm con el QR de **mínimo 3 × 3 cm**, margen
  blanco de 4 módulos, corrección de errores M, y debajo nombre, grado, grupo, carrera y clave.
  Botones **Descargar PNG** e **Imprimir**, con `@media print` a tamaño real. Agrega la
  dependencia `qrcode`. Nota visible: «Imprímela en papel mate; el enmicado brillante dificulta
  la lectura».
- En **Alumnos** de Administración, el botón **Regenerar credencial** con confirmación.
- Suite: `scripts/test-credencial-qr.mjs` (formato, dígito verificador, normalización, unicidad
  de 10 000 claves).

## PARTE C — Cline: mis materias, fuera de escuela y ventana de justificación

- **Mis materias**: actions `actionListarMisMaterias`, `actionTomarMateria` y
  `actionSoltarMateria` (`materia.tomar_propia`). La regla va en un módulo puro: tomar solo si
  no tiene dueño activo, soltar solo si es tuya. **Reutiliza** el I/O de `asignaciones_profesor`
  que ya usa Técnico › Asignaciones; no crees un segundo camino. Si dos profesores toman la
  misma materia a la vez, el índice único hace fallar al segundo, que recibe «Otro profesor la
  tomó primero». El botón **Pedir cambio al técnico** envía el mensaje interno con la plantilla
  de la decisión 6, por `mensajes-internos`.
- **Fuera de escuela**: marcar (`alumno.marcar_fuera_escuela`) y quitar
  (`alumno.quitar_fuera_escuela`). Badge «Fuera de escuela desde {fecha}» en la ficha del
  alumno, para quien ya lo ve. Botón **Quitar marca** para Administración y Directivo.
- **Ventana de justificación** (decisión 8): una función pura `fechaLimiteJustificacion(fecha,
  parciales)` aplicada en la solicitud y en la justificación. Ajusta la suite
  `test-justificacion-circuito.mjs` con los casos dentro, en el último día y fuera de la
  ventana.

## PARTE D — Cline: subida desde el pase de lista

- `lib/escolar/asistencia/pase-lista-puro.ts`. Entrada: el contexto (grupo, materia, fecha,
  bloque, bloques del horario de ese día), los inscritos, los fuera de escuela y lo resuelto
  por el profesor. Salida: las filas de `asistencia_bloques` y **el mismo plan
  `{ clasesImpartidas, asistencias }`** que arma el Excel, con `origen: 'qr'`. Ese plan se pasa
  a `atribuirMateriaAlPlan`. Regla de derivación: la decisión 12. Los fuera de escuela no
  generan filas.
- `lib/escolar/asistencia/pase-lista.ts` (I/O), con estos pasos en orden:
  1. validar el día (decisión 5) con `resolverOperativoYValidarParcial`;
  2. validar que la materia sea del profesor de la sesión;
  3. resolver claves QR → CURP solo entre credenciales activas;
  4. leer los bloques existentes de ese día para recalcular el resumen;
  5. detectar el conflicto con Excel (decisión 11);
  6. escribir en el orden de la decisión 12.
- `app/actions/pase-lista.ts`: `actionPaqueteDelDia` (lo de la decisión 10, sin CURPs),
  `actionSubirPaseLista({ lote_id, …, reemplazar? })` y `actionMarcarFueraDeEscuela`. Validan
  sesión y `asistencia.pase_qr`, y delegan.
- En la subida por Excel: la previsualización lista los días con `origen = 'qr'` y la
  confirmación exige `reemplazarQr: true` (decisión 11). El Excel escribe `origen: 'excel'`.
- Fuente `asistencia` en `notificaciones-alumno.ts` (decisión 13).
- Suite: `scripts/test-pase-lista.mjs`. Casos mínimos:
  - 2 bloques, presente en uno → 1/2;
  - reenviar el mismo lote → mismo resultado;
  - un fuera de escuela no genera fila;
  - QR revocado → rechazado;
  - conflicto con Excel → no escribe sin `reemplazar`;
  - día futuro o fuera del parcial → rechazado;
  - materia ajena → rechazada.

## PARTE E1 — Claude: cascarón instalable

- `public/pase-lista.webmanifest` (`start_url` y `scope` `/pase-lista/`, `display:
  standalone`, íconos 192 y 512 derivados de `app/icon.png`). El layout de `/pase-lista`
  declara `metadata.manifest` y `appleWebApp`.
- `public/sw-pase-lista.js` escrito a mano (sin `next-pwa`, que no es compatible con el build
  por webpack del proyecto). Se registra **solo** desde `/pase-lista` con `scope:
  '/pase-lista/'`. Cachea el cascarón, `/_next/static/*` pedido por esa página, el `.wasm` y
  los íconos. Navegación: red primero, caché si no hay red. **Nunca** cachea POST (Server
  Actions) ni otras rutas. Lleva una versión en el nombre de la caché y una salida de
  emergencia: `/pase-lista?sw=off` lo desregistra.
- `proxy.ts`: excluir del `matcher` `sw-pase-lista.js`, `*.wasm` y `*.webmanifest`.
- Probar el build, la instalación en Android (Chrome) y en iPhone (Safari › Compartir › Agregar
  a inicio), abrir sin red y comprobar que `/perfil` **no** quede bajo el worker.

## PARTE E2 — Cline: pantalla del pase de lista

- La página `app/pase-lista/page.tsx` es un cascarón de cliente. Todo dato llega por
  `actionPaqueteDelDia` y se guarda en IndexedDB (`idb`). Ninguna lógica de negocio: lo que se
  decide está en los módulos puros de B, C y D. La única pieza pura propia es
  `lib/escolar/asistencia/sesion-escaneo-puro.ts`, que acumula detecciones, deduplica y
  clasifica en presente, otro grupo, desconocido o fuera de escuela que regresó.
- Flujo:
  1. elegir día, materia y bloque (sugerido por la hora);
  2. **Iniciar escaneo** y escanear (decisión 14);
  3. **Terminar escaneo** y revisar el resumen con los faltantes (Falta / Fuera de escuela /
     Presente manual) y la lista aparte colapsada de los fuera de escuela;
  4. **Subir asistencia**, o guardar en la cola si no hay red.
  
  La pestaña **Pendientes por subir** muestra el estado de cada lote. **Mis materias** es la
  pantalla de la Parte C. **Justificantes** es la decisión 15.
- Permiso de cámara: si se niega, muestra cómo activarlo (en iOS: Ajustes › Safari › Cámara) y
  deja la captura manual de la clave.
- `zxing-wasm` con su `.wasm` copiado a `public/` y cargado desde ahí (`locateFile` o
  `prepareZXingModule`).
- Prueba en dispositivo real (no hay forma de probar la cámara en CI): 5 credenciales impresas
  juntas frente al teléfono deben leerse en el mismo cuadro. Mide a qué distancia deja de leer.

---

## REGLAS / SEGURIDAD / RENDIMIENTO

- El profesor, la CURP del alumno vinculado y el rol salen **siempre de la sesión**. El cliente
  solo manda claves QR, ids de materia y fechas.
- El teléfono no guarda CURPs ni nada que no esté en la decisión 10.
- El paquete del día tiene que pesar menos de 300 KB para todo el plantel. Mídelo y repórtalo.
- La subida de un bloque de 40 alumnos es **una petición por tabla** (3 en total), nunca una
  por alumno.
- Nada de `"use server"` que reexporte tipos (falla del 2026-09-20).

## VALIDACIÓN

- `npm run test:ci` en verde en cada parte.
- Su suite: `test-credencial-qr`, `test-justificacion-circuito`, `test-pase-lista`.
- E1 y E2: prueba en Android e iPhone reales, con y sin red. Reporta las capturas.

## INFORME

`docs/historial/informes/INFORME-PROMPT-AE.md`, una sección por parte, con las 7 secciones de
siempre:
1. qué se hizo;
2. quién y qué pudo o no pudo hacer;
3. cómo se midió (antes y después);
4. qué normas respetó;
5. si sigue la filosofía y la arquitectura;
6. desviaciones;
7. qué no se verificó.

## CONTRATO

```
CONTRATO (obligatorio):
1. Antes de tocar nada: correr el diagnóstico de solo lectura que aplique
   (scripts/README.md, columna LEE) y pegar la medición inicial.
2. La decisión va en un módulo puro y probable sin base de datos. La action
   solo valida sesión y delega. La lógica no vive en app/actions/.
3. Cambio aditivo. Nada destructivo, nada de borrar legacy, ninguna migración
   de datos sin autorización explícita en este mismo prompt.
4. No crear un camino paralelo a una fuente única existente
   (periodos para ciclo, inscripciones_alumno para alumno→grupo).
5. Validar: npm run test:ci (el CI completo) + la suite del módulo.
6. Volver a correr el diagnóstico del paso 1 y mostrar antes/después.
7. Entregar: qué archivos tocaste, por qué, y qué NO tocaste pudiendo hacerlo.
```

Única autorización destructiva de este prompt: borrar las filas de `asistencia_bloques` de los
días que un Excel reemplaza (decisión 11).

---

## EJECUCIÓN Y RETROALIMENTACIÓN (2026-11-27)

Lo ejecutó Claude completo (A → E2), una parte por commit, en `prompt-ae-pase-lista`. El
informe está en `docs/historial/informes/INFORME-PROMPT-AE.md`. Correcciones al prompt que
salieron al ejecutarlo:

- **Decisión 6**: la solicitud al técnico va a `asignacion_solicitudes`, no a la mensajería
  (apagada desde 2026-11-12).
- **Decisión 15**: los justificantes de la app no se guardan en el teléfono, porque traen la
  CURP y la decisión 10 prohíbe guardarla. Sin red solo se ve el aviso.
- **E1**: el scope es `/pase-lista` sin barra final, para que `start_url` quede dentro del
  scope. El login acepta `volver=/pase-lista`, con una lista blanca de un solo destino.
- **Rutas reales**: `app/pase-lista/` (page, client y piezas de la ruta) y `public/pase-lista-app/`
  (íconos y `zxing_reader.wasm`).
- **Credencial**: son dos actions (familia y gestión), porque el inventario de permisos no admite
  dos capacidades en una misma action.
