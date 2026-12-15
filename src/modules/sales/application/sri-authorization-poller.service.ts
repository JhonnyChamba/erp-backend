import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { SriDocumentFlowService } from './sri-document-flow.service';
import { SriCommunicationError } from './sri-client';
import { SriDocumentLogService } from './sri-document-log.service';
import { SriLogDocumentType } from '../infrastructure/persistence/sri-document-log.orm-entity';
import { VoucherMailService } from 'src/modules/mail/voucher-mail.service';

interface PollTarget {
	type: SriLogDocumentType;
	table: string;
}

const POLL_TARGETS: PollTarget[] = [
	{ type: 'INVOICE', table: 'tab_invoice' },
	{ type: 'CREDIT_NOTE', table: 'tab_credit_note' },
	{ type: 'RETENTION', table: 'tab_retention' },
	{ type: 'PURCHASE_LIQUIDATION', table: 'tab_purchase_liquidation' },
];

@Injectable()
export class SriAuthorizationPollerService {
	private readonly logger = new Logger(SriAuthorizationPollerService.name);
	private isRunning = false;

	constructor(
		private readonly dataSource: DataSource,
		private readonly sriDocumentFlow: SriDocumentFlowService,
		private readonly sriLogService: SriDocumentLogService,
		private readonly voucherMailService: VoucherMailService,
	) {}

	@Cron('*/3 * * * *')
	async handleScheduledPoll(): Promise<void> {
		if (process.env.VERCEL) return;
		await this.pollPendingDocuments('CRON');
	}

	async pollPendingDocuments(source: 'CRON' | 'SYSTEM' = 'CRON'): Promise<{
		checked: number;
		authorized: number;
		emailsRetried: number;
	}> {
		if (this.isRunning) {
			return { checked: 0, authorized: 0, emailsRetried: 0 };
		}
		this.isRunning = true;

		const maxAttempts = Math.max(1, Number(process.env.SRI_MAX_RETRY_ATTEMPTS || 12));
		const maxHours = Math.max(1, Number(process.env.SRI_MAX_RETRY_HOURS || 48));
		let checked = 0;
		let authorized = 0;
		let emailsRetried = 0;

		try {
			for (const target of POLL_TARGETS) {
				const rows: Array<{
					id: number;
					company_id: number;
					access_key: string | null;
					signed_xml: string | null;
					sri_status: string;
					sri_retry_count: number;
				}> = await this.dataSource.transaction(async (manager) => {
					const selected = await manager.query(
						`SELECT id, company_id, access_key, signed_xml, sri_status, sri_retry_count
						 FROM "${target.table}"
						 WHERE deleted = false
						   AND sri_status IN ('IN_PROCESS', 'COMMUNICATION_ERROR')
						   AND access_key IS NOT NULL
						   AND sri_retry_count < $1
						   AND created_at >= NOW() - ($2 || ' hours')::interval
						 ORDER BY COALESCE(sri_last_checked_at, created_at) ASC
						 LIMIT 10
						 FOR UPDATE SKIP LOCKED`,
						[maxAttempts, String(maxHours)],
					);
					if (selected.length > 0) {
						const ids = selected.map((r: any) => Number(r.id));
						await manager.query(
							`UPDATE "${target.table}"
							 SET sri_last_checked_at = NOW(), sri_retry_count = sri_retry_count + 1
							 WHERE id = ANY($1)`,
							[ids],
						);
					}
					return selected;
				});

				for (const row of rows) {
					checked++;
					const docId = Number(row.id);
					const companyId = Number(row.company_id);
					const prevStatus = row.sri_status;

					try {
						const env = await this.sriDocumentFlow.getSriEnvironment(companyId);

						// Si falló la comunicación antes de recepción, reintentar recepción primero si hay XML firmado
						if (prevStatus === 'COMMUNICATION_ERROR' && row.signed_xml) {
							const reception = await this.sriDocumentFlow.sendReception(
								row.signed_xml,
								env,
								'Error reintentando recepción en el SRI',
							);
							if (
								reception.estado === 'DEVUELTA' &&
								!this.sriDocumentFlow.isAccessKeyAlreadyRegistered(reception)
							) {
								await this.updateDocState(target.table, docId, companyId, {
									sri_status: 'RETURNED',
									sri_messages: reception.mensajes || [],
									sri_response_xml: reception.rawXml || null,
								});
								await this.sriLogService.record({
									companyId,
									documentType: target.type,
									documentId: docId,
									previousStatus: prevStatus,
									newStatus: 'RETURNED',
									sriMessage: reception.mensajes?.[0]?.mensaje || 'Comprobante devuelto por el SRI.',
									source,
								});
								continue;
							}
						}

						const auth = await this.sriDocumentFlow.queryAuthorization(
							row.access_key!,
							env,
							'Error consultando autorización en el SRI',
						);

						if (auth.estado === 'AUTORIZADO') {
							authorized++;
							await this.updateDocState(target.table, docId, companyId, {
								status: 'AUTHORIZED',
								sri_status: 'AUTHORIZED',
								authorization_number: auth.numeroAutorizacion ?? row.access_key,
								authorized_at: auth.fechaAutorizacion ? new Date(auth.fechaAutorizacion) : new Date(),
								sri_messages: auth.mensajes || [],
								sri_response_xml: auth.rawXml || null,
							});
							await this.sriLogService.record({
								companyId,
								documentType: target.type,
								documentId: docId,
								previousStatus: prevStatus,
								newStatus: 'AUTHORIZED',
								sriMessage: 'Comprobante autorizado por el SRI.',
								source,
							});
							this.voucherMailService.scheduleAutoEmail(target.type, docId, companyId);
						} else if (auth.estado === 'NO AUTORIZADO') {
							await this.updateDocState(target.table, docId, companyId, {
								sri_status: 'NOT_AUTHORIZED',
								sri_messages: auth.mensajes || [],
								sri_response_xml: auth.rawXml || null,
							});
							await this.sriLogService.record({
								companyId,
								documentType: target.type,
								documentId: docId,
								previousStatus: prevStatus,
								newStatus: 'NOT_AUTHORIZED',
								sriMessage: auth.mensajes?.[0]?.mensaje || 'No autorizado por el SRI.',
								source,
							});
						} else {
							await this.updateDocState(target.table, docId, companyId, {
								sri_status: 'IN_PROCESS',
								sri_messages: auth.mensajes || [],
								sri_response_xml: auth.rawXml || null,
							});
						}
					} catch (err: any) {
						const msg = String(err?.message || err || 'Error de comunicación con el SRI');
						const nextStatus = err instanceof SriCommunicationError ? 'COMMUNICATION_ERROR' : prevStatus;
						await this.updateDocState(target.table, docId, companyId, {
							sri_status: nextStatus,
							sri_messages: [{ identificador: 'COM', mensaje: msg, tipo: 'ERROR' }],
						});
						await this.sriLogService.record({
							companyId,
							documentType: target.type,
							documentId: docId,
							previousStatus: prevStatus,
							newStatus: nextStatus,
							sriMessage: msg,
							source,
						});
					}
				}
			}

			emailsRetried = await this.voucherMailService.processPendingEmailRetries();
		} catch (err: any) {
			this.logger.warn(`Error en tarea programada SRI: ${err?.message || err}`);
		} finally {
			this.isRunning = false;
		}

		return { checked, authorized, emailsRetried };
	}

	private async updateDocState(
		table: string,
		id: number,
		companyId: number,
		fields: {
			status?: string;
			sri_status: string;
			authorization_number?: string | null;
			authorized_at?: Date | null;
			sri_messages?: any[];
			sri_response_xml?: string | null;
		},
	): Promise<void> {
		const sets: string[] = ['sri_status = $1', 'sri_last_checked_at = NOW()'];
		const params: any[] = [fields.sri_status];

		if (fields.status !== undefined) {
			params.push(fields.status);
			sets.push(`status = $${params.length}`);
		}
		if (fields.authorization_number !== undefined) {
			params.push(fields.authorization_number);
			sets.push(`authorization_number = $${params.length}`);
		}
		if (fields.authorized_at !== undefined) {
			params.push(fields.authorized_at);
			sets.push(`authorized_at = $${params.length}`);
		}
		if (fields.sri_messages !== undefined) {
			params.push(JSON.stringify(fields.sri_messages));
			sets.push(`sri_messages = $${params.length}::jsonb`);
		}
		if (fields.sri_response_xml !== undefined) {
			params.push(fields.sri_response_xml);
			sets.push(`sri_response_xml = $${params.length}`);
		}

		params.push(id, companyId);
		await this.dataSource.query(
			`UPDATE "${table}" SET ${sets.join(', ')} WHERE id = $${params.length - 1} AND company_id = $${params.length}`,
			params,
		);
	}
}
