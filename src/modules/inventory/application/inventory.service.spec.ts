import { BadRequestException } from '@nestjs/common';
import Decimal from 'decimal.js';
import { InventoryService } from './inventory.service';

describe('InventoryService - Motor Central de Inventarios', () => {
	let service: InventoryService;

	beforeEach(() => {
		// Mock de repositorios y dataSource
		const mockRepo = {
			find: jest.fn(),
			findOne: jest.fn(),
			create: jest.fn((e) => e),
			save: jest.fn((e) => Promise.resolve(e)),
			count: jest.fn(),
			update: jest.fn(),
		} as any;

		const mockDataSource = {
			transaction: jest.fn((cb) => cb(mockRepo)),
		} as any;

		service = new InventoryService(
			mockRepo,
			mockRepo,
			mockRepo,
			mockRepo,
			mockRepo,
			mockRepo,
			mockRepo,
			mockRepo,
			mockDataSource,
		);
	});

	describe('calculateAverageCost', () => {
		it('debe calcular el costo promedio ponderado exacto cuando hay stock previo', () => {
			// Stock actual: 10 unidades a $10.00 = $100
			// Entrada: 5 unidades a $16.00 = $80
			// Total esperado: 15 unidades a ($180 / 15) = $12.00
			const currStock = new Decimal(10);
			const currAvgCost = new Decimal(10);
			const entryQty = new Decimal(5);
			const entryCost = new Decimal(16);

			const avgCost = service.calculateAverageCost(currStock, currAvgCost, entryQty, entryCost);
			expect(avgCost.toNumber()).toBe(12);
		});

		it('debe asignar el costo de entrada cuando el stock inicial es 0', () => {
			const currStock = new Decimal(0);
			const currAvgCost = new Decimal(0);
			const entryQty = new Decimal(20);
			const entryCost = new Decimal(45.5);

			const avgCost = service.calculateAverageCost(currStock, currAvgCost, entryQty, entryCost);
			expect(avgCost.toNumber()).toBe(45.5);
		});

		it('debe mantener alta precisión decimal sin pérdidas por punto flotante binario', () => {
			// 100 unidades a 0.1 + 200 unidades a 0.2
			const currStock = new Decimal(100);
			const currAvgCost = new Decimal(0.1);
			const entryQty = new Decimal(200);
			const entryCost = new Decimal(0.2);

			const avgCost = service.calculateAverageCost(currStock, currAvgCost, entryQty, entryCost);
			// Total: (10 + 40) / 300 = 50 / 300 = 0.166666666666...
			expect(avgCost.toDecimalPlaces(4).toNumber()).toBe(0.1667);
		});
	});
});

describe('InventoryService - validación de impuestos y tax_units_per_unit', () => {
	const IVA_15 = {
		id: 1,
		code: 'IVA-15',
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
		verified: true,
		status: 'ACTIVO',
		deleted: false,
	};
	const ICE_A = {
		id: 2,
		code: 'ICE-3051',
		type: 'ICE',
		sri_tax_code: '3',
		sri_percentage_code: '3051',
		description: 'ICE Bebidas',
		percentage: 10,
		calculation_method: 'PERCENTAGE',
		unit_amount: 0,
		base_type: 'MONETARY',
		applies_to_vat_base: true,
		receives_prior_tax_base: false,
		calculation_order: 10,
		verified: false,
		status: 'ACTIVO',
		deleted: false,
	};
	const ICE_B = { ...ICE_A, id: 3, code: 'ICE-3092', sri_percentage_code: '3092' };
	const IRBPNR = {
		id: 4,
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
		verified: true,
		status: 'ACTIVO',
		deleted: false,
	};

	const makeService = (enabledTaxes = [IVA_15, ICE_A, ICE_B, IRBPNR]) => {
		const savedLinks: Array<{ fk: number; tax_id: number }> = [];
		const managerMock: any = {
			find: jest.fn().mockResolvedValue([]),
			findOne: jest.fn().mockImplementation((_entity: unknown, opts: { where?: { id?: number } }) => {
				return Promise.resolve({
					id: opts?.where?.id || 10,
					code: 'TEST-001',
					name: 'Producto Test',
					vat_tax_id: 1,
					vat_tax: IVA_15,
					tax_units_per_unit: 24,
					extra_tax_links: Array.from(new Set(savedLinks.map((l) => l.tax_id))).map((taxId) => ({
						tax_id: taxId,
						tax: enabledTaxes.find((t) => t.id === taxId),
					})),
					enabled: true,
					company: { id: 1 },
				});
			}),
			create: jest.fn((_entity: unknown, data: any) => ({ id: 10, ...data })),
			save: jest.fn((_entity: unknown, data: any) => {
				if (Array.isArray(data)) {
					data.forEach((d) => savedLinks.push({ fk: d.item_id ?? d.service_id ?? d.subcontract_id, tax_id: d.tax_id }));
				}
				return Promise.resolve({ id: 10, ...data });
			}),
			delete: jest.fn().mockResolvedValue({ affected: 0 }),
			query: jest.fn().mockResolvedValue([{ id: 10 }]),
		};

		const repoMock: any = {
			find: jest.fn().mockResolvedValue([]),
			findOne: managerMock.findOne,
			create: managerMock.create,
			save: managerMock.save,
		};

		const dataSourceMock: any = {
			transaction: jest.fn((cb: (m: any) => Promise<unknown>) => cb(managerMock)),
		};

		const taxServiceMock: any = {
			findEnabledByIds: jest.fn((ids: number[]) =>
				Promise.resolve(enabledTaxes.filter((t) => ids.includes(t.id))),
			),
		};

		const service = new InventoryService(
			repoMock,
			repoMock,
			repoMock,
			repoMock,
			repoMock,
			repoMock,
			repoMock,
			repoMock,
			dataSourceMock,
			taxServiceMock,
		);

		return { service, savedLinks };
	};

	it('rechaza creación de artículo, servicio y subcontrato sin vat_tax_id', async () => {
		const { service } = makeService();
		await expect(service.createItem({ name: 'Art 1' } as any, 1)).rejects.toThrow(BadRequestException);
		await expect(service.createService({ name: 'Srv 1' } as any, 1)).rejects.toThrow(BadRequestException);
		await expect(service.createSubcontract({ name: 'Sub 1' } as any, 1)).rejects.toThrow(
			BadRequestException,
		);
	});

	it('rechaza impuestos adicionales repetidos, de código SRI repetido o deshabilitados', async () => {
		const { service } = makeService([IVA_15, ICE_A, ICE_B]);

		// ID repetido
		await expect(
			service.createItem({ name: 'Art 1', vat_tax_id: 1, extra_tax_ids: [2, 2] }, 1),
		).rejects.toThrow(/repetidos/i);

		// Dos ICE (mismo sri_tax_code = '3')
		await expect(
			service.createService({ name: 'Srv 1', vat_tax_id: 1, extra_tax_ids: [2, 3] }, 1),
		).rejects.toThrow(/mismo código SRI/i);

		// Impuesto adicional deshabilitado / inexistente
		await expect(
			service.createSubcontract({ name: 'Sub 1', vat_tax_id: 1, extra_tax_ids: [999] }, 1),
		).rejects.toThrow(/no existe o está inactivo/i);
	});

	it('guarda vat_tax_id, tax_units_per_unit y sincroniza tabla relacional de adicionales', async () => {
		const { service, savedLinks } = makeService([IVA_15, ICE_A, IRBPNR]);

		const res = await service.createItem(
			{
				name: 'Caja 24 Botellas',
				vat_tax_id: 1,
				extra_tax_ids: [2, 4],
				tax_units_per_unit: 24,
			},
			1,
		);

		expect(res.vat_tax_id).toBe(1);
		expect(res.tax_units_per_unit).toBe(24);
		expect(savedLinks.map((l) => l.tax_id)).toEqual(expect.arrayContaining([2, 4]));
		expect(res.extra_taxes.map((t) => t.id)).toEqual([2, 4]);
	});
});

