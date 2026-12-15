# INFORME — PROMPT AI · Editar el Excel dentro del navegador (Univer)

> Ejecutado el 2026-12-15 por Claude, sin Cline ni el implementador NVIDIA, a pedido del responsable
> («Lo hago yo y subo a main»). Prompt: `docs/historial/prompts/PROMPT_AI_EDITOR_EXCEL.md`. Rama
> `prompt-ai-editor-excel` desde `main` `7e287e7`.

## Resumen

Las plantillas de calificaciones y asistencia (de la escuela o de una materia), la hoja de calificaciones y
la de asistencia de una materia, y el libro de SISEMS se abren ahora en **una hoja de cálculo dentro de la
web** (Univer). Ahí se editan las celdas como en Excel: fórmulas, formato, combinar celdas, insertar filas y
hojas. «Guardar» **solo guarda el archivo**. Así lo decidió el responsable: la plantilla queda como borrador
de su nivel, y lo demás como copia de trabajo que se puede bajar. Cargar los datos al sistema y publicar
siguen siendo los pasos de antes.

## 1. Qué se hizo

| Pieza | Archivo |
|---|---|
| Excel ↔ Univer, sin E/S (estilo, medidas, contenido, saneado de lo que manda el navegador) | `lib/escolar/excel-vista/libro-univer-puro.ts` |
| .xlsx → JSON de Univer y JSON → .xlsx escribiendo **solo lo que cambió** sobre el original | `lib/escolar/excel-vista/libro-editable.ts` (server-only, 3.º archivo que importa ExcelJS) |
| Abrir y guardar: borrador de plantilla o copia de trabajo en `trabajo/…`, `base` contra pisadas, gzip con tope | `lib/escolar/excel-vista/excel-trabajo.ts` |
| Qué Excel abre cada caso (materia, asistencia por parcial, libro del ciclo) | `excel-subidas.ts` (+ `bytesExcelPublicado`, `plantillaParaEditorWeb` en `excel-vista.ts`) |
| 11 actions: abrir y guardar para los 4 casos, y bajar para los 3 que tienen copia de trabajo | `app/actions/editor-excel.ts` |
| Botón «Editar en la web» + ventana a pantalla completa (Guardar, Ctrl+S, aviso de cambios sin guardar, «Bajar lo guardado») | `app/components/editor-excel.tsx` |
| Univer (único archivo que lo importa; `next/dynamic` sin SSR) | `app/components/editor-excel-univer.tsx` |
| Botones en: Carga por Excel › Plantillas y Materias › Plantilla del alumno; Materias › Asistencia (asistencia del parcial y calificaciones de la materia); Registro de parciales | los tres paneles |
| Esquemas de entrada | `esquemas-puro.ts` (`esquemaAbrirExcelMateria`, `esquemaGuardarExcel*`) |
| Suite nueva (72 en el proceso principal + 30 con ExcelJS real) y la lista de ExcelJS de `test-plantillas-excel` (2 → 3 archivos) | `scripts/test-editor-excel.mjs` |

Dependencias nuevas: `@univerjs/presets` y `@univerjs/preset-sheets-core` 1.6.3 (Apache-2.0). Sin SQL.

## 2. Quién lo ejecutó y qué pudo y no pudo hacer

Claude, de principio a fin: diagnóstico, preguntas al responsable, implementación, pruebas y subida.

- **Lo que no se pudo hacer:** probar con una sesión real. No hay cuentas de prueba, y las sesiones de
  Vercel y GitHub son del responsable.
- **Cómo se verificó en su lugar:**
  - el ciclo completo en el navegador, con una página local temporal (ya borrada) que usaba las mismas
    piezas (`EditorExcel`, `leerLibroComprimido`, `aplicarLibroU`, `leerLibroXlsx`) sobre un libro de
    prueba con CURPs de ejemplo;
  - el libro real de SISEMS, en Node y sin imprimir su contenido.

## 3. Cómo se ejecutó y se midió (antes → después)

- **Navegador (local, Univer real).**
  - Al abrir se conservan el título combinado, el relleno, los bordes, los anchos, las filas inmovilizadas
    y la fórmula `AVERAGE`.
  - Se cambió D3 de 8 a 10 y el promedio se recalculó en vivo (9.5). Se puso C4 en negritas desde la
    barra y se guardó: viajaron **900 bytes** comprimidos.
  - Al releer con ExcelJS: `D3 = 10` y `F3 = {formula: AVERAGE(D3:E3), result: 9.5}`; C4 en negritas y
    C3 sin negritas (el estilo compartido no se contagió); el relleno, el borde `medium`, la combinada
    `A1:F1`, las filas inmovilizadas y el ancho 30 siguen igual.
- **Libro real de SISEMS** (Node, solo conteos):
  - 10 hojas, 82 796 celdas con valor o formato y 72 estilos. JSON de 1 447 KB; la conversión tarda
    unos 1.2 s.
  - **Guardar sin cambios = 0 celdas escritas** y se relee completo (10 hojas).
  - Ajuste que hubo que hacer: el libro guarda el nombre de la fuente entre comillas (`"Aptos Narrow"`).
    Antes de limpiarlo, guardar sin cambios marcaba 327 celdas cambiadas.
- **Paquete de producción:**
  - Univer queda en un chunk aparte de 6.4 MB (≈1.55 MB con gzip), más 128 KB de CSS (≈18 KB con
    gzip). Solo se descarga al pulsar «Editar en la web».
  - Ningún manifiesto de página lo incluye de entrada, y `.next/static` tiene 0 menciones a ExcelJS.
  - Su CSS global solo toca variables propias y el estilo de las barras de desplazamiento, que el sitio no
    personaliza.
- **`npm audit`:** 28 antes y 28 después (la base de avisos creció desde el PROMPT AH). Univer no añade
  ninguno.
- **Suites:** 77/77 (antes 76). `test-editor-excel` da 72 pasadas en el proceso principal y 30 en el
  proceso con ExcelJS real. `test-plantillas-excel` da 90 + 24. Matriz de permisos al día.
- **Arranque:** 10 492 / 10 500 tokens. La línea de `ESTADO-ACTUAL.md` creció 11 tokens.

## 4. Qué normas respetó (CONTRATO §2)

- **La lógica en `lib/`.** Lo que se prueba sin base vive en un módulo puro (`libro-univer-puro`). Las
  actions solo validan, exigen la capacidad y delegan.
- **Sin sistema paralelo.** Las plantillas se guardan con `subirPlantilla`, con su borrador y sus
  validaciones; las copias usan el bucket que ya existía.
- **Capacidades.** Cada action exige la misma capacidad que la descarga o carga que reemplaza. El
  `PROFESORES.ID` sale de la sesión. No se tocó `lib/auth/`.
- **Sin SQL ni migración de datos.**
- **ExcelJS sigue solo en el servidor.** La suite lo comprueba: los archivos que lo importan pasaron de 2
  a 3, y todos son server-only. No es aflojar un umbral: es la lista de archivos permitidos, con su motivo.
- **Sin `dangerouslySetInnerHTML`.** Ningún log imprime contenido de celdas.

## 5. Veredicto frente a la filosofía y la arquitectura

- **El Excel sigue siendo la fuente.** El editor no inventa un formato de diseño: es otra forma de editar
  el mismo .xlsx. El guardado escribe sobre el archivo original y no lo regenera.
- **Lo del navegador se trata como dato ajeno.** Se valida forma y cotas, el gzip se descomprime con tope
  (12 MB), se rechaza una combinada que se cruza con otra y, antes de guardar, el resultado se vuelve a
  leer con el mismo lector del visor.

## 6. Desviaciones y decisiones propias

1. **Univer en vez de Fortune-sheet**, que no se mantiene desde 2025. Univer libre no importa ni exporta
   .xlsx; por eso la conversión es nuestra, con ExcelJS.
2. **Escribir solo lo que cambió** (y no regenerar el libro desde el JSON). Así se conserva lo que Univer
   no entiende: imágenes, validaciones, texto enriquecido de celdas no tocadas, impresión.
   - Al guardar, las fórmulas compartidas pasan a fórmulas sueltas.
   - El orden de las hojas no se reordena.
3. **Un error que el editor no sabe calcular (`#NAME?`…) no pisa** el resultado que guardó Excel.
4. **Sin plantilla en ningún nivel**, el editor empieza con una hoja que solo tiene `CURP | NOMBRE`.
5. **Copias de trabajo personales** para calificaciones y asistencia (una por profesor, materia y
   parcial), para que nadie pise la de otro. La del libro es una por ciclo, compartida, con `base` contra
   pisadas.
6. **El libro de SISEMS se abre sin dibujos ni comentarios**, porque ExcelJS no lo abre completo; el
   editor lo avisa. Pasaba lo mismo al bajarlo en el PROMPT AH.
7. **Cotas**: las mismas de `LIMITES_EXCEL` (30 hojas × 300 filas × 80 columnas). Un libro que no cabe ahí
   tampoco lo podría enseñar el visor.

## 7. Lo no verificado

- **Con sesión real:** los cuatro botones en producción (pendiente `editor-excel-sesion`), entre ellos
  abrir el libro de SISEMS en el navegador (en local solo se probó en Node).
- **En celular:** Univer es de escritorio.
- **Libros con funciones que Univer no calcula:** se conserva el resultado anterior, pero no se probó con
  un caso real.
