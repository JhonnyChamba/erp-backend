import { BadRequestException } from '@nestjs/common';
import { InvoiceService } from './invoice.service';

describe('InvoiceService - validación de impuestos por línea', () => {
	const IVA_15 = {
		id: 1,
		type: 'IVA',
		sri_tax_code: '2',
		sri_percentage_code: '4',
		description: 'IVA 15%',
		percentage: 15,
		calculation_method: 'PERCENTAGE',
		unit_amount: 0,
		base_type: 'MONETARY',
		applies_to_vat_base: false,
		receives_prior_tax_base: true,
		calculation_order: 20,
	};

	const IVA_5 = {
		...IVA_15,
		id: 2,
		sri_percentage_code: '5',
		description: 'IVA 5%',
		percentage: 5,
	};

	const ICE_A = {
		id: 3,
		type: 'ICE',
		sri_tax_code: '3',
		sri_percentage_code: '3051',
		description: 'ICE A',
		percentage: 10,
		calculation_method: 'PERCENTAGE',
		unit_amount: 0,
		base_type: 'MONETARY',
		applies_to_vat_base: true,
		receives_prior_tax_base: false,
		calculation_order: 10,
	};

	const ICE_B = {
		...ICE_A,
		id: 4,
		sri_percentage_code: '3610',
		description: 'ICE B',
	};

	const makeService = (catalogRows: any[]) => {
		const fakeManager: any = {
			query: jest.fn().mockResolvedValue([{ id: 1, correlative: 0 }]),
			getRepository: jest.fn((entity: any) => {
				const name = entity?.name || '';
				if (name === 'CompanyOrmEntity') {
					return { findOne: jest.fn().mockResolvedValue({ id: 1, ruc: '1790013820001', sri_environment: '1' }) };
				}
				if (name === 'BranchCompanyOrmEntity') {
					return { findOne: jest.fn().mockResolvedValue({ id: 1, code: '001', name: 'Matriz', emission_point: '001', enabled: true, address: 'Av. 1' }) };
				}
				if (name === 'InventoryWarehouseOrmEntity') {
					return { find: jest.fn().mockResolvedValue([{ id: 1 }]) };
				}
				if (name === 'InvoiceOrmEntity') {
					return {
						findOne: jest.fn().mockResolvedValue(null),
						create: jest.fn((x) => x),
						save: jest.fn(async (x) => ({ ...x, id: 100, details: (x.details || []).map((d: any, i: number) => ({ ...d, id: i + 1 })) })),
					};
				}
				return {
					create: jest.fn((x) => x),
					save: jest.fn(async (x) => x),
				};
			}),
		};

		const dataSource: any = {
			transaction: jest.fn((cb: any) => cb(fakeManager)),
		};

		const taxService: any = {
			findEnabledByIds: jest.fn().mockResolvedValue(catalogRows),
		};

		const service = new InvoiceService(
			{ findOne: jest.fn() } as any,
			{} as any,
			{} as any,
			{ findOne: jest.fn().mockResolvedValue({ id: 1, auto_send_sri: false }) } as any,
			{} as any,
			{} as any,
			taxService,
			dataSource,
		);
		return service;
	};

	const baseDto = (tax_ids: number[]) => ({
		branchId: 1,
		customer_id_type: '07',
		customer_id_number: '9999999999999',
		customer_name: 'CONSUMIDOR FINAL',
		details: [
			{
				item_type: 'SERVICE',
				description: 'Servicio de prueba',
				quantity: 1,
				unit_price: 10,
				discount: 0,
				tax_ids,
			},
		],
	});

	it('rechaza con 400 si una línea tiene tax_ids repetidos', async () => {
		const service = makeService([IVA_15]);
		await expect(service.create(baseDto([1, 1]) as any, 1)).rejects.toThrow(BadRequestException);
	});

	it('rechaza con 400 si falta impuesto IVA (sri_tax_code = 2)', async () => {
		const service = makeService([ICE_A]);
		await expect(service.create(baseDto([3]) as any, 1)).rejects.toThrow(
			/exactamente un impuesto IVA/i,
		);
	});

	it('rechaza con 400 si una línea tiene dos impuestos IVA', async () => {
		const service = makeService([IVA_15, IVA_5]);
		await expect(service.create(baseDto([1, 2]) as any, 1)).rejects.toThrow(
			/exactamente un impuesto IVA/i,
		);
	});

	it('rechaza con 400 si una línea repite otro sri_tax_code (dos ICE)', async () => {
		const service = makeService([IVA_15, ICE_A, ICE_B]);
		await expect(service.create(baseDto([1, 3, 4]) as any, 1)).rejects.toThrow(
			/solo puede incluir un impuesto por cada código SRI/i,
		);
	});

	it('rechaza con 400 si el impuesto no existe o está inactivo sin mencionar empresa', async () => {
		const service = makeService([]);
		await expect(service.create(baseDto([999]) as any, 1)).rejects.toThrow(
			/no existe, está inactivo o fue eliminado/i,
		);
	});
});
