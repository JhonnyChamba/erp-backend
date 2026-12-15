import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTaxUnitsPerUnitAndInventoryTaxRelations1797100000000 implements MigrationInterface {
	name = 'AddTaxUnitsPerUnitAndInventoryTaxRelations1797100000000';

	public async up(queryRunner: QueryRunner): Promise<void> {
		const configs = [
			{ table: 'tab_inventory_item', joinTable: 'tab_inventory_item_tax', fkCol: 'item_id' },
			{ table: 'tab_inventory_service', joinTable: 'tab_inventory_service_tax', fkCol: 'service_id' },
			{ table: 'tab_inventory_subcontract', joinTable: 'tab_inventory_subcontract_tax', fkCol: 'subcontract_id' },
			{ table: 'tab_items', joinTable: 'tab_item_tax', fkCol: 'item_id' },
		];

		for (const cfg of configs) {
			await queryRunner.query(
				`ALTER TABLE "${cfg.table}" ADD COLUMN IF NOT EXISTS "tax_units_per_unit" NUMERIC(12,4) NOT NULL DEFAULT 1;`,
			);

			// Datos de prueba: asignar el IVA por defecto donde vat_tax_id sea NULL
			await queryRunner.query(`
				UPDATE "${cfg.table}"
				SET "vat_tax_id" = (
					SELECT "id" FROM "tab_taxes"
					WHERE "sri_tax_code" = '2' AND "deleted" = false
					ORDER BY "is_default" DESC, "id" ASC
					LIMIT 1
				)
				WHERE "vat_tax_id" IS NULL;
			`);

			await queryRunner.query(`
				CREATE TABLE IF NOT EXISTS "${cfg.joinTable}" (
					"id" SERIAL PRIMARY KEY,
					"${cfg.fkCol}" INTEGER NOT NULL REFERENCES "${cfg.table}"("id") ON DELETE CASCADE,
					"tax_id" INTEGER NOT NULL REFERENCES "tab_taxes"("id") ON DELETE RESTRICT,
					"created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
					CONSTRAINT "UQ_${cfg.joinTable}_entity_tax" UNIQUE ("${cfg.fkCol}", "tax_id")
				);
			`);

			// Migrar arreglo JSONB extra_tax_ids existente (si la columna existe) hacia la tabla relacional
			await queryRunner.query(`
				DO $$
				BEGIN
					IF EXISTS (
						SELECT 1 FROM information_schema.columns
						WHERE table_schema = 'public' AND table_name = '${cfg.table}' AND column_name = 'extra_tax_ids'
					) THEN
						INSERT INTO "${cfg.joinTable}" ("${cfg.fkCol}", "tax_id")
						SELECT e."id", t."id"
						FROM "${cfg.table}" e
						CROSS JOIN LATERAL jsonb_array_elements_text(COALESCE(e."extra_tax_ids", '[]'::jsonb)) AS elem(val)
						JOIN "tab_taxes" t ON t."id" = elem.val::int
						WHERE t."deleted" = false AND t."sri_tax_code" <> '2'
						ON CONFLICT ("${cfg.fkCol}", "tax_id") DO NOTHING;

						ALTER TABLE "${cfg.table}" DROP COLUMN IF EXISTS "extra_tax_ids";
					END IF;
				END $$;
			`);
		}
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		const configs = [
			{ table: 'tab_items', joinTable: 'tab_item_tax', fkCol: 'item_id' },
			{ table: 'tab_inventory_subcontract', joinTable: 'tab_inventory_subcontract_tax', fkCol: 'subcontract_id' },
			{ table: 'tab_inventory_service', joinTable: 'tab_inventory_service_tax', fkCol: 'service_id' },
			{ table: 'tab_inventory_item', joinTable: 'tab_inventory_item_tax', fkCol: 'item_id' },
		];

		for (const cfg of configs) {
			await queryRunner.query(
				`ALTER TABLE "${cfg.table}" ADD COLUMN IF NOT EXISTS "extra_tax_ids" JSONB NOT NULL DEFAULT '[]';`,
			);
			await queryRunner.query(`
				UPDATE "${cfg.table}" e
				SET "extra_tax_ids" = COALESCE((
					SELECT jsonb_agg(j."tax_id" ORDER BY j."id")
					FROM "${cfg.joinTable}" j
					WHERE j."${cfg.fkCol}" = e."id"
				), '[]'::jsonb);
			`);
			await queryRunner.query(`DROP TABLE IF EXISTS "${cfg.joinTable}";`);
			await queryRunner.query(`ALTER TABLE "${cfg.table}" DROP COLUMN IF EXISTS "tax_units_per_unit";`);
		}
	}
}
