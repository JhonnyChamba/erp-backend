import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUniqueSequentialIndexes1796600000000 implements MigrationInterface {
	name = 'AddUniqueSequentialIndexes1796600000000';

	public async up(queryRunner: QueryRunner): Promise<void> {
		const targets = [
			{ table: 'tab_invoice', index: 'UQ_tab_invoice_company_estab_point_seq' },
			{ table: 'tab_credit_note', index: 'UQ_tab_credit_note_company_estab_point_seq' },
			{ table: 'tab_retention', index: 'UQ_tab_retention_company_estab_point_seq' },
			{ table: 'tab_purchase_liquidation', index: 'UQ_tab_purchase_liquidation_company_estab_point_seq' },
		];

		for (const { table, index } of targets) {
			const regCheck = await queryRunner.query(`SELECT to_regclass('public.${table}') AS reg;`);
			if (!regCheck?.[0]?.reg) continue;

			const duplicates = await queryRunner.query(`
				SELECT company_id, establishment, emission_point, sequential, COUNT(*)::int AS total
				FROM "${table}"
				GROUP BY company_id, establishment, emission_point, sequential
				HAVING COUNT(*) > 1
				LIMIT 10;
			`);

			if (duplicates && duplicates.length > 0) {
				const summary = duplicates
					.map((d: any) => `(empresa=${d.company_id}, ${d.establishment}-${d.emission_point}-${d.sequential}, x${d.total})`)
					.join(', ');
				throw new Error(
					`No se puede crear el índice único en ${table} porque existen secuenciales duplicados: ${summary}. Depura los duplicados antes de volver a ejecutar la migración.`,
				);
			}

			await queryRunner.query(`
				CREATE UNIQUE INDEX IF NOT EXISTS "${index}"
				ON "${table}" ("company_id", "establishment", "emission_point", "sequential");
			`);
		}
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`DROP INDEX IF EXISTS "UQ_tab_purchase_liquidation_company_estab_point_seq";`);
		await queryRunner.query(`DROP INDEX IF EXISTS "UQ_tab_retention_company_estab_point_seq";`);
		await queryRunner.query(`DROP INDEX IF EXISTS "UQ_tab_credit_note_company_estab_point_seq";`);
		await queryRunner.query(`DROP INDEX IF EXISTS "UQ_tab_invoice_company_estab_point_seq";`);
	}
}
