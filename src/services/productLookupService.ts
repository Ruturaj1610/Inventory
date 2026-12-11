import {
  createOpenFoodFactsProvider,
  type ExternalProductProvider,
} from './externalProductProvider';
import {
  DuplicateBarcodeError,
  ProductValidationError,
  createSqliteProductRepository,
  type ProductRepository,
} from './productRepository';
import {
  createSqliteShopPricingRepository,
  type ShopPricingRepository,
} from './shopPricingRepository';
import {
  InsufficientStockError,
  createSqliteStockRepository,
  type ShopInventoryJoinedRow,
  type StockRepository,
} from './stockRepository';
import type {
  BillSaleItemInput,
  BillSaleResult,
  SaleResult,
  ShopInventory,
  ShopProductPricing,
  ShopProductPricingInput,
  StockInResult,
} from '../types/inventory';
import type {
  Product,
  ProductInput,
  ProductLookupResult,
} from '../types/product';

/**
 * Prototype device-local shop identifier used only until shop authentication
 * is introduced. All pricing and stock queries accept an explicit `shopId` so
 * multiple registered shops stay isolated in the repository API and SQLite schema.
 */
export const DEFAULT_LOCAL_SHOP_ID = 'local_shop_default';

export interface ProductFormValues {
  name: string;
  brand: string;
  category: string;
  bottleSize: string;
  manufacturer: string;
  imageUrl: string;
  mrp: string;
  sellingPrice: string;
}

export type ProductFormErrors = Partial<Record<keyof ProductFormValues, string>>;

const VALID_PRICE_REGEX = /^\d+(\.\d{1,2})?$/;
const VALID_WHOLE_NUMBER_REGEX = /^\d+$/;

export function parseOptionalPriceInput(
  rawValue: string,
  fieldLabel: string
): { ok: true; value: number | null } | { ok: false; error: string } {
  const trimmed = rawValue.trim();
  if (!trimmed) {
    return { ok: true, value: null };
  }

  if (!VALID_PRICE_REGEX.test(trimmed)) {
    return {
      ok: false,
      error: `Enter a valid ${fieldLabel} amount (e.g., 250 or 250.50).`,
    };
  }

  const numeric = Number(trimmed);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return {
      ok: false,
      error: `${fieldLabel} must be greater than 0.`,
    };
  }

  return { ok: true, value: Math.round(numeric * 100) / 100 };
}

export function parseStockInQuantityInput(
  rawValue: string
): { ok: true; value: number } | { ok: false; error: string } {
  const trimmed = rawValue.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: 'Enter the received bottle quantity.',
    };
  }

  if (!VALID_WHOLE_NUMBER_REGEX.test(trimmed)) {
    return {
      ok: false,
      error: 'Quantity must be a positive whole number (no decimals or minus sign).',
    };
  }

  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    return {
      ok: false,
      error: 'Quantity must be a whole number greater than 0.',
    };
  }

  return { ok: true, value: parsed };
}

export function formatPriceInr(amount: number | null | undefined): string | null {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return null;
  }
  return Number.isInteger(amount) ? `₹${amount}` : `₹${amount.toFixed(2)}`;
}

export function validateProductForm(values: ProductFormValues): {
  isValid: boolean;
  errors: ProductFormErrors;
  parsedPricing: ShopProductPricingInput;
} {
  const errors: ProductFormErrors = {};

  if (!values.name.trim()) {
    errors.name = 'Enter the product name.';
  }
  if (!values.brand.trim()) {
    errors.brand = 'Enter the brand name.';
  }
  if (!values.category.trim()) {
    errors.category = 'Select or enter a category.';
  }
  if (!values.bottleSize.trim()) {
    errors.bottleSize = 'Select or enter the bottle size (e.g., 375 ml).';
  }

  const trimmedImageUrl = values.imageUrl.trim();
  if (trimmedImageUrl && !/^https?:\/\/\S+$/i.test(trimmedImageUrl)) {
    errors.imageUrl = 'Enter a valid image link starting with http:// or https://.';
  }

  const mrpResult = parseOptionalPriceInput(values.mrp, 'MRP');
  if (!mrpResult.ok) {
    errors.mrp = mrpResult.error;
  }

  const sellingPriceResult = parseOptionalPriceInput(
    values.sellingPrice,
    'Selling Price'
  );
  if (!sellingPriceResult.ok) {
    errors.sellingPrice = sellingPriceResult.error;
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    parsedPricing: {
      mrpInr: mrpResult.ok ? mrpResult.value : null,
      sellingPriceInr: sellingPriceResult.ok ? sellingPriceResult.value : null,
    },
  };
}

export interface SaveProductWithPricingResult {
  product: Product;
  pricing: ShopProductPricing | null;
  inventory: ShopInventory | null;
}

export interface ProductLookupService {
  identifyByBarcode(
    barcode: string,
    options?: { signal?: AbortSignal; shopId?: string }
  ): Promise<ProductLookupResult>;
  confirmExternalProduct(
    product: Product,
    options?: { shopId?: string }
  ): Promise<SaveProductWithPricingResult>;
  registerManualProduct(
    input: ProductInput,
    pricing?: ShopProductPricingInput,
    options?: { shopId?: string }
  ): Promise<SaveProductWithPricingResult>;
  updateProduct(
    barcode: string,
    input: ProductInput,
    pricing?: ShopProductPricingInput,
    options?: { shopId?: string }
  ): Promise<SaveProductWithPricingResult>;
  recordStockIn(params: {
    productId: string;
    quantity: number;
    note?: string | null;
    shopId?: string;
  }): Promise<StockInResult>;
  recordQuickSale(params: {
    productId: string;
    note?: string | null;
    shopId?: string;
  }): Promise<SaleResult>;
  confirmCartSale(params: {
    items: BillSaleItemInput[];
    note?: string | null;
    shopId?: string;
  }): Promise<BillSaleResult>;
  listShopInventory(options?: {
    shopId?: string;
  }): Promise<ShopInventoryJoinedRow[]>;
}

export function createProductLookupService(
  repository: ProductRepository,
  externalProvider: ExternalProductProvider,
  shopPricingRepository?: ShopPricingRepository,
  stockRepository?: StockRepository
): ProductLookupService {
  const resolveShopId = (shopId?: string): string =>
    shopId?.trim() || DEFAULT_LOCAL_SHOP_ID;

  const validatePricingBeforeWrite = (
    pricing?: ShopProductPricingInput
  ): ShopProductPricingInput => {
    const mrpInr = pricing?.mrpInr ?? null;
    const sellingPriceInr = pricing?.sellingPriceInr ?? null;

    if (mrpInr !== null && (!Number.isFinite(mrpInr) || mrpInr <= 0)) {
      throw new ProductValidationError('MRP must be a valid amount greater than 0.');
    }
    if (
      sellingPriceInr !== null &&
      (!Number.isFinite(sellingPriceInr) || sellingPriceInr <= 0)
    ) {
      throw new ProductValidationError(
        'Selling price must be a valid amount greater than 0.'
      );
    }

    return { mrpInr, sellingPriceInr };
  };

  return {
    async identifyByBarcode(
      barcode: string,
      options?: { signal?: AbortSignal; shopId?: string }
    ): Promise<ProductLookupResult> {
      const normalizedBarcode = barcode.trim();
      if (!normalizedBarcode) {
        return {
          status: 'error',
          barcode: '',
          message: 'Scanned barcode was empty. Please scan again.',
          canRetry: false,
        };
      }

      const activeShopId = resolveShopId(options?.shopId);

      // Step 1: Check local confirmed repository first so confirmed records
      // are returned immediately and never overwritten by unverified external data.
      try {
        const localProduct = await repository.getByBarcode(normalizedBarcode);
        if (localProduct) {
          const [pricing, inventory] = await Promise.all([
            shopPricingRepository
              ? shopPricingRepository.getByShopAndProduct(
                  activeShopId,
                  localProduct.id
                )
              : Promise.resolve(null),
            stockRepository
              ? stockRepository.getInventoryByShopAndProduct(
                  activeShopId,
                  localProduct.id
                )
              : Promise.resolve(null),
          ]);

          if ((globalThis as { __DEV__?: boolean }).__DEV__ === true) {
            console.log('[ProductLookupDebug] Local repository match', {
              barcodeRequested: normalizedBarcode,
              productId: localProduct.id,
              name: localProduct.name,
              brand: localProduct.brand,
              category: localProduct.category,
              bottleSize: localProduct.bottleSize,
              hasShopPricing: Boolean(pricing),
              availableQuantity: inventory?.availableQuantity ?? 0,
            });
          }

          return {
            status: 'found_local',
            product: localProduct,
            pricing,
            inventory,
          };
        }
      } catch {
        if ((globalThis as { __DEV__?: boolean }).__DEV__ === true) {
          console.log('[ProductLookupDebug] Local repository error', {
            barcodeRequested: normalizedBarcode,
          });
        }
        return {
          status: 'error',
          barcode: normalizedBarcode,
          message:
            'Could not read the local product database. Please try again.',
          canRetry: true,
        };
      }

      if ((globalThis as { __DEV__?: boolean }).__DEV__ === true) {
        console.log(
          '[ProductLookupDebug] No local match; querying external provider',
          { barcodeRequested: normalizedBarcode, provider: externalProvider.name }
        );
      }

      // Step 2: Query external provider when no local match exists.
      const externalResult = await externalProvider.lookupByBarcode(
        normalizedBarcode,
        options
      );

      switch (externalResult.status) {
        case 'found':
          return {
            status: 'found_external',
            product: externalResult.product,
            isIncomplete: externalResult.isIncomplete,
          };
        case 'not_found':
          return {
            status: 'not_found',
            barcode: normalizedBarcode,
          };
        case 'error':
          return {
            status: 'error',
            barcode: normalizedBarcode,
            message: externalResult.message,
            canRetry: externalResult.canRetry,
          };
      }
    },

    async confirmExternalProduct(
      product: Product,
      options?: { shopId?: string }
    ): Promise<SaveProductWithPricingResult> {
      if (
        !product.name?.trim() ||
        !product.brand?.trim() ||
        !product.category?.trim() ||
        !product.bottleSize?.trim()
      ) {
        throw new ProductValidationError(
          'Please complete all required product fields before saving.'
        );
      }

      const savedProduct = await repository.saveNewProduct({
        barcode: product.barcode,
        name: product.name,
        brand: product.brand,
        category: product.category,
        bottleSize: product.bottleSize,
        manufacturer: product.manufacturer,
        imageUrl: product.imageUrl,
        dataSource: product.dataSource,
      });

      const inventory = stockRepository
        ? await stockRepository.getInventoryByShopAndProduct(
            resolveShopId(options?.shopId),
            savedProduct.id
          )
        : null;

      return {
        product: savedProduct,
        pricing: null,
        inventory,
      };
    },

    async registerManualProduct(
      input: ProductInput,
      pricing?: ShopProductPricingInput,
      options?: { shopId?: string }
    ): Promise<SaveProductWithPricingResult> {
      const validatedPricing = validatePricingBeforeWrite(pricing);
      const savedProduct = await repository.saveNewProduct(input);

      const hasAnyPrice =
        validatedPricing.mrpInr !== null ||
        validatedPricing.sellingPriceInr !== null;

      const savedPricing =
        hasAnyPrice && shopPricingRepository
          ? await shopPricingRepository.upsertPricing(
              resolveShopId(options?.shopId),
              savedProduct.id,
              validatedPricing
            )
          : null;

      return {
        product: savedProduct,
        pricing: savedPricing,
        inventory: null,
      };
    },

    async updateProduct(
      barcode: string,
      input: ProductInput,
      pricing?: ShopProductPricingInput,
      options?: { shopId?: string }
    ): Promise<SaveProductWithPricingResult> {
      const validatedPricing = validatePricingBeforeWrite(pricing);
      const updatedProduct = await repository.updateConfirmedProduct(
        barcode,
        input
      );

      const activeShopId = resolveShopId(options?.shopId);
      let savedPricing: ShopProductPricing | null = null;
      if (shopPricingRepository) {
        const existingPricing = await shopPricingRepository.getByShopAndProduct(
          activeShopId,
          updatedProduct.id
        );
        const hasAnyPrice =
          validatedPricing.mrpInr !== null ||
          validatedPricing.sellingPriceInr !== null;

        if (hasAnyPrice || existingPricing) {
          savedPricing = await shopPricingRepository.upsertPricing(
            activeShopId,
            updatedProduct.id,
            validatedPricing
          );
        }
      }

      const inventory = stockRepository
        ? await stockRepository.getInventoryByShopAndProduct(
            activeShopId,
            updatedProduct.id
          )
        : null;

      return {
        product: updatedProduct,
        pricing: savedPricing,
        inventory,
      };
    },

    async recordStockIn(params: {
      productId: string;
      quantity: number;
      note?: string | null;
      shopId?: string;
    }): Promise<StockInResult> {
      if (!stockRepository) {
        throw new Error('Stock repository is not configured.');
      }

      return stockRepository.recordStockIn({
        shopId: resolveShopId(params.shopId),
        productId: params.productId,
        quantity: params.quantity,
        note: params.note,
      });
    },

    async recordQuickSale(params: {
      productId: string;
      note?: string | null;
      shopId?: string;
    }): Promise<SaleResult> {
      if (!stockRepository) {
        throw new Error('Stock repository is not configured.');
      }

      return stockRepository.recordSale({
        shopId: resolveShopId(params.shopId),
        productId: params.productId,
        quantity: 1,
        note: params.note,
      });
    },

    async confirmCartSale(params: {
      items: BillSaleItemInput[];
      note?: string | null;
      shopId?: string;
    }): Promise<BillSaleResult> {
      if (!stockRepository) {
        throw new Error('Stock repository is not configured.');
      }

      const activeShopId = resolveShopId(params.shopId);

      // Verify every item in the bill has a shop-specific selling price configured.
      if (shopPricingRepository) {
        for (const item of params.items) {
          const pricing = await shopPricingRepository.getByShopAndProduct(
            activeShopId,
            item.productId
          );
          if (
            !pricing ||
            pricing.sellingPriceInr === null ||
            pricing.sellingPriceInr <= 0
          ) {
            throw new ProductValidationError(
              'One or more items in the cart do not have a selling price. Set selling price in Inventory before confirming sale.'
            );
          }
        }
      }

      return stockRepository.recordBillSale({
        shopId: activeShopId,
        items: params.items,
        note: params.note,
      });
    },

    async listShopInventory(options?: {
      shopId?: string;
    }): Promise<ShopInventoryJoinedRow[]> {
      if (!stockRepository) {
        return [];
      }

      return stockRepository.listShopInventory(resolveShopId(options?.shopId));
    },
  };
}

export const defaultProductLookupService = createProductLookupService(
  createSqliteProductRepository(),
  createOpenFoodFactsProvider(),
  createSqliteShopPricingRepository(),
  createSqliteStockRepository()
);

export {
  DuplicateBarcodeError,
  InsufficientStockError,
  ProductValidationError,
};
