import {
	Column,
	CreateDateColumn,
	Entity,
	Index,
	PrimaryGeneratedColumn,
	UpdateDateColumn,
} from 'typeorm';

@Index(['company_id', 'type', 'sri_percentage_code'], { unique: true, where: '"deleted" = false' })
@Entity('tab_tax_catalog')
export class TaxCatalogOrmEntity {
	@PrimaryGeneratedColumn()
	id: number;

	// null = catálogo global del SRI; entero = impuesto personalizado de una empresa
	@Column({ type: 'int', nullable: true })
	company_id: number | null;

	// Ej. 'IVA', 'ICE', 'IRBPNR' u otro tributo configurado
	@Column({ length: 30 })
	type: string;

	// Código de impuesto Tabla 16 SRI: '2' (IVA), '3' (ICE), '5' (IRBPNR)
	@Column({ length: 10 })
	sri_tax_code: string;

	// Código de porcentaje / ICE SRI (Tabla 17 / Tabla 18 / 5001)
	@Column({ length: 20 })
	sri_percentage_code: string;

	@Column({ length: 150 })
	name: string;

	// Texto que se copia a invoice_tax / invoice_detail_tax y se imprime en el RIDE (ej. 'IVA 15%')
	@Column({ length: 200 })
	description: string;

	// Tarifa porcentual (ej. 15.0000) o informativa
	@Column('numeric', { precision: 10, scale: 4, default: 0 })
	rate: number;

	// 'PERCENTAGE' | 'SPECIFIC_PER_UNIT'
	@Column({ length: 30, default: 'PERCENTAGE' })
	calculation_method: string;

	// Monto fijo por unidad cuando calculation_method = 'SPECIFIC_PER_UNIT' (ej. 0.02 IRBPNR, 0.08 ICE fundas)
	@Column('numeric', { precision: 12, scale: 4, default: 0 })
	unit_amount: number;

	// Si su valor calculado entra en la base imponible de impuestos posteriores con receives_prior_tax_base = true (ej. ICE -> IVA)
	@Column({ default: false })
	applies_to_vat_base: boolean;

	// Si este impuesto incluye en su base imponible los impuestos previos marcados con applies_to_vat_base = true (ej. IVA)
	@Column({ default: false })
	receives_prior_tax_base: boolean;

	// Orden de evaluación en la línea (ej. 10 = ICE, 20 = IVA, 30 = IRBPNR)
	@Column({ type: 'int', default: 10 })
	calculation_order: number;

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
