import {
	Entity,
	PrimaryGeneratedColumn,
	Column,
	CreateDateColumn,
	ManyToOne,
	OneToMany,
	JoinColumn,
	Index,
} from 'typeorm';
import { CompanyOrmEntity } from 'src/modules/company/infrastructure/persistence/company.orm-entity';
import { TaxOrmEntity } from 'src/modules/configuration/infrastructure/persistence/tax.orm-entity';

// El número de factura es único POR EMPRESA (dos empresas pueden tener 001-001-000000001).
@Index(['company', 'invoice_number'], { unique: true })
@Index(['company', 'establishment', 'emission_point', 'sequential'], { unique: true })
@Entity('tab_invoice')
export class InvoiceOrmEntity {
	@PrimaryGeneratedColumn()
	id: number;

	@ManyToOne(() => CompanyOrmEntity, { nullable: false })
	@JoinColumn({ name: 'company_id' })
	company: CompanyOrmEntity;

	// Secuencial SRI Ecuador: Ej: 001-001-000000001
	@Column({ length: 3, default: '001' })
	establishment: string; // Establecimiento

	@Column({ length: 3, default: '001' })
	emission_point: string; // Punto de emisión

	// Sucursal con la que se emitió y la dirección del establecimiento al momento de emitir (dirEstablecimiento del SRI)
	@Column({ type: 'int', nullable: true })
	branch_id: number | null;

	@Column({ type: 'varchar', length: 300, nullable: true })
	branch_address: string | null;

	// Logotipo del comprobante registrado al momento de la emisión (sucursal o empresa)
	@Column({ type: 'text', nullable: true })
	logo_url: string | null;

	// Bodega predeterminada de despacho para la factura
	@Column({ type: 'int', nullable: true })
	warehouse_id: number | null;

	@Column({ length: 9 })
	sequential: string; // 9 dígitos secuenciales

	@Column({ length: 25 })
	invoice_number: string; // 001-001-000000001

	@Column({ type: 'date' })
	issue_date: string; // Fecha de emisión

	// Cliente (Normativa SRI)
	// 04 = RUC, 05 = Cédula, 06 = Pasaporte, 07 = Consumidor Final, 08 = Identificación Exterior
	@Column({ length: 2, default: '05' })
	customer_id_type: string;

	@Column({ length: 20 })
	customer_id_number: string; // RUC / CI

	@Column({ length: 200 })
	customer_name: string; // Razón Social o Nombre

	@Column({ length: 200, nullable: true })
	customer_address: string;

	@Column({ length: 100, nullable: true })
	customer_email: string;

	@Column({ length: 25, nullable: true })
	customer_phone: string;

	// Forma de pago SRI:
	// 01 = Sin utilización del sistema financiero (Efectivo)
	// 16 = Tarjeta de débito
	// 19 = Tarjeta de crédito
	// 20 = Otros con utilización del sistema financiero (Transferencia/Cheque)
	@Column({ length: 2, default: '01' })
	payment_method: string;

	@Column({ type: 'jsonb', nullable: true })
	payments: Array<{
		formaPago: string;
		total: number;
		plazo?: number;
		unidadTiempo?: string;
	}> | null;

	// Clave de Acceso SRI (49 dígitos numéricos para facturación electrónica)
	@Column({ length: 49, nullable: true })
	access_key: string;

	// Estado de la factura: DRAFT, ISSUED, AUTHORIZED, CANCELED
	@Column({ length: 20, default: 'ISSUED' })
	status: string;

	// Valores monetarios
	@Column('numeric', { precision: 12, scale: 2, default: 0 })
	subtotal: number; // Subtotal total sin impuestos

	@Column('numeric', { precision: 12, scale: 2, default: 0 })
	discount_total: number; // Descuento total

	@Column('numeric', { precision: 12, scale: 2, default: 0 })
	tax_total: number; // Monto de IVA total

	@Column('numeric', { precision: 12, scale: 2, default: 0 })
	total: number; // Total a pagar

	@Column({ type: 'text', nullable: true })
	notes: string;

	// XML firmado (XAdES-BES) listo para enviar al SRI
	@Column({ type: 'text', nullable: true, select: false })
	signed_xml: string;

	@Column({ type: 'timestamp', nullable: true })
	signed_at: Date;

	@Column({ type: 'varchar', length: 20, default: 'NOT_SIGNED' })
	sign_status: string; // NOT_SIGNED | SIGNED

	// Resultado del envío al SRI.
	// NOT_SENT | RETURNED (recepción DEVUELTA) | IN_PROCESS (recibida, sin autorización aún) | AUTHORIZED | NOT_AUTHORIZED
	@Column({ type: 'varchar', length: 20, default: 'NOT_SENT' })
	sri_status: string;

	@Column({ type: 'varchar', length: 49, nullable: true })
	sri_authorization_number: string | null;

	@Column({ type: 'timestamp', nullable: true })
	sri_authorization_date: Date | null;

	@Column({ type: 'timestamp', nullable: true })
	sri_sent_at: Date | null;

	// Mensajes devueltos por el SRI (motivos de rechazo o advertencias): [{ identificador, mensaje, informacionAdicional, tipo }]
	@Column({ type: 'jsonb', nullable: true })
	sri_messages: Array<{ identificador: string; mensaje: string; informacionAdicional?: string; tipo?: string }> | null;

	// Última respuesta SOAP completa del SRI, por trazabilidad (no se devuelve en los listados).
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

	@OneToMany(() => InvoiceDetailOrmEntity, (d) => d.invoice, { cascade: true })
	details: InvoiceDetailOrmEntity[];

	@OneToMany(() => InvoiceTaxOrmEntity, (t) => t.invoice, { cascade: true })
	taxes: InvoiceTaxOrmEntity[];

	@CreateDateColumn({ type: 'timestamp', default: () => 'CURRENT_TIMESTAMP' })
	created_at: Date;
}

@Entity('tab_invoice_detail')
export class InvoiceDetailOrmEntity {
	@PrimaryGeneratedColumn()
	id: number;

	@ManyToOne(() => InvoiceOrmEntity, (inv) => inv.details, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'invoice_id' })
	invoice: InvoiceOrmEntity;

	// Referencia opcional al catálogo
	@Column({ length: 20, nullable: true })
	item_type: string; // 'PRODUCT' | 'SERVICE' | 'LABOR' | 'ITEM'

	@Column({ nullable: true })
	item_id: number;

	// Bodega de donde se despacha el producto específico en esta fila
	@Column({ type: 'int', nullable: true })
	warehouse_id: number | null;

	@Column({ length: 30, nullable: true })
	code: string;

	@Column({ length: 250 })
	description: string;

	@Column('numeric', { precision: 12, scale: 4, default: 1 })
	quantity: number;

	@Column('numeric', { precision: 12, scale: 4, default: 0 })
	unit_price: number;

	@Column('numeric', { precision: 12, scale: 2, default: 0 })
	discount: number;

	// Unidades tributables opcionales para impuestos específicos (ICE específico / IRBPNR); si es null, usa quantity
	@Column('numeric', { precision: 12, scale: 4, nullable: true })
	tax_units: number | null;

	@Column('numeric', { precision: 12, scale: 2, default: 0 })
	subtotal: number; // (quantity * unit_price) - discount

	@Column('numeric', { precision: 12, scale: 2, default: 0 })
	total: number; // subtotal + suma de impuestos de la línea

	@OneToMany(() => InvoiceDetailTaxOrmEntity, (t) => t.invoice_detail, { cascade: true })
	taxes: InvoiceDetailTaxOrmEntity[];
}

@Index(['company_id', 'invoice_id'])
@Index(['invoice_detail_id'])
@Entity('tab_invoice_detail_tax')
export class InvoiceDetailTaxOrmEntity {
	@PrimaryGeneratedColumn()
	id: number;

	@Column({ type: 'int' })
	company_id: number;

	@Column({ type: 'int' })
	invoice_id: number;

	@ManyToOne(() => InvoiceOrmEntity, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'invoice_id' })
	invoice: InvoiceOrmEntity;

	@Column({ type: 'int' })
	invoice_detail_id: number;

	@ManyToOne(() => InvoiceDetailOrmEntity, (d) => d.taxes, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'invoice_detail_id' })
	invoice_detail: InvoiceDetailOrmEntity;

	@Column({ type: 'int', nullable: true })
	tax_id: number | null;

	@ManyToOne(() => TaxOrmEntity, { nullable: true, onDelete: 'SET NULL' })
	@JoinColumn({ name: 'tax_id' })
	tax: TaxOrmEntity | null;

	@Column({ length: 30 })
	type: string;

	@Column({ length: 250 })
	description: string;

	// Código de impuesto Tabla 16 SRI ('2', '3', '5', etc.)
	@Column({ length: 10 })
	sri_tax_code: string;

	// Código de porcentaje / ICE SRI ('0', '4', '6', '7', '3011', '5001', etc.)
	@Column({ length: 20 })
	tax_code: string;

	@Column('numeric', { precision: 10, scale: 4, default: 0 })
	tax_rate: number;

	@Column({ length: 20, default: 'MONETARY' })
	base_type: string;

	@Column('numeric', { precision: 12, scale: 4, nullable: true })
	tax_units: number | null;

	@Column('numeric', { precision: 12, scale: 2, default: 0 })
	tax_base: number;

	@Column('numeric', { precision: 12, scale: 2, default: 0 })
	tax_value: number;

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
}

@Index(['company_id', 'invoice_id'])
@Entity('tab_invoice_tax')
export class InvoiceTaxOrmEntity {
	@PrimaryGeneratedColumn()
	id: number;

	@Column({ type: 'int' })
	company_id: number;

	@Column({ type: 'int' })
	invoice_id: number;

	@ManyToOne(() => InvoiceOrmEntity, (inv) => inv.taxes, { onDelete: 'CASCADE' })
	@JoinColumn({ name: 'invoice_id' })
	invoice: InvoiceOrmEntity;

	@Column({ type: 'int', nullable: true })
	tax_id: number | null;

	@ManyToOne(() => TaxOrmEntity, { nullable: true, onDelete: 'SET NULL' })
	@JoinColumn({ name: 'tax_id' })
	tax: TaxOrmEntity | null;

	@Column({ length: 30 })
	type: string;

	@Column({ length: 250 })
	description: string;

	@Column({ length: 10 })
	sri_tax_code: string;

	@Column({ length: 20 })
	tax_code: string;

	@Column('numeric', { precision: 10, scale: 4, default: 0 })
	tax_rate: number;

	@Column({ length: 20, default: 'MONETARY' })
	base_type: string;

	@Column('numeric', { precision: 12, scale: 2, default: 0 })
	tax_base: number;

	@Column('numeric', { precision: 12, scale: 2, default: 0 })
	tax_value: number;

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
}

