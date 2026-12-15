import {
	Entity,
	PrimaryGeneratedColumn,
	Column,
	CreateDateColumn,
	UpdateDateColumn,
	OneToMany,
	ManyToOne,
	JoinColumn,
	Index,
} from 'typeorm';

@Entity('tab_purchase_liquidation')
@Index(['company_id', 'liquidation_number'], { unique: true })
@Index(['company_id', 'establishment', 'emission_point', 'sequential'], { unique: true })
export class PurchaseLiquidationOrmEntity {
	@PrimaryGeneratedColumn()
	id: number;

	@Column({ type: 'integer' })
	company_id: number;

	@Column({ type: 'integer', nullable: true })
	provider_id: number | null;

	@Column({ type: 'integer', nullable: true })
	branch_id: number | null;

	@Column({ type: 'varchar', length: 300, nullable: true })
	branch_address: string | null;

	@Column({ type: 'text', nullable: true })
	logo_url: string | null;

	@Column({ type: 'varchar', length: 3, default: '001' })
	establishment: string;

	@Column({ type: 'varchar', length: 3, default: '001' })
	emission_point: string;

	@Column({ type: 'varchar', length: 9 })
	sequential: string;

	@Column({ type: 'varchar', length: 25 })
	liquidation_number: string;

	@Column({ type: 'date' })
	issue_date: string;

	@Column({ type: 'varchar', length: 2, default: '05' })
	provider_id_type: string; // '04' RUC, '05' Cédula, '06' Pasaporte, '08' Exterior

	@Column({ type: 'varchar', length: 20 })
	provider_id_number: string;

	@Column({ type: 'varchar', length: 200 })
	provider_name: string;

	@Column({ type: 'varchar', length: 200, nullable: true })
	provider_address: string | null;

	@Column({ type: 'varchar', length: 100, nullable: true })
	provider_email: string | null;

	@Column({ type: 'varchar', length: 25, nullable: true })
	provider_phone: string | null;

	@Column({ type: 'varchar', length: 10, default: '01' })
	payment_method: string;

	@Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
	subtotal_zero_tax: number;

	@Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
	subtotal_taxable: number;

	@Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
	subtotal: number;

	@Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
	discount_total: number;

	@Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
	tax_total: number;

	@Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
	total: number;

	@Column({ type: 'varchar', length: 49, nullable: true })
	access_key: string | null;

	@Column({ type: 'varchar', length: 20, default: 'ISSUED' })
	status: string; // ISSUED | AUTHORIZED | CANCELED

	@Column({ type: 'text', nullable: true })
	notes: string | null;

	@Column({ type: 'text', nullable: true, select: false })
	signed_xml: string | null;

	@Column({ type: 'timestamp', nullable: true })
	signed_at: Date | null;

	@Column({ type: 'varchar', length: 20, default: 'NOT_SIGNED' })
	sign_status: string;

	@Column({ type: 'varchar', length: 20, default: 'NOT_SENT' })
	sri_status: string; // NOT_SENT | IN_PROCESS | AUTHORIZED | NOT_AUTHORIZED

	@Column({ type: 'varchar', length: 49, nullable: true })
	sri_authorization_number: string | null;

	@Column({ type: 'timestamp', nullable: true })
	sri_authorization_date: Date | null;

	@Column({ type: 'timestamp', nullable: true })
	sri_sent_at: Date | null;

	@Column({ type: 'jsonb', nullable: true })
	sri_messages: any[] | null;

	@Column({ type: 'text', nullable: true, select: false })
	sri_response_xml: string | null;

	@Column({ type: 'int', default: 0 })
	sri_retry_count: number;

	@Column({ type: 'timestamp', nullable: true })
	sri_last_checked_at: Date | null;

	@Column({ type: 'varchar', length: 100, nullable: true })
	idempotency_key: string | null;

	@Column({ type: 'varchar', length: 20, nullable: true })
	email_status: string | null;

	@Column({ type: 'timestamp', nullable: true })
	email_sent_at: Date | null;

	@Column({ type: 'varchar', length: 180, nullable: true })
	email_recipient: string | null;

	@Column({ type: 'text', nullable: true })
	email_last_error: string | null;

	@Column({ type: 'int', default: 0 })
	email_attempts: number;

	@Column({ type: 'timestamp', nullable: true })
	email_next_retry_at: Date | null;

	@Column({ type: 'integer', nullable: true })
	created_by: number | null;

	@Column({ type: 'boolean', default: true })
	enabled: boolean;

	@Column({ type: 'boolean', default: false })
	deleted: boolean;

	@CreateDateColumn()
	created_at: Date;

	@UpdateDateColumn()
	updated_at: Date;

	@OneToMany(() => PurchaseLiquidationDetailOrmEntity, (d) => d.liquidation, { cascade: true })
	details: PurchaseLiquidationDetailOrmEntity[];
}

@Entity('tab_purchase_liquidation_detail')
export class PurchaseLiquidationDetailOrmEntity {
	@PrimaryGeneratedColumn()
	id: number;

	@Column({ type: 'integer' })
	liquidation_id: number;

	@ManyToOne(() => PurchaseLiquidationOrmEntity, (l) => l.details, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'liquidation_id' })
	liquidation: PurchaseLiquidationOrmEntity;

	@Column({ type: 'varchar', length: 50, nullable: true })
	code: string | null;

	@Column({ type: 'varchar', length: 300 })
	description: string;

	@Column({ type: 'numeric', precision: 12, scale: 4, default: 1 })
	quantity: number;

	@Column({ type: 'numeric', precision: 12, scale: 4, default: 0 })
	unit_price: number;

	@Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
	discount: number;

	@Column({ type: 'numeric', precision: 5, scale: 2, default: 0 })
	tax_rate: number;

	@Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
	tax_value: number;

	@Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
	subtotal: number;

	@Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
	total: number;
}
