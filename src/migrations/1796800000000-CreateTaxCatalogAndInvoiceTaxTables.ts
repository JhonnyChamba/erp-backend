import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTaxCatalogAndInvoiceTaxTables1796800000000 implements MigrationInterface {
	name = 'CreateTaxCatalogAndInvoiceTaxTables1796800000000';

	public async up(queryRunner: QueryRunner): Promise<void> {
		// 1. Ampliar tab_taxes (única tabla de impuestos) manteniendo company_id, code, percentage, description, status e is_default
		await queryRunner.query(`ALTER TABLE "tab_taxes" ADD COLUMN IF NOT EXISTS "type" VARCHAR(30) NOT NULL DEFAULT 'IVA';`);
		await queryRunner.query(`ALTER TABLE "tab_taxes" ADD COLUMN IF NOT EXISTS "sri_tax_code" VARCHAR(10) NOT NULL DEFAULT '2';`);
		await queryRunner.query(`ALTER TABLE "tab_taxes" ADD COLUMN IF NOT EXISTS "sri_percentage_code" VARCHAR(20) NOT NULL DEFAULT '0';`);
		await queryRunner.query(`ALTER TABLE "tab_taxes" ALTER COLUMN "percentage" TYPE NUMERIC(10,4);`);
		await queryRunner.query(`ALTER TABLE "tab_taxes" ADD COLUMN IF NOT EXISTS "calculation_method" VARCHAR(30) NOT NULL DEFAULT 'PERCENTAGE';`);
		await queryRunner.query(`ALTER TABLE "tab_taxes" ADD COLUMN IF NOT EXISTS "unit_amount" NUMERIC(12,4) NOT NULL DEFAULT 0;`);
		await queryRunner.query(`ALTER TABLE "tab_taxes" ADD COLUMN IF NOT EXISTS "applies_to_vat_base" BOOLEAN NOT NULL DEFAULT false;`);
		await queryRunner.query(`ALTER TABLE "tab_taxes" ADD COLUMN IF NOT EXISTS "receives_prior_tax_base" BOOLEAN NOT NULL DEFAULT false;`);
		await queryRunner.query(`ALTER TABLE "tab_taxes" ADD COLUMN IF NOT EXISTS "calculation_order" INTEGER NOT NULL DEFAULT 20;`);
		await queryRunner.query(`ALTER TABLE "tab_taxes" ADD COLUMN IF NOT EXISTS "created_by" INTEGER NULL;`);
		await queryRunner.query(`ALTER TABLE "tab_taxes" ADD COLUMN IF NOT EXISTS "updated_by" INTEGER NULL;`);

		// Limpiar datos de prueba previos en tab_taxes para evitar conflictos con las nuevas claves únicas
		await queryRunner.query(`TRUNCATE TABLE "tab_taxes" RESTART IDENTITY CASCADE;`);

		await queryRunner.query(`
			CREATE UNIQUE INDEX IF NOT EXISTS "UQ_tab_taxes_company_code"
			ON "tab_taxes" ("company_id", "code")
			WHERE "deleted" = false;
		`);
		await queryRunner.query(`
			CREATE UNIQUE INDEX IF NOT EXISTS "UQ_tab_taxes_company_type_sri_pct"
			ON "tab_taxes" ("company_id", "type", "sri_percentage_code")
			WHERE "deleted" = false;
		`);

		const seeds = [
			// IVA (Tabla 16 = '2', Tabla 17 SRI)
			{ code: 'IVA-15', type: 'IVA', tax: '2', pct: '4', desc: 'IVA 15%', rate: 15, method: 'PERCENTAGE', unit: 0, toVat: false, recVat: true, order: 20, def: true },
			{ code: 'IVA-0', type: 'IVA', tax: '2', pct: '0', desc: 'IVA 0%', rate: 0, method: 'PERCENTAGE', unit: 0, toVat: false, recVat: true, order: 20, def: false },
			{ code: 'IVA-5', type: 'IVA', tax: '2', pct: '5', desc: 'IVA 5%', rate: 5, method: 'PERCENTAGE', unit: 0, toVat: false, recVat: true, order: 20, def: false },
			{ code: 'IVA-8', type: 'IVA', tax: '2', pct: '8', desc: 'IVA 8%', rate: 8, method: 'PERCENTAGE', unit: 0, toVat: false, recVat: true, order: 20, def: false },
			{ code: 'IVA-12', type: 'IVA', tax: '2', pct: '2', desc: 'IVA 12%', rate: 12, method: 'PERCENTAGE', unit: 0, toVat: false, recVat: true, order: 20, def: false },
			{ code: 'IVA-13', type: 'IVA', tax: '2', pct: '10', desc: 'IVA 13%', rate: 13, method: 'PERCENTAGE', unit: 0, toVat: false, recVat: true, order: 20, def: false },
			{ code: 'IVA-14', type: 'IVA', tax: '2', pct: '3', desc: 'IVA 14%', rate: 14, method: 'PERCENTAGE', unit: 0, toVat: false, recVat: true, order: 20, def: false },
			{ code: 'IVA-NO-OBJ', type: 'IVA', tax: '2', pct: '6', desc: 'No Objeto de IVA', rate: 0, method: 'PERCENTAGE', unit: 0, toVat: false, recVat: true, order: 20, def: false },
			{ code: 'IVA-EXENTO', type: 'IVA', tax: '2', pct: '7', desc: 'Exento de IVA', rate: 0, method: 'PERCENTAGE', unit: 0, toVat: false, recVat: true, order: 20, def: false },

			// ICE (Tabla 16 = '3', Tabla 18 SRI)
			{ code: 'ICE-3011', type: 'ICE', tax: '3', pct: '3011', desc: 'ICE Cigarrillos Rubios', rate: 0, method: 'SPECIFIC_PER_UNIT', unit: 0.16, toVat: true, recVat: false, order: 10, def: false },
			{ code: 'ICE-3021', type: 'ICE', tax: '3', pct: '3021', desc: 'ICE Cigarrillos Negros', rate: 0, method: 'SPECIFIC_PER_UNIT', unit: 0.16, toVat: true, recVat: false, order: 10, def: false },
			{ code: 'ICE-3031', type: 'ICE', tax: '3', pct: '3031', desc: 'ICE Bebidas Alcohólicas', rate: 75, method: 'PERCENTAGE', unit: 0, toVat: true, recVat: false, order: 10, def: false },
			{ code: 'ICE-3041', type: 'ICE', tax: '3', pct: '3041', desc: 'ICE Cerveza Industrial', rate: 75, method: 'PERCENTAGE', unit: 0, toVat: true, recVat: false, order: 10, def: false },
			{ code: 'ICE-3051', type: 'ICE', tax: '3', pct: '3051', desc: 'ICE Bebidas Azucaradas', rate: 10, method: 'PERCENTAGE', unit: 0, toVat: true, recVat: false, order: 10, def: false },
			{ code: 'ICE-3092', type: 'ICE', tax: '3', pct: '3092', desc: 'ICE TV Pagada', rate: 15, method: 'PERCENTAGE', unit: 0, toVat: true, recVat: false, order: 10, def: false },
			{ code: 'ICE-3093', type: 'ICE', tax: '3', pct: '3093', desc: 'ICE Telefonía', rate: 15, method: 'PERCENTAGE', unit: 0, toVat: true, recVat: false, order: 10, def: false },
			{ code: 'ICE-3610', type: 'ICE', tax: '3', pct: '3610', desc: 'ICE Perfumes', rate: 20, method: 'PERCENTAGE', unit: 0, toVat: true, recVat: false, order: 10, def: false },
			{ code: 'ICE-3680', type: 'ICE', tax: '3', pct: '3680', desc: 'ICE Fundas Plásticas', rate: 0, method: 'SPECIFIC_PER_UNIT', unit: 0.08, toVat: true, recVat: false, order: 10, def: false },

			// IRBPNR (Tabla 16 = '5', código '5001')
			{ code: 'IRBPNR-5001', type: 'IRBPNR', tax: '5', pct: '5001', desc: 'IRBPNR', rate: 0, method: 'SPECIFIC_PER_UNIT', unit: 0.02, toVat: false, recVat: false, order: 30, def: false },
		];

		// Insertar los impuestos del SRI para cada empresa existente en tab_company
		const companies: Array<{ id: number }> = await queryRunner.query(`SELECT "id" FROM "tab_company" WHERE "deleted" = false ORDER BY "id" ASC;`);
		for (const comp of companies) {
			for (const s of seeds) {
				await queryRunner.query(
					`
					INSERT INTO "tab_taxes" (
						"company_id", "code", "type", "sri_tax_code", "sri_percentage_code", "description",
						"percentage", "calculation_method", "unit_amount", "applies_to_vat_base", "receives_prior_tax_base",
						"calculation_order", "status", "is_default", "deleted"
					)
					SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'ACTIVO', $13, false
					WHERE NOT EXISTS (
						SELECT 1 FROM "tab_taxes"
						WHERE "company_id" = $1 AND ("code" = $2 OR ("type" = $3 AND "sri_percentage_code" = $5)) AND "deleted" = false
					);
				`,
					[comp.id, s.code, s.type, s.tax, s.pct, s.desc, s.rate, s.method, s.unit, s.toVat, s.recVat, s.order, s.def],
				);
			}
		}

		// 2. Limpiar columnas antiguas de impuestos en factura y detalle (datos de prueba)
		await queryRunner.query(`ALTER TABLE "tab_invoice" DROP COLUMN IF EXISTS "subtotal_zero_tax";`);
		await queryRunner.query(`ALTER TABLE "tab_invoice" DROP COLUMN IF EXISTS "subtotal_taxable";`);
		await queryRunner.query(`ALTER TABLE "tab_invoice_detail" DROP COLUMN IF EXISTS "tax_rate";`);
		await queryRunner.query(`ALTER TABLE "tab_invoice_detail" DROP COLUMN IF EXISTS "tax_value";`);
		await queryRunner.query(`ALTER TABLE "tab_invoice_detail" ADD COLUMN IF NOT EXISTS "tax_units" NUMERIC(12,4) NULL;`);

		// 3. Crear tablas de impuestos por línea y resumen en cabecera de factura con FK a tab_taxes
		await queryRunner.query(`
			CREATE TABLE IF NOT EXISTS "tab_invoice_detail_tax" (
				"id" SERIAL PRIMARY KEY,
				"company_id" INTEGER NOT NULL,
				"invoice_id" INTEGER NOT NULL REFERENCES "tab_invoice"("id") ON DELETE CASCADE,
				"invoice_detail_id" INTEGER NOT NULL REFERENCES "tab_invoice_detail"("id") ON DELETE CASCADE,
				"tax_id" INTEGER NULL REFERENCES "tab_taxes"("id") ON DELETE SET NULL,
				"type" VARCHAR(30) NOT NULL,
				"description" VARCHAR(250) NOT NULL,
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
				"tax_id" INTEGER NULL REFERENCES "tab_taxes"("id") ON DELETE SET NULL,
				"type" VARCHAR(30) NOT NULL,
				"description" VARCHAR(250) NOT NULL,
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
		await queryRunner.query(`DROP INDEX IF EXISTS "UQ_tab_taxes_company_type_sri_pct";`);
		await queryRunner.query(`DROP INDEX IF EXISTS "UQ_tab_taxes_company_code";`);
		await queryRunner.query(`ALTER TABLE "tab_taxes" DROP COLUMN IF EXISTS "updated_by";`);
		await queryRunner.query(`ALTER TABLE "tab_taxes" DROP COLUMN IF EXISTS "created_by";`);
		await queryRunner.query(`ALTER TABLE "tab_taxes" DROP COLUMN IF EXISTS "calculation_order";`);
		await queryRunner.query(`ALTER TABLE "tab_taxes" DROP COLUMN IF EXISTS "receives_prior_tax_base";`);
		await queryRunner.query(`ALTER TABLE "tab_taxes" DROP COLUMN IF EXISTS "applies_to_vat_base";`);
		await queryRunner.query(`ALTER TABLE "tab_taxes" DROP COLUMN IF EXISTS "unit_amount";`);
		await queryRunner.query(`ALTER TABLE "tab_taxes" DROP COLUMN IF EXISTS "calculation_method";`);
		await queryRunner.query(`ALTER TABLE "tab_taxes" DROP COLUMN IF EXISTS "sri_percentage_code";`);
		await queryRunner.query(`ALTER TABLE "tab_taxes" DROP COLUMN IF EXISTS "sri_tax_code";`);
		await queryRunner.query(`ALTER TABLE "tab_taxes" DROP COLUMN IF EXISTS "type";`);
	}
}
