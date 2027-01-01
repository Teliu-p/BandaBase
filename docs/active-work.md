# BandaBase — handoff operativo vigente

**Corte:** 2026-12-30 (Argentina).  
**Repositorio:** [Teliu-p/BandaBase](https://github.com/Teliu-p/BandaBase)  
**Rama integrada:** `main`  
**HEAD de `main` verificado tras PR #172:** `adcbc430e0e3b7e593151b2faab6e0a342986e3b` — [commit](https://github.com/Teliu-p/BandaBase/commit/adcbc430e0e3b7e593151b2faab6e0a342986e3b). Tests post-merge [52831025521](https://github.com/Teliu-p/BandaBase/actions/runs/52831025521) y Pages [52831023732](https://github.com/Teliu-p/BandaBase/actions/runs/52831023732) exitosos.  
**Último cambio funcional integrado:** PR [#172](https://github.com/Teliu-p/BandaBase/pull/172), plantel musical independiente de cuentas e intérpretes por canción/fecha. Tests post-merge [52831025521](https://github.com/Teliu-p/BandaBase/actions/runs/52831025521) y Pages [52831023732](https://github.com/Teliu-p/BandaBase/actions/runs/52831023732) exitosos para `adcbc430e0e3b7e593151b2faab6e0a342986e3b`.  
**Historial de intérpretes:** cada canción de una Lista puede tener uno o varios intérpretes; ahora la identidad estable sale del plantel `band_people`, independiente de las cuentas `band_members`. El nombre se guarda como snapshot; la vinculación opcional con Auth no concede acceso.  
**Estado del catálogo:** orden jerárquico género → intensidad → color → título integrado y publicado.  
**Aplicación:** https://teliu-p.github.io/BandaBase/  
**Supabase project ref:** `evuwcikuxptrgzdzejov`.


> Este archivo es un handoff breve, no una fuente independiente de verdad. En cada sesión se debe comprobar el SHA de main y actualizar esta fotografía cuando cambie el estado. La inspección de este documento no sustituye consultar GitHub ni Supabase.

## 1. Estado operativo al 2026-12-30

- Migración remota `20261230200701_add_manual_band_people_roster` aplicada y registrada. Crea `band_people`, separa plantel musical de cuentas de acceso y extiende `band_list_item_singers` con `band_person_id`; la vinculación de cuenta es opcional. Validación temporal en producción por rol authenticated con rollback: alta por nombre y asignación a una canción de `27/12/2026` correctas; al finalizar quedó el plantel vacío y no quedó ninguna actuación temporal.
- Abril quedó desactivada en `band_members` sin borrar su cuenta Auth ni historial. Tu cuenta continúa como owner; Fiufiu permanece activo y no fue modificado.
- PR [#172](https://github.com/Teliu-p/BandaBase/pull/172) fusionada y desplegada; el plantel manual está disponible en Banda y el selector por nombre en Listas. Tests post-merge [52831025521](https://github.com/Teliu-p/BandaBase/actions/runs/52831025521) y Pages [52831023732](https://github.com/Teliu-p/BandaBase/actions/runs/52831023732) pasaron.
- Migraciones remotas de intérpretes por Lista aplicadas: `20261230072513_add_list_song_singers.sql` crea `band_list_item_singers`, la RPC SECURITY INVOKER y las políticas RLS; `20261230072611_harden_band_list_item_singer_privileges.sql` revoca los privilegios predeterminados del rol `authenticated` y concede explícitamente solo SELECT/INSERT/DELETE. En producción se verificó RLS habilitada, sin acceso SELECT para `anon`, sin UPDATE para `authenticated` y con Realtime activo.
- La migración de intérpretes no modifica `songs`, `song_singers` ni las filas existentes de `band_list_items`. La lista `27/12/2026` requiere cargar manualmente el/los cantante(s) por canción; no hay backfill porque el dato no se puede inferir con seguridad.
- La migración Supabase `20261228233424_add_song_intensity_and_fix_fractional_bpm` sigue aplicada: corrige los casts de `bpm` y `original_bpm` en `save_song_with_singers` a `numeric(5,2)`, y agrega `songs.intensity` opcional (`smallint`, 1–5).
- Evidencia de causa raíz: log PostgreSQL de producción del 2026-12-28 con `invalid input syntax for type integer: "71.03"`, originado en `save_song_with_singers`; la tabla ya tenía ambos BPM como `numeric(5,2)`.
- La interfaz de búsqueda, filtros sticky, formulario de creación cerrado, intensidad y volumen individual quedó integrada por PR #163 en `main` y desplegada mediante GitHub Pages. Test post-merge run [52410977397](https://github.com/Teliu-p/BandaBase/actions/runs/52410977397) exitoso; deploy Pages [52410975235](https://github.com/Teliu-p/BandaBase/actions/runs/52410975235) exitoso.
- Incidencia reportada tras PR #163: el formulario Nueva canción seguía visible al recargar. Causa raíz confirmada: `clearBandabaseSessionData()` en `src/app-auth.js` quitaba `hidden` de `#createSongCard` durante la recuperación de la sesión persistida. PR #165 la corrigió y quedó integrada/desplegada; Tests [52413854141](https://github.com/Teliu-p/BandaBase/actions/runs/52413854141) y Pages [52413852517](https://github.com/Teliu-p/BandaBase/actions/runs/52413852517) exitosos.
- Validación física pendiente: probar con pistas reales el volumen individual, niveles independientes durante reproducción grupal y comportamiento en Android/móvil. CI no sustituye esa prueba auditiva.

## 2. Estado integrado reciente

| Cambio | Estado integrado | Evidencia / nota |
|---|---|---|
| PR [#157](https://github.com/Teliu-p/BandaBase/pull/157) — preparar audios completos para reproducción | Fusionada en main como `f32dce863d09b2b8a15598c7b67cf8a6838e4be7` | OPFS, preparación individual/grupal secuencial, playback con el reproductor habitual. CI aprobada. Prueba audible con pistas reales en PC/Android sigue pendiente. |
| PR [#159](https://github.com/Teliu-p/BandaBase/pull/159) — límite de Storage de proyecto | Fusionada en main como `7ccfb3b0e4bd7ebc629fa020cb3414d1b8b6e061` | Límite de 700.000.000 bytes, avisos 70/85 %, preflight y defensa PostgreSQL RLS restrictive. |
| PR [#161](https://github.com/Teliu-p/BandaBase/pull/161) — alinear versión de migración | Fusionada; su merge commit es el HEAD actual | El archivo SQL ahora coincide con el tracking remoto `20261112204157`. No vuelve a ejecutar SQL. |

**CI y publicación del HEAD actual de main:** Tests [52703247567](https://github.com/Teliu-p/BandaBase/actions/runs/52703247567) y Pages [52703246356](https://github.com/Teliu-p/BandaBase/actions/runs/52703246356), ambos exitosos para `75f9027880af76725f957029e8f8c60cd6c7b7d7`.

## 2. Estado de audio — distinciones importantes

- Audio adjunto a Materiales: biblioteca del equipo anfitrión, servidor Python local y Tailscale Funnel; clave DB `local:`. No se guarda en Supabase Storage y no debe agregarse un fallback de Storage.
- Audio de Comentarios/Propuestas y adjuntos no-audio de Materiales: continúan usando el bucket privado de Supabase `materials`.
- “Preparar para reproducir”: guarda una copia completa en OPFS del navegador. La preparación es local a la cuenta, navegador y dispositivo; no se comparte automáticamente con otros integrantes/dispositivos. Las pistas no preparadas siguen usando streaming.
- Servidor local: versión entregada al usuario v0.5 en `C:\\BandaBaseAudio\\bandabase_audio_server.py`; escucha en localhost:8788 y Funnel configurado con hostname `laptop-2pepu3jl.tail831d95.ts.net`. El deploy de Pages no actualiza el archivo Python. Confirmar la versión instalada en el equipo antes de diagnosticar su comportamiento.
- El host debe estar encendido y con conexión para streaming/descargas desde la biblioteca local. La copia OPFS ya preparada puede reproducirse desde el navegador/dispositivo que la preparó sin depender de la transmisión del host durante esa reproducción.

## 3. Supabase — último estado comprobado

**Última verificación selectiva:** 2026-11-12. No se realizó una auditoría completa de todo el esquema el 2026-11-17.

- Proyecto observado `ACTIVE_HEALTHY`, PostgreSQL 17.11.
- Migración de cuota aplicada y registrada como `20261112204157`; archivo esperado: `supabase/migrations/20261112204157_enforce_storage_quota.sql`.
- Cuota app: 700.000.000 bytes (700 MB decimales) en todos los buckets; warning 70 %, crítico 85 %. La protección cubre subidas autenticadas por los caminos de la app, no operaciones privilegiadas con `service_role`, Studio/Dashboard ni proyectos extra.
- La consulta de la RPC de estado se probó bajo rol `authenticated` y exige membresía activa. En la lectura realizada había un objeto y 0 bytes sumados en `storage.objects`; volver a consultar antes de usar ese número como estado presente.
- El bucket `materials` seguía privado y con máximo individual de 50 MiB.
- Antes de cualquier cambio de DB: consultar el estado real y el historial remoto. No ejecutar `supabase db push`, `migration repair` ni SQL histórico a ciegas.

## 4. Pendientes reales / validaciones no sustituidas por CI

1. Prueba física audible de preparación y reproducción en PC Windows y Android: una pista y un grupo de stems; preparar, reproducir, pausar/reanudar, saltar, marcadores, velocidad y metrónomo sincronizado/calibrado. Registrar navegador, dispositivo y red. No declarar esta validación hecha hasta que el usuario la confirme.
2. Probar desde otra PC o teléfono y desde otra red el acceso autenticado al servidor local/Funnel, según el flujo que se quiera validar. El servidor local y la caché OPFS son cosas distintas.
3. Antes de retomar la precarga temporal de grupos registrada en la sección histórica del 2026-11-09 de `docs/current-state.md`, inspeccionar el código y el estado de su rama/PR; no asumir que ese experimento separado se fusionó con la preparación OPFS.
4. Revisar las PR antiguas que el filtro de PR abiertas devolvió al auditar el repositorio: [#148](https://github.com/Teliu-p/BandaBase/pull/148), diagnóstico temporal de caret (la necesidad funcional se considera superada por #150), y [#98](https://github.com/Teliu-p/BandaBase/pull/98), borrador histórico de política UPDATE (supersedido por la consolidación y PR #149). No fusionar ninguna sin revisar su estado/diff actual; considerar cerrarlas tras confirmar que no se necesitan como archivo.

## 5. Reglas de continuidad

- Empezar cada sesión con `AI_CONTEXT.md` y `docs/ai-work-protocol.md`; seguir luego la lista de lectura indicada allí.
- No confiar en este corte cuando el SHA real de main sea posterior.
- Registrar cada petición estable, decisión aprobada, causa raíz, limitación de prueba o pendiente en el documento especializado correspondiente, no solo en el chat.
- Cerrar cada PR con código y documentación sincronizados; dejar explícito qué no pudo probarse.


## 6. Último cambio funcional — orden jerárquico del catálogo (PR #168)

- Cadena aplicada: género según prioridad fija; intensidad ascendente 1–5 (sin valor al final); color (sin color al final); título ascendente.
- La búsqueda y los filtros se aplican antes de ordenar. Una canción con varios géneros priorizados se ubica una sola vez bajo el primero de la secuencia.
- La ordenación no muta `allSongs` ni modifica datos/esquema de Supabase.
- PR [#168](https://github.com/Teliu-p/BandaBase/pull/168), merge SHA `ff86c2139ee66716a7f6fc9ce13feafc9c8b00bb`. CI post-merge [52693407519](https://github.com/Teliu-p/BandaBase/actions/runs/52693407519) y Pages [52693405845](https://github.com/Teliu-p/BandaBase/actions/runs/52693405845): éxito.


## 7. Último cambio funcional — intérpretes por canción y fecha en Listas (PR #170)

- Cada ocurrencia de una canción en `band_list_items` puede tener uno o varios intérpretes en `band_list_item_singers`. Una misma canción puede registrar una persona distinta en cada Lista/fecha, sin modificar su ficha del catálogo.
- La interfaz muestra `Cantó esta fecha` y mantiene por separado `Cantantes habituales`. El editor aparece plegado en cada canción como `Editar cantantes de esta fecha`; permite marcar varios integrantes activos de la misma banda y guardar.
- Solo creador/admin de la Lista puede editar, coincidiendo con los permisos de edición de ítems canción. Los integrantes de la banda pueden consultar el historial. Un integrante ya asignado permanece visible por su nombre histórico aunque quede inactivo; se puede quitar, pero no volver a agregar si ya no está activo.
- El trigger captura el nombre en el momento de la asignación desde `band_members.display_name` o `profiles.full_name`. El UUID permite estadísticas futuras. El nombre no cambia si luego se edita el perfil o el integrante deja la banda.
- La tabla se publica en Realtime y su dominio de refresco es `lists`. La escritura usa RPC SECURITY INVOKER y RLS; no se concede UPDATE directo, ni acceso a anon/PUBLIC.
- PR [#170](https://github.com/Teliu-p/BandaBase/pull/170), merge SHA `75f9027880af76725f957029e8f8c60cd6c7b7d7`. CI post-merge [52703247567](https://github.com/Teliu-p/BandaBase/actions/runs/52703247567) y Pages [52703246356](https://github.com/Teliu-p/BandaBase/actions/runs/52703246356) exitosos.
- Validación no sustituida por CI: prueba manual autenticada de la nueva interfaz con dos cuentas aún no realizada en este corte. La prueba SQL de PostgreSQL 17 cubrió seguridad/RLS y snapshots; Chromium ejecutó los smoke tests existentes.


## 8. Último cambio integrado — plantel musical independiente de cuentas (PR #172)

- Nueva tabla `band_people`: id estable, nombre, estado activo y vínculo opcional `linked_user_id`. No crea usuarios, no invita y no concede acceso. Solo owner/admin administra; no hay hard delete, solo desactivación.
- En cada actuación nueva, `band_list_item_singers.band_person_id` identifica a la persona del plantel y `singer_name` conserva el nombre de esa fecha. Renombrar no reescribe el historial; futuras asignaciones usan el nombre nuevo. Vincular después con Auth no requiere rehacer actuaciones.
- El selector de cantantes de Listas usa nombres del plantel y admite varios. Registros antiguos solo por `singer_user_id` se preservan; el RPC nuevo solo reemplaza filas con `band_person_id`.
- Producción: migración real `20261230200701` aplicada; RLS/grants/Realtime verificados y prueba transaccional de alta/asignación revertida. La tabla `band_people` permanece vacía hasta que el usuario cargue los nombres.
- PR [#172](https://github.com/Teliu-p/BandaBase/pull/172), merge SHA `adcbc430e0e3b7e593151b2faab6e0a342986e3b`; Tests post-merge [52831025521](https://github.com/Teliu-p/BandaBase/actions/runs/52831025521) y Pages [52831023732](https://github.com/Teliu-p/BandaBase/actions/runs/52831023732) exitosos. El plantel está vacío hasta que el usuario cargue nombres.


## 2026-12-31 — Historial de interpretaciones dentro de Listas (PR #174 integrada)

- PR [#174](https://github.com/Teliu-p/BandaBase/pull/174) fusionada en main como `3f2a7c589372d5a84dee356045f9ca4e403f3003`.
- La vista Historial deriva los recuentos desde Listas, canciones e intérpretes existentes; incluye búsqueda y filtros por cantante/género. No agrega esquema ni modifica Supabase.
- Se cuenta una interpretación por canción y Lista; repeticiones de la misma canción dentro de un enganchado no suman dos veces. Las posiciones originales permanecen intactas y los intérpretes se agrupan.
- CI de PR [53053005836](https://github.com/Teliu-p/BandaBase/actions/runs/53053005836) exitoso para el HEAD final de la PR. Verificar el workflow post-merge y Pages para el SHA de main antes de considerar el despliegue completo.


## 2026-12-31 — Historial completo en revisión (PR #176)

- Rama `feat/historial-completo-20261231`, desde main `236c1eca4a7f3a33b8e20a240dc1e0cada3ecbf3`; PR [#176](https://github.com/Teliu-p/BandaBase/pull/176).
- Se amplió Historial con desglose por cantante y canción, resumen de intérpretes, frecuencia, ranking, géneros y actividad por fecha. Se corrigió el uso de colores que provocaba tarjetas blancas en el tema oscuro. El resumen distingue 87 posiciones originales de 86 actuaciones únicas.
- Supabase fue consultado en modo lectura: 8 listas Culto 10hs, 86 actuaciones únicas, 58 canciones, 4 cantantes; 86 asignaciones. No se ejecutaron escrituras ni migraciones.
- Tests específicos añadidos para deduplicar canciones y cantantes dentro de una misma Lista, comprobar el desglose por cantante y las superficies oscuras. La primera ejecución encontró una incompatibilidad en la forma de retorno y un stub DOM incompleto; ambos se corrigieron. Falta confirmar CI de la última revisión.
