import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCompanyModulesAndDropPlansSubscriptions1797200000000 implements MigrationInterface {
	name = 'CreateCompanyModulesAndDropPlansSubscriptions1797200000000';

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`
			CREATE TABLE IF NOT EXISTS "tab_company_module" (
				"id" SERIAL NOT NULL,
				"company_id" integer NOT NULL,
				"module_id" integer NULL,
				"sub_module_id" integer NULL,
				"enabled" boolean NOT NULL DEFAULT true,
				"deleted" boolean NOT NULL DEFAULT false,
				"created_by" integer NULL,
				"updated_by" integer NULL,
				"created_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
				"updated_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
				CONSTRAINT "PK_tab_company_module" PRIMARY KEY ("id"),
				CONSTRAINT "FK_tab_company_module_company" FOREIGN KEY ("company_id") REFERENCES "tab_company"("id") ON DELETE NO ACTION ON UPDATE NO ACTION,
				CONSTRAINT "FK_tab_company_module_module" FOREIGN KEY ("module_id") REFERENCES "tab_module"("id") ON DELETE NO ACTION ON UPDATE NO ACTION,
				CONSTRAINT "FK_tab_company_module_sub_module" FOREIGN KEY ("sub_module_id") REFERENCES "tab_sub_module"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
			)
		`);

		await queryRunner.query(`
			CREATE UNIQUE INDEX IF NOT EXISTS "UQ_tab_company_module_company_module"
			ON "tab_company_module" ("company_id", "module_id")
			WHERE "deleted" = false AND "module_id" IS NOT NULL AND "sub_module_id" IS NULL
		`);

		await queryRunner.query(`
			CREATE UNIQUE INDEX IF NOT EXISTS "UQ_tab_company_module_company_sub_module"
			ON "tab_company_module" ("company_id", "sub_module_id")
			WHERE "deleted" = false AND "sub_module_id" IS NOT NULL
		`);

		await queryRunner.query(`
			CREATE INDEX IF NOT EXISTS "IDX_tab_company_module_company_id"
			ON "tab_company_module" ("company_id")
		`);

		// Migrar módulos/submódulos de la suscripción activa de cada empresa si existían
		await queryRunner.query(`
			DO $$
			BEGIN
				IF to_regclass('public.tab_subscriptions') IS NOT NULL
					AND to_regclass('public.tab_subscription_module') IS NOT NULL THEN
					INSERT INTO "tab_company_module" ("company_id", "module_id", "sub_module_id", "enabled", "deleted")
					SELECT DISTINCT ON (s."company_id", sm."module_id", sm."sub_module_id")
						s."company_id",
						CASE WHEN sm."sub_module_id" IS NULL THEN sm."module_id" ELSE NULL END,
						sm."sub_module_id",
						true,
						false
					FROM "tab_subscriptions" s
					JOIN "tab_subscription_module" sm ON sm."subscriptions_id" = s."id"
					WHERE s."deleted" = false
						AND s."enabled" = true
						AND sm."deleted" = false
						AND sm."enabled" = true
						AND (sm."module_id" IS NOT NULL OR sm."sub_module_id" IS NOT NULL)
					ON CONFLICT DO NOTHING;
				END IF;
			END $$;
		`);

		// Eliminar tablas obsoletas de planes y suscripciones
		await queryRunner.query(`DROP TABLE IF EXISTS "tab_subscription_module" CASCADE`);
		await queryRunner.query(`DROP TABLE IF EXISTS "tab_subscriptions" CASCADE`);
		await queryRunner.query(`DROP TABLE IF EXISTS "tab_plans_module" CASCADE`);
		await queryRunner.query(`DROP TABLE IF EXISTS "tab_plans" CASCADE`);
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`DROP INDEX IF EXISTS "IDX_tab_company_module_company_id"`);
		await queryRunner.query(`DROP INDEX IF EXISTS "UQ_tab_company_module_company_sub_module"`);
		await queryRunner.query(`DROP INDEX IF EXISTS "UQ_tab_company_module_company_module"`);
		await queryRunner.query(`DROP TABLE IF EXISTS "tab_company_module"`);
	}
}
