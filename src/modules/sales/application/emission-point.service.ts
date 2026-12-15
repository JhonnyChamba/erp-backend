import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource, EntityManager } from 'typeorm';
import { EmissionPointOrmEntity, EmissionPointSequenceOrmEntity } from '../infrastructure/persistence/emission-point.orm-entity';
import { BranchCompanyOrmEntity } from 'src/modules/branch-company/infrastructure/persistence/branch-company.orm-entity';
import { CreateEmissionPointDto, UpdateEmissionPointDto, UpdateSequenceDto } from './dto/emission-point.dto';

const DEFAULT_DOC_TYPES = [
	{ type: 'FACTURAS', code: '01' },
	{ type: 'LIQUIDACIONES DE COMPRA', code: '03' },
	{ type: 'NOTAS DE CRÉDITO', code: '04' },
	{ type: 'COMPROBANTES DE RETENCIÓN', code: '07' },
	{ type: 'GUÍAS DE REMISIÓN', code: '06' },
	{ type: 'NOTAS DE DÉBITO', code: '05' },
];

@Injectable()
export class EmissionPointService {
	constructor(
		@InjectRepository(EmissionPointOrmEntity)
		private readonly pointRepo: Repository<EmissionPointOrmEntity>,
		@InjectRepository(EmissionPointSequenceOrmEntity)
		private readonly sequenceRepo: Repository<EmissionPointSequenceOrmEntity>,
		@InjectRepository(BranchCompanyOrmEntity)
		private readonly branchRepo: Repository<BranchCompanyOrmEntity>,
		@InjectDataSource()
		private readonly dataSource: DataSource,
	) {}

	/**
	 * Formatea serie a 3 dígitos si es numérica
	 */
	private normalizeSerie(serie: string): string {
		const trimmed = (serie || '').trim();
		if (/^\d+$/.test(trimmed)) {
			return trimmed.padStart(3, '0');
		}
		return trimmed;
	}

	/**
	 * Listar puntos de emisión de una empresa (opcionalmente filtrado por sucursal)
	 */
	async listEmissionPoints(companyId: number, branchId?: number) {
		const qb = this.pointRepo
			.createQueryBuilder('p')
			.leftJoinAndSelect('p.branch', 'b')
			.leftJoinAndSelect('p.sequences', 's')
			.where('p.company_id = :companyId AND p.deleted = false', { companyId });

		if (branchId) {
			qb.andWhere('p.branch_id = :branchId', { branchId });
		}

		qb.orderBy('b.code', 'ASC').addOrderBy('p.serie', 'ASC').addOrderBy('s.id', 'ASC');

		return await qb.getMany();
	}

	/**
	 * Obtener un punto de emisión por ID con sus secuencias
	 */
	async getEmissionPointById(id: number, companyId: number) {
		const point = await this.pointRepo.findOne({
			where: { id, company: { id: companyId }, deleted: false },
			relations: ['branch', 'sequences'],
			order: { sequences: { id: 'ASC' } },
		});
		if (!point) {
			throw new NotFoundException('Punto de emisión no encontrado');
		}
		return point;
	}

	/**
	 * Registrar un nuevo punto de emisión con su sub-array de 4 secuencias por defecto
	 */
	async createEmissionPoint(companyId: number, dto: CreateEmissionPointDto, userId?: number) {
		const branch = await this.branchRepo.findOne({
			where: { id: dto.branch_id, company: { id: companyId }, deleted: false },
		});
		if (!branch) {
			throw new NotFoundException('La sucursal seleccionada no existe en la empresa');
		}

		const serie = this.normalizeSerie(dto.serie);

		// Validar unicidad (empresa, sucursal, serie)
		const existing = await this.pointRepo.findOne({
			where: {
				company: { id: companyId },
				branch: { id: branch.id },
				serie,
				deleted: false,
			},
		});
		if (existing) {
			throw new BadRequestException(
				`Ya existe un punto de emisión con la serie "${serie}" en la sucursal "${branch.name}".`,
			);
		}

		return await this.dataSource.transaction(async (manager: EntityManager) => {
			const pointEntity = manager.create(EmissionPointOrmEntity, {
				company: { id: companyId } as any,
				branch: { id: branch.id } as any,
				description: dto.description.trim(),
				serie,
				enabled: true,
				deleted: false,
				created_by: userId || null,
			});

			const savedPoint = await manager.save(EmissionPointOrmEntity, pointEntity);

			// Sub-array / detalle que se inserta siempre:
			// 1. FACTURAS (con el correlativo inicial ingresado o 0)
			// 2. NOTAS DE CRÉDITO (0)
			// 3. GUÍAS DE REMISIÓN (0)
			// 4. NOTAS DE DÉBITO (0)
			const initialCorrelative = Number(dto.initial_correlative || 0);

			for (const doc of DEFAULT_DOC_TYPES) {
				const seqEntity = manager.create(EmissionPointSequenceOrmEntity, {
					company: { id: companyId } as any,
					emission_point: { id: savedPoint.id } as any,
					document_type: doc.type,
					document_code: doc.code,
					serie,
					correlative: doc.type === 'FACTURAS' ? initialCorrelative : 0,
					enabled: true,
				});
				await manager.save(EmissionPointSequenceOrmEntity, seqEntity);
			}

			return await manager.findOne(EmissionPointOrmEntity, {
				where: { id: savedPoint.id, company: { id: companyId } },
				relations: ['branch', 'sequences'],
				order: { sequences: { id: 'ASC' } },
			});
		});
	}

	/**
	 * Actualizar información de un punto de emisión
	 */
	async updateEmissionPoint(id: number, companyId: number, dto: UpdateEmissionPointDto) {
		const point = await this.getEmissionPointById(id, companyId);

		if (dto.description !== undefined) {
			point.description = dto.description.trim();
		}
		if (dto.enabled !== undefined) {
			point.enabled = Boolean(dto.enabled);
		}
		if (dto.serie !== undefined) {
			const newSerie = this.normalizeSerie(dto.serie);
			if (newSerie !== point.serie) {
				// Validar unicidad
				const duplicate = await this.pointRepo.findOne({
					where: {
						company: { id: companyId },
						branch: { id: point.branch.id },
						serie: newSerie,
						deleted: false,
					},
				});
				if (duplicate && duplicate.id !== point.id) {
					throw new BadRequestException(`Ya existe la serie "${newSerie}" en esta sucursal.`);
				}
				point.serie = newSerie;
				// Actualizar serie en sus secuencias
				await this.sequenceRepo.update({ emission_point: { id: point.id } }, { serie: newSerie });
			}
		}

		await this.pointRepo.save(point);
		return await this.getEmissionPointById(id, companyId);
	}

	/**
	 * Eliminar (lógica) punto de emisión
	 */
	async deleteEmissionPoint(id: number, companyId: number) {
		const point = await this.getEmissionPointById(id, companyId);
		point.deleted = true;
		point.enabled = false;
		await this.pointRepo.save(point);
		return { deleted: true, id };
	}

	/**
	 * Actualizar manualmente el correlativo de una secuencia
	 */
	async updateSequenceCorrelative(sequenceId: number, companyId: number, dto: UpdateSequenceDto) {
		const seq = await this.sequenceRepo.findOne({
			where: { id: sequenceId, company: { id: companyId } },
			relations: ['emission_point'],
		});
		if (!seq) {
			throw new NotFoundException('Secuencia no encontrada');
		}

		seq.correlative = Number(dto.correlative);
		await this.sequenceRepo.save(seq);
		return seq;
	}

	/**
	 * Obtener el siguiente secuencial disponible para emitir en una sucursal y punto de emisión
	 */
	async getNextSequential(
		companyId: number,
		branchId: number,
		emissionPointId?: number,
		serieParam?: string,
		documentType = 'FACTURAS',
	) {
		const branch = await this.branchRepo.findOne({
			where: { id: branchId, company: { id: companyId }, deleted: false },
		});
		if (!branch) {
			throw new NotFoundException('Sucursal no encontrada');
		}

		let point: EmissionPointOrmEntity | null = null;

		if (emissionPointId) {
			point = await this.pointRepo.findOne({
				where: { id: emissionPointId, company: { id: companyId }, deleted: false },
				relations: ['sequences'],
			});
		} else if (serieParam) {
			const serie = this.normalizeSerie(serieParam);
			point = await this.pointRepo.findOne({
				where: { branch: { id: branchId }, serie, company: { id: companyId }, deleted: false },
				relations: ['sequences'],
			});
		}

		// Si no se encuentra, buscar el primer punto de emisión habilitado de la sucursal
		if (!point) {
			point = await this.pointRepo.findOne({
				where: { branch: { id: branchId }, company: { id: companyId }, enabled: true, deleted: false },
				relations: ['sequences'],
				order: { id: 'ASC' },
			});
		}

		// Si la sucursal aún no tiene ningún punto de emisión, crearlo automáticamente
		if (!point) {
			const serie = this.normalizeSerie(branch.emission_point || '001');
			point = (await this.createEmissionPoint(
				companyId,
				{
					branch_id: branch.id,
					description: `Punto de Venta (${branch.name})`,
					serie,
					initial_correlative: 0,
				},
			)) as any;
		}

		// Buscar la secuencia para el comprobante solicitado
		let seq = point.sequences?.find((s) => s.document_type === documentType);
		if (!seq) {
			// Si no existe, crear la secuencia
			const docInfo = DEFAULT_DOC_TYPES.find((d) => d.type === documentType) || { type: documentType, code: '01' };
			seq = this.sequenceRepo.create({
				company: { id: companyId } as any,
				emission_point: { id: point.id } as any,
				document_type: docInfo.type,
				document_code: docInfo.code,
				serie: point.serie,
				correlative: 0,
				enabled: true,
			});
			seq = await this.sequenceRepo.save(seq);
		}

		const currentCorrelative = Number(seq.correlative || 0);
		const nextCorrelative = currentCorrelative + 1;
		const sequentialPadded = String(nextCorrelative).padStart(9, '0');
		const establishmentPadded = String(branch.code || '001').padStart(3, '0');
		const emissionPointPadded = String(point.serie || '001').padStart(3, '0');

		return {
			establishment: establishmentPadded,
			emission_point: emissionPointPadded,
			emission_point_id: point.id,
			emission_point_description: point.description,
			document_type: documentType,
			current_correlative: currentCorrelative,
			next_correlative: nextCorrelative,
			sequential: sequentialPadded,
			full_invoice_number: `${establishmentPadded}-${emissionPointPadded}-${sequentialPadded}`,
		};
	}

	/**
	 * Actualizar el correlativo después de registrar un comprobante (factura, nota de crédito, etc.)
	 */
	async syncAndIncrementCorrelative(
		companyId: number,
		branchId: number,
		serie: string,
		sequentialNumber: number,
		documentType = 'FACTURAS',
		externalManager?: EntityManager,
	): Promise<void> {
		const runner = async (manager: EntityManager) => {
			const normalizedSerie = this.normalizeSerie(serie);
			let point = await manager.findOne(EmissionPointOrmEntity, {
				where: { branch: { id: branchId }, serie: normalizedSerie, company: { id: companyId }, deleted: false },
			});

			if (!point) {
				// Buscar por empresa y serie
				point = await manager.findOne(EmissionPointOrmEntity, {
					where: { company: { id: companyId }, serie: normalizedSerie, deleted: false },
				});
			}

			if (point) {
				const seq = await manager.findOne(EmissionPointSequenceOrmEntity, {
					where: { emission_point: { id: point.id }, document_type: documentType, company: { id: companyId } },
				});

				if (seq) {
					// Actualizar al nuevo correlativo si es mayor
					const newCorrelative = Math.max(Number(seq.correlative || 0), sequentialNumber);
					seq.correlative = newCorrelative;
					await manager.save(EmissionPointSequenceOrmEntity, seq);
				}
			}
		};

		if (externalManager) {
			await runner(externalManager);
		} else {
			await this.dataSource.transaction(runner);
		}
	}
}

