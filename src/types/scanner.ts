import type { BarcodeType } from 'expo-camera';

/**
 * Barcode symbologies supported by Phase 1 of the bottle scanner.
 */
export type SupportedBarcodeType = Extract<
  BarcodeType,
  'ean13' | 'ean8' | 'upc_a' | 'upc_e' | 'code128'
>;

export type BarcodeFormatLabel =
  | 'EAN-13'
  | 'EAN-8'
  | 'UPC-A'
  | 'UPC-E'
  | 'Code 128';

export interface ScanResult {
  rawValue: string;
  format: SupportedBarcodeType;
  formatLabel: BarcodeFormatLabel;
  scannedAt: string;
}

export type ScannerStatus =
  | 'initializing'
  | 'ready'
  | 'scanned'
  | 'error';

export type ScannerErrorCode =
  | 'PERMISSION_DENIED'
  | 'PERMISSION_BLOCKED'
  | 'CAMERA_UNAVAILABLE'
  | 'CAMERA_INIT_ERROR'
  | 'UNSUPPORTED_BARCODE'
  | 'INVALID_BARCODE';

export interface ScannerError {
  code: ScannerErrorCode;
  title: string;
  message: string;
  recoverable: boolean;
}
