# Estado técnico actual de BandaBase

**Fotografía vigente actualizada:** 2026-12-30 (Argentina).  
**HEAD real de `main` verificado tras PR #172:** `adcbc430e0e3b7e593151b2faab6e0a342986e3b` — [commit](https://github.com/Teliu-p/BandaBase/commit/adcbc430e0e3b7e593151b2faab6e0a342986e3b). Tests post-merge [52831025521](https://github.com/Teliu-p/BandaBase/actions/runs/52831025521) y Pages [52831023732](https://github.com/Teliu-p/BandaBase/actions/runs/52831023732) finalizaron correctamente para este SHA.  
**Último cambio funcional integrado:** PR [#172](https://github.com/Teliu-p/BandaBase/pull/172), plantel musical independiente de cuentas e intérpretes por canción/fecha, merge SHA `adcbc430e0e3b7e593151b2faab6e0a342986e3b`. Tests post-merge [52831025521](https://github.com/Teliu-p/BandaBase/actions/runs/52831025521) y Pages [52831023732](https://github.com/Teliu-p/BandaBase/actions/runs/52831023732) exitosos para este SHA.  
**Orden del catálogo:** integrado en PR #168; cadena género → intensidad → color → título, sin cambios en datos ni esquema.  
**Supabase:** proyecto `evuwcikuxptrgzdzejov`, región `sa-east-1`, PostgreSQL 17 (verificaciones selectivas de esta tarea; no equivale a una auditoría integral).  
**Migraciones remotas más recientes:** `20261230200701_add_manual_band_people_roster.sql` (plantel musical por nombre, vínculo opcional a Auth e intérpretes por `band_person_id`), `20261230072611_harden_band_list_item_singer_privileges.sql` y `20261230072513_add_list_song_singers.sql`, todas aplicadas y verificadas. `band_people` tiene RLS, SELECT para integrantes activos y alta/edición solo owner/admin; no tiene permiso DELETE. `band_list_item_singers` conserva INSERT/DELETE/SELECT y no UPDATE directo. Ambas tablas relevantes están en Realtime. Sigue aplicada `20261228233424_add_song_intensity_and_fix_fractional_bpm`.  
**Registro de intérpretes en Listas:** cada canción de una Lista puede guardar uno o varios cantantes reales para esa fecha, separado de los cantantes habituales de `song_singers`. Se conserva el UUID del integrante y una copia del nombre al asignarlo; el creador de la Lista o un administrador edita, y los integrantes de la banda consultan. La lista `27/12/2026` no se rellenó automáticamente: cada canción requiere una asignación manual. No se modificaron las canciones ni las filas existentes de `band_list_items`.  
**Plantel musical independiente (PR #172 integrada y publicada):** `band_people` separa nombres del plantel de cuentas `band_members`. La tabla está vacía en producción (0 filas al verificar); se probó el alta y asignación temporal dentro de una transacción con rollback, sin dejar datos. La interfaz permite agregar nombres sin cuenta, editar y desactivar/reactivar; el vínculo opcional a Auth no concede acceso. Las actuaciones nuevas usan `band_person_id` estable y guardan `singer_name` como snapshot; registros antiguos solo por usuario siguen compatibles. CI post-merge [52831025521](https://github.com/Teliu-p/BandaBase/actions/runs/52831025521) y Pages [52831023732](https://github.com/Teliu-p/BandaBase/actions/runs/52831023732) exitosos.
**Acceso:** Abril quedó con `band_members.active=false`; su cuenta Auth y su historial no se borraron. La cuenta owner sigue activa. Fiufiu también sigue activo; no se modificó porque la solicitud nombró específicamente a Abril.  
**Causa raíz del error BPM:** un log PostgreSQL del 2026-12-28 registró `invalid input syntax for type integer: "71.03"` en el cast interno de `save_song_with_singers`; las columnas ya eran `numeric(5,2)`.  
**Cambios de interfaz integrados por PR #163:** buscador combinado, filtros sticky, alta de canción, intensidad junto al color y control de volumen 0–100 % independiente por audio (persistencia local por usuario/adjunto). CI de PR y post-merge aprobadas; despliegue Pages exitoso. PR #165 corrigió además el estado del formulario Nueva canción al recuperar la sesión; CI y Pages post-merge del SHA anterior están verificadas.  
**Incidencia de alta de canción (resuelta en PR #165):** `clearBandabaseSessionData()` quitaba `hidden` de `#createSongCard` al recuperar una sesión; el reset ahora mantiene oculto el formulario y la navegación refuerza el estado inicial.  
Pendiente la prueba manual con audios reales, incluyendo reproducción grupal y móviles.  
**Migración de cuota:** versión remota `20261112204157`, mismo prefijo que `supabase/migrations/20261112204157_enforce_storage_quota.sql`. Tope app de 700.000.000 bytes (700 MB decimales), aviso 70 % y crítico 85 %.  
**Storage verificado el 2026-11-12:** bucket `materials` privado y límite individual 50 MiB. La lectura de `storage.objects` encontró un objeto cuyo tamaño sumaba 0 bytes; no reutilizar ese número como consumo actual sin una consulta nueva. La RPC de cuota se probó con rol `authenticated` y requiere miembro activo.  
**Audio:** PR #157 está integrada; “Preparar para reproducir” almacena una copia OPFS por cuenta/navegador/dispositivo y reutiliza el reproductor normal. La prueba audible con audios reales en PC y Android sigue pendiente. El servidor Python local v0.5 se instala/actualiza por separado de Pages.  
**PR abiertas antiguas encontradas en la búsqueda del 2026-11-17:** #148 (diagnóstico temporal de caret, necesidad funcional superada por #150) y #98 (borrador de permisos UPDATE, desactualizado por el estado posterior de PR #149). Verificar estado/diff antes de cualquier acción; no fusionarlas por inercia.  
**Informe de auditoría base:** [technical-audit-2026-11-05.md](technical-audit-2026-11-05.md), complementado por verificaciones selectivas posteriores.

> Esta cabecera es la fotografía vigente. Las secciones cronológicas de abajo conservan el estado y la incertidumbre que había en la fecha indicada; no leer un encabezado histórico como si siguiera describiendo main hoy. Las entradas posteriores y las verificaciones actuales lo superseden. Al cerrar cada cambio, actualizar esta fotografía y agregar solo el detalle necesario.

---
## 0. Fotografía integral del 2026-11-05

- 28 tablas públicas observadas; todas con RLS habilitada. 20 tablas publicadas en Realtime.
- Storage: bucket `materials` privado, límite 50 MiB. Audio de Materiales usa la biblioteca local del host, servidor Python y Tailscale Funnel; no confundir disponibilidad del host con disponibilidad de Supabase.
- Migraciones: 60 archivos SQL en origin/main y 60 versiones en el historial remoto. Las 12 versiones que faltaban se marcaron como aplicadas mediante migration repair solo de metadatos, sin ejecutar sus SQL. Comparación exacta posterior: 0 faltantes en ambos sentidos y 0 duplicados. La reparación no demuestra por sí sola la ejecución histórica exacta de cada sentencia; no re-ejecutar SQL antiguo ni usar db push a ciegas.
- Asesores Supabase: 2 funciones SECURITY DEFINER ejecutables por authenticated (`get_proposal_vote_stats`, `is_band_member`); ambas parecen responder a necesidades funcionales/RLS y no deben revocarse sin revisar sus usos. Protección de contraseñas filtradas desactivada. Rendimiento: 33 índices sin uso observado y 11 combinaciones de políticas permisivas múltiples; medir antes de modificar.
- PR #147 está fusionada. CI y Pages pasaron. PR #148 sigue abierta; el run observado de Tests falló. Validación manual multiusuario y del gesto de arrastre sigue pendiente.
- Ver el informe integral para matriz de riesgos, límites de esta inspección y plan de validación.

---
## 0. PR #141 — adjuntos múltiples y reordenamiento de audio (2026-11-05)

- PR #141 quedó fusionada en `main` como `f65735cdf3d5f1a92b4e9d68363d57284df484c1`: https://github.com/Teliu-p/BandaBase/pull/141.
- Tests de la PR pasaron en el último commit probado `5baae327d662fc2e5d388ef22f200b5ecb55ffe2`, incluyendo npm test, ESLint/no-undef y Playwright/Chromium. La regresión inserta tres FLAC y comprueba con mouse down/move/up que se mueve el mismo nodo y que el orden serializado coincide.
- `index.html` marca `#materialPendingFile` como `multiple`; el handler valida toda la selección y la inserta en el cursor. El guardado conserva los flujos: audio a la biblioteca local; archivos no-audio a Storage.
- Los chips de audio usan Pointer Events, no `draggable=true` de HTML5. Se previene la selección nativa y se mueve el mismo nodo existente. No hay tablas, filas auxiliares, migraciones ni cambios en Supabase.
- Verificación del repositorio: `main` quedó en `f65735cdf3d5f1a92b4e9d68363d57284df484c1` y contiene el selector múltiple y los eventos Pointer. El estado final del deployment de GitHub Pages no pudo comprobarse desde el conector disponible; no afirmar que la versión pública ya refleja este commit hasta comprobarlo.

## 1. Código y despliegue

- La PR #103 integró AGENTS.md, AI_CONTEXT.md y cuatro documentos de contexto el 2026-10-14 (Argentina). Fue documentación únicamente y pasó CI y deploy.

- Repo: Teliu-p/BandaBase; rama principal main.
- Aplicación publicada: https://teliu-p.github.io/BandaBase/.
- Stack: HTML/CSS, JavaScript en scripts clásicos, Supabase JS v2, PostgreSQL/RLS/Storage.
- Base funcional previa a PR #113: `611043389f58a962152f16cabdedd5c18b165865` (PR #112 fusionada).
- PR #113 fusionada en `3c6588dc282c3337f7dba2a78e38a19511a59b9a`; para este commit pasaron Tests y Pages: [Tests](https://github.com/Teliu-p/BandaBase/actions/runs/39358153888) · [Pages build/deployment](https://github.com/Teliu-p/BandaBase/actions/runs/39358153266). Tests incluye npm test, ESLint no-undef y smoke tests Playwright/Chromium.
- Los smoke tests usan un stub de Auth; no son una prueba autenticada integral con cuentas reales.

## 2. Corrección de sangría y audio en Materiales (2026-10-19)

- Solicitud de corrección: la sangría tipo `blockquote.material-indent` añadida en PR #107 desplazaba demasiado el texto. La PR #108 la reemplazó por espacios reales de a uno, con repetición acelerada al mantener pulsado; la selección de varias líneas se procesa línea por línea.
- Al guardar, los bloques de texto se renderizaban como `div` y los audios como tarjetas grandes separadas, aunque en edición se veían como chips inline. La vista ahora devuelve texto y adjuntos como elementos inline; el audio muestra nombre + reproducir/pausar y, al tocar el nombre, un panel flotante con tiempo, duración y seek, sin empujar el resto del texto.
- Se eliminó el wrapper de indentación anterior del serializador/sanitizador para que no reaparezca como bloque con margen al reabrir contenido antiguo.
- PR #108: https://github.com/Teliu-p/BandaBase/pull/108 fue fusionada en `a553d7ecb3b9621fd85dc7a74e9c3fd7b2c721a9`. Tests y despliegue de Pages pasaron (enlaces en la sección 1).
- No se modificó el volumen de los audios, el esquema, los permisos, los datos ni Storage de Supabase. La CI usa stubs y smoke tests; falta la comprobación manual de guardar/reabrir un material con audio en una canción real.

## 3. Revisión de herramientas musicales del editor (2026-10-19)

- Main observado al iniciar esta tarea: `e75c2d13e231bfe1c059ea92a7a82cbe53ef26cf`. La PR #107 (https://github.com/Teliu-p/BandaBase/pull/107) contiene la primera tanda de figuras musicales, sangría permitida en rich text, atajos numéricos, chips de adjuntos limitados a un renglón y ganancia ajustable del metrónomo. Revalidar PR/CI/deploy antes de afirmar que está publicada.
- El rich text tiene prefijo propio, serializador y sanitizador con lista permitida. No guardar HTML arbitrario ni confiar en `execCommand` sin incluir el formato en esa ruta de persistencia.
- PR #110 fue fusionada en `cd9cff753c2da3eb559f11b9d4a5071f979e81b6`: https://github.com/Teliu-p/BandaBase/pull/110. Los marcadores se persisten como rich text canónico dentro de `material_blocks.content`; el chip muestra solo el tiempo y salta a todos los audios de la canción, incluidos los adjuntos de Materiales plegados. Las pistas pausadas no arrancan automáticamente y el marcador elegido se aplica a reproductores abiertos después. No requiere tabla, columna ni migración de Supabase.
- CI y Pages para el commit de merge pasaron (enlaces en la sección 1). Sigue pendiente la prueba manual autenticada de guardar/reabrir un Material con audio y probar los saltos.
- PR #111 quedó fusionada: https://github.com/Teliu-p/BandaBase/pull/111. La herramienta ⏱ captura el tiempo del control de audio enfocado o del único reproductor que se está reproduciendo; cuando no puede identificar un punto sin ambigüedad, conserva el ingreso manual. No cambia Supabase, Storage, datos, RLS ni migraciones.
- Pendiente manual: con sesión autenticada, guardar/reabrir un Material que contenga audio y probar inserción/salto por marcador. La CI usa stubs y no cubre esa sesión real.
- PR #112 quedó fusionada en `611043389f58a962152f16cabdedd5c18b165865`: https://github.com/Teliu-p/BandaBase/pull/112. Añade modo opcional sincronizado con el audio de referencia usando BPM/métrica conocidos; sigue play/pause/seek, cambios de marcador y cancela clics futuros al cambiar la reproducción. Reduce la anticipación inicial de 50 ms a 10 ms y conserva el planificador a 120 ms para los siguientes clics.
- PR #113 quedó fusionada: https://github.com/Teliu-p/BandaBase/pull/113. «Guardar ajuste manual» captura la fase después de alinear de oído un único audio con el metrónomo independiente. La referencia se guarda en localStorage por canción y adjunto, se reutiliza al sincronizar y exige el mismo BPM/métrica. No altera la base de datos.
- Pendiente de verificación manual: probar la calibración y reanudación con una grabación real, idealmente con silencio al inicio o anacrusa. La CI usa stubs y no puede verificar alineación audible.
- No aumentar volumen de audio usando Web Audio sin comprobar CORS en las URLs firmadas de Storage: según el navegador, una fuente remota no autorizada para CORS puede producir silencio si se conecta a Web Audio. Conservar un fallback de `<audio>` nativo.

## 3A. Recuperar velocidad de audio y descarga de adjuntos (PR #114, rama de trabajo)

- PR #114 fusionada como `ddaf9a073b5fbf5def723e4bbab02781ba439800`: https://github.com/Teliu-p/BandaBase/pull/114. Los controles y pruebas están en main; confirmar los workflows actuales para el SHA fusionado.
- Materiales vuelve a disponer de velocidades 25%, 50%, 75%, 100%, 125%, 150%, 175% y 200%, más entrada porcentual personalizada de 25% a 200%. Se configura `HTMLMediaElement.playbackRate` y se solicita `preservesPitch`/alias del navegador. La velocidad recordada queda por ID de adjunto mientras la página siga abierta; no se almacena en Supabase.
- Se agrega descarga forzada por URL firmada a archivos de Materiales, comentarios de canción/generales y Propuestas. Se usan los metadatos de adjunto y una URL de corta duración; no se modifican objetos, filas, políticas, RLS o migraciones.
- La reproducción de audios usa el `<audio>` nativo bajo demanda. En el código inspeccionado no hay temporizador que vaya avanzando el audio ni reconstrucción de la señal en JavaScript; por eso no se identificó una fuente de deriva acumulativa dentro del reproductor. El metrónomo sincronizado sigue una cuadrícula de BPM conocido y `audio.currentTime`, no detecta golpes de la forma de onda. No hay prueba automatizada que mida deriva audible en un archivo real; queda pendiente comprobarlo con una grabación real.
- Corrige el cálculo del origen de calibración del metrónomo a partir de `elapsedContextSeconds * playbackRate`, necesario si se calibra con el audio a una velocidad distinta de 1×.
- CI comprobada para el estado de código previo a las actualizaciones documentales: https://github.com/Teliu-p/BandaBase/actions/runs/39364004244 (npm tests, ESLint/no-undef y smoke tests de Chromium, éxito). No equivale a prueba audible autenticada ni a una prueba de descarga contra una cuenta real. La comprobación más reciente se repetirá tras documentar.

## 3B. Figuras, silencios y puntillo en Materiales (PR #115 fusionada)

- La PR #115 (https://github.com/Teliu-p/BandaBase/pull/115), rama `feat/material-note-rest-dotted`, fue fusionada como `b96bd579234c86f99d89c693bba9727fa21761c2`. Tests de main y Pages pasaron: [Tests](https://github.com/Teliu-p/BandaBase/actions/runs/39386371929) · [Pages](https://github.com/Teliu-p/BandaBase/actions/runs/39386371276).
- Los símbolos se insertan como texto musical Unicode en el rich text existente. La modificación no altera el esquema, los datos, las políticas, RLS, Storage ni las migraciones de Supabase.
- Se añadieron pruebas para los diez símbolos, sus formas con puntillo, el orden de controles y el restablecimiento del puntillo. La CI pasó tanto en la PR como en main. No se hizo una comprobación visual manual en el navegador del usuario; conviene verificar que los glifos se vean con la fuente disponible.

## 3C. Unión visual de figuras y nuevos atajos (PR #117 fusionada)

- La PR #117 (https://github.com/Teliu-p/BandaBase/pull/117), rama `feat/materials-note-beaming-shortcuts`, agrupa de a dos las corcheas y semicorcheas consecutivas sin puntillo usando los glifos Unicode de notas ligadas visualmente (`♫` y `♬`). No pretende ser un grabador de partituras completo: el compositor sigue siendo texto inline, sin pentagrama ni alturas.
- Aumenta los símbolos de la barra sin alterar el tamaño de las figuras insertadas en los renglones del material.
- Atajos: Alt+1–6 conserva funciones; Alt+Q/W/E/R/T inserta figuras; Alt+A/S/D/F/G inserta silencios; Alt+Z puntillo; Alt+X marcador; Alt+C/Alt+V agrega/quita sangría; Alt+0 restablece el formato normal y desactiva el puntillo.
- PR #117 fue fusionada como `5ab8c9960967a8ada41575ad5a2298a3db2a71da`. Pasaron Tests y Pages de main para ese SHA. Falta comprobar manualmente el renderizado real de los glifos; no se cambia Supabase ni sus migraciones.

## 3D. Notación musical vectorial y compatibilidad de fuentes (PR #119 fusionada)

- La PR #119 (https://github.com/Teliu-p/BandaBase/pull/119), rama `fix/materials-portable-notation-20261020`, fue fusionada como `b4df67ce393a6d199fa1fa436c67b95dcf59ab78`. Reemplaza la visualización de figuras y silencios por SVG inline generado desde una lista permitida para no depender de fuentes musicales instaladas.
- Los símbolos nuevos se guardan como `span` canónicos con una clave validada; el SVG no se acepta desde contenido arbitrario. El renderizador también convierte los caracteres Unicode viejos, incluidos puntillos y parejas de corcheas/semicorcheas, para que los materiales existentes sigan viéndose.
- El icono dentro del renglón mide 1,35 em frente a una línea de 1,6 em (aprox. 85%). Los botones conservan su tamaño actual. No se toca Supabase, Storage, políticas ni migraciones.
- La CI de la PR pasó las regresiones, ESLint y smoke tests de Chromium; Tests y Pages del merge de main están verificándose. La prueba de Chromium automatizada confirma que se generan los diez SVG, pero no sustituye la inspección visual en la computadora afectada.

## 3E. Ajuste de tamaño de figuras musicales al alto de una mayúscula (PR #121 y seguimiento #122)

- La PR #121 (https://github.com/Teliu-p/BandaBase/pull/121) fue fusionada como `d1c53a10c9d6ef459058c5e1e8ad4b2e9e923386`. Tests y Pages de main pasaron: [Tests](https://github.com/Teliu-p/BandaBase/actions/runs/39444107185) · [Pages](https://github.com/Teliu-p/BandaBase/actions/runs/39444106008). Ese primer ajuste redujo la caja a `0.72em`, pero la revisión del `viewBox` mostró que el margen interno hacía que la tinta visible quedara más pequeña que una mayúscula.
- El seguimiento PR #122 (https://github.com/Teliu-p/BandaBase/pull/122), rama `fix/materials-notation-visual-cap-height-20261020`, usa para figuras con plica una caja de `0.96em` y `vertical-align: -0.145em`; la blanca (`noteHalf`) ajusta su caja a `0.9em`/`-0.096em` por el contorno exterior y la redonda usa `-0.133em` para alinear la cabeza. Las parejas usan `0.925em` de ancho, `0.82em` de alto y `vertical-align: -0.106em`. Los trazos principales suben a `2.8` unidades SVG para acercarse al grosor de las letras. Las regresiones verifican dimensiones, alineación y grosor.
- La regresión CSS fija estas dimensiones y la alineación; los botones de la barra permanecen intactos. No se modifica el dibujo SVG, el contenido guardado, Supabase, Storage, RLS ni migraciones. La CI pasó en el commit con las dimensiones finales (`becfc32f847e2a7160d7e5286b7739aafb9899c4`): [Tests](https://github.com/Teliu-p/BandaBase/actions/runs/39445031361). Se volverá a comprobar el último commit tras esta actualización documental; la inspección visual manual sigue pendiente.

## 4. Incidente de guardado de Materiales con audios

- Reporte recibido el 2026-10-15: al editar Materiales e insertar audios, pulsar «Guardar material» deja el editor abierto sin feedback visible.
- Inspección de código encontró dos fallos de manejo defensivo: el guardado retornaba silenciosamente si faltaba el contexto de banda/canción y no tenía una captura general para promesas asíncronas rechazadas por Storage/RPC/red. Tampoco mostraba progreso durante el guardado.
- PR #105: https://github.com/Teliu-p/BandaBase/pull/105 añade estado de guardado, bloqueo de envíos duplicados, mensajes de progreso, notificación cuando falta el contexto y compensación ante excepciones inesperadas antes de persistir los bloques. Una vez persistidos los bloques, evita borrar el contenido ante un fallo posterior de refresco.
- PR #106: https://github.com/Teliu-p/BandaBase/pull/106 protege el caso ambiguo en que la conexión se pierde mientras se espera replace_material_blocks: no elimina automáticamente adjuntos porque la transacción pudo haberse confirmado aunque la respuesta no haya llegado al navegador. Pide recargar y verificar el contenido antes de reintentar.
- Regresiones añadidas: rechazo de promesa de subida, limpieza de carga parcial y contexto de guardado ausente. CI pasó npm test, ESLint no-undef y smoke tests de Chromium en https://github.com/Teliu-p/BandaBase/actions/runs/38807174499.
- La consulta de logs no aportó una subida fallida correlacionable; no hay evidencia suficiente para atribuir el síntoma a una política RLS o a una migración. El fallo exacto de la sesión del usuario no se reprodujo; esta corrección hace visibles esos caminos y evita silencios ante excepciones.
- No se modificó esquema, políticas, datos ni Storage de producción. Revisar el estado de PR/merge/deploy antes de afirmar que el arreglo ya está publicado.

## 5. Estado de Supabase observado en solo lectura

- Las tablas públicas devueltas por list_tables tenían RLS habilitada.
- Tablas principales presentes: bands, profiles, band_members, songs, song_singers, materials, material_blocks, material_attachments, comments, comment_blocks, comment_attachments, band_lists, band_list_items, band_list_managers, proposals, proposal_options, proposal_votes, proposal_blocks, proposal_attachments y audit_log, además de tablas heredadas de ensayos/listas/decisiones/problemas.
- Conteos aproximados devueltos por la herramienta: 15 canciones, 3 miembros en band_members, 3 listas, 4 propuestas, 7 votos y 983 filas de audit_log en el momento de la consulta. Los conteos son volátiles, no deben usarse para suponer que los datos no cambiaron.
- La columna songs.genre es actualmente text[]; songs incluye estado/preparación, estado activo, campos de repertorio y columnas de papelera.
- La función de creación de canción en el cliente hace INSERT en songs y atribuye created_by al usuario autenticado. La RLS songs_insert_own requiere pertenencia a banda y que created_by corresponda al auth.uid().

## 6. Diferencia del historial de migraciones

Comparación de los árboles de archivos y list_migrations el 2026-10-14:

- Archivos SQL locales en main: 56.
- Versiones registradas en Supabase: 44.
- Local-only (12): 20261007173000_comment_attachments_blocks; 20261007190000_band_list_participation_permissions; 20261007200000_song_genres_array; 20261007203000_proposal_attachments; 20261007210000_proposal_content_blocks; 20261007220000_permissions_audit_and_trash; 20261007221500_secure_anonymous_vote_stats; 20261007223000_permissions_hardening; 20261007224000_allow_member_soft_delete; 20261007225000_allow_users_to_complete_soft_delete; 20261007225500_remove_legacy_comment_access; 20261008180900_harden_material_comment_proposal_storage.
- Remote-only: ninguna en la comparación.
- El grupo viejo de versiones remotas sin archivos locales fue recuperado anteriormente y está resuelto. No volver a etiquetarlo como pendiente.
- Los doce archivos local-only no están obsoletos en bloque: algunos crean tablas/funciones o efectos de los que dependen migraciones registradas posteriores. Varias políticas fueron endurecidas después, pero eso no permite eliminar el archivo entero.
- Dos archivos tienen operaciones que escriben o transforman datos: normalización de estados de participación y conversión de genre a array. No volver a ejecutarlos completos sin análisis.
- No ejecutar supabase db push, no hacer migration repair en bloque, no insertar manualmente en schema_migrations ni mover/borrar migraciones para hacer coincidir conteos. Consultar docs/database-migration-history-reconciliation-followup.md para el razonamiento detallado.

## 7. PR y problema de permisos en listas

- PR #98: https://github.com/Teliu-p/BandaBase/pull/98
- Rama fix/band-list-update-policy-integrity, HEAD observado 9ff8d5b2bcf3bf3a272e47a4af770747aff9af52.
- Al último chequeo, la PR seguía abierta como draft; no estaba fusionada ni aplicada a producción.
- La inspección de producción del 2026-11-06 muestra una sola política UPDATE: band_list_items_update_control, consolidada por 20261020232312_harden_storage_and_list_item_policies.sql. La antigua política band_list_items_update_control_v2 ya no existe. Por lo tanto, no fusionar la migración propuesta en PR #98: fue escrita contra un estado anterior de main y pretende volver a reemplazar una política que ya está consolidada.
- La brecha de autoedición identificada en producción se corrige en PR #149 con una migración trigger-only. La migración rechaza explícitamente `status IS NULL` en la rama de responsables y conserva la auto-confirmación anidada. CI pasó en PostgreSQL 17 descartable (run #42328986494); la prueba de restauración completa local pasó con `ROLLBACK`, y el usuario completó E2E manual con dos sesiones Auth independientes (owner/member), confirmando el comportamiento esperado. PR #149 queda lista para revisión; no está fusionada ni desplegada.

## 8. Advertencias del asesor de Supabase observadas

### Seguridad

- get_proposal_vote_stats(uuid[]) y is_band_member(uuid) aparecen como funciones SECURITY DEFINER ejecutables por authenticated. Determinar si es intencional según el cuerpo, datos devueltos y consumo desde cliente; no cambiar permisos solo para silenciar el asesor.
- La protección de contraseñas filtradas de Auth está deshabilitada. Revisión de configuración recomendada; cambiarla afecta UX del signup.

### Rendimiento / RLS

- Se detectaron 26 claves foráneas sin índice de cobertura.
- Se listaron 12 índices no usados en la ventana/telemetría revisada; no eliminarlos sin carga representativa.
- El asesor informó 12 casos de múltiples políticas permissive. Varias son separaciones intencionales de flujo (p. ej. editar/restaurar/papelera), pero cada una debe analizarse; el caso de band_list_items UPDATE es un riesgo ya identificado.

## 9. Incidencias históricas para no reintroducir

Errores que aparecieron en iteraciones previas: canManageComment is not defined; toggleSongrepertoire is not defined; load.songs is not defined; handleAuthSession is not defined; populateColorfilter is not defined; login que parecía no reaccionar; error de save de material relacionado con WITH ORDINALITY. No se deben dar por actuales sin reproducir. Al corregir funciones compartidas o contratos de datos, ejecutar las regresiones relacionadas.

## 10. Qué falta para una comprensión más profunda

- Pruebas autenticadas contra un entorno seguro que ejerciten permisos con roles distintos y RLS real; la suite actual no cubre todo eso.
- Revisión completa de cada política y SECURITY DEFINER por su intención de negocio, no solo del inventario.
- Comparación periódica de las tablas/funciones/policies remotas con el estado esperado versionado, sin aplicar reparaciones automáticas.
- Matriz de cobertura funcional que relacione cada requisito con módulo, función, tabla/RPC/policy y prueba.

## 11. Actualización de este archivo

Cada cambio que modifique el estado abierto debe ajustar esta página en la misma PR. Una incidencia queda cerrada solo si existe evidencia concreta de su resolución. Los recuentos, SHA, estado de PR y lints son fotografías y se tienen que consultar de nuevo antes de actuar.

## 12. Estado tras auditoría exhaustiva y correcciones (2026-10-20)

### Cambios fusionados y comprobados por CI

- **PR #123:** corrige la sangría inversa en varias líneas cuando el navegador divide nodos de texto; restaura Alt+1–6 para negrita, cursiva, paréntesis, corchetes, A+ y A++. Pruebas de regresión Playwright cubren tres líneas y los seis atajos.
- **PR #124:** reemplaza la política SELECT de Storage con comprobación del registro padre y su estado activo; consolida las políticas permisivas UPDATE de `band_list_items`; crea índices para las 26 claves foráneas que el asesor señalaba.
- **PR #126:** fija el CDN del cliente `@supabase/supabase-js@2.118.0`.
- **PR #127:** evita respuestas atrasadas de Materiales, Comentarios y Comparación que sobrescriban la canción activa; serializa sesión nueva y descarta el estado anterior.
- **PR #128:** añade RPC transaccionales para guardar los datos de la lista con sus responsables y cambiar una canción entre varias listas.
- **PR #129:** valida en el cliente el límite de 50 MiB antes de aceptar adjuntos en Materiales, Comentarios y Propuestas.
- **PR #130:** actualiza campos de canción y relación `song_singers` en una transacción; elimina comentarios múltiples en una sola operación que falla completa si un ID no es visible, ya fue borrado o no se puede modificar.
- **PR #131:** serializa `initializeApp()` entre cambios de usuario/logout y captura excepciones de red de login, signup y logout.

### Migraciones aplicadas a Supabase

La transacción de validación conjunta pasó con rol `authenticated` y acabó en `ROLLBACK`, sin mantener los datos de prueba. Después se aplicaron, en orden, estas tres migraciones:

- `20261020232312_harden_storage_and_list_item_policies.sql`
- `20261020232328_atomic_list_editor_and_song_assignments.sql`
- `20261020232333_atomic_song_and_comment_bulk_writes.sql`

Verificación post-aplicación: la política SELECT de Storage y la política UPDATE de `band_list_items` quedan cada una en una sola política con esos nombres; las cuatro RPC nuevas existen como SECURITY INVOKER y EXECUTE no se concede a `anon`/PUBLIC; las 26 claves foráneas señaladas ahora tienen un índice de cobertura. El asesor de rendimiento aún informa índices nunca usados (esperable en una base de muy poco volumen recién indexada) y políticas múltiples en otras entidades; no eliminar índices por el aviso de uso sin revisar volumen real y planes de consulta.

### Pendientes con evidencia actual

- **Límite real de Storage (2026-10-20):** bucket privado `materials` tiene `file_size_limit = 52428800` bytes (50 MiB); se verificó el valor guardado tras la actualización solicitada. La interfaz mantiene el mismo límite. `allowed_mime_types = null` sigue aceptando los formatos permitidos por el resto de la aplicación; no añadir una allowlist sin revisar primero todos los adjuntos de Materiales, Comentarios y Propuestas. El plan Free limita el máximo global a 50 MB, que prevalece si es menor que el valor del bucket. El cambio puntual se realizó en la configuración del bucket con SQL porque las herramientas conectadas no ofrecían una acción de actualización de Storage; para futuros cambios complejos, preferir Dashboard o Storage API. Para archivos mayores de 6 MB, Supabase recomienda uploads reanudables.
- **Auth:** sigue activo el aviso `auth_leaked_password_protection`. Los avisos de `is_band_member` y `get_proposal_vote_stats` como SECURITY DEFINER disponibles a usuarios autenticados permanecen sin cambios; inspeccionamos sus definiciones y no encontramos una vulnerabilidad confirmada, pero su superficie debe seguir revisándose.
- **Migraciones históricas (actualización 2026-11-06):** GitHub origin/main y Supabase tienen ahora 60/60 versiones idénticas. Las doce versiones fueron registradas con el CLI oficial en modo applied, sin ejecutar su contenido. No insertar filas manualmente, no borrar archivos SQL y no ejecutar db push para re-aplicar la historia. La igualdad de metadatos no prueba la secuencia exacta de cada transformación histórica de datos; ver el addendum de docs/database-migration-history-reconciliation-followup.md.
- **Prueba funcional real:** la CI usa un stub de Auth. Las pruebas simulan respuestas y transacciones autenticadas en SQL, pero aún conviene hacer una pasada manual con una cuenta de prueba para guardar una canción con cantantes, crear/editar una lista y responsables, asignar/quitar canciones, guardar/borrar comentarios con adjuntos y descargar archivos en registros activos/eliminados.
- **Asesores:** queda habilitar la protección contra contraseñas filtradas mediante Auth settings y revisar, por separado, las políticas múltiples restantes. No reducir permisos ni quitar índices automáticamente.

## 12. Corrección de sincronización entre dispositivos, instrumentos y Materiales (2026-10-21)

### Actualizaciones en tiempo real
La inspección de Supabase encontró la publicación `supabase_realtime` sin tablas. La migración `20261021224042_enable_realtime_for_bandabase.sql` se aplicó; una consulta posterior confirmó 20 tablas habilitadas. El cambio solo altera la publicación, no los datos de canciones, comentarios ni materiales.

`src/app-realtime.js` escucha eventos PostgreSQL y refresca las vistas con nuevas consultas bajo RLS. Cubre canciones/cantantes, materiales, comentarios (incluidos bloques y adjuntos), listas/participación, propuestas/votos e integrantes. Hay limpieza al cerrar sesión, avisos ante errores de conexión y protección para diferir actualizaciones cuando hay borradores abiertos. Las notificaciones Realtime son señales para reconsultar; no deben tratarse como una fuente de datos garantizada ante una desconexión.

### Iconos y editor
- Los instrumentos se renderizan con SVG local generado por `getBandInstrumentIconHtml`, en lugar de caracteres emoji. La vista de perfiles, las plazas de instrumentos de una lista, los contadores de capacidad y la participación usan la misma fuente gráfica.
- `src/materials-editor.js` intercepta Enter/Shift+Enter e inserta saltos `BR` explícitos. Antes de extraer bloques de texto y adjuntos, normaliza los `DIV/P` del DOM contenteditable, incluidos renglones vacíos. `src/styles.css` conserva el espacio en blanco en la vista guardada para que los saltos/sangrías coincidan mejor con la edición.
- Una prueba de regresión verifica el orden texto–adjunto de audio–texto y la preservación de dos saltos entre líneas.
- **Verificación:** CI #618 pasó npm test, ESLint y Chromium. Esto no prueba que WebSockets funcionen a través de las redes de dos PCs reales; queda la comprobación manual autenticada y la verificación del despliegue de Pages.

## 13. Pegado enriquecido, comparación compartida y reproducción agrupada (2026-10-26)

- **Portapapeles enriquecido:** `src/materials-editor.js` obtiene `text/html` y `text/plain`. `createMaterialClipboardFragment` normaliza bloques de lista/párrafo, pasa el HTML por la allowlist de Materiales y descarta scripts, estilos y contenido embebido activo. Conserva formatos admitidos, enlaces, símbolos musicales vectoriales y marcadores. Si la selección contiene un chip de audio renderizado, pega su nombre legible, no una referencia de adjunto que pertenezca a otro material.
- **Comparación con original:** `src/songs-comparison.js` presenta sus bloques con `renderMaterialViewBlock` y enlaza sus controles con `bindMaterialViewEvents`. El botón de edición abre `openMaterialEditor` en modo `COMPARISON_MATERIAL_TYPE`; `src/materials-save.js` usa el flujo normal de adjuntos/bloques y recarga la comparación al finalizar. `src/materials-data.js` conserva un tipo explícito al crear, con `Texto` como valor por defecto. El detalle de canción limpia la comparación anterior al cambiar de tema.
- **Calibración del metrónomo:** `src/metronome.js` guarda el desfase manual bajo una clave por canción y verifica BPM/métrica. Al leer puede migrar una calibración previa por adjunto desde cualquiera de las pistas disponibles. No requiere conservar activo el archivo que se calibró originalmente.
- **Grupo de pistas:** clic derecho alterna la selección de cada chip de audio; clicar Play en una de las pistas seleccionadas prepara URLs/metadatos, alinea los playheads con precisión de milisegundos, copia la velocidad de reproducción y llama a `play()` para las pistas juntas. Se aplica a los audios visibles tanto en Materiales normales como en comparación. Si se cierran/colapsan los materiales de una pista seleccionada, deben estar abiertos para que la app encuentre el reproductor.
- **Validación pendiente fuera de CI:** comprobar el comportamiento auditivo con un original y varios splits reales, la tolerancia de deriva después de varios minutos, y las restricciones de autoplay del navegador. No inferir que la prueba auditiva está completa a partir de la simulación de Playwright.



## 14. Integración de biblioteca local de audio (PR #136 integrada, 2026-11-03)

- PR #136 se fusionó en `main` como `e96712ee41de5599e36a58b1d1dd72d2919946bd`, basada en el HEAD anterior `f215f6222f8b0a4c590f0f60d0cd7742f0c2125e`.
- `src/attachment-access.js` centraliza la resolución de adjuntos. Para MIME `audio/*` pide un ticket al servidor local usando la tabla y el UUID del adjunto con el JWT del usuario; el servidor local verifica el registro con Supabase/RLS y entrega el archivo del manifiesto. Materiales (incluidos marcadores, reproducción y descarga), Comentarios (reproducción, apertura y descarga) y Propuestas (apertura y descarga) llaman al resolutor común.
- Si el adjunto no está copiado en la biblioteca (HTTP 409), el servidor local no está disponible o no hay token local utilizable, se mantiene el acceso firmado actual de Supabase Storage. Los rechazos HTTP del servidor, especialmente 403, no se silencian mediante fallback. Los adjuntos no-audio permanecen en Storage.
- El endpoint por defecto en la app es `http://127.0.0.1:8788`. `window.BANDABASE_AUDIO_SERVER_URL` permite configurarlo para un host HTTPS futuro. El valor de Funnel aún no se conoce/configura; mientras tanto, este modo solo apunta a un servidor en la misma computadora. El acceso desde dispositivos externos queda pendiente.
- Prueba manual previa de extremo a extremo del servidor (desde la página desplegada con sesión real): ticket HTTP 200, HEAD 200, MIME `audio/flac`, Content-Length 11.441.359, Range 206 y 1024 bytes recibidos; el FLAC se reprodujo audiblemente en un reproductor temporal. Esto no valida todavía los controles finales de la interfaz.
- No se cambiaron datos, tablas, `storage_path`, políticas, RLS, Storage ni migraciones.
- **CI de la PR aprobada:** workflow [Tests #41720921806](https://github.com/Teliu-p/BandaBase/actions/runs/41720921806) en `f6440040196e25553a5eb4ed73b6e11b300e028a`: `npm test`, ESLint `no-undef` y Playwright/Chromium (14 pruebas) pasaron. Tras el merge, [Tests de main #41721358288](https://github.com/Teliu-p/BandaBase/actions/runs/41721358288) y [Pages #41721358287](https://github.com/Teliu-p/BandaBase/actions/runs/41721358287) también pasaron.
- Pendiente: prueba autenticada con los controles finales de Materiales/Comentarios/Propuestas en la web desplegada y configuración de Funnel para probar el acceso desde una segunda computadora.

## 15. Configuración de acceso mediante Tailscale Funnel (2026-11-03)

- El host Windows tiene Tailscale 1.104.5 conectado como `laptop-2pepu3jl`. Funnel se inició en primer plano y publicó `https://laptop-2pepu3jl.tail831d95.ts.net/` como proxy de `http://127.0.0.1:8788`.
- Verificación manual: `/health` por HTTPS respondió `ok=true`; el POST sin credenciales a `/api/ticket` devolvió 403 local y público, con el mismo cuerpo «Falta la sesión autenticada de BandaBase.»; el preflight OPTIONS desde el origen de GitHub Pages respondió 204 y permitió los encabezados Authorization/Content-Type y el método POST.
- El usuario confirmó reproducción normal desde el reproductor habitual de Materiales en la computadora anfitriona. Esto valida la interfaz de esa computadora, no todavía el acceso desde otro equipo.
- PR #137 (`funnel-audio-config-20261103`) quedó fusionada en main como `678c218ac591f25d022d760280249158cfddefd8`. Añade `src/audio-server-config.js`, cargado antes de `attachment-access.js`, y configura el hostname HTTPS. La regresión comprueba el orden y el uso de ese hostname. Tests [#41723820635](https://github.com/Teliu-p/BandaBase/actions/runs/41723820635) y Pages [#41723820206](https://github.com/Teliu-p/BandaBase/actions/runs/41723820206) pasaron.
- Pendiente: verificar reproducción autenticada desde otra PC y fallback a Storage cuando el host esté apagado. Mantener abiertas las ventanas del servidor Python y de Funnel para la prueba.
- No se modificó Supabase, RLS, Storage, esquema, datos ni migraciones.


## 16. Resultado de integración y despliegue Funnel (2026-11-03)

- PR #137 quedó fusionada en main como `678c218ac591f25d022d760280249158cfddefd8`; el HEAD se verificó después del merge.
- Tests de main [#41723820635](https://github.com/Teliu-p/BandaBase/actions/runs/41723820635) pasaron incluyendo regresiones, ESLint no-undef y smoke tests con Chromium. GitHub Pages [#41723820206](https://github.com/Teliu-p/BandaBase/actions/runs/41723820206) completó build y deploy con éxito.
- La aplicación carga `src/audio-server-config.js` antes de `src/attachment-access.js`, por lo que el resolutor utiliza el hostname HTTPS de Funnel. Se mantiene el envío del JWT de sesión y la consulta con RLS del servidor.
- Pendiente exclusivamente la prueba autenticada de reproducción desde una segunda computadora. El usuario debe mantener encendidos/despiertos el equipo anfitrión, el servidor Python y Funnel.
- No se modificó Supabase, RLS, Storage, esquema, datos ni migraciones.

## 17. Fallback de Storage con Funnel/servidor local no disponible (2026-11-04)

- Al probar desde una segunda computadora cuando el host estaba apagado, el usuario observó que los audios dejaron de reproducirse. No se obtuvo el código HTTP real del intento que falló, por lo que no se afirma que el proxy haya respondido necesariamente 502.
- La inspección del resolver de main encontró que un fallo de red/timeout y HTTP 409 activaban el fallback a Supabase Storage, pero cualquier otro HTTP no exitoso (incluidos 5xx del proxy) se convertía en error explícito y cortaba el flujo.
- PR #138 integró el fallback a Storage para HTTP 500–599. Los 4xx (incluido 403) siguen siendo errores explícitos. Se agregaron pruebas para 500, 502, 503 y 504.
- La hipótesis de 5xx como causa concreta del incidente todavía requiere una prueba real con el host apagado. El cambio es una corrección defensiva del camino de fallback.
- PR #138 se fusionó en `main` como `28cbe3141ea6924d7c2562b65c33f6edd7325d5e`. Tests de la PR [#41901884137](https://github.com/Teliu-p/BandaBase/actions/runs/41901884137), Tests de main [#41955423709](https://github.com/Teliu-p/BandaBase/actions/runs/41955423709) y despliegue de Pages [#41955423316](https://github.com/Teliu-p/BandaBase/actions/runs/41955423316) finalizaron correctamente.
- Revisión estática de la copia de `bandabase_audio_server.py` compartida en Library: `127.0.0.1` como bind, lista cerrada de rutas, 404 para rutas no reconocidas, sin directory listing ni rutas arbitrarias; ticket de medios validado por HMAC y expiración, emitido solo después de consultar el adjunto con el JWT del usuario contra Supabase/RLS. `server-config.json` y `library-manifest.json` quedan fuera de `LIBRARY_DIR`; el endpoint de medios solo resuelve claves opacas dentro de esa carpeta. El registro oculta los tickets de `/api/media/`.
- Los logs compartidos muestran solicitudes de escaneo a `/.env`, `/.aws/credentials`, etc. y a `/`, todas con HTTP 404. No hay evidencia en esos registros de que se haya servido un archivo. La auditoría es de la copia compartida, no de una lectura directa del archivo en Windows; no se verificaron ACL NTFS ni igualdad de hash con la instalación actual.
- Riesgos residuales observados en código: los tickets son bearer URLs válidas durante 60 minutos y no existe rate limiting de aplicación. No se modificó el servidor local en esta PR ni se alteraron datos, esquema, RLS o Storage.
- No se modificó Supabase, RLS, Storage, datos ni migraciones.


## 18. Audio de Materiales solo en biblioteca local (rama en preparación)

- Decisión solicitada: que los audios de Materiales no utilicen Supabase Storage ni como destino de subida ni como respaldo de reproducción. Solo se requiere validar el flujo desde la PC anfitriona; no se hará una prueba obligatoria desde otra computadora.
- En la rama `feat/material-audio-local-only-20261104`, `src/materials-save.js` crea filas de `material_attachments` con `storage_path = local:<clave-opaca>` y envía el archivo por HTTPS al servidor local. No llama a `storage.from("materials").upload` para audio. Los archivos no-audio de Materiales mantienen Storage.
- `src/attachment-access.js` no recurre a Storage para audio de `material_attachments` ante 409, 5xx ni error de red; muestra un error explícito. Audio de Comentarios/Propuestas conserva el fallback previo. La vista identifica audios por MIME, extensión y prefijo `local:`.
- El nuevo servidor Python (versión 0.3) acepta `POST /api/upload/<attachment_id>` y `POST /api/delete/<attachment_id>`. Upload valida JWT, fila bajo RLS y creador/admin del Material; escritura por streaming, temporal y reemplazo atómico dentro de `LIBRARY_DIR`; una clave ya existente no se sobrescribe y upload/delete por adjunto se serializan. Delete aplica RLS a la eliminación de la fila y elimina la copia local si está presente.
- Verificación real actual: `python -m py_compile` pasó y una prueba local HTTP aislada con Supabase simulado comprobó rechazo 403 sin sesión, upload 201, ticket 200, reproducción 200, Range 206, rechazo de sobrescritura 400 y delete 200. Esto no sustituye una prueba con JWT/RLS reales contra el proyecto ni una prueba del archivo instalado en Windows.
- La columna real `public.material_attachments.storage_path` es text; no requiere migración. Las políticas RLS reales permiten select a miembros y escritura al creador/admin. `is_band_admin(uuid)` existe y `authenticated` puede ejecutarla. No se cambiaron RLS, esquema, datos ni objetos Storage durante la preparación.
- Los audios existentes en Storage no se migran ni borran automáticamente. Si no están ya en la biblioteca local/manifest, no se reproducirán desde Materiales hasta volver a adjuntarlos desde la PC anfitriona. Las copias antiguas de Storage quedan intactas. Al borrar desde Materiales, si el servidor local está apagado, la compensación puede quitar la fila y dejar un archivo local huérfano que deberá limpiarse más adelante.
- Pendiente: revisión final, CI/Pages de la PR y prueba manual desde la misma PC anfitriona. El usuario todavía debe reemplazar manualmente `C:\\BandaBaseAudio\\bandabase_audio_server.py` por el archivo Python entregado; no está instalado remotamente desde GitHub.


## 19. Resultado final: audio de Materiales local-only (2026-11-05)

- PR #140 integrada en \`main\` como \`55ebb0ebc141f32c7276820617c74567d922650e\`: [PR #140](https://github.com/Teliu-p/BandaBase/pull/140).
- Tests de main [#41960155461](https://github.com/Teliu-p/BandaBase/actions/runs/41960155461) y despliegue GitHub Pages [#41960155134](https://github.com/Teliu-p/BandaBase/actions/runs/41960155134) terminaron correctamente en ese SHA.
- Audio de Materiales: nuevo guardado en biblioteca local por servidor autenticado; lectura exclusivamente local, sin fallback a Storage en error de red, HTTP 409/5xx o host apagado. Eliminación local con RLS. Archivos no-audio de Materiales y audio de Comentarios/Propuestas continúan en Storage.
- El servidor actualizado v0.3 se entregó como archivo \`bandabase_audio_server.py\` en la conversación; requiere reemplazo manual en \`C:\\BandaBaseAudio\\bandabase_audio_server.py\`. Se debe conservar \`library/\`, \`library-manifest.json\`, \`server-config.json\` y \`backup/\`.
- Verificación del script entregado: \`py_compile\`; prueba HTTP aislada con Supabase simulado (403 sin sesión, upload 201, ticket 200, Range 206, clave existente no sobrescrita 400 y delete 200). Aún falta ejecutarlo instalado en Windows con la sesión real de Supabase; esa será la prueba final desde la PC anfitriona, sin requerir otro dispositivo.
- No se ejecutaron migraciones ni se modificaron esquema, RLS, filas ni objetos de Storage. Audios históricos subidos a Storage quedan intactos; si no tienen copia en biblioteca/manifest, hay que volver a adjuntarlos desde el host para usarlos en Materiales. No hacer borrado masivo del bucket.

## Resultado — arrastre de audio con vista previa inline real (2026-11-05)

- PR #143 quedó integrada en `main` mediante squash merge, commit `e3830846b478004bb8d1611910cc58007ffeb785`: [PR #143](https://github.com/Teliu-p/BandaBase/pull/143).
- La vista previa es un `span.material-audio-drop-placeholder` sombreado dentro del flujo editable. Su ancho incluye el tamaño del chip y las separaciones laterales; mientras se arrastra se mueve por el renglón y desplaza realmente el texto. Al cambiarlo de lugar, el texto recupera el espacio anterior.
- El audio original se conserva separado durante el gesto. Al soltar, se coloca el mismo nodo DOM donde estaba el sombreado; ante `pointercancel`, se restaura el audio y los espacios originales en el punto de origen.
- CI de la PR pasó `npm test`, ESLint/no-undef y los smoke tests de Chromium: [Tests #42072480690](https://github.com/Teliu-p/BandaBase/actions/runs/42072480690). Se verificaron selección múltiple, reordenamiento entre chips después de reacomodar el renglón de origen, desplazamiento progresivo del sombreado en el renglón destino, ubicación final entre caracteres, identidad del adjunto y restauración al cancelar.
- Los workflows del merge en main también pasaron: [Tests #42072659164](https://github.com/Teliu-p/BandaBase/actions/runs/42072659164) y [GitHub Pages #42072657702](https://github.com/Teliu-p/BandaBase/actions/runs/42072657702).
- No hay cambios de esquema, migraciones, RLS, Storage ni operaciones sobre datos de Supabase.


## 20. Resultado final — movimiento directo de cualquier archivo en Materiales (2026-11-05)

- PR #144 integrada en `main`: https://github.com/Teliu-p/BandaBase/pull/144. Squash merge `858271ba90576ba3211305c17f06ec7285eeb29d`.
- La implementación anterior (#143) movía únicamente audio y no expresaba bien el gesto pedido. La especificación final es arrastrar cualquier chip de archivo con el botón izquierdo hacia cualquier posición horizontal o vertical del editor, no simular teclas Espacio/Backspace.
- Durante el arrastre, una copia visual del chip acompaña al puntero y un placeholder sombreado ocupa el punto de destino dentro del flujo editable. El texto se redistribuye alrededor del espacio provisional. Al soltar dentro del editor se coloca el mismo nodo DOM original, sin duplicarlo; cancelar o soltar fuera restaura el punto de origen.
- Los enlaces web no entran en el movimiento; el alcance es cualquier adjunto de tipo archivo, incluidos audio y PDF.
- Regresión Chromium: arrastra un PDF no-audio y comprueba que el chip visual sigue al puntero, que el placeholder se desplaza y empuja el texto, que el archivo queda entre los caracteres esperados y que se conserva la identidad DOM. Se mantienen cobertura de audio, orden y restauración al cancelar.
- Tests de PR [#42085812268](https://github.com/Teliu-p/BandaBase/actions/runs/42085812268), Tests de main [#42085984629](https://github.com/Teliu-p/BandaBase/actions/runs/42085984629) y Pages [#42085984089](https://github.com/Teliu-p/BandaBase/actions/runs/42085984089) pasaron en los SHAs correspondientes.
- No se modificaron Supabase, esquema, migraciones, RLS, Storage, datos ni servidor Python. La validación de interacción automatizada pasó; falta únicamente la comprobación manual del usuario en la interfaz publicada.


## Resultado — alinear el sombreado con el cursor real (2026-11-05, PR #145 integrada)

- El usuario reportó que, pese a la generalización de PR #144, al arrastrar el audio el destino aparecía al comienzo del renglón, no en la coordenada horizontal del puntero; eso obligaba a insertar espacios después del drop. La validación anterior no había exigido coincidencia geométrica entre cursor y placeholder, por lo que esa regresión pudo pasar.
- Causa técnica abordada: el destino usaba primero una aproximación propia a partir de rectángulos de caracteres; la función puede elegir una posición distinta del caret real cuando el contenido está formado por spans/bloques o el renglón cambia durante el arrastre.
- Corrección propuesta: pedir primero al navegador el caret en `clientX/clientY` mediante `caretPositionFromPoint` o `caretRangeFromPoint`; usar la geometría antigua solo cuando no haya un caret nativo válido. Volver a calcular el destino en `pointerup` con las coordenadas finales.
- Pruebas reforzadas: se exige que el borde izquierdo del sombreado quede a no más de 2 px del caret objetivo, tanto al mover un PDF como al mover un audio FLAC; también se verifica que al soltar la separación real del texto coincide con ese caret.
- PR #145 integrada mediante squash en `main` como `7a736fde56c84d2c945e6d0bfac24a87312d1ddd`: https://github.com/Teliu-p/BandaBase/pull/145. Tests de la PR [#42088181209](https://github.com/Teliu-p/BandaBase/actions/runs/42088181209) y Tests de main [#42088380247](https://github.com/Teliu-p/BandaBase/actions/runs/42088380247) pasaron; Pages [#42088379801](https://github.com/Teliu-p/BandaBase/actions/runs/42088379801) completó el deploy sobre el mismo SHA.


- Validación automatizada final: la prueba de audio coloca el placeholder a no más de 2 px del caret elegido y verifica el texto exacto a ambos lados tras soltar; también se repite para un PDF no-audio. No se modificó Supabase, Storage, RLS, datos, migraciones ni el servidor Python. Falta únicamente la confirmación manual del usuario en la web ya publicada.


## Corrección del destino y estabilidad del renglón al arrastrar (2026-11-05, PR #146 abierta)

- El usuario confirmó que PR #145 no resolvía el caso real: el audio y el sombreado seguían yéndose al extremo izquierdo del renglón aunque el puntero estuviera más a la derecha.
- Se encontraron dos fallos complementarios. Primero, `getMaterialComposerDropTargetAtPoint` aceptaba cualquier caret nativo dentro del editor aunque no coincidiera horizontalmente con el puntero. Segundo, al comenzar el gesto, el chip original se reemplazaba por un marcador `display:none`: el renglón de origen colapsaba y el contenido siguiente cambiaba de posición vertical mientras el puntero seguía en las coordenadas originales.
- PR #146, rama `fix/material-drag-drop-geometric-hit-test-20261105`, corrige ambos: hit-testing geométrico primero con rectángulos reales de caracteres/chips; caret nativo solo como respaldo en zonas sin texto visible; y clon oculto del chip original que conserva su tamaño/huella inline durante el gesto. El clon de origen se excluye del hit-testing y la anchura reservada incluye solo los espacios literales que efectivamente se retiran.
- La regresión Chromium fuerza las APIs nativas a devolver falsamente el inicio del texto, usa contenido enriquecido con ajuste de línea, exige que el renglón de origen conserve su altura, comprueba la separación exacta de los caracteres antes/después y conserva la identidad DOM del audio. En el test, la altura del renglón quedó en 25,59375 px antes y durante el arrastre, y el placeholder quedó a 0,016 px del caret medido.
- CI de PR [#42092923727](https://github.com/Teliu-p/BandaBase/actions/runs/42092923727) pasó: 18 smoke tests de Chromium, incluidos los casos de archivos/audio, más pruebas existentes, sintaxis y ESLint/no-undef.
- Estado: PR #146 abierta, todavía no fusionada ni publicada. Pages queda pendiente de merge/deploy y la confirmación manual del usuario en su navegador todavía es necesaria. No se modificó Supabase, Storage, RLS, datos, migraciones ni servidor Python.


## Reconstrucción completa del arrastre de adjuntos (2026-11-05, rama nueva)

- El usuario confirmó que el comportamiento seguía incorrecto incluso después de las PR #141–#146 y pidió reiniciar la función. Las PR fusionadas no se borran del historial GitHub; esta rama reemplaza su implementación activa.
- Se conserva la selección múltiple de archivos de PR #141: `#materialPendingFile[multiple]` y validación/inserción secuencial siguen intactas.
- Se retiró el motor de movimiento con Pointer Events, su cálculo geométrico propio, el ghost movido por JavaScript y las variables asociadas. La nueva implementación usa el flujo nativo del navegador `dragstart/dragover/drop/dragend`; el caret se consulta en las coordenadas nativas del evento. Si no existe un rango válido, no se acepta el destino.
- Durante el gesto, el elemento original continúa conectado como fuente nativa del drag, fuera del flujo visual; un clon invisible conserva el ancho del origen y un placeholder inline reserva el destino. El mismo nodo original se inserta al soltar; `dragend` restaura el origen si no hubo drop válido.
- Pruebas E2E nuevas simulan gesto real con mouse down/move/up y comprueban `dragstart`, `dragover`, caret bajo puntero, separación de texto, identidad del nodo y restauración al cancelar. CI de PR [#42098206552](https://github.com/Teliu-p/BandaBase/actions/runs/42098206552) pasó con 18 pruebas de Chromium (incluyendo PDF, audio, cancelación y multiselección), más sintaxis y ESLint/no-undef.
- PR #147 está abierta y aún no está publicada; Pages y confirmación manual quedan pendientes. No se modificó Supabase, Storage, RLS, datos, migraciones ni servidor Python.

## 21. Protección de autoedición de participantes en Listas (PR #149, 2026-11-06)

- Revisión de producción en solo lectura: band_list_items tiene una única política UPDATE (band_list_items_update_control), consolidada por 20261020232312_harden_storage_and_list_item_policies.sql. No se debe volver a aplicar la antigua migración de PR #98 ni recrear la política duplicada.
- La función actual private.prevent_manager_list_item_edit() ya protegía algunos cambios hechos por responsables, pero no restringía todos los campos que un integrante normal podía modificar en su propia fila mientras estaba Anotado.
- En el estado documentado al 2026-11-06, PR #149 proponía la migración 20261106210000_harden_band_list_item_self_service_guard.sql. La migración no modifica la política RLS: limita la autoedición a participation_instruments, conserva el control de estado de responsables y reconoce la auto-confirmación interna por la profundidad del stack de triggers (pg_trigger_depth()), sin modificar la función actual de auto-confirmación. Un responsable que también participa conserva la edición de sus propios instrumentos.
- El test de PostgreSQL reproduce primero el cambio de título no autorizado con el trigger anterior. Después aplica la migración en un PostgreSQL 17 descartable y comprueba admin, creador, responsable, participante, usuario externo, papelera, confirmación manual, auto-confirmación y rechazo de status=NULL por responsable. En el último CI del commit de código `1d38cac5d179fdb98ab97f21a9beb3c264b88401`, el run #42328986494 pasó en ambos jobs: `database-policy` (PostgreSQL 17) y `test` (npm test, ESLint/no-undef y 18 smoke tests de Chromium).
- La fixture de PostgreSQL reproduce la política UPDATE y los triggers relevantes observados en producción; no es una restauración completa de producción ni una prueba sobre datos reales.
- La prueba tests/db/band_list_item_self_service_restore_validation.sql se ejecutó satisfactoriamente en la restauración completa local: aplicó la función candidata y preparó dos listas temporales, comprobó RLS y triggers reales y terminó con ROLLBACK. No se dejó ningún cambio de esa prueba en la base restaurada.
- Validación E2E manual completada por el usuario con dos sesiones Auth independientes en la aplicación local: `saumerio40` como owner y `lopenzio50` como member. El usuario confirmó que ambas cuentas iniciaron sesión y que las pruebas de autoedición de instrumentos, bloqueo de auto-confirmación directa y protección de la participación de terceros funcionaron según lo esperado.
- Estado histórico al 2026-11-06: PR #149 quedaba lista para revisión en `fix/band-list-self-service-guard-20261106`; aún no estaba fusionada ni desplegada. Ese estado fue superado el 2026-11-07; véase la sección 22. PR #98 sigue siendo una propuesta antigua y no debe fusionarse tal cual.
- Validaciones técnicas y E2E previstas para esta corrección: completadas en el entorno local en la fecha de esta anotación. El merge, la aplicación en producción y la corrección final del historial se registran posteriormente en la sección 22. No ejecutar `db push` para este caso.


## 22. Cierre de PR #149 y estado operativo (2026-11-07)

- HEAD actual de `main`: `5d003055e5067cb3bfdb53c8c54bcdd9b073eaf9`. PR #149 se fusionó como ese commit. PR #150 se fusionó como `67a226a0e325fffd61fd60226e7e7c4c47267c54`; PR #151 como `e4a63fb65bf82c07b7fd7af00edae8603a77524e`.
- CI de main y Pages pasaron para HEAD `5d00305`: [Tests #42417389301](https://github.com/Teliu-p/BandaBase/actions/runs/42417389301) y [Pages #42417389142](https://github.com/Teliu-p/BandaBase/actions/runs/42417389142). El usuario confirmó manualmente la posición exacta de arrastre de #150 y el refresco Realtime entre dos sesiones de #151.
- Migración de permisos #149: `20261106210000_harden_band_list_item_self_service_guard.sql`. La función de trigger esperada está en producción y `manager_list_item_edit_guard` está habilitado. También están habilitados los triggers de auditoría, auto-confirmación, sincronización de repertorio y validación de cupos. `band_list_items` mantiene una sola política UPDATE, `band_list_items_update_control`.
- Se corrigió el historial remoto: el registro creado por la aplicación inicial bajo versión automática `20261107214735` se marcó como reverted y la versión real del archivo `20261106210000` como applied, con `supabase migration repair`. La consulta final de `supabase migration list --remote` mostró que local y remoto coinciden en las 61 versiones. Esta operación solo corrigió metadatos; no volvió a ejecutar ni revertir SQL. No ejecutar `db push` para este caso.
- CI específico de PR #149: [run #42328986494](https://github.com/Teliu-p/BandaBase/actions/runs/42328986494), con los jobs PostgreSQL 17 aislado y test general exitosos. La validación del restore-lab terminó en `ROLLBACK`. La prueba manual de dos sesiones se hizo en la copia local; no se afirma que se haya repetido en producción.
- Inspección de producción de solo lectura: proyecto ACTIVE_HEALTHY; 28 tablas públicas con RLS; 74 políticas públicas; 20 tablas publicadas en Realtime; 61 versiones distintas en `schema_migrations`, sin duplicados; bucket `materials` privado, límite 52.428.800 bytes (50 MiB).
- No hay datos activos adecuados para reproducir todas las ramas de permisos en producción: las tres listas existentes tienen `deleted_at`, cero listas activas, cero responsables asignados y tres filas `member` ya confirmadas. No se modificaron esos datos ni se sembraron filas de prueba.
- Asesores Supabase observados: `is_band_member(uuid)` y `get_proposal_vote_stats(uuid[])` son las dos funciones SECURITY DEFINER accesibles a `authenticated`. `is_band_member` se usa desde 52 expresiones RLS; revocar EXECUTE puede romper lecturas/escrituras legítimas. `get_proposal_vote_stats` es invocada desde `src/proposals-data.js` y devuelve solo conteos agregados de propuestas activas en bandas donde el caller es miembro activo. Ambas tienen `EXECUTE` para authenticated/service_role, no para anon; sus relaciones/llamadas están cualificadas por esquema y los clientes no tienen CREATE en `public`. Los avisos del linter son reales pero, con estas definiciones, no demuestran por sí solos una exposición de datos; revisar cualquier ajuste con pruebas de RPC/RLS. La protección de contraseñas filtradas sigue desactivada. Los 11 grupos de políticas permisivas se explican principalmente por operaciones separadas de edición, papelera y restauración, por el control de owner frente a autoedición o por SELECT adicional a creador/admin mediante políticas `ALL`. Hallazgo de rendimiento concreto: `songs_select_active_or_admin` queda totalmente subsumida por `songs_select_active_or_own_trash_or_admin`; es candidata a limpieza posterior, no se eliminó. Hay 33 índices marcados sin uso observado; no se eliminó ninguno porque los contadores reflejan un proyecto de poco tráfico y deben contrastarse con las cargas previstas. El asesor de salud no devolvió hallazgos. La protección de contraseñas filtradas queda como mejora pendiente de configuración de Auth.
- PR #98 permanece abierta como borrador obsoleto: no fusionar su SQL porque parte de una política UPDATE duplicada ya eliminada por `20261020232312`. PR #148 permanece abierta como diagnóstico de caret; la prueba manual aceptada en PR #150 resolvió el problema que investigaba, pero no se cambió su estado.


## 23. Limpieza de política SELECT redundante de Canciones (PR #153 aplicada, 2026-11-07)

- Inspección de producción encontró dos políticas permisivas SELECT para `public.songs`: `songs_select_active_or_admin` y `songs_select_active_or_own_trash_or_admin`. Ambas requieren pertenencia activa a la banda. La segunda incluye todos los casos de la primera (canciones activas o cualquier canción para owner/admin) y suma la papelera propia (`deleted_by = auth.uid()`). Por tanto, la primera estaba lógicamente contenida en la segunda.
- La migración histórica `20261007225000_allow_users_to_complete_soft_delete.sql` ya había ordenado eliminar la primera; el catálogo actual conservaba ambas. No se reejecutó la migración histórica.
- PR #153 se fusionó como `73da35c32f1cfab99381e8a4d8d4347bb3b3d510`. La migración nueva `20261107231924_remove_redundant_songs_select_policy.sql` ejecutó únicamente `DROP POLICY IF EXISTS songs_select_active_or_admin ON public.songs`.
- Supabase generó la versión `20261107231924` al aplicar la migración. El archivo de Git se renombró con ese prefijo para alinear el seguimiento del CLI y la versión remota; no se editó manualmente `schema_migrations` ni se necesitó `migration repair`.
- Pruebas CI [#42424616317](https://github.com/Teliu-p/BandaBase/actions/runs/42424616317): jobs `test` y `database-policy` exitosos. La regresión PostgreSQL 17 compara los IDs visibles antes/después para admin, dos miembros con papelera propia/ajena, miembro de otra banda e integrante inactivo; el test termina con `ROLLBACK`.
- Verificación posterior en producción: solo queda `songs_select_active_or_own_trash_or_admin` para SELECT en `songs`; se mantiene su expresión original. El linter de rendimiento pasó de 11 a 10 grupos de políticas permisivas; los 33 índices no usados permanecen sin cambios. El asesor de salud devolvió cero hallazgos.
- Alcance: una política permisiva eliminada; sin cambios a datos, columnas, funciones, grants u otras políticas.

## 24. BPM fraccionario y comprobación de la interfaz móvil (PR #155, 2026-11-08)

- La migración `20261108055107_support_decimal_song_bpm.sql` está aplicada en producción y su versión coincide con el archivo de esta rama. Cambió `public.songs.bpm` y `public.songs.original_bpm` de `integer` a `numeric(5,2)`; no alteró la condición `songs_bpm_positive_check` (rango de 1 a 400) ni filas deliberadamente.
- Antes de la conversión había 201 canciones, 20 con BPM, cuyos valores iban de 67 a 200; `original_bpm` estaba vacío en todas las filas. La conversión de `integer` a `numeric(5,2)` conserva esos valores y NULLs.
- En los cuatro campos BPM de alta, edición, referencia original y metrónomo se usa `step="0.01"` e `inputmode="decimal"`. Los cálculos del metrónomo ya usan `Number` sin truncar; Tap tempo ahora redondea a dos decimales.
- CI de PR #155: run [#42452516755](https://github.com/Teliu-p/BandaBase/actions/runs/42452516755), jobs `test` y `database-policy` exitosos. El job DB ejecuta la migración sobre PostgreSQL descartable y confirma que se conservan valores enteros/NULL, que se aceptan `123.45`/`121.75` y que se rechaza `400.01`. Chromium pasó 26 smoke tests, incluido un viewport de 360×800 sin desbordamiento horizontal y con sincronización entre el campo de canción y el del metrónomo.
- Prueba adicional de producción: un UPDATE temporal con `123.45` y `121.75` devolvió ambos decimales y terminó con `ROLLBACK`; no se alteró una canción real.
- Límite: el viewport de Chromium no sustituye una prueba física en Android/iOS ni una prueba de reproducción real desde otra red. Tampoco corrige la deriva que puede producir una grabación con tempo variable: el metrónomo sigue una cuadrícula BPM fija y no analiza la forma de onda.


## 25. Robustez del transporte de audio local (2026-11-09, pendiente de prueba móvil)

- Rama de trabajo: `fix/material-audio-connection-retries-20261109`. El cliente de `src/attachment-access.js` amplía el timeout de obtención del ticket local de 2,5 a 8 segundos y reintenta una sola vez los fallos transitorios de red/timeout y HTTP 5xx. Los errores 4xx, incluido 403, mantienen su tratamiento explícito.
- El reintento no habilita Storage para audio de `material_attachments`. El flujo sigue siendo local-only; no se cambian RLS, Auth, permisos, metadatos de adjuntos ni filas de producción.
- Servidor Python 0.5 entregado como archivo separado para `C:\\BandaBaseAudio\\bandabase_audio_server.py`. Añade keep-alive HTTP/1.1, caché privada breve para audio, validadores de recursos, comportamiento más tolerante para `Range`, soporte de `If-Range` y diagnóstico de transferencias incompletas/desconectadas. Conserva binding a `127.0.0.1`, tickets HMAC, validación JWT/RLS, límites de tamaño y rutas de upload/delete existentes.
- Prueba local aislada del servidor: pasó `py_compile` y pruebas HTTP para GET completo, rangos abiertos/sufijo, HEAD con Range, fallback de rangos múltiples/malformados, 416, If-Range con ETag, 304, keep-alive, 24 solicitudes Range concurrentes y OPTIONS. No se consultó ni modificó Supabase.
- Pendiente: integrar CI del cambio cliente y realizar prueba física desde Android con datos móviles y Wi‑Fi. La prueba local no mide la velocidad de subida del host ni confirma que un corte de Funnel se recupere sin intervención. No declarar resuelto el síntoma de audio entrecortado hasta esa validación.


## 2026-11-09 — precarga de reproducción agrupada (rama en validación)

- Rama `fix/material-audio-group-prebuffer-20261109`, basada en `2fd706581c40ada7a724ed674167c8e18e7268a0`.
- Cambios propuestos: precarga temporal `auto` sólo al iniciar reproducción agrupada, espera de `readyState >= HAVE_FUTURE_DATA` (`canplay`) en el playhead alineado, vuelta a `metadata` antes de Play, timeout de 15 s y búsqueda con previsualización durante el arrastre / seek al soltar.
- Objetivo: evitar que los grupos comiencen antes de que todas las pistas tengan datos y reducir solicitudes Range canceladas por sucesivos eventos `input` del deslizador.
- Todavía no verificado en CI ni manualmente en teléfono. La reproducción real debe comprobarse con un grupo de 2–4 pistas y saltos largos.


## 2026-11-09 — preparación local completa de audio (PR #157, fotografía previa a su merge del 2026-11-12)

- Se añadió `src/material-audio-cache.js` y su etiqueta de carga antes de `materials-view.js`. La función guarda audios completos en OPFS mediante streaming y no marca una copia como preparada hasta cerrar el archivo y escribir el registro JSON. HTTP parcial (206), longitud incompleta y errores de escritura se rechazan.
- El panel del reproductor permite preparar una pista o todas las pistas del grupo seleccionado, con progreso; también permite quitar las copias locales cuando las pistas están pausadas. La descarga del grupo es secuencial.
- `ensureAudioUrl` y el resolver de marcadores priorizan las copias locales preparadas. Se conservan el reproductor y el playhead usados por grupos, marcadores, velocidad y metrónomo; no se introdujo un reproductor paralelo. Las pistas no preparadas siguen con streaming.
- CI y validación de dispositivo real pendientes para este commit. Aún no se ha verificado de oído con pistas reales ni en Android físico. Cada cuenta autenticada/dispositivo debe preparar sus propias copias; el registro OPFS comprueba el ID de la cuenta. Borrar los datos del sitio borra OPFS.
- No se cambió el esquema, RLS, Storage ni el servidor Python de audio.


## 26. Cuota preventiva de Storage (fotografía inicial de rama del 2026-11-10; PR #159 integrada el 2026-11-12)

- Rama: `feat/storage-quota-guard-20261110`, desde main `cbefb667aff1e303358aa61ed091eb9937fcdaeb`.
- Proyecto remoto inspeccionado en solo lectura: un proyecto en la organización, estado `ACTIVE_HEALTHY`; un bucket privado `materials` con límite individual de archivo 50 MiB; una fila en `storage.objects` con metadata size 0 bytes en la consulta. Políticas RLS actuales sin cambios.
- Se propone tope acumulado de proyecto de 700.000.000 bytes en todos los buckets. Materiales no-audio, Comentarios y Propuestas se contabilizan; audio de Materiales guardado como `local:` queda fuera.
- El guard usa `metadata.size` medido por Storage al completar. `bandabase_upload_size` del cliente es solo una pista para el rechazo previo. Advisory xact lock serializa chequeos concurrentes.
- Pruebas aisladas cubren preflight, inserts, reemplazos, límite exacto, eliminación, tamaños ausentes, RPC solo para integrantes activos y dos subidas simultáneas. No se aplica migración a producción desde la PR.
- PR #157 (preparación OPFS) y PR #159 (cuota Storage) quedaron fusionadas en main. CI y Pages pasaron. La migración se aplicó y quedó registrada como `20261112204157`; la RPC de estado se verificó con el rol authenticated. El consumo actual en storage.objects es 0 bytes (un objeto de 0 bytes). No bloquea service_role, Dashboard/Studio ni proyectos adicionales creados fuera de BandaBase. La prueba audible con pistas reales en PC/Android sigue siendo una validación física, no sustituida por CI.


## 2026-12-30 — Agrupación inicial del catálogo por color (PR #166)

- La implementación inicial agrupó por color y título; quedó integrada en `b5aa65018ebd06f74c0dce9117a6a32622687459`.
- El cambio candidato actual sustituye la prioridad principal por el orden de géneros solicitado y conserva color/título como criterios secundarios.


## 2026-12-30 — Verificación del orden por género (PR #167)

- Se integró el orden de los géneros solicitados, conservando color y título como criterios secundarios. Commit `b9b1ec428edc13b7057c3cb008e2e7c769b6f866`.
- Tests post-merge y Pages finalizaron correctamente: [Tests 52692483555](https://github.com/Teliu-p/BandaBase/actions/runs/52692483555) · [Pages 52692482681](https://github.com/Teliu-p/BandaBase/actions/runs/52692482681).
- La aclaración posterior del usuario establece la prioridad completa género → intensidad → color → título; su ajuste está en preparación.


## 2026-12-30 — Orden del catálogo por género, intensidad y color (PR #168)

- La ordenación quedó integrada y publicada en `ff86c2139ee66716a7f6fc9ce13feafc9c8b00bb`.
- Prioridad aplicada: género (secuencia acordada) → intensidad válida ascendente 1–5 (sin valor al final) → color (sin color al final) → título ascendente.
- Tests post-merge [52693407519](https://github.com/Teliu-p/BandaBase/actions/runs/52693407519) y Pages [52693405845](https://github.com/Teliu-p/BandaBase/actions/runs/52693405845) terminaron correctamente para el mismo SHA.
- No se modificaron canciones, datos ni esquema de Supabase.


## 2026-12-31 — Historial de interpretaciones dentro de Listas (PR en preparación)

- Se implementa en `src/lists-history.js` una vista derivada desde las Listas, sin tabla nueva ni escritura a Supabase. Presenta recuentos por canción, fechas/listas e intérpretes; permite buscar y filtrar por cantante y género.
- Criterio de recuento: una interpretación por pareja Lista + canción. Repetir la canción dentro de un enganchado en la misma Lista no suma una segunda actuación; se conservan las posiciones de la Lista y se agrupan los intérpretes.
- La rama de trabajo es `codex/historial-listas`, basada en el HEAD verificado de `main` `55fb1f36dda0d8ba6b8c5f5b9d895d559d079139`. CI y Pages de esta rama aún deben verificarse; no está integrada ni publicada.


## 2026-12-31 — Historial de interpretaciones integrado (PR #174)

- La vista Historial quedó integrada en main mediante `3f2a7c589372d5a84dee356045f9ca4e403f3003`.
- El historial deriva los datos de las listas actuales y cuenta una sola interpretación por canción y Lista. Repeticiones dentro de un enganchado se agrupan sin alterar las posiciones originales.
- La prueba de regresión cubre deduplicación por Lista y conservación de actuaciones cuya canción ya no aparece en el catálogo activo. La suite completa de PR pasó en [run 53053005836](https://github.com/Teliu-p/BandaBase/actions/runs/53053005836).
- El workflow post-merge de main y el deploy de Pages para el SHA integrado están pendientes de verificación en esta fotografía.

## 2026-12-31 — Historial completo de interpretaciones (PR #176 integrada)

- PR [#176](https://github.com/Teliu-p/BandaBase/pull/176), integrada en main como `c526e6ef7bd186143a0dd78a992bfc798693c49c`.
- Se amplía el resumen con estadísticas por cantante (interpretaciones, canciones distintas y detalle canción × cantante), frecuencia de repetición, ranking de canciones repetidas, géneros y actividad por fecha/Lista. Las tarjetas por canción muestran el total y el recuento por cantante.
- Se corrigen los fondos blancos del historial: tarjetas, filtros, métricas y detalles usan los tokens de superficie y texto del tema oscuro `--bb-*`.
- No se cambia Supabase ni el criterio de recuento: una actuación por canción y Lista, con el mismo cantante deduplicado dentro de esa actuación.
- La lectura de solo consulta en producción del 2026-12-31 encontró 8 Listas `Culto 10hs`, 87 posiciones originales, 86 actuaciones únicas, 58 canciones, 4 cantantes y 86 asignaciones de cantante. Frecuencia: 36 canciones una vez, 17 dos veces, 4 tres veces y 1 cuatro veces. CI de la PR [53075146554](https://github.com/Teliu-p/BandaBase/actions/runs/53075146554) pasó con los cuatro jobs exitosos; el smoke test de navegador reportó 29 pruebas pasadas. Tests post-merge de main [53075256941](https://github.com/Teliu-p/BandaBase/actions/runs/53075256941) también pasó en los cuatro jobs. Pages sigue pendiente de verificación.
- Desglose verificado: Santy 43 actuaciones / 27 canciones; Evelyn 25 / 17; Palomito 16 / 16; Noe 2 / 2. Géneros (etiquetas superpuestas): Pop Rock 42, Gospel/Soul/Funk 16, Worship 15, Funk 6, Baladas 5, Ska 3, RyB 3, Himnos 3, Soft Rock 2 y Coritos menores 2. Fechas: 08/11 13, 15/11 10, 22/11 11, 29/11 11, 06/12 9, 13/12 11, 20/12 11 y 27/12 10 actuaciones. Canciones más repetidas: Levántate Señor (4); Al que es Digno, Digno de Alabar, Medley Yo quiero ver y Venció (3 cada una). Las 87 posiciones originales contienen una repetición dentro del enganchado; el total deduplicado sigue siendo 86.
