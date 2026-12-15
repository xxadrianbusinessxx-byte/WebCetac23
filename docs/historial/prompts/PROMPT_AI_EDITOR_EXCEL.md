# PROMPT AI — Editar el Excel dentro del navegador

> Redactado y ejecutado el 2026-12-15 por Claude, a pedido del responsable («Lo hago yo y subo a main»).
> Informe: `docs/historial/informes/INFORME-PROMPT-AI-EDITOR-EXCEL.md`. Sigue al PROMPT AH (subir y
> bajar el .xlsx), que se queda igual.

## Por qué

Tras el PROMPT AH el responsable pidió: «la idea es poder editar el excel dentro del navegador, esta
bien poder visualizarlo pero poder editar las celdas como en excel». Con AskUserQuestion eligió:

| Pregunta | Respuesta |
|---|---|
| ¿Qué hace «Guardar»? | **Solo guardar el Excel** (sin cargar datos ni publicar) |
| ¿Qué editor? | **Hoja de cálculo completa** (librería tipo Excel) |
| ¿Qué Excel? | Calificaciones de la materia, asistencia de la materia, plantillas de la escuela y libro de SISEMS |
| ¿Quién? | Claude lo implementa y lo sube a `main` |

## Decisiones

1. **Univer** (`@univerjs/presets` + `@univerjs/preset-sheets-core` 1.6.3, Apache-2.0, React 19,
   locale `es-ES`). Fortune-sheet quedó fuera: sin mantenimiento desde 2025. Univer no lee ni escribe
   .xlsx en su versión libre: esa conversión la hace el servidor con ExcelJS.
2. **El archivo original manda.** Abrir: el servidor convierte el .xlsx al JSON de Univer. Guardar: el
   navegador manda el JSON (gzip) y el servidor escribe sobre el ARCHIVO ORIGINAL **solo lo que cambió**
   (valor, fórmula y su resultado, formato, combinadas, medidas, hojas). Lo que Univer no conoce
   (imágenes, validaciones, texto enriquecido de celdas no tocadas) se queda.
3. **Univer solo en el navegador y solo cuando se abre**: `editor-excel-univer.tsx` es el único que lo
   importa, cargado con `next/dynamic` sin SSR.
4. **«Guardar» solo guarda.** Plantilla → BORRADOR de su nivel (`subirPlantilla`, mismas validaciones).
   Calificaciones y asistencia → copia de trabajo del profesor (por materia y parcial). Libro de SISEMS
   → copia de trabajo del ciclo. Cargar o publicar siguen siendo los pasos de siempre (bajar la copia y
   subirla).
5. **Sin SQL.** Las copias de trabajo son archivos de `excels-vista` bajo `trabajo/`; el servidor entra
   con la llave de servicio.
6. **Mismas capacidades** que la descarga o carga de cada cosa; el profesor sale de la sesión.
7. **Lo del navegador es dato ajeno**: `sanearLibroU` valida forma y cotas (`LIMITES_EXCEL`), el gzip se
   descomprime con tope (12 MB) y el resultado se vuelve a leer con `leerLibroXlsx` antes de guardarlo.
8. **Concurrencia**: abrir da un `base` (sha256 de lo abierto o «nuevo»); si al guardar ya no coincide,
   se rechaza en lugar de pisar.
