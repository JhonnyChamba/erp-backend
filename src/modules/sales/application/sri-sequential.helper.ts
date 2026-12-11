import { EntityManager, ObjectLiteral } from 'typeorm';

export interface ReserveSequentialParams<T extends ObjectLiteral> {
	companyId: number;
	branchId: number;
	establishment: string;
	emissionPoint: string;
	documentType: string;
	entityClass: new () => T;
}

export interface CommitSequentialParams {
	companyId: number;
	branchId: number;
	emissionPoint: string;
	documentType: string;
	sequential: string;
}

/**
 * Reserva el siguiente secuencial de 9 dígitos dentro de la transacción activa:
 * bloquea la fila de `tab_emission_point_sequence` con `FOR UPDATE OF s` y
 * compara contra el último secuencial persistido en la tabla del comprobante.
 */
export async function reserveNextCorrelativeSequential<T extends ObjectLiteral>(
	manager: EntityManager,
	params: ReserveSequentialParams<T>,
): Promise<string> {
	let currentCorrelative = 0;

	const seqRow = await manager.query(
		`
		SELECT s.id, s.correlative
		FROM tab_emission_point_sequence s
		JOIN tab_emission_point p ON p.id = s.emission_point_id
		WHERE p.company_id = $1
		  AND p.branch_id = $2
		  AND p.serie = $3
		  AND s.document_type = $4
		LIMIT 1 FOR UPDATE OF s;
	`,
		[params.companyId, params.branchId, params.emissionPoint, params.documentType],
	);

	if (seqRow && seqRow.length > 0) {
		currentCorrelative = Number(seqRow[0].correlative || 0);
	}

	const last = await manager.getRepository(params.entityClass).findOne({
		where: {
			company: { id: params.companyId },
			establishment: params.establishment,
			emission_point: params.emissionPoint,
		} as any,
		order: { id: 'DESC' } as any,
		select: ['id', 'sequential'] as any,
	});

	let lastNum = 0;
	const lastSeq = (last as any)?.sequential;
	if (lastSeq) {
		const parsed = parseInt(lastSeq, 10);
		if (!isNaN(parsed)) lastNum = parsed;
	}

	const nextNum = Math.max(currentCorrelative, lastNum) + 1;
	return String(nextNum).padStart(9, '0');
}

/**
 * Actualiza el correlativo de `tab_emission_point_sequence` dentro de la misma transacción
 * solo si el nuevo secuencial es mayor al actual.
 */
export async function commitCorrelativeSequential(
	manager: EntityManager,
	params: CommitSequentialParams,
): Promise<void> {
	const numericSeq = parseInt(params.sequential, 10);
	if (isNaN(numericSeq)) return;

	await manager.query(
		`
		UPDATE tab_emission_point_sequence s
		SET correlative = $1, updated_at = NOW()
		FROM tab_emission_point p
		WHERE s.emission_point_id = p.id
		  AND p.company_id = $2
		  AND p.branch_id = $3
		  AND p.serie = $4
		  AND s.document_type = $5
		  AND s.correlative < $1;
	`,
		[numericSeq, params.companyId, params.branchId, params.emissionPoint, params.documentType],
	);
}
