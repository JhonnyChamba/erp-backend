import {
	Column,
	CreateDateColumn,
	Entity,
	Index,
	JoinColumn,
	ManyToOne,
	PrimaryGeneratedColumn,
	UpdateDateColumn,
} from 'typeorm';
import { CompanyOrmEntity } from 'src/modules/company/infrastructure/persistence/company.orm-entity';

@Index(['company_id', 'code'], { unique: true, where: '"deleted" = false' })
@Index(['company_id', 'type', 'sri_percentage_code'], { unique: true, where: '"deleted" = false' })
@Entity('tab_taxes')
export class TaxOrmEntity {
	@PrimaryGeneratedColumn()
	id: number;

	@Column({ name: 'company_id' })
	company_id: number;

	@ManyToOne(() => CompanyOrmEntity, { nullable: false, onDelete: 'CASCADE' })
	@JoinColumn({ name: 'company_id' })
	company: CompanyOrmEntity;

	// Código interno único por empresa (ej. 'IVA-15', 'ICE-3051', 'IRBPNR-5001')
	@Column({ length: 50 })
	code: string;

	// 'IVA' | 'ICE' | 'IRBPNR' u otro tributo configurado
	@Column({ length: 30, default: 'IVA' })
	type: string;

	// Código de impuesto Tabla 16 SRI: '2' (IVA), '3' (ICE), '5' (IRBPNR)
	@Column({ length: 10, default: '2' })
	sri_tax_code: string;

	// Código de porcentaje / ICE SRI (Tabla 17 / Tabla 18 / 5001)
	@Column({ length: 20, default: '0' })
	sri_percentage_code: string;

	// Tarifa porcentual (ej. 15.0000)
	@Column('numeric', { precision: 10, scale: 4, default: 0 })
	percentage: number;

	// Texto descriptivo que se copia a invoice_tax / invoice_detail_tax y al RIDE
	@Column({ length: 250 })
	description: string;

	// 'PERCENTAGE' | 'SPECIFIC_PER_UNIT'
	@Column({ length: 30, default: 'PERCENTAGE' })
	calculation_method: string;

	// Monto fijo por unidad cuando calculation_method = 'SPECIFIC_PER_UNIT'
	@Column('numeric', { precision: 12, scale: 4, default: 0 })
	unit_amount: number;

	// Si su valor calculado entra en la base imponible de impuestos posteriores con receives_prior_tax_base = true
	@Column({ default: false })
	applies_to_vat_base: boolean;

	// Si este impuesto incluye en su base imponible los impuestos previos marcados con applies_to_vat_base = true
	@Column({ default: false })
	receives_prior_tax_base: boolean;

	// Orden de evaluación en la línea (ej. 10 = ICE, 20 = IVA, 30 = IRBPNR)
	@Column({ type: 'int', default: 20 })
	calculation_order: number;

	@Column({ length: 20, default: 'ACTIVO' })
	status: string;

	@Column({ name: 'is_default', default: false })
	is_default: boolean;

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
