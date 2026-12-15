import {
	Entity,
	PrimaryGeneratedColumn,
	Column,
	CreateDateColumn,
	UpdateDateColumn,
	ManyToOne,
	OneToMany,
	JoinColumn,
	Index,
} from 'typeorm';
import { CompanyOrmEntity } from 'src/modules/company/infrastructure/persistence/company.orm-entity';
import { PurchaseOrmEntity } from 'src/modules/purchases/infrastructure/persistence/purchase.orm-entity';

@Index(['company', 'retention_number'], { unique: true })
@Index(['company', 'establishment', 'emission_point', 'sequential'], { unique: true })
@Entity('tab_retention')
export class RetentionOrmEntity {
	@PrimaryGeneratedColumn()
	id: number;

	@ManyToOne(() => CompanyOrmEntity, { nullable: false, onDelete: 'CASCADE' })
	@JoinColumn({ name: 'company_id' })
	company: CompanyOrmEntity;

	@ManyToOne(() => PurchaseOrmEntity, { nullable: true, onDelete: 'SET NULL' })
	@JoinColumn({ name: 'purchase_id' })
	purchase: PurchaseOrmEntity | null;

	@Column({ type: 'int', nullable: true })
	branch_id: number | null;

	@Column({ type: 'varchar', length: 300, nullable: true })
	branch_address: string | null;

	@Column({ type: 'text', nullable: true })
	logo_url: string | null;

	// Secuencial SRI Ecuador: Ej: 001-001-000000001
	@Column({ length: 3, default: '001' })
	establishment: string;

	@Column({ length: 3, default: '001' })
	emission_point: string;

	@Column({ length: 9 })
	sequential: string;

	@Column({ length: 25 })
	retention_number: string; // 001-001-000000001

	@Column({ type: 'date' })
	issue_date: string;

	// Periodo fiscal SRI: MM/YYYY
	@Column({ length: 7 })
	fiscal_period: string;

	// Sujeto retenido (Proveedor)
	@Column({ length: 2, default: '04' })
	subject_id_type: string;

	@Column({ length: 20 })
	subject_id_number: string;

	@Column({ length: 200 })
	subject_name: string;

	@Column({ length: 200, nullable: true })
	subject_address: string;

	@Column({ length: 100, nullable: true })
	subject_email: string;

	@Column({ length: 25, nullable: true })
	subject_phone: string;

	// Documento sustento (01 Factura, 03 Liquidación, etc.)
	@Column({ length: 2, default: '01' })
	support_doc_type: string;

	@Column({ length: 25 })
	support_doc_number: string;

	@Column({ type: 'date' })
	support_doc_date: string;

	// Total retenido
	@Column('numeric', { precision: 12, scale: 2, default: 0 })
	total_retained: number;

	// Clave de Acceso SRI (49 dígitos numéricos, tipo 07)
	@Column({ length: 49, nullable: true })
	access_key: string;

	// Estado: ISSUED, AUTHORIZED, CANCELED
	@Column({ length: 20, default: 'ISSUED' })
	status: string;

	@Column({ type: 'text', nullable: true })
	notes: string;

	// XML firmado (XAdES-BES)
	@Column({ type: 'text', nullable: true, select: false })
	signed_xml: string;

	@Column({ type: 'timestamp', nullable: true })
	signed_at: Date;

	@Column({ type: 'varchar', length: 20, default: 'NOT_SIGNED' })
	sign_status: string;

	// SRI Status
	@Column({ type: 'varchar', length: 20, default: 'NOT_SENT' })
	sri_status: string;

	@Column({ type: 'varchar', length: 49, nullable: true })
	sri_authorization_number: string | null;

	@Column({ type: 'timestamp', nullable: true })
	sri_authorization_date: Date | null;

	@Column({ type: 'timestamp', nullable: true })
	sri_sent_at: Date | null;

	@Column({ type: 'jsonb', nullable: true })
	sri_messages: Array<{ identificador: string; mensaje: string; informacionAdicional?: string; tipo?: string }> | null;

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

	@Column({ nullable: true })
	created_by: number;

	@Column({ default: true })
	enabled: boolean;

	@Column({ default: false })
	deleted: boolean;

	@CreateDateColumn({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
	created_at: Date;

	@UpdateDateColumn({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
	updated_at: Date;

	@OneToMany(() => RetentionDetailOrmEntity, (d) => d.retention, { cascade: true })
	details: RetentionDetailOrmEntity[];
}

@Entity('tab_retention_detail')
export class RetentionDetailOrmEntity {
	@PrimaryGeneratedColumn()
	id: number;

	@ManyToOne(() => RetentionOrmEntity, (r) => r.details, { nullable: false, onDelete: 'CASCADE' })
	@JoinColumn({ name: 'retention_id' })
	retention: RetentionOrmEntity;

	// 1 = Renta, 2 = IVA, 6 = ISD
	@Column({ length: 2, default: '1' })
	tax_code: string;

	// Código de retención SRI (ej. 312, 303, 343, 1, 2, 3...)
	@Column({ length: 10 })
	retention_code: string;

	@Column({ length: 250 })
	description: string;

	@Column('numeric', { precision: 12, scale: 2, default: 0 })
	tax_base: number;

	@Column('numeric', { precision: 5, scale: 2, default: 0 })
	retention_percentage: number;

	@Column('numeric', { precision: 12, scale: 2, default: 0 })
	retained_value: number;
}
