import type { SQLiteDatabase } from 'expo-sqlite';

import { getLocalDatabase } from './localDatabase';
import type { Product, ProductDataSource, ProductInput } from '../types/product';

export class DuplicateBarcodeError extends Error {
  readonly barcode: string;

  constructor(barcode: string) {
    super(`A product with barcode ${barcode} already exists.`);
    this.name = 'DuplicateBarcodeError';
    this.barcode = barcode;
  }
}

export class ProductValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProductValidationError';
  }
}

/**
 * Storage-agnostic product catalog repository interface.
 * Keeps UI and lookup orchestration independent of SQLite so a centralized
 * backend API repository can replace or wrap this later without rewriting screens.
 */
export interface ProductRepository {
  getByBarcode(barcode: string): Promise<Product | null>;
  saveNewProduct(input: ProductInput): Promise<Product>;
  updateConfirmedProduct(barcode: string, input: ProductInput): Promise<Product>;
}

interface ProductRow {
  id: string;
  barcode: string;
  name: string | null;
  brand: string | null;
  category: string | null;
  bottle_size: string | null;
  manufacturer: string | null;
  image_url: string | null;
  data_source: string;
  verification_status: string;
  created_at: string;
  updated_at: string;
}

function normalizeOptionalText(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function generateProductId(): string {
  const randomSuffix = Math.random().toString(36).slice(2, 10);
  return `prod_${Date.now().toString(36)}_${randomSuffix}`;
}

function mapRowToProduct(row: ProductRow): Product {
  const dataSource: ProductDataSource =
    row.data_source === 'open_food_facts' ? 'open_food_facts' : 'manual';
  const verificationStatus =
    row.verification_status === 'confirmed' ? 'confirmed' : 'unverified';

  return {
    id: row.id,
    barcode: row.barcode,
    name: row.name,
    brand: row.brand,
    category: row.category,
    bottleSize: row.bottle_size,
    manufacturer: row.manufacturer,
    imageUrl: row.image_url,
    dataSource,
    verificationStatus,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function assertValidProductInput(input: ProductInput): ProductInput {
  const barcode = input.barcode.trim();
  const name = input.name.trim();
  const brand = input.brand.trim();
  const category = input.category.trim();
  const bottleSize = input.bottleSize.trim();
  const manufacturer = normalizeOptionalText(input.manufacturer);
  const imageUrl = normalizeOptionalText(input.imageUrl);

  if (!barcode) {
    throw new ProductValidationError('Barcode is required.');
  }
  if (!name) {
    throw new ProductValidationError('Product name is required.');
  }
  if (!brand) {
    throw new ProductValidationError('Brand is required.');
  }
  if (!category) {
    throw new ProductValidationError('Category is required.');
  }
  if (!bottleSize) {
    throw new ProductValidationError('Bottle size is required.');
  }
  if (imageUrl && !/^https?:\/\/\S+$/i.test(imageUrl)) {
    throw new ProductValidationError(
      'Image URL must start with http:// or https://.'
    );
  }

  return {
    barcode,
    name,
    brand,
    category,
    bottleSize,
    manufacturer,
    imageUrl,
    dataSource: input.dataSource,
  };
}

export function createSqliteProductRepository(
  getDb: () => Promise<SQLiteDatabase> = getLocalDatabase
): ProductRepository {
  return {
    async getByBarcode(barcode: string): Promise<Product | null> {
      const normalizedBarcode = barcode.trim();
      if (!normalizedBarcode) {
        return null;
      }

      const db = await getDb();
      const row = await db.getFirstAsync<ProductRow>(
        `SELECT id, barcode, name, brand, category, bottle_size, manufacturer,
                image_url, data_source, verification_status, created_at, updated_at
         FROM products
         WHERE barcode = ?
         LIMIT 1`,
        [normalizedBarcode]
      );

      return row ? mapRowToProduct(row) : null;
    },

    async saveNewProduct(input: ProductInput): Promise<Product> {
      const valid = assertValidProductInput(input);
      const db = await getDb();

      // Prevent duplicate records or silently overwriting a previously confirmed product.
      const existing = await this.getByBarcode(valid.barcode);
      if (existing) {
        throw new DuplicateBarcodeError(valid.barcode);
      }

      const id = generateProductId();
      const now = new Date().toISOString();

      try {
        await db.runAsync(
          `INSERT INTO products (
            id, barcode, name, brand, category, bottle_size,
            manufacturer, image_url, data_source, verification_status,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            valid.barcode,
            valid.name,
            valid.brand,
            valid.category,
            valid.bottleSize,
            valid.manufacturer,
            valid.imageUrl,
            valid.dataSource,
            'confirmed',
            now,
            now,
          ]
        );
      } catch (error) {
        if (
          error instanceof Error &&
          /UNIQUE constraint failed/i.test(error.message)
        ) {
          throw new DuplicateBarcodeError(valid.barcode);
        }
        throw error;
      }

      return {
        id,
        barcode: valid.barcode,
        name: valid.name,
        brand: valid.brand,
        category: valid.category,
        bottleSize: valid.bottleSize,
        manufacturer: valid.manufacturer,
        imageUrl: valid.imageUrl,
        dataSource: valid.dataSource,
        verificationStatus: 'confirmed',
        createdAt: now,
        updatedAt: now,
      };
    },

    async updateConfirmedProduct(
      barcode: string,
      input: ProductInput
    ): Promise<Product> {
      const valid = assertValidProductInput({ ...input, barcode });
      const db = await getDb();
      const existing = await this.getByBarcode(valid.barcode);

      if (!existing) {
        return this.saveNewProduct(valid);
      }

      const now = new Date().toISOString();

      await db.runAsync(
        `UPDATE products
         SET name = ?,
             brand = ?,
             category = ?,
             bottle_size = ?,
             manufacturer = ?,
             image_url = ?,
             data_source = ?,
             verification_status = ?,
             updated_at = ?
         WHERE barcode = ?`,
        [
          valid.name,
          valid.brand,
          valid.category,
          valid.bottleSize,
          valid.manufacturer,
          valid.imageUrl,
          valid.dataSource,
          'confirmed',
          now,
          valid.barcode,
        ]
      );

      return {
        ...existing,
        name: valid.name,
        brand: valid.brand,
        category: valid.category,
        bottleSize: valid.bottleSize,
        manufacturer: valid.manufacturer,
        imageUrl: valid.imageUrl,
        dataSource: valid.dataSource,
        verificationStatus: 'confirmed',
        updatedAt: now,
      };
    },
  };
}
