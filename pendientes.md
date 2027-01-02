# Pendientes de ezyDC

Estado al 23/12/2026: rediseño completo, hilos y llamadas unidos a `main` ([PR 1](https://github.com/Ezy01v1/EzyDc/pull/1)) con la CI en verde. Validación: 19 pruebas unitarias y 90 comprobaciones HTTP con WebSocket.
Revisión del 24/12/2026: lista contrastada con el código, la CI y la app publicada. La última CI de `main` pasó con 24 pruebas unitarias, 3 de Redis y los e2e.
Detalle de cada fase en [docs/05-roadmap.md](docs/05-roadmap.md).

## Candidata 0.2.0

La rama de prueba añade modo ligero, pantalla directa para una persona, pulsar para hablar en segundo plano en Windows, controles de reproducción y cola, búsqueda con salto al mensaje, fijados y guardados, invitaciones a canal, avisos de prueba y reportes de moderación.

- [ ] Probar con el instalador en dos PCs. Abrir la mini manualmente, minimizar durante vídeo, restaurar y reenfocar. Interrumpir la red unos segundos y comprobar que la voz se recupera.
- [ ] Medir el i7 durante un minuto por escenario en el Administrador de tareas. Comparar reposo, voz, YouTube y pantalla a 1080p60 con modo ligero apagado y encendido. Anotar el rango de CPU e indicar quién publica la pantalla.
- [ ] En una sala de dos personas, abrir el menú de calidad y elegir «Compartir directo · solo vídeo». El espectador pulsa «Ver». Confirmar la etiqueta «Pantalla directa», el vídeo y la voz. Probar rechazar, cerrar, entrar una tercera persona y volver a compartir mediante LiveKit.
- [ ] En Windows, elegir una tecla en Voz y vídeo, activar «Pulsar para hablar fuera de ezyDC», encender el micrófono y probar pulsación y liberación con el juego enfocado. Comprobar que apagar el micrófono detiene el atajo.
- [ ] Con dos usuarios, probar pausa, reanudación, posición, reordenar cola y entrar a mitad de la canción. Confirmar que el volumen sigue siendo individual.
- [ ] Buscar un mensaje antiguo por autor, canal y fechas. Abrir el resultado y un aviso real, incluso dentro de un hilo. Probar guardar y fijar un mensaje, y que reportar solo avise a moderación.
- [ ] Entrar con una invitación a un canal desde una cuenta nueva. Probar el aviso local en Ajustes y confirmar por separado la recepción de avisos push con ezyDC cerrado.
- [ ] Activar el correo real en Render cuando haya un remitente verificado en Brevo y probar la recuperación con una cuenta de prueba. El botón depende de `BREVO_API_KEY` y `MAIL_FROM`.
- [ ] Publicar la web y API tras revisar la CI y probar la candidata. Aplicar las migraciones de búsqueda y de guardados/reportes. Publicar el instalador al terminar la revisión en Windows.

El flujo de GitHub «Instalador de Windows» genera un artefacto x64 sin publicar una release. Para apuntar a una web de pruebas, se puede pasar una URL HTTPS o configurar `EZYDC_PREVIEW_URL` en el repositorio. El programa carga la web indicada al compilarse. Sus funciones nuevas de web y API requieren que el mismo código también esté desplegado en ese entorno.

## Cambios del 31/12/2026 (sin publicar)
- [x] Volumen de la pantalla compartida separado del de la voz, solo para quien escucha. Está sobre la pantalla ampliada y en «Personas». Comprobado en una llamada real entre dos cuentas de prueba, con sonido de pantalla generado.
- [x] Prueba de micrófono privada: mientras dura, la llamada no envía la voz. Comprobado midiendo lo que recibe la otra cuenta.
- [x] Revisión de uso, primera tanda: los enlaces de ezyDC se abren dentro de la app y llevan tarjeta con botón; se guarda el borrador de cada chat; se recuerdan los volúmenes por persona en cada dispositivo; aviso al compartir sin sonido, con botón para activarlo; las salas de voz ya no salen con # en la búsqueda ni en las menciones.
- [x] Revisión de uso, segunda tanda: Amigos en el menú principal (con número de solicitudes) y un solo buscador; Amigos abre en «Todos» si no hay nadie en línea; título «Mensajes»; botón Invitar en la portada y junto al nombre de la comunidad; al entrar en una comunidad se abre el último canal; portada más corta con pocos canales; papelera para eliminar comunidad; filtros completos en móvil; aviso «Estás silenciado» al entrar con el micrófono apagado (no escucha el micrófono para detectar si hablas).
- [x] Cierre de la app al mover dos veces el volumen de la música (01/01/2027). Además: el volumen casi a cero ya no se arrastra a la siguiente vez, aviso «Hay música y no la oyes» con botón «Oír», y un fallo de la música ya no corta la llamada. Reproducido y comprobado con dos cuentas.
- [x] Llamadas desde un mensaje directo (01/01/2027, PR de `feat/llamadas-directas`). Diseñadas en Stitch (pantallas 26 a 29) y programadas: botón Llamar, llamada entrante, «Llamando…», «No contestó», «Está en otra llamada», registro en el chat y aviso push. Suena 30 segundos en todos los dispositivos; al contestar se abre la sala de siempre con el micrófono encendido y la cámara apagada. Solo entre dos personas. Incluye una migración (`20270101000000_call_messages`).
- [ ] Llamadas directas: probar entre dos personas reales, en el programa de Windows, en un teléfono y con ezyDC cerrado (aviso push). Sin botón de altavoz: la web no puede elegirlo en móviles.
- [ ] Un amigo con el que no compartes comunidad sale como «Desconectado» si se conecta después que tú: la presencia solo se envía a las comunidades. Visto al probar las llamadas; ya ocurría antes.
- [ ] Repetir ambas cosas con dos personas y sonido de pantalla real.
- [x] Barra lateral de la llamada con pestañas Personas, Chat y Música, y botón Invitar. Las salas de voz admiten mensajes; su chat también se lee antes de entrar. La música sigue sonando al cambiar de pestaña o salir de la sala.
- [x] En móvil la música ya no tapa el chat ni los controles: va dentro de la barra de la sala y, fuera de ella, en una franja propia. También se corrigieron los títulos largos, que escondían el botón de cerrar, y el botón Salir cortado.
- [ ] Ideas para después en la barra: reacciones y sonidos, estado de la conexión, notas compartidas y juegos rápidos.

## Novedades del 24/12/2026 (integradas en main por el PR 5)
- [x] Primera llamada larga real (23/12/2026): entre 2 y 3 horas, dos personas, pantalla a 1080p60, fluida según el usuario. También cambiaron foto, color y fondo de perfil.
- [x] Mensajes que no aparecían: un chat visitado hacía menos de 5 minutos se quedaba con la copia guardada y no mostraba lo que llegaba después (se notó al invitar por chat). Reproducido con prueba automática y comprobado en navegador con dos cuentas.
- [x] Avisos dentro de la app al llegar un mensaje directo o mención, con botón «Abrir»; la invitación enviada ofrece «Ver chat».
- [x] Contador de tiempo en la llamada, en la sala, la barra y la ventana mini.
- [x] Sonidos al entrar, salir, compartir pantalla, dejar de compartir y recibir mensajes. Se apagan en Voz y vídeo.
- [x] Ventana mini de la llamada, siempre visible. En el programa de Windows se abre sola al minimizar (probado); en Chrome y Edge, con el botón.
- [x] Música en la llamada: YouTube sincronizado para todos, con cola; Spotify con su reproductor oficial, cada persona en su cuenta.
- [x] La rama de música, ventana mini y búsqueda se integró en `main` en el PR 5.
- [ ] Publicar el instalador 0.2.0 para Windows.
- [x] El usuario confirmó que los sonidos y el contador funcionan, y que ambos escucharon un enlace de YouTube.
- [ ] Repetir la prueba con dos personas después de sincronizar la pausa y la reanudación del reproductor de YouTube. Probar también la ventana mini manual y al minimizar, con vídeo, en el nuevo instalador de Windows.
- [ ] Medir el uso de CPU en el i7 de cuarta generación del usuario. Registró alrededor del 14 %. Comparar en reposo, llamada de voz, reproducción de YouTube y pantalla 1080p60, con la ventana principal y la mini. La rama de corrección activa vídeo adaptativo y desactiva las capas de publicación que no tienen espectadores.
- [ ] Spotify sincronizado: descartado de momento. Exige Premium a cada persona y Spotify limita las aplicaciones personales a 5 usuarios.

## Urgente / housekeeping
- [x] Migración `20261122000000_thread_activity` aplicada a la base de datos de Neon que usa `pnpm dev` (23/12/2026, autorizada por el usuario). Faltaba la columna `channels.thread_last_active_at` y fallaban los mensajes directos y el autoarchivo de hilos. El usuario volvió a probar la app y no quedaron errores en el registro.
- [ ] Rotar la contraseña de Neon y actualizar `apps/api/.env`: el usuario decidió dejarlo pendiente el 22/11/2026. No se rotó.
- [ ] Borrar datos de prueba: usuarios `ana6939`, `beto6939` y el servidor "Prueba".
- [x] Probar la UI en ancho de escritorio.
- [x] Tests automáticos: `pnpm test` (15 casos de permisos, sesiones, TOTP, SSRF, presencia, emojis y limpieza) y `pnpm test:e2e` (77 comprobaciones HTTP y verificaciones WebSocket de auth/mensajes/roles/DMs/hilos).
- [x] GitHub Actions: typecheck, tests, build y e2e con PostgreSQL 18 desechable. Se ejecuta en GitHub con PostgreSQL y Redis desechables; en verde en `main` (comprobado el 24/12/2026).

## Deuda conocida de la Fase 1
- [x] `CHANNEL_ACTIVITY` ahora solo llega a quien puede ver el canal.
- [x] Rate limit atómico en Redis cuando existe `REDIS_URL`; fallback local para desarrollo. Límites compartidos entre dos instancias verificados con Redis real en la CI.
- [x] Presencia con concesión por socket de 90 s y heartbeat cada 30 s; sin contador acumulado de 24 horas.
- [x] Cambiar el estado del perfil emite `PRESENCE_UPDATE` a los demás sin reconectar.
- [x] Editar perfil tiene UI (ajustes de usuario).

## Fase 2 — Roles y permisos
- [x] CRUD de roles con jerarquía, reordenar con drag & drop y UI de gestión.
- [x] Asignar/quitar roles a miembros (pestaña Miembros).
- [x] Overrides por canal (permitir / heredar / denegar) + ajustes de canal (nombre, tema, borrar).
- [x] Invalidación O(1) de la caché de permisos (versión por servidor).
- [x] Expulsar de la sala del canal a quien pierde acceso en vivo.
- [x] Lista de miembros agrupada por roles destacados y nombres con color.
- [x] **Fase 2b:** 2FA (TOTP RFC 6238 propio, secreto cifrado AES-256-GCM, anti-replay, 10 códigos de respaldo, login en dos pasos con ticket de 5 min y 5 intentos).
- [x] Ajustes de usuario: perfil (nombre visible, estado, estado personalizado, bio) y seguridad (2FA).
- [x] `TOTP_ENCRYPTION_KEY` definida en producción: con `NODE_ENV=production` (fijado en `render.yaml`) el servidor no arranca sin una clave válida de 32 bytes, y el publicado responde (24/12/2026).
- [ ] Confirmar que la clave de Render es la misma que la de `apps/api/.env`, entrando en la app publicada con una cuenta que ya tuviera 2FA. Si es distinta, esa cuenta no podrá entrar.
- [x] Al activar el 2FA se ofrece cerrar las otras sesiones.
- [x] Cambio de contraseña y gestión de sesiones en Seguridad; JWT ligado a sesión y revocación de sockets.
- [x] Botón para copiar los permisos de la categoría al canal, con validación de permisos e invalidación en vivo.
- [x] Destinatarios de canales privados cacheados por versión de permisos, invalidada al modificar permisos o miembros.

## Fase 3a — DMs, no leídos y menciones ✅
- [x] Mensajes directos y grupos privados (hasta 10), abrir DM desde la lista de miembros, cerrar/salir, herencia de dueño.
- [x] No leídos persistentes (`read_states`), contadores de menciones por canal, servidor y DMs, línea "NUEVOS", título "(n) ezyDC".
- [x] Menciones @usuario / @rol / @everyone con autocompletado y validación de permisos; responder notifica al autor.
- [x] Silenciar canales y servidores.
- [x] Solicitudes, aceptar/rechazar, eliminar amistad y bloquear/desbloquear; DMs sin servidor compartido entre amigos; bloqueo impide mensajes directos.
- [x] Editar nombre y añadir personas desde la UI de grupos; límite de 10 protegido en transacción.
- [x] Selector Todos / Solo menciones / Nada en el menú del servidor; push respeta Nada y silencios.
- [x] Bandeja de menciones recientes con paginación y validación de acceso actual (usuarios, roles, everyone y respuestas).

## Fase 3b — Archivos, reacciones y emojis ✅
- [x] Adjuntos subidos DIRECTO del navegador a R2 con URL firmada (tipo y tamaño dentro de la firma; vale de un solo uso verificado con HEAD). Hasta 10 archivos de 25 MB, botón, pegar y arrastrar, progreso.
- [x] Imágenes medidas y recomprimidas a WebP en el navegador (>512 KB o >2560 px); hueco reservado → el chat no salta. Vídeo/audio en línea; HTML/SVG/PDF y otros se sirven como descarga.
- [x] Reacciones Unicode y personalizadas, idempotentes, en tiempo real; sumarse a una existente no requiere ADD_REACTIONS.
- [x] Emojis personalizados por servidor (50 máx., 256 KB, `:nombre:` en el texto, pestaña Emojis en ajustes, USE_EXTERNAL_EMOJIS).
- [x] Selector de emojis con carga perezosa (chunk aparte), búsqueda en español, recientes.
- [x] CORS del bucket `dcezy` para `http://localhost:5300` (verificado). Dominio de producción añadido el 23/12/2026.
- [x] Limpieza periódica de objetos sin referencias en `att/` y `emojis/`, con más de 24 h. Activar `R2_CLEANUP_ENABLED=true` al operar el servicio (cada 6 h). Aún no ejecutada contra el bucket real.
- [ ] AVIF: los navegadores no codifican AVIF en canvas; si se quiere, usar Cloudflare Images o un worker.
- [x] Visor de imágenes ampliado en modal; vídeos solicitan un fotograma inicial como miniatura. Revisión visual pendiente.
- [x] Lista paginada de usuarios por reacción, protegida por permisos del canal.
- [x] Validación de USE_EXTERNAL_EMOJIS y acceso al servidor de origen al crear y editar texto con emojis personalizados.

## Fase 3c — Push, PWA y extras ✅
- [x] Previews de enlaces en segundo plano con protección SSRF (IP validada en el propio socket contra DNS rebinding, bloqueo de redes privadas/metadatos cloud, solo puertos 80/443, redirecciones revalidadas, 4 s y 512 KB máx., caché 6 h).
- [x] Resaltado de código con highlight.js en chunk aparte (29 KB gzip, solo si hay bloques ```), 17 lenguajes.
- [x] Web Push (VAPID): menciones y DMs a quien no tiene ninguna pestaña abierta; respeta silencios; limpia suscripciones caducadas (404/410). Pestaña "Notificaciones" en ajustes.
- [x] PWA: manifest, iconos, service worker propio (~3 KB, sin Workbox): cascarón offline, assets cache-first.
- [x] Caché en IndexedDB por usuario (servidores, DMs, no leídos, últimos 50 mensajes de 30 canales): la app abre al instante y sin red; se borra al cerrar sesión.
- [ ] **Probar push y service worker en Chrome/Edge real**: el navegador integrado de Claude no admite service workers, así que el registro del SW y la notificación visible no se han podido ver (el envío desde la API sí está probado).
- [x] Prueba automatizada del flujo HTTP que simula una redirección a metadatos internos y comprueba que el segundo salto se bloquea antes de conectar.
- [x] Proxy autenticado de imágenes de previews por mensaje: valida acceso, destino SSRF, tipos raster y límite de 2 MB. El navegador ya no descarga directamente desde el sitio original.
- [ ] Notificación de "nuevo mensaje" en iOS: requiere instalar la PWA en inicio (limitación de Safari).
- [ ] La caché de rate limit y de previews está en memoria si no hay Redis: en producción usar Upstash.

## Fase 3d — Hilos
- [x] Búsqueda por nombre y filtros Todos, Activos y Archivados verificados en navegador local a 1280 y 390 px. Se usó el panel real con datos simulados.
- [x] Hilos desde un mensaje, panel lateral, listado, archivo/reapertura y autoarchivo tras 24 h de inactividad. Permisos heredados del canal padre y dos suscripciones simultáneas. Migración `20261122000000_thread_activity` aplicada también en la base principal (23/12/2026).

## Fase 4 — Voz y vídeo (LiveKit Cloud)
- [x] Demostración local de la barra y la cuadrícula dentro de ezyDC, con participantes de ejemplo y sin conexión a LiveKit. Revisada en el navegador integrado. Disponible desde «Ver controles sin llamar» en desarrollo.
- [x] Token de LiveKit firmado por canal, con permisos de entrada y publicación exclusiva de micrófono. Verificado localmente con credenciales sintéticas.
- [x] Interfaz inicial de voz para entrar con micrófono apagado, escuchar, activar/silenciar y salir.
- [x] Prueba real de llamada con dos personas desde redes distintas. El usuario confirmó que pudo escuchar a la otra persona y que la prueba fue exitosa.
- [x] Controles de silencio del audio recibido, indicador de quién habla y volumen por persona. Compilación web verificada.
- [x] Controles de cámara y compartir pantalla con vídeo remoto. El permiso STREAM habilita ambos y SPEAK controla el micrófono.
- [ ] Registrar la confirmación por separado de audio en ambos sentidos, cámara y pantalla compartida con dispositivos reales. La prueba general fue exitosa, pero falta precisar los detalles que observó el usuario.
- [x] Barra de llamada persistente con acceso al micrófono y Salir. Con dos cuentas y LiveKit real, se comprobó que la conexión continúa al pasar a un canal de texto y a Mensajes directos, y que Salir elimina al participante de la sala.
- [x] Vista previa de cámara y pantalla propias, fichas con avatar y estado de cámara apagada, y opción para ampliar y volver a la cuadrícula.
- [x] Corrección de fichas negras acumuladas. Las fichas de pantalla se retiran al finalizar la pista y el reproductor se desconecta al desmontarse.
- [x] Participantes visibles bajo cada canal de voz autorizado, con avatar e indicadores de silencio y pantalla compartida. La lista se actualiza cada diez segundos. Se comprobó con dos cuentas la presencia y el indicador de silencio.
- [ ] Probar con dispositivos reales la activación y el silencio del micrófono desde la barra, la vista previa de cámara y pantalla, y el indicador de pantalla en la lista de canales. Compartir y detener varias veces para confirmar que no quedan fichas negras.
- [x] Pantalla compartida a 1080p y 30 fps (hasta 5 Mbps); antes salía a 15 fps. Tipos, build y pruebas correctos (23/12/2026).
- [ ] Comprobar en una llamada real la nitidez y fluidez a 1080p30, y vigilar el consumo: hasta 2,25 GB por hora y espectador; el plan gratuito de LiveKit incluye 50 GB al mes. Comprobar también las otras cuatro calidades, cambiarla mientras se comparte, pulsar para hablar y el cambio de micrófono durante la llamada.
- [ ] Revisar la reconexión y confirmar que salir o dejar de compartir detiene la transmisión.

## Fase 5 — Moderación, bots y búsqueda
- [x] Moderación (24/12/2026): expulsar, banear, aislar, modo lento, palabras bloqueadas y registro, con jerarquía de roles. Pestaña Moderación en los ajustes de la comunidad.
- [x] Búsqueda dentro de los mensajes (24/12/2026), sin distinguir tildes ni mayúsculas y solo en lo que cada persona puede leer. Abre el canal, todavía no salta al mensaje exacto. Faltan filtros por autor y fecha.
- [ ] Bots con token y webhooks entrantes. Solo existen las tablas.
- [ ] Archivado de mensajes de más de 12 meses. Sin utilidad hasta noviembre de 2027: la app empezó en noviembre de 2026.

## Fase 6 — Personalización
- [x] Propuestas de portada de comunidad e inicio de conversaciones en Stitch, con vistas de escritorio y móvil.
- [x] Chat con hilo abierto y barra de llamada diseñado en Stitch, en escritorio y móvil (23/12/2026). Las seis pantallas usan Manrope en logotipo y títulos, e Inter en el resto, en lugar de la serifa anterior.
- [x] Las 14 pantallas de la app diseñadas en Stitch, numeradas y en escritorio y móvil (23/12/2026), con láminas `00 Componentes`, `00 Iconos`, `15 Ventanas` y `16 Estados`. Juego de iconos único: Material Symbols Outlined; Salas usa `headphones`.
- [x] Logo definitivo: B1 «Pulso», elegido por el usuario el 23/12/2026. `favicon.svg`, iconos de la PWA, icono de Apple e insignia de notificaciones sustituidos, y colores del manifest alineados con el tema. SVG originales en `artifacts/logos/`.
- [x] Sección Voz y vídeo programada (23/12/2026): micrófono, altavoces, volúmenes, voz abierta con sensibilidad o pulsar para hablar, supresión de ruido, eco y volumen automático, cámara, calidad de pantalla (720p a 30 o 60 fps; 1080p a 15, 30 o 60 fps; sin 1440p por decisión del usuario), prioridad texto/movimiento, sonido incluido y cómo entrar en una sala. El selector de calidad está también en la llamada. El medidor se comprobó con un tono sintético; falta con micrófono real.
- [x] Diseños que faltaban, creados en Stitch antes de programarlos (23/12/2026): `19 Chat de canal · Móvil`, `20 Antesala de voz`, `21 Ajustes · Voz y vídeo · Móvil` y `22` en tema claro.
- [x] Animaciones de 150–250 ms en páginas, paneles, menús, ventanas y avisos; desactivadas con «reducir movimiento». Falta verlas en movimiento en un navegador normal.
- [x] Diseño de Stitch programado entero en la app (23/12/2026): Inicio de conversaciones, Comunidades, portada, Salas, Buscar, chat con hilo, mensajes directos, Amigos, antesala y sala de voz, barra de llamada, acceso, invitación, ajustes de usuario, comunidad y canal, ventanas y estados. Manrope e Inter servidas desde la propia app. Revisado a 1280, 820 y 390 px, en oscuro y claro, con una base de datos local desechable. [Proyecto de diseño](https://stitch.google.com/projects/3551928193939557086)
- [x] API de resumen: `GET /users/me/inbox`, `GET /servers/:id/overview`, `GET /voice/rooms` y `GET /users/:id/mutual-servers`. Los e2e comprueban que no filtran canales, hilos ni salas privados. Sin migraciones.
- [x] Descripción de la comunidad, editable en Ajustes → General y visible en la portada (24/12/2026).
- [ ] Imagen de cabecera propia para la comunidad.
- [x] Buscar encuentra también texto dentro de los mensajes (24/12/2026).
- [x] Modo lento de vuelta en los ajustes de canal, ya aplicado por la API (24/12/2026).
- [x] Rediseño integrado en React: navegación global, paneles de comunidad y perfil, conversaciones filtrables, buscador de navegación, iconos coherentes y composición adaptable a móvil. Acentos turquesa/violeta/coral persistidos por dispositivo.
- [x] Selector de tema claro/oscuro, color personalizado con ajuste de contraste y tamaño de texto (90–120 %). Persistencia local compatible con el acento anterior y restablecimiento. Build y revisión aislada del componente en navegador completados el 24/11/2026; la rama de pruebas anterior ya caducó.
- [x] Avatar y banner: subida firmada por usuario y tipo, PNG/JPG/WebP, límite preparado de 2 MB, vista previa con recorte centrado, aplicar/cancelar y quitar. Banner visible en el perfil de DMs. “Sobre mí” ya editable. Sin cambios de esquema.
- [x] Avatar y banner verificados contra R2 real con una imagen sintética. Pasaron CORS desde localhost:5300, PUT firmado, confirmación de tamaño y lectura idéntica desde el CDN. Se eliminaron los dos objetos temporales. La prueba usó un perfil simulado en memoria. La vista previa y cancelación se revisaron por separado en navegador.

## Operación y validación pendientes
- [x] Guardado de avatar y banner validado en la API autenticada con R2 real y PostgreSQL en la rama temporal `codex-profile-validation`. Una segunda sesión leyó ambos cambios y comprobó que desaparecían al quitar las imágenes. Se eliminaron la cuenta y los objetos de prueba.
- [x] Migración aditiva de actividad de hilos aplicada: la web publicada usa la misma base de Neon.
- [x] Revisión visual de login, hilos, archivo/reapertura, Seguridad y Amigos en navegador integrado. Corregido el formulario móvil de Amigos; ancho de contenido 390 px en viewport de 390 px, sin errores de consola. Evidencias locales en `artifacts/verification/`.
- [ ] Completar prueba de push visible y service worker tras autorizar el permiso de notificaciones de localhost:5301.
- [x] `pnpm test:redis` ejecutado en la CI con Redis 7.4 aislado: 3 de 3 pruebas correctas (concurrencia entre instancias, consumo único y presencia), comprobado el 24/12/2026. Para repetirlo en local, usar una instancia nativa o remota de pruebas, sin Docker (preferencia del usuario).
- [ ] Activar la limpieza de R2 y configurar Redis en producción: `render.yaml` no incluye `R2_CLEANUP_ENABLED` ni `REDIS_URL`.
- [x] Rediseño validado el 23/11/2026: typecheck, build completo, 15 pruebas unitarias y 77 comprobaciones HTTP con escenarios WebSocket. En navegador: envío, hilos, buscador, perfil, acento persistente y navegación móvil sin desbordamiento a 390 px; sin errores de consola. Evidencias en `artifacts/verification/redesign-live-*.jpg`.
- [x] Rediseño completo validado el 23/12/2026: typecheck, build, 19 pruebas unitarias y 90 comprobaciones HTTP con WebSocket contra PostgreSQL local.
- La rama temporal `codex-redesign-review` tenía caducidad automática el 24/11/2026 a las 17:00 (Tegucigalpa). Las cuentas de revisión existían solo en esa rama. Los e2e limpian sus propios datos al terminar.

## Despliegue
- [x] Preparado para Vercel (web) y Render (servidor), ruta elegida por el usuario el 23/12/2026: `render.yaml`, `apps/web/vercel.json` y guía [docs/08-publicar-paso-a-paso.md](docs/08-publicar-paso-a-paso.md). Las dos compilaciones simuladas en una copia limpia, contra PostgreSQL local.
- [x] Publicada el 23/12/2026 en Render, plan gratis: web https://ezydc.onrender.com (sitio estático) y servidor https://ezydc-api.onrender.com. Comprobado desde fuera: base de datos, registro con código, chat en vivo alcanzable y otros sitios rechazados. La web no va en Vercel para no compartir su cupo gratuito con otros proyectos.
- [x] `https://ezydc.onrender.com` añadida al CORS del bucket `dcezy` en Cloudflare R2 (23/12/2026). Comprobado desde fuera: la web publicada puede subir y ver archivos; otros sitios, no. Falta enviar una foto real desde la app.
- [x] El usuario entra con su cuenta en la app publicada (23/12/2026).
- [ ] Confirmar con dos cuentas reales: mensajes, amistad, foto y llamada.
- [x] Orden para poner una contraseña nueva si se olvida: `node apps/api/scripts/nueva-contrasena.cjs correo`. Se escribe oculta en la terminal y cierra las sesiones de la cuenta. Probada con PostgreSQL local.
- [x] «Olvidé mi contraseña» programado (24/12/2026): enlace de 30 minutos y un solo uso.
- [ ] Activarlo: crear cuenta en Brevo, verificar un remitente y poner `BREVO_API_KEY` y `MAIL_FROM` en Render. Hasta entonces la opción no aparece. Falta probar un correo real.
- [ ] Revisar las 20 cuentas de la base de datos y borrar las de prueba que el usuario confirme.
- [ ] Ya publicado, comprobar qué IP ve el servidor detrás de Render: hoy el límite de intentos de quien no ha entrado puede compartirse entre varias personas. Suficiente para un grupo pequeño.
- [x] Registro solo con código (`REGISTRATION_CODE`; vacío = abierto). Pantallas `23`, `24` y `25` creadas en Stitch antes de programarlas.
- [x] Pantalla «Conectando…» mientras el servidor despierta y «No podemos conectar» sin internet. Antes, un fallo del servidor mostraba el acceso como si no hubiera sesión.
- [x] Solicitudes de amistad en vivo, con aviso (antes tardaban hasta 15 s y solo con Amigos abierto).

## Programa de Windows (`apps/desktop`)
- [x] Hecho con Electron 45: ventana propia, icono junto al reloj, avisos de Windows, selector de pantalla propio, página sin conexión y actualización desde GitHub Releases. Probado empaquetado en Windows 10: registro, compartir a 1080p30, micrófono, cerrar y reabrir. El sonido compartido excluye el de la llamada (medido con un tono).
- [x] Instalador 0.1.0 generado con `appUrl` = `https://ezydc.onrender.com` y publicado en [GitHub Releases](https://github.com/Ezy01v1/EzyDc/releases/latest) el 23/12/2026. Probado el programa empaquetado contra la web publicada; descargado y usado por el usuario en su PC; falta el de su amigo.
- [ ] Llamada real entre dos personas desde el programa, con pantalla y sonido.
- [ ] Pulsar para hablar solo funciona con la ventana delante; para usarlo dentro de un juego hace falta escuchar la tecla en todo Windows.
- [ ] Firma del instalador para quitar el aviso de Windows (de pago; más adelante).
