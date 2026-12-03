import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePurchaseLiquidationTables1796400000000 implements MigrationInterface {
  name = 'CreatePurchaseLiquidationTables1796400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "tab_purchase_liquidation" (
        "id" SERIAL PRIMARY KEY,
        "company_id" integer NOT NULL REFERENCES "tab_company"("id") ON DELETE CASCADE,
        "provider_id" integer,
        "branch_id" integer,
        "branch_address" varchar(300),
        "logo_url" text,
        "establishment" varchar(3) NOT NULL DEFAULT '001',
        "emission_point" varchar(3) NOT NULL DEFAULT '001',
        "sequential" varchar(9) NOT NULL,
        "liquidation_number" varchar(25) NOT NULL,
        "issue_date" date NOT NULL,
        "provider_id_type" varchar(2) NOT NULL DEFAULT '05',
        "provider_id_number" varchar(20) NOT NULL,
        "provider_name" varchar(200) NOT NULL,
        "provider_address" varchar(200),
        "provider_email" varchar(100),
        "provider_phone" varchar(25),
        "payment_method" varchar(10) NOT NULL DEFAULT '01',
        "subtotal_zero_tax" numeric(12,2) NOT NULL DEFAULT 0,
        "subtotal_taxable" numeric(12,2) NOT NULL DEFAULT 0,
        "subtotal" numeric(12,2) NOT NULL DEFAULT 0,
        "discount_total" numeric(12,2) NOT NULL DEFAULT 0,
        "tax_total" numeric(12,2) NOT NULL DEFAULT 0,
        "total" numeric(12,2) NOT NULL DEFAULT 0,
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
      CREATE UNIQUE INDEX IF NOT EXISTS "IDX_tab_purchase_liquidation_company_number"
      ON "tab_purchase_liquidation" ("company_id", "liquidation_number")
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "tab_purchase_liquidation_detail" (
        "id" SERIAL PRIMARY KEY,
        "liquidation_id" integer NOT NULL REFERENCES "tab_purchase_liquidation"("id") ON DELETE CASCADE,
        "code" varchar(50),
        "description" varchar(300) NOT NULL,
        "quantity" numeric(12,4) NOT NULL DEFAULT 1,
        "unit_price" numeric(12,4) NOT NULL DEFAULT 0,
        "discount" numeric(12,2) NOT NULL DEFAULT 0,
        "tax_rate" numeric(5,2) NOT NULL DEFAULT 0,
        "tax_value" numeric(12,2) NOT NULL DEFAULT 0,
        "subtotal" numeric(12,2) NOT NULL DEFAULT 0,
        "total" numeric(12,2) NOT NULL DEFAULT 0
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "tab_purchase_liquidation_detail"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "tab_purchase_liquidation"`);
  }
}
