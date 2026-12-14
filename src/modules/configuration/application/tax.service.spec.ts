import { TaxService } from './tax.service';

describe('TaxService', () => {
	const makeRepo = () => ({
		findOne: jest.fn(),
		find: jest.fn(),
		update: jest.fn().mockResolvedValue({ affected: 1 }),
		create: jest.fn((v) => ({ id: 10, ...v })),
		save: jest.fn(async (v) => v),
	});

	it('desmarca is_default únicamente dentro del mismo sri_tax_code al crear o actualizar', async () => {
		const repo = makeRepo();
		repo.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
		const service = new TaxService(repo as any);

		await service.create({
			code: 'IVA-15',
			type: 'IVA',
			sri_tax_code: '2',
			sri_percentage_code: '4',
			description: 'IVA 15%',
			percentage: 15,
			is_default: true,
		});

		expect(repo.update).toHaveBeenCalledWith(
			{ sri_tax_code: '2', deleted: false },
			{ is_default: false },
		);

		repo.update.mockClear();
		repo.findOne.mockResolvedValueOnce({
			id: 20,
			code: 'ICE-3051',
			type: 'ICE',
			sri_tax_code: '3',
			sri_percentage_code: '3051',
			description: 'ICE',
			percentage: 10,
			is_default: false,
		});

		await service.update(20, { is_default: true });

		expect(repo.update).toHaveBeenCalledWith(
			{ sri_tax_code: '3', deleted: false },
			{ is_default: false },
		);
	});

	it('getDefaultVatRate busca únicamente impuestos con sri_tax_code = 2', async () => {
		const repo = makeRepo();
		repo.findOne.mockResolvedValueOnce({ id: 1, sri_tax_code: '2', percentage: 15, is_default: true });
		const service = new TaxService(repo as any);

		const rate = await service.getDefaultVatRate();

		expect(rate).toBe(15);
		expect(repo.findOne).toHaveBeenCalledWith({
			where: { sri_tax_code: '2', is_default: true, status: 'ACTIVO', deleted: false },
			order: { id: 'ASC' },
		});
	});
});
