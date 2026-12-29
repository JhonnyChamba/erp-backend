import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddIsBulkImportToInventoryWarehouses1797500000000 implements MigrationInterface {
	name = 'AddIsBulkImportToInventoryWarehouses1797500000000';

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`
			ALTER TABLE "tab_inventory_warehouse"
			ADD COLUMN IF NOT EXISTS "is_bulk_import" boolean NOT NULL DEFAULT false
		`);
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`
			ALTER TABLE "tab_inventory_warehouse"
			DROP COLUMN IF EXISTS "is_bulk_import"
		`);
	}
}
