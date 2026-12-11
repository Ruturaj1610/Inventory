import type { ShopInventory, ShopProductPricing } from './inventory';

export type ProductDataSource = 'manual' | 'open_food_facts';

export type ProductVerificationStatus = 'unverified' | 'confirmed';

/**
 * Shared catalog product record.
 * Represents one SKU/variant identified by barcode across all shops
 * (e.g., "Royal Challenge Whisky - 375 ml" is distinct from "180 ml").
 * Never stores shop-specific MRP, selling price, or stock quantity.
 */
export interface Product {
  id: string;
  barcode: string;
  name: string | null;
  brand: string | null;
  category: string | null;
  bottleSize: string | null;
  manufacturer: string | null;
  imageUrl: string | null;
  dataSource: ProductDataSource;
  verificationStatus: ProductVerificationStatus;
  createdAt: string;
  updatedAt: string;
}

/**
 * Validated input used when confirming an external match or creating/updating a product.
 */
export interface ProductInput {
  barcode: string;
  name: string;
  brand: string;
  category: string;
  bottleSize: string;
  manufacturer: string | null;
  imageUrl: string | null;
  dataSource: ProductDataSource;
}

export type ProductLookupResult =
  | {
      status: 'found_local';
      product: Product;
      pricing: ShopProductPricing | null;
      inventory: ShopInventory | null;
    }
  | {
      status: 'found_external';
      product: Product;
      isIncomplete: boolean;
    }
  | {
      status: 'not_found';
      barcode: string;
    }
  | {
      status: 'error';
      barcode: string;
      message: string;
      canRetry: boolean;
    };
