import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { UsersOrmEntity } from '../../modules/users/infrastructure/persistence/users.orm-entity';

@Entity('tab_password_reset_token')
export class PasswordResetTokenOrmEntity {
	@PrimaryGeneratedColumn()
	id: number;

	@Column({ name: 'user_id', type: 'int' })
	user_id: number;

	@ManyToOne(() => UsersOrmEntity, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'user_id' })
	user: UsersOrmEntity;

	@Index({ unique: true })
	@Column({ length: 128 })
	token_hash: string;

	@Column({ type: 'timestamp' })
	expires_at: Date;

	@Column({ type: 'timestamp', nullable: true })
	used_at: Date | null;

	@Column({ length: 64, nullable: true })
	request_ip: string | null;

	@CreateDateColumn({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
	created_at: Date;
}
