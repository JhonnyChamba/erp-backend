import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTaxCatalogAndInvoiceTaxTables1796800000000 implements MigrationInterface {
	name = 'CreateTaxCatalogAndInvoiceTaxTables1796800000000';

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`
			CREATE TABLE IF NOT EXISTS "tab_tax_catalog" (
				"id" SERIAL PRIMARY KEY,
				"company_id" INTEGER NULL,
				"type" VARCHAR(30) NOT NULL,
				"sri_tax_code" VARCHAR(10) NOT NULL,
				"sri_percentage_code" VARCHAR(20) NOT NULL,
				"name" VARCHAR(150) NOT NULL,
				"description" VARCHAR(200) NOT NULL,
				"rate" NUMERIC(10,4) NOT NULL DEFAULT 0,
				"calculation_method" VARCHAR(30) NOT NULL DEFAULT 'PERCENTAGE',
				"unit_amount" NUMERIC(12,4) NOT NULL DEFAULT 0,
				"applies_to_vat_base" BOOLEAN NOT NULL DEFAULT false,
				"receives_prior_tax_base" BOOLEAN NOT NULL DEFAULT false,
				"calculation_order" INTEGER NOT NULL DEFAULT 10,
				"enabled" BOOLEAN NOT NULL DEFAULT true,
				"deleted" BOOLEAN NOT NULL DEFAULT false,
				"created_by" INTEGER NULL,
				"updated_by" INTEGER NULL,
				"created_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
				"updated_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
			);
		`);

		await queryRunner.query(`
			CREATE UNIQUE INDEX IF NOT EXISTS "UQ_tax_catalog_scope_type_code"
			ON "tab_tax_catalog" ("company_id", "type", "sri_percentage_code")
			WHERE "deleted" = false;
		`);

		const seeds = [
			// IVA (Tabla 16 = '2', Tabla 17 SRI)
			{ type: 'IVA', tax: '2', pct: '0', name: 'IVA 0%', desc: 'IVA 0%', rate: 0, method: 'PERCENTAGE', unit: 0, toVat: false, recVat: true, order: 20 },
			{ type: 'IVA', tax: '2', pct: '2', name: 'IVA 12%', desc: 'IVA 12%', rate: 12, method: 'PERCENTAGE', unit: 0, toVat: false, recVat: true, order: 20 },
			{ type: 'IVA', tax: '2', pct: '3', name: 'IVA 14%', desc: 'IVA 14%', rate: 14, method: 'PERCENTAGE', unit: 0, toVat: false, recVat: true, order: 20 },
			{ type: 'IVA', tax: '2', pct: '4', name: 'IVA 15%', desc: 'IVA 15%', rate: 15, method: 'PERCENTAGE', unit: 0, toVat: false, recVat: true, order: 20 },
			{ type: 'IVA', tax: '2', pct: '5', name: 'IVA 5%', desc: 'IVA 5%', rate: 5, method: 'PERCENTAGE', unit: 0, toVat: false, recVat: true, order: 20 },
			{ type: 'IVA', tax: '2', pct: '6', name: 'No Objeto de IVA', desc: 'No Objeto de IVA', rate: 0, method: 'PERCENTAGE', unit: 0, toVat: false, recVat: true, order: 20 },
			{ type: 'IVA', tax: '2', pct: '7', name: 'Exento de IVA', desc: 'Exento de IVA', rate: 0, method: 'PERCENTAGE', unit: 0, toVat: false, recVat: true, order: 20 },
			{ type: 'IVA', tax: '2', pct: '8', name: 'IVA Diferenciado 8%', desc: 'IVA 8%', rate: 8, method: 'PERCENTAGE', unit: 0, toVat: false, recVat: true, order: 20 },
			{ type: 'IVA', tax: '2', pct: '10', name: 'IVA 13%', desc: 'IVA 13%', rate: 13, method: 'PERCENTAGE', unit: 0, toVat: false, recVat: true, order: 20 },

			// ICE (Tabla 16 = '3', Tabla 18 SRI — las tarifas pueden ajustarse desde el endpoint de administración)
			{ type: 'ICE', tax: '3', pct: '3011', name: 'ICE Cigarrillos Rubios', desc: 'ICE Cigarrillos Rubios', rate: 0, method: 'SPECIFIC_PER_UNIT', unit: 0.16, toVat: true, recVat: false, order: 10 },
			{ type: 'ICE', tax: '3', pct: '3021', name: 'ICE Cigarrillos Negros', desc: 'ICE Cigarrillos Negros', rate: 0, method: 'SPECIFIC_PER_UNIT', unit: 0.16, toVat: true, recVat: false, order: 10 },
			{ type: 'ICE', tax: '3', pct: '3031', name: 'ICE Bebidas Alcohólicas', desc: 'ICE Bebidas Alcohólicas', rate: 75, method: 'PERCENTAGE', unit: 0, toVat: true, recVat: false, order: 10 },
			{ type: 'ICE', tax: '3', pct: '3041', name: 'ICE Cerveza Industrial', desc: 'ICE Cerveza Industrial', rate: 75, method: 'PERCENTAGE', unit: 0, toVat: true, recVat: false, order: 10 },
			{ type: 'ICE', tax: '3', pct: '3051', name: 'ICE Bebidas Gaseosas / Azucaradas', desc: 'ICE Bebidas Azucaradas', rate: 10, method: 'PERCENTAGE', unit: 0, toVat: true, recVat: false, order: 10 },
			{ type: 'ICE', tax: '3', pct: '3092', name: 'ICE Servicios de Televisión Pagada', desc: 'ICE TV Pagada', rate: 15, method: 'PERCENTAGE', unit: 0, toVat: true, recVat: false, order: 10 },
			{ type: 'ICE', tax: '3', pct: '3093', name: 'ICE Servicios de Telefonía (Sociedades)', desc: 'ICE Telefonía', rate: 15, method: 'PERCENTAGE', unit: 0, toVat: true, recVat: false, order: 10 },
			{ type: 'ICE', tax: '3', pct: '3610', name: 'ICE Perfumes y Aguas de Tocador', desc: 'ICE Perfumes', rate: 20, method: 'PERCENTAGE', unit: 0, toVat: true, recVat: false, order: 10 },
			{ type: 'ICE', tax: '3', pct: '3680', name: 'ICE Fundas Plásticas', desc: 'ICE Fundas Plásticas', rate: 0, method: 'SPECIFIC_PER_UNIT', unit: 0.08, toVat: true, recVat: false, order: 10 },

			// IRBPNR (Tabla 16 = '5', código '5001')
			{ type: 'IRBPNR', tax: '5', pct: '5001', name: 'IRBPNR Botellas Plásticas No Retornables', desc: 'IRBPNR', rate: 0, method: 'SPECIFIC_PER_UNIT', unit: 0.02, toVat: false, recVat: false, order: 30 },
		];

		for (const s of seeds) {
			await queryRunner.query(
				`
				INSERT INTO "tab_tax_catalog" (
					"company_id", "type", "sri_tax_code", "sri_percentage_code", "name", "description",
					"rate", "calculation_method", "unit_amount", "applies_to_vat_base", "receives_prior_tax_base",
					"calculation_order", "enabled", "deleted"
				)
				SELECT NULL, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, true, false
				WHERE NOT EXISTS (
					SELECT 1 FROM "tab_tax_catalog"
					WHERE "company_id" IS NULL AND "type" = $1 AND "sri_percentage_code" = $3 AND "deleted" = false
				);
			`,
				[s.type, s.tax, s.pct, s.name, s.desc, s.rate, s.method, s.unit, s.toVat, s.recVat, s.order],
			);
		}

		// Limpiar columnas antiguas de impuestos en factura y detalle (datos de prueba)
		await queryRunner.query(`ALTER TABLE "tab_invoice" DROP COLUMN IF EXISTS "subtotal_zero_tax";`);
		await queryRunner.query(`ALTER TABLE "tab_invoice" DROP COLUMN IF EXISTS "subtotal_taxable";`);
		await queryRunner.query(`ALTER TABLE "tab_invoice_detail" DROP COLUMN IF EXISTS "tax_rate";`);
		await queryRunner.query(`ALTER TABLE "tab_invoice_detail" DROP COLUMN IF EXISTS "tax_value";`);
		await queryRunner.query(`ALTER TABLE "tab_invoice_detail" ADD COLUMN IF NOT EXISTS "tax_units" NUMERIC(12,4) NULL;`);

		await queryRunner.query(`
			CREATE TABLE IF NOT EXISTS "tab_invoice_detail_tax" (
				"id" SERIAL PRIMARY KEY,
				"company_id" INTEGER NOT NULL,
				"invoice_id" INTEGER NOT NULL REFERENCES "tab_invoice"("id") ON DELETE CASCADE,
				"invoice_detail_id" INTEGER NOT NULL REFERENCES "tab_invoice_detail"("id") ON DELETE CASCADE,
				"tax_catalog_id" INTEGER NULL,
				"type" VARCHAR(30) NOT NULL,
				"description" VARCHAR(200) NOT NULL,
				"sri_tax_code" VARCHAR(10) NOT NULL,
				"tax_code" VARCHAR(20) NOT NULL,
				"tax_rate" NUMERIC(10,4) NOT NULL DEFAULT 0,
				"tax_base" NUMERIC(12,2) NOT NULL DEFAULT 0,
				"tax_value" NUMERIC(12,2) NOT NULL DEFAULT 0,
				"enabled" BOOLEAN NOT NULL DEFAULT true,
				"deleted" BOOLEAN NOT NULL DEFAULT false,
				"created_by" INTEGER NULL,
				"updated_by" INTEGER NULL,
				"created_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
			);
		`);
		await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_invoice_detail_tax_comp_inv" ON "tab_invoice_detail_tax" ("company_id", "invoice_id");`);
		await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_invoice_detail_tax_detail" ON "tab_invoice_detail_tax" ("invoice_detail_id");`);

		await queryRunner.query(`
			CREATE TABLE IF NOT EXISTS "tab_invoice_tax" (
				"id" SERIAL PRIMARY KEY,
				"company_id" INTEGER NOT NULL,
				"invoice_id" INTEGER NOT NULL REFERENCES "tab_invoice"("id") ON DELETE CASCADE,
				"type" VARCHAR(30) NOT NULL,
				"description" VARCHAR(200) NOT NULL,
				"sri_tax_code" VARCHAR(10) NOT NULL,
				"tax_code" VARCHAR(20) NOT NULL,
				"tax_rate" NUMERIC(10,4) NOT NULL DEFAULT 0,
				"tax_base" NUMERIC(12,2) NOT NULL DEFAULT 0,
				"tax_value" NUMERIC(12,2) NOT NULL DEFAULT 0,
				"enabled" BOOLEAN NOT NULL DEFAULT true,
				"deleted" BOOLEAN NOT NULL DEFAULT false,
				"created_by" INTEGER NULL,
				"updated_by" INTEGER NULL,
				"created_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
			);
		`);
		await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_invoice_tax_comp_inv" ON "tab_invoice_tax" ("company_id", "invoice_id");`);
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`DROP TABLE IF EXISTS "tab_invoice_tax";`);
		await queryRunner.query(`DROP TABLE IF EXISTS "tab_invoice_detail_tax";`);
		await queryRunner.query(`ALTER TABLE "tab_invoice_detail" DROP COLUMN IF EXISTS "tax_units";`);
		await queryRunner.query(`ALTER TABLE "tab_invoice_detail" ADD COLUMN IF NOT EXISTS "tax_rate" NUMERIC(5,2) NOT NULL DEFAULT 15;`);
		await queryRunner.query(`ALTER TABLE "tab_invoice_detail" ADD COLUMN IF NOT EXISTS "tax_value" NUMERIC(12,2) NOT NULL DEFAULT 0;`);
		await queryRunner.query(`ALTER TABLE "tab_invoice" ADD COLUMN IF NOT EXISTS "subtotal_zero_tax" NUMERIC(12,2) NOT NULL DEFAULT 0;`);
		await queryRunner.query(`ALTER TABLE "tab_invoice" ADD COLUMN IF NOT EXISTS "subtotal_taxable" NUMERIC(12,2) NOT NULL DEFAULT 0;`);
		await queryRunner.query(`DROP INDEX IF EXISTS "UQ_tax_catalog_scope_type_code";`);
		await queryRunner.query(`DROP TABLE IF EXISTS "tab_tax_catalog";`);
	}
}
