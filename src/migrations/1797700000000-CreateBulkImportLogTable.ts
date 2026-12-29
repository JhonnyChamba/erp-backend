import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateBulkImportLogTable1797700000000 implements MigrationInterface {
	name = 'CreateBulkImportLogTable1797700000000';

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`
			CREATE TABLE IF NOT EXISTS "tab_bulk_import_log" (
				"id" SERIAL NOT NULL,
				"company_id" integer NOT NULL,
				"module" character varying(40) NOT NULL,
				"entity_type" character varying(60) NOT NULL,
				"file_name" character varying(255) NULL,
				"mime_type" character varying(150) NULL,
				"file_size" integer NOT NULL DEFAULT 0,
				"file_content" bytea NULL,
				"total_rows" integer NOT NULL DEFAULT 0,
				"created_count" integer NOT NULL DEFAULT 0,
				"skipped_count" integer NOT NULL DEFAULT 0,
				"errors" jsonb NOT NULL DEFAULT '[]'::jsonb,
				"created_by" integer NULL,
				"created_user_name" character varying(180) NULL,
				"created_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
				CONSTRAINT "PK_tab_bulk_import_log" PRIMARY KEY ("id"),
				CONSTRAINT "FK_tab_bulk_import_log_company" FOREIGN KEY ("company_id") REFERENCES "tab_company"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
			)
		`);

		await queryRunner.query(`
			CREATE INDEX IF NOT EXISTS "IDX_tab_bulk_import_log_company_module"
			ON "tab_bulk_import_log" ("company_id", "module", "entity_type", "created_at" DESC)
		`);
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`DROP INDEX IF EXISTS "IDX_tab_bulk_import_log_company_module"`);
		await queryRunner.query(`DROP TABLE IF EXISTS "tab_bulk_import_log"`);
	}
}
