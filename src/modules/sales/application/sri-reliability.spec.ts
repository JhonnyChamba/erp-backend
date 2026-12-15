jest.mock('@nestjs/schedule', () => ({ Cron: () => () => undefined }));
jest.mock('pdfkit', () => jest.fn());

import { SriCommunicationError, isAlreadyRegisteredAccessKeyError } from './sri-client';
import { SriAuthorizationPollerService } from './sri-authorization-poller.service';

describe('SRI Reliability & Poller', () => {
	it('detecta error de clave de acceso ya registrada (código 43)', () => {
		expect(
			isAlreadyRegisteredAccessKeyError([
				{ identificador: '43', mensaje: 'CLAVE DE ACCESO REGISTRADA', tipo: 'ERROR' },
			]),
		).toBe(true);
		expect(
			isAlreadyRegisteredAccessKeyError([{ identificador: '70', mensaje: 'Otro error', tipo: 'ERROR' }]),
		).toBe(false);
	});

	it('la tarea programada consulta documentos IN_PROCESS con FOR UPDATE SKIP LOCKED y autoriza + dispara correo', async () => {
		const queries: string[] = [];
		const dataSource: any = {
			transaction: jest.fn(async (cb) => {
				const manager = {
					query: jest.fn(async (sql: string) => {
						queries.push(sql);
						if (sql.includes('tab_invoice') && sql.includes('FOR UPDATE SKIP LOCKED')) {
							return [
								{
									id: 55,
									company_id: 2,
									access_key: '1412202601179001122300110010010000000551234567811',
									signed_xml: '<xml/>',
									sri_status: 'IN_PROCESS',
									sri_retry_count: 0,
								},
							];
						}
						return [];
					}),
				};
				return cb(manager);
			}),
			query: jest.fn().mockResolvedValue([]),
		};

		const sriDocumentFlow: any = {
			getSriEnvironment: jest.fn().mockResolvedValue('1'),
			queryAuthorization: jest.fn().mockResolvedValue({
				estado: 'AUTORIZADO',
				numeroAutorizacion: '1412202601179001122300110010010000000551234567811',
				fechaAutorizacion: '2026-12-14T20:00:00-05:00',
				mensajes: [],
				rawXml: '<autorizacion/>',
			}),
			isAccessKeyAlreadyRegistered: jest.fn().mockReturnValue(false),
		};
		const sriLogService: any = { record: jest.fn().mockResolvedValue(undefined) };
		const voucherMailService: any = {
			scheduleAutoEmail: jest.fn(),
			processPendingEmailRetries: jest.fn().mockResolvedValue(0),
		};

		const poller = new SriAuthorizationPollerService(
			dataSource,
			sriDocumentFlow,
			sriLogService,
			voucherMailService,
		);

		const result = await poller.pollPendingDocuments('CRON');
		expect(result.checked).toBe(1);
		expect(result.authorized).toBe(1);
		expect(queries.some((q) => q.includes('FOR UPDATE SKIP LOCKED'))).toBe(true);
		expect(sriLogService.record).toHaveBeenCalledWith(
			expect.objectContaining({
				companyId: 2,
				documentType: 'INVOICE',
				documentId: 55,
				previousStatus: 'IN_PROCESS',
				newStatus: 'AUTHORIZED',
				source: 'CRON',
			}),
		);
		expect(voucherMailService.scheduleAutoEmail).toHaveBeenCalledWith('INVOICE', 55, 2);
	});

	it('marca COMMUNICATION_ERROR cuando falla la red al consultar en tarea programada', async () => {
		const updates: any[] = [];
		const dataSource: any = {
			transaction: jest.fn(async (cb) =>
				cb({
					query: jest.fn(async (sql: string) => {
						if (sql.includes('tab_credit_note') && sql.includes('FOR UPDATE SKIP LOCKED')) {
							return [
								{
									id: 77,
									company_id: 2,
									access_key: '1412202604179001122300110010010000000771234567811',
									signed_xml: null,
									sri_status: 'IN_PROCESS',
									sri_retry_count: 1,
								},
							];
						}
						return [];
					}),
				}),
			),
			query: jest.fn(async (sql: string, params: any[]) => {
				updates.push({ sql, params });
				return [];
			}),
		};

		const sriDocumentFlow: any = {
			getSriEnvironment: jest.fn().mockResolvedValue('1'),
			queryAuthorization: jest
				.fn()
				.mockRejectedValue(new SriCommunicationError('Timeout SRI', 'NETWORK_ERROR')),
		};
		const sriLogService: any = { record: jest.fn().mockResolvedValue(undefined) };
		const voucherMailService: any = {
			scheduleAutoEmail: jest.fn(),
			processPendingEmailRetries: jest.fn().mockResolvedValue(0),
		};

		const poller = new SriAuthorizationPollerService(
			dataSource,
			sriDocumentFlow,
			sriLogService,
			voucherMailService,
		);

		const res = await poller.pollPendingDocuments('CRON');
		expect(res.checked).toBe(1);
		expect(res.authorized).toBe(0);
		expect(updates[0].params[0]).toBe('COMMUNICATION_ERROR');
		expect(sriLogService.record).toHaveBeenCalledWith(
			expect.objectContaining({
				documentType: 'CREDIT_NOTE',
				documentId: 77,
				newStatus: 'COMMUNICATION_ERROR',
			}),
		);
	});
});
