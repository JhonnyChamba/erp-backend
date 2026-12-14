import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCompanyCleanHistoryTable1797000000000 implements MigrationInterface {
	name = 'CreateCompanyCleanHistoryTable1797000000000';

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`
			CREATE TABLE IF NOT EXISTS "tab_company_clean_history" (
				"id" SERIAL PRIMARY KEY,
				"code" VARCHAR(20) NOT NULL UNIQUE,
				"company_id" INTEGER NOT NULL REFERENCES "tab_company"("id") ON DELETE RESTRICT,
				"company_name" VARCHAR(255) NOT NULL,
				"company_ruc" VARCHAR(30) NOT NULL,
				"user_id" INTEGER NOT NULL,
				"user_name" VARCHAR(255) NOT NULL,
				"status" VARCHAR(30) NOT NULL DEFAULT 'IN_PROGRESS',
				"started_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
				"finished_at" TIMESTAMPTZ NULL,
				"keep_tables" JSONB NOT NULL DEFAULT '[]',
				"summary" JSONB NOT NULL DEFAULT '[]',
				"total_tables" INTEGER NOT NULL DEFAULT 0,
				"total_rows_deleted" INTEGER NOT NULL DEFAULT 0,
				"error_message" TEXT NULL,
				"created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
			);
		`);

		await queryRunner.query(`
			CREATE INDEX IF NOT EXISTS "IDX_company_clean_history_company_status"
			ON "tab_company_clean_history" ("company_id", "status");
		`);

		await queryRunner.query(`
			CREATE INDEX IF NOT EXISTS "IDX_company_clean_history_created_at"
			ON "tab_company_clean_history" ("created_at");
		`);
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`DROP INDEX IF EXISTS "IDX_company_clean_history_created_at";`);
		await queryRunner.query(`DROP INDEX IF EXISTS "IDX_company_clean_history_company_status";`);
		await queryRunner.query(`DROP TABLE IF EXISTS "tab_company_clean_history";`);
	}
}
