import { IsEmail, IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class ForgotPasswordDto {
	@IsEmail({}, { message: 'Ingresa un correo electrónico válido.' })
	@IsNotEmpty({ message: 'El correo electrónico es obligatorio.' })
	email: string;
}

export class ResetPasswordDto {
	@IsString({ message: 'El token de recuperación es obligatorio.' })
	@IsNotEmpty({ message: 'El token de recuperación es obligatorio.' })
	token: string;

	@IsString({ message: 'La contraseña es obligatoria.' })
	@MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres.' })
	@MaxLength(128, { message: 'La contraseña no puede superar los 128 caracteres.' })
	password: string;
}
