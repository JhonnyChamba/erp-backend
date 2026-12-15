jest.mock('pdfkit', () => {
	return jest.fn().mockImplementation(() => {
		const handlers: Record<string, Function> = {};
		const doc: any = {
			y: 40,
			on: (ev: string, fn: Function) => {
				handlers[ev] = fn;
				return doc;
			},
			fontSize: () => doc,
			font: () => doc,
			text: () => doc,
			moveDown: () => doc,
			rect: () => doc,
			stroke: () => doc,
			moveTo: () => doc,
			lineTo: () => doc,
			addPage: () => doc,
			end: () => {
				handlers['data']?.(Buffer.from('%PDF-1.4 mock'));
				handlers['end']?.();
			},
		};
		return doc;
	});
});

import { buildVoucherEmailHtml, escapeHtml } from './mail-template.util';
import { RidePdfService } from './ride-pdf.service';
import { VoucherMailService } from './voucher-mail.service';
import type { MailTransport, SendMailOptions } from './mail.transport';

describe('MailTemplate & VoucherMailService', () => {
	it('escapa HTML malicioso en todos los datos de usuario de la plantilla', () => {
		expect(escapeHtml('<script>alert("xss")</script>')).toBe(
			'&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;',
		);
		const html = buildVoucherEmailHtml({
			companyName: 'Mi Empresa <S.A.>',
			logoUrl: 'javascript:alert(1)',
			documentLabel: 'FACTURA',
			documentNumber: '001-001-000000001',
			totalFormatted: '$115.00',
			buyerName: '<img src=x onerror=alert(1)>',
			accessKey: '1234567890',
		});
		expect(html).toContain('Mi Empresa &lt;S.A.&gt;');
		expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
		expect(html).not.toContain('javascript:alert(1)');
	});

	it('genera RIDE PDF y envía correo con PDF y XML adjuntos usando transporte simulado', async () => {
		const sentPayloads: SendMailOptions[] = [];
		const mockTransport: MailTransport = {
			sendMail: jest.fn(async (opts) => {
				sentPayloads.push(opts);
				return { sent: true };
			}),
		};

		const qbCompany: any = {
			addSelect: jest.fn().mockReturnThis(),
			where: jest.fn().mockReturnThis(),
			getOne: jest.fn().mockResolvedValue({
				id: 1,
				business_name: 'EMPRESA PRUEBA',
				trade_name: 'EMPRESA PRUEBA',
				ruc: '1790011223001',
				auto_send_email: true,
				sri_environment: '1',
			}),
		};
		const qbInvoice: any = {
			leftJoinAndSelect: jest.fn().mockReturnThis(),
			addSelect: jest.fn().mockReturnThis(),
			where: jest.fn().mockReturnThis(),
			getOne: jest.fn().mockResolvedValue({
				id: 10,
				sri_status: 'AUTHORIZED',
				customer_email: 'cliente@ejemplo.com',
				customer_name: 'Cliente Prueba',
				customer_id_number: '1725620247',
				establishment: '001',
				emission_point: '001',
				sequential: '000000001',
				access_key: '1412202601179001122300110010010000000011234567811',
				signed_xml: '<factura id="comprobante"/>',
				total: 115,
				discount_total: 0,
				issue_date: '2026-12-14',
				details: [{ code: 'P01', description: 'Producto 1', quantity: 1, unit_price: 100, discount: 0, subtotal: 100 }],
				taxes: [{ description: 'IVA 15%', tax_base: 100, tax_value: 15, base_type: 'MONETARY' }],
			}),
		};
		const invoiceRepo: any = {
			createQueryBuilder: jest.fn().mockReturnValue(qbInvoice),
			update: jest.fn().mockResolvedValue({ affected: 1 }),
		};
		const companyRepo: any = {
			createQueryBuilder: jest.fn().mockReturnValue(qbCompany),
			manager: { query: jest.fn().mockResolvedValue([{ email_attempts: 0 }]) },
		};
		const emptyRepo: any = { update: jest.fn() };

		const service = new VoucherMailService(
			mockTransport,
			new RidePdfService(),
			companyRepo,
			invoiceRepo,
			emptyRepo,
			emptyRepo,
			emptyRepo,
		);

		const res = await service.sendVoucherEmail('INVOICE', 10, 1);
		expect(res.status).toBe('SENT');
		expect(sentPayloads).toHaveLength(1);
		expect(sentPayloads[0].to).toBe('cliente@ejemplo.com');
		expect(sentPayloads[0].attachments?.map((a) => a.filename)).toEqual([
			'001-001-000000001.pdf',
			'001-001-000000001.xml',
		]);
		expect(invoiceRepo.update).toHaveBeenCalledWith(
			expect.objectContaining({ id: 10 }),
			expect.objectContaining({ email_status: 'SENT' }),
		);
	});

	it('omite envío automático si auto_send_email es false y programa reintentos con límite al fallar', async () => {
		const mockTransport: MailTransport = {
			sendMail: jest.fn().mockRejectedValue(new Error('SMTP timeout')),
		};

		const qbCompany: any = {
			addSelect: jest.fn().mockReturnThis(),
			where: jest.fn().mockReturnThis(),
			getOne: jest.fn().mockResolvedValue({
				id: 1,
				business_name: 'EMPRESA',
				ruc: '1790011223001',
				auto_send_email: false,
			}),
		};
		const invoiceRepo: any = { update: jest.fn().mockResolvedValue({ affected: 1 }) };
		const companyRepo: any = {
			createQueryBuilder: jest.fn().mockReturnValue(qbCompany),
			manager: { query: jest.fn().mockResolvedValue([{ email_attempts: 2 }]) },
		};
		const emptyRepo: any = { update: jest.fn() };

		const service = new VoucherMailService(
			mockTransport,
			new RidePdfService(),
			companyRepo,
			invoiceRepo,
			emptyRepo,
			emptyRepo,
			emptyRepo,
		);

		const skipped = await service.sendVoucherEmail('INVOICE', 10, 1, { isManualResend: false });
		expect(skipped.status).toBe('SKIPPED');

		// Ahora reenvío manual con 2 intentos previos -> intento #3 marca FAILED definitivo
		const qbInv: any = {
			leftJoinAndSelect: jest.fn().mockReturnThis(),
			addSelect: jest.fn().mockReturnThis(),
			where: jest.fn().mockReturnThis(),
			getOne: jest.fn().mockResolvedValue({
				id: 10,
				sri_status: 'AUTHORIZED',
				customer_email: 'cliente@ejemplo.com',
				customer_name: 'Cliente',
				customer_id_number: '1725620247',
				establishment: '001',
				emission_point: '001',
				sequential: '000000001',
				access_key: '123',
				total: 10,
				issue_date: '2026-12-14',
				details: [],
				taxes: [],
			}),
		};
		invoiceRepo.createQueryBuilder = jest.fn().mockReturnValue(qbInv);
		const failed = await service.resendManual('INVOICE', 10, 1, 'nuevo@ejemplo.com');
		expect(failed.status).toBe('FAILED');
		expect(invoiceRepo.update).toHaveBeenLastCalledWith(
			expect.objectContaining({ id: 10 }),
			expect.objectContaining({ email_status: 'FAILED', email_attempts: 3, email_next_retry_at: null }),
		);
	});
});
