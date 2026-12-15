# INFORME — PROMPT AJ: que el rendimiento ganado no se pierda en silencio

> 2026-12-15 · Prompt: `docs/historial/prompts/PROMPT_AJ_METRICAS_RENDIMIENTO.md` · Rama `prompt-aj-metricas-rendimiento`, un commit.
> Ejecutado por Claude a pedido del responsable («Ejecútalo tú»). El patrón se trajo de `bot-perps`.

## Resumen

Lo ganado en FASE 11, Y, Z y Z-bis ya tiene umbrales que una máquina compara. `npm run verificar:metricas`
corre en `test:ci` y en el workflow, y falla si la última medición guardada viola su umbral. La primera
medición da **30,7 peticiones por sesión de alumno y 22,3 por sesión de tutor**, iguales en dos corridas.
Con eso los umbrales quedan en **31** y **23**. Las dos métricas de carga quedan declaradas, sin medir: su
medición la hace la persona (pendiente `medir-carga-en-mediciones`).

## 1 · Qué se hizo

| Archivo | Qué |
|---|---|
| `docs/sistema/metricas.json` (nuevo) | Fuente única. `instrumentos` (perfil, escalera, ráfaga) con su comando exacto, lo que exigen y sus escalones. `metricas`: 4 métricas con tipo, umbral, cálculo, vigencia y referencia. Ningún script lo escribe |
| `docs/sistema/mediciones/2026-12-15_2018_perfil.json` (nuevo) | Primera medición `medicion/1`: comando, origen (nombre y sha256 de la salida), parámetros, valores y viajes por paso |
| `scripts/metricas-puro.mjs` (nuevo) | La lógica sin I/O: valida `metricas.json` y las mediciones, convierte una salida en medición y juzga cada métrica frente a su umbral |
| `scripts/gen-medicion.mjs` (nuevo) | Salida de `fase11-perfil` / `fase11-carga` → medición. Sin `--escribir` no escribe. Nunca pisa un archivo. Rechaza lo no comparable |
| `scripts/verificar-metricas.mjs` (nuevo) | `LEE(fs)` + `git log`. M0, dura, trinquete (avisa si conviene apretar), sin medición, umbral `null` y vigencia. `--json`, `--raiz` |
| `scripts/test-metricas.mjs` (nuevo) | 34 casos: el módulo importado y los dos scripts con `--raiz` en una carpeta temporal |
| `package.json` · `.github/workflows/verificacion.yml` | `verificar:metricas` en `test:ci` y en el workflow, después de `verificar:docs` (C17 en verde) |
| `scripts/README.md` | 4 filas (C10 en verde). «Los dos» → «Todos» en los verificadores de documentación |
| `docs/sistema/pendientes.json` · `RUMBO.md` | Pendiente `medir-carga-en-mediciones`. RUMBO regenerado en el mismo paso |
| `ESTADO-ACTUAL.md` · `docs/00-INDICE.md` | 78 suites. El párrafo del CI nombra el rendimiento. La fila «Optimizar rendimiento» cita `metricas.json` |

Métricas:

| id | tipo | umbral | hoy |
|---|---|---:|---|
| `peticiones_sesion_alumno` | trinquete, peor si sube | 31 | 30,7 |
| `peticiones_sesion_tutor` | trinquete, peor si sube | 23 | 22,3 |
| `capacidad_realista_usuarios` | trinquete, peor si baja | 800 | sin medición (800/800 el 2026-10-25) |
| `rafaga_sesiones_completas_pct` | dura, peor si baja | 100 | sin medición (500/500 el 2026-10-25) |

## 2 · Quién lo ejecutó y qué pudo y no pudo hacer

Un solo agente, Claude, redactó, implementó y revisó. No hubo auditor independiente, así que la auditoría
de la §4 es la del propio implementador.

| Pudo | No pudo o no debía |
|---|---|
| Correr `fase11-perfil.mjs` (`LEE(red)`) dos veces contra producción, solo lecturas | Correr `fase11-carga.mjs`: es `CARGA` contra producción y la corre solo la persona, con autorización y fuera de horario |
| Fijar los umbrales de perfil con la medición | Fijar con medición los de carga: quedan con la cifra de los informes como umbral y en aviso «sin medición» |

## 3 · Cómo se ejecutó y se midió

**Antes:**

| Guardián | Resultado |
|---|---|
| `test-orden` | 20 reglas en orden (C10 19/19, C17 0) |
| `verificar:estado` | 77 suites, 149 líneas |
| Arranque de `verificar-docs` | 10 492 tokens (techo 10 500) |

**Perfil:** `fase11-perfil.mjs --sujetos=3 --runs=3 --solo=portada,login_alumno,entrada_alumno,login_tutor,entrada_tutor --sin-cloudinary`,
dos corridas seguidas (20:18 y 20:19 UTC, ~37 s cada una). Las dos dan exactamente lo mismo, así que el
ruido entre corridas es 0. Umbral = el total redondeado hacia arriba.

| Paso | Informe Z §3b | Hoy |
|---|---:|---:|
| portada | ~0 (1,3 en frío) | 1,3 |
| login | 4 | **1** (RPC `candidatos_login`, Z-bis) |
| alumno · perfil | 2 | 2 |
| alumno · calificaciones (lista + materia) | — | 2 + 5 |
| alumno · boleta | 9,3 | **10,3** |
| alumno · asistencia | 5 | **7** |
| alumno · reportes / justificantes | 1 / 1 | 1 / 1 |
| tutor · perfil del hijo | 3 | 3 |
| tutor · boleta | 8,3 | **12** |
| **sesión de alumno** | **~29** | **30,7** |
| **sesión de tutor** | **~21** | **22,3** |

**Hallazgo.** El total se parece al de la Z, pero por dentro cambió:
- El login bajó 3 peticiones.
- La boleta y la asistencia subieron:
  - Cada una hace una consulta a `excels_vista`, tabla que nació hoy con el PROMPT AH (`342c7d8`).
    Eso explica el +1 de la boleta del alumno y uno de los +2 de su asistencia.
  - La boleta del tutor pasó de 8,3 a 12. De esos +3,7, `excels_vista` explica 1 y el resto no está atribuido.
  - `boletas_activacion` es anterior a la Z (`e56482e`, PROMPT X): no es deriva.

Esa deriva entró sin que nada la viera, y es justo lo que este guardián vigilará desde ahora. El umbral
congela lo de hoy. Bajar la boleta es trabajo aparte.

**Después:**

| Comprobación | Resultado |
|---|---|
| `test-metricas` | 34/34 |
| `test-orden` | 20 reglas en orden |
| `test-gen-contexto` | 133/133 |
| `verificar:estado` | 78 suites, 149 líneas |
| Arranque de `verificar-docs` | **10 488 tokens**, 4 menos que antes |
| `verificar:metricas` | en orden, con 2 avisos (las de carga) |
| `npm run test:ci` | EXIT 0: 78/78 suites y build |

Los 2 avisos del lint (`app/actions/roster.ts`, `scripts/gen-panel.mjs`) ya existían.

## 4 · Qué normas respetó (CONTRATO §2)

| Punto | Cumple |
|---|---|
| Alcance | Sí, salvo `metricas-puro.mjs`, que se agregó (ver §6) |
| Lógica en módulo puro | Sí: `metricas-puro.mjs` no lee archivos, red ni reloj. Los dos scripts solo hacen I/O |
| Aditivo, sin legacy tocado ni migración | Sí. Ni `lib/`, ni `app/`, ni `supabase/`, ni los `fase11-*` |
| Sin fuente paralela (R6) | Sí: el esquema de una medición se define una vez y lo usan el escritor y el juez |
| Medición antes y después | Sí (§3) |
| `_peligrosos/` y `_archivo/` | No se ejecutó nada de ahí |
| `pendientes.json` → `gen-rumbo` en el mismo paso | Sí |
| Umbrales de `test-orden` y `TECHO_TOKENS` | Intactos. El arranque se pasó a 10 568 en el primer intento y se recortó el texto propio, no el techo |

## 5 · ¿Sigue la filosofía y la arquitectura?

| Principio | Veredicto |
|---|---|
| Medir antes de modificar | Es justo lo que institucionaliza: una cifra sin medición guardada sale como aviso |
| Una fuente de verdad (R6) | `metricas.json` para los umbrales, `mediciones/` para las cifras y `metricas-puro.mjs` para el esquema |
| Comparar contra la realidad y fallar si divergen | Mismo patrón que `verificar-estado` y `gen-* --check` |
| Trinquete, no regla que bloquea desde el día uno | Las métricas sin medir avisan y no fallan. Los trinquetes piden apretarse al mejorar |
| El CI solo lee | `verificar-metricas` no usa red. Medir sigue siendo manual y con el instrumento declarado |

**Veredicto:** encaja.

## 6 · Desviaciones y decisiones propias

1. **Un commit, no dos (AJ6).** La Parte A sola habría dejado `verificar-docs` en rojo: el README cita
   `docs/sistema/mediciones/`, que no existe hasta la primera medición. Torcer el texto para esquivar al guardián
   era peor que juntar las partes.
2. **Un cuarto script, `metricas-puro.mjs`.** El prompt nombraba tres. El CONTRATO §1.2 pide la decisión en un
   módulo puro, y escritor y juez necesitan el mismo esquema.
3. **El cálculo es dato.** `metricas.json` lleva `calculo` y `escenarios` por métrica, en vez de dejar la suma
   escrita en el código.
4. **ESTADO-ACTUAL.** La línea nueva se fusionó con el párrafo de `verificar-docs`, para no pasar el techo de
   arranque ni las 150 líneas.

## 7 · Lo no verificado o pendiente

- **Escalera y ráfaga** sin medición (pendiente `medir-carga-en-mediciones`, la persona).
- **La vigencia por git** se probó en la suite sin git, donde se omite, y en el repo con la medición sin
  commit, donde cuenta 0. Que cuente bien tras varios commits se verá con el uso.
- **La deriva de la boleta y la asistencia** (§3) queda sin atacar. Es candidata a un prompt propio.
- `gen-estado.mjs` (el panel) no lee todavía `verificar-metricas --json`.
- Sin push: la rama queda local.
