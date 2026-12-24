# Pendientes de ezyDC

Estado al 23/12/2026: rediseño completo, hilos y llamadas unidos a `main` ([PR 1](https://github.com/Ezy01v1/EzyDc/pull/1)) con la CI en verde. Validación: 19 pruebas unitarias y 90 comprobaciones HTTP con WebSocket.
Detalle de cada fase en [docs/05-roadmap.md](docs/05-roadmap.md).

## Urgente / housekeeping
- [x] Migración `20261122000000_thread_activity` aplicada a la base de datos de Neon que usa `pnpm dev` (23/12/2026, autorizada por el usuario). Faltaba la columna `channels.thread_last_active_at` y fallaban los mensajes directos y el autoarchivo de hilos. El usuario volvió a probar la app y no quedaron errores en el registro.
- [ ] Rotar la contraseña de Neon y actualizar `apps/api/.env`: el usuario decidió dejarlo pendiente el 22/11/2026. No se rotó.
- [ ] Borrar datos de prueba: usuarios `ana6939`, `beto6939` y el servidor "Prueba".
- [x] Probar la UI en ancho de escritorio.
- [x] Tests automáticos: `pnpm test` (15 casos de permisos, sesiones, TOTP, SSRF, presencia, emojis y limpieza) y `pnpm test:e2e` (77 comprobaciones HTTP y verificaciones WebSocket de auth/mensajes/roles/DMs/hilos).
- [x] GitHub Actions: typecheck, tests, build y e2e con PostgreSQL 18 desechable. Workflow preparado con PostgreSQL y Redis desechables; ejecución remota pendiente del push.

## Deuda conocida de la Fase 1
- [x] `CHANNEL_ACTIVITY` ahora solo llega a quien puede ver el canal.
- [x] Rate limit atómico en Redis cuando existe `REDIS_URL`; fallback local para desarrollo. Pendiente verificar varias réplicas con Redis real.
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
- [ ] Confirmar `TOTP_ENCRYPTION_KEY` en el proveedor de producción. La clave local ya existe; ahora el arranque en producción exige una clave independiente de 32 bytes. Si había secretos cifrados con la derivación anterior, conservar esa misma clave o migrarlos antes de cambiarla.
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
- [x] CORS del bucket `dcezy` para `http://localhost:5300` (verificado). Falta añadir el dominio de producción al desplegar.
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
- [x] Hilos desde un mensaje, panel lateral, listado, archivo/reapertura y autoarchivo tras 24 h de inactividad. Permisos heredados del canal padre y dos suscripciones simultáneas. Migración `20261122000000_thread_activity` aplicada solo en la rama de pruebas.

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
- [ ] Kick, ban, timeout, slowmode, filtro de palabras, logs de auditoría.
- [ ] Búsqueda full-text (tsvector + GIN) con filtros.
- [ ] Bots con token y webhooks entrantes.
- [ ] Archivado de mensajes antiguos.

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
- [ ] La comunidad no tiene descripción ni cabecera propias en la base de datos: la portada usa las iniciales y el tema del primer canal. Decidir si se añaden.
- [ ] Buscar encuentra personas, canales, comunidades y conversaciones, no texto dentro de los mensajes (Fase 5).
- [ ] El modo lento se quitó de los ajustes de canal porque la API aún no lo aplica; volver a mostrarlo con la Fase 5.
- [x] Rediseño integrado en React: navegación global, paneles de comunidad y perfil, conversaciones filtrables, buscador de navegación, iconos coherentes y composición adaptable a móvil. Acentos turquesa/violeta/coral persistidos por dispositivo.
- [x] Selector de tema claro/oscuro, color personalizado con ajuste de contraste y tamaño de texto (90–120 %). Persistencia local compatible con el acento anterior y restablecimiento. Build y revisión aislada del componente en navegador completados el 24/11/2026; la rama de pruebas anterior ya caducó.
- [x] Avatar y banner: subida firmada por usuario y tipo, PNG/JPG/WebP, límite preparado de 2 MB, vista previa con recorte centrado, aplicar/cancelar y quitar. Banner visible en el perfil de DMs. “Sobre mí” ya editable. Sin cambios de esquema.
- [x] Avatar y banner verificados contra R2 real con una imagen sintética. Pasaron CORS desde localhost:5300, PUT firmado, confirmación de tamaño y lectura idéntica desde el CDN. Se eliminaron los dos objetos temporales. La prueba usó un perfil simulado en memoria. La vista previa y cancelación se revisaron por separado en navegador.

## Operación y validación pendientes
- [x] Guardado de avatar y banner validado en la API autenticada con R2 real y PostgreSQL en la rama temporal `codex-profile-validation`. Una segunda sesión leyó ambos cambios y comprobó que desaparecían al quitar las imágenes. Se eliminaron la cuenta y los objetos de prueba.
- [x] Migración aditiva de actividad de hilos aplicada: la web publicada usa la misma base de Neon.
- [x] Revisión visual de login, hilos, archivo/reapertura, Seguridad y Amigos en navegador integrado. Corregido el formulario móvil de Amigos; ancho de contenido 390 px en viewport de 390 px, sin errores de consola. Evidencias locales en `artifacts/verification/`.
- [ ] Completar prueba de push visible y service worker tras autorizar el permiso de notificaciones de localhost:5301.
- [ ] Ejecutar `pnpm test:redis` con una instancia aislada de Redis: tres pruebas de concurrencia entre instancias, consumo único y presencia. Para el trabajo local, usar una instancia nativa o remota de pruebas, sin Docker (preferencia del usuario).
- [ ] Activar la limpieza de R2 y verificar Redis en el entorno de producción.
- [x] Rediseño validado el 23/11/2026: typecheck, build completo, 15 pruebas unitarias y 77 comprobaciones HTTP con escenarios WebSocket. En navegador: envío, hilos, buscador, perfil, acento persistente y navegación móvil sin desbordamiento a 390 px; sin errores de consola. Evidencias en `artifacts/verification/redesign-live-*.jpg`.
- [x] Rediseño completo validado el 23/12/2026: typecheck, build, 19 pruebas unitarias y 90 comprobaciones HTTP con WebSocket contra PostgreSQL local.
- La rama temporal `codex-redesign-review` caduca automáticamente el 24/11/2026 a las 17:00 (Tegucigalpa). Las cuentas de revisión existen solo en esa rama. Los e2e limpian sus propios datos al terminar.

## Despliegue
- [x] Preparado para Vercel (web) y Render (servidor), ruta elegida por el usuario el 23/12/2026: `render.yaml`, `apps/web/vercel.json` y guía [docs/08-publicar-paso-a-paso.md](docs/08-publicar-paso-a-paso.md). Las dos compilaciones simuladas en una copia limpia, contra PostgreSQL local.
- [x] Publicada el 23/12/2026 en Render, plan gratis: web https://ezydc.onrender.com (sitio estático) y servidor https://ezydc-api.onrender.com. Comprobado desde fuera: base de datos, registro con código, chat en vivo alcanzable y otros sitios rechazados. La web no va en Vercel para no compartir su cupo gratuito con otros proyectos.
- [ ] Añadir `https://ezydc.onrender.com` al CORS del bucket `dcezy` en Cloudflare R2: hasta entonces no se pueden subir archivos ni imágenes desde la web publicada.
- [ ] Confirmar con dos cuentas reales en la web publicada: entrar, mensajes, amistad y llamada.
- [ ] Ya publicado, comprobar qué IP ve el servidor detrás de Render: hoy el límite de intentos de quien no ha entrado puede compartirse entre varias personas. Suficiente para un grupo pequeño.
- [x] Registro solo con código (`REGISTRATION_CODE`; vacío = abierto). Pantallas `23`, `24` y `25` creadas en Stitch antes de programarlas.
- [x] Pantalla «Conectando…» mientras el servidor despierta y «No podemos conectar» sin internet. Antes, un fallo del servidor mostraba el acceso como si no hubiera sesión.
- [x] Solicitudes de amistad en vivo, con aviso (antes tardaban hasta 15 s y solo con Amigos abierto).

## Programa de Windows (`apps/desktop`)
- [x] Hecho con Electron 45: ventana propia, icono junto al reloj, avisos de Windows, selector de pantalla propio, página sin conexión y actualización desde GitHub Releases. Probado empaquetado en Windows 10: registro, compartir a 1080p30, micrófono, cerrar y reabrir. El sonido compartido excluye el de la llamada (medido con un tono).
- [x] Instalador 0.1.0 generado con `appUrl` = `https://ezydc.onrender.com` y publicado en [GitHub Releases](https://github.com/Ezy01v1/EzyDc/releases/latest) el 23/12/2026. Probado el programa empaquetado contra la web publicada; falta confirmar la instalación en el PC del usuario y en el de su amigo.
- [ ] Llamada real entre dos personas desde el programa, con pantalla y sonido.
- [ ] Pulsar para hablar solo funciona con la ventana delante; para usarlo dentro de un juego hace falta escuchar la tecla en todo Windows.
- [ ] Firma del instalador para quitar el aviso de Windows (de pago; más adelante).
