import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddIsBulkImportToServicesAndContacts1797800000000 implements MigrationInterface {
	name = 'AddIsBulkImportToServicesAndContacts1797800000000';

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`ALTER TABLE "tab_inventory_service" ADD COLUMN IF NOT EXISTS "is_bulk_import" boolean NOT NULL DEFAULT false`);
		await queryRunner.query(`ALTER TABLE "tab_inventory_subcontract" ADD COLUMN IF NOT EXISTS "is_bulk_import" boolean NOT NULL DEFAULT false`);
		await queryRunner.query(`ALTER TABLE "tab_contact_category" ADD COLUMN IF NOT EXISTS "is_bulk_import" boolean NOT NULL DEFAULT false`);
		await queryRunner.query(`ALTER TABLE "tab_customer" ADD COLUMN IF NOT EXISTS "is_bulk_import" boolean NOT NULL DEFAULT false`);
		await queryRunner.query(`ALTER TABLE "tab_provider" ADD COLUMN IF NOT EXISTS "is_bulk_import" boolean NOT NULL DEFAULT false`);
		await queryRunner.query(`ALTER TABLE "tab_seller" ADD COLUMN IF NOT EXISTS "is_bulk_import" boolean NOT NULL DEFAULT false`);
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`ALTER TABLE "tab_seller" DROP COLUMN IF EXISTS "is_bulk_import"`);
		await queryRunner.query(`ALTER TABLE "tab_provider" DROP COLUMN IF EXISTS "is_bulk_import"`);
		await queryRunner.query(`ALTER TABLE "tab_customer" DROP COLUMN IF EXISTS "is_bulk_import"`);
		await queryRunner.query(`ALTER TABLE "tab_contact_category" DROP COLUMN IF EXISTS "is_bulk_import"`);
		await queryRunner.query(`ALTER TABLE "tab_inventory_subcontract" DROP COLUMN IF EXISTS "is_bulk_import"`);
		await queryRunner.query(`ALTER TABLE "tab_inventory_service" DROP COLUMN IF EXISTS "is_bulk_import"`);
	}
}
