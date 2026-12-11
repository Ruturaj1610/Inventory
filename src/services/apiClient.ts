import type {
  ShopInventory,
  ShopProductPricing,
  ShopProductPricingInput,
  StockMovementType,
} from '../types/inventory';
import type { Product } from '../types/product';

/**
 * Configuration for future backend API connectivity.
 * Values must be injected at runtime (e.g. authenticated session / env config),
 * never hardcoded with shop secrets or credentials.
 */
export interface ApiClientConfig {
  baseUrl: string;
  getAuthToken?: () => Promise<string | null>;
}

/**
 * Contract for future centralized multi-shop inventory endpoints.
 * Left unimplemented while local SQLite repositories handle prototype storage.
 */
export interface InventoryApiClient {
  findProductByBarcode(barcode: string): Promise<Product | null>;
  upsertShopPricing(params: {
    shopId: string;
    productId: string;
    pricing: ShopProductPricingInput;
  }): Promise<ShopProductPricing>;
  recordStockMovement(params: {
    shopId: string;
    productId: string;
    quantity: number;
    movementType: StockMovementType;
    note?: string | null;
  }): Promise<ShopInventory>;
}

export function createApiClientPlaceholder(
  config: ApiClientConfig
): InventoryApiClient {
  return {
    async findProductByBarcode(): Promise<Product | null> {
      throw new Error(
        `Centralized product API is not enabled yet (configured baseUrl: ${config.baseUrl || 'unset'}).`
      );
    },
    async upsertShopPricing(): Promise<ShopProductPricing> {
      throw new Error('Centralized shop pricing API is not enabled yet.');
    },
    async recordStockMovement(): Promise<ShopInventory> {
      throw new Error('Centralized stock sync API is not enabled yet.');
    },
  };
}
