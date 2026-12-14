import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateContactCategoriesAndSubmodule1796700000000 implements MigrationInterface {
	name = 'CreateContactCategoriesAndSubmodule1796700000000';

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`
			CREATE TABLE IF NOT EXISTS "tab_contact_category" (
				"id" SERIAL PRIMARY KEY,
				"company_id" INTEGER NOT NULL,
				"code" VARCHAR(255) NOT NULL,
				"name" VARCHAR(255) NOT NULL,
				"category_type" VARCHAR(20) NOT NULL,
				"description" TEXT NULL,
				"status" BOOLEAN NOT NULL DEFAULT true,
				"deleted" BOOLEAN NOT NULL DEFAULT false,
				"created_by" INTEGER NULL,
				"updated_by" INTEGER NULL,
				"created_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
				"updated_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
			);
		`);

		await queryRunner.query(`
			CREATE UNIQUE INDEX IF NOT EXISTS "UQ_contact_category_company_code"
			ON "tab_contact_category" ("company_id", "code")
			WHERE "deleted" = false;
		`);

		await queryRunner.query(`ALTER TABLE "tab_customer" ADD COLUMN IF NOT EXISTS "category_id" INTEGER NULL;`);
		await queryRunner.query(`ALTER TABLE "tab_provider" ADD COLUMN IF NOT EXISTS "category_id" INTEGER NULL;`);
		await queryRunner.query(`ALTER TABLE "tab_seller" ADD COLUMN IF NOT EXISTS "category_id" INTEGER NULL;`);

		const modRows = await queryRunner.query(`
			SELECT "module_id"
			FROM "tab_sub_module"
			WHERE "url_desc" IN ('/clientes', '/contactos?tab=clientes', '/proveedores')
				AND "deleted" = false
			LIMIT 1;
		`);

		if (modRows && modRows.length > 0) {
			const moduleId = modRows[0].module_id;
			await queryRunner.query(`
				INSERT INTO "tab_sub_module" ("code", "desc_icon", "description", "url_desc", "order_index", "module_id", "enabled", "deleted")
				SELECT 'SUB-CONT-CAT', 'solar:tag-bold-duotone', 'Categorías', '/contactos?tab=categorias', 4, ${moduleId}, true, false
				WHERE NOT EXISTS (
					SELECT 1 FROM "tab_sub_module"
					WHERE "url_desc" = '/contactos?tab=categorias' OR "code" = 'SUB-CONT-CAT'
				);
			`);
		}
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`DELETE FROM "tab_sub_module" WHERE "code" = 'SUB-CONT-CAT' OR "url_desc" = '/contactos?tab=categorias';`);
		await queryRunner.query(`ALTER TABLE "tab_seller" DROP COLUMN IF EXISTS "category_id";`);
		await queryRunner.query(`ALTER TABLE "tab_provider" DROP COLUMN IF EXISTS "category_id";`);
		await queryRunner.query(`ALTER TABLE "tab_customer" DROP COLUMN IF EXISTS "category_id";`);
		await queryRunner.query(`DROP INDEX IF EXISTS "UQ_contact_category_company_code";`);
		await queryRunner.query(`DROP TABLE IF EXISTS "tab_contact_category";`);
	}
}
