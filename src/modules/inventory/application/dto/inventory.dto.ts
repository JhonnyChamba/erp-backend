import {
	ArrayMaxSize,
	ArrayMinSize,
	IsArray,
	IsBoolean,
	IsInt,
	IsNotEmpty,
	IsNumber,
	IsOptional,
	IsString,
	Min,
	ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateInventoryItemDto {
	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	companyId?: number;

	@IsString()
	@IsOptional()
	code?: string;

	@IsString()
	@IsOptional()
	sku?: string;

	@IsString()
	@IsNotEmpty()
	name: string;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	category_id?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	categoryId?: number;

	@IsString()
	@IsOptional()
	category?: string;

	@IsString()
	@IsOptional()
	unit_measure?: string;

	@IsString()
	@IsOptional()
	unit?: string;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	cost_price?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	costPrice?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	sale_price?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	salePrice?: number;

	@Type(() => Number)
	@IsInt()
	@IsOptional()
	vat_tax_id?: number | null;

	@Type(() => Number)
	@IsInt()
	@IsOptional()
	vatTaxId?: number | null;

	@IsArray()
	@Type(() => Number)
	@IsInt({ each: true })
	@IsOptional()
	extra_tax_ids?: number[];

	@IsArray()
	@Type(() => Number)
	@IsInt({ each: true })
	@IsOptional()
	extraTaxIds?: number[];

	@Type(() => Number)
	@IsNumber()
	@Min(0.0001)
	@IsOptional()
	tax_units_per_unit?: number;

	@Type(() => Number)
	@IsNumber()
	@Min(0.0001)
	@IsOptional()
	taxUnitsPerUnit?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	stock_current?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	stockCurrent?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	stock_min?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	stockMin?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	warehouse_id?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	warehouseId?: number;

	@IsString()
	@IsOptional()
	warehouse_location?: string;

	@IsString()
	@IsOptional()
	location?: string;

	@IsString()
	@IsOptional()
	description?: string;

	@IsBoolean()
	@IsOptional()
	enabled?: boolean;

	@IsBoolean()
	@IsOptional()
	status?: boolean;
}

export class BulkInventoryItemRowDto extends CreateInventoryItemDto {
	@IsString()
	@IsOptional()
	vat_tax?: string;
}

export class BulkCreateInventoryItemsDto {
	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	companyId?: number;

	@IsString()
	@IsOptional()
	fileName?: string;

	@IsString()
	@IsOptional()
	mimeType?: string;

	@IsString()
	@IsOptional()
	fileBase64?: string;

	@IsArray()
	@ArrayMinSize(1)
	@ArrayMaxSize(500)
	@ValidateNested({ each: true })
	@Type(() => BulkInventoryItemRowDto)
	items: BulkInventoryItemRowDto[];
}

export class UpdateInventoryItemDto {
	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	companyId?: number;

	@IsString()
	@IsOptional()
	code?: string;

	@IsString()
	@IsOptional()
	sku?: string;

	@IsString()
	@IsOptional()
	name?: string;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	category_id?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	categoryId?: number;

	@IsString()
	@IsOptional()
	category?: string;

	@IsString()
	@IsOptional()
	unit_measure?: string;

	@IsString()
	@IsOptional()
	unit?: string;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	cost_price?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	costPrice?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	sale_price?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	salePrice?: number;

	@Type(() => Number)
	@IsInt()
	@IsOptional()
	vat_tax_id?: number | null;

	@Type(() => Number)
	@IsInt()
	@IsOptional()
	vatTaxId?: number | null;

	@IsArray()
	@Type(() => Number)
	@IsInt({ each: true })
	@IsOptional()
	extra_tax_ids?: number[];

	@IsArray()
	@Type(() => Number)
	@IsInt({ each: true })
	@IsOptional()
	extraTaxIds?: number[];

	@Type(() => Number)
	@IsNumber()
	@Min(0.0001)
	@IsOptional()
	tax_units_per_unit?: number;

	@Type(() => Number)
	@IsNumber()
	@Min(0.0001)
	@IsOptional()
	taxUnitsPerUnit?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	stock_current?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	stockCurrent?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	stock_min?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	stockMin?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	warehouse_id?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	warehouseId?: number;

	@IsString()
	@IsOptional()
	warehouse_location?: string;

	@IsString()
	@IsOptional()
	location?: string;

	@IsString()
	@IsOptional()
	description?: string;

	@IsBoolean()
	@IsOptional()
	enabled?: boolean;

	@IsBoolean()
	@IsOptional()
	status?: boolean;
}

export class CreateInventoryServiceDto {
	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	companyId?: number;

	@IsString()
	@IsOptional()
	code?: string;

	@IsString()
	@IsNotEmpty()
	name: string;

	@IsString()
	@IsOptional()
	category?: string;

	@IsString()
	@IsOptional()
	billing_unit?: string;

	@IsString()
	@IsOptional()
	unit?: string;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	base_cost?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	costPrice?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	sale_price?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	salePrice?: number;

	@Type(() => Number)
	@IsInt()
	@IsOptional()
	vat_tax_id?: number | null;

	@Type(() => Number)
	@IsInt()
	@IsOptional()
	vatTaxId?: number | null;

	@IsArray()
	@Type(() => Number)
	@IsInt({ each: true })
	@IsOptional()
	extra_tax_ids?: number[];

	@IsArray()
	@Type(() => Number)
	@IsInt({ each: true })
	@IsOptional()
	extraTaxIds?: number[];

	@Type(() => Number)
	@IsNumber()
	@Min(0.0001)
	@IsOptional()
	tax_units_per_unit?: number;

	@Type(() => Number)
	@IsNumber()
	@Min(0.0001)
	@IsOptional()
	taxUnitsPerUnit?: number;

	@IsString()
	@IsOptional()
	estimated_duration?: string;

	@IsString()
	@IsOptional()
	estimatedDuration?: string;

	@IsString()
	@IsOptional()
	description?: string;

	@IsBoolean()
	@IsOptional()
	enabled?: boolean;

	@IsBoolean()
	@IsOptional()
	status?: boolean;
}

export class BulkInventoryServiceRowDto extends CreateInventoryServiceDto {
	@IsString()
	@IsOptional()
	vat_tax?: string;
}

export class BulkCreateInventoryServicesDto {
	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	companyId?: number;

	@IsString()
	@IsOptional()
	fileName?: string;

	@IsString()
	@IsOptional()
	mimeType?: string;

	@IsString()
	@IsOptional()
	fileBase64?: string;

	@IsArray()
	@ArrayMinSize(1)
	@ArrayMaxSize(500)
	@ValidateNested({ each: true })
	@Type(() => BulkInventoryServiceRowDto)
	services: BulkInventoryServiceRowDto[];
}

export class UpdateInventoryServiceDto {
	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	companyId?: number;

	@IsString()
	@IsOptional()
	code?: string;

	@IsString()
	@IsOptional()
	name?: string;

	@IsString()
	@IsOptional()
	category?: string;

	@IsString()
	@IsOptional()
	billing_unit?: string;

	@IsString()
	@IsOptional()
	unit?: string;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	base_cost?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	costPrice?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	sale_price?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	salePrice?: number;

	@Type(() => Number)
	@IsInt()
	@IsOptional()
	vat_tax_id?: number | null;

	@Type(() => Number)
	@IsInt()
	@IsOptional()
	vatTaxId?: number | null;

	@IsArray()
	@Type(() => Number)
	@IsInt({ each: true })
	@IsOptional()
	extra_tax_ids?: number[];

	@IsArray()
	@Type(() => Number)
	@IsInt({ each: true })
	@IsOptional()
	extraTaxIds?: number[];

	@Type(() => Number)
	@IsNumber()
	@Min(0.0001)
	@IsOptional()
	tax_units_per_unit?: number;

	@Type(() => Number)
	@IsNumber()
	@Min(0.0001)
	@IsOptional()
	taxUnitsPerUnit?: number;

	@IsString()
	@IsOptional()
	estimated_duration?: string;

	@IsString()
	@IsOptional()
	estimatedDuration?: string;

	@IsString()
	@IsOptional()
	description?: string;

	@IsBoolean()
	@IsOptional()
	enabled?: boolean;

	@IsBoolean()
	@IsOptional()
	status?: boolean;
}

export class CreateInventorySubcontractDto {
	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	companyId?: number;

	@IsString()
	@IsOptional()
	code?: string;

	@IsString()
	@IsNotEmpty()
	name: string;

	@IsString()
	@IsOptional()
	specialty_area?: string;

	@IsString()
	@IsOptional()
	specialty?: string;

	@IsString()
	@IsOptional()
	contractor_name?: string;

	@IsString()
	@IsOptional()
	contractorName?: string;

	@IsString()
	@IsOptional()
	contractor_ruc?: string;

	@IsString()
	@IsOptional()
	contractorTaxId?: string;

	@IsString()
	@IsOptional()
	unit_measure?: string;

	@IsString()
	@IsOptional()
	unit?: string;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	unit_cost?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	unitCost?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	suggested_price?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	suggestedPrice?: number;

	@Type(() => Number)
	@IsInt()
	@IsOptional()
	vat_tax_id?: number | null;

	@Type(() => Number)
	@IsInt()
	@IsOptional()
	vatTaxId?: number | null;

	@IsArray()
	@Type(() => Number)
	@IsInt({ each: true })
	@IsOptional()
	extra_tax_ids?: number[];

	@IsArray()
	@Type(() => Number)
	@IsInt({ each: true })
	@IsOptional()
	extraTaxIds?: number[];

	@Type(() => Number)
	@IsNumber()
	@Min(0.0001)
	@IsOptional()
	tax_units_per_unit?: number;

	@Type(() => Number)
	@IsNumber()
	@Min(0.0001)
	@IsOptional()
	taxUnitsPerUnit?: number;

	@IsBoolean()
	@IsOptional()
	includes_materials?: boolean;

	@IsBoolean()
	@IsOptional()
	includesMaterials?: boolean;

	@IsString()
	@IsOptional()
	description?: string;

	@IsBoolean()
	@IsOptional()
	enabled?: boolean;

	@IsBoolean()
	@IsOptional()
	status?: boolean;
}

export class BulkInventorySubcontractRowDto extends CreateInventorySubcontractDto {
	@IsString()
	@IsOptional()
	vat_tax?: string;
}

export class BulkCreateInventorySubcontractsDto {
	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	companyId?: number;

	@IsString()
	@IsOptional()
	fileName?: string;

	@IsString()
	@IsOptional()
	mimeType?: string;

	@IsString()
	@IsOptional()
	fileBase64?: string;

	@IsArray()
	@ArrayMinSize(1)
	@ArrayMaxSize(500)
	@ValidateNested({ each: true })
	@Type(() => BulkInventorySubcontractRowDto)
	subcontracts: BulkInventorySubcontractRowDto[];
}

export class UpdateInventorySubcontractDto {
	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	companyId?: number;

	@IsString()
	@IsOptional()
	code?: string;

	@IsString()
	@IsOptional()
	name?: string;

	@IsString()
	@IsOptional()
	specialty_area?: string;

	@IsString()
	@IsOptional()
	specialty?: string;

	@IsString()
	@IsOptional()
	contractor_name?: string;

	@IsString()
	@IsOptional()
	contractorName?: string;

	@IsString()
	@IsOptional()
	contractor_ruc?: string;

	@IsString()
	@IsOptional()
	contractorTaxId?: string;

	@IsString()
	@IsOptional()
	unit_measure?: string;

	@IsString()
	@IsOptional()
	unit?: string;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	unit_cost?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	unitCost?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	suggested_price?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	suggestedPrice?: number;

	@Type(() => Number)
	@IsInt()
	@IsOptional()
	vat_tax_id?: number | null;

	@Type(() => Number)
	@IsInt()
	@IsOptional()
	vatTaxId?: number | null;

	@IsArray()
	@Type(() => Number)
	@IsInt({ each: true })
	@IsOptional()
	extra_tax_ids?: number[];

	@IsArray()
	@Type(() => Number)
	@IsInt({ each: true })
	@IsOptional()
	extraTaxIds?: number[];

	@Type(() => Number)
	@IsNumber()
	@Min(0.0001)
	@IsOptional()
	tax_units_per_unit?: number;

	@Type(() => Number)
	@IsNumber()
	@Min(0.0001)
	@IsOptional()
	taxUnitsPerUnit?: number;

	@IsBoolean()
	@IsOptional()
	includes_materials?: boolean;

	@IsBoolean()
	@IsOptional()
	includesMaterials?: boolean;

	@IsString()
	@IsOptional()
	description?: string;

	@IsBoolean()
	@IsOptional()
	enabled?: boolean;

	@IsBoolean()
	@IsOptional()
	status?: boolean;
}

export class CreateInventoryCategoryDto {
	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	companyId?: number;

	@IsString()
	@IsOptional()
	code?: string;

	@IsString()
	@IsNotEmpty()
	name: string;

	@IsString()
	@IsOptional()
	category_type?: string;

	@IsString()
	@IsOptional()
	categoryType?: string;

	@IsString()
	@IsOptional()
	description?: string;

	@IsBoolean()
	@IsOptional()
	enabled?: boolean;

	@IsBoolean()
	@IsOptional()
	status?: boolean;

	@IsBoolean()
	@IsOptional()
	ind_active?: boolean;
}

export class BulkCreateInventoryCategoriesDto {
	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	companyId?: number;

	@IsString()
	@IsOptional()
	fileName?: string;

	@IsString()
	@IsOptional()
	mimeType?: string;

	@IsString()
	@IsOptional()
	fileBase64?: string;

	@IsArray()
	@ArrayMinSize(1)
	@ArrayMaxSize(500)
	@ValidateNested({ each: true })
	@Type(() => CreateInventoryCategoryDto)
	categories: CreateInventoryCategoryDto[];
}

export class UpdateInventoryCategoryDto {
	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	companyId?: number;

	@IsString()
	@IsOptional()
	code?: string;

	@IsString()
	@IsOptional()
	name?: string;

	@IsString()
	@IsOptional()
	category_type?: string;

	@IsString()
	@IsOptional()
	categoryType?: string;

	@IsString()
	@IsOptional()
	description?: string;

	@IsBoolean()
	@IsOptional()
	enabled?: boolean;

	@IsBoolean()
	@IsOptional()
	status?: boolean;

	@IsBoolean()
	@IsOptional()
	ind_active?: boolean;
}

export class CreateInventoryWarehouseDto {
	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	companyId?: number;

	@IsString()
	@IsOptional()
	code?: string;

	@IsString()
	@IsNotEmpty()
	name: string;

	@IsString()
	@IsOptional()
	address?: string;

	@IsString()
	@IsOptional()
	responsible?: string;

	@IsString()
	@IsOptional()
	phone?: string;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	branch_id?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	branchId?: number;

	@IsBoolean()
	@IsOptional()
	is_default?: boolean;

	@IsBoolean()
	@IsOptional()
	isDefault?: boolean;

	@IsBoolean()
	@IsOptional()
	enabled?: boolean;

	@IsBoolean()
	@IsOptional()
	status?: boolean;

	@IsBoolean()
	@IsOptional()
	ind_active?: boolean;
}

export class BulkCreateInventoryWarehousesDto {
	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	companyId?: number;

	@IsString()
	@IsOptional()
	fileName?: string;

	@IsString()
	@IsOptional()
	mimeType?: string;

	@IsString()
	@IsOptional()
	fileBase64?: string;

	@IsArray()
	@ArrayMinSize(1)
	@ArrayMaxSize(500)
	@ValidateNested({ each: true })
	@Type(() => CreateInventoryWarehouseDto)
	warehouses: CreateInventoryWarehouseDto[];
}

export class UpdateInventoryWarehouseDto {
	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	companyId?: number;

	@IsString()
	@IsOptional()
	code?: string;

	@IsString()
	@IsOptional()
	name?: string;

	@IsString()
	@IsOptional()
	address?: string;

	@IsString()
	@IsOptional()
	responsible?: string;

	@IsString()
	@IsOptional()
	phone?: string;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	branch_id?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	branchId?: number;

	@IsBoolean()
	@IsOptional()
	is_default?: boolean;

	@IsBoolean()
	@IsOptional()
	isDefault?: boolean;

	@IsBoolean()
	@IsOptional()
	enabled?: boolean;

	@IsBoolean()
	@IsOptional()
	status?: boolean;

	@IsBoolean()
	@IsOptional()
	ind_active?: boolean;
}

/**
 * ============================================================================
 * DTOs PARA EL CATÁLOGO ÚNICO DE CONCEPTOS (PRODUCT, SERVICE, LABOR)
 * ============================================================================
 */
export class CreateUnifiedItemDto {
	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	companyId?: number;

	@IsString()
	@IsOptional()
	code?: string;

	@IsString()
	@IsOptional()
	sku?: string;

	@IsString()
	@IsNotEmpty({ message: 'El nombre del concepto es obligatorio' })
	name: string;

	@IsString()
	@IsOptional()
	description?: string;

	// 'PRODUCT' | 'SERVICE' | 'LABOR'
	@IsString()
	@IsNotEmpty({ message: 'El tipo de concepto (PRODUCT / SERVICE / LABOR) es obligatorio' })
	item_type: string;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	product_category_id?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	productCategoryId?: number;

	@IsString()
	@IsOptional()
	category_name?: string;

	@IsString()
	@IsOptional()
	unit_measure?: string;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	sale_price?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	purchase_price?: number;

	@Type(() => Number)
	@IsInt()
	@IsOptional()
	vat_tax_id?: number | null;

	@IsArray()
	@Type(() => Number)
	@IsInt({ each: true })
	@IsOptional()
	extra_tax_ids?: number[];

	@Type(() => Number)
	@IsNumber()
	@Min(0.0001)
	@IsOptional()
	tax_units_per_unit?: number;

	@IsBoolean()
	@IsOptional()
	ind_active?: boolean;

	// Opcional para stock inicial si es PRODUCT
	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	warehouse_id?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	initial_stock?: number;
}

export class UpdateUnifiedItemDto {
	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	companyId?: number;

	@IsString()
	@IsOptional()
	code?: string;

	@IsString()
	@IsOptional()
	sku?: string;

	@IsString()
	@IsOptional()
	name?: string;

	@IsString()
	@IsOptional()
	description?: string;

	@IsString()
	@IsOptional()
	item_type?: string;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	product_category_id?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	productCategoryId?: number;

	@IsString()
	@IsOptional()
	category_name?: string;

	@IsString()
	@IsOptional()
	unit_measure?: string;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	sale_price?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	purchase_price?: number;

	@Type(() => Number)
	@IsInt()
	@IsOptional()
	vat_tax_id?: number | null;

	@IsArray()
	@Type(() => Number)
	@IsInt({ each: true })
	@IsOptional()
	extra_tax_ids?: number[];

	@Type(() => Number)
	@IsNumber()
	@Min(0.0001)
	@IsOptional()
	tax_units_per_unit?: number;

	@IsBoolean()
	@IsOptional()
	ind_active?: boolean;
}

export class CreateInventoryMovementDto {
	@Type(() => Number)
	@IsNumber()
	companyId: number;

	@Type(() => Number)
	@IsNumber()
	warehouseId: number;

	@Type(() => Number)
	@IsNumber()
	productId: number;

	@IsString()
	movement_type: 'IN' | 'OUT';

	@IsString()
	movement_reason:
		| 'OPENING'
		| 'PURCHASE'
		| 'SALE'
		| 'CUSTOMER_RETURN'
		| 'SUPPLIER_RETURN'
		| 'ADJUSTMENT'
		| 'TRANSFER'
		| 'REVERSAL';

	@Type(() => Number)
	@IsNumber()
	quantity: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	unit_cost?: number;

	@IsString()
	@IsOptional()
	collection_origin_id?: string;

	@IsString()
	@IsOptional()
	collection_origin_name?: string;

	@IsString()
	@IsOptional()
	collection_origin_document?: string;

	@IsString()
	@IsOptional()
	movement_group_id?: string;

	@IsString()
	@IsOptional()
	idempotency_key?: string;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	reversal_of_movement_id?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	created_user_id?: number;
}

export class CreateInventoryAdjustmentDto {
	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	companyId?: number;

	@Type(() => Number)
	@IsNumber()
	warehouse_id: number;

	@Type(() => Number)
	@IsNumber()
	product_id: number;

	@Type(() => Number)
	@IsNumber()
	new_stock: number;

	@IsString()
	@IsNotEmpty({ message: 'El motivo del ajuste es obligatorio' })
	reason: string;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	unit_cost?: number;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	created_user_id?: number;
}

export class CreateInventoryTransferDto {
	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	companyId?: number;

	@Type(() => Number)
	@IsNumber()
	from_warehouse_id: number;

	@Type(() => Number)
	@IsNumber()
	to_warehouse_id: number;

	@Type(() => Number)
	@IsNumber()
	product_id: number;

	@Type(() => Number)
	@IsNumber()
	quantity: number;

	@IsString()
	@IsOptional()
	notes?: string;

	@Type(() => Number)
	@IsNumber()
	@IsOptional()
	created_user_id?: number;
}
