import { Injectable } from '@nestjs/common';
import { ThrottlerException, ThrottlerGuard } from '@nestjs/throttler';

@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
	protected async getTracker(req: Record<string, any>): Promise<string> {
		const ip = req.ips?.length ? req.ips[0] : req.ip || 'unknown';
		const userId = req.user?.user_id;
		return userId ? `user:${userId}:ip:${ip}` : `ip:${ip}`;
	}

	protected async throwThrottlingException(): Promise<void> {
		throw new ThrottlerException(
			'Demasiadas peticiones seguidas. Por favor espera un momento antes de volver a intentarlo.',
		);
	}
}
