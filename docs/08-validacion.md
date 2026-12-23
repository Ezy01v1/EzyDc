# Validación y puesta en marcha de los cambios del 22/11/2026

## Comprobaciones locales

Desde la raíz del monorepo:

```powershell
pnpm typecheck
pnpm test
pnpm build
```

`pnpm test` compila shared y API, y ejecuta pruebas de permisos, sesiones revocadas, TOTP/anti-replay, cifrado autenticado, presencia, rate limit local, emojis externos, SSRF/redirecciones, limpieza de objetos y archivo de hilos. No necesita base de datos.

`pnpm test:redis` añade tres pruebas contra Redis real y requiere `REDIS_TEST_URL`, apuntando a una instancia de pruebas. Verifica límites concurrentes entre dos clientes, reinicio tras caducar un bloqueo corto, consumo único y presencia compartida. No usa FLUSHDB: limpia únicamente sus propias claves. CI lo ejecuta con Redis 7.4 desechable. La ejecución local está pendiente porque Docker Desktop devuelve error 500.

En Windows, detener la API antes de `pnpm build`: Prisma necesita reemplazar su DLL y el proceso en ejecución puede bloquearla con EPERM.

## Integración aislada

Crear una base de pruebas o rama temporal. No usar la rama de producción. Configurar `apps/api/.env.e2e`, que está ignorado por Git:

```dotenv
DATABASE_URL=postgresql://USUARIO:CLAVE@HOST/BASE_DE_PRUEBAS
DIRECT_URL=postgresql://USUARIO:CLAVE@HOST/BASE_DE_PRUEBAS
E2E_DATABASE_HOST=HOST
E2E_API_URL=http://localhost:3101/api
PORT=3101
CORS_ORIGINS=http://localhost:5301
R2_CLEANUP_ENABLED=false
```

Desde `apps/api`, con Node 24:

```powershell
node --env-file=.env --env-file=.env.e2e node_modules/prisma/build/index.js migrate deploy
node --env-file=.env --env-file=.env.e2e dist/main.js
```

En otra terminal, desde la raíz: `pnpm test:e2e`. El script carga `.env.e2e` si existe y exige host de base y URL de API explícitos. Crea cuentas únicas `e2e…@example.test`, valida los flujos REST y WebSocket y elimina exclusivamente los registros que creó. CI usa PostgreSQL 18 desechable.

Para revisar la UI contra esa API:

```powershell
$env:VITE_DEV_API='http://127.0.0.1:3101'
pnpm --filter @ezydc/web exec vite --port 5301
```

## Antes de usar el código nuevo en producción

1. Aplicar `20261122000000_thread_activity` mediante `pnpm db:deploy` contra el destino correcto. Añade una columna de actividad y un índice; no borra datos. Se probó en la rama temporal de Neon.
2. Definir `TOTP_ENCRYPTION_KEY`: 32 bytes en base64. El arranque en producción ahora la exige. Si ya había secretos TOTP cifrados mediante la derivación de JWT, conservar esa misma clave derivada o migrar los secretos antes de elegir una nueva.
3. Configurar `REDIS_URL` para rate limit, caché, presencia y adapter entre réplicas. El modo multirréplica con Redis real aún requiere validación.
4. Activar `R2_CLEANUP_ENABLED=true` si se desea la limpieza cada seis horas. Solo elimina objetos en `att/` y `emojis/` de más de 24 horas sin referencia en BD. No se ha ejecutado contra el bucket real.
5. Completar la prueba de push visible y service worker tras autorizar el permiso del navegador. Login, hilos, archivo/reapertura, Seguridad y Amigos ya se revisaron en navegador integrado. Se corrigió un desbordamiento del formulario móvil de Amigos y se verificó un ancho de contenido de 390 px para viewport de 390 px, sin errores de consola. Evidencias locales: `artifacts/verification/thread-desktop.jpg` y `artifacts/verification/friends-mobile.jpg`.

Los JWT anteriores no llevan identificador de sesión: tras actualizar, los clientes deben renovar sus tokens o iniciar sesión nuevamente.

La rama temporal `codex-ezydc-validation-ws` caduca el 23/11/2026 a las 07:00 UTC (23/11 a la 01:00 en Tegucigalpa). La configuración principal de Neon y su contraseña no se modificaron.
