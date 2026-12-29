import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePasswordResetTokenTable1797900000000 implements MigrationInterface {
	name = 'CreatePasswordResetTokenTable1797900000000';

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`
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
			)
		`);
		await queryRunner.query(`
			CREATE INDEX IF NOT EXISTS "IDX_tab_password_reset_token_user_used"
			ON "tab_password_reset_token" ("user_id", "used_at")
		`);
		await queryRunner.query(`
			CREATE INDEX IF NOT EXISTS "IDX_tab_password_reset_token_expires"
			ON "tab_password_reset_token" ("expires_at")
		`);
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`DROP INDEX IF EXISTS "IDX_tab_password_reset_token_expires"`);
		await queryRunner.query(`DROP INDEX IF EXISTS "IDX_tab_password_reset_token_user_used"`);
		await queryRunner.query(`DROP TABLE IF EXISTS "tab_password_reset_token"`);
	}
}
