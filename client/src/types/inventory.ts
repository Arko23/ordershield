export type StockAdjustmentAction =
  | "RESTOCK"
  | "DEDUCT"
  | "LOCK"
  | "RELEASE"
  | "COMMIT";

export type ProductStatusFilter =
  | "all"
  | "active"
  | "inactive"
  | "low_stock"
  | "out_of_stock";

export type ProductSortOption =
  | "updated_desc"
  | "stock_asc"
  | "price_desc"
  | "sku_asc";

export interface ProductDTO {
  id: string;
  shopId: string;
  sku: string;
  name: string;
  variant: string;
  priceBdt: number;
  availableStock: number;
  reservedStock: number;
  totalStock: number;
  lowStockThreshold: number;
  isLowStock: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface InventorySummaryDTO {
  totalSkus: number;
  activeSkus: number;
  totalAvailableUnits: number;
  totalReservedUnits: number;
  lowStockCount: number;
  outOfStockCount: number;
}

export interface ProductListResponse {
  products: ProductDTO[];
  summary: InventorySummaryDTO;
}

export interface CreateProductPayload {
  sku: string;
  name: string;
  variant?: string;
  priceBdt: number;
  availableStock?: number;
  lowStockThreshold?: number;
}

export interface UpdateProductPayload {
  sku?: string;
  name?: string;
  variant?: string;
  priceBdt?: number;
  lowStockThreshold?: number;
  isActive?: boolean;
}

export interface AdjustStockPayload {
  action: StockAdjustmentAction;
  quantity: number;
  reason?: string;
}

export interface StockAdjustmentResponse {
  product: ProductDTO;
  previousStock: {
    availableStock: number;
    reservedStock: number;
  };
  action: StockAdjustmentAction;
  quantity: number;
  reason?: string | null;
}

export interface DeleteProductResponse {
  deletedId: string;
}
