import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSriReliabilityEmailAndAuthSecurity1797300000000 implements MigrationInterface {
	name = 'AddSriReliabilityEmailAndAuthSecurity1797300000000';

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`
			ALTER TABLE "tab_company"
			ADD COLUMN IF NOT EXISTS "auto_send_email" boolean NOT NULL DEFAULT true
		`);

		await queryRunner.query(`
			ALTER TABLE "tab_users"
			ADD COLUMN IF NOT EXISTS "failed_login_attempts" integer NOT NULL DEFAULT 0,
			ADD COLUMN IF NOT EXISTS "locked_until" TIMESTAMP NULL
		`);

		await queryRunner.query(`
			CREATE TABLE IF NOT EXISTS "tab_auth_login_attempt" (
				"id" SERIAL NOT NULL,
				"email" character varying(180) NOT NULL,
				"user_id" integer NULL,
				"ip_address" character varying(64) NULL,
				"success" boolean NOT NULL DEFAULT false,
				"reason" character varying(120) NULL,
				"created_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
				CONSTRAINT "PK_tab_auth_login_attempt" PRIMARY KEY ("id")
			)
		`);

		await queryRunner.query(`
			CREATE TABLE IF NOT EXISTS "tab_sri_document_log" (
				"id" SERIAL NOT NULL,
				"company_id" integer NOT NULL,
				"document_type" character varying(30) NOT NULL,
				"document_id" integer NOT NULL,
				"previous_status" character varying(40) NULL,
				"new_status" character varying(40) NOT NULL,
				"sri_message" text NULL,
				"source" character varying(30) NOT NULL DEFAULT 'USER',
				"created_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
				CONSTRAINT "PK_tab_sri_document_log" PRIMARY KEY ("id"),
				CONSTRAINT "FK_tab_sri_document_log_company" FOREIGN KEY ("company_id") REFERENCES "tab_company"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
			)
		`);

		await queryRunner.query(`
			CREATE INDEX IF NOT EXISTS "IDX_tab_sri_document_log_doc"
			ON "tab_sri_document_log" ("company_id", "document_type", "document_id")
		`);

		const docTables = [
			'tab_invoice',
			'tab_credit_note',
			'tab_retention',
			'tab_purchase_liquidation',
		];

		for (const table of docTables) {
			await queryRunner.query(`
				ALTER TABLE "${table}"
				ADD COLUMN IF NOT EXISTS "sri_retry_count" integer NOT NULL DEFAULT 0,
				ADD COLUMN IF NOT EXISTS "sri_last_checked_at" TIMESTAMP NULL,
				ADD COLUMN IF NOT EXISTS "idempotency_key" character varying(100) NULL,
				ADD COLUMN IF NOT EXISTS "email_status" character varying(20) NULL,
				ADD COLUMN IF NOT EXISTS "email_sent_at" TIMESTAMP NULL,
				ADD COLUMN IF NOT EXISTS "email_recipient" character varying(180) NULL,
				ADD COLUMN IF NOT EXISTS "email_last_error" text NULL,
				ADD COLUMN IF NOT EXISTS "email_attempts" integer NOT NULL DEFAULT 0,
				ADD COLUMN IF NOT EXISTS "email_next_retry_at" TIMESTAMP NULL
			`);

			await queryRunner.query(`
				CREATE UNIQUE INDEX IF NOT EXISTS "UQ_${table}_company_idempotency"
				ON "${table}" ("company_id", "idempotency_key")
				WHERE "idempotency_key" IS NOT NULL AND "deleted" = false
			`);
		}
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		const docTables = [
			'tab_invoice',
			'tab_credit_note',
			'tab_retention',
			'tab_purchase_liquidation',
		];

		for (const table of docTables) {
			await queryRunner.query(`DROP INDEX IF EXISTS "UQ_${table}_company_idempotency"`);
			await queryRunner.query(`
				ALTER TABLE "${table}"
				DROP COLUMN IF EXISTS "email_next_retry_at",
				DROP COLUMN IF EXISTS "email_attempts",
				DROP COLUMN IF EXISTS "email_last_error",
				DROP COLUMN IF EXISTS "email_recipient",
				DROP COLUMN IF EXISTS "email_sent_at",
				DROP COLUMN IF EXISTS "email_status",
				DROP COLUMN IF EXISTS "idempotency_key",
				DROP COLUMN IF EXISTS "sri_last_checked_at",
				DROP COLUMN IF EXISTS "sri_retry_count"
			`);
		}

		await queryRunner.query(`DROP INDEX IF EXISTS "IDX_tab_sri_document_log_doc"`);
		await queryRunner.query(`DROP TABLE IF EXISTS "tab_sri_document_log"`);
		await queryRunner.query(`DROP TABLE IF EXISTS "tab_auth_login_attempt"`);
		await queryRunner.query(`
			ALTER TABLE "tab_users"
			DROP COLUMN IF EXISTS "locked_until",
			DROP COLUMN IF EXISTS "failed_login_attempts"
		`);
		await queryRunner.query(`
			ALTER TABLE "tab_company"
			DROP COLUMN IF EXISTS "auto_send_email"
		`);
	}
}
