# Propuesta de Planes y Límites de Suscripción (Borrador — Sin Implementar)

## Objetivo
Permitir ofrecer **Facturación Electrónica Básica** y escalar a planes superiores sin mezclar lógica de cobro con el flujo de emisión del SRI.

## Estructura sugerida
1. **Plan Básico (Facturación Electrónica SRI)**
   - Módulos habilitados: Ventas (Facturas, Notas de Crédito, Puntos de Emisión), Contactos (Clientes), Inventario (Ítems/Servicios básicos), Configuración de empresa.
   - Límites sugeridos: 1 empresa, 1 sucursal, 1 punto de emisión, 2 usuarios, hasta 100 comprobantes/mes.
2. **Plan Profesional**
   - Agrega: Compras, Retenciones, Liquidaciones de Compra, múltiples sucursales/puntos de emisión, reportes avanzados.
   - Límites sugeridos: hasta 3 sucursales, 5 usuarios, 1.000 comprobantes/mes.
3. **Plan Empresarial**
   - Todos los módulos (RRHH, Inventario completo, Servicio Técnico, Citas, etc.) y comprobantes ilimitados.

## Implementación recomendada (cuando se priorice)
- Tabla `tab_subscription_plan` (`code`, `name`, `max_users`, `max_branches`, `max_monthly_vouchers`, `price_monthly`).
- Columna `plan_id`, `valid_from`, `valid_until` en `tab_company` (o `tab_company_subscription`).
- Guard/servicio de cuotas que valide límites al crear usuarios, sucursales o emitir comprobantes, mostrando aviso claro en frontend antes de llegar al tope.
