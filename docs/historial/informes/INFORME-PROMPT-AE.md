# INFORME — PROMPT AE: pase de lista con QR

Prompt: `docs/historial/prompts/PROMPT_AE_PASE_DE_LISTA_QR.md`. Ejecutado el 2026-11-27 en la rama
`prompt-ae-pase-lista`, **sin push**.

## 1. Qué se hizo

| Parte | Commit | Qué quedó |
|---|---|---|
| A | `db2e572` | `crear-pase-lista-qr.sql` **aplicado y verificado**: `alumno_credenciales`, `asistencia_bloques`, `alumno_fuera_de_escuela`, `asignacion_solicitudes`, columna `origen` en `asistencia_alumnos`/`clases_impartidas`, RPC `asegurar_credenciales_alumnos`, `regenerar_credencial_alumno`, `registrar_pase_lista`. Seis capacidades nuevas. `diag-pase-lista-qr.mjs`. |
| B | `1f89e69` | Credencial QR: clave `C23-XXXXXXXXD` (Luhn mod 32), Perfil › Credencial (alumno y tutor) con PNG e impresión a tamaño real, Regenerar en el expediente de Administración. |
| C | `5156065` | Mis materias (tomar sin dueño / soltar / pedir cambio), solicitudes en Técnico › Asignaciones, «fuera de escuela» en Datos personales, faltas justificables hasta el `fecha_fin` de su parcial. |
| D | `c4ce38f` | Paquete del día (sin CURPs), subida por bloque en una transacción, conflicto Excel↔QR en las dos direcciones, fuente «Faltas» en Notificaciones. |
| E1 | (ver git log) | `/pase-lista.webmanifest`, `sw-pase-lista.js` acotado a `/pase-lista` con salida `?sw=off`, íconos, `proxy.ts`, metadatos iOS, login que vuelve a la app. |
| E2 | (ver git log) | `/pase-lista`: Pasar lista (multi-QR con recuadro y nombre animado), Pendientes (cola sin red), Justificantes, Mis materias. |

## 2. Quién lo ejecutó y qué pudo / no pudo hacer

| Agente | Pudo | No pudo |
|---|---|---|
| Claude (implementador, todas las partes, a petición de la persona) | Escribir y aplicar el SQL (autorizado en el chat), probar cada I/O contra la base con el alumno de prueba, probar la RPC dentro de una transacción con `rollback`, decodificar 5 QR en un cuadro con `zxing-wasm`, ver la app en el navegador (login, manifest, worker, `.wasm`). | Entrar con una sesión de profesor (no hay credencial de prueba en el repo), probar la cámara y la instalación en un teléfono real, subir un pase de lista real (ninguna materia tiene dueño todavía). |
| Auditor independiente | — | No hubo: un solo agente. La auditoría fue el CI completo por parte + la revisión contra CONTRATO §2 de abajo. |

## 3. Cómo se ejecutó y midió

`node scripts/diag-pase-lista-qr.mjs`, antes → después:

| Medida | Antes | Después |
|---|---|---|
| Tablas del PROMPT AE | 4 × 404 | 4 × OK (RLS activa, 0 políticas; funciones sin `execute` para anon) |
| Credenciales activas / inscritos | — / 367 | 367 / 367 (1 revocada: la regeneración de prueba) |
| `asistencia_alumnos` por origen | sin columna | qr 0 · excel 0 · legado 444 |
| Paquete del día (367 alumnos) | — | 57.5 KB, 3.3 s la primera vez (crea credenciales); límite pedido 300 KB |
| Lectura multi-QR | — | 5 de 5 en un cuadro 1280×720, con rotaciones, 215 ms (incluye cargar el wasm) |
| Suites | 69 | 73 (`test-credencial-qr` 31, `test-mis-materias` 21, `test-pase-lista` 52, `test-sesion-escaneo` 24; `test-justificacion-circuito` +9, `test-permisos` +9, `test-rediseno-oceano` +8) |

`npm run test:ci` en verde al cerrar cada parte.

## 4. Normas respetadas (CONTRATO §2)

- **Capas**: cada decisión en un `-puro.ts` con suite; actions solo `exigir` → validar → delegar; ninguna action llama a `.from()` (C8).
- **Datos**: aditivo (`IF NOT EXISTS`, columnas nullable); tablas nuevas clasificadas (C15); `onConflict` contra únicas declaradas; RPC con `revoke … anon` (C20).
- **Identidad**: profesor por `PROFESORES.ID` de la sesión; alumno→grupo por `inscripciones_alumno`; ciclo por `periodos.id` (se agregó `periodoId` a la oferta para no filtrar por nombre, R5); materia por `grupo_materia_id`.
- **Sin camino paralelo**: tomar materia usa `crearAsignacion` (`reemplazar: false`); el resumen QR escribe en las mismas `asistencia_alumnos`/`clases_impartidas`; justificantes de la app usan las actions del portal.
- **Única escritura destructiva**: borrar `asistencia_bloques` de los días que un Excel reemplaza (autorizada en el prompt).

## 5. ¿Sigue la filosofía y la arquitectura?

| Principio | Veredicto |
|---|---|
| §3/§4 fuente oficial, sin segunda fuente | Sí: bloques = detalle; resumen en las tablas de siempre |
| §6 dato fijo no es etiqueta | Sí: «fuera de escuela» tiene tabla propia |
| §7 ocultar no es autorizar | Sí: cada action exige su capacidad; los botones usan los flags del servidor |
| §11 sin 1×N | Sí: paquete con consultas fijas en lotes de 150; subida = 1 RPC |
| §12 validar antes de escribir | Sí: día, dueño, claves y conflicto antes de la RPC |

Veredicto: **cumple**, con las desviaciones de abajo.

## 6. Desviaciones y decisiones propias

1. **Solicitud al técnico por tabla, no por mensaje interno**: la mensajería está apagada desde 2026-11-12 (`mensajeria-apagada`).
2. **Dos actions para la credencial** (familia / gestión): el inventario de permisos no admite una action con dos capacidades.
3. **Justificantes de la app sin caché**: la lista trae la CURP del alumno y el teléfono no guarda CURPs (decisión 10 gana a la 15).
4. **Scope `/pase-lista`, no `/pase-lista/`**: con la barra final, `start_url` quedaría fuera del scope.
5. **Login con `volver`** (lista blanca de un destino y solo para `asistencia.pase_qr`), para que la app instalada no salga al portal al entrar.
6. **Modo «Faltas»** nuevo en Notificaciones (alumno y expediente).
7. El técnico tiene `credencial.gestionar` pero la UI de regenerar solo está en el expediente de Administración.
8. **Efecto inmediato del plazo**: el parcial 2 cerró el 2026-11-06, así que desde hoy sus faltas ya no se pueden justificar.
9. Al reemplazar un Excel con QR, las filas de Excel de alumnos que ya no están inscritos se quedan (no se borra nada fuera del grupo).
10. Al probar se generaron las 367 credenciales (lo mismo que hará la app al abrirse) y quedó una marca «fuera de escuela» ya levantada del alumno de prueba.

## 7. Lo no verificado

- Cámara, instalación y modo sin red **en teléfonos reales** (Android e iPhone): pendiente `probar-pase-lista-con-sesion`.
- Flujo completo con sesión de profesor: login → tomar materia → escanear → subir → ver en el calendario del tutor.
- La pantalla de la credencial y de Notificaciones con sesión (se verificó el I/O, no el render con datos).
- Si el `.wasm` copiado a `public/pase-lista-app/` sigue a la versión de `zxing-wasm` tras un `npm update` (hoy 3.1.8): hay que volver a copiarlo.
