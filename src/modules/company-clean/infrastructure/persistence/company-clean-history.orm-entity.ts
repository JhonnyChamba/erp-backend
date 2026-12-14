import {
	Column,
	CreateDateColumn,
	Entity,
	Index,
	JoinColumn,
	ManyToOne,
	PrimaryGeneratedColumn,
} from 'typeorm';
import { CompanyOrmEntity } from 'src/modules/company/infrastructure/persistence/company.orm-entity';

export type CompanyCleanStatus =
	| 'IN_PROGRESS'
	| 'COMPLETED'
	| 'COMPLETED_WITH_ERRORS'
	| 'FAILED';

export interface CompanyCleanTableSummary {
	table: string;
	module: string;
	rows_before: number;
	rows_deleted: number;
}

@Index('IDX_company_clean_history_company_status', ['company_id', 'status'])
@Index('IDX_company_clean_history_created_at', ['created_at'])
@Entity('tab_company_clean_history')
export class CompanyCleanHistoryOrmEntity {
	@PrimaryGeneratedColumn()
	id: number;

	@Column({ type: 'varchar', length: 20, unique: true })
	code: string;

	@Column({ type: 'int' })
	company_id: number;

	@ManyToOne(() => CompanyOrmEntity, { nullable: false, onDelete: 'RESTRICT' })
	@JoinColumn({ name: 'company_id' })
	company: CompanyOrmEntity;

	@Column({ type: 'varchar', length: 255 })
	company_name: string;

	@Column({ type: 'varchar', length: 30 })
	company_ruc: string;

	@Column({ type: 'int' })
	user_id: number;

	@Column({ type: 'varchar', length: 255 })
	user_name: string;

	@Column({ type: 'varchar', length: 30, default: 'IN_PROGRESS' })
	status: CompanyCleanStatus;

	@Column({ type: 'timestamptz', default: () => 'CURRENT_TIMESTAMP' })
	started_at: Date;

	@Column({ type: 'timestamptz', nullable: true })
	finished_at: Date | null;

	@Column({ type: 'jsonb', default: () => "'[]'" })
	keep_tables: string[];

	@Column({ type: 'jsonb', default: () => "'[]'" })
	summary: CompanyCleanTableSummary[];

	@Column({ type: 'int', default: 0 })
	total_tables: number;

	@Column({ type: 'int', default: 0 })
	total_rows_deleted: number;

	@Column({ type: 'text', nullable: true })
	error_message: string | null;

	@CreateDateColumn({ type: 'timestamptz', default: () => 'CURRENT_TIMESTAMP' })
	created_at: Date;
}
