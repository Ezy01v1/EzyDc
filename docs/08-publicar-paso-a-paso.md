# 8. Publicar ezyDC paso a paso (Vercel + Render) y programa de Windows

Decidido el 23/12/2026. Sustituye a la ruta Railway + Vercel + Upstash de [07-despliegue.md](07-despliegue.md) mientras haya un solo servidor.

| Parte | Dónde | Por qué |
|---|---|---|
| Web | Vercel (gratis) | Abre rápido aunque el servidor esté dormido |
| Servidor y chat | Render (gratis para empezar) | Necesita estar siempre encendido y mantener conexiones abiertas |
| Datos, archivos, llamadas | Neon, R2 y LiveKit | Como ahora |

- **Todo en Vercel, descartado:** cierra cada conexión en vivo a los 5 minutos en el plan gratis y obligaría a añadir Redis.
- **Redis, no hace falta** con un solo servidor. Si algún día hay varios, volver a la guía 7.
- Render gratis se duerme tras 15 minutos sin uso y tarda cerca de un minuto en despertar. La web muestra «Conectando…» mientras tanto.

## Antes de empezar

1. El código tiene que estar en `main` (Render y Vercel publican desde ahí).
2. Cambia la contraseña de la base de datos en Neon y actualiza `DATABASE_URL` y `DIRECT_URL` en `apps/api/.env`.
3. Ten abierto `apps/api/.env`: de ahí copias los valores. No los pegues en ningún chat ni en el repositorio.

## 1. Servidor en Render

1. Entra en render.com con tu cuenta de GitHub.
2. *New → Blueprint* y elige este repositorio. Render lee `render.yaml` y prepara `ezydc-api`.
3. Rellena las variables que pide:
   - `DATABASE_URL`, `DIRECT_URL`, `TOTP_ENCRYPTION_KEY`, `LIVEKIT_*`, `R2_*` y `VAPID_*`: las mismas de `apps/api/.env`.
   - `REGISTRATION_CODE`: el código que darás a tus amigos. Vacío deja el registro abierto a cualquiera.
   - `CORS_ORIGINS`: de momento `https://ezydc.vercel.app`; se corrige en el paso 3 si la dirección final es otra.
4. Cuando termine, abre `https://ezydc-api.onrender.com/api/health`. Debe responder `{"ok":true,"db":true}`.

Si Render asigna otra dirección (el nombre estaba ocupado), cámbiala en `apps/web/vercel.json` y en `VITE_WS_URL` del paso 2.

## 2. Web en Vercel

1. Entra en vercel.com con tu cuenta de GitHub. *Add New → Project* y elige este repositorio.
2. **Root Directory:** `apps/web`. Lo demás lo pone `apps/web/vercel.json`.
3. **Environment Variables:** `VITE_WS_URL` = `https://ezydc-api.onrender.com`.
4. *Deploy* y apunta la dirección que te da.

## 3. Unir las dos partes

1. En Render, pon en `CORS_ORIGINS` la dirección exacta de Vercel, con `https://` y sin `/` al final.
2. En Cloudflare R2, añade esa dirección a los orígenes permitidos (CORS) del bucket.
3. Comprueba desde la web: entrar, crear una cuenta con el código, enviar mensajes entre dos cuentas y una llamada.

## 4. Programa de Windows

El programa es una ventana propia que abre la web publicada. Por eso los cambios de la app le llegan solos.

1. Escribe la dirección de Vercel en `appUrl`, dentro de `apps/desktop/package.json`.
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
