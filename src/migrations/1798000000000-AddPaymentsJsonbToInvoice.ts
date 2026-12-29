import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPaymentsJsonbToInvoice1798000000000 implements MigrationInterface {
	name = 'AddPaymentsJsonbToInvoice1798000000000';

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`ALTER TABLE "tab_invoice" ADD COLUMN IF NOT EXISTS "payments" jsonb`);
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`ALTER TABLE "tab_invoice" DROP COLUMN IF EXISTS "payments"`);
	}
}
