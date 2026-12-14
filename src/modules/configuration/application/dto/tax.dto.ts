import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class CreateTaxDto {
	@IsString()
	@IsNotEmpty()
	code: string;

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
	description: string;

	@Type(() => Number)
	@IsNumber()
	@Min(0)
	@IsOptional()
	percentage?: number;

	@IsString()
	@IsIn(['PERCENTAGE', 'SPECIFIC_PER_UNIT'])
	@IsOptional()
	calculation_method?: 'PERCENTAGE' | 'SPECIFIC_PER_UNIT';

	@Type(() => Number)
	@IsNumber()
	@Min(0)
	@IsOptional()
	unit_amount?: number;

	@IsString()
	@IsIn(['MONETARY', 'UNITS'])
	@IsOptional()
	base_type?: 'MONETARY' | 'UNITS';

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
	verified?: boolean;

	@IsString()
	@IsOptional()
	status?: string;

	@IsBoolean()
	@IsOptional()
	is_default?: boolean;
}

export class UpdateTaxDto {
	@IsString()
	@IsOptional()
	code?: string;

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
	description?: string;

	@Type(() => Number)
	@IsNumber()
	@Min(0)
	@IsOptional()
	percentage?: number;

	@IsString()
	@IsIn(['PERCENTAGE', 'SPECIFIC_PER_UNIT'])
	@IsOptional()
	calculation_method?: 'PERCENTAGE' | 'SPECIFIC_PER_UNIT';

	@Type(() => Number)
	@IsNumber()
	@Min(0)
	@IsOptional()
	unit_amount?: number;

	@IsString()
	@IsIn(['MONETARY', 'UNITS'])
	@IsOptional()
	base_type?: 'MONETARY' | 'UNITS';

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
	verified?: boolean;

	@IsString()
	@IsOptional()
	status?: string;

	@IsBoolean()
	@IsOptional()
	is_default?: boolean;
}
