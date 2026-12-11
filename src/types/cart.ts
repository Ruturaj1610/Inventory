import type { Product } from './product';

export interface CartItem {
  product: Product;
  sellingPriceInr: number | null;
  availableQuantity: number;
  quantity: number;
}

export interface CartSummary {
  totalUnits: number;
  distinctItems: number;
  grandTotalInr: number;
  missingPriceItems: CartItem[];
  canConfirmSale: boolean;
}
