# 8. Publicar ezyDC paso a paso (Render) y programa de Windows

**Publicada el 23/12/2026:** web en https://ezydc.onrender.com y servidor en https://ezydc-api.onrender.com, los dos en Render y gratis. Sustituye a la ruta Railway + Vercel + Upstash de [07-despliegue.md](07-despliegue.md) mientras haya un solo servidor.

| Parte | Dónde | Por qué |
|---|---|---|
| Web | Render, sitio estático (gratis) | No se duerme: abre rápido aunque el servidor lo esté |
| Servidor y chat | Render (gratis para empezar) | Necesita estar siempre encendido y mantener conexiones abiertas |
| Datos, archivos, llamadas | Neon, R2 y LiveKit | Como ahora |

- **Vercel, descartado:** su cupo gratuito se comparte entre todos los proyectos de la cuenta. `apps/web/vercel.json` queda por si se retoma. El servidor nunca iría ahí: cierra cada conexión en vivo a los 5 minutos en el plan gratis y obligaría a añadir Redis.
- **Redis, no hace falta** con un solo servidor. Si algún día hay varios, volver a la guía 7.
- **Límites de Render gratis, para toda la cuenta:** 750 horas de servidor y 5 GB de tráfico al mes. Con tarjeta guardada, el tráfico extra se cobra; sin ella, se pausan los servicios gratuitos.
- El servidor gratis se duerme tras 15 minutos sin uso y tarda cerca de un minuto en despertar. La web muestra «Conectando…» mientras tanto.

## Antes de empezar

1. El código tiene que estar en `main` (Render publica desde ahí).
2. Cambia la contraseña de la base de datos en Neon y actualiza `DATABASE_URL` y `DIRECT_URL` en `apps/api/.env`.
3. Ten abierto `apps/api/.env`: de ahí copias los valores. No los pegues en ningún chat ni en el repositorio.

## 1. Servidor en Render

1. Entra en render.com con tu cuenta de GitHub.
2. *New → Blueprint* y elige este repositorio. Render lee `render.yaml` y prepara `ezydc-api`.
3. Rellena las variables que pide:
   - `DATABASE_URL`, `DIRECT_URL`, `TOTP_ENCRYPTION_KEY`, `LIVEKIT_*`, `R2_*` y `VAPID_*`: las mismas de `apps/api/.env`.
   - `REGISTRATION_CODE`: el código que darás a tus amigos. Vacío deja el registro abierto a cualquiera.
   - `CORS_ORIGINS`: la dirección de la web, `https://ezydc.onrender.com`, sin `/` al final.
4. Cuando termine, abre `https://ezydc-api.onrender.com/api/health`. Debe responder `{"ok":true,"db":true}`.

Si Render asigna otra dirección (el nombre estaba ocupado), úsala en la regla `/api/*` y en `VITE_WS_URL` del paso 2.

## 2. Web en Render

1. *New → Static Site* y elige este repositorio. Nombre: `ezydc`. Rama: `main`. *Root Directory*: vacío.
2. **Build Command:** `pnpm install --frozen-lockfile --prod=false --filter "@ezydc/web..." && pnpm --filter @ezydc/shared build && pnpm --filter @ezydc/web build`
3. **Publish Directory:** `apps/web/dist`
4. **Variables:** `VITE_WS_URL` = `https://ezydc-api.onrender.com` y `NODE_VERSION` = `24`.
5. **Redirects/Rewrites**, las tres con acción *Rewrite* y en este orden:

   | Source | Destination | Para qué |
   |---|---|---|
   | `/api/*` | `https://ezydc-api.onrender.com/api/*` | El navegador ve web y servidor como un solo sitio, y la sesión funciona |
   | `/assets/*` | `/no-existe` | Un archivo de una versión anterior da error 404 en vez de devolver la página, que quedaría mal guardada en caché |
   | `/*` | `/index.html` | Abre la app en cualquier dirección |

6. **Headers**, para `/*`: `X-Frame-Options` = `DENY` y `Referrer-Policy` = `strict-origin-when-cross-origin`.

## 3. Unir las dos partes

1. En el servidor de Render, comprueba que `CORS_ORIGINS` es la dirección exacta de la web.
2. En Cloudflare R2, añade esa dirección a los orígenes permitidos (CORS) del bucket.
3. Comprueba desde la web: entrar, crear una cuenta con el código, enviar mensajes entre dos cuentas y una llamada.

## 4. Programa de Windows

El programa es una ventana propia que abre la web publicada. Por eso los cambios de la app le llegan solos.

1. Escribe la dirección de la web en `appUrl`, dentro de `apps/desktop/package.json`.
2. La primera vez, descarga Electron: `pnpm --filter @ezydc/desktop run setup`.
3. Crea el instalador: `pnpm --filter @ezydc/desktop installer`. Queda en `apps/desktop/release/`.
4. Súbelo a *GitHub → Releases* con la etiqueta `v` + versión (por ejemplo `v0.1.0`), junto con `latest.yml` y el `.blockmap`. Con esos dos archivos el programa se actualiza solo.

Para sacar otra versión del programa, sube `version` en ese mismo `package.json` y repite los pasos 3 y 4. Solo hace falta si cambia `apps/desktop`.

Para probarlo contra tu ordenador, con `pnpm dev` en marcha: `pnpm --filter @ezydc/desktop start`.

**Aviso de Windows al instalar:** el instalador no lleva firma de pago, así que puede salir «Windows protegió su PC». Se pulsa *Más información → Ejecutar de todas formas*.

## Qué hace el programa

- Al cerrar la ventana sigue junto al reloj, con la llamada y los avisos activos. *Salir* está en el clic derecho de ese icono.
- Avisa de menciones, mensajes directos y solicitudes de amistad cuando no está delante. Se apaga en *Ajustes → Notificaciones*.
- Para compartir pantalla abre su propia ventana, con pantallas y ventanas. El sonido del ordenador se comparte sin la voz de la llamada, para que nadie se oiga con eco.
- Seguridad: la web no tiene acceso a los archivos ni al sistema; solo la dirección de ezyDC puede usar micrófono, cámara y pantalla, y los demás enlaces se abren en el navegador.
