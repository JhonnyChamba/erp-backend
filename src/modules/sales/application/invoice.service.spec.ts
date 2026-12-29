jest.mock('pdfkit', () => jest.fn());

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
			{ registerExit: jest.fn().mockResolvedValue(undefined) } as any,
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

	it('calcula factura con línea cuyo artículo trae ICE + tax_units y otra línea con impuesto agregado', async () => {
		const IRBPNR = {
			id: 5,
			code: 'IRBPNR-5001',
			type: 'IRBPNR',
			sri_tax_code: '5',
			sri_percentage_code: '5001',
			description: 'IRBPNR',
			percentage: 0,
			calculation_method: 'SPECIFIC_PER_UNIT',
			unit_amount: 0.02,
			base_type: 'UNITS',
			applies_to_vat_base: false,
			receives_prior_tax_base: false,
			calculation_order: 30,
			status: 'ACTIVO',
			deleted: false,
		};
		const service = makeService([IVA_15, ICE_A, IRBPNR]);
		// Línea 1: 2 cajas a $10 c/u = $20 + ICE 10% ($2) + IVA 15% sobre $22 ($3.30) = $25.30
		// Línea 2: 1 unidad a $100 + IVA 15% ($15) + IRBPNR (tax_units=24 -> $0.48) = $115.48
		const result = await service.create(
			{
				branchId: 1,
				customer_id_type: '04',
				customer_id_number: '1790016919001',
				customer_name: 'EMPRESA PRUEBA',
				details: [
					{
						item_type: 'ITEM',
						item_id: 10,
						warehouse_id: 1,
						description: 'Bebida con ICE',
						quantity: 2,
						unit_price: 10,
						discount: 0,
						tax_ids: [1, 3],
					},
					{
						item_type: 'ITEM',
						item_id: 11,
						warehouse_id: 1,
						description: 'Caja 24 botellas',
						quantity: 1,
						unit_price: 100,
						discount: 0,
						tax_units: 24,
						tax_ids: [1, 5],
					},
				],
			} as any,
			1,
		);

		expect(Number(result.total)).toBe(140.78);
		expect(Number(result.tax_total)).toBe(20.78);
	});

	it('rechaza RUC o cédula del comprador inválidos según SRI', async () => {
		const service = makeService([IVA_15]);

		await expect(
			service.create(
				{
					...baseDto([1]),
					customer_id_type: '04',
					customer_id_number: '1790016918001',
					customer_name: 'EMPRESA PRUEBA',
				} as any,
				1,
			),
		).rejects.toThrow(BadRequestException);

		await expect(
			service.create(
				{
					...baseDto([1]),
					customer_id_type: '05',
					customer_id_number: '1710034066',
					customer_name: 'PERSONA PRUEBA',
				} as any,
				1,
			),
		).rejects.toThrow(BadRequestException);
	});

	it('rechaza Consumidor Final (07) cuando el total supera $50.00 USD', async () => {
		const service = makeService([IVA_15]);
		await expect(
			service.create(
				{
					branchId: 1,
					customer_id_type: '07',
					customer_id_number: '9999999999999',
					customer_name: 'CONSUMIDOR FINAL',
					details: [
						{
							item_type: 'SERVICE',
							description: 'Servicio caro',
							quantity: 1,
							unit_price: 50,
							discount: 0,
							tax_ids: [1],
						},
					],
				} as any,
				1,
			),
		).rejects.toThrow(BadRequestException);
	});

	it('rechaza forma de pago fuera del catálogo SRI o correo electrónico inválido', async () => {
		const service = makeService([IVA_15]);

		await expect(
			service.create(
				{
					...baseDto([1]),
					payment_method: '99',
				} as any,
				1,
			),
		).rejects.toThrow(BadRequestException);

		await expect(
			service.create(
				{
					...baseDto([1]),
					customer_email: 'correo-invalido',
				} as any,
				1,
			),
		).rejects.toThrow(BadRequestException);
	});

	it('acepta múltiples formas de pago cuando suman el total exacto y rechaza si no coinciden', async () => {
		const service = makeService([IVA_15]);

		const ok = await service.create(
			{
				...baseDto([1]),
				payments: [
					{ formaPago: '01', total: 5.5 },
					{ formaPago: '19', total: 6, plazo: 30, unidadTiempo: 'dias' },
				],
			} as any,
			1,
		);
		expect(ok.payments).toHaveLength(2);
		expect(ok.payment_method).toBe('01');

		await expect(
			service.create(
				{
					...baseDto([1]),
					payments: [
						{ formaPago: '01', total: 5 },
						{ formaPago: '19', total: 5 },
					],
				} as any,
				1,
			),
		).rejects.toThrow(BadRequestException);
	});
});
