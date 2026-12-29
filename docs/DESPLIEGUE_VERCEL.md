# Guía de Despliegue en Vercel (Backend)

Este documento describe las variables de entorno requeridas en Vercel para `erp-backend`, el orden correcto de despliegue y la verificación del cron del SRI.

---

## 1. Variables de entorno en Vercel

Configúralas en **Vercel → Proyecto Backend → Settings → Environment Variables** (ambiente **Production**).

### Base de datos y núcleo (Obligatorias)

| Variable | Para qué sirve | Si falta |
|---|---|---|
| `NODE_ENV` | Debe ser `production` en producción | Desactiva protecciones estrictas de producción |
| `DATABASE_URL` *(o `DATABASE_HOST`, `DATABASE_PORT`, `DATABASE_USER`, `DATABASE_PASSWORD`, `DATABASE_NAME`, `DATABASE_SSL`)* | Conexión a PostgreSQL / Supabase Pooler | El backend no arranca |
| `DATABASE_SYNCHRONIZE` | Debe ser `false` siempre en producción | Si es `true` con `NODE_ENV=production`, la app se detiene al arrancar |
| `JWT_SECRET` | Firma de tokens JWT de sesión | Error al autenticar o firmar sesiones |
| `JWT_EXPIRES_IN` | Duración del JWT (ej. `15h`) | Usa valor por defecto |
| `SECRETS_KEY` | Clave de cifrado AES-256-GCM para `.p12` y claves SMTP | Falla el cifrado/descifrado de certificados y SMTP en producción |
| `FRONTEND_URL` | Orígenes permitidos para CORS (separados por coma) y URL base para el enlace de recuperación de contraseña | En producción bloquea CORS o falla al arrancar; el enlace de recuperación apuntará a `http://localhost:5173` |

### Cron del SRI (Obligatoria en Vercel)

| Variable | Para qué sirve | Si falta |
|---|---|---|
| `CRON_SECRET` | Secreto compartido para autorizar `GET /sri/cron/poll` (`Authorization: Bearer <CRON_SECRET>`) y `POST /sri/cron/poll` (`x-cron-secret`) | El endpoint `/sri/cron/poll` rechaza todas las peticiones (401/503) |
| `SRI_MAX_RETRY_ATTEMPTS` | Máximo de reintentos por comprobante pendiente (por defecto `12`) | Usa `12` |
| `SRI_MAX_RETRY_HOURS` | Ventana máxima en horas para seguir consultando al SRI (por defecto `48`) | Usa `48` |

### Almacenamiento (Obligatoria si usas Supabase Storage)

| Variable | Para qué sirve | Si falta |
|---|---|---|
| `SUPABASE_URL` | URL base del proyecto Supabase Storage | Falla con error explícito al subir/eliminar archivos en Supabase |
| `SUPABASE_KEY` *(o `SUPABASE_SERVICE_ROLE_KEY`)* | Credencial de acceso al bucket de Supabase | No puede autenticar contra Supabase Storage |
| `SUPABASE_BUCKET` | Nombre del bucket (por defecto `deskounta-assets`) | Usa `deskounta-assets` |

### Correo SMTP global (Obligatoria para recuperación de contraseña y envío de comprobantes sin SMTP propio de empresa)

| Variable | Para qué sirve | Si falta |
|---|---|---|
| `SMTP_HOST` | Servidor SMTP (ej. `smtp.gmail.com`) | Se omite el envío de correos (recuperación y comprobantes sin SMTP de empresa) |
| `SMTP_PORT` | Puerto SMTP (`465` SSL o `587` STARTTLS) | Usa `587` |
| `SMTP_SECURE` | `true` para puerto `465`, `false` para `587` | Usa `false` |
| `SMTP_USER` | Usuario/correo de autenticación SMTP | Falla autenticación si el servidor la exige |
| `SMTP_PASSWORD` | Contraseña o App Password SMTP | Falla autenticación SMTP |
| `SMTP_FROM_NAME` | Nombre del remitente | Usa `Deskounta Facturación` |
| `SMTP_FROM_EMAIL` | Dirección remitente visible | Usa `SMTP_USER` o `no-reply@deskounta.com` |

### Seguridad y límites (Opcionales con valores por defecto)

| Variable | Para qué sirve |
|---|---|
| `BODY_LIMIT` | Límite de tamaño del cuerpo HTTP (por defecto `5mb`) |
| `THROTTLE_TTL_MS`, `THROTTLE_LIMIT` | Rate limit general (por defecto `60000` ms / `120` req) |
| `THROTTLE_LOGIN_TTL_MS`, `THROTTLE_LOGIN_LIMIT` | Rate limit de login |
| `THROTTLE_SRI_TTL_MS`, `THROTTLE_SRI_LIMIT` | Rate limit de emisión SRI |
| `THROTTLE_AUTH_RESET_TTL_MS`, `THROTTLE_AUTH_RESET_LIMIT` | Rate limit de recuperación de contraseña (por defecto `60000` ms / `5` req) |
| `LOGIN_MAX_ATTEMPTS`, `LOGIN_LOCK_MINUTES` | Bloqueo temporal tras intentos fallidos |
| `BACKEND_PUBLIC_URL` | URL pública del backend (opcional) |
| `REGISTRO_CIVIL_API_URL`, `REGISTRO_CIVIL_API_KEY` | Consulta externa opcional de cédula/RUC |

---

## 2. Orden de pasos para desplegar

1. **Configurar variables de entorno** en Vercel (sección anterior).
2. **Ejecutar migraciones pendientes** contra la base de producción antes de activar el tráfico del código nuevo (ver `docs/MIGRACIONES_PENDIENTES.md`).
3. **Desplegar (`Redeploy` o `git push` a `main`)** para que Vercel compile con las variables y sirva sobre el esquema actualizado.
4. **Probar el cron manualmente** desde consola:
   ```bash
   curl -i -H "Authorization: Bearer TU_CRON_SECRET" https://tu-backend.vercel.app/sri/cron/poll
   ```
   Debe responder `200 OK` con JSON `{ "checked": ..., "authorized": ..., "emailsRetried": ... }`.

---

## 3. Coincidencia de `vercel.json` con `SriCronController`

- `vercel.json` define:
  ```json
  "crons": [
    {
      "path": "/sri/cron/poll",
      "schedule": "0 5 * * *"
    }
  ]
  ```
- Vercel Cron realiza una petición **`GET /sri/cron/poll`** enviando el encabezado **`Authorization: Bearer <CRON_SECRET>`**.
- `SriCronController` (`src/modules/sales/presentation/sri-cron.controller.ts`) acepta **`GET /sri/cron/poll`** (y `POST /sri/cron/poll`), validando `Authorization: Bearer <CRON_SECRET>` (y `x-cron-secret`) en tiempo constante. **Coincide exactamente.**
- **Nota de plan Vercel:** El horario `0 5 * * *` (1 vez al día a las 05:00 UTC) cumple el límite del plan **Hobby** de Vercel. Si actualizas a plan **Pro**, puedes cambiar el `schedule` a `*/5 * * * *` para consultar autorizaciones pendientes cada 5 minutos.
