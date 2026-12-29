# Migraciones Pendientes

Este documento detalla las 3 migraciones nuevas pendientes de aplicar en orden cronológico. Todas son idempotentes (`IF NOT EXISTS` / `IF EXISTS`), compatibles con el código anterior y reversibles.

---

## Orden de ejecución

1. `1797900000000-CreatePasswordResetTokenTable`
2. `1798000000000-AddPaymentsJsonbToInvoice`
3. `1798100000000-AddRetentionAgentToCompany`

---

## 1. `1797900000000-CreatePasswordResetTokenTable`

- **Qué hace:** Crea la tabla `tab_password_reset_token` (clave primaria entera `SERIAL`) e índices para almacenar tokens hasheados de recuperación de contraseña de un solo uso (caducidad 30 min) vinculados a `tab_users`.
- **Entidad ORM:** `src/auth/entities/password-reset-token.orm-entity.ts` (`PasswordResetTokenOrmEntity`).
- **SQL equivalente (`up`):**
  ```sql
  CREATE TABLE IF NOT EXISTS "tab_password_reset_token" (
    "id" SERIAL NOT NULL,
    "user_id" integer NOT NULL,
    "token_hash" character varying(128) NOT NULL,
    "expires_at" TIMESTAMP NOT NULL,
    "used_at" TIMESTAMP,
    "request_ip" character varying(64),
    "created_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PK_tab_password_reset_token" PRIMARY KEY ("id"),
    CONSTRAINT "UQ_tab_password_reset_token_hash" UNIQUE ("token_hash"),
    CONSTRAINT "FK_tab_password_reset_token_user" FOREIGN KEY ("user_id") REFERENCES "tab_users"("id") ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS "IDX_tab_password_reset_token_user_used"
  ON "tab_password_reset_token" ("user_id", "used_at");

  CREATE INDEX IF NOT EXISTS "IDX_tab_password_reset_token_expires"
  ON "tab_password_reset_token" ("expires_at");
  ```
- **Reversión (`down`):**
  ```sql
  DROP INDEX IF EXISTS "IDX_tab_password_reset_token_expires";
  DROP INDEX IF EXISTS "IDX_tab_password_reset_token_user_used";
  DROP TABLE IF EXISTS "tab_password_reset_token";
  ```

---

## 2. `1798000000000-AddPaymentsJsonbToInvoice`

- **Qué hace:** Agrega la columna nullable `payments` (`jsonb`) en `tab_invoice` para guardar 1..N formas de pago con `formaPago`, `total`, `plazo` y `unidadTiempo`.
- **Entidad ORM:** `src/modules/sales/infrastructure/persistence/invoice.orm-entity.ts` (`InvoiceOrmEntity`).
- **SQL equivalente (`up`):**
  ```sql
  ALTER TABLE "tab_invoice" ADD COLUMN IF NOT EXISTS "payments" jsonb;
  ```
- **Reversión (`down`):**
  ```sql
  ALTER TABLE "tab_invoice" DROP COLUMN IF EXISTS "payments";
  ```

---

## 3. `1798100000000-AddRetentionAgentToCompany`

- **Qué hace:** Agrega la columna nullable `retention_agent` (`character varying(20)`) en `tab_company` para registrar el número de resolución de Agente de Retención del SRI.
- **Entidad ORM:** `src/modules/company/infrastructure/persistence/company.orm-entity.ts` (`CompanyOrmEntity`).
- **SQL equivalente (`up`):**
  ```sql
  ALTER TABLE "tab_company" ADD COLUMN IF NOT EXISTS "retention_agent" character varying(20);
  ```
- **Reversión (`down`):**
  ```sql
  ALTER TABLE "tab_company" DROP COLUMN IF EXISTS "retention_agent";
  ```

---

## Comandos de ejecución y reversión

```bash
# Ver estado de migraciones
npx typeorm-ts-node-commonjs migration:show -d src/data-source.ts

# Aplicar migraciones pendientes
npm run migration:run

# Revertir la última migración aplicada (ejecutar 1 vez por cada migración a deshacer)
npm run migration:revert
```

---

## Consultas de comprobación (solo lectura)

```sql
-- 1. Verificar registro en tabla de migraciones de TypeORM
SELECT id, timestamp, name
FROM migrations
WHERE name IN (
  'CreatePasswordResetTokenTable1797900000000',
  'AddPaymentsJsonbToInvoice1798000000000',
  'AddRetentionAgentToCompany1798100000000'
)
ORDER BY timestamp ASC;

-- 2. Verificar tabla tab_password_reset_token y sus columnas
SELECT column_name, data_type, is_nullable, character_maximum_length
FROM information_schema.columns
WHERE table_name = 'tab_password_reset_token'
ORDER BY ordinal_position;

-- 3. Verificar columnas agregadas en tab_invoice y tab_company
SELECT table_name, column_name, data_type, is_nullable, character_maximum_length
FROM information_schema.columns
WHERE (table_name = 'tab_invoice' AND column_name = 'payments')
   OR (table_name = 'tab_company' AND column_name = 'retention_agent');
```
