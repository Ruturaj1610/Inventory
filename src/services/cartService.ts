import type { ShopInventoryJoinedRow } from './stockRepository';
import type { CartItem, CartSummary } from '../types/cart';
import type { Product } from '../types/product';

export type AddToCartResult =
  | {
      ok: true;
      items: CartItem[];
      addedItem: CartItem;
    }
  | {
      ok: false;
      reason: 'OUT_OF_STOCK' | 'INSUFFICIENT_STOCK';
      message: string;
      items: CartItem[];
    };

export type UpdateQuantityResult =
  | { ok: true; items: CartItem[] }
  | { ok: false; message: string; items: CartItem[] };

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Formats an INR amount cleanly (e.g. 1800 -> "₹1,800", 1800.5 -> "₹1,800.50").
 */
export function formatCurrencyInr(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return '—';
  }

  const rounded = roundMoney(amount);
  const fixed = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(2);
  const [intPart, decPart] = fixed.split('.');

  // Indian numbering grouping (last 3 digits, then groups of 2)
  let formattedInt = intPart;
  if (intPart.length > 3) {
    const lastThree = intPart.slice(-3);
    const rest = intPart.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    formattedInt = `${rest},${lastThree}`;
  }

  return decPart ? `₹${formattedInt}.${decPart}` : `₹${formattedInt}`;
}

export function addProductToCart(
  items: readonly CartItem[],
  params: {
    product: Product;
    sellingPriceInr: number | null;
    availableQuantity: number;
  }
): AddToCartResult {
  const { product, sellingPriceInr, availableQuantity } = params;
  const label = product.name?.trim() || product.barcode;

  if (availableQuantity <= 0) {
    return {
      ok: false,
      reason: 'OUT_OF_STOCK',
      message: `${label} is out of stock (0 available).`,
      items: [...items],
    };
  }

  const existingIndex = items.findIndex(
    (entry) => entry.product.id === product.id
  );

  if (existingIndex === -1) {
    const newItem: CartItem = {
      product,
      sellingPriceInr,
      availableQuantity,
      quantity: 1,
    };
    return {
      ok: true,
      items: [...items, newItem],
      addedItem: newItem,
    };
  }

  const existing = items[existingIndex];
  const nextQuantity = existing.quantity + 1;

  if (nextQuantity > availableQuantity) {
    return {
      ok: false,
      reason: 'INSUFFICIENT_STOCK',
      message: `Only ${availableQuantity} bottle(s) of ${label} available in stock.`,
      items: [...items],
    };
  }

  const updatedItem: CartItem = {
    product,
    sellingPriceInr,
    availableQuantity,
    quantity: nextQuantity,
  };

  const nextItems = items.map((entry, idx) =>
    idx === existingIndex ? updatedItem : entry
  );

  return {
    ok: true,
    items: nextItems,
    addedItem: updatedItem,
  };
}

export function updateCartItemQuantity(
  items: readonly CartItem[],
  productId: string,
  nextQuantity: number
): UpdateQuantityResult {
  const target = items.find((entry) => entry.product.id === productId);
  if (!target) {
    return { ok: true, items: [...items] };
  }

  if (nextQuantity <= 0) {
    return {
      ok: true,
      items: items.filter((entry) => entry.product.id !== productId),
    };
  }

  if (nextQuantity > target.availableQuantity) {
    const label = target.product.name?.trim() || target.product.barcode;
    return {
      ok: false,
      message: `Cannot exceed available stock (${target.availableQuantity}) for ${label}.`,
      items: [...items],
    };
  }

  return {
    ok: true,
    items: items.map((entry) =>
      entry.product.id === productId
        ? { ...entry, quantity: nextQuantity }
        : entry
    ),
  };
}

export function removeCartItem(
  items: readonly CartItem[],
  productId: string
): CartItem[] {
  return items.filter((entry) => entry.product.id !== productId);
}

export function syncCartWithInventoryRows(
  items: readonly CartItem[],
  rows: readonly ShopInventoryJoinedRow[]
): CartItem[] {
  if (items.length === 0) {
    return [];
  }

  const byProductId = new Map<string, ShopInventoryJoinedRow>();
  for (const row of rows) {
    byProductId.set(row.product.id, row);
  }

  return items.map((item) => {
    const latest = byProductId.get(item.product.id);
    if (!latest) {
      return item;
    }
    return {
      ...item,
      product: latest.product,
      sellingPriceInr: latest.pricing?.sellingPriceInr ?? null,
      availableQuantity: latest.availableQuantity,
    };
  });
}

export function getCartLineTotal(item: CartItem): number | null {
  if (item.sellingPriceInr === null || item.sellingPriceInr <= 0) {
    return null;
  }
  return roundMoney(item.sellingPriceInr * item.quantity);
}

export function computeCartSummary(items: readonly CartItem[]): CartSummary {
  let totalUnits = 0;
  let grandTotalInr = 0;
  const missingPriceItems: CartItem[] = [];
  let hasInsufficientStock = false;

  for (const item of items) {
    totalUnits += item.quantity;

    if (item.sellingPriceInr === null || item.sellingPriceInr <= 0) {
      missingPriceItems.push(item);
    } else {
      grandTotalInr += item.sellingPriceInr * item.quantity;
    }

    if (item.quantity <= 0 || item.quantity > item.availableQuantity) {
      hasInsufficientStock = true;
    }
  }

  return {
    totalUnits,
    distinctItems: items.length,
    grandTotalInr: roundMoney(grandTotalInr),
    missingPriceItems,
    canConfirmSale:
      items.length > 0 &&
      missingPriceItems.length === 0 &&
      !hasInsufficientStock,
  };
}
