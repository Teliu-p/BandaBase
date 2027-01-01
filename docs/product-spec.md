# Especificación funcional acordada para BandaBase

Este documento recoge objetivos y comportamientos comunicados por el usuario en conversaciones anteriores. **No todos los ítems se han vuelto a verificar contra main ni deben interpretarse como garantía de que la UI ya los implementa perfectamente.** Al trabajar en una funcionalidad, contrastar cada requisito relevante con el código y anotar diferencias en la PR.

## 1. Propósito

BandaBase organiza el trabajo musical de una banda de iglesia: catálogo, preparación de canciones, repertorio, materiales, listas de servicio/actividad, inscripción de integrantes, propuestas, votaciones y comentarios. La experiencia debe ser práctica en escritorio y móvil; la app debe evitar sorpresas y preservar contenido.

## 2. Canciones

- La creación requiere solamente el título. Artista, género, duración, BPM, métrica, color, intensidad y otros datos pueden completarse después.
- El formulario de creación permanece cerrado al abrir Canciones; solo se muestra al accionar «Agregar canción».
- El catálogo dispone de un buscador en vivo que consulta título, artista, género, cantante y datos musicales (BPM, métrica e intensidad), combinado con los filtros existentes.
- El buscador y los filtros quedan pegados debajo de la cabecera durante el desplazamiento por el catálogo, con ajuste para escritorio y móvil.
- La intensidad es un dato opcional entero de 1 a 5; aparece numéricamente junto al indicador de color en cada tarjeta de canción y puede editarse al crear o modificar la canción.
- “Preparación” es Lista o Pendiente y representa si la canción está lista para tocarse. Es independiente de estar en la sección Repertorio.
- Repertorio es derivado: si una canción pertenece a por lo menos una Lista activa, aparece en repertorio; al sacarla de todas las Listas activas, debe dejar de aparecer. No depender de un checkbox manual.
- Estado Activa/Inactiva es independiente de preparación y repertorio.
- Los géneros, artistas, cantantes y colores deben permitir filtros múltiples cuando corresponda.
- En el catálogo de Canciones, seguir esta prioridad de ordenamiento: (1) género, según la secuencia Pop Rock, Gospel/Soul/Funk, Reggaeton, Coritos Menores, Coritos Mayores, Baladas, Worship, Himnos y Boleros; (2) intensidad ascendente de 1 a 5, dejando las canciones sin intensidad después de las que sí tienen valor; (3) color, agrupando los mismos colores y dejando el color vacío al final; (4) título ascendente dentro del mismo grupo. Los géneros fuera de la secuencia van después, en orden alfabético; las canciones sin género quedan al final. Aplicar búsqueda y filtros antes de ordenar. Si una canción tiene varios géneros priorizados, ubicarla una sola vez bajo el primero según la prioridad definida.
- El selector de colores debe permanecer plegado o discreto hasta interacción; no ocupar espacio innecesario.
- Formulario móvil en orientación vertical: Título → Artista → Género → Duración → BPM → Métrica. No alterar el orden de escritorio horizontal sin necesidad.
- La comparación con la versión original debe mantener el panel de referencia oscuro, con duración/BPM/métrica/tonalidad a la izquierda y el editor de materiales de la versión propia siempre accesible a la derecha en escritorio.
- Metrónomo vinculado a BPM y métrica; el BPM por defecto interpreta la negra. Admitir BPM con hasta dos decimales en alta/edición de canciones, referencia original y metrónomo, también desde teclado decimal móvil; Tap tempo conserva dos decimales. Permitir otras subdivisiones, tap tempo y sincronización con valores editados. Si un metrónomo está activo, detenerlo al salir de Canciones.
- Cambios en comparación, cantantes o metrónomo no deben hacer desaparecer Materiales ni borrar sus contenidos.

## 3. Cantantes, tonalidades y perfiles

- Las canciones pueden tener relaciones normalizadas de varios cantantes/tonalidades; mantener compatibilidad con los campos heredados si el código actual los sigue usando.
- Los instrumentos o funciones de integrantes pueden influir en las opciones de participación de una Lista.
- En futuras funciones de cupos, el administrador debe poder ajustar fácilmente cuántos participantes se necesitan por instrumento. Un músico podría anotarse para más de una función (por ejemplo, cantar y tocar teclado), sujeto a la regla de la lista.
- La interfaz debe mostrar la elección del integrante claramente, y el servidor debe validar la relación con miembros activos.

## 4. Listas y participación

- Listas concentran la planificación de canciones y participación de músicos; no crear una sección separada de Ensayos sin una decisión explícita de producto.
- La sección Integrantes debe aparecer antes del Repertorio dentro del detalle de Lista.
- Los miembros pueden marcar intención/presencia y sus instrumentos; creador, administradores o responsables designados pueden confirmar la composición final según permisos definidos.
- La visibilidad pública de los nombres/estados de los que se anotan y de la lista final debe ser consistente con la experiencia acordada.
- Los responsables de lista deben administrarse explícitamente, y las operaciones de participantes/cupos deben conservar integridad y no permitir cambios de campos ajenos al permiso otorgado.
- Repertorio se sincroniza automáticamente desde listas activas.
- Cada canción incluida en una Lista puede registrar uno o varios intérpretes reales para esa fecha. El dato pertenece a la ocurrencia de la canción, no a su ficha habitual del catálogo.
- El plantel musical se mantiene en `band_people`, separado de `band_members` (cuentas con acceso). Se puede agregar a una persona escribiendo solo su nombre; no requiere usuario ni contraseña.
- Cada actuación referencia el ID estable de una persona del plantel y conserva el nombre como snapshot de esa fecha. La interfaz mantiene separados `Cantó esta fecha` y `Cantantes habituales`.
- Una persona del plantel puede vincularse más adelante con una cuenta activa de la misma banda. Vincularla no le concede acceso por sí solo ni altera actuaciones anteriores; sirve para relacionar el historial con esa cuenta en consultas futuras.
- Solo owner/admin administra los nombres del plantel. Solo quien creó una Lista o un administrador modifica los intérpretes de sus canciones. Desactivar a una persona conserva sus actuaciones anteriores, pero impide asignarla a nuevas.



### Historial de interpretaciones dentro de Listas

- La sección Listas incluye una vista Historial derivada de las Listas vigentes. Presenta resumen global y estadísticas por cantante, género, frecuencia de repetición y fecha, además del detalle por canción.
- Para cada cantante muestra interpretaciones totales, canciones distintas y el detalle de cuántas veces cantó cada canción. Para cada canción muestra el total de fechas y el desglose por cantante.
- El resumen incluye interpretaciones únicas, canciones distintas, listas/fechas y cantantes registrados; distribución de frecuencia (1, 2, 3 o más veces) y cantidad de canciones interpretadas en cada Lista.
- El desglose por género cuenta etiquetas; una canción con varios géneros aparece en cada etiqueta y la UI aclara que los subtotales pueden superponerse.
- La búsqueda y filtros por cantante/género afectan al catálogo detallado, sin alterar las estadísticas generales.
- Una misma canción repetida dentro de una Lista (por ejemplo, al principio y al final de un enganchado) cuenta como una sola interpretación para esa fecha. Se conservan ambas posiciones originales y el mismo cantante asignado a ambas no suma dos veces.
- El diseño respeta el tema oscuro de BandaBase: superficies grafito, texto claro y bordes neutros; no usa fondos blancos o grises brillantes.

## 5. Propuestas y votaciones

- Propuestas representan decisiones generales de la banda, no solamente decisiones de canciones.
- Permitir votación sí/no y preguntas con opciones únicas o múltiples según el tipo de propuesta.
- La visibilidad de votos debe ser pública por defecto salvo que se configure anonimato; incluso con anonimato deben poder mostrarse estadísticas sin revelar identidades de forma accidental.
- Las propuestas admiten contenido mixto de texto, archivo y enlaces en un editor coherente con Materiales.
- Estado, borrado/restauración y permisos deben coincidir con las reglas de autor, administrador y banda.

## 6. Comentarios

- Existen comentarios generales y comentarios asociados a una canción.
- Adjuntos son opcionales; la ausencia de un archivo nunca debe impedir guardar un comentario textual normal.
- El compositor admite texto y contenido mixto de archivos/enlaces según el flujo actual previsto.
- El autor puede editar/eliminar su propio comentario conforme a las reglas de producto; administración puede tener permisos ampliados. Ocultar botones en la UI no sustituye RLS.

## 7. Materiales y editor enriquecido

- Texto, archivos y enlaces pueden coexistir en la misma secuencia de contenido y conservar su orden al guardar.
- El selector de Materiales admite varios archivos por operación; los inserta consecutivamente en la posición del cursor y valida la selección completa antes de insertar.
- Todos los chips de archivo de Materiales (audio y cualquier otro formato) se pueden mover con el botón izquierdo del mouse, manteniendo pulsado y arrastrando el mismo adjunto. La posición de inserción debe coincidir con el punto del cursor: el sombreado aparece inmediatamente debajo del puntero, en la coordenada horizontal exacta que el navegador identifica como caret, no al comienzo del renglón. El arrastre debe usar el flujo nativo de Drag and Drop del navegador y el caret de sus eventos; no aproximar la posición con cálculos geométricos propios ni con Pointer Events. Mientras se mueve, el texto se reacomoda alrededor. Al soltar, el archivo queda en esa misma posición sin duplicarse; no debe requerir agregar espacios manualmente. Si se cancela o se suelta fuera del editor, vuelve exactamente a su posición original. Los enlaces web no se convierten en archivos ni entran en este movimiento.
- Reproducción de audio debe funcionar directamente en la interfaz, sin obligar a instalar una aplicación ni descargar manualmente el archivo. Al guardar un material, los adjuntos deben seguir en línea donde se insertaron y no convertirse en tarjetas grandes separadas.
- Los audios adjuntos a Materiales se guardan exclusivamente en la biblioteca local del equipo anfitrión: el registro conserva un `storage_path` con clave opaca `local:`, y los bytes se envían al servidor local autenticado. No se suben a Supabase Storage ni se recurre a Storage para reproducirlos. Para guardar, reproducir o quitar una copia local, el host, el servidor Python y Funnel deben estar disponibles. Si el host no responde o el audio antiguo no está copiado a la biblioteca, la operación debe informar el problema sin usar la copia de Storage.
- Los archivos de Materiales que no son audio continúan en Supabase Storage. Los adjuntos de audio de Comentarios y Propuestas mantienen el flujo de Storage existente. Los objetos antiguos de audio que ya existan en Storage no se migran ni eliminan automáticamente; volver a adjuntarlos desde el host crea una copia local nueva.
- Un audio dentro del material se muestra como un chip de una línea con nombre, botones reproducir/pausar y descargar. Al tocar el nombre se abre un panel flotante con tiempo actual, duración y barra de posición, más control de velocidad: presets 25%, 50%, 75%, 100%, 125%, 150%, 175% y 200%, y entrada numérica de porcentaje personalizado entre 25% y 200%. La velocidad de reproducción debe conservar la afinación usando las capacidades del navegador; el panel no debe empujar el resto del texto ni mostrar el reproductor nativo grande.
- El chip de archivos y enlaces debe mantener la misma escala compacta en edición y vista guardada siempre que el tipo de adjunto lo permita. Nombre largo truncado, sin alterar el alto del renglón. Todos los adjuntos de tipo archivo en Materiales, comentarios de canción/generales y Propuestas deben ofrecer descarga explícita; los enlaces web se abren normalmente y no se descargan como si fueran archivos de Storage.
- Los marcadores de audio se insertan en línea dentro del rich text de Materiales, en la posición del cursor. La herramienta ⏱ captura el tiempo del control de audio que conserva el foco o del único audio que se esté reproduciendo; si no puede identificar un punto de reproducción sin ambigüedad, permite ingresar el tiempo manualmente (mm:ss, hh:mm:ss o segundos). El nombre de la sección (por ejemplo, «Coro») queda como texto normal y el chip muestra solo el tiempo, por ejemplo «0:30», sin repetir el nombre. El marcador se guarda dentro del bloque de texto existente, no en el estado local del navegador ni en una tabla separada.
- Al pulsar un marcador, todos los audios adjuntos a los Materiales de esa canción se posicionan en ese instante, incluidos los de materiales plegados. Se solicita el ticket del servidor local/metadatos bajo demanda por la acción explícita del usuario; las pistas pausadas no arrancan automáticamente y las que ya sonaban mantienen la reproducción. El último punto elegido también se aplica cuando se abre después otro Material de la misma canción. El estado del marcador se reinicia al cambiar de canción.
- La sincronización del metrónomo con Materiales es opcional y usa el BPM/métrica ya conocidos y la posición de reproducción de un solo audio de referencia; sigue play, pausa, reanudación, búsqueda, marcadores y cambios de velocidad sin análisis automático del tempo. Debe permitir guardar una calibración manual de fase por canción/audio cuando el usuario alinee de oído el metrónomo independiente con el audio; al volver a activar la sincronización debe reutilizar la referencia guardada en el navegador para ese audio y para el mismo BPM/métrica. Si se cambia BPM o métrica, la calibración se considera desactualizada y debe repetirse. El modo independiente debe seguir funcionando. Al salir de Canciones se detiene y desarma la sincronización. El primer clic debe empezar con la menor anticipación segura sin sacrificar la regularidad de los siguientes clics.
- Mejorar el volumen percibido del metrónomo mediante una ganancia ajustable.
- Cada audio de Materiales ofrece un control de volumen individual de 0 a 100 % (100 % es el nivel original; no se amplifica por encima de la fuente). El control cambia solo la propiedad de volumen del elemento de audio correspondiente, conserva niveles independientes durante la reproducción grupal y persiste por cuenta, adjunto, navegador y dispositivo. No procesa ni modifica el archivo ni el volumen global de la página.
- La carga normal de audio/metadatos sigue siendo perezosa; no descargar medios pesados automáticamente.
- El panel de cada pista ofrece «Preparar para reproducir». Con una o más pistas seleccionadas para grupo, prepara secuencialmente todas las seleccionadas; de lo contrario prepara solo esa pista. La preparación descarga el archivo entero al Origin Private File System (OPFS) de ese navegador/dispositivo, verifica HTTP 200 y el tamaño completo cuando el servidor informa Content-Length, y solo declara el audio preparado después de cerrar el archivo y guardar su registro de finalización. Una descarga parcial nunca se usa para reproducir.
- Al reproducir una pista preparada, el reproductor habitual usa una URL blob de la copia local. Se conservan el mismo elemento de audio y los controles existentes: grupos y alineación de playheads, velocidad con conservación de afinación, marcadores temporales (también en materiales plegados) y sincronización/calibración del metrónomo. Las pistas no preparadas conservan su reproducción en streaming habitual; esta no ofrece la misma garantía de independencia de la red.
- Las copias preparadas son locales a cada cuenta autenticada, navegador y dispositivo: cada integrante debe prepararlas en el dispositivo que usará. El registro de caché valida el usuario actual para no reutilizar accidentalmente la copia de otra cuenta del mismo navegador. Se pueden quitar desde el mismo panel, individualmente o para el grupo seleccionado. Borrar los datos del sitio en el navegador elimina las copias; la persistencia solicitada al navegador es best-effort y depende de sus cuotas/espacio.
- Formato deseado: negrita, cursiva, resaltado, paréntesis, corchetes y dos niveles de ampliación de tamaño que se puedan alternar/desactivar.
- Insertar en el punto actual del cursor semicorchea, corchea, negra, blanca y redonda, sus cinco silencios equivalentes y un puntillo activable para la siguiente figura o silencio. Dos corcheas o dos semicorcheas consecutivas sin puntillo se agrupan en pares unidos por vigas; las demás figuras y los silencios no se agrupan. Los símbolos se dibujan con SVG para no depender de fuentes musicales instaladas y la tinta visible debe equivaler aproximadamente a la altura de una mayúscula. Como el dibujo SVG conserva margen interno, las las figuras con plica usan una caja de `0.96em` y alineación `-0.145em`; la blanca ajusta caja/posición por su contorno (`0.9em`, `-0.096em`), la redonda alinea su cabeza con `-0.133em`, y las parejas usan `0.925em` de ancho, `0.82em` de alto y alineación `-0.106em`. Los trazos principales se ajustan a `2.8` unidades SVG para acercarse al grosor visual de las letras. La tinta de las figuras más altas queda aproximadamente a la altura visual de una mayúscula. Los materiales antiguos que guardaron los caracteres Unicode originales deben seguir mostrándose correctamente. No crear tablas ni migraciones nuevas.
- La sangría debe mover texto añadiendo o quitando espacios reales de a uno por acción. Si hay texto seleccionado en varias líneas, cada línea debe avanzar un espacio; mantener presionado el botón repite la acción y acelera progresivamente. No usar bloques grandes de margen/blockquote para simular espacios.
- Atajos del compositor: Alt+1–6 conservan formato; Alt+Q/W/E/R/T insertan figuras; Alt+A/S/D/F/G insertan silencios; Alt+Z activa/desactiva puntillo; Alt+X inserta marcador temporal; Alt+C/Alt+V agregan/quitan sangría; Alt+0 restablece formato normal y desactiva el puntillo. Las combinaciones deben ignorarse si Alt no está pulsado o si se combinan con Ctrl, Shift o Meta.
- Los adjuntos insertados en línea deben tener altura acotada a un renglón; el nombre puede truncarse, pero el chip de archivo no debe estirar la distancia vertical del texto que comparte línea.
- Los estados visuales de los controles de formato deben reflejar la selección actual.
- Tarjetas de archivos/enlaces deberían resultar familiares y claras, similares en legibilidad a una conversación de mensajería.
- Doble clic en una posición del editor debe colocar el cursor en el lugar previsto cuando corresponda.
- Guardado de material con varios bloques/adjuntos debe ser resistente a fallos parciales: no perder contenido viejo, no dejar objetos huérfanos silenciosos y explicar si una limpieza quedó pendiente.

## 8. Inicio y navegación

- Inicio debe priorizar tres vistas previas: Listas, Propuestas y Comentarios.
- Las vistas previas son de consulta y no deben duplicar controles interactivos de las secciones completas.
- La vista previa de Listas debe mostrar integrantes confirmados; la de Propuestas, estadísticas de votación.
- Evitar texto introductorio que desplace innecesariamente el contenido.
- La detección de nuevas versiones no debe pedir actualizar repetidamente si la versión ya se actualizó/confirmó; verificar específicamente la experiencia móvil.

## 9. Permisos, roles, auditoría y papelera

- Existe una distinción de miembro, admin y owner. El usuario espera poder tener control de owner/admin; no asumir su user ID o modificar roles sin consulta y validación.
- Permisos se aplican por banda, autor/propietario, papel de administrador y, cuando corresponda, responsable de una Lista.
- La política del servidor es fuente autoritativa. Las comprobaciones de interfaz son solamente de UX.
- Debe haber historial de cambios y posibilidad de restaurar contenido eliminado o versiones previas cuando la función esté soportada.
- Los usuarios pueden eliminar/mandar a papelera sus elementos propios conforme a permisos. Administración puede inspeccionar y restaurar según políticas.
- Acciones de borrado múltiple mediante clic derecho en escritorio o pulsación larga en móvil deben ser intencionales y estar bien diferenciadas de la selección normal.
- La eliminación de usuarios de prueba y la limpieza de cuentas deben ser posibles, preservando las referencias y restricciones de Auth/DB.

## 10. Autenticación y acceso

- Preferir inicio de sesión por correo electrónico frente a códigos de banda/teléfono, porque el usuario puede mantener actualizado su email.
- El registro inicial debe dar permisos de integrante ordinario automáticamente solo cuando el esquema permita identificar inequívocamente la banda destino. La migración actual se limita explícitamente al caso en que hay exactamente una banda; con múltiples bandas no debe asignar una al azar.
- Los errores de login/registro deben ser visibles y accionables; un submit no debe fallar silenciosamente.

## 11. Reglas de interacción para futuras modificaciones

- Conservar el comportamiento existente fuera del alcance pedido.
- Antes de modificar un formulario, identificar sus campos obligatorios, defaults, normalización, estado global y el guardado posterior.
- Para datos relacionados, identificar si hay RPC o triggers que aseguran operaciones atómicas o sincronización.
- Si el código actual contradice estos requisitos, documentar el delta; no asumir que el requerimiento ya está cumplido ni hacer una reescritura total por accidente.

## 12. Presupuesto de almacenamiento y preparación local

- Los adjuntos no-audio de Materiales y los adjuntos de Comentarios/Propuestas usan el bucket privado de Supabase `materials`; el almacenamiento total de la aplicación tiene un presupuesto preventivo de 700.000.000 bytes (700 MB decimales) sumando los buckets del proyecto.
- Administración informa el consumo y el espacio disponible. Se muestra advertencia al alcanzar el 70 % y estado crítico al 85 %. Los flujos de carga deben anticipar el límite y explicar el rechazo sin eliminar ni alterar archivos existentes.
- La comprobación de cliente mejora el mensaje antes de subir, pero la defensa efectiva de las subidas autenticadas está en PostgreSQL/Storage. No reemplazar ni debilitar las políticas RLS preexistentes.
- Los audios de Materiales con clave local `local:` se almacenan en la biblioteca del equipo anfitrión y no consumen la cuota de Supabase. La opción «Preparar para reproducir» crea además una copia completa en OPFS del navegador/dispositivo del integrante. Estas copias son locales a cada cuenta, origen, navegador y dispositivo; no se comparten ni se replican automáticamente entre integrantes.
- La cuota no representa una protección absoluta contra operaciones privilegiadas con `service_role`, el Dashboard/Studio ni proyectos añadidos fuera de los flujos autenticados de BandaBase. No prometer que cubre esos caminos.
