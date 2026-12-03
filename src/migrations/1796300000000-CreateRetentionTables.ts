import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateRetentionTables1796300000000 implements MigrationInterface {
  name = 'CreateRetentionTables1796300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "tab_retention" (
        "id" SERIAL PRIMARY KEY,
        "company_id" integer NOT NULL REFERENCES "tab_company"("id") ON DELETE CASCADE,
        "purchase_id" integer REFERENCES "tab_purchase"("id") ON DELETE SET NULL,
        "branch_id" integer,
        "branch_address" varchar(300),
        "logo_url" text,
        "establishment" varchar(3) NOT NULL DEFAULT '001',
        "emission_point" varchar(3) NOT NULL DEFAULT '001',
        "sequential" varchar(9) NOT NULL,
        "retention_number" varchar(25) NOT NULL,
        "issue_date" date NOT NULL,
        "fiscal_period" varchar(7) NOT NULL,
        "subject_id_type" varchar(2) NOT NULL DEFAULT '04',
        "subject_id_number" varchar(20) NOT NULL,
        "subject_name" varchar(200) NOT NULL,
        "subject_address" varchar(200),
        "subject_email" varchar(100),
        "subject_phone" varchar(25),
        "support_doc_type" varchar(2) NOT NULL DEFAULT '01',
        "support_doc_number" varchar(25) NOT NULL,
        "support_doc_date" date NOT NULL,
        "total_retained" numeric(12,2) NOT NULL DEFAULT 0,
        "access_key" varchar(49),
        "status" varchar(20) NOT NULL DEFAULT 'ISSUED',
        "notes" text,
        "signed_xml" text,
        "signed_at" timestamp,
        "sign_status" varchar(20) NOT NULL DEFAULT 'NOT_SIGNED',
        "sri_status" varchar(20) NOT NULL DEFAULT 'NOT_SENT',
        "sri_authorization_number" varchar(49),
        "sri_authorization_date" timestamp,
        "sri_sent_at" timestamp,
        "sri_messages" jsonb,
        "sri_response_xml" text,
        "created_by" integer,
        "enabled" boolean NOT NULL DEFAULT true,
        "deleted" boolean NOT NULL DEFAULT false,
        "created_at" timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updated_at" timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "IDX_tab_retention_company_number"
      ON "tab_retention" ("company_id", "retention_number")
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "tab_retention_detail" (
        "id" SERIAL PRIMARY KEY,
        "retention_id" integer NOT NULL REFERENCES "tab_retention"("id") ON DELETE CASCADE,
        "tax_code" varchar(2) NOT NULL DEFAULT '1',
        "retention_code" varchar(10) NOT NULL,
        "description" varchar(250) NOT NULL,
        "tax_base" numeric(12,2) NOT NULL DEFAULT 0,
        "retention_percentage" numeric(5,2) NOT NULL DEFAULT 0,
        "retained_value" numeric(12,2) NOT NULL DEFAULT 0
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "tab_retention_detail"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "tab_retention"`);
  }
}
