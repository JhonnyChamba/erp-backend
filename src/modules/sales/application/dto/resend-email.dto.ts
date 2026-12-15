import { IsEmail, IsOptional, MaxLength } from 'class-validator';

export class ResendEmailDto {
	@IsOptional()
	@IsEmail({}, { message: 'El correo electrónico del destinatario no es válido.' })
	@MaxLength(180)
	email?: string;
}
