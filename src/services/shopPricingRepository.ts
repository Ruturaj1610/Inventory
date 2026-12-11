import type { SQLiteDatabase } from 'expo-sqlite';

import { getLocalDatabase } from './localDatabase';
import { ProductValidationError } from './productRepository';
import type {
  ShopProductPricing,
  ShopProductPricingInput,
} from '../types/inventory';

/**
 * Storage-agnostic interface for shop-specific MRP and selling price records.
 * Keeps pricing tied to (shopId, productId) and separate from shared Product
 * records and shop stock quantities.
 */
export interface ShopPricingRepository {
  getByShopAndProduct(
    shopId: string,
    productId: string
  ): Promise<ShopProductPricing | null>;
  upsertPricing(
    shopId: string,
    productId: string,
    input: ShopProductPricingInput
  ): Promise<ShopProductPricing>;
}

interface ShopPricingRow {
  id: string;
  shop_id: string;
  product_id: string;
  mrp_inr: number | null;
  selling_price_inr: number | null;
  updated_at: string;
}

function generateShopPricingId(): string {
  const randomSuffix = Math.random().toString(36).slice(2, 10);
  return `prc_${Date.now().toString(36)}_${randomSuffix}`;
}

function validateOptionalPrice(
  value: number | null,
  fieldLabel: string
): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new ProductValidationError(
      `${fieldLabel} must be a valid amount greater than 0.`
    );
  }
  return Math.round(value * 100) / 100;
}

function mapRowToPricing(row: ShopPricingRow): ShopProductPricing {
  return {
    id: row.id,
    shopId: row.shop_id,
    productId: row.product_id,
    mrpInr: row.mrp_inr ?? null,
    sellingPriceInr: row.selling_price_inr ?? null,
    updatedAt: row.updated_at,
  };
}

export function createSqliteShopPricingRepository(
  getDb: () => Promise<SQLiteDatabase> = getLocalDatabase
): ShopPricingRepository {
  return {
    async getByShopAndProduct(
      shopId: string,
      productId: string
    ): Promise<ShopProductPricing | null> {
      const normalizedShopId = shopId.trim();
      const normalizedProductId = productId.trim();
      if (!normalizedShopId || !normalizedProductId) {
        return null;
      }

      const db = await getDb();
      const row = await db.getFirstAsync<ShopPricingRow>(
        `SELECT id, shop_id, product_id, mrp_inr, selling_price_inr, updated_at
         FROM shop_pricing
         WHERE shop_id = ? AND product_id = ?
         LIMIT 1`,
        [normalizedShopId, normalizedProductId]
      );

      return row ? mapRowToPricing(row) : null;
    },

    async upsertPricing(
      shopId: string,
      productId: string,
      input: ShopProductPricingInput
    ): Promise<ShopProductPricing> {
      const normalizedShopId = shopId.trim();
      const normalizedProductId = productId.trim();
      if (!normalizedShopId) {
        throw new ProductValidationError('Shop ID is required for pricing.');
      }
      if (!normalizedProductId) {
        throw new ProductValidationError('Product ID is required for pricing.');
      }

      const mrpInr = validateOptionalPrice(input.mrpInr, 'MRP');
      const sellingPriceInr = validateOptionalPrice(
        input.sellingPriceInr,
        'Selling price'
      );
      const now = new Date().toISOString();

      const db = await getDb();
      const existing = await this.getByShopAndProduct(
        normalizedShopId,
        normalizedProductId
      );

      if (existing) {
        await db.runAsync(
          `UPDATE shop_pricing
           SET mrp_inr = ?,
               selling_price_inr = ?,
               updated_at = ?
           WHERE shop_id = ? AND product_id = ?`,
          [mrpInr, sellingPriceInr, now, normalizedShopId, normalizedProductId]
        );

        return {
          ...existing,
          mrpInr,
          sellingPriceInr,
          updatedAt: now,
        };
      }

      const id = generateShopPricingId();
      await db.runAsync(
        `INSERT INTO shop_pricing (
          id, shop_id, product_id, mrp_inr, selling_price_inr, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?)`,
        [id, normalizedShopId, normalizedProductId, mrpInr, sellingPriceInr, now]
      );

      return {
        id,
        shopId: normalizedShopId,
        productId: normalizedProductId,
        mrpInr,
        sellingPriceInr,
        updatedAt: now,
      };
    },
  };
}
