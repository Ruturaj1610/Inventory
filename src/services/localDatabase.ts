import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

const DATABASE_NAME = 'liquor_inventory_products.db';
const CURRENT_SCHEMA_VERSION = 3;

let sharedDbPromise: Promise<SQLiteDatabase> | null = null;

interface TableColumnInfo {
  name: string;
}

interface UserVersionRow {
  user_version: number;
}

interface SqliteMasterRow {
  sql: string | null;
}

const CREATE_BASE_TABLES_SQL = `
  CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY NOT NULL,
    barcode TEXT UNIQUE NOT NULL,
    name TEXT,
    brand TEXT,
    category TEXT,
    bottle_size TEXT,
    manufacturer TEXT,
    image_url TEXT,
    data_source TEXT NOT NULL,
    verification_status TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_products_barcode ON products(barcode);

  CREATE TABLE IF NOT EXISTS shop_pricing (
    id TEXT PRIMARY KEY NOT NULL,
    shop_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    mrp_inr REAL CHECK (mrp_inr IS NULL OR mrp_inr > 0),
    selling_price_inr REAL CHECK (selling_price_inr IS NULL OR selling_price_inr > 0),
    updated_at TEXT NOT NULL,
    UNIQUE(shop_id, product_id),
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_shop_pricing_shop_product
    ON shop_pricing(shop_id, product_id);

  CREATE TABLE IF NOT EXISTS stock_movements (
    id TEXT PRIMARY KEY NOT NULL,
    shop_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    movement_type TEXT NOT NULL CHECK (movement_type IN ('STOCK_IN', 'STOCK_ADJUSTMENT', 'SALE')),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    previous_quantity INTEGER NOT NULL CHECK (previous_quantity >= 0),
    new_quantity INTEGER NOT NULL CHECK (new_quantity >= 0),
    note TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_stock_movements_shop_product_created
    ON stock_movements(shop_id, product_id, created_at DESC);
`;

const CREATE_SHOP_INVENTORY_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS shop_inventory (
    id TEXT PRIMARY KEY NOT NULL,
    shop_id TEXT NOT NULL,
    product_id TEXT NOT NULL,
    available_quantity INTEGER NOT NULL DEFAULT 0 CHECK (available_quantity >= 0),
    updated_at TEXT NOT NULL,
    UNIQUE(shop_id, product_id),
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_shop_inventory_shop_product
    ON shop_inventory(shop_id, product_id);
`;

/**
 * Runs idempotent schema creation and transactional migrations:
 * - v2: Moves legacy `shop_inventory` pricing columns into `shop_pricing`
 * - v3: Extends `stock_movements` CHECK constraint to include `'SALE'`
 */
export async function initializeSchema(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA foreign_keys = ON;');

  const versionRow = await db.getFirstAsync<UserVersionRow>(
    'PRAGMA user_version;'
  );
  const currentVersion = versionRow?.user_version ?? 0;

  if (currentVersion >= CURRENT_SCHEMA_VERSION) {
    await db.execAsync(`
      ${CREATE_BASE_TABLES_SQL}
      ${CREATE_SHOP_INVENTORY_TABLE_SQL}
    `);
    return;
  }

  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.execAsync(CREATE_BASE_TABLES_SQL);

    const existingInventoryCols = await txn.getAllAsync<TableColumnInfo>(
      'PRAGMA table_info(shop_inventory);'
    );

    if (existingInventoryCols.length === 0) {
      await txn.execAsync(CREATE_SHOP_INVENTORY_TABLE_SQL);
    } else if (currentVersion < 2) {
      const hasLegacyPricingCols = existingInventoryCols.some(
        (col) => col.name === 'mrp_inr' || col.name === 'selling_price_inr'
      );

      if (hasLegacyPricingCols) {
        await txn.execAsync(`
          INSERT OR IGNORE INTO shop_pricing (
            id, shop_id, product_id, mrp_inr, selling_price_inr, updated_at
          )
          SELECT
            'prc_' || id,
            shop_id,
            product_id,
            mrp_inr,
            selling_price_inr,
            updated_at
          FROM shop_inventory
          WHERE mrp_inr IS NOT NULL OR selling_price_inr IS NOT NULL;

          CREATE TABLE shop_inventory_migrated (
            id TEXT PRIMARY KEY NOT NULL,
            shop_id TEXT NOT NULL,
            product_id TEXT NOT NULL,
            available_quantity INTEGER NOT NULL DEFAULT 0 CHECK (available_quantity >= 0),
            updated_at TEXT NOT NULL,
            UNIQUE(shop_id, product_id),
            FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
          );

          INSERT INTO shop_inventory_migrated (
            id, shop_id, product_id, available_quantity, updated_at
          )
          SELECT
            id,
            shop_id,
            product_id,
            COALESCE(available_quantity, 0),
            updated_at
          FROM shop_inventory;

          DROP TABLE shop_inventory;
          ALTER TABLE shop_inventory_migrated RENAME TO shop_inventory;
          CREATE INDEX IF NOT EXISTS idx_shop_inventory_shop_product
            ON shop_inventory(shop_id, product_id);
        `);
      } else {
        await txn.execAsync(`
          UPDATE shop_inventory
          SET available_quantity = 0
          WHERE available_quantity IS NULL;
          CREATE INDEX IF NOT EXISTS idx_shop_inventory_shop_product
            ON shop_inventory(shop_id, product_id);
        `);
      }
    }

    // v3 migration: rebuild stock_movements if it lacks 'SALE' in its CHECK constraint
    const movementSchemaRow = await txn.getFirstAsync<SqliteMasterRow>(
      `SELECT sql FROM sqlite_master
       WHERE type = 'table' AND name = 'stock_movements'
       LIMIT 1`
    );
    const movementSql = movementSchemaRow?.sql ?? '';
    if (movementSql && !movementSql.includes("'SALE'")) {
      await txn.execAsync(`
        CREATE TABLE stock_movements_migrated (
          id TEXT PRIMARY KEY NOT NULL,
          shop_id TEXT NOT NULL,
          product_id TEXT NOT NULL,
          movement_type TEXT NOT NULL CHECK (movement_type IN ('STOCK_IN', 'STOCK_ADJUSTMENT', 'SALE')),
          quantity INTEGER NOT NULL CHECK (quantity > 0),
          previous_quantity INTEGER NOT NULL CHECK (previous_quantity >= 0),
          new_quantity INTEGER NOT NULL CHECK (new_quantity >= 0),
          note TEXT,
          created_at TEXT NOT NULL,
          FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
        );

        INSERT INTO stock_movements_migrated (
          id, shop_id, product_id, movement_type, quantity,
          previous_quantity, new_quantity, note, created_at
        )
        SELECT
          id, shop_id, product_id, movement_type, quantity,
          previous_quantity, new_quantity, note, created_at
        FROM stock_movements;

        DROP TABLE stock_movements;
        ALTER TABLE stock_movements_migrated RENAME TO stock_movements;
        CREATE INDEX IF NOT EXISTS idx_stock_movements_shop_product_created
          ON stock_movements(shop_id, product_id, created_at DESC);
      `);
    }

    await txn.execAsync(`PRAGMA user_version = ${CURRENT_SCHEMA_VERSION};`);
  });
}

/**
 * Lazily opens and initializes the local SQLite database.
 * Tables:
 * - `products`: shared global product identity
 * - `shop_inventory`: shop-specific stock quantities
 * - `shop_pricing`: shop-specific MRP and selling prices
 * - `stock_movements`: audit history of stock additions, adjustments, and sales
 */
export function getLocalDatabase(): Promise<SQLiteDatabase> {
  if (!sharedDbPromise) {
    sharedDbPromise = (async () => {
      const db = await openDatabaseAsync(DATABASE_NAME);
      await initializeSchema(db);
      return db;
    })().catch((error) => {
      sharedDbPromise = null;
      throw error;
    });
  }

  return sharedDbPromise;
}
