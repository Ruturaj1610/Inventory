import type { ShopInventoryJoinedRow } from './stockRepository';
import type {
  InventoryDashboardItem,
  InventoryFilter,
  InventorySummary,
  StockStatus,
} from '../types/inventory';

/**
 * Configurable low-stock upper bound (inclusive).
 * - 0 -> Out of Stock
 * - 1..LOW_STOCK_MAX_THRESHOLD -> Low Stock
 * - > LOW_STOCK_MAX_THRESHOLD -> In Stock
 */
export const LOW_STOCK_MAX_THRESHOLD = 5;

export function getStockStatus(
  availableQuantity: number,
  lowStockMax = LOW_STOCK_MAX_THRESHOLD
): StockStatus {
  if (availableQuantity <= 0) {
    return 'out_of_stock';
  }
  if (availableQuantity <= lowStockMax) {
    return 'low_stock';
  }
  return 'in_stock';
}

export function buildInventoryDashboardItems(
  rows: readonly ShopInventoryJoinedRow[],
  lowStockMax = LOW_STOCK_MAX_THRESHOLD
): InventoryDashboardItem[] {
  return rows.map((row) => ({
    product: row.product,
    pricing: row.pricing,
    inventory: row.inventory,
    availableQuantity: row.availableQuantity,
    stockStatus: getStockStatus(row.availableQuantity, lowStockMax),
  }));
}

export function computeInventorySummary(
  items: readonly InventoryDashboardItem[]
): InventorySummary {
  let totalAvailableBottles = 0;
  let lowStockProducts = 0;

  for (const item of items) {
    totalAvailableBottles += item.availableQuantity;
    if (item.stockStatus === 'low_stock') {
      lowStockProducts += 1;
    }
  }

  return {
    totalProducts: items.length,
    totalAvailableBottles,
    lowStockProducts,
  };
}

export function filterInventoryItems(
  items: readonly InventoryDashboardItem[],
  options: {
    query: string;
    filter: InventoryFilter;
  }
): InventoryDashboardItem[] {
  const normalizedQuery = options.query.trim().toLowerCase();

  return items.filter((item) => {
    if (options.filter !== 'all' && item.stockStatus !== options.filter) {
      return false;
    }

    if (!normalizedQuery) {
      return true;
    }

    const nameMatch =
      item.product.name?.toLowerCase().includes(normalizedQuery) ?? false;
    const brandMatch =
      item.product.brand?.toLowerCase().includes(normalizedQuery) ?? false;
    const barcodeMatch = item.product.barcode
      .toLowerCase()
      .includes(normalizedQuery);

    return nameMatch || brandMatch || barcodeMatch;
  });
}
