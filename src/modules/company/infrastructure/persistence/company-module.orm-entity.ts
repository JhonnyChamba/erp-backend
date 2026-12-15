import {
	Entity,
	PrimaryGeneratedColumn,
	Column,
	CreateDateColumn,
	UpdateDateColumn,
	ManyToOne,
	JoinColumn,
} from 'typeorm';
import { CompanyOrmEntity } from './company.orm-entity';
import { ModuleOrmEntity } from 'src/modules/module/infrastructure/persistence/module.orm-entity';
import { subModulesOrmEntity } from 'src/modules/sub-module/infrastructure/persistence/sub-module.orm-entity';

@Entity('tab_company_module')
export class CompanyModuleOrmEntity {
	@PrimaryGeneratedColumn()
	id: number;

	@ManyToOne(() => CompanyOrmEntity, { nullable: false })
	@JoinColumn({ name: 'company_id' })
	company: CompanyOrmEntity;

	@ManyToOne(() => ModuleOrmEntity, { nullable: true })
	@JoinColumn({ name: 'module_id' })
	module: ModuleOrmEntity | null;

	@ManyToOne(() => subModulesOrmEntity, { nullable: true })
	@JoinColumn({ name: 'sub_module_id' })
	subModule: subModulesOrmEntity | null;

	@Column({ default: true })
	enabled: boolean;

	@Column({ default: false })
	deleted: boolean;

	@Column({ type: 'int', nullable: true })
	created_by: number | null;

	@Column({ type: 'int', nullable: true })
	updated_by: number | null;

	@CreateDateColumn({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
	created_at: Date;

	@UpdateDateColumn({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
	updated_at: Date;
}
