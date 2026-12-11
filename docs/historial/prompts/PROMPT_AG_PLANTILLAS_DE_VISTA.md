# PROMPT AG — Plantillas de vista: editor visual de boleta, registro, calificaciones y asistencia

Lo redactó Claude el 2026-12-11 a partir de las respuestas del responsable (misma fecha).
Dominio: **presentación** de cuatro vistas que ya existen. Los datos no cambian: cambia
cómo se dibujan. El peso lo calculó `node scripts/diag-peso-cambio.mjs` sobre cada parte:

| Parte | Quién | Qué | Peso | Depende de |
|---|---|---|---|---|
| **A** | Claude | SQL `crear-plantillas-vista.sql` (tabla + 2 RPC), capacidades `plantilla.editar` y `plantilla.editar_materia`, matriz, clasificación de la tabla, pendiente `sql-plantillas-vista` | **8/14 → Claude** (ESQUEMA + IDENTIDAD) | — |
| **B** | Cline | Modelo puro (forma de la plantilla, catálogo de bloques, predeterminadas, validación, precedencia, reductor del editor), I/O, caché, actions, suite y diagnóstico | 4/14 → Cline | A |
| **C** | Cline | Renderizador: las cuatro vistas se dibujan desde la plantilla publicada. **Sin plantilla guardada se ven igual que hoy** | 5/14 → Cline | B |
| **D** | Cline | Editor visual: lienzo libre (hoja), lienzo por filas (panel), inspector, botón «Editar plantilla» en las vistas y la pieza del profesor | 4/14 → Cline | B, C |

Una parte por commit, cada una con `npm run test:ci` en verde y su medición antes/después.
**Si al empezar la Parte B no está la Parte A en `main` con su SQL aplicado, para y avisa**
(paso 1 de MEDICIÓN).

---

## OBJETIVO

1. **Directivo** y **Administración escolar**, mientras ven la boleta, el registro por
   parcial, las calificaciones de una materia o el calendario de asistencia de un alumno,
   pulsan **«Editar plantilla»** y se abre encima un **editor visual** con los mismos datos
   que estaban viendo. Mueven y redimensionan bloques, cambian textos, rótulos, colores y
   tamaños, añaden textos, logos y líneas, y ven el resultado en vivo.
2. Lo que editan se guarda como **borrador**, que solo ve quien edita. Al **publicarlo**, lo
   ven al instante el alumno, el tutor y el personal. Por plantilla hay **como máximo dos
   versiones: un borrador y la publicada** (decisión del responsable).
3. El **profesor**, en **Materias › Plantilla del alumno**, diseña cómo ve el alumno las
   calificaciones de **cada materia de la que es dueño** (`asignaciones_profesor`,
   `activo = true`). Puede copiar su diseño a sus otras materias.
4. Sin ninguna plantilla guardada, **todo se ve exactamente como hoy**.

## CONTEXTO (presupuesto acotado: no leer nada más)

El paquete se generó con `node scripts/gen-contexto.mjs --tarea=crear lib/escolar app/actions app/components lib/navegacion lib/validacion`:

- **Cualquier cambio** → `AGENTS.md` · `ESTADO-ACTUAL.md` · `RUMBO.md` · `docs/normativo/REGLAS_NO_HACER.md` · `docs/normativo/INVARIANTES.md` · `docs/normativo/GLOSARIO.md`
- **Crear archivo, función o script** → + `docs/normativo/ORDEN.md` (**dónde va cada cosa**)
- **Server Action nueva** → + `docs/sistema/MATRIZ-PERMISOS.md` (§3 y la entrada de §5)
- **Pieza visual** → + `docs/sistema/MATRIZ-UX.md` §3

Moldes (**copiar el patrón, no el archivo**): la portada administrable
(`lib/escolar/portada/portada-puro.ts` + `portada.ts`: lista cerrada de ajustes validada por
el puro, caché `conCacheReferencia`, invalidación al escribir) y el PROMPT X
(`docs/historial/prompts/PROMPT_X_BOLETA_GENERADA.md`: RPC exclusiva, tabla ausente
tolerada). Términos del glosario: `grupo_materia_id`, `PROFESORES.ID`, «dueño activo».

## ESTADO ACTUAL (lo verificó Claude el 2026-12-11: no re-investigar)

**Boleta y registro** (`app/components/boleta-vista.tsx`, 372 líneas). `HojaBoleta({ b })` y
`HojaRegistro({ r })` dibujan una hoja carta horizontal (`aspectRatio: 11 / 8.5`, medidas en
`cqw`, papel blanco, Arial) con: `EncabezadoDocumento` (logo SEP + título + plantel + C.C.T.
+ línea del parcial), `DatosAlumnoDocumento` (nombre, no. de control, CURP, grado y grupo,
carrera), la tabla y la leyenda. Los textos fijos viven en el puro:
`TITULO_BOLETA`, `LEYENDA_BOLETA` («Documento informativo, sin validez oficial.»),
`TEXTO_SIN_CALIFICAR`… en `lib/escolar/administracion/boleta-puro.ts`, y `TITULO_REGISTRO`,
`LEYENDA_REGISTRO`, `TEXTO_SIN_NOTA` en `registro-parciales-puro.ts`. Los datos llegan
armados: `BoletaArmada` y `RegistroArmado`. Las respuestas son `VistaBoleta`
(`lib/escolar/administracion/boleta.ts` l. 283) y `VistaRegistro` (`registro-parciales.ts`
l. 213). `HojaRegistro` también la usa `registro-parciales-panel.tsx` (vista previa de la
subida). La hoja es **solo pantalla**: al imprimir se oculta (se queda así).

**Calificaciones** (lo que ve el alumno): pieza `materias-calificacion` de
`app/components/oceano/contenido-alumno-oceano.tsx` (l. 464-571). A la izquierda la lista de
materias (navegación, **fuera de la plantilla**); a la derecha el detalle de la materia: el
nombre, los grupos «Actividades», «Evaluaciones», «Resultado» (promedio y final), el
«Promedio calculado» y el aviso «Tu profesor aún no ha subido calificaciones de esta
materia.». Los datos: `actionVistaCalificacionesAlumno(curp, grupoMateriaId)` →
`VistaCalificacionesAlumno` (declarado en `app/actions/calificaciones-normalizadas.ts`
l. 152), modelo B por `grupo_materia_id`. La misma pieza la montan alumno, tutor,
Administración y directivo (expediente).

**Asistencia**: `app/components/calendario-asistencia-alumno.tsx` (738 líneas). Debajo del
encabezado con el selector (l. 405-420, **fuera de la plantilla**) dibuja, en este orden:
Resumen (l. 440), Desglose por parcial (l. 453), Leyenda (l. 496), Calendario mensual
(l. 506) y Detalle del día (l. 554). En el detalle viven **solicitar justificación**
(l. 594) y **anular por materia** (l. 693). Datos: `actionObtenerEstadosAsistenciaAlumno`
(`app/actions/asistencias.ts` l. 286). La montan alumno, tutor, personal y maestro (este con
`profesorClave`, desde `buscador-alumno-profesor.tsx`). La sub-vista «Datos crudos»
(`asistencia-tabular-alumno.tsx`) usa la misma action y **queda fuera**.

**Propiedad de materias**: dueño = `asignaciones_profesor` con `activo = true`, un solo dueño
activo por materia (índice ya aplicado). Hoy hay **16 materias con dueño** y 0 con más de
uno (`node scripts/diag-propiedad-materias.mjs`, 2026-12-11). La consulta del dueño ya
existe: `duenoActivo(supabase, grupoMateriaId)` en `lib/escolar/catalogo/mis-materias.ts`
l. 102 (hoy no exportada). La lista de materias del profesor: `listarMisMaterias` (mismo
archivo), con `estado: "mia" | …` por materia.

**Portal del profesor**: navegación en `lib/navegacion/contenido-docente.ts`
(`"materias/calificaciones": "materia-avance"`, `"materias/asistencia"`…) y piezas en
`app/components/oceano/contenido-docente-oceano.tsx`. Ahí la materia se elige por
`idInterno` (legado). **La pieza nueva trabaja por `grupo_materia_id`**, no por `idInterno`.

**Rendimiento**: en el plan gratuito lo que se satura es el **número de peticiones** (FASE 11,
PROMPT Y). Por eso la plantilla publicada viaja dentro de la respuesta que cada vista ya
pide (decisión 14). `lib/escolar/cache-referencia.ts` tiene los espacios `ciclo` y
`portada`.

**Decoraciones disponibles** (`decoraciones imagenes/`, `npm run sync:decoraciones` las copia
a `public/decoraciones-imagenes/`): `SEPLogo.png`, `CetacLogo.png`, `SEMSLogo.png`,
`DGTAyCMLogo.png`, `GobiernoDeMexicoLogo.png`.

**Sin precedente en el repo**: arrastrar y soltar, editor con deshacer. **No hay ninguna
librería de arrastre en `package.json`, y no se añade** (decisión 10).

---

## DECISIONES TOMADAS (no las reabras)

**1. Qué es una plantilla.** Es un JSON que dice **qué bloques se ven, dónde y con qué
estilo**. **No contiene datos**: las notas, la asistencia y el alumno siguen saliendo de
sus actions de hoy, sin cambios. **Tampoco contiene HTML, CSS, JS ni URLs**: solo tipos de
bloque de una lista cerrada, opciones validadas y texto plano con `{campo}`. La plantilla
decide cómo se ve, nunca qué datos hay.

**2. Cuatro vistas, dos superficies.**

| Vista | Superficie | Cómo se acomoda |
|---|---|---|
| `boleta`, `registro` | **hoja** (carta horizontal, 11/8.5) | **Posición libre**: cada bloque es una caja `{ x, y, ancho, alto }` en % de la hoja, con capa (`capa` 0–40). Se arrastra, se redimensiona y se apila. |
| `calificaciones`, `asistencia` | **panel** (se ve en celular) | Rejilla de 12 columnas: los bloques van **en el orden del arreglo**, con ancho `12 \| 8 \| 6 \| 4`. Por debajo de 640 px todos ocupan el ancho completo. Se arrastra para reordenar y se elige el ancho. |

Por qué no hay posición libre en panel: una caja absoluta en una pantalla de 375 px se
encima o se sale. En la hoja sí cabe, porque la hoja tiene proporción fija y se escala
entera (`cqw`).

**3. La plantilla decide cómo se ve, no qué se oculta.** Los bloques con datos oficiales o
con acciones son **obligatorios**: se pueden mover, redimensionar y re-estilar, y se les
pueden cambiar los rótulos, pero **no borrar**.

| Vista | Obligatorios |
|---|---|
| boleta | `datos_alumno` (con `nombre` y `curp` entre sus campos), `tabla_materias`, `leyenda` |
| registro | `datos_alumno` (ídem), `tabla_registro`, `leyenda` |
| calificaciones | `evaluaciones`, `resultado`, `aviso_sin_notas` |
| asistencia | `resumen`, `calendario_mensual`, `detalle_dia` (ahí viven justificar y anular) |

La `leyenda` («Documento informativo, sin validez oficial.») **no se edita, no se recolorea
y su tamaño mínimo es `sm`**: sin ella la hoja podría pasar por un documento oficial.

**4. Alcances y precedencia.**

- `plantel`: una plantilla por vista para toda la escuela. La editan directivo y
  Administración.
- `materia`: **solo para la vista `calificaciones`**, por `grupo_materia_id`. La edita el
  **dueño activo** de esa materia y, también, directivo y Administración.
- Al leer: **materia publicada > plantel publicada > predeterminada** (en código). Una
  guardada que no valida (versión desconocida, forma rota) se salta al nivel siguiente:
  la vista nunca se rompe por una plantilla.
- El profesor no edita boleta, registro ni asistencia: la boleta y el registro reúnen todas
  las materias, y la asistencia se lee por día, no por materia.
- La llave es `grupo_materia_id`, **no el profesor**: si la materia cambia de dueño, la
  plantilla se queda con la materia y el nuevo dueño la puede editar. En un ciclo nuevo las
  `grupo_materias` son otras y se ve la del plantel. Queda como pendiente
  `plantillas-nuevo-ciclo` (Parte A).

**5. Máximo dos versiones por plantilla: un borrador y la publicada.**

| Acción | Efecto |
|---|---|
| Guardar borrador | Escribe el borrador. Si no había, el editor empezó desde la publicada de ese alcance, o desde la del nivel siguiente, o desde la predeterminada. |
| Publicar | La publicada toma el contenido del borrador y **el borrador se borra**, en una sola transacción (RPC, Parte A). |
| Descartar borrador | Borra el borrador. |
| Restablecer | Borra la publicada **y** el borrador de ese alcance: vuelve a verse el nivel siguiente. |

No hay historial: la publicada que se reemplaza no se recupera. El editor lo dice en la
confirmación. **Alumno y tutor solo ven la publicada; el borrador solo existe dentro del
editor.**

**6. Dos personas a la vez.** Guardar, publicar y descartar mandan el `actualizado_en` del
borrador que el editor cargó (`null` si no había). Si en la base ya no es ese, la operación
**no escribe** y responde conflicto. El editor dice «Otra persona cambió este borrador a
las HH:MM. Recarga para ver sus cambios.» Nunca se pisa en silencio.

**7. Capacidades** (Parte A, en `lib/auth/capacidades.ts` y `permisos.ts`):

| Capacidad | Roles | Para qué |
|---|---|---|
| `plantilla.editar` | `directivo`, `administracion` | Plantilla del plantel de las cuatro vistas y la de **cualquier** materia |
| `plantilla.editar_materia` | `maestro`, `directivo`, `administracion` | Puerta de las actions de alcance `materia`. Con `maestro` exige además ser el **dueño activo** de esa `grupo_materia_id` |

La regla completa va en el puro: `autorizarEdicionPlantilla({ rol, alcance, esDuenoActivo })`.
Usa `puede()` de `lib/auth/permisos.ts`; no repite la matriz.

**8. Quién editó**: `editado_por` = `PROFESORES.ID` de la sesión (`sesion.profesorId`), igual
que `boletas_activacion.activada_por`. **Nunca llega del cliente.** Sin `profesorId` en
la sesión, la action responde error y no escribe.

**9. Dónde se abre el editor.**

- En las cuatro vistas, botón **«Editar plantilla»** arriba a la derecha, **solo si** la
  respuesta del servidor trae `puedeEditarPlantilla: true` (regla 4 de PROMPT-3: la UI
  gobierna con la misma `puede()` que el servidor). Abre el editor a pantalla completa con
  los **mismos datos** que la vista estaba mostrando, como vista previa.
- En `calificaciones`, directivo y Administración eligen dentro del editor el alcance:
  «Toda la escuela» o «Solo esta materia (‹materia› · ‹grupo›)».
- El **profesor** entra por una pieza nueva: **Materias › Plantilla del alumno**
  (`"materias/plantilla": "materia-plantilla"`). Lista sus materias con dueño activo = él,
  con su estado («Sin plantilla propia», «Borrador», «Publicada»), y por cada una:
  **Diseñar** (abre el editor con los datos de ejemplo de la decisión 15) y **Copiar a mis
  otras materias**. Copiar lleva la publicada (o el borrador, si no hay publicada) **a los
  borradores** de las materias que elija entre las suyas. Si alguna ya tiene borrador, se
  pisa, y se avisa antes. Sin materias propias: «Aún no tienes materias asignadas. Tómalas
  en la app de pase de lista o pídelas al técnico.»
- El editor exige una pantalla de **1024 px o más**. En una menor, el botón abre el aviso
  «El editor de plantillas se usa en una computadora.»

**10. El editor (Parte D).**

- **Hoja**: arrastrar para mover, 8 asas para redimensionar, rejilla de 1 % siempre
  activa, flechas = 1 % y Shift+flechas = 5 %, «Traer al frente» y «Enviar atrás». Caja
  mínima de 2 % × 2 %; ninguna caja sale de la hoja (se recorta al borde).
- **Panel**: arrastrar por el asa para reordenar, botones ↑ ↓ como alternativa de teclado,
  selector de ancho (12/8/6/4) y conmutador «Computadora / Celular (375 px)» para la vista
  previa.
- **Inspector** del bloque elegido: posición (hoja) o ancho (panel), estilo y las opciones
  de su tipo. En un `texto`: área de texto + menú «Insertar campo» con el catálogo de la
  vista.
- **Lista de bloques** al lado: seleccionar, duplicar, borrar (deshabilitado en los
  obligatorios, con la razón) y **«Añadir bloque»** con el catálogo de la vista.
- **Barra**: Deshacer y Rehacer (Ctrl+Z / Ctrl+Y, 50 pasos), Guardar borrador, Publicar
  (confirmación: «Lo verán alumnos y tutores al instante. La plantilla publicada actual se
  reemplaza y no se puede recuperar.»), Descartar borrador, Restablecer (confirmación que
  dice qué se verá después: la de la escuela o la predeterminada) y Cerrar (si hay cambios
  sin guardar, confirma). Un letrero dice el estado: «Borrador guardado a las 10:42»,
  «Cambios sin guardar», «Publicada por ‹nombre› el ‹fecha›».
- Los errores de `validarPlantilla` salen junto al bloque y en la barra. **Guardar y
  Publicar quedan deshabilitados mientras haya errores.**
- **Se guarda solo al pulsar Guardar.** No hay autoguardado: cada autoguardado sería una
  petición más (FASE 11).
- **Sin dependencias nuevas**: el arrastre se hace con Pointer Events nativos
  (`pointerdown`/`pointermove`/`pointerup` con `setPointerCapture`).
- El editor se carga con `import()` dinámico **solo al pulsar el botón**: no entra en el
  bundle de quien solo mira.

**11. Tablas con contenido variable en la hoja.** La caja de una tabla es fija y el número de
materias no. Si las filas no caben, el puro calcula el tamaño de letra que cabe:
`tamanoQueCabe({ altoCaja, filas, tamanoPedido })`, con piso de 0.8 cqw. La tabla nunca
desborda su caja ni se encima con otra. En el editor, si la letra bajó, el inspector avisa:
«Con 14 materias la letra baja a 1.0».

**12. Estilos: lista cerrada.**

| Propiedad | Valores |
|---|---|
| `tamano` | `xs` `sm` `md` `lg` `xl` `2xl` (hoja: escala en `cqw`; panel: en `rem`) |
| `peso` | `normal` `semibold` `bold` `extrabold` |
| `alineacion` | `izquierda` `centro` `derecha` |
| `mayusculas`, `italica` | booleanos |
| `color`, `fondo` | **hoja**: `#rrggbb`. **Panel**: solo los tokens `texto` `atenuado` `acento` `ok` `alerta` `superficie`, que se traducen a `var(--oc-*)`. Así siguen funcionando el tema claro y el oscuro. |
| `borde` | `ninguno` `fino` `grueso` |
| `relleno` | `ninguno` `chico` `mediano` `grande` |
| `fuente` | solo hoja: `sans` (Arial) `serif` (Georgia) `mono` (Courier New) |

`estiloDeBloque(estilo, superficie)` (puro) devuelve un objeto de propiedades CSS para
`style`. **Nada de clases de Tailwind armadas en tiempo de ejecución**, porque Tailwind no
las genera, y **nada de texto del usuario dentro de `style`**.

**13. Imágenes.** Lista cerrada `IMAGENES_PLANTILLA`: las cinco decoraciones del ESTADO
ACTUAL. **No se suben imágenes** en este prompt; queda como pendiente
`plantilla-imagenes-propias` (Parte A). Se dibujan con `<img>` y `object-fit` (`contener` o
`cubrir`), igual que hoy el logo SEP (`loading="eager"`, `decoding="sync"`).

**14. Lectura sin peticiones nuevas.**

- La plantilla publicada viaja **dentro de la respuesta que cada vista ya pide**. A
  `VistaBoleta` y `VistaRegistro` (cuando `disponible`), a `VistaCalificacionesAlumno`
  (cuando trae `grupoMateriaId`) y a la respuesta `ok` de
  `actionObtenerEstadosAsistenciaAlumno` se les suman dos campos:
  `plantilla: PlantillaVista` (ya resuelta por precedencia) y `puedeEditarPlantilla: boolean`
  (`puede(sesion.rol, "plantilla.editar")`, sin consultar la base). La lectura de la
  plantilla corre en `Promise.all` con la de los datos, **nunca en serie**.
- `plantillaVigente(supabase, { vista, grupoMateriaId })` hace **una** consulta (plantel y
  materia juntas, con `.or()`), y la envuelve en `conCacheReferencia("plantillas", clave)`
  con TTL de 60 s. Una plantilla no es dato de un alumno: cumple las reglas de esa caché.
  Publicar, descartar y restablecer llaman a `invalidarCacheReferencia("plantillas")`.
- Si la tabla no existe (`PGRST205`) o la consulta falla, se usa la predeterminada y la
  vista sigue. El error no se cachea.
- El editor sí hace su propia petición, `actionAbrirEditorPlantilla`, y solo cuando se abre.

**15. Predeterminadas y datos de ejemplo.**

- `PLANTILLAS_PREDETERMINADAS` reproduce **lo que se ve hoy** en las cuatro vistas, con los
  textos actuales tomados de las constantes del puro (`TITULO_BOLETA`, `LEYENDA_BOLETA`…):
  **se importan, no se copian**. Sin ninguna fila en `plantillas_vista`, cada vista se ve
  igual que hoy. En la boleta, el encabezado de hoy se vuelve bloques sueltos: una `imagen`
  (SEPLogo) y varios `texto` con `{titulo}`, `{institucion}`, `C.C.T. {cct}` y
  `{parcial} · {duracion}`.
- `DATOS_EJEMPLO` (puro), uno por vista, con datos claramente falsos: «ALUMNO DE EJEMPLO»,
  CURP «CURP DE EJEMPLO», 8 materias con notas de 6 a 10, un mes de asistencia con todos
  los colores. Los usa el editor cuando se abre desde la pieza del profesor.
- `HojaBoleta` y `HojaRegistro` conservan su nombre y su firma, con un `plantilla?` opcional
  que por defecto es la predeterminada. `registro-parciales-panel.tsx` no se toca y sigue
  viendo la predeterminada.

**16. Límites**: hasta 40 bloques; `id` con `/^[a-z0-9-]{1,24}$/`, único en la plantilla; un
texto de hasta 600 caracteres; el JSON completo, de hasta 32 KB; `version: 1`. La base
además lo topa en 64 KB (Parte A).

**17. Orden de lectura en la hoja.** Los bloques se escriben en el DOM ordenados por
`(y, x)` (`ordenDeLectura`), no por capa. Así un lector de pantalla lee la hoja en el orden
en que se ve.

---

## EL MODELO (`lib/escolar/plantilla/plantilla-vista-puro.ts`)

```ts
type Vista = "boleta" | "registro" | "calificaciones" | "asistencia";
type Superficie = "hoja" | "panel";          // SUPERFICIE_DE_VISTA[vista]
type Alcance = "plantel" | "materia";
type EstadoPlantilla = "borrador" | "publicada";

type PlantillaVista = {
  version: 1;
  vista: Vista;
  bloques: Bloque[];                           // 1..40
};

type Bloque = {
  id: string;                                  // /^[a-z0-9-]{1,24}$/, único
  tipo: TipoBloque;                            // del catálogo de ESA vista
  caja?: { x: number; y: number; ancho: number; alto: number }; // solo hoja, en %, 0..100
  capa?: number;                               // solo hoja, 0..40
  columnas?: 12 | 8 | 6 | 4;                   // solo panel
  estilo: EstiloBloque;                        // decisión 12
  opciones: Record<string, unknown>;           // validadas por tipo (tabla de abajo)
};
```

**Catálogo de bloques.** Los comunes van en las cuatro vistas, salvo donde se indica.

| Tipo | Vistas | Opciones |
|---|---|---|
| `texto` | todas | `texto` (≤ 600, con `{campo}` del catálogo de la vista) |
| `imagen` | todas | `archivo` ∈ `IMAGENES_PLANTILLA`, `ajuste` ∈ `contener` \| `cubrir` |
| `linea` | todas | `orientacion` ∈ `horizontal` \| `vertical` (vertical solo en hoja) |
| `espacio` | panel | — |
| `datos_alumno` | boleta, registro | `campos`: lista ordenada, sin repetir, de `nombre` `numeroControl` `curp` `gradoGrupo` `carrera` (con `nombre` y `curp`); `rotulos`: texto por campo (≤ 40); `columnas` ∈ 1 \| 2 |
| `tabla_materias` | boleta | `rotuloMateria`, `rotuloCalificacion`, `mostrarPromedio`, `rotuloPromedio`, `mostrarAsistencia`, `rotuloAsistencia`, `textoSinMaterias` |
| `tabla_registro` | registro | `rotuloMateria`, `rotuloPromedio`, `mostrarPromedioGeneral`, `rotuloPromedioGeneral`, `textoSinNotas` |
| `tabla_socioemocional` | registro | `mostrarMarca` («(no promedia)») |
| `leyenda` | boleta, registro | — (texto fijo; decisión 3) |
| `actividades` · `evaluaciones` | calificaciones | `titulo`, `presentacion` ∈ `tarjetas` \| `lista` \| `tabla` |
| `resultado` | calificaciones | `titulo`, `presentacion`, `mostrarPromedio`, `mostrarFinal` |
| `promedio_calculado` | calificaciones | `titulo`, `nota` |
| `aviso_sin_notas` | calificaciones | `texto` (se ve solo cuando no hay notas) |
| `resumen` | asistencia | `titulo`, `mostrarConteos` |
| `desglose_parciales` | asistencia | `titulo`, `mostrarPorMateria` |
| `leyenda_colores` | asistencia | — (lee rótulos y colores de `calendario_mensual`) |
| `calendario_mensual` | asistencia | `colores`: token por `ColorDia` (`verde` `naranja` `rojo` `pendiente` `sin_clase`); `rotulos`: texto por `ColorDia` (≤ 24) |
| `detalle_dia` | asistencia | `titulo` |

Los rótulos de las tablas valen hasta 40 caracteres y los títulos hasta 60. Todos los
rótulos y títulos son texto plano y pueden llevar `{campo}`.

**Campos `{campo}` por vista** (`CAMPOS_DE_VISTA`). Un campo desconocido es error de
validación. `{` sin cerrar se deja tal cual.

| Vista | Campos |
|---|---|
| boleta | `titulo` `institucion` `cct` `parcial` `duracion` `nombre` `numeroControl` `curp` `gradoGrupo` `carrera` `promedioGeneral` `asistencia` |
| registro | `titulo` `institucion` `cct` `linea` `nombre` `numeroControl` `curp` `gradoGrupo` `carrera` `promedioGeneral` |
| calificaciones | `materia` `grado` `grupo` `promedio` `final` `promedioActividades` |
| asistencia | `nombreAlumno` `porcentaje` `asistencias` `faltas` `pendientes` |

**Funciones del puro** (todas sin I/O, todas en la suite):
`validarPlantilla(vista, x: unknown)` → `{ ok: true, plantilla } | { ok: false, errores: { bloqueId: string | null, mensaje: string }[] }` ·
`resolverPlantilla({ vista, materia, plantel })` → `{ plantilla, origen: "materia" | "plantel" | "predeterminada" }` ·
`interpolar(texto, datos)` → `string` ·
`estiloDeBloque(estilo, superficie)` · `tamanoQueCabe(…)` · `ordenDeLectura(bloques)` ·
`autorizarEdicionPlantilla(…)` · `datosDeCampos(vista, datos)` (de la respuesta de la vista
al mapa de campos).

---

## ARCHIVOS

### Parte B — modelo, I/O, actions

| Archivo | Qué |
|---|---|
| `lib/escolar/plantilla/plantilla-vista-puro.ts` (nuevo) | El modelo de arriba: tipos, constantes, catálogo, validación, precedencia, interpolación, estilos, autorización. |
| `lib/escolar/plantilla/plantillas-predeterminadas-puro.ts` (nuevo) | `PLANTILLAS_PREDETERMINADAS` y `DATOS_EJEMPLO` (decisión 15). Va aparte para que ningún archivo pase de `LIMITE_LINEAS`. |
| `lib/escolar/plantilla/editor-plantilla-puro.ts` (nuevo) | El reductor del editor: `reducirEditor(estado, accion)`, con `cargar`, `seleccionar`, `mover`, `redimensionar` (rejilla de 1 %, recorte al borde, mínimo 2 %), `reordenar`, `cambiarColumnas`, `anadir`, `duplicar` (id nuevo único), `quitar` (rechaza los obligatorios con la razón), `editarEstilo`, `editarOpciones`, `traerAlFrente`, `enviarAtras`, `deshacer`, `rehacer` (50 pasos). Además, `hayCambios(estado)`. |
| `lib/escolar/plantilla/plantilla-vista.ts` (nuevo, I/O) | `plantillaVigente` (decisión 14); `plantillaParaEditor` (publicada y borrador del alcance, con quién y cuándo, y la del nivel siguiente para «partir de»); `guardarBorrador` y `publicar` (llaman a las RPC `guardar_borrador_plantilla` y `publicar_plantilla` de la Parte A y traducen a conflicto el `40001` **y** el `23505`; `base` viaja como el texto que devolvió la base, **sin pasar por `new Date()`**: la base lo trunca a milisegundos para que la ida y vuelta sea exacta; publicar con cambios sin guardar es guardar y, si sale bien, publicar con el `actualizado_en` nuevo); `descartarBorrador` (`delete` con `actualizado_en = base`: 0 filas es conflicto); `restablecer`; `copiarAMaterias`; `plantillasDeMisMaterias`. Reutiliza `duenoActivo` y `listarMisMaterias` de `../catalogo/mis-materias.ts`: **exporta `duenoActivo`, no la copies**. |
| `lib/escolar/catalogo/mis-materias.ts` | Solo `export` en `duenoActivo`. |
| `lib/escolar/cache-referencia.ts` | Espacio `plantillas`, con TTL de 60 000 ms. |
| `lib/validacion/esquemas-puro.ts` | Los esquemas de entrada de las actions. Validan la forma (`vista`, `alcance`, `grupoMateriaId` uuid opcional, `base` ISO o `null`, `destinos` hasta 30 uuids). El `contenido` entra como `unknown` y lo valida `validarPlantilla`. |
| `app/actions/plantilla-vista.ts` (nuevo) | `"use server"`: `actionAbrirEditorPlantilla`, `actionGuardarBorradorPlantilla`, `actionPublicarPlantilla`, `actionDescartarBorradorPlantilla`, `actionRestablecerPlantilla`, `actionCopiarPlantillaAMaterias`, `actionPlantillasDeMisMaterias`. El orden es exigir → `leerEntrada` → autorizar (puro + `duenoActivo` si el rol es `maestro`) → delegar. Alcance `plantel`: `exigir("plantilla.editar")`. Alcance `materia`: `exigir("plantilla.editar_materia")`. Sin `.from()` (C14). |
| `scripts/test-plantilla-vista.mjs` (nuevo) | La suite (RESULTADO ESPERADO). |
| `scripts/diag-plantillas-vista.mjs` | **Ya existe (lo creó la Parte A).** Súmale una línea: cuántas plantillas guardadas **no validan** con `validarPlantilla` (importa el puro). Sigue siendo solo GET y sin nombres; actualiza su fila de `scripts/README.md`. |
| `docs/normativo/ORDEN.md` §1b | La fila de la familia nueva `plantilla/`. |
| `docs/sistema/MATRIZ-PERMISOS.md` | `npm run gen:matriz`. |

### Parte C — renderizador y las cuatro vistas

| Archivo | Qué |
|---|---|
| `app/components/plantilla-vista/render-hoja.tsx` (nuevo) | `HojaConPlantilla({ plantilla, datos, modoEdicion? })`: la hoja de hoy (`HOJA` de `boleta-vista.tsx`, que **se mueve aquí, no se copia**), con cada bloque en `position: absolute` por su caja, en `ordenDeLectura`, con `estiloDeBloque` y `tamanoQueCabe` en las tablas. |
| `app/components/plantilla-vista/render-panel.tsx` (nuevo) | `PanelConPlantilla({ plantilla, dibujar })`: rejilla de 12 columnas; `dibujar(bloque)` lo pone cada vista. |
| `app/components/plantilla-vista/bloques-documento.tsx` (nuevo) | Los bloques de hoja: `texto`, `imagen`, `linea`, `datos_alumno`, `tabla_materias`, `tabla_registro`, `tabla_socioemocional`, `leyenda`. `EncabezadoDocumento` y `DatosAlumnoDocumento` **se mueven** aquí como bloques. |
| `app/components/plantilla-vista/bloques-calificaciones.tsx` (nuevo) | Los bloques de calificaciones, sacados de la pieza `materias-calificacion` (`listaNotas` y el «Promedio calculado») con sus tres presentaciones. |
| `app/components/plantilla-vista/bloques-asistencia.tsx` (nuevo) | Resumen, desglose, leyenda, calendario mensual y detalle del día, **sacados** de `calendario-asistencia-alumno.tsx`. Son presentacionales: el estado (mes, día elegido, justificar, anular) **sigue viviendo en `CalendarioAsistenciaAlumno`** y llega por props. |
| `app/components/boleta-vista.tsx` | `HojaBoleta` y `HojaRegistro` pasan a envolver a `HojaConPlantilla` (decisión 15). `BoletaAlumnoPanel` y `RegistroParcialesAlumno` pasan `vista.plantilla`. |
| `app/components/oceano/contenido-alumno-oceano.tsx` | El detalle de `materias-calificacion` se dibuja con `PanelConPlantilla`. La lista de la izquierda no cambia. |
| `app/components/calendario-asistencia-alumno.tsx` | Debajo del encabezado, `PanelConPlantilla` con los bloques de asistencia. Debe **bajar** de 738 líneas. |
| `lib/escolar/administracion/boleta.ts` · `registro-parciales.ts` | `VistaBoleta` y `VistaRegistro` suman `plantilla` y `puedeEditarPlantilla`, leídos en `Promise.all` con los datos. |
| `app/actions/calificaciones-normalizadas.ts` · `app/actions/asistencias.ts` | Lo mismo en `VistaCalificacionesAlumno` y en la respuesta `ok` de `actionObtenerEstadosAsistenciaAlumno`. Delegan en `plantillaVigente`, sin `.from()` nuevo. |

### Parte D — editor

| Archivo | Qué |
|---|---|
| `app/components/plantilla-vista-editor/index.tsx` (nuevo) | `EditorPlantilla({ vista, alcanceInicial, grupoMateriaId?, etiquetaMateria?, datos, onCerrar })`: carga con `actionAbrirEditorPlantilla`, guarda el estado con `reducirEditor` y arma la barra, el lienzo, la lista y el inspector. |
| `…/lienzo-hoja.tsx` · `…/lienzo-panel.tsx` (nuevos) | Decisión 10. Dibujan con `HojaConPlantilla` / `PanelConPlantilla` en `modoEdicion` (marcos, asas, guías). |
| `…/inspector.tsx` · `…/lista-bloques.tsx` · `…/barra-editor.tsx` (nuevos) | Decisión 10. |
| `app/components/plantilla-vista/boton-editar-plantilla.tsx` (nuevo) | El botón, la comprobación de 1024 px y el `import()` dinámico del editor. |
| `app/components/boleta-vista.tsx` · `contenido-alumno-oceano.tsx` · `calendario-asistencia-alumno.tsx` | El botón, solo con `puedeEditarPlantilla`. |
| `app/components/plantillas-materias-panel.tsx` (nuevo) | La pieza del profesor (decisión 9). |
| `lib/navegacion/contenido-docente.ts` · `mapa-navegacion.ts` · `app/components/oceano/contenido-docente-oceano.tsx` | `"materias/plantilla": "materia-plantilla"`, rótulo «Plantilla del alumno». |
| `ESTADO-ACTUAL.md` | Una línea: plantillas de vista editables (cuatro vistas, borrador y publicada). |

## MEDICIÓN

1. **Precondición (Parte B).** `plantilla.editar` y `plantilla.editar_materia` están en
   `lib/auth/capacidades.ts`, y `GET /rest/v1/plantillas_vista?select=id&limit=1` responde
   200. Si no, **para**.
2. Corre `npm run test:ci` **antes de tocar nada** y pega el resultado. Así una roja previa
   no se confunde con el cambio.
3. **Parte B.** Corre `node scripts/diag-plantillas-vista.mjs` y pega la salida. Debe dar:
   **0 filas** · 0 claves repetidas · **16 materias con dueño activo**. Después de sumarle la
   línea de las que no validan, vuelve a correrlo: **0 que no validan**.
4. **Parte C, antes de tocar las vistas.** Anota, por vista, los textos que se ven hoy, en
   orden (títulos, rótulos de tablas, avisos, leyenda). La suite fija que la predeterminada
   produce **exactamente esos textos en ese orden**. La comparación visual (render a HTML
   antes/después) la hace Claude en la revisión.
5. **Al terminar cada parte**: el diag otra vez, con **cifras idénticas**. **No guardes ni
   publiques plantillas contra la base**: la prueba con sesión la hace el responsable.

## RESULTADO ESPERADO

- **Sin plantillas guardadas**: las cuatro vistas se ven como hoy, para todos los roles.
  Justificar y anular siguen funcionando. `registro-parciales-panel` no cambia.
- **Directivo y Administración**: ven «Editar plantilla» en las cuatro vistas; editan,
  guardan, publican, descartan y restablecen. Lo publicado lo ven al recargar el alumno y el
  tutor (como mucho 60 s después en otra instancia, por la caché).
- **Profesor**: en «Plantilla del alumno» ve solo sus materias con dueño activo. Diseña,
  publica y copia. Su publicada manda sobre la del plantel **solo en esa materia**. No ve
  «Editar plantilla» en ninguna otra vista.
- **Alumno, tutor, técnico y Servicio Escolar**: nunca ven el botón, y cualquier action de
  edición les responde «sin permiso».
- **Bundle**: el código del editor no aparece en la carga de `/oceano` de un alumno.
- **La suite cubre como mínimo:**
  - Las cuatro predeterminadas validan, tienen sus obligatorios y dan los textos del paso 4.
  - Un bloque de otra vista (`tabla_materias` en asistencia) → error.
  - Borrar un obligatorio → error, y `reducirEditor` lo rechaza con la razón.
  - `datos_alumno` sin `curp` → error. `leyenda` con texto, color o tamaño `xs` → error.
  - `{curp}` en boleta interpola; `{ciclo}` → error que nombra el campo; `{nombre` sin
    cerrar → queda tal cual; `<b>hola</b>` sale como texto literal.
  - Hoja: `color: "red"` o `"#fff"` → error; `"#1a2b3c"` vale. Panel: un hex → error;
    `acento` vale.
  - Caja con `x + ancho > 100` → error; `ancho: 1` → error; `columnas: 5` en panel → error;
    `caja` en panel → error.
  - 41 bloques → error; un JSON de 33 KB → error; ids repetidos → error; `version: 2` →
    error; `imagen` con `"https://…"` → error.
  - `resolverPlantilla`: materia > plantel > predeterminada; una de materia que no valida →
    la del plantel; una de materia en `boleta` → se ignora.
  - `tamanoQueCabe`: 10 filas conservan el tamaño pedido; 30 lo bajan; nunca de 0.8 cqw.
  - `autorizarEdicionPlantilla`: maestro dueño + materia ✓; maestro no dueño ✗; maestro +
    plantel ✗; directivo y Administración + materia ajena ✓; Administración + plantel ✓;
    alumno, tutor, técnico y Servicio Escolar ✗ en todo.
  - Reductor: mover encaja en la rejilla y no sale de la hoja; deshacer y rehacer; el paso
    51 descarta el más viejo; duplicar da id nuevo; `hayCambios` vuelve a `false` tras
    `cargar`.
  - `ordenDeLectura` ordena por `(y, x)`.

## REGLAS / SEGURIDAD / RENDIMIENTO

- **Nunca `dangerouslySetInnerHTML`.** El texto del usuario se dibuja como texto de React.
  `style` sale solo de `estiloDeBloque`.
- **El servidor vuelve a validar** al guardar, al publicar y al copiar. El editor valida
  como cortesía (filosofía §7). El cliente nunca manda `editado_por` ni decide si puede.
- Un profesor no puede tocar la plantilla de una materia ajena ni pasando otro
  `grupoMateriaId`. Lo decide `duenoActivo` en el servidor, en cada action.
- **Alumno y tutor: 0 peticiones nuevas.** Lectura: 1 consulta cacheada por vista, en
  paralelo con los datos.
- Ningún log imprime CURPs, nombres, notas ni el contenido de una plantilla.
- La boleta y el registro siguen siendo **solo pantalla**.
- Ningún archivo pasa de `LIMITE_LINEAS` (C9). `calendario-asistencia-alumno.tsx` y
  `contenido-alumno-oceano.tsx` deben **bajar**.
- `npm run lint` sin avisos nuevos. Las asas del lienzo tienen `aria-label` y se pueden
  usar con el teclado (decisión 10).

## ALCANCE

**SÍ:** lo de las tablas de ARCHIVOS, cada parte en su commit.
**NO:**
- `supabase/` y `lib/auth/`: son de la Parte A.
- **Los datos**: `armarBoleta`, `registro-parciales-puro`, cómo se calculan calificaciones y
  asistencia, la activación de boletas, `calificaciones` y `asistencia_alumnos`.
- El asistente de columnas del profesor (`materia-mapeo-columnas.tsx`), su vista previa y
  `MateriaCalificacionesAlumno` (legado).
- La lista de materias, el selector de parcial de la boleta, el encabezado del calendario,
  «Datos crudos» y `perfil-registro-calificaciones`.
- `registro-parciales-panel.tsx`.
- Subir imágenes, imprimir o exportar a PDF.
- Los manuales de `things/`.
- Dependencias nuevas en `package.json`.

## VALIDACIÓN

```bash
node scripts/test-plantilla-vista.mjs
node scripts/test-boleta.mjs
node scripts/test-registro-parciales.mjs
node scripts/test-rediseno-oceano.mjs
node scripts/test-permisos.mjs
node scripts/test-orden.mjs
npm run test:ci
```

## INFORME

En `docs/historial/informes/INFORME-PROMPT-AG.md`, una sección por parte, con las 7
secciones de `ORDEN.md` §6.10:
- qué se hizo;
- quién lo ejecutó y qué pudo y no pudo hacer;
- cómo se ejecutó y se midió (antes → después);
- qué normas respetó (CONTRATO §2);
- el veredicto frente a la filosofía y la arquitectura;
- las desviaciones y decisiones propias;
- lo no verificado. Como mínimo: ninguna plantilla guardada ni publicada contra la base,
  ninguna sesión de directivo, Administración, profesor, alumno ni tutor, y ninguna prueba
  del editor con ratón real.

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

---

## NOTAS DE CLAUDE PARA LA PARTE A (no son para Cline)

**`supabase/crear-plantillas-vista.sql`**: aditivo, idempotente y con fecha.

- Tabla `plantillas_vista`: `id uuid pk` · `vista text` (CHECK con las cuatro) · `alcance
  text` (CHECK `plantel | materia`) · `grupo_materia_id uuid` con FK a `grupo_materias(id)
  on delete cascade` · `estado text` (CHECK `borrador | publicada`) · `contenido jsonb not
  null` (CHECK `jsonb_typeof = 'object'` y `pg_column_size(contenido) <= 65536`) ·
  `version_esquema smallint default 1` · `editado_por bigint not null` (`PROFESORES.ID`,
  sin FK, como `boletas_activacion`) · `actualizado_en timestamptz default now()`.
- CHECK de coherencia: `plantel` ⇒ `grupo_materia_id is null`; `materia` ⇒ no nulo **y**
  `vista = 'calificaciones'`.
- Columna generada `clave text generated always as (vista || ':' || alcance || ':' ||
  coalesce(grupo_materia_id::text, '-')) stored`, con `unique (clave, estado)`. Es la regla
  «dos como máximo» escrita en la base.
- Índice por `grupo_materia_id` (lo pide la lectura con `.or()` y el `on delete cascade`).
- RLS activada **sin políticas** (C20), como manda ORDEN §5 desde `rls-cerrar-anon`.
- `guardar_borrador_plantilla(p_vista, p_alcance, p_grupo_materia uuid, p_contenido jsonb,
  p_base timestamptz, p_por bigint) returns timestamptz`: bloquea la fila del borrador de esa
  clave (`for update`). Si su `actualizado_en` es distinto de `p_base` (`is distinct from`,
  que cubre que exista y no se esperaba, o al revés), lanza `40001`. Si no, inserta o
  actualiza y devuelve el `actualizado_en` nuevo. Si dos editores crean el primer borrador
  a la vez, el segundo choca con `unique (clave, estado)` (`23505`): el I/O de la Parte B
  lo traduce también a conflicto.
- `publicar_plantilla(p_vista, p_alcance, p_grupo_materia, p_base, p_por) returns
  timestamptz`: exige borrador con `actualizado_en = p_base` (si no, `40001`), inserta o
  reemplaza la publicada con su contenido y **borra el borrador**, en la misma transacción.
- Las dos: `revoke execute … from public, anon, authenticated` y `grant execute … to
  service_role`.

**Además en la Parte A**: `TABLA_PLANTILLAS_VISTA` en `lib/escolar/tables.ts` y en
`lib/escolar/materia/tablas-sistema.ts` (C15); las dos capacidades en `capacidades.ts` y en
`permisos.ts` (decisión 7), con su caso en `test-permisos.mjs`; `npm run gen:matriz`; en
`docs/sistema/pendientes.json`, `sql-plantillas-vista` (su diag es el de la Parte B),
`plantillas-nuevo-ciclo` y `plantilla-imagenes-propias`, regenerando `gen-rumbo` **en el
mismo paso**. El SQL lo aplica la persona en el SQL Editor (o Claude con `apply_migration`
solo si lo pide expresamente). Después se verifica con `select` de solo lectura: tabla,
CHECK, `unique (clave, estado)` y las dos funciones con sus `grant`.

---

## EJECUCIÓN Y RETROALIMENTACIÓN (2026-12-11)

**Parte A, ejecutada por Claude** a pedido del responsable («Sí, ejecútala»), en la rama
`prompt-ag-plantillas-vista`. Informe: `docs/historial/informes/INFORME-PROMPT-AG.md`.

Correcciones que la ejecución le hizo a este prompt (ya aplicadas arriba):

1. **El diagnóstico nace en la Parte A, no en la B.** Los tres pendientes nuevos citan
   `scripts/diag-plantillas-vista.mjs` en su `verificar`, y `verificar-docs` marca una ruta
   que no existe. Mismo criterio que el PROMPT AE («esquema, capacidades y diagnóstico»). A
   la Parte B le queda sumarle el conteo de las que no validan, que necesita el puro.
2. **Las RPC no son `security definer`.** Las llama solo `service_role`, que ya puede
   escribir en la tabla, así que no hace falta elevar permisos. Es el molde de
   `cargar_registro_parciales` (PROMPT AD). El `revoke`/`grant` se queda igual.
3. **`actualizado_en` se trunca a milisegundos** en la base (columna y RPC). Sin eso, el
   control de dos editores fallaría siempre, porque un `Date` de JavaScript pierde los
   microsegundos. El I/O de la Parte B lo devuelve tal cual (fila de `plantilla-vista.ts`).
4. **El `23505` también es conflicto.** Si dos personas crean el primer borrador a la vez,
   `for update` no tiene fila que bloquear y el segundo choca con la UNIQUE.
5. **La §4 de `MATRIZ-PERMISOS.md` se edita a mano** (dos filas nuevas que `test-permisos`
   ya compara con el código). La §5 la genera `gen:matriz` desde las actions: las dos
   capacidades entrarán cuando la Parte B cree las suyas. Hasta entonces, la auditoría las
   avisa con «--», sin fallar.
