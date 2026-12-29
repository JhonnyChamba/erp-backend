import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { BulkImportErrorEntry } from '../../domain/entities/bulk-import-log.entity';

@Index(['company_id', 'module', 'entity_type', 'created_at'])
@Entity('tab_bulk_import_log')
export class BulkImportLogOrmEntity {
	@PrimaryGeneratedColumn()
	id: number;

	@Column({ type: 'int' })
	company_id: number;

	@Column({ type: 'varchar', length: 40 })
	module: string;

	@Column({ type: 'varchar', length: 60 })
	entity_type: string;

	@Column({ type: 'varchar', length: 255, nullable: true })
	file_name: string | null;

	@Column({ type: 'varchar', length: 150, nullable: true })
	mime_type: string | null;

	@Column({ type: 'int', default: 0 })
	file_size: number;

	@Column({ type: 'bytea', nullable: true })
	file_content: Buffer | null;

	@Column({ type: 'int', default: 0 })
	total_rows: number;

	@Column({ type: 'int', default: 0 })
	created_count: number;

	@Column({ type: 'int', default: 0 })
	skipped_count: number;

	@Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
	errors: BulkImportErrorEntry[];

	@Column({ type: 'int', nullable: true })
	created_by: number | null;

	@Column({ type: 'varchar', length: 180, nullable: true })
	created_user_name: string | null;

	@CreateDateColumn({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
	created_at: Date;
}
