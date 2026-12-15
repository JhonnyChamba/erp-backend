import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

@Entity('tab_auth_login_attempt')
export class AuthLoginAttemptOrmEntity {
	@PrimaryGeneratedColumn()
	id: number;

	@Column({ type: 'varchar', length: 180 })
	email: string;

	@Column({ type: 'int', nullable: true })
	user_id: number | null;

	@Column({ type: 'varchar', length: 64, nullable: true })
	ip_address: string | null;

	@Column({ type: 'boolean', default: false })
	success: boolean;

	@Column({ type: 'varchar', length: 120, nullable: true })
	reason: string | null;

	@CreateDateColumn({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
	created_at: Date;
}
