import { BadRequestException, ConflictException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { ContactBaseOrmEntity, ContactCategoryOrmEntity, CustomerOrmEntity, ProviderOrmEntity, SellerOrmEntity } from '../infrastructure/persistence/contacts.orm-entity';
import { CONTACT_CATEGORY_TYPES, ContactCategoryDto, CustomerDto, PAYMENT_TERMS, ProviderDto, SellerDto } from './dto/contacts.dto';
import { BulkImportsService } from 'src/modules/bulk-imports/application/bulk-imports.service';

export type ContactKind = 'customer' | 'provider' | 'seller';
export type ContactCategoryType = 'CLIENTE' | 'PROVEEDOR' | 'VENDEDOR';

const LABEL: Record<ContactKind, string> = { customer: 'Cliente', provider: 'Proveedor', seller: 'Vendedor' };

/** Clientes, proveedores y vendedores comparten la misma lógica; cada uno aporta sus campos propios. */
@Injectable()
export class ContactsService {
	constructor(
		@InjectRepository(CustomerOrmEntity) private readonly customerRepo: Repository<CustomerOrmEntity>,
		@InjectRepository(ProviderOrmEntity) private readonly providerRepo: Repository<ProviderOrmEntity>,
		@InjectRepository(SellerOrmEntity) private readonly sellerRepo: Repository<SellerOrmEntity>,
		@InjectRepository(ContactCategoryOrmEntity) private readonly categoryRepo: Repository<ContactCategoryOrmEntity>,
		@Optional() private readonly bulkImportsService?: BulkImportsService,
	) {}

	private repo(kind: ContactKind): Repository<any> {
		return kind === 'customer' ? this.customerRepo : kind === 'provider' ? this.providerRepo : this.sellerRepo;
	}

	// ---------- validaciones ----------
	private validateDocument(kind: ContactKind, type: string, number: string) {
		if (type === '07' && kind !== 'customer') throw new BadRequestException('El tipo 07 (Consumidor final) solo aplica a clientes.');
		const value = (number || '').trim();
		const rules: Record<string, [RegExp, string]> = {
			'04': [/^\d{13}$/, 'El RUC debe tener 13 dígitos.'],
			'05': [/^\d{10}$/, 'La cédula debe tener 10 dígitos.'],
			'06': [/^[A-Za-z0-9]{3,20}$/, 'El pasaporte debe ser alfanumérico (3 a 20 caracteres).'],
			'07': [/^9{13}$/, 'El consumidor final debe usar 9999999999999.'],
		};
		const [regex, message] = rules[type];
		if (!regex.test(value)) throw new BadRequestException(message);
		return value;
	}

	private async assertUnique(kind: ContactKind, companyId: number, numDocument: string, exceptId?: number) {
		const existing = await this.repo(kind).findOne({ where: { company_id: companyId, num_document: numDocument, deleted: false } });
		if (existing && existing.id !== exceptId) {
			throw new ConflictException(`Ya existe un ${LABEL[kind].toLowerCase()} con el documento ${numDocument} en esta empresa.`);
		}
	}

	private requireFields(kind: ContactKind, dto: any) {
		const missing: string[] = [];
		if (!dto.tipo_documento) missing.push('tipo_documento');
		if (!dto.num_document?.trim()) missing.push('num_document');
		if (kind === 'seller') {
			if (!dto.nombres?.trim()) missing.push('nombres');
			if (!dto.apellidos?.trim()) missing.push('apellidos');
		} else if (!dto.razon_social?.trim()) {
			missing.push('razon_social');
		}
		if (missing.length) throw new BadRequestException(`Faltan campos obligatorios: ${missing.join(', ')}.`);
	}

	// ---------- mapeo a la forma que usa el frontend ----------
	private base(e: ContactBaseOrmEntity) {
		return {
			id: e.id,
			company_id: e.company_id,
			tipo_documento: e.tipo_documento,
			num_document: e.num_document,
			email: e.email ?? '',
			telefono: e.telefono ?? '',
			direccion: e.direccion ?? '',
			estado: e.estado,
			category_id: e.category_id ?? null,
			created_at: new Date(e.created_at).toISOString().slice(0, 10),
		};
	}

	private toItem(kind: ContactKind, e: any) {
		if (kind === 'customer') return { ...this.base(e), razon_social: e.razon_social, nombre_comercial: e.nombre_comercial ?? undefined, ciudad: e.ciudad ?? undefined };
		if (kind === 'provider') return { ...this.base(e), razon_social: e.razon_social, nombre_comercial: e.nombre_comercial ?? undefined, forma_pago: e.forma_pago, banco: e.banco ?? undefined, num_cuenta: e.num_cuenta ?? undefined };
		return { ...this.base(e), nombres: e.nombres, apellidos: e.apellidos, comision_pct: Number(e.comision_pct) };
	}

	private trimStrings(dto: object) {
		const out: any = {};
		for (const [k, v] of Object.entries(dto)) {
			if (v === undefined) continue; // el DTO transformado trae las propiedades no enviadas como undefined: no deben pisar lo guardado
			out[k] = typeof v === 'string' ? v.trim() : v;
		}
		return out;
	}

	// ---------- operaciones ----------
	async list(kind: ContactKind, companyId: number) {
		const rows = await this.repo(kind).find({ where: { company_id: companyId, deleted: false }, order: { id: 'DESC' } });
		return rows.map((r) => this.toItem(kind, r));
	}

	private async findEntity(kind: ContactKind, id: number, companyId: number) {
		const entity = await this.repo(kind).findOne({ where: { id, company_id: companyId, deleted: false } });
		if (!entity) throw new NotFoundException(`${LABEL[kind]} no encontrado.`);
		return entity;
	}

	async get(kind: ContactKind, id: number, companyId: number) {
		return this.toItem(kind, await this.findEntity(kind, id, companyId));
	}

	async create(kind: ContactKind, dto: CustomerDto | ProviderDto | SellerDto, companyId: number, userId?: number) {
		const data = this.trimStrings(dto);
		this.requireFields(kind, data);
		data.num_document = this.validateDocument(kind, data.tipo_documento, data.num_document);
		await this.assertUnique(kind, companyId, data.num_document);
		await this.assertCategoryValid(kind, companyId, data.category_id, { requireActive: true });

		const repo = this.repo(kind);
		const saved = await repo.save(repo.create({ ...data, company_id: companyId, created_by: userId, estado: data.estado || 'activo', deleted: false }));
		return this.toItem(kind, saved);
	}

	async update(kind: ContactKind, id: number, dto: CustomerDto | ProviderDto | SellerDto, companyId: number, userId?: number) {
		const entity = await this.findEntity(kind, id, companyId);
		const data = this.trimStrings(dto);

		if (data.tipo_documento !== undefined || data.num_document !== undefined) {
			data.num_document = this.validateDocument(kind, data.tipo_documento ?? entity.tipo_documento, data.num_document ?? entity.num_document);
			await this.assertUnique(kind, companyId, data.num_document, entity.id);
		}
		if (kind === 'seller') {
			if (data.nombres === '' || data.apellidos === '') throw new BadRequestException('Nombres y apellidos no pueden quedar vacíos.');
		} else if (data.razon_social === '') {
			throw new BadRequestException('La razón social no puede quedar vacía.');
		}
		const nextCategoryId = data.category_id !== undefined ? data.category_id : entity.category_id;
		const nextEstado = data.estado ?? entity.estado;
		if (data.category_id !== undefined && data.category_id !== entity.category_id) {
			await this.assertCategoryValid(kind, companyId, data.category_id, { requireActive: true });
		}
		if (nextEstado === 'activo' && nextCategoryId !== undefined && nextCategoryId !== null) {
			await this.assertCategoryValid(kind, companyId, nextCategoryId, {
				requireActive: true,
				activateError: true,
			});
		}

		// company_id y created_at nunca se modifican desde el cliente (el DTO no los admite)
		Object.assign(entity, data, userId ? { updated_by: userId } : {});
		return this.toItem(kind, await this.repo(kind).save(entity));
	}

	async toggleStatus(kind: ContactKind, id: number, companyId: number) {
		const entity = await this.findEntity(kind, id, companyId);
		const nextEstado = entity.estado === 'activo' ? 'inactivo' : 'activo';
		if (nextEstado === 'activo' && entity.category_id !== undefined && entity.category_id !== null) {
			await this.assertCategoryValid(kind, companyId, entity.category_id, {
				requireActive: true,
				activateError: true,
			});
		}
		entity.estado = nextEstado;
		return this.toItem(kind, await this.repo(kind).save(entity));
	}

	async remove(kind: ContactKind, id: number, companyId: number) {
		const entity = await this.findEntity(kind, id, companyId);
		entity.deleted = true; // eliminación lógica: se conserva el historial
		await this.repo(kind).save(entity);
		return { success: true };
	}

	private isValidCedula(ident: string): boolean {
		if (!/^\d{10}$/.test(ident)) return false;
		const prov = parseInt(ident.substring(0, 2), 10);
		if ((prov < 1 || prov > 24) && prov !== 30) return false;
		const third = parseInt(ident.charAt(2), 10);
		if (third >= 6) return false;
		const coef = [2, 1, 2, 1, 2, 1, 2, 1, 2];
		let sum = 0;
		for (let i = 0; i < 9; i++) {
			let v = parseInt(ident.charAt(i), 10) * coef[i];
			if (v >= 10) v -= 9;
			sum += v;
		}
		const check = (10 - (sum % 10)) % 10;
		return check === parseInt(ident.charAt(9), 10);
	}

	private isValidRuc(ident: string): boolean {
		if (!/^\d{13}$/.test(ident)) return false;
		if (ident.substring(10, 13) !== '001') return false;
		const prov = parseInt(ident.substring(0, 2), 10);
		if ((prov < 1 || prov > 24) && prov !== 30) return false;
		const third = parseInt(ident.charAt(2), 10);
		if (third < 6) return this.isValidCedula(ident.substring(0, 10));
		if (third === 6) {
			const coef = [3, 2, 7, 6, 5, 4, 3, 2];
			let sum = 0;
			for (let i = 0; i < 8; i++) sum += parseInt(ident.charAt(i), 10) * coef[i];
			const check = (11 - (sum % 11)) % 11;
			return check < 10 && check === parseInt(ident.charAt(8), 10);
		}
		if (third === 9) {
			const coef = [4, 3, 2, 7, 6, 5, 4, 3, 2];
			let sum = 0;
			for (let i = 0; i < 9; i++) sum += parseInt(ident.charAt(i), 10) * coef[i];
			const check = (11 - (sum % 11)) % 11;
			return check < 10 && check === parseInt(ident.charAt(9), 10);
		}
		return false;
	}

	/**
	 * Valida cédula o RUC ecuatoriano y consulta las APIs gratuitas del SRI y Registro Civil
	 * exclusivamente para el directorio de contactos (sin depender del padrón de jugadores).
	 */
	async consultaDocumento(identification: string) {
		const ident = (identification || '').trim();
		const isCedula = /^\d{10}$/.test(ident);
		const isRuc = /^\d{13}$/.test(ident);

		if (isCedula && !this.isValidCedula(ident)) {
			throw new BadRequestException('El número ingresado no es una cédula ecuatoriana válida según el Registro Civil.');
		}
		if (isRuc && !this.isValidRuc(ident)) {
			throw new BadRequestException('El número ingresado no es un RUC ecuatoriano válido según el SRI.');
		}
		if (!isCedula && !isRuc) {
			throw new BadRequestException('Ingrese una cédula (10 dígitos) o RUC (13 dígitos) válido.');
		}

		// 1. Consultar Catastro Oficial del SRI (gratuito, sin API key)
		const targetRuc = isRuc ? ident : `${ident}001`;
		try {
			const sriResp = await fetch(
				`https://srienlinea.sri.gob.ec/sri-catastro-sujeto-servicio-internet/rest/ConsolidadoContribuyente/obtenerPorNumerosRuc?ruc=${targetRuc}`,
				{
					method: 'GET',
					headers: {
						Accept: 'application/json, text/plain, */*',
						Referer: 'https://srienlinea.sri.gob.ec/',
						'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
					},
					signal: AbortSignal.timeout(6000),
				},
			);

			if (sriResp.ok) {
				const data = (await sriResp.json()) as any;
				const contribuyente = Array.isArray(data) ? data[0] : data;
				if (contribuyente?.razonSocial) {
					const razonSocial = String(contribuyente.razonSocial).trim();
					let nombreComercial = String(contribuyente.nombreFantasiaComercial || contribuyente.nombreComercial || '').trim();
					let direccion = '';

					try {
						const estResp = await fetch(
							`https://srienlinea.sri.gob.ec/sri-catastro-sujeto-servicio-internet/rest/Establecimiento/consultarPorNumeroRuc?numeroRuc=${targetRuc}`,
							{
								method: 'GET',
								headers: {
									Accept: 'application/json, text/plain, */*',
									Referer: 'https://srienlinea.sri.gob.ec/',
									'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
								},
								signal: AbortSignal.timeout(4000),
							},
						);
						if (estResp.ok) {
							const estData = (await estResp.json()) as any;
							const estArray = Array.isArray(estData) ? estData : estData?.establecimientos || [];
							if (estArray.length > 0) {
								const mat = estArray.find((e: any) => e.matriz === 'SI' || e.numeroEstablecimiento === '001') || estArray[0];
								if (mat) {
									direccion = mat.direccionCompleta || mat.calle || '';
									if (!nombreComercial && mat.nombreFantasiaComercial) {
										nombreComercial = String(mat.nombreFantasiaComercial).trim();
									}
								}
							}
						}
					} catch {
						// Silencioso si falla la consulta secundaria de establecimiento
					}

					let name = razonSocial;
					let lastName = '';
					if (isCedula || (isRuc && parseInt(ident.charAt(2), 10) < 6)) {
						const parts = razonSocial.split(/\s+/);
						if (parts.length >= 4) {
							lastName = `${parts[0]} ${parts[1]}`;
							name = parts.slice(2).join(' ');
						} else if (parts.length === 3) {
							lastName = `${parts[0]} ${parts[1]}`;
							name = parts[2];
						} else if (parts.length === 2) {
							lastName = parts[0];
							name = parts[1];
						}
					}

					const contact = {
						identification: ident,
						name,
						lastName,
						razonSocial,
						nombreComercial: nombreComercial || razonSocial,
						address: direccion,
						phone: '',
						email: '',
					};

					return {
						exists: true,
						source: isRuc ? ('SRI' as const) : ('SRI / REGISTRO_CIVIL' as const),
						isValidCedula: isCedula,
						isValidRuc: isRuc,
						player: contact,
						message: `Datos extraídos con éxito del SRI: ${razonSocial}`,
					};
				}
			}
		} catch {
			// Continuar con proveedor alternativo si SRI no responde
		}

		// 2. Respaldo gratuito para cédula (EcuadorAPI)
		const apiUrl = process.env.REGISTRO_CIVIL_API_URL || 'https://api.ecuadorapi.com/v1/cedula';
		const apiKey = process.env.REGISTRO_CIVIL_API_KEY || '';
		try {
			const headers: Record<string, string> = { Accept: 'application/json' };
			if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;
			const url = apiUrl.includes('?') ? `${apiUrl}&cedula=${ident}` : `${apiUrl}/${ident}`;
			const resp = await fetch(url, { method: 'GET', headers, signal: AbortSignal.timeout(5000) });
			if (resp.ok) {
				const raw = (await resp.json()) as any;
				const fullName = raw?.full_name || raw?.nombreCompleto || raw?.nombres || raw?.name || raw?.razonSocial || '';
				if (fullName || raw?.apellido) {
					let firstName = String(raw?.nombre || raw?.first_name || '').trim();
					let lastName = String(raw?.apellido || raw?.last_name || '').trim();
					if (!firstName && !lastName && fullName) {
						const parts = String(fullName).trim().split(/\s+/);
						if (parts.length >= 4) {
							lastName = `${parts[0]} ${parts[1]}`;
							firstName = parts.slice(2).join(' ');
						} else if (parts.length >= 2) {
							lastName = parts[0];
							firstName = parts.slice(1).join(' ');
						} else {
							firstName = String(fullName).trim();
						}
					}
					const razonSocial = String(fullName || `${firstName} ${lastName}`).trim();
					const contact = {
						identification: ident,
						name: firstName,
						lastName,
						razonSocial,
						nombreComercial: razonSocial,
						address: String(raw?.direccion || raw?.address || '').trim(),
						phone: String(raw?.telefono || raw?.phone || '').trim(),
						email: String(raw?.email || '').trim(),
					};
					return {
						exists: true,
						source: isRuc ? ('SRI / REGISTRO_CIVIL' as const) : ('REGISTRO_CIVIL' as const),
						isValidCedula: isCedula,
						isValidRuc: isRuc,
						player: contact,
						message: `Datos obtenidos de ${isRuc ? 'SRI' : 'Registro Civil'}`,
					};
				}
			}
		} catch {
			// Silencioso si no responde el proveedor externo
		}

		return {
			exists: false,
			source: null,
			isValidCedula: isCedula,
			isValidRuc: isRuc,
			player: null,
			message: isRuc
				? 'RUC verificado según el algoritmo oficial del SRI. Complete los datos.'
				: 'Cédula válida según el Registro Civil. Complete los datos.',
		};
	}

	// ---------- categorías de contactos ----------
	private expectedCategoryType(kind: ContactKind): ContactCategoryType {
		return kind === 'customer' ? 'CLIENTE' : kind === 'provider' ? 'PROVEEDOR' : 'VENDEDOR';
	}

	private entityClassByCategoryType(categoryType: string) {
		if (categoryType === 'CLIENTE') return CustomerOrmEntity;
		if (categoryType === 'PROVEEDOR') return ProviderOrmEntity;
		return SellerOrmEntity;
	}

	private repoByCategoryType(categoryType: string): Repository<any> {
		if (categoryType === 'CLIENTE') return this.customerRepo;
		if (categoryType === 'PROVEEDOR') return this.providerRepo;
		return this.sellerRepo;
	}

	private async saveCategoryAndCascadeDisable(
		entity: ContactCategoryOrmEntity,
		companyId: number,
		wasActive: boolean,
	): Promise<ContactCategoryOrmEntity> {
		const shouldDeactivate = wasActive && !entity.status;
		if (!shouldDeactivate) {
			return await this.categoryRepo.save(entity);
		}

		const manager = this.categoryRepo.manager;
		if (manager?.transaction) {
			return await manager.transaction(async (txManager: EntityManager) => {
				const saved = await txManager.save(ContactCategoryOrmEntity, entity);
				await txManager.update(
					this.entityClassByCategoryType(entity.category_type),
					{ company_id: companyId, category_id: entity.id, deleted: false, estado: 'activo' },
					{ estado: 'inactivo' },
				);
				return saved;
			});
		}

		const saved = await this.categoryRepo.save(entity);
		await this.repoByCategoryType(entity.category_type).update(
			{ company_id: companyId, category_id: entity.id, deleted: false, estado: 'activo' },
			{ estado: 'inactivo' },
		);
		return saved;
	}

	private async assertCategoryValid(
		kind: ContactKind,
		companyId: number,
		categoryId?: number | null,
		options?: { requireActive?: boolean; activateError?: boolean },
	) {
		if (categoryId === undefined || categoryId === null) return;
		const expectedType = this.expectedCategoryType(kind);
		const cat = await this.categoryRepo.findOne({ where: { id: categoryId, company_id: companyId, deleted: false } });
		if (!cat) throw new BadRequestException('La categoría seleccionada no existe.');
		if (cat.category_type !== expectedType) {
			throw new BadRequestException(`La categoría seleccionada no corresponde al tipo ${expectedType}.`);
		}
		if (options?.requireActive && !cat.status) {
			throw new BadRequestException(
				options.activateError
					? 'No se puede activar este registro mientras su categoría esté inactiva. Actualiza la categoría o vuelve a habilitarla.'
					: 'La categoría seleccionada está inactiva. Habilítala o elige una categoría activa.',
			);
		}
	}

	private toCategoryItem(c: ContactCategoryOrmEntity) {
		return {
			id: c.id,
			company_id: c.company_id,
			code: c.code,
			name: c.name,
			category_type: c.category_type,
			description: c.description ?? '',
			status: c.status,
			created_at: new Date(c.created_at).toISOString().slice(0, 10),
		};
	}

	async bulkCreateCategories(
		dto: { categories: ContactCategoryDto[]; fileName?: string; mimeType?: string; fileBase64?: string },
		companyId: number,
		userId?: number,
		userName?: string,
	) {
		const rows = Array.isArray(dto?.categories) ? dto.categories : [];
		if (rows.length === 0) {
			throw new BadRequestException('Debe enviar al menos una categoría para importar.');
		}

		const result = await this.categoryRepo.manager.transaction(async (manager) => {
			const repo = manager.getRepository(ContactCategoryOrmEntity);
			const existing = await repo.find({
				where: { company_id: companyId, deleted: false },
				select: ['id', 'code', 'name', 'category_type'],
			});

			const usedCodes = new Set(existing.map((c) => (c.code || '').trim().toUpperCase()).filter(Boolean));
			const usedNamesByType = new Set(
				existing.map((c) => `${c.category_type}::${(c.name || '').trim().toLowerCase()}`),
			);

			let maxSeq = 0;
			for (const c of existing) {
				const match = /^CAT-(\d+)$/i.exec((c.code || '').trim());
				if (match) {
					const num = parseInt(match[1], 10);
					if (num > maxSeq) maxSeq = num;
				}
			}
			const nextAutoCode = () => {
				do {
					maxSeq += 1;
					const candidate = `CAT-${String(maxSeq).padStart(3, '0')}`;
					if (!usedCodes.has(candidate)) {
						usedCodes.add(candidate);
						return candidate;
					}
				} while (true);
			};

			const created: any[] = [];
			const errors: Array<{ row: number; code: string; name: string; message: string }> = [];

			for (let idx = 0; idx < rows.length; idx++) {
				const row = rows[idx];
				const rowNum = idx + 1;
				const rawCode = (row?.code || '').trim().toUpperCase();
				const name = (row?.name || '').trim();
				const categoryType = (row?.category_type || '').trim().toUpperCase() as ContactCategoryType;

				if (!name) {
					errors.push({ row: rowNum, code: rawCode, name: '', message: 'El nombre de la categoría es obligatorio.' });
					continue;
				}
				if (!CONTACT_CATEGORY_TYPES.includes(categoryType)) {
					errors.push({
						row: rowNum,
						code: rawCode,
						name,
						message: 'Tipo inválido. Use CLIENTE, PROVEEDOR o VENDEDOR.',
					});
					continue;
				}
				const nameKey = `${categoryType}::${name.toLowerCase()}`;
				if (usedNamesByType.has(nameKey)) {
					errors.push({
						row: rowNum,
						code: rawCode,
						name,
						message: `Ya existe una categoría "${name}" para ${categoryType}.`,
					});
					continue;
				}
				if (rawCode && usedCodes.has(rawCode)) {
					errors.push({
						row: rowNum,
						code: rawCode,
						name,
						message: `Ya existe una categoría con código ${rawCode}.`,
					});
					continue;
				}

				const finalCode = rawCode || nextAutoCode();
				if (rawCode) usedCodes.add(rawCode);
				usedNamesByType.add(nameKey);

				const saved = await repo.save(
					repo.create({
						company_id: companyId,
						code: finalCode,
						name,
						category_type: categoryType,
						description: (row?.description || '').trim(),
						status: row?.status ?? true,
						is_bulk_import: true,
						deleted: false,
						created_by: userId ?? null,
					}),
				);
				created.push(this.toCategoryItem(saved));
			}

			return {
				createdCount: created.length,
				skippedCount: errors.length,
				created,
				errors,
			};
		});

		if (this.bulkImportsService) {
			await this.bulkImportsService.recordImport({
				companyId,
				module: 'CONTACTS',
				entityType: 'CATEGORIES',
				fileName: dto.fileName,
				mimeType: dto.mimeType,
				fileBase64: dto.fileBase64,
				totalRows: rows.length,
				createdCount: result.createdCount,
				skippedCount: result.skippedCount,
				errors: result.errors,
				createdBy: userId ?? null,
				createdUserName: userName ?? null,
			});
		}

		return result;
	}

	async bulkCreateContacts(
		kind: ContactKind,
		rows: Array<Record<string, any>>,
		fileMeta: { fileName?: string; mimeType?: string; fileBase64?: string },
		companyId: number,
		userId?: number,
		userName?: string,
	) {
		if (!Array.isArray(rows) || rows.length === 0) {
			throw new BadRequestException(`Debe enviar al menos un ${LABEL[kind].toLowerCase()} para importar.`);
		}

		const entityClass =
			kind === 'customer' ? CustomerOrmEntity : kind === 'provider' ? ProviderOrmEntity : SellerOrmEntity;
		const expectedCategoryType = this.expectedCategoryType(kind);

		const result = await this.categoryRepo.manager.transaction(async (manager) => {
			const repo = manager.getRepository(entityClass as any);
			const catRepo = manager.getRepository(ContactCategoryOrmEntity);

			const [existingDocs, categories] = await Promise.all([
				repo.find({
					where: { company_id: companyId, deleted: false },
					select: ['id', 'num_document'],
				}),
				catRepo.find({
					where: { company_id: companyId, category_type: expectedCategoryType, deleted: false, status: true },
					select: ['id', 'code', 'name'],
				}),
			]);

			const usedDocs = new Set(existingDocs.map((d: any) => String(d.num_document || '').trim()));
			const normalizeKey = (s: string) =>
				s
					.trim()
					.normalize('NFD')
					.replace(/[\u0300-\u036f]/g, '')
					.toLowerCase();

			const created: any[] = [];
			const errors: Array<{ row: number; code: string; name: string; message: string }> = [];

			for (let idx = 0; idx < rows.length; idx++) {
				const raw = this.trimStrings(rows[idx] || {});
				const rowNum = idx + 1;
				const docNum = String(raw.num_document || '').trim();
				const docType = String(raw.tipo_documento || '').trim();
				const displayName =
					kind === 'seller'
						? `${raw.nombres || ''} ${raw.apellidos || ''}`.trim()
						: String(raw.razon_social || '').trim();

				try {
					this.requireFields(kind, raw);
					const validDoc = this.validateDocument(kind, docType, docNum);
					if (usedDocs.has(validDoc)) {
						throw new ConflictException(`Ya existe un ${LABEL[kind].toLowerCase()} con el documento ${validDoc}.`);
					}

					let categoryId: number | null = null;
					if (raw.category_id !== undefined && raw.category_id !== null && Number(raw.category_id) > 0) {
						const found = categories.find((c) => c.id === Number(raw.category_id));
						if (!found) {
							throw new BadRequestException('La categoría seleccionada no existe o está inactiva.');
						}
						categoryId = found.id;
					} else if (raw.category) {
						const key = normalizeKey(String(raw.category));
						const found = categories.find(
							(c) => normalizeKey(c.name) === key || normalizeKey(c.code) === key,
						);
						if (!found) {
							throw new BadRequestException(`Categoría "${raw.category}" no encontrada o inactiva.`);
						}
						categoryId = found.id;
					}

					if (kind === 'provider' && raw.forma_pago && !PAYMENT_TERMS.includes(raw.forma_pago)) {
						throw new BadRequestException(`Forma de pago "${raw.forma_pago}" no válida.`);
					}
					if (kind === 'seller' && raw.comision_pct !== undefined) {
						const pct = Number(raw.comision_pct);
						if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
							throw new BadRequestException('La comisión (%) debe estar entre 0 y 100.');
						}
						raw.comision_pct = pct;
					}

					delete raw.category;
					usedDocs.add(validDoc);

					const entity = repo.create({
						...raw,
						num_document: validDoc,
						category_id: categoryId,
						company_id: companyId,
						created_by: userId ?? null,
						estado: 'activo',
						is_bulk_import: true,
						deleted: false,
					});
					const saved = await repo.save(entity);
					created.push(this.toItem(kind, saved));
				} catch (err: any) {
					errors.push({
						row: rowNum,
						code: docNum,
						name: displayName,
						message: err?.message || 'Error al validar la fila.',
					});
				}
			}

			return {
				createdCount: created.length,
				skippedCount: errors.length,
				created,
				errors,
			};
		});

		if (this.bulkImportsService) {
			const entityType =
				kind === 'customer' ? 'CUSTOMERS' : kind === 'provider' ? 'PROVIDERS' : 'SELLERS';
			await this.bulkImportsService.recordImport({
				companyId,
				module: 'CONTACTS',
				entityType,
				fileName: fileMeta.fileName,
				mimeType: fileMeta.mimeType,
				fileBase64: fileMeta.fileBase64,
				totalRows: rows.length,
				createdCount: result.createdCount,
				skippedCount: result.skippedCount,
				errors: result.errors,
				createdBy: userId ?? null,
				createdUserName: userName ?? null,
			});
		}

		return result;
	}

	async listCategories(companyId: number, type?: string) {
		const where: Record<string, unknown> = { company_id: companyId, deleted: false };
		const normalizedType = type?.trim().toUpperCase();
		if (normalizedType) {
			if (!CONTACT_CATEGORY_TYPES.includes(normalizedType as ContactCategoryType)) {
				throw new BadRequestException('Tipo de categoría inválido. Use CLIENTE, PROVEEDOR o VENDEDOR.');
			}
			where.category_type = normalizedType;
		}
		const rows = await this.categoryRepo.find({ where, order: { id: 'DESC' } });
		return rows.map((r) => this.toCategoryItem(r));
	}

	async createCategory(dto: ContactCategoryDto, companyId: number, userId?: number) {
		const code = (dto.code || '').trim().toUpperCase();
		const name = (dto.name || '').trim();
		const categoryType = (dto.category_type || '').trim().toUpperCase() as ContactCategoryType;
		if (!code) throw new BadRequestException('El código de la categoría es obligatorio.');
		if (!name) throw new BadRequestException('El nombre de la categoría es obligatorio.');
		if (!CONTACT_CATEGORY_TYPES.includes(categoryType)) {
			throw new BadRequestException('Tipo de categoría inválido. Use CLIENTE, PROVEEDOR o VENDEDOR.');
		}

		const exists = await this.categoryRepo.findOne({ where: { company_id: companyId, code, deleted: false } });
		if (exists) throw new ConflictException(`Ya existe una categoría con código ${code}.`);

		const saved = await this.categoryRepo.save(
			this.categoryRepo.create({
				company_id: companyId,
				code,
				name,
				category_type: categoryType,
				description: dto.description?.trim() || '',
				status: dto.status ?? true,
				deleted: false,
				created_by: userId ?? null,
			}),
		);
		return this.toCategoryItem(saved);
	}

	async updateCategory(id: number, dto: ContactCategoryDto, companyId: number, userId?: number) {
		const entity = await this.categoryRepo.findOne({ where: { id, company_id: companyId, deleted: false } });
		if (!entity) throw new NotFoundException('Categoría no encontrada.');

		if (dto.code !== undefined) {
			const code = dto.code.trim().toUpperCase();
			if (!code) throw new BadRequestException('El código no puede quedar vacío.');
			if (code !== entity.code) {
				const exists = await this.categoryRepo.findOne({ where: { company_id: companyId, code, deleted: false } });
				if (exists && exists.id !== entity.id) {
					throw new ConflictException(`Ya existe una categoría con código ${code}.`);
				}
			}
			entity.code = code;
		}
		if (dto.name !== undefined) {
			const name = dto.name.trim();
			if (!name) throw new BadRequestException('El nombre no puede quedar vacío.');
			entity.name = name;
		}
		if (dto.category_type !== undefined) {
			const categoryType = dto.category_type.trim().toUpperCase() as ContactCategoryType;
			if (!CONTACT_CATEGORY_TYPES.includes(categoryType)) {
				throw new BadRequestException('Tipo de categoría inválido. Use CLIENTE, PROVEEDOR o VENDEDOR.');
			}
			entity.category_type = categoryType;
		}
		if (dto.description !== undefined) {
			entity.description = dto.description?.trim() || '';
		}
		const wasActive = entity.status;
		if (dto.status !== undefined) {
			entity.status = Boolean(dto.status);
		}
		if (userId) entity.updated_by = userId;

		return this.toCategoryItem(await this.saveCategoryAndCascadeDisable(entity, companyId, wasActive));
	}

	async toggleCategoryStatus(id: number, companyId: number) {
		const entity = await this.categoryRepo.findOne({ where: { id, company_id: companyId, deleted: false } });
		if (!entity) throw new NotFoundException('Categoría no encontrada.');
		const wasActive = entity.status;
		entity.status = !entity.status;
		return this.toCategoryItem(await this.saveCategoryAndCascadeDisable(entity, companyId, wasActive));
	}

	async removeCategory(id: number, companyId: number) {
		const entity = await this.categoryRepo.findOne({ where: { id, company_id: companyId, deleted: false } });
		if (!entity) throw new NotFoundException('Categoría no encontrada.');
		entity.deleted = true;
		await this.categoryRepo.save(entity);
		return { success: true };
	}
}
