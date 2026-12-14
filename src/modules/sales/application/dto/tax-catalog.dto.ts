import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class CreateTaxCatalogDto {
	@Type(() => Number)
	@IsInt()
	@IsOptional()
	company_id?: number | null;

	@IsString()
	@IsNotEmpty()
	type: string;

	@IsString()
	@IsNotEmpty()
	sri_tax_code: string;

	@IsString()
	@IsNotEmpty()
	sri_percentage_code: string;

	@IsString()
	@IsNotEmpty()
	name: string;

	@IsString()
	@IsNotEmpty()
	description: string;

	@Type(() => Number)
	@IsNumber()
	@Min(0)
	@IsOptional()
	rate?: number;

	@IsString()
	@IsIn(['PERCENTAGE', 'SPECIFIC_PER_UNIT'])
	@IsOptional()
	calculation_method?: 'PERCENTAGE' | 'SPECIFIC_PER_UNIT';

	@Type(() => Number)
	@IsNumber()
	@Min(0)
	@IsOptional()
	unit_amount?: number;

	@IsBoolean()
	@IsOptional()
	applies_to_vat_base?: boolean;

	@IsBoolean()
	@IsOptional()
	receives_prior_tax_base?: boolean;

	@Type(() => Number)
	@IsInt()
	@Min(0)
	@IsOptional()
	calculation_order?: number;

	@IsBoolean()
	@IsOptional()
	enabled?: boolean;
}

export class UpdateTaxCatalogDto {
	@IsString()
	@IsOptional()
	type?: string;

	@IsString()
	@IsOptional()
	sri_tax_code?: string;

	@IsString()
	@IsOptional()
	sri_percentage_code?: string;

	@IsString()
	@IsOptional()
	name?: string;

	@IsString()
	@IsOptional()
	description?: string;

	@Type(() => Number)
	@IsNumber()
	@Min(0)
	@IsOptional()
	rate?: number;

	@IsString()
	@IsIn(['PERCENTAGE', 'SPECIFIC_PER_UNIT'])
	@IsOptional()
	calculation_method?: 'PERCENTAGE' | 'SPECIFIC_PER_UNIT';

	@Type(() => Number)
	@IsNumber()
	@Min(0)
	@IsOptional()
	unit_amount?: number;

	@IsBoolean()
	@IsOptional()
	applies_to_vat_base?: boolean;

	@IsBoolean()
	@IsOptional()
	receives_prior_tax_base?: boolean;

	@Type(() => Number)
	@IsInt()
	@Min(0)
	@IsOptional()
	calculation_order?: number;

	@IsBoolean()
	@IsOptional()
	enabled?: boolean;
}
