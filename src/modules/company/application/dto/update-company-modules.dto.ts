import { ArrayUnique, IsArray, IsInt, IsOptional } from 'class-validator';
import { Type } from 'class-transformer';

export class UpdateCompanyModulesDto {
	@IsArray()
	@ArrayUnique()
	@Type(() => Number)
	@IsInt({ each: true })
	@IsOptional()
	moduleIds?: number[];

	@IsArray()
	@ArrayUnique()
	@Type(() => Number)
	@IsInt({ each: true })
	@IsOptional()
	subModuleIds?: number[];
}
