import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { CompanyOrmEntity } from 'src/modules/company/infrastructure/persistence/company.orm-entity';

export type SriLogDocumentType = 'INVOICE' | 'CREDIT_NOTE' | 'RETENTION' | 'PURCHASE_LIQUIDATION';
export type SriLogSource = 'USER' | 'CRON' | 'SYSTEM';

@Entity('tab_sri_document_log')
export class SriDocumentLogOrmEntity {
	@PrimaryGeneratedColumn()
	id: number;

	@ManyToOne(() => CompanyOrmEntity, { nullable: false })
	@JoinColumn({ name: 'company_id' })
	company: CompanyOrmEntity;

	@Column({ type: 'varchar', length: 30 })
	document_type: SriLogDocumentType;

	@Column({ type: 'int' })
	document_id: number;

	@Column({ type: 'varchar', length: 40, nullable: true })
	previous_status: string | null;

	@Column({ type: 'varchar', length: 40 })
	new_status: string;

	@Column({ type: 'text', nullable: true })
	sri_message: string | null;

	@Column({ type: 'varchar', length: 30, default: 'USER' })
	source: SriLogSource;

	@CreateDateColumn({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
	created_at: Date;
}
