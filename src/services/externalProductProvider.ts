import type { Product } from '../types/product';

export type ExternalLookupResult =
  | {
      status: 'found';
      product: Product;
      isIncomplete: boolean;
    }
  | {
      status: 'not_found';
    }
  | {
      status: 'error';
      message: string;
      canRetry: boolean;
    };

export interface ExternalProductProvider {
  readonly name: string;
  lookupByBarcode(
    barcode: string,
    options?: { signal?: AbortSignal }
  ): Promise<ExternalLookupResult>;
}

interface OpenFoodFactsProductPayload {
  product_name?: unknown;
  brands?: unknown;
  brand_owner?: unknown;
  categories?: unknown;
  quantity?: unknown;
  manufacturing_places?: unknown;
  image_front_url?: unknown;
  image_url?: unknown;
}

interface OpenFoodFactsResponse {
  code?: unknown;
  status?: unknown;
  status_verbose?: unknown;
  product?: OpenFoodFactsProductPayload;
}

const OPEN_FOOD_FACTS_BASE_URL = 'https://world.openfoodfacts.org/api/v2/product';
const OPEN_FOOD_FACTS_FIELDS = [
  'code',
  'product_name',
  'brands',
  'brand_owner',
  'categories',
  'quantity',
  'manufacturing_places',
  'image_front_url',
  'image_url',
].join(',');
const DEFAULT_TIMEOUT_MS = 7000;
const APP_USER_AGENT =
  'LiquorInventoryApp/1.0 (https://github.com/local/inventory-app)';

function cleanText(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function cleanHttpUrl(value: unknown): string | null {
  const text = cleanText(value);
  if (!text) {
    return null;
  }
  return /^https?:\/\//i.test(text) ? text : null;
}

function cleanCategory(value: unknown): string | null {
  const text = cleanText(value);
  if (!text) {
    return null;
  }
  const cleanedSegments = text
    .split(',')
    .map((segment) => segment.trim().replace(/^[a-z]{2}:/i, '').trim())
    .filter((segment) => segment.length > 0);

  if (cleanedSegments.length === 0) {
    return null;
  }

  return cleanedSegments.join(', ');
}

function mapOpenFoodFactsProduct(
  barcode: string,
  payload: OpenFoodFactsProductPayload
): { product: Product; isIncomplete: boolean } {
  const now = new Date().toISOString();
  const name = cleanText(payload.product_name);
  const brand = cleanText(payload.brands);
  const category = cleanCategory(payload.categories);
  const bottleSize = cleanText(payload.quantity);
  // Only use brand_owner for manufacturer; manufacturing_places is typically a city/country.
  const manufacturer = cleanText(payload.brand_owner);
  const imageUrl =
    cleanHttpUrl(payload.image_front_url) ?? cleanHttpUrl(payload.image_url);

  const isIncomplete = !name || !brand || !category || !bottleSize;

  return {
    product: {
      id: `ext_off_${barcode}`,
      barcode,
      name,
      brand,
      category,
      bottleSize,
      manufacturer,
      imageUrl,
      dataSource: 'open_food_facts',
      verificationStatus: 'unverified',
      createdAt: now,
      updatedAt: now,
    },
    isIncomplete,
  };
}

function describeEmptyFieldReasons(
  barcode: string,
  payload: OpenFoodFactsProductPayload | null,
  mapped: Product | null,
  httpStatus: number,
  apiStatus: unknown
): Record<string, string> {
  if (!payload || !mapped) {
    const reason =
      httpStatus === 404 || apiStatus === 0
        ? 'Barcode not found in Open Food Facts (HTTP 404 / status 0)'
        : `No product payload returned (HTTP ${httpStatus})`;
    return {
      name: reason,
      brand: reason,
      category: reason,
      bottleSize: reason,
      manufacturer: reason,
      imageUrl: reason,
    };
  }

  const reasons: Record<string, string> = {};
  if (!mapped.name) {
    reasons.name = 'product_name was missing or empty in API response';
  }
  if (!mapped.brand) {
    reasons.brand = 'brands was missing or empty in API response';
  }
  if (!mapped.category) {
    reasons.category = 'categories was missing or empty in API response';
  }
  if (!mapped.bottleSize) {
    reasons.bottleSize = 'quantity was missing or empty in API response';
  }
  if (!mapped.manufacturer) {
    reasons.manufacturer =
      'brand_owner was missing or empty in API response (manufacturing_places is not used as manufacturer)';
  }
  if (!mapped.imageUrl) {
    reasons.imageUrl =
      'image_front_url and image_url were missing or invalid HTTP URLs';
  }
  if (Object.keys(reasons).length === 0) {
    reasons._summary = `All autofill fields populated for ${barcode}`;
  }
  return reasons;
}

function isDevRuntime(): boolean {
  return (globalThis as { __DEV__?: boolean }).__DEV__ === true;
}

function logDebug(event: string, details: Record<string, unknown>): void {
  if (isDevRuntime()) {
    console.log(`[ProductLookupDebug] ${event}`, details);
  }
}

/**
 * Open Food Facts API v2 provider.
 * Sends the required custom User-Agent header, requests only needed fields,
 * enforces a network timeout, and never invents missing fields.
 */
export function createOpenFoodFactsProvider(
  timeoutMs = DEFAULT_TIMEOUT_MS
): ExternalProductProvider {
  return {
    name: 'Open Food Facts',
    async lookupByBarcode(
      barcode: string,
      options?: { signal?: AbortSignal }
    ): Promise<ExternalLookupResult> {
      const normalizedBarcode = barcode.trim();
      if (!normalizedBarcode) {
        return { status: 'not_found' };
      }

      const controller = new AbortController();
      let timedOut = false;

      const onParentAbort = () => {
        controller.abort();
      };

      if (options?.signal) {
        if (options.signal.aborted) {
          return {
            status: 'error',
            message: 'Search was cancelled.',
            canRetry: true,
          };
        }
        if (typeof options.signal.addEventListener === 'function') {
          options.signal.addEventListener('abort', onParentAbort);
        }
      }

      const timeoutId = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);

      try {
        const url = `${OPEN_FOOD_FACTS_BASE_URL}/${encodeURIComponent(
          normalizedBarcode
        )}.json?fields=${OPEN_FOOD_FACTS_FIELDS}`;

        logDebug('Requesting Open Food Facts', {
          barcodeRequested: normalizedBarcode,
          url,
        });

        const response = await fetch(url, {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            'User-Agent': APP_USER_AGENT,
          },
          signal: controller.signal,
        });

        if (response.status === 404) {
          let notFoundBody: OpenFoodFactsResponse | null = null;
          try {
            notFoundBody = (await response.json()) as OpenFoodFactsResponse;
          } catch {
            notFoundBody = null;
          }

          logDebug('Open Food Facts Response (Not Found)', {
            barcodeRequested: normalizedBarcode,
            httpStatus: response.status,
            apiStatus: notFoundBody?.status ?? 0,
            statusVerbose: notFoundBody?.status_verbose ?? 'product not found',
            rawProductFields: null,
            parsedAutofillFields: null,
            emptyFieldReasons: describeEmptyFieldReasons(
              normalizedBarcode,
              null,
              null,
              response.status,
              notFoundBody?.status ?? 0
            ),
          });
          return { status: 'not_found' };
        }

        if (response.status === 429) {
          logDebug('Open Food Facts Rate Limited', {
            barcodeRequested: normalizedBarcode,
            httpStatus: response.status,
          });
          return {
            status: 'error',
            message:
              'Too many product searches right now. Please wait a moment and try again, or add the product manually.',
            canRetry: true,
          };
        }

        if (!response.ok) {
          logDebug('Open Food Facts HTTP Error', {
            barcodeRequested: normalizedBarcode,
            httpStatus: response.status,
          });
          return {
            status: 'error',
            message:
              'The online product database is temporarily unavailable. You can retry or add the product manually.',
            canRetry: true,
          };
        }

        const data = (await response.json()) as OpenFoodFactsResponse;

        if (data.status !== 1 || !data.product) {
          logDebug('Open Food Facts Response (No Product)', {
            barcodeRequested: normalizedBarcode,
            httpStatus: response.status,
            apiStatus: data.status ?? null,
            statusVerbose: data.status_verbose ?? null,
            rawProductFields: data.product ?? null,
            parsedAutofillFields: null,
            emptyFieldReasons: describeEmptyFieldReasons(
              normalizedBarcode,
              null,
              null,
              response.status,
              data.status
            ),
          });
          return { status: 'not_found' };
        }

        const { product, isIncomplete } = mapOpenFoodFactsProduct(
          normalizedBarcode,
          data.product
        );

        logDebug('Open Food Facts Response (Found)', {
          barcodeRequested: normalizedBarcode,
          httpStatus: response.status,
          apiStatus: data.status,
          statusVerbose: data.status_verbose ?? null,
          rawProductFields: {
            product_name: data.product.product_name ?? null,
            brands: data.product.brands ?? null,
            categories: data.product.categories ?? null,
            quantity: data.product.quantity ?? null,
            brand_owner: data.product.brand_owner ?? null,
            image_front_url: data.product.image_front_url ?? null,
            image_url: data.product.image_url ?? null,
          },
          parsedAutofillFields: {
            name: product.name,
            brand: product.brand,
            category: product.category,
            bottleSize: product.bottleSize,
            manufacturer: product.manufacturer,
            imageUrl: product.imageUrl,
            isIncomplete,
          },
          emptyFieldReasons: describeEmptyFieldReasons(
            normalizedBarcode,
            data.product,
            product,
            response.status,
            data.status
          ),
        });

        return {
          status: 'found',
          product,
          isIncomplete,
        };
      } catch (error) {
        if (options?.signal?.aborted) {
          return {
            status: 'error',
            message: 'Search was cancelled.',
            canRetry: true,
          };
        }

        if (timedOut || (error instanceof Error && error.name === 'AbortError')) {
          return {
            status: 'error',
            message:
              'Product search timed out. Check your internet connection, try again, or add the product manually.',
            canRetry: true,
          };
        }

        return {
          status: 'error',
          message:
            'Unable to connect to the online product database. Check your internet connection or add the product manually.',
          canRetry: true,
        };
      } finally {
        clearTimeout(timeoutId);
        if (typeof options?.signal?.removeEventListener === 'function') {
          options.signal.removeEventListener('abort', onParentAbort);
        }
      }
    },
  };
}
