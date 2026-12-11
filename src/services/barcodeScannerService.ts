import type { BarcodeScanningResult } from 'expo-camera';

import type {
  BarcodeFormatLabel,
  ScanResult,
  ScannerError,
  SupportedBarcodeType,
} from '../types/scanner';

export const SUPPORTED_BARCODE_TYPES: readonly SupportedBarcodeType[] = [
  'ean13',
  'ean8',
  'upc_a',
  'upc_e',
  'code128',
] as const;

export const BARCODE_FORMAT_LABELS: Record<
  SupportedBarcodeType,
  BarcodeFormatLabel
> = {
  ean13: 'EAN-13',
  ean8: 'EAN-8',
  upc_a: 'UPC-A',
  upc_e: 'UPC-E',
  code128: 'Code 128',
};

const SUPPORTED_TYPE_SET = new Set<string>(SUPPORTED_BARCODE_TYPES);

const NUMERIC_ONLY_REGEX = /^\d+$/;

export type BarcodeValidationOutcome =
  | { ok: true; result: ScanResult }
  | { ok: false; error: ScannerError };

export function isSupportedBarcodeType(
  type: string
): type is SupportedBarcodeType {
  return SUPPORTED_TYPE_SET.has(type);
}

export function formatBarcodeTypeLabel(
  type: SupportedBarcodeType
): BarcodeFormatLabel {
  return BARCODE_FORMAT_LABELS[type];
}

function isValidDataForFormat(
  format: SupportedBarcodeType,
  value: string
): boolean {
  if (!value) {
    return false;
  }

  switch (format) {
    case 'ean13':
      return value.length === 13 && NUMERIC_ONLY_REGEX.test(value);
    case 'ean8':
      return value.length === 8 && NUMERIC_ONLY_REGEX.test(value);
    case 'upc_a':
      return value.length === 12 && NUMERIC_ONLY_REGEX.test(value);
    case 'upc_e':
      return (
        value.length >= 6 &&
        value.length <= 8 &&
        NUMERIC_ONLY_REGEX.test(value)
      );
    case 'code128':
      // Code 128 supports alphanumeric/ASCII payloads; reject whitespace-only reads.
      return value.trim().length > 0;
  }
}

/**
 * Validates raw camera scan output against supported retail/liquor barcode formats.
 * Does not perform product lookup; product mapping belongs to a separate service.
 */
export function validateBarcodeScan(
  scan: Pick<BarcodeScanningResult, 'type' | 'data'>
): BarcodeValidationOutcome {
  const normalizedType = typeof scan.type === 'string' ? scan.type.trim().toLowerCase() : '';
  const rawValue = typeof scan.data === 'string' ? scan.data.trim() : '';

  if (!isSupportedBarcodeType(normalizedType)) {
    return {
      ok: false,
      error: {
        code: 'UNSUPPORTED_BARCODE',
        title: 'Unsupported barcode type',
        message:
          'This barcode format is not supported. Please scan an EAN-13, EAN-8, UPC-A, UPC-E, or Code 128 barcode.',
        recoverable: true,
      },
    };
  }

  if (!isValidDataForFormat(normalizedType, rawValue)) {
    return {
      ok: false,
      error: {
        code: 'INVALID_BARCODE',
        title: 'Unreadable barcode',
        message:
          'The barcode could not be read clearly. Hold the bottle steady in good light and try again.',
        recoverable: true,
      },
    };
  }

  return {
    ok: true,
    result: {
      rawValue,
      format: normalizedType,
      formatLabel: formatBarcodeTypeLabel(normalizedType),
      scannedAt: new Date().toISOString(),
    },
  };
}

/**
 * Prevents repeated processing of identical barcode frames while the camera is active.
 */
export interface ScanDeduplicator {
  shouldIgnore(rawValue: string, format: string, nowMs?: number): boolean;
  record(rawValue: string, format: string, nowMs?: number): void;
  reset(): void;
}

export function createScanDeduplicator(
  cooldownMs = 1500
): ScanDeduplicator {
  let lastKey: string | null = null;
  let lastTimestampMs = 0;

  const makeKey = (rawValue: string, format: string): string =>
    `${format}:${rawValue}`;

  return {
    shouldIgnore(rawValue: string, format: string, nowMs = Date.now()): boolean {
      if (!lastKey) {
        return false;
      }
      const key = makeKey(rawValue, format);
      return key === lastKey && nowMs - lastTimestampMs < cooldownMs;
    },
    record(rawValue: string, format: string, nowMs = Date.now()): void {
      lastKey = makeKey(rawValue, format);
      lastTimestampMs = nowMs;
    },
    reset(): void {
      lastKey = null;
      lastTimestampMs = 0;
    },
  };
}
