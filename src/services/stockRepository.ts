import type { SQLiteDatabase } from 'expo-sqlite';

import { getLocalDatabase } from './localDatabase';
import { ProductValidationError } from './productRepository';
import type {
  BillSaleInput,
  BillSaleResult,
  SaleInput,
  SaleResult,
  ShopInventory,
  ShopProductPricing,
  StockInInput,
  StockInResult,
  StockMovement,
  StockMovementType,
} from '../types/inventory';

export class InsufficientStockError extends Error {
  readonly availableQuantity: number;
  readonly requestedQuantity: number;

  constructor(availableQuantity: number, requestedQuantity: number) {
    super(
      availableQuantity <= 0
        ? 'This product is out of stock.'
        : `Only ${availableQuantity} bottle(s) available in stock.`
    );
    this.name = 'InsufficientStockError';
    this.availableQuantity = availableQuantity;
    this.requestedQuantity = requestedQuantity;
  }
}
import type {
  Product,
  ProductDataSource,
  ProductVerificationStatus,
} from '../types/product';

export interface ShopInventoryJoinedRow {
  product: Product;
  pricing: ShopProductPricing | null;
  inventory: ShopInventory | null;
  availableQuantity: number;
}

/**
 * Storage-agnostic interface for shop-level stock quantities and stock history.
 */
export interface StockRepository {
  getInventoryByShopAndProduct(
    shopId: string,
    productId: string
  ): Promise<ShopInventory | null>;
  listShopInventory(shopId: string): Promise<ShopInventoryJoinedRow[]>;
  getMovementsByShopAndProduct(
    shopId: string,
    productId: string,
    limit?: number
  ): Promise<StockMovement[]>;
  recordStockIn(input: StockInInput): Promise<StockInResult>;
  recordSale(input: SaleInput): Promise<SaleResult>;
  recordBillSale(input: BillSaleInput): Promise<BillSaleResult>;
}

interface ShopInventoryRow {
  id: string;
  shop_id: string;
  product_id: string;
  available_quantity: number;
  updated_at: string;
}

interface StockMovementRow {
  id: string;
  shop_id: string;
  product_id: string;
  movement_type: string;
  quantity: number;
  previous_quantity: number;
  new_quantity: number;
  note: string | null;
  created_at: string;
}

interface JoinedInventoryQueryRow {
  p_id: string;
  p_barcode: string;
  p_name: string | null;
  p_brand: string | null;
  p_category: string | null;
  p_bottle_size: string | null;
  p_manufacturer: string | null;
  p_image_url: string | null;
  p_data_source: string;
  p_verification_status: string;
  p_created_at: string;
  p_updated_at: string;
  si_id: string | null;
  si_shop_id: string | null;
  si_available_quantity: number | null;
  si_updated_at: string | null;
  sp_id: string | null;
  sp_shop_id: string | null;
  sp_mrp_inr: number | null;
  sp_selling_price_inr: number | null;
  sp_updated_at: string | null;
}

function generateId(prefix: string): string {
  const randomSuffix = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${randomSuffix}`;
}

function normalizeOptionalNote(note: string | null | undefined): string | null {
  if (!note) {
    return null;
  }
  const trimmed = note.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function mapRowToInventory(row: ShopInventoryRow): ShopInventory {
  return {
    id: row.id,
    shopId: row.shop_id,
    productId: row.product_id,
    availableQuantity: row.available_quantity,
    updatedAt: row.updated_at,
  };
}

function mapRowToMovement(row: StockMovementRow): StockMovement {
  let movementType: StockMovementType = 'STOCK_IN';
  if (row.movement_type === 'SALE') {
    movementType = 'SALE';
  } else if (row.movement_type === 'STOCK_ADJUSTMENT') {
    movementType = 'STOCK_ADJUSTMENT';
  }
  return {
    id: row.id,
    shopId: row.shop_id,
    productId: row.product_id,
    movementType,
    quantity: row.quantity,
    previousQuantity: row.previous_quantity,
    newQuantity: row.new_quantity,
    note: row.note,
    createdAt: row.created_at,
  };
}

function mapJoinedRow(row: JoinedInventoryQueryRow): ShopInventoryJoinedRow {
  const dataSource: ProductDataSource =
    row.p_data_source === 'open_food_facts' ? 'open_food_facts' : 'manual';
  const verificationStatus: ProductVerificationStatus =
    row.p_verification_status === 'confirmed' ? 'confirmed' : 'unverified';

  const product: Product = {
    id: row.p_id,
    barcode: row.p_barcode,
    name: row.p_name,
    brand: row.p_brand,
    category: row.p_category,
    bottleSize: row.p_bottle_size,
    manufacturer: row.p_manufacturer,
    imageUrl: row.p_image_url,
    dataSource,
    verificationStatus,
    createdAt: row.p_created_at,
    updatedAt: row.p_updated_at,
  };

  const inventory: ShopInventory | null =
    row.si_id && row.si_shop_id && row.si_updated_at
      ? {
          id: row.si_id,
          shopId: row.si_shop_id,
          productId: row.p_id,
          availableQuantity: row.si_available_quantity ?? 0,
          updatedAt: row.si_updated_at,
        }
      : null;

  const pricing: ShopProductPricing | null =
    row.sp_id && row.sp_shop_id && row.sp_updated_at
      ? {
          id: row.sp_id,
          shopId: row.sp_shop_id,
          productId: row.p_id,
          mrpInr: row.sp_mrp_inr ?? null,
          sellingPriceInr: row.sp_selling_price_inr ?? null,
          updatedAt: row.sp_updated_at,
        }
      : null;

  return {
    product,
    pricing,
    inventory,
    availableQuantity: inventory?.availableQuantity ?? 0,
  };
}

export function createSqliteStockRepository(
  getDb: () => Promise<SQLiteDatabase> = getLocalDatabase
): StockRepository {
  // Serialize stock mutations so simultaneous sale/intake requests execute
  // sequentially without SQLite write-lock contention or double-selling the last bottle.
  let writeChain: Promise<void> = Promise.resolve();

  const withWriteLock = async <T>(task: () => Promise<T>): Promise<T> => {
    const previous = writeChain;
    let release!: () => void;
    writeChain = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await task();
    } finally {
      release();
    }
  };

  return {
    async getInventoryByShopAndProduct(
      shopId: string,
      productId: string
    ): Promise<ShopInventory | null> {
      const normalizedShopId = shopId.trim();
      const normalizedProductId = productId.trim();
      if (!normalizedShopId || !normalizedProductId) {
        return null;
      }

      const db = await getDb();
      const row = await db.getFirstAsync<ShopInventoryRow>(
        `SELECT id, shop_id, product_id, available_quantity, updated_at
         FROM shop_inventory
         WHERE shop_id = ? AND product_id = ?
         LIMIT 1`,
        [normalizedShopId, normalizedProductId]
      );

      return row ? mapRowToInventory(row) : null;
    },

    async listShopInventory(shopId: string): Promise<ShopInventoryJoinedRow[]> {
      const normalizedShopId = shopId.trim();
      if (!normalizedShopId) {
        return [];
      }

      const db = await getDb();
      // Left-join only rows matching the active shopId so another shop's
      // inventory or pricing is never included, while products with no stock
      // record yet still appear with availableQuantity = 0.
      const rows = await db.getAllAsync<JoinedInventoryQueryRow>(
        `SELECT
           p.id AS p_id,
           p.barcode AS p_barcode,
           p.name AS p_name,
           p.brand AS p_brand,
           p.category AS p_category,
           p.bottle_size AS p_bottle_size,
           p.manufacturer AS p_manufacturer,
           p.image_url AS p_image_url,
           p.data_source AS p_data_source,
           p.verification_status AS p_verification_status,
           p.created_at AS p_created_at,
           p.updated_at AS p_updated_at,
           si.id AS si_id,
           si.shop_id AS si_shop_id,
           si.available_quantity AS si_available_quantity,
           si.updated_at AS si_updated_at,
           sp.id AS sp_id,
           sp.shop_id AS sp_shop_id,
           sp.mrp_inr AS sp_mrp_inr,
           sp.selling_price_inr AS sp_selling_price_inr,
           sp.updated_at AS sp_updated_at
         FROM products p
         LEFT JOIN shop_inventory si
           ON si.product_id = p.id AND si.shop_id = ?
         LEFT JOIN shop_pricing sp
           ON sp.product_id = p.id AND sp.shop_id = ?
         WHERE si.id IS NOT NULL
            OR sp.id IS NOT NULL
            OR (
              NOT EXISTS (
                SELECT 1 FROM shop_inventory osi
                WHERE osi.product_id = p.id AND osi.shop_id != ?
              )
              AND NOT EXISTS (
                SELECT 1 FROM shop_pricing osp
                WHERE osp.product_id = p.id AND osp.shop_id != ?
              )
            )
         ORDER BY COALESCE(p.name, p.brand, p.barcode) COLLATE NOCASE ASC`,
        [normalizedShopId, normalizedShopId, normalizedShopId, normalizedShopId]
      );

      return rows.map(mapJoinedRow);
    },

    async getMovementsByShopAndProduct(
      shopId: string,
      productId: string,
      limit = 20
    ): Promise<StockMovement[]> {
      const normalizedShopId = shopId.trim();
      const normalizedProductId = productId.trim();
      if (!normalizedShopId || !normalizedProductId) {
        return [];
      }

      const safeLimit = Number.isInteger(limit) && limit > 0 ? limit : 20;
      const db = await getDb();
      const rows = await db.getAllAsync<StockMovementRow>(
        `SELECT id, shop_id, product_id, movement_type, quantity,
                previous_quantity, new_quantity, note, created_at
         FROM stock_movements
         WHERE shop_id = ? AND product_id = ?
         ORDER BY created_at DESC
         LIMIT ?`,
        [normalizedShopId, normalizedProductId, safeLimit]
      );

      return rows.map(mapRowToMovement);
    },

    async recordStockIn(input: StockInInput): Promise<StockInResult> {
      const shopId = input.shopId.trim();
      const productId = input.productId.trim();
      const note = normalizeOptionalNote(input.note);

      if (!shopId) {
        throw new ProductValidationError('Shop ID is required for stock intake.');
      }
      if (!productId) {
        throw new ProductValidationError(
          'Product ID is required for stock intake.'
        );
      }
      if (
        typeof input.quantity !== 'number' ||
        !Number.isInteger(input.quantity) ||
        input.quantity <= 0
      ) {
        throw new ProductValidationError(
          'Received quantity must be a positive whole number.'
        );
      }

      return withWriteLock(async () => {
        const db = await getDb();
        let result: StockInResult | null = null;

        await db.withExclusiveTransactionAsync(async (txn) => {
          const existingRow = await txn.getFirstAsync<ShopInventoryRow>(
            `SELECT id, shop_id, product_id, available_quantity, updated_at
             FROM shop_inventory
             WHERE shop_id = ? AND product_id = ?
             LIMIT 1`,
            [shopId, productId]
          );

          const now = new Date().toISOString();
          const previousQuantity = existingRow?.available_quantity ?? 0;
          const newQuantity = previousQuantity + input.quantity;
          const inventoryId = existingRow?.id ?? generateId('inv');

          if (existingRow) {
            await txn.runAsync(
              `UPDATE shop_inventory
               SET available_quantity = ?, updated_at = ?
               WHERE shop_id = ? AND product_id = ?`,
              [newQuantity, now, shopId, productId]
            );
          } else {
            await txn.runAsync(
              `INSERT INTO shop_inventory (
                id, shop_id, product_id, available_quantity, updated_at
              ) VALUES (?, ?, ?, ?, ?)`,
              [inventoryId, shopId, productId, newQuantity, now]
            );
          }

          const movementId = generateId('mov');
          await txn.runAsync(
            `INSERT INTO stock_movements (
              id, shop_id, product_id, movement_type, quantity,
              previous_quantity, new_quantity, note, created_at
            ) VALUES (?, ?, ?, 'STOCK_IN', ?, ?, ?, ?, ?)`,
            [
              movementId,
              shopId,
              productId,
              input.quantity,
              previousQuantity,
              newQuantity,
              note,
              now,
            ]
          );

          result = {
            inventory: {
              id: inventoryId,
              shopId,
              productId,
              availableQuantity: newQuantity,
              updatedAt: now,
            },
            movement: {
              id: movementId,
              shopId,
              productId,
              movementType: 'STOCK_IN',
              quantity: input.quantity,
              previousQuantity,
              newQuantity,
              note,
              createdAt: now,
            },
          };
        });

        if (!result) {
          throw new Error('Stock transaction did not produce a result.');
        }

        return result;
      });
    },

    async recordSale(input: SaleInput): Promise<SaleResult> {
      const shopId = input.shopId.trim();
      const productId = input.productId.trim();
      const quantity = input.quantity ?? 1;
      const note = normalizeOptionalNote(input.note);

      if (!shopId) {
        throw new ProductValidationError('Shop ID is required to record a sale.');
      }
      if (!productId) {
        throw new ProductValidationError('Product ID is required to record a sale.');
      }
      if (
        typeof quantity !== 'number' ||
        !Number.isInteger(quantity) ||
        quantity <= 0
      ) {
        throw new ProductValidationError(
          'Sale quantity must be a positive whole number.'
        );
      }

      return withWriteLock(async () => {
        const db = await getDb();
        let result: SaleResult | null = null;

        await db.withExclusiveTransactionAsync(async (txn) => {
          const existingRow = await txn.getFirstAsync<ShopInventoryRow>(
            `SELECT id, shop_id, product_id, available_quantity, updated_at
             FROM shop_inventory
             WHERE shop_id = ? AND product_id = ?
             LIMIT 1`,
            [shopId, productId]
          );

          const previousQuantity = existingRow?.available_quantity ?? 0;
          if (!existingRow || previousQuantity < quantity) {
            throw new InsufficientStockError(previousQuantity, quantity);
          }

          const now = new Date().toISOString();
          const newQuantity = previousQuantity - quantity;

          // Atomic conditional decrement guarantees available_quantity cannot go negative.
          const updateResult = await txn.runAsync(
            `UPDATE shop_inventory
             SET available_quantity = available_quantity - ?,
                 updated_at = ?
             WHERE shop_id = ?
               AND product_id = ?
               AND available_quantity >= ?`,
            [quantity, now, shopId, productId, quantity]
          );

          if (updateResult.changes !== 1) {
            throw new InsufficientStockError(previousQuantity, quantity);
          }

          const movementId = generateId('mov');
          await txn.runAsync(
            `INSERT INTO stock_movements (
              id, shop_id, product_id, movement_type, quantity,
              previous_quantity, new_quantity, note, created_at
            ) VALUES (?, ?, ?, 'SALE', ?, ?, ?, ?, ?)`,
            [
              movementId,
              shopId,
              productId,
              quantity,
              previousQuantity,
              newQuantity,
              note,
              now,
            ]
          );

          result = {
            inventory: {
              id: existingRow.id,
              shopId,
              productId,
              availableQuantity: newQuantity,
              updatedAt: now,
            },
            movement: {
              id: movementId,
              shopId,
              productId,
              movementType: 'SALE',
              quantity,
              previousQuantity,
              newQuantity,
              note,
              createdAt: now,
            },
          };
        });

        if (!result) {
          throw new Error('Sale transaction did not produce a result.');
        }

        return result;
      });
    },

    async recordBillSale(input: BillSaleInput): Promise<BillSaleResult> {
      const shopId = input.shopId.trim();
      const note = normalizeOptionalNote(input.note);

      if (!shopId) {
        throw new ProductValidationError('Shop ID is required to confirm sale.');
      }
      if (!Array.isArray(input.items) || input.items.length === 0) {
        throw new ProductValidationError('Cart is empty.');
      }

      // Merge any duplicate productIds so each product is decremented once atomically.
      const mergedByProduct = new Map<string, number>();
      for (const rawItem of input.items) {
        const productId = rawItem.productId.trim();
        if (!productId) {
          throw new ProductValidationError('Each cart item must have a product ID.');
        }
        if (
          typeof rawItem.quantity !== 'number' ||
          !Number.isInteger(rawItem.quantity) ||
          rawItem.quantity <= 0
        ) {
          throw new ProductValidationError(
            'Each cart item quantity must be a positive whole number.'
          );
        }
        mergedByProduct.set(
          productId,
          (mergedByProduct.get(productId) ?? 0) + rawItem.quantity
        );
      }

      return withWriteLock(async () => {
        const db = await getDb();
        let billResult: BillSaleResult | null = null;

        await db.withExclusiveTransactionAsync(async (txn) => {
          const confirmedAt = new Date().toISOString();
          const updatedInventories: ShopInventory[] = [];
          const movements: StockMovement[] = [];

          for (const [productId, quantity] of mergedByProduct.entries()) {
            const existingRow = await txn.getFirstAsync<ShopInventoryRow>(
              `SELECT id, shop_id, product_id, available_quantity, updated_at
               FROM shop_inventory
               WHERE shop_id = ? AND product_id = ?
               LIMIT 1`,
              [shopId, productId]
            );

            const previousQuantity = existingRow?.available_quantity ?? 0;
            if (!existingRow || previousQuantity < quantity) {
              throw new InsufficientStockError(previousQuantity, quantity);
            }

            const newQuantity = previousQuantity - quantity;
            const updateResult = await txn.runAsync(
              `UPDATE shop_inventory
               SET available_quantity = available_quantity - ?,
                   updated_at = ?
               WHERE shop_id = ?
                 AND product_id = ?
                 AND available_quantity >= ?`,
              [quantity, confirmedAt, shopId, productId, quantity]
            );

            if (updateResult.changes !== 1) {
              throw new InsufficientStockError(previousQuantity, quantity);
            }

            const movementId = generateId('mov');
            await txn.runAsync(
              `INSERT INTO stock_movements (
                id, shop_id, product_id, movement_type, quantity,
                previous_quantity, new_quantity, note, created_at
              ) VALUES (?, ?, ?, 'SALE', ?, ?, ?, ?, ?)`,
              [
                movementId,
                shopId,
                productId,
                quantity,
                previousQuantity,
                newQuantity,
                note,
                confirmedAt,
              ]
            );

            updatedInventories.push({
              id: existingRow.id,
              shopId,
              productId,
              availableQuantity: newQuantity,
              updatedAt: confirmedAt,
            });

            movements.push({
              id: movementId,
              shopId,
              productId,
              movementType: 'SALE',
              quantity,
              previousQuantity,
              newQuantity,
              note,
              createdAt: confirmedAt,
            });
          }

          billResult = {
            updatedInventories,
            movements,
            confirmedAt,
          };
        });

        if (!billResult) {
          throw new Error('Bill sale transaction did not produce a result.');
        }

        return billResult;
      });
    },
  };
}
