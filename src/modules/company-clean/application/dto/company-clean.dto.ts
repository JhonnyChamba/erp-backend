import { Transform, Type } from 'class-transformer';
import {
	IsArray,
	IsBoolean,
	IsIn,
	IsInt,
	IsNotEmpty,
	IsOptional,
	IsString,
	Min,
} from 'class-validator';

export class GetCleanPlanQueryDto {
	@Type(() => Number)
	@IsInt()
	@Min(1)
	company_id: number;
}

export class ExecuteCompanyCleanDto {
	@Type(() => Number)
	@IsInt()
	@Min(1)
	company_id: number;

	@IsArray()
	@IsString({ each: true })
	keep_tables: string[];

	@IsString()
	@IsNotEmpty({ message: 'Debe ingresar el RUC de la empresa como confirmación.' })
	confirmation: string;

	@IsOptional()
	@IsBoolean()
	confirm_sri_production?: boolean;

	@IsOptional()
	@IsBoolean()
	reset_sequences?: boolean;
}

export class ListCleanHistoryQueryDto {
	@IsOptional()
	@Type(() => Number)
	@IsInt()
	@Min(1)
	page?: number = 1;

	@IsOptional()
	@Type(() => Number)
	@IsInt()
	@Min(1)
	limit?: number = 15;

	@IsOptional()
	@Type(() => Number)
	@IsInt()
	@Min(1)
	company_id?: number;

	@IsOptional()
	@IsIn(['IN_PROGRESS', 'COMPLETED', 'COMPLETED_WITH_ERRORS', 'FAILED'])
	status?: 'IN_PROGRESS' | 'COMPLETED' | 'COMPLETED_WITH_ERRORS' | 'FAILED';

	@IsOptional()
	@Transform(({ value }) => (value === '' ? undefined : value))
	@IsString()
	from?: string;

	@IsOptional()
	@Transform(({ value }) => (value === '' ? undefined : value))
	@IsString()
	to?: string;
}
