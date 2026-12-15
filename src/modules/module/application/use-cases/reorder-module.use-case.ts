import { BadRequestException, Injectable } from '@nestjs/common';
import { ModuleRepository } from '../../domain/repositories/module.repository';
import { ReorderModulesDto } from '../dto/reorder-module.dto';

@Injectable()
export class ReorderModulesUseCase {
	constructor(private readonly repository: ModuleRepository) { }

	async execute(dto: ReorderModulesDto) {
		// El nuevo orden debe incluir todos los módulos no eliminados: así las posiciones quedan 1..n sin repetirse
		const current = await this.repository.findByCompany(1, 10000);
		const currentIds = new Set(current.data.map((mod) => Number(mod.id)));

		if (dto.ids.length !== currentIds.size || dto.ids.some((id) => !currentIds.has(Number(id)))) {
			throw new BadRequestException('La lista debe contener exactamente los módulos registrados, sin repetir ni agregar otros');
		}

		await this.repository.reorder(dto.ids);

		return { success: true, message: 'Orden de módulos actualizado' };
	}
}
