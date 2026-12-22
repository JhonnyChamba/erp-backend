import { BadRequestException } from '@nestjs/common';
import { ContactsService } from './contacts.service';
import { CustomerOrmEntity, ProviderOrmEntity, SellerOrmEntity } from '../infrastructure/persistence/contacts.orm-entity';

describe('ContactsService - categoría inactiva y cascada', () => {
	const COMPANY_ID = 10;

	const makeService = () => {
		const txManager = {
			save: jest.fn(async (_entityCls, entity) => entity),
			update: jest.fn(async () => ({ affected: 2 })),
		};
		const customerRepo = {
			findOne: jest.fn(),
			save: jest.fn(async (e) => e),
			create: jest.fn((e) => e),
			update: jest.fn(async () => ({ affected: 1 })),
		};
		const providerRepo = {
			findOne: jest.fn(),
			save: jest.fn(async (e) => e),
			create: jest.fn((e) => e),
			update: jest.fn(async () => ({ affected: 1 })),
		};
		const sellerRepo = {
			findOne: jest.fn(),
			save: jest.fn(async (e) => e),
			create: jest.fn((e) => e),
			update: jest.fn(async () => ({ affected: 1 })),
		};
		const categoryRepo = {
			findOne: jest.fn(),
			save: jest.fn(async (e) => e),
			create: jest.fn((e) => e),
			manager: {
				transaction: jest.fn(async (fn) => fn(txManager)),
			},
		};

		const service = new ContactsService(
			customerRepo as any,
			providerRepo as any,
			sellerRepo as any,
			categoryRepo as any,
		);

		return { service, txManager, customerRepo, providerRepo, sellerRepo, categoryRepo };
	};

	it('al inhabilitar una categoría con toggleCategoryStatus inactiva los clientes de esa categoría', async () => {
		const { service, categoryRepo, txManager } = makeService();
		categoryRepo.findOne.mockResolvedValue({
			id: 5,
			company_id: COMPANY_ID,
			code: 'CAT001',
			name: 'CLIENTES LOCALES',
			category_type: 'CLIENTE',
			status: true,
			deleted: false,
			created_at: new Date('2026-12-15T00:00:00Z'),
		});

		const result = await service.toggleCategoryStatus(5, COMPANY_ID);

		expect(result.status).toBe(false);
		expect(txManager.update).toHaveBeenCalledWith(
			CustomerOrmEntity,
			{ company_id: COMPANY_ID, category_id: 5, deleted: false, estado: 'activo' },
			{ estado: 'inactivo' },
		);
	});

	it('al inhabilitar categoría de proveedor o vendedor mediante updateCategory inactiva los registros asociados', async () => {
		const { service, categoryRepo, txManager } = makeService();
		categoryRepo.findOne.mockResolvedValueOnce({
			id: 6,
			company_id: COMPANY_ID,
			code: 'PRO001',
			name: 'PROVEEDORES LOCALES',
			category_type: 'PROVEEDOR',
			status: true,
			deleted: false,
			created_at: new Date('2026-12-15T00:00:00Z'),
		});

		await service.updateCategory(6, { status: false } as any, COMPANY_ID);
		expect(txManager.update).toHaveBeenCalledWith(
			ProviderOrmEntity,
			{ company_id: COMPANY_ID, category_id: 6, deleted: false, estado: 'activo' },
			{ estado: 'inactivo' },
		);

		categoryRepo.findOne.mockResolvedValueOnce({
			id: 7,
			company_id: COMPANY_ID,
			code: 'VEN001',
			name: 'VENDEDORES LOCALES',
			category_type: 'VENDEDOR',
			status: true,
			deleted: false,
			created_at: new Date('2026-12-15T00:00:00Z'),
		});

		await service.toggleCategoryStatus(7, COMPANY_ID);
		expect(txManager.update).toHaveBeenCalledWith(
			SellerOrmEntity,
			{ company_id: COMPANY_ID, category_id: 7, deleted: false, estado: 'activo' },
			{ estado: 'inactivo' },
		);
	});

	it('no permite activar (toggleStatus) un cliente cuya categoría está inactiva', async () => {
		const { service, customerRepo, categoryRepo } = makeService();
		customerRepo.findOne.mockResolvedValue({
			id: 11,
			company_id: COMPANY_ID,
			tipo_documento: '05',
			num_document: '1723064117',
			razon_social: 'CLIENTE PRUEBA',
			category_id: 5,
			estado: 'inactivo',
			deleted: false,
		});
		categoryRepo.findOne.mockResolvedValue({
			id: 5,
			company_id: COMPANY_ID,
			category_type: 'CLIENTE',
			status: false,
			deleted: false,
		});

		await expect(service.toggleStatus('customer', 11, COMPANY_ID)).rejects.toThrow(BadRequestException);
		expect(customerRepo.save).not.toHaveBeenCalled();
	});

	it('no permite activar por update mientras siga con categoría inactiva, pero sí al cambiar a categoría activa o rehabilitarla', async () => {
		const { service, customerRepo, categoryRepo } = makeService();
		const inactiveCustomer = {
			id: 11,
			company_id: COMPANY_ID,
			tipo_documento: '05',
			num_document: '1723064117',
			razon_social: 'CLIENTE PRUEBA',
			category_id: 5,
			estado: 'inactivo',
			deleted: false,
			created_at: new Date('2026-12-15T00:00:00Z'),
		};
		customerRepo.findOne.mockResolvedValue(inactiveCustomer);
		categoryRepo.findOne.mockResolvedValueOnce({
			id: 5,
			company_id: COMPANY_ID,
			category_type: 'CLIENTE',
			status: false,
			deleted: false,
		});

		await expect(
			service.update('customer', 11, { estado: 'activo' } as any, COMPANY_ID),
		).rejects.toThrow(BadRequestException);

		// Al cambiar a una categoría activa sí deja activarlo
		categoryRepo.findOne.mockResolvedValue({
			id: 8,
			company_id: COMPANY_ID,
			category_type: 'CLIENTE',
			status: true,
			deleted: false,
		});
		const updated = await service.update(
			'customer',
			11,
			{ category_id: 8, estado: 'activo' } as any,
			COMPANY_ID,
		);
		expect(updated.estado).toBe('activo');
		expect(updated.category_id).toBe(8);
	});

	it('no permite crear un contacto asignando una categoría inactiva', async () => {
		const { service, customerRepo, categoryRepo } = makeService();
		customerRepo.findOne.mockResolvedValue(null);
		categoryRepo.findOne.mockResolvedValue({
			id: 5,
			company_id: COMPANY_ID,
			category_type: 'CLIENTE',
			status: false,
			deleted: false,
		});

		await expect(
			service.create(
				'customer',
				{
					tipo_documento: '05',
					num_document: '1723064117',
					razon_social: 'NUEVO CLIENTE',
					category_id: 5,
				} as any,
				COMPANY_ID,
			),
		).rejects.toThrow(BadRequestException);
	});
});
