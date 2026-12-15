import { Type } from 'class-transformer';
import {
	IsArray,
	IsIn,
	IsNotEmpty,
	IsNumber,
	IsOptional,
	IsString,
	MaxLength,
	Min,
	ValidateNested,
} from 'class-validator';

export class CreateRetentionDetailDto {
	@IsString()
	@IsIn(['1', '2', '6'], { message: 'tax_code debe ser 1 (Renta), 2 (IVA) o 6 (ISD)' })
	tax_code: string;

	@IsNotEmpty({ message: 'El código de retención SRI es obligatorio' })
	@IsString()
	@MaxLength(10)
	retention_code: string;

	@IsOptional()
	@IsString()
	@MaxLength(250)
	description?: string;

	@Type(() => Number)
	@IsNumber()
	@Min(0.01, { message: 'La base imponible debe ser mayor a 0' })
	tax_base: number;

	@Type(() => Number)
	@IsNumber()
	@Min(0, { message: 'El porcentaje de retención no puede ser negativo' })
	retention_percentage: number;
}

export class CreateRetentionDto {
	@IsOptional()
	@Type(() => Number)
	@IsNumber()
	purchase_id?: number;

	@IsOptional()
	@Type(() => Number)
	@IsNumber()
	branch_id?: number;

	@IsOptional()
	@IsString()
	@MaxLength(3)
	emission_point?: string;

	@IsOptional()
	@IsString()
	issue_date?: string;

	@IsOptional()
	@IsString()
	@MaxLength(7)
	fiscal_period?: string;

	@IsOptional()
	@IsString()
	@MaxLength(2)
	subject_id_type?: string;

	@IsNotEmpty({ message: 'La identificación del sujeto retenido es obligatoria' })
	@IsString()
	@MaxLength(20)
	subject_id_number: string;

	@IsNotEmpty({ message: 'El nombre o razón social del sujeto retenido es obligatorio' })
	@IsString()
	@MaxLength(200)
	subject_name: string;

	@IsOptional()
	@IsString()
	@MaxLength(200)
	subject_address?: string;

	@IsOptional()
	@IsString()
	@MaxLength(100)
	subject_email?: string;

	@IsOptional()
	@IsString()
	@MaxLength(25)
	subject_phone?: string;

	@IsOptional()
	@IsString()
	idempotency_key?: string;

	@IsOptional()
	@IsString()
	@MaxLength(2)
	support_doc_type?: string;

	@IsNotEmpty({ message: 'El número de documento sustento es obligatorio' })
	@IsString()
	@MaxLength(25)
	support_doc_number: string;

	@IsOptional()
	@IsString()
	support_doc_date?: string;

	@IsOptional()
	@IsString()
	notes?: string;

	@IsArray()
	@ValidateNested({ each: true })
	@Type(() => CreateRetentionDetailDto)
	details: CreateRetentionDetailDto[];
}
