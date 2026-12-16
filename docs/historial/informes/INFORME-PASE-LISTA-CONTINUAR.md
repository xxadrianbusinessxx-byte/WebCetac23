# INFORME — Pase de lista: «Continuar escaneo» y «Retomar escaneo»

> Ejecutado el 2026-12-15 por Claude a pedido del responsable («Sí, impleméntalo»), tras revisar
> cómo se comporta hoy la app `/pase-lista` (PROMPT AE). Rama `pase-lista-continuar` desde `main`
> `63d16a2`. Sin SQL.

## Resumen

Antes, volver a escanear una clase que ya tenía lista empezaba en 0 y, al subir, **reemplazaba** la
lista anterior: el profesor tenía que volver a escanear a todos. Ahora, al elegir una clase con lista
(subida o aún en la cola del teléfono), la app ofrece **«Continuar escaneo (N ya presentes)»**, que arranca
contando a los que ya estaban, o **«Empezar de cero»**, que reemplaza como antes. Además, el escaneo en
curso se guarda en el teléfono a cada lectura: si la app se cierra, se bloquea o se cambia de pestaña,
al volver aparece **«Retomar escaneo»** con el conteo intacto.

## 1. Qué se hizo

- **Servidor** (`lib/escolar/asistencia/pase-lista.ts`): el paquete del día trae `presentesPorBloque`
  (`materia|fecha|bloque` → claves QR de los presentes, **nunca CURPs**). La lectura de
  `asistencia_bloques` ahora es **paginada** (antes `limit(20000)`, que PostgREST recorta a 1000): una
  lista truncada haría que «Continuar» diera por ausente a quien sí vino. Si una página falla, no se
  manda ninguna lista de presentes y la app solo ofrece reemplazar.
- **Reglas puras** (`sesion-escaneo-puro.ts`): `presentesPrevios` (el lote pendiente más nuevo manda
  sobre el servidor), `bloquesConLista`, `estadoContinuando` (solo los que siguen en el grupo),
  `lotesReemplazados`, `paqueteConSubida`, `borradorVigente` (forma, materia propia, día y bloque que el
  selector aún ofrece) y la lectura nueva `ya_estaba`. `clavePase` en `pase-lista-puro.ts`, la misma
  en servidor y celular.
- **Teléfono** (`almacen-local.ts`): IndexedDB pasa a versión 2 con el almacén `escaneo` (un borrador).
- **Pantalla** (`pasar-lista-app.tsx`): botones Continuar / Empezar de cero / Retomar / Descartar /
  Cancelar; en la revisión, «X ya estaban · Y en este escaneo».
- **Cola** (`pase-lista-client.tsx`): un pase nuevo del mismo bloque sustituye al que aún no subía; al
  subir con éxito se actualiza el paquete guardado; el borrador se borra cuando el lote ya está en la cola.

## 2. Quién lo ejecutó y qué pudo y no pudo hacer

Claude, de punta a punta (diagnóstico, código, pruebas, CI, subida). No pudo probar con sesión de
profesor ni en un celular real con cámara.

## 3. Cómo se ejecutó y se midió (antes → después)

- `test-sesion-escaneo`: 24 → **47** comprobaciones, 0 fallos (continuar, cola, retomar).
- `test-pase-lista`: 52 / 52 sin cambios.
- Navegador (dev, página temporal ya borrada, componente real con datos inventados): «Continuar escaneo
  (3 ya presentes)» → agregar a Ana (sale «ya estaba en la lista») y a Dani → **4 / 6**; recargar la
  página → «Tienes un escaneo sin terminar … 4 presentes» → Retomar → revisar «3 ya estaban · 1 en este
  escaneo», faltan Eva y Fede → la subida lleva Ana, Beto, Caro y Dani. Consola sin errores.
- `npm run test:ci` completo antes del commit.

## 4. Qué normas respetó (CONTRATO §2)

Lógica decidible en módulo puro con su suite; I/O en `lib/`; la action no cambió; ningún CURP viaja al
teléfono; sin SQL ni migración; no se tocó `lib/auth/` ni umbrales; arranque sin archivos nuevos.

## 5. Veredicto frente a la filosofía y la arquitectura

Una sola fuente de verdad: lo que el servidor guardó (`asistencia_bloques`) o, sin red, el lote de la
cola; no hay una tercera copia. El servidor sigue reemplazando el bloque entero con lo que llega: la
«suma» la arma el celular, así no cambia el contrato de `subirPaseLista`.

## 6. Desviaciones y decisiones propias

- «Empezar de cero» pide confirmación; «Cancelar» durante el escaneo también (no existía).
- Un borrador cuyo día ya no está en el parcial activo se descarta solo.
- La versión del service worker no cambia: la página es red-primero y los estáticos llevan hash.

## 7. Lo no verificado

Con sesión real y en celulares (Android e iPhone): continuar sobre una clase subida, sobre una en cola
sin red, y retomar tras cerrar la app. Queda en el pendiente `probar-pase-lista-con-sesion`.
