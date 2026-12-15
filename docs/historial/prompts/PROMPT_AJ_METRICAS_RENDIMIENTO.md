# PROMPT AJ — Que el rendimiento ganado no se pierda en silencio

> Redactado por Claude el 2026-12-15, a pedido del responsable («Sí, escríbelo»), al comparar `bot-perps`
> con la web: de aquel proyecto se trae el patrón `metricas.json` + `mediciones/` + verificador con
> trinquete. No hace falta leer `bot-perps`: todo lo necesario está aquí.
> Implementa: **Cline** (`node scripts/diag-peso-cambio.mjs` → 0/14). Revisa: Claude.

## 1. OBJETIVO

Que lo ganado en FASE 11, Y, Z y Z-bis tenga **umbrales que una máquina compare**. Si un cambio vuelve a subir la
sesión de alumno de ~29 a 55 peticiones a Supabase, la próxima medición guardada debe poner `npm run test:ci`
en rojo, sin que nadie tenga que acordarse de releer un informe.

## 2. CONTEXTO (presupuesto acotado: no leer nada más)

Generado con `node scripts/gen-contexto.mjs --tarea=crear --tarea=rendimiento scripts docs/sistema package.json .github/workflows/verificacion.yml ESTADO-ACTUAL.md`:

- **Cualquier cambio** → `AGENTS.md` · `ESTADO-ACTUAL.md` · `RUMBO.md` · `docs/normativo/REGLAS_NO_HACER.md` · `docs/normativo/INVARIANTES.md` · `docs/normativo/GLOSARIO.md`
- **Crear archivo/script** → + `docs/normativo/ORDEN.md`
- **Ejecutar cualquier script** → + `scripts/README.md` (obligatorio)
- **Rendimiento** → + `docs/historial/informes/INFORME-PROMPT-Z-CAPACIDAD-GRADUAL.md` §3b y §3c, `INFORME-PROMPT-Z-BIS-RAFAGA-LOGIN.md` (resumen)

Patrón a imitar: `scripts/verificar-estado-actual.mjs` (cabecera, `--json`, sale con 1 si falla) y
`scripts/test-gen-contexto.mjs` (prueba un script con `spawnSync`).

## 3. ESTADO ACTUAL (verificado el 2026-12-15: no re-investigar)

- Las cifras viven solo en prosa: `docs/sistema/metricas.json` y `docs/sistema/mediciones/` no existen, y
  ningún paso de `test:ci` mira rendimiento.
- `fase11-perfil.mjs` (`LEE(red)`) y `fase11-carga.mjs` (`CARGA`, **no ejecutar desde Cline**) ya guardan su
  resultado con `--salida=x.json`:
  - perfil → `{ fecha, sujetos, runs, escenarios: { <id>: [ { paso, viajesSupabase, bytes, p50, max, resultados } ] } }`,
    donde `viajesSupabase` es el promedio por sujeto y corrida y `resultados` cuenta etiquetas (las de error empiezan por `ERROR`);
  - carga → `{ fecha, procesos, rampa, pausa, timeoutMs, niveles: [ { usuarios, sesiones, sesionesConFallo, pasosFallo, tasaFallo, lagP99MaxMs } ] }`.
    Con `lagP99MaxMs > 200` la máquina de carga fue el cuello y las cifras no valen (lo dice el propio script).
- Línea base conocida (no es una medición guardada):

| Qué | Cifra | Fuente |
|---|---|---|
| sesión de alumno (portada + login + entrada de alumno) | ~29 peticiones | informe Z §3b |
| sesión de tutor (portada + login + entrada de tutor) | ~21 peticiones | informe Z §3b |
| escalera realista (llegada en 30 s, 0–5 s entre pantallas) | 800/800 con 0 pasos fallidos | informe Z §3c |
| ráfaga (500 en 10 s, ≤ 1 s entre pantallas) | 500/500 | informe Z-bis, resumen |

- Guardianes que esto pisa:
  - `test-orden` **C10** exige una fila por script en `scripts/README.md`.
  - `test-orden` **C17** exige que `test:ci` y el workflow corran los mismos comandos.
  - `verificar-estado` compara el nº de suites (hoy **77**) y el tope de **150 líneas** de `ESTADO-ACTUAL.md`
    (hoy 149: una línea nueva obliga a compactar otra).
  - `verificar-docs` solo escanea los `.md` de `docs/sistema` y tiene `TECHO_TOKENS` para el arranque.
  - Editar `docs/sistema/pendientes.json` desfasa `RUMBO.md`: `node scripts/gen-rumbo.mjs` **en el mismo paso**.

## 4. DECISIONES TOMADAS

| # | Decisión |
|---|---|
| AJ1 | **Fuente única de umbrales: `docs/sistema/metricas.json`.** Tiene dos claves: `instrumentos` (cómo se mide) y `metricas` (qué se exige). Ningún script lo escribe: el umbral se fija a mano en esta tarea y después solo se **aprieta**. Aflojarlo lo decide la persona y queda dicho en el informe del cambio (igual que los umbrales de `test-orden`). |
| AJ2 | **Mediciones: `docs/sistema/mediciones/AAAA-MM-DD_HHMM_<instrumento>.json`**, con la fecha (UTC) de la salida medida, no la de hoy. Solo se agregan: si el nombre existe, se niega. Esquema `medicion/1`: `{ esquema, instrumento, fecha, comando, origen: { archivo, sha256 }, parametros, valores: { <id_metrica>: número }, detalle }`. `detalle` es pequeño: viajes por paso (perfil) o, por escalón, usuarios, sesiones completas, pasos fallidos y `lagP99MaxMs` (carga). No se copia la salida cruda. |
| AJ3 | **`scripts/gen-medicion.mjs --instrumento=perfil\|escalera\|rafaga --desde=<salida.json> [--escribir] [--raiz=<dir>]`** convierte una salida en una medición. Sin `--escribir` solo imprime lo que escribiría. Solo lee archivos locales: sin red y sin base. **Rechaza** (sale con 1 y no escribe) en cualquiera de estos casos: parámetros distintos de `instrumentos.<x>.exige`; falta un escenario; algún paso con resultado `ERROR…`; un escalón con `lagP99MaxMs > 200`; una escalera que termina antes de 800 sin haberse frenado por fallos (no es comparable). |
| AJ4 | **`scripts/verificar-metricas.mjs [--json] [--raiz=<dir>]`**, `LEE(fs)`, sin red (el CI no tiene credenciales). Reglas en la tabla de abajo. Sale con 1 solo si hay alguna **falla**. |
| AJ5 | **Cuatro métricas, ni una más.** Fuera quedan el p95, que es ruidoso (el escalón 300 † del informe Z dio 16 s por un minuto lento ajeno a la carga), y el peso del JS del build, que necesita su propio diagnóstico. |
| AJ6 | **Dos commits.** Parte A: herramientas, suite y guardián en `test:ci`, con los umbrales de perfil en `null`. Parte B: primera medición y umbrales. Cada commit pasa `test:ci`. |

Reglas de `verificar-metricas.mjs` (AJ4):

| Regla | Falla | Aviso |
|---|---|---|
| **M0** | `metricas.json` mal formado (`peor_si` ∈ `sube\|baja`; `tipo` ∈ `dura\|trinquete`; ids únicos; `instrumento` declarado). Una medición sin `esquema: "medicion/1"`, sin `comando`, con una clave de `valores` que no está en `metricas.json` o con un instrumento distinto del de su métrica | — |
| **Por métrica** (la última medición por nombre de archivo que trae su clave) | la cifra viola el umbral | sin medición (cita su `referencia`) · umbral `null` · un **trinquete** que mejoró más de 5 % («apriétalo») · más de `vigencia_commits` commits que tocan `lib/` o `app/` desde el commit que agregó la medición |

Notas sobre la vigencia:
- Se cuenta con `git log --diff-filter=A` y `git rev-list --count <sha>..HEAD -- lib app`. El CI ya clona con `fetch-depth: 0`.
- Si la medición todavía no está en git, cuenta 0.
- Sin git (la carpeta temporal de la suite), la vigencia se omite y el mensaje lo dice.

Contenido de `metricas.json`:

| id | instrumento | valor | peor_si | tipo | umbral | vigencia_commits |
|---|---|---|---|---|---|---|
| `peticiones_sesion_alumno` | perfil | Σ `viajesSupabase` de `portada` + `login_alumno` + `entrada_alumno`, 1 decimal | sube | trinquete | Parte B | 40 |
| `peticiones_sesion_tutor` | perfil | Σ de `portada` + `login_tutor` + `entrada_tutor` | sube | trinquete | Parte B | 40 |
| `capacidad_realista_usuarios` | escalera | mayor escalón con 0 pasos fallidos y 0 sesiones con fallo, si todos los anteriores también los tuvieron | baja | trinquete | 800 | 150 |
| `rafaga_sesiones_completas_pct` | rafaga | (sesiones − sesionesConFallo) / sesiones × 100 | baja | dura | 100 | 150 |

Cada métrica lleva además `titulo`, `unidad` y `referencia` (informe y §). Los `instrumentos`:

| id | `comando` (se copia tal cual a cada medición) | `exige` (igualdad con la salida) |
|---|---|---|
| perfil | `node scripts/fase11-perfil.mjs --sujetos=3 --runs=3 --solo=portada,login_alumno,entrada_alumno,login_tutor,entrada_tutor --sin-cloudinary --salida=<archivo>` | `sujetos: 3, runs: 3` |
| escalera | `node scripts/fase11-carga.mjs --confirmar-carga --usuarios=100,200,250,300,400,500,600,700,800 --rampa=30 --pausa=5000 --timeout=30000 --descanso=30 --salida=<archivo>` | `procesos: 8, rampa: 30, pausa: 5000, timeoutMs: 30000` |
| rafaga | `node scripts/fase11-carga.mjs --confirmar-carga --usuarios=500 --rampa=10 --pausa=1000 --timeout=30000 --salida=<archivo>` | `procesos: 8, rampa: 10, pausa: 1000, timeoutMs: 30000`, y un solo escalón de 500 |

## 5. MEDICIÓN

**Antes** (pegar la salida):
- `node scripts/test-orden.mjs` (C10 y C17 en verde)
- `npm run verificar:estado`

**Parte B.** Correr el instrumento `perfil` **dos veces**, con la salida **fuera del repo**. En PowerShell:
`--salida=$env:TEMP\perfil-aj-1.json`, y después `-2`.
- Si los dos totales difieren en más de 1 petición, dilo y usa el mayor.
- **Umbral** = el total redondeado **hacia arriba** al entero.
- **Para antes de fijarlo** si el alumno se aleja más de 3 de ~29, o el tutor más de 3 de ~21. Reporta la tabla
  por paso frente al informe Z §3b. Puede ser una regresión desde Z o una suma distinta de la sesión, y eso lo
  decide Claude.

**Después:**
- `node scripts/gen-medicion.mjs --instrumento=perfil --desde=$env:TEMP\perfil-aj-1.json --escribir`
- `npm run verificar:metricas`: las dos de perfil en `ok`; las de carga en aviso «sin medición».
- `npm run test:ci`

## 6. RESULTADO ESPERADO

- `docs/sistema/metricas.json` existe y `docs/sistema/mediciones/` tiene una medición de perfil.
- `npm run verificar:metricas` existe y es un paso de `test:ci` y del workflow, con el mismo comando (C17).
- Una medición que viola un umbral pone el CI en rojo. La suite lo demuestra sin red.
- Las métricas de carga quedan declaradas, con un pendiente para que la persona las mida.

## 7. REGLAS / SEGURIDAD / RENDIMIENTO

- **No ejecutar `fase11-carga.mjs`** (`CARGA` contra producción: solo la persona, con autorización y fuera de horario).
- **No tocar los instrumentos** (`fase11-perfil`, `fase11-carga`, `fase11-escenarios`, `fase11-entorno`): si
  cambian, las cifras dejan de ser comparables con Z.
- Ni `gen-medicion` ni `verificar-metricas` usan red, base ni `.env.local`. Ninguno escribe `metricas.json`.
- La salida del perfil trae solo cifras y nombres de paso. Aun así, la salida cruda no entra al repo.

## 8. ALCANCE

**SÍ:**
- Nuevos:
  - `docs/sistema/metricas.json` y `docs/sistema/mediciones/` (un archivo);
  - `scripts/gen-medicion.mjs`, `scripts/verificar-metricas.mjs` y `scripts/test-metricas.mjs`.
- `package.json`: `"verificar:metricas"` y su lugar en `test:ci`, después de `verificar:docs` y antes del build.
- `.github/workflows/verificacion.yml`: un paso `npm run verificar:metricas` en el mismo lugar.
- `scripts/README.md`: tres filas.
  - `gen-medicion`: «escribe `docs/sistema/mediciones/` solo con `--escribir`; nunca pisa».
  - `verificar-metricas`: `LEE(fs)`.
  - `test-metricas`: la suite.
- `docs/sistema/pendientes.json`: el pendiente `medir-carga-en-mediciones` (quién: la persona; verificar:
  `npm run verificar:metricas`), con `node scripts/gen-rumbo.mjs` en el mismo paso.
- `ESTADO-ACTUAL.md`: una línea en lo que funciona hoy, compactando otra (tope de 150), y 77 → 78 suites.
- `docs/00-INDICE.md`, fila «Optimizar rendimiento»: los umbrales vigentes están en `docs/sistema/metricas.json`;
  los informes Z y Z-bis cuentan cómo se llegó. Si eso pasa el `TECHO_TOKENS`, **no lo subas**: para y dilo.

Casos de `scripts/test-metricas.mjs` (carpetas temporales con `--raiz`, fixtures inventadas, sin red):
- **gen-medicion:**
  - suma por sesión correcta;
  - rechaza un paso con `ERROR`, un escenario que falta, `sujetos: 2` y `lagP99MaxMs: 250`;
  - capacidad: 600 si el escalón 700 tuvo un fallo;
  - rechaza una escalera que termina en 500 sin freno;
  - porcentaje de la ráfaga;
  - se niega a pisar un archivo que existe.
- **verificar-metricas:**
  - `ok`;
  - falla al pasar el umbral, en `sube` y en `baja`;
  - aviso de apretar un trinquete;
  - una `dura` que mejora no avisa;
  - aviso «sin medición» y «umbral null»;
  - falla M0 con una clave no declarada y con un instrumento cruzado;
  - gana la medición más reciente.

**NO:**
- `lib/`, `app/`, `supabase/` y los `fase11-*`.
- El panel (`gen-estado.mjs`), aunque `--json` lo deja listo.
- Umbrales de `test-orden` y `TECHO_TOKENS`.
- Métricas de p95 o de peso del build (AJ5).

## 9. VALIDACIÓN

Por parte, con la salida pegada:
- `node scripts/test-metricas.mjs`
- `node scripts/test-orden.mjs`
- `npm run verificar:metricas`
- `npm run test:ci`

## 10. INFORME

`docs/historial/informes/INFORME-PROMPT-AJ-METRICAS-RENDIMIENTO.md`, con las siete secciones de ORDEN §6:
1. qué se hizo;
2. quién lo ejecutó y qué pudo y no pudo hacer;
3. cómo se midió: las dos corridas del perfil y su diferencia, el umbral elegido y por qué;
4. normas (CONTRATO §2);
5. filosofía y arquitectura;
6. desviaciones;
7. lo no verificado (las dos métricas de carga sin medir).

## 11. CONTRATO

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

## Retroalimentación (ejecución del 2026-12-15)

Lo ejecutó Claude, no Cline, a pedido del responsable («Ejecútalo tú»). Lo que la ejecución le corrigió a este prompt:

1. **AJ6 (dos commits) no se sostenía.** La Parte A cita `docs/sistema/mediciones/` en `scripts/README.md` antes de que la carpeta exista, y `verificar-docs` falla. Se hizo un solo commit.
2. **Faltaba un módulo puro.** CONTRATO §1.2 y R6 piden que el esquema de una medición se defina una vez: `scripts/metricas-puro.mjs`, cuarto script.
3. **«valor» era prosa.** En `metricas.json` es dato: `calculo` (`suma_viajes`, `capacidad`, `pct_sesiones_completas`) y `escenarios`.
4. **El arranque iba justo** (10 492 de 10 500). Una línea más en ESTADO-ACTUAL y en el índice lo pasó a 10 568. Se recortó lo propio hasta 10 488 sin tocar el techo.

Resultado: `docs/historial/informes/INFORME-PROMPT-AJ-METRICAS-RENDIMIENTO.md`.
