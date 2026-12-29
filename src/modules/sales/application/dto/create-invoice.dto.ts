import {
	ArrayMinSize,
	ArrayNotEmpty,
	IsArray,
	IsEmail,
	IsIn,
	IsInt,
	IsNotEmpty,
	IsNumber,
	IsOptional,
	IsPositive,
	IsString,
	Min,
	ValidateIf,
	ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { SRI_IDENTIFICATION_TYPES, SRI_PAYMENT_METHODS } from 'src/common/utils/ecuador-id.util';

export const SRI_TIME_UNITS = ['dias', 'meses', 'anos'] as const;

export class InvoicePaymentDto {
	@IsString()
	@IsIn(SRI_PAYMENT_METHODS, {
		message: 'La forma de pago no pertenece al catálogo vigente del SRI (01, 15, 16, 17, 18, 19, 20, 21).',
	})
	formaPago: string;

	@Type(() => Number)
	@IsNumber({}, { message: 'El valor del pago debe ser numérico.' })
	@IsPositive({ message: 'El valor de cada pago debe ser mayor a 0.' })
	total: number;

	@Type(() => Number)
	@IsNumber({}, { message: 'El plazo debe ser numérico.' })
	@Min(0, { message: 'El plazo no puede ser negativo.' })
	@IsOptional()
	plazo?: number;

	@IsString()
	@IsIn(SRI_TIME_UNITS, { message: 'La unidad de tiempo debe ser dias, meses o anos.' })
	@IsOptional()
	unidadTiempo?: string;
}

export class CreateInvoiceDetailDto {
	@IsString()
	@IsOptional()
	item_type?: string;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	item_id?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	warehouse_id?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	warehouseId?: number;

	@IsString()
	@IsOptional()
	code?: string;

	@IsString()
	@IsNotEmpty()
	description: string;

	@Type(() => Number)
	@IsNumber({}, { message: 'La cantidad debe ser numérica.' })
	@IsPositive({ message: 'La cantidad debe ser mayor a 0.' })
	quantity: number;

	@Type(() => Number)
	@IsNumber({}, { message: 'El precio unitario debe ser numérico.' })
	@Min(0, { message: 'El precio unitario no puede ser negativo.' })
	unit_price: number;

	@Type(() => Number)
	@IsNumber({}, { message: 'El descuento debe ser numérico.' })
	@Min(0, { message: 'El descuento no puede ser negativo.' })
	@IsOptional()
	discount?: number;

	@Type(() => Number)
	@IsNumber({}, { message: 'Las unidades tributables deben ser numéricas.' })
	@IsPositive({ message: 'Las unidades tributables deben ser mayores a 0.' })
	@IsOptional()
	tax_units?: number;

	@IsArray({ message: 'tax_ids debe ser un arreglo de IDs de impuestos.' })
	@ArrayNotEmpty({ message: 'Cada línea debe tener al menos un impuesto de tab_taxes.' })
	@Type(() => Number)
	@IsInt({ each: true, message: 'Cada tax_id debe ser un entero.' })
	tax_ids: number[];
}

export class CreateInvoiceDto {
	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	companyId?: number;

	// Sucursal (establecimiento) con la que se emite: obligatoria. Define el establecimiento, el punto de emisión por defecto y la dirección.
	@Type(() => Number)
	@IsNumber({}, { message: 'Debes seleccionar la sucursal (establecimiento) con la que se emite la factura' })
	@IsNotEmpty({ message: 'Debes seleccionar la sucursal (establecimiento) con la que se emite la factura' })
	branchId: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	warehouse_id?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	warehouseId?: number;

	@IsString()
	@IsOptional()
	emission_point?: string;

	@IsString()
	@IsOptional()
	issue_date?: string;

	@IsString()
	@IsOptional()
	idempotency_key?: string;

	@IsString()
	@IsNotEmpty()
	@IsIn(SRI_IDENTIFICATION_TYPES, {
		message: 'Tipo de identificación inválido. Use 04 (RUC), 05 (Cédula), 06 (Pasaporte), 07 (Consumidor Final) o 08 (Exterior).',
	})
	customer_id_type: string;

	@IsString()
	@IsNotEmpty()
	customer_id_number: string;

	@IsString()
	@IsNotEmpty()
	customer_name: string;

	@IsString()
	@IsOptional()
	customer_address?: string;

	@ValidateIf((o) => o.customer_email !== undefined && o.customer_email !== null && String(o.customer_email).trim() !== '')
	@IsEmail({}, { message: 'El correo electrónico del cliente no tiene un formato válido.' })
	@IsOptional()
	customer_email?: string;

	@IsString()
	@IsOptional()
	customer_phone?: string;

	@IsString()
	@IsIn(SRI_PAYMENT_METHODS, {
		message: 'La forma de pago no pertenece al catálogo vigente del SRI (01, 15, 16, 17, 18, 19, 20, 21).',
	})
	@IsOptional()
	payment_method?: string;

	@IsArray()
	@ArrayMinSize(1, { message: 'Debe incluir al menos una forma de pago.' })
	@ValidateNested({ each: true })
	@Type(() => InvoicePaymentDto)
	@IsOptional()
	payments?: InvoicePaymentDto[];

	@IsString()
	@IsOptional()
	notes?: string;

	@IsArray()
	@ValidateNested({ each: true })
	@Type(() => CreateInvoiceDetailDto)
	details: CreateInvoiceDetailDto[];
}

