import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddIsBulkImportToInventoryCategories1797400000000 implements MigrationInterface {
	name = 'AddIsBulkImportToInventoryCategories1797400000000';

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`
			ALTER TABLE "tab_inventory_category"
			ADD COLUMN IF NOT EXISTS "is_bulk_import" boolean NOT NULL DEFAULT false
		`);
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`
			ALTER TABLE "tab_inventory_category"
			DROP COLUMN IF EXISTS "is_bulk_import"
		`);
	}
}
