import { ArrayNotEmpty, ArrayUnique, IsArray, IsInt } from 'class-validator';
import { Type } from 'class-transformer';

export class ReorderModulesDto {
	// Ids de los módulos registrados, en el orden nuevo (la posición 1 es el primero del menú)
	@IsArray()
	@ArrayNotEmpty()
	@ArrayUnique()
	@Type(() => Number)
	@IsInt({ each: true })
	ids: number[];
}
