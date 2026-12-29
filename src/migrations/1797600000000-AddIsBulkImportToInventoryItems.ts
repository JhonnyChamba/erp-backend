import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddIsBulkImportToInventoryItems1797600000000 implements MigrationInterface {
	name = 'AddIsBulkImportToInventoryItems1797600000000';

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`
			ALTER TABLE "tab_inventory_item"
			ADD COLUMN IF NOT EXISTS "is_bulk_import" boolean NOT NULL DEFAULT false
		`);
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`
			ALTER TABLE "tab_inventory_item"
			DROP COLUMN IF EXISTS "is_bulk_import"
		`);
	}
}
