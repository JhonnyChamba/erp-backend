import { IsArray, IsInt, IsNumber, IsOptional, IsString, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class CreatePurchaseLiquidationDetailDto {
	@IsOptional()
	@IsString()
	code?: string;

	@IsString()
	description: string;

	@Type(() => Number)
	@IsNumber()
	@Min(0.0001)
	quantity: number;

	@Type(() => Number)
	@IsNumber()
	@Min(0)
	unit_price: number;

	@IsOptional()
	@Type(() => Number)
	@IsNumber()
	@Min(0)
	discount?: number;

	@IsOptional()
	@Type(() => Number)
	@IsNumber()
	@Min(0)
	tax_rate?: number;
}

export class CreatePurchaseLiquidationDto {
	@IsOptional()
	@Type(() => Number)
	@IsInt()
	provider_id?: number;

	@IsOptional()
	@Type(() => Number)
	@IsInt()
	branch_id?: number;

	@IsOptional()
	@IsString()
	emission_point?: string;

	@IsOptional()
	@IsString()
	issue_date?: string;

	@IsOptional()
	@IsString()
	provider_id_type?: string;

	@IsString()
	provider_id_number: string;

	@IsString()
	provider_name: string;

	@IsOptional()
	@IsString()
	provider_address?: string;

	@IsOptional()
	@IsString()
	provider_email?: string;

	@IsOptional()
	@IsString()
	provider_phone?: string;

	@IsOptional()
	@IsString()
	payment_method?: string;

	@IsOptional()
	@IsString()
	notes?: string;

	@IsOptional()
	@IsString()
	idempotency_key?: string;

	@IsArray()
	@ValidateNested({ each: true })
	@Type(() => CreatePurchaseLiquidationDetailDto)
	details: CreatePurchaseLiquidationDetailDto[];
}
