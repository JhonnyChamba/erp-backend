import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CompanyOrmEntity } from 'src/modules/company/infrastructure/persistence/company.orm-entity';
import { InvoiceOrmEntity } from 'src/modules/sales/infrastructure/persistence/invoice.orm-entity';
import { CreditNoteOrmEntity } from 'src/modules/sales/infrastructure/persistence/credit-note.orm-entity';
import { RetentionOrmEntity } from 'src/modules/sales/infrastructure/persistence/retention.orm-entity';
import { PurchaseLiquidationOrmEntity } from 'src/modules/sales/infrastructure/persistence/purchase-liquidation.orm-entity';
import { SriLogDocumentType } from 'src/modules/sales/infrastructure/persistence/sri-document-log.orm-entity';
import { decryptSecret } from 'src/common/crypto/secret-crypto';
import { MAIL_TRANSPORT } from './mail.transport';
import type { MailTransport, SmtpConfig } from './mail.transport';
import { buildVoucherEmailHtml } from './mail-template.util';
import { RidePdfInput, RidePdfService } from './ride-pdf.service';

const MAX_EMAIL_ATTEMPTS = 3;

export interface DispatchEmailResult {
	status: 'PENDING' | 'SENT' | 'FAILED' | 'SKIPPED';
	recipient: string | null;
	message: string;
}

interface NormalizedDocumentForMail {
	tableName: string;
	id: number;
	sriStatus: string;
	recipientEmail: string | null;
	recipientName: string;
	documentLabel: string;
	documentNumber: string;
	accessKey: string;
	signedXml: string | null;
	totalFormatted: string;
	rideInput: RidePdfInput;
}

@Injectable()
export class VoucherMailService {
	private readonly logger = new Logger(VoucherMailService.name);

	constructor(
		@Inject(MAIL_TRANSPORT)
		private readonly mailTransport: MailTransport,
		private readonly ridePdfService: RidePdfService,
		@InjectRepository(CompanyOrmEntity)
		private readonly companyRepo: Repository<CompanyOrmEntity>,
		@InjectRepository(InvoiceOrmEntity)
		private readonly invoiceRepo: Repository<InvoiceOrmEntity>,
		@InjectRepository(CreditNoteOrmEntity)
		private readonly creditNoteRepo: Repository<CreditNoteOrmEntity>,
		@InjectRepository(RetentionOrmEntity)
		private readonly retentionRepo: Repository<RetentionOrmEntity>,
		@InjectRepository(PurchaseLiquidationOrmEntity)
		private readonly liquidationRepo: Repository<PurchaseLiquidationOrmEntity>,
	) {}

	/** Dispara el envío en segundo plano sin bloquear la emisión del comprobante. */
	scheduleAutoEmail(
		documentType: SriLogDocumentType,
		documentId: number,
		companyId: number,
	): void {
		setImmediate(() => {
			void this.sendVoucherEmail(documentType, documentId, companyId, {
				isManualResend: false,
			}).catch((err) => {
				this.logger.warn(
					`Error en envío asíncrono (${documentType} #${documentId}): ${err?.message || err}`,
				);
			});
		});
	}

	async resendManual(
		documentType: SriLogDocumentType,
		documentId: number,
		companyId: number,
		recipientEmail?: string,
	): Promise<DispatchEmailResult> {
		return this.sendVoucherEmail(documentType, documentId, companyId, {
			recipientOverride: recipientEmail,
			isManualResend: true,
		});
	}

	async sendVoucherEmail(
		documentType: SriLogDocumentType,
		documentId: number,
		companyId: number,
		options: { recipientOverride?: string; isManualResend?: boolean } = {},
	): Promise<DispatchEmailResult> {
		const company = await this.companyRepo
			.createQueryBuilder('c')
			.addSelect(['c.smtp_password_enc'])
			.where('c.id = :companyId', { companyId })
			.getOne();
		if (!company) {
			throw new NotFoundException('Empresa no encontrada.');
		}

		if (!options.isManualResend && company.auto_send_email === false) {
			await this.updateEmailTracking(documentType, documentId, companyId, {
				email_status: 'SKIPPED',
				email_last_error: 'Envío automático desactivado en la empresa.',
				email_next_retry_at: null,
			});
			return {
				status: 'SKIPPED',
				recipient: null,
				message: 'Envío automático desactivado en la configuración de la empresa.',
			};
		}

		const docData = await this.loadDocument(documentType, documentId, companyId, company);
		if (docData.sriStatus !== 'AUTHORIZED') {
			throw new BadRequestException(
				'Solo se pueden enviar por correo comprobantes en estado AUTORIZADO.',
			);
		}

		const recipient = (options.recipientOverride ?? docData.recipientEmail ?? '').trim();
		if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
			const msg = 'El comprobante no tiene un correo electrónico de destinatario válido.';
			await this.updateEmailTracking(documentType, documentId, companyId, {
				email_status: options.isManualResend ? 'FAILED' : 'SKIPPED',
				email_recipient: recipient || null,
				email_last_error: msg,
				email_next_retry_at: null,
			});
			if (options.isManualResend) {
				throw new BadRequestException(msg);
			}
			return { status: 'SKIPPED', recipient: null, message: msg };
		}

		const currentAttempts = await this.getCurrentAttempts(docData.tableName, documentId, companyId);
		await this.updateEmailTracking(documentType, documentId, companyId, {
			email_status: 'PENDING',
			email_recipient: recipient,
			email_last_error: null,
		});

		try {
			const pdfBuffer = await this.ridePdfService.generatePdf(docData.rideInput);
			const html = buildVoucherEmailHtml({
				companyName: company.trade_name || company.business_name,
				logoUrl: company.logo_url,
				documentLabel: docData.documentLabel,
				documentNumber: docData.documentNumber,
				totalFormatted: docData.totalFormatted,
				buyerName: docData.recipientName,
				accessKey: docData.accessKey,
			});

			const attachments = [
				{
					filename: `${docData.documentNumber}.pdf`,
					content: pdfBuffer,
					contentType: 'application/pdf',
				},
			];
			if (docData.signedXml) {
				attachments.push({
					filename: `${docData.documentNumber}.xml`,
					content: Buffer.from(docData.signedXml, 'utf8'),
					contentType: 'application/xml',
				});
			}

			const smtpConfig = this.resolveCompanySmtp(company);
			const result = await this.mailTransport.sendMail({
				to: recipient,
				subject: `${docData.documentLabel} ${docData.documentNumber} - ${company.trade_name || company.business_name}`,
				html,
				attachments,
				smtpConfig,
			});

			if (result.skipped) {
				await this.updateEmailTracking(documentType, documentId, companyId, {
					email_status: 'SKIPPED',
					email_last_error: result.reason || 'SMTP no configurado',
					email_next_retry_at: null,
				});
				return {
					status: 'SKIPPED',
					recipient,
					message: result.reason || 'Envío omitido: SMTP no configurado.',
				};
			}

			await this.updateEmailTracking(documentType, documentId, companyId, {
				email_status: 'SENT',
				email_sent_at: new Date(),
				email_recipient: recipient,
				email_last_error: null,
				email_attempts: currentAttempts + 1,
				email_next_retry_at: null,
			});

			return {
				status: 'SENT',
				recipient,
				message: `Comprobante enviado correctamente a ${recipient}.`,
			};
		} catch (err: any) {
			const nextAttempts = currentAttempts + 1;
			const errorMsg = String(err?.message || err || 'Error desconocido al enviar correo').slice(0, 500);
			const exhausted = nextAttempts >= MAX_EMAIL_ATTEMPTS;
			// Espera creciente: 2 min, 4 min, 8 min
			const backoffMinutes = Math.pow(2, nextAttempts);
			const nextRetry = exhausted ? null : new Date(Date.now() + backoffMinutes * 60_000);

			await this.updateEmailTracking(documentType, documentId, companyId, {
				email_status: exhausted ? 'FAILED' : 'PENDING',
				email_recipient: recipient,
				email_last_error: errorMsg,
				email_attempts: nextAttempts,
				email_next_retry_at: nextRetry,
			});

			return {
				status: exhausted ? 'FAILED' : 'PENDING',
				recipient,
				message: errorMsg,
			};
		}
	}

	async processPendingEmailRetries(): Promise<number> {
		const targets: Array<{ type: SriLogDocumentType; table: string }> = [
			{ type: 'INVOICE', table: 'tab_invoice' },
			{ type: 'CREDIT_NOTE', table: 'tab_credit_note' },
			{ type: 'RETENTION', table: 'tab_retention' },
			{ type: 'PURCHASE_LIQUIDATION', table: 'tab_purchase_liquidation' },
		];

		let processed = 0;
		for (const target of targets) {
			const rows: Array<{ id: number; company_id: number; email_recipient: string | null }> =
				await this.companyRepo.manager.query(
					`SELECT id, company_id, email_recipient
					 FROM "${target.table}"
					 WHERE deleted = false
					   AND sri_status = 'AUTHORIZED'
					   AND email_status = 'PENDING'
					   AND email_attempts < $1
					   AND email_next_retry_at IS NOT NULL
					   AND email_next_retry_at <= NOW()
					 ORDER BY email_next_retry_at ASC
					 LIMIT 10`,
					[MAX_EMAIL_ATTEMPTS],
				);

			for (const row of rows) {
				await this.sendVoucherEmail(target.type, Number(row.id), Number(row.company_id), {
					recipientOverride: row.email_recipient || undefined,
					isManualResend: false,
				});
				processed++;
			}
		}
		return processed;
	}

	private resolveCompanySmtp(company: CompanyOrmEntity): SmtpConfig | null {
		const host = String(company.smtp_host || '').trim();
		if (!host) return null;
		let pass: string | undefined;
		if (company.smtp_password_enc) {
			try {
				pass = decryptSecret(company.smtp_password_enc);
			} catch {
				pass = undefined;
			}
		}
		return {
			host,
			port: Number(company.smtp_port || 587),
			secure: Boolean(company.smtp_secure),
			user: company.smtp_user || undefined,
			pass,
			fromName: company.smtp_from_name || company.trade_name || company.business_name,
			fromEmail: company.smtp_from_email || company.smtp_user || company.email || 'no-reply@deskounta.com',
		};
	}

	private async getCurrentAttempts(tableName: string, id: number, companyId: number): Promise<number> {
		const rows = await this.companyRepo.manager.query(
			`SELECT email_attempts FROM "${tableName}" WHERE id = $1 AND company_id = $2`,
			[id, companyId],
		);
		return Number(rows?.[0]?.email_attempts || 0);
	}

	private async updateEmailTracking(
		documentType: SriLogDocumentType,
		documentId: number,
		companyId: number,
		fields: {
			email_status?: string;
			email_sent_at?: Date | null;
			email_recipient?: string | null;
			email_last_error?: string | null;
			email_attempts?: number;
			email_next_retry_at?: Date | null;
		},
	): Promise<void> {
		const repoMap: Record<SriLogDocumentType, Repository<any>> = {
			INVOICE: this.invoiceRepo,
			CREDIT_NOTE: this.creditNoteRepo,
			RETENTION: this.retentionRepo,
			PURCHASE_LIQUIDATION: this.liquidationRepo,
		};
		await repoMap[documentType].update(
			{ id: documentId, company: { id: companyId } as any },
			fields,
		);
	}

	private async loadDocument(
		documentType: SriLogDocumentType,
		documentId: number,
		companyId: number,
		company: CompanyOrmEntity,
	): Promise<NormalizedDocumentForMail> {
		const baseCompany = {
			business_name: company.business_name,
			trade_name: company.trade_name,
			ruc: company.ruc,
			address_matriz: company.address_matriz,
			obligated_accounting: company.obligated_accounting,
			special_taxpayer: company.special_taxpayer,
		};

		if (documentType === 'INVOICE') {
			const inv = await this.invoiceRepo
				.createQueryBuilder('i')
				.leftJoinAndSelect('i.details', 'd')
				.leftJoinAndSelect('i.taxes', 't')
				.addSelect(['i.signed_xml'])
				.where('i.id = :id AND i.company_id = :companyId AND i.deleted = false', {
					id: documentId,
					companyId,
				})
				.getOne();
			if (!inv) throw new NotFoundException('Factura no encontrada.');
			const docNum = `${inv.establishment}-${inv.emission_point}-${inv.sequential}`;
			return {
				tableName: 'tab_invoice',
				id: inv.id,
				sriStatus: inv.sri_status,
				recipientEmail: inv.customer_email,
				recipientName: inv.customer_name,
				documentLabel: 'FACTURA',
				documentNumber: docNum,
				accessKey: inv.access_key || '',
				signedXml: inv.signed_xml,
				totalFormatted: `$${Number(inv.total || 0).toFixed(2)}`,
				rideInput: {
					documentLabel: 'FACTURA',
					documentNumber: docNum,
					accessKey: inv.access_key || '',
					authorizationNumber: inv.sri_authorization_number,
					authorizedAt: inv.sri_authorization_date,
					environment: company.sri_environment,
					issueDate: inv.issue_date,
					company: baseCompany,
					recipient: {
						name: inv.customer_name,
						idNumber: inv.customer_id_number,
						address: inv.customer_address,
						email: inv.customer_email,
					},
					details: (inv.details || []).map((d) => ({
						code: d.code || '',
						description: d.description,
						quantity: Number(d.quantity || 0),
						unitPrice: Number(d.unit_price || 0),
						discount: Number(d.discount || 0),
						subtotal: Number(d.subtotal || 0),
					})),
					taxes: (inv.taxes || []).map((t) => ({
						description: t.description,
						tax_base: Number(t.tax_base || 0),
						tax_value: Number(t.tax_value || 0),
						base_type: t.base_type,
					})),
					totalDiscount: Number(inv.discount_total || 0),
					total: Number(inv.total || 0),
				},
			};
		}

		if (documentType === 'CREDIT_NOTE') {
			const cn = await this.creditNoteRepo
				.createQueryBuilder('c')
				.leftJoinAndSelect('c.details', 'd')
				.addSelect(['c.signed_xml'])
				.where('c.id = :id AND c.company_id = :companyId AND c.deleted = false', {
					id: documentId,
					companyId,
				})
				.getOne();
			if (!cn) throw new NotFoundException('Nota de crédito no encontrada.');
			const docNum = `${cn.establishment}-${cn.emission_point}-${cn.sequential}`;
			return {
				tableName: 'tab_credit_note',
				id: cn.id,
				sriStatus: cn.sri_status,
				recipientEmail: cn.customer_email,
				recipientName: cn.customer_name,
				documentLabel: 'NOTA DE CRÉDITO',
				documentNumber: docNum,
				accessKey: cn.access_key || '',
				signedXml: cn.signed_xml,
				totalFormatted: `$${Number(cn.total || 0).toFixed(2)}`,
				rideInput: {
					documentLabel: 'NOTA DE CRÉDITO',
					documentNumber: docNum,
					accessKey: cn.access_key || '',
					authorizationNumber: cn.sri_authorization_number,
					authorizedAt: cn.sri_authorization_date,
					environment: company.sri_environment,
					issueDate: cn.issue_date,
					company: baseCompany,
					recipient: {
						name: cn.customer_name,
						idNumber: cn.customer_id_number,
						address: cn.customer_address,
						email: cn.customer_email,
					},
					details: (cn.details || []).map((d) => ({
						code: d.code || '',
						description: d.description,
						quantity: Number(d.quantity || 0),
						unitPrice: Number(d.unit_price || 0),
						discount: Number(d.discount || 0),
						subtotal: Number(d.subtotal || 0),
					})),
					taxes: [
						{ description: 'SUBTOTAL 0%', tax_base: Number(cn.subtotal_zero_tax || 0), tax_value: 0 },
						{ description: 'IVA', tax_base: Number(cn.subtotal_taxable || 0), tax_value: Number(cn.tax_total || 0) },
					],
					totalDiscount: Number(cn.discount_total || 0),
					total: Number(cn.total || 0),
				},
			};
		}

		if (documentType === 'RETENTION') {
			const ret = await this.retentionRepo
				.createQueryBuilder('r')
				.leftJoinAndSelect('r.details', 'd')
				.addSelect(['r.signed_xml'])
				.where('r.id = :id AND r.company_id = :companyId AND r.deleted = false', {
					id: documentId,
					companyId,
				})
				.getOne();
			if (!ret) throw new NotFoundException('Retención no encontrada.');
			const docNum = `${ret.establishment}-${ret.emission_point}-${ret.sequential}`;
			return {
				tableName: 'tab_retention',
				id: ret.id,
				sriStatus: ret.sri_status,
				recipientEmail: ret.subject_email,
				recipientName: ret.subject_name,
				documentLabel: 'COMPROBANTE DE RETENCIÓN',
				documentNumber: docNum,
				accessKey: ret.access_key || '',
				signedXml: ret.signed_xml,
				totalFormatted: `$${Number(ret.total_retained || 0).toFixed(2)}`,
				rideInput: {
					documentLabel: 'COMPROBANTE DE RETENCIÓN',
					documentNumber: docNum,
					accessKey: ret.access_key || '',
					authorizationNumber: ret.sri_authorization_number,
					authorizedAt: ret.sri_authorization_date,
					environment: company.sri_environment,
					issueDate: ret.issue_date,
					company: baseCompany,
					recipient: {
						name: ret.subject_name,
						idNumber: ret.subject_id_number,
						address: ret.subject_address,
						email: ret.subject_email,
					},
					details: (ret.details || []).map((d) => ({
						code: d.retention_code,
						description: `${d.description || d.tax_code} (${d.retention_percentage}%) - Doc. ${ret.support_doc_number}`,
						quantity: 1,
						unitPrice: Number(d.tax_base || 0),
						subtotal: Number(d.retained_value || 0),
					})),
					taxes: [],
					total: Number(ret.total_retained || 0),
				},
			};
		}

		const liq = await this.liquidationRepo
			.createQueryBuilder('l')
			.leftJoinAndSelect('l.details', 'd')
			.addSelect(['l.signed_xml'])
			.where('l.id = :id AND l.company_id = :companyId AND l.deleted = false', {
				id: documentId,
				companyId,
			})
			.getOne();
		if (!liq) throw new NotFoundException('Liquidación de compra no encontrada.');
		const docNum = `${liq.establishment}-${liq.emission_point}-${liq.sequential}`;
		return {
			tableName: 'tab_purchase_liquidation',
			id: liq.id,
			sriStatus: liq.sri_status,
			recipientEmail: liq.provider_email,
			recipientName: liq.provider_name,
			documentLabel: 'LIQUIDACIÓN DE COMPRA',
			documentNumber: docNum,
			accessKey: liq.access_key || '',
			signedXml: liq.signed_xml,
			totalFormatted: `$${Number(liq.total || 0).toFixed(2)}`,
			rideInput: {
				documentLabel: 'LIQUIDACIÓN DE COMPRA',
				documentNumber: docNum,
				accessKey: liq.access_key || '',
				authorizationNumber: liq.sri_authorization_number,
				authorizedAt: liq.sri_authorization_date,
				environment: company.sri_environment,
				issueDate: liq.issue_date,
				company: baseCompany,
				recipient: {
					name: liq.provider_name,
					idNumber: liq.provider_id_number,
					address: liq.provider_address,
					email: liq.provider_email,
				},
				details: (liq.details || []).map((d) => ({
					code: d.code || '',
					description: d.description,
					quantity: Number(d.quantity || 0),
					unitPrice: Number(d.unit_price || 0),
					discount: Number(d.discount || 0),
					subtotal: Number(d.subtotal || 0),
				})),
				taxes: [
					{ description: 'SUBTOTAL 0%', tax_base: Number(liq.subtotal_zero_tax || 0), tax_value: 0 },
					{ description: 'IVA', tax_base: Number(liq.subtotal_taxable || 0), tax_value: Number(liq.tax_total || 0) },
				],
				totalDiscount: Number(liq.discount_total || 0),
				total: Number(liq.total || 0),
			},
		};
	}
}
