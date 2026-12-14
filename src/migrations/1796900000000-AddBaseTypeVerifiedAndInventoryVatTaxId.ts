import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBaseTypeVerifiedAndInventoryVatTaxId1796900000000 implements MigrationInterface {
	name = 'AddBaseTypeVerifiedAndInventoryVatTaxId1796900000000';

	public async up(queryRunner: QueryRunner): Promise<void> {
		// 1. tab_taxes: base_type ('MONETARY' | 'UNITS') y verified (marca de verificación contra ficha SRI)
		await queryRunner.query(`ALTER TABLE "tab_taxes" ADD COLUMN IF NOT EXISTS "base_type" VARCHAR(20) NOT NULL DEFAULT 'MONETARY';`);
		await queryRunner.query(`ALTER TABLE "tab_taxes" ADD COLUMN IF NOT EXISTS "verified" BOOLEAN NOT NULL DEFAULT true;`);

		// IRBPNR usa unidades como baseImponible; ICE queda con 'MONETARY' provisional y sin verificar
		await queryRunner.query(`UPDATE "tab_taxes" SET "base_type" = 'UNITS', "verified" = true WHERE "sri_tax_code" = '5' OR "type" = 'IRBPNR';`);
		await queryRunner.query(`UPDATE "tab_taxes" SET "base_type" = 'MONETARY', "verified" = false WHERE "sri_tax_code" = '3' OR "type" = 'ICE';`);

		// 2. tab_invoice_detail_tax y tab_invoice_tax: base_type + tax_units para trazabilidad
		await queryRunner.query(`ALTER TABLE "tab_invoice_detail_tax" ADD COLUMN IF NOT EXISTS "base_type" VARCHAR(20) NOT NULL DEFAULT 'MONETARY';`);
		await queryRunner.query(`ALTER TABLE "tab_invoice_detail_tax" ADD COLUMN IF NOT EXISTS "tax_units" NUMERIC(12,4) NULL;`);
		await queryRunner.query(`ALTER TABLE "tab_invoice_tax" ADD COLUMN IF NOT EXISTS "base_type" VARCHAR(20) NOT NULL DEFAULT 'MONETARY';`);

		// 3. Inventario (artículos, servicios, subcontratos y catálogo unificado): vat_tax_id + extra_tax_ids en lugar de tax_rate
		const inventoryTables = ['tab_inventory_item', 'tab_inventory_service', 'tab_inventory_subcontract', 'tab_items'];
		for (const table of inventoryTables) {
			await queryRunner.query(`ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "vat_tax_id" INTEGER NULL REFERENCES "tab_taxes"("id") ON DELETE SET NULL;`);
			await queryRunner.query(`ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "extra_tax_ids" JSONB NOT NULL DEFAULT '[]';`);
			await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN IF EXISTS "tax_rate";`);
		}
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		const inventoryTables = ['tab_items', 'tab_inventory_subcontract', 'tab_inventory_service', 'tab_inventory_item'];
		for (const table of inventoryTables) {
			await queryRunner.query(`ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "tax_rate" NUMERIC(5,2) NOT NULL DEFAULT 15;`);
			await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN IF EXISTS "extra_tax_ids";`);
			await queryRunner.query(`ALTER TABLE "${table}" DROP COLUMN IF EXISTS "vat_tax_id";`);
		}

		await queryRunner.query(`ALTER TABLE "tab_invoice_tax" DROP COLUMN IF EXISTS "base_type";`);
		await queryRunner.query(`ALTER TABLE "tab_invoice_detail_tax" DROP COLUMN IF EXISTS "tax_units";`);
		await queryRunner.query(`ALTER TABLE "tab_invoice_detail_tax" DROP COLUMN IF EXISTS "base_type";`);

		await queryRunner.query(`ALTER TABLE "tab_taxes" DROP COLUMN IF EXISTS "verified";`);
		await queryRunner.query(`ALTER TABLE "tab_taxes" DROP COLUMN IF EXISTS "base_type";`);
	}
}
