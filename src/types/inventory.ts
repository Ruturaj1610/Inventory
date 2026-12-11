import type { Product } from './product';

/**
 * Domain models for shop-specific stock, pricing, stock history, and multi-shop sync.
 * Kept strictly separate from shared Product catalog records in src/types/product.ts.
 */

export interface Shop {
  id: string;
  name: string;
  licenseCode?: string;
  city: string;
  state: string;
  isActive: boolean;
}

/**
 * Shop-specific pricing record for a catalog product.
 * MRP and Selling Price belong to a shop's local record, never to the global Product.
 */
export interface ShopProductPricing {
  id: string;
  shopId: string;
  productId: string;
  mrpInr: number | null;
  sellingPriceInr: number | null;
  updatedAt: string;
}

export interface ShopProductPricingInput {
  mrpInr: number | null;
  sellingPriceInr: number | null;
}

/**
 * Shop-specific stock record for a catalog product.
 */
export interface ShopInventory {
  id: string;
  shopId: string;
  productId: string;
  availableQuantity: number;
  updatedAt: string;
}

export type StockMovementType = 'STOCK_IN' | 'STOCK_ADJUSTMENT' | 'SALE';

export interface StockMovement {
  id: string;
  shopId: string;
  productId: string;
  movementType: StockMovementType;
  quantity: number;
  previousQuantity: number;
  newQuantity: number;
  note: string | null;
  createdAt: string;
}

export interface StockInInput {
  shopId: string;
  productId: string;
  quantity: number;
  note?: string | null;
}

export interface StockInResult {
  inventory: ShopInventory;
  movement: StockMovement;
}

export interface SaleInput {
  shopId: string;
  productId: string;
  quantity?: number;
  note?: string | null;
}

export interface SaleResult {
  inventory: ShopInventory;
  movement: StockMovement;
}

export interface BillSaleItemInput {
  productId: string;
  quantity: number;
}

export interface BillSaleInput {
  shopId: string;
  items: BillSaleItemInput[];
  note?: string | null;
}

export interface BillSaleResult {
  updatedInventories: ShopInventory[];
  movements: StockMovement[];
  confirmedAt: string;
}

export type StockStatus = 'out_of_stock' | 'low_stock' | 'in_stock';

export type InventoryFilter = 'all' | 'in_stock' | 'low_stock' | 'out_of_stock';

export interface InventoryDashboardItem {
  product: Product;
  pricing: ShopProductPricing | null;
  inventory: ShopInventory | null;
  availableQuantity: number;
  stockStatus: StockStatus;
}

export interface InventorySummary {
  totalProducts: number;
  totalAvailableBottles: number;
  lowStockProducts: number;
}
