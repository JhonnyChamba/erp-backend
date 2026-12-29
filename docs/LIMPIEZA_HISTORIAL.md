# Limpieza de Historial Git (`db-backup.json`)

El archivo `db-backup.json` fue eliminado del seguimiento actual de Git (`git rm --cached`), pero permanecía en commits anteriores del historial.

---

## 1. Cómo comprobar en qué commits existe (solo lectura)

```bash
git log --all --oneline -- db-backup.json
```

---

## 2. Procedimiento ejecutado en clon separado (Tarea 8)

Para proteger el árbol de trabajo actual con cambios locales sin commitear, la limpieza se realizó en un clon separado:

- **Respaldo previo (bundle):** `C:\deskounta\_respaldo\erp-backend-antes.bundle`
- **Clon limpio:** `C:\deskounta\_limpio\erp-backend-limpio`
- **Commits donde aparecía `db-backup.json`:** 2 commits (`d26f6a9` y `2737442`)
- **Total de commits tras la limpieza:** 117 commits (507 archivos rastreados en `git ls-files`, verificación `git log --all -- db-backup.json` vacía)

Pasos aplicados en el clon:
1. Respaldo completo con `git bundle create ... --all`.
2. Clonado aislado con `git clone --no-local`.
3. Eliminación de `db-backup.json` de todo el historial con `git-filter-repo` (o `git filter-branch` si no está disponible).
4. Limpieza de `reflog` y recolección de basura (`git reflog expire --expire=now --all` y `git gc --prune=now --aggressive`).
5. Verificación de que `git log --all -- db-backup.json` devuelve vacío y que `npx nest build` + `npx jest` pasan dentro del clon limpio.

---

## 3. Cómo reemplazar tu repositorio y hacer push forzado (cuando tú lo apruebes)

> **Advertencia:** Hacer `push --force` reescribe el historial remoto en GitHub. Coordínalo antes si alguien más tiene clones locales.

1. Revisa el clon limpio y confirma que no falta ningún archivo ni cambio tuyo.
2. Si tienes cambios locales sin commitear en `C:\deskounta\erp-backend`, guárdalos o aplícalos en el clon limpio mediante un parche (`git diff`).
3. Dentro del clon limpio, apunta `origin` al repositorio remoto real de GitHub y ejecuta:
   ```bash
   git remote set-url origin https://github.com/JhonnyChamba/erp-backend.git
   git push origin --force --all
   git push origin --force --tags
   ```
4. Vuelve a clonar el repositorio limpio o sincroniza tu carpeta de trabajo con `git fetch origin && git reset --hard origin/main` (solo después de haber respaldado tus cambios locales).

---

## 4. Credenciales y secretos que deben rotarse

Cualquier secreto que haya existido en `db-backup.json` o en el historial previo debe considerarse expuesto y rotarse:

| Secreto / Credencial | Dónde se cambia |
|---|---|
| Contraseñas de usuarios del ERP presentes en el respaldo | Desde el ERP o restablecimiento de contraseña (`tab_users`) |
| Credencial de conexión a PostgreSQL / Supabase (`DATABASE_URL` / `DATABASE_PASSWORD`) | Panel de Supabase → Settings → Database, y luego actualizar en Vercel / `.env` |
| `JWT_SECRET` | Generar un secreto nuevo aleatorio y actualizar en Vercel / `.env` (invalida sesiones actuales) |
| `SECRETS_KEY` | **Precaución:** cifra claves `.p12` y SMTP en BD; si se rota, hay que volver a guardar los `.p12` y contraseñas SMTP |
| Claves SMTP (`SMTP_PASSWORD` global y por empresa) | Proveedor de correo / app password, y luego en Vercel / `.env` / configuración de empresa |
| Claves de Supabase Storage (`SUPABASE_KEY` / `SUPABASE_SERVICE_ROLE_KEY`) | Panel de Supabase → Settings → API, y luego actualizar en Vercel / `.env` |
| Certificados `.p12` y sus contraseñas | Solo si estuvieran almacenados en el respaldo; re-subir certificado o cambiar clave según corresponda |
| `CRON_SECRET` | Generar nuevo secreto aleatorio y actualizar en Vercel (Variables de Entorno) |
