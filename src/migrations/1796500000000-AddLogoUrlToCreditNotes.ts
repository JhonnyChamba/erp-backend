import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLogoUrlToCreditNotes1796500000000 implements MigrationInterface {
	name = 'AddLogoUrlToCreditNotes1796500000000';

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`
			ALTER TABLE IF EXISTS "tab_credit_note"
			ADD COLUMN IF NOT EXISTS "logo_url" text;
		`);
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`
			ALTER TABLE IF EXISTS "tab_credit_note"
			DROP COLUMN IF EXISTS "logo_url";
		`);
	}
}
