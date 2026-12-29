import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRetentionAgentToCompany1798100000000 implements MigrationInterface {
	name = 'AddRetentionAgentToCompany1798100000000';

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(
			`ALTER TABLE "tab_company" ADD COLUMN IF NOT EXISTS "retention_agent" character varying(20)`,
		);
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`ALTER TABLE "tab_company" DROP COLUMN IF EXISTS "retention_agent"`);
	}
}
