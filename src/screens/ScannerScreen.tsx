import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import {
  CameraView,
  useCameraPermissions,
  type BarcodeScanningResult,
  type BarcodeType,
  type CameraMountError,
} from 'expo-camera';

import {
  CartBillModal,
  type CompletedBillSummary,
} from '../components/CartBillModal';
import { ManualProductForm } from '../components/ManualProductForm';
import { PermissionPrompt } from '../components/PermissionPrompt';
import { ProductDetailsCard } from '../components/ProductDetailsCard';
import { ProductLookupStatusCard } from '../components/ProductLookupStatusCard';
import {
  ScannerOverlay,
  type ScanFeedbackBanner,
} from '../components/ScannerOverlay';
import {
  SUPPORTED_BARCODE_TYPES,
  createScanDeduplicator,
  validateBarcodeScan,
} from '../services/barcodeScannerService';
import {
  addProductToCart,
  computeCartSummary,
  formatCurrencyInr,
  removeCartItem,
  updateCartItemQuantity,
} from '../services/cartService';
import {
  DuplicateBarcodeError,
  InsufficientStockError,
  ProductValidationError,
  defaultProductLookupService,
} from '../services/productLookupService';
import { useScanSuccessSound } from '../services/scanSoundService';
import type { CartItem } from '../types/cart';
import type {
  ShopProductPricing,
  ShopProductPricingInput,
} from '../types/inventory';
import type { Product, ProductInput } from '../types/product';
import type { ScannerError, ScannerStatus } from '../types/scanner';

const BARCODE_TYPES: BarcodeType[] = [...SUPPORTED_BARCODE_TYPES];
const ERROR_BANNER_TIMEOUT_MS = 3500;
const FEEDBACK_BANNER_TIMEOUT_MS = 4000;
const SEARCHING_MODAL_DELAY_MS = 300;
const DUPLICATE_SCAN_COOLDOWN_MS = 1800;

type ScannerFlowState =
  | { step: 'scanning' }
  | { step: 'cart' }
  | {
      step: 'found_local';
      product: Product;
      pricing: ShopProductPricing | null;
      justSavedMessage: string | null;
    }
  | { step: 'found_external'; product: Product; isIncomplete: boolean }
  | { step: 'not_found'; barcode: string }
  | {
      step: 'lookup_error';
      barcode: string;
      message: string;
      canRetry: boolean;
    }
  | {
      step: 'manual_entry';
      barcode: string;
      initialProduct: Product | null;
      initialPricing: ShopProductPricing | null;
      autofillNotice: string | null;
      mode: 'create' | 'edit';
    };

export interface ScannerScreenProps {
  cartItems?: CartItem[];
  onChangeCartItems?: (nextItems: CartItem[]) => void;
  onInventoryChanged?: () => void;
  onNavigateToInventory?: () => void;
}

export function ScannerScreen({
  cartItems = [],
  onChangeCartItems,
  onInventoryChanged,
  onNavigateToInventory,
}: ScannerScreenProps = {}) {
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const playScanBeep = useScanSuccessSound();
  const [isWebCameraAvailable, setIsWebCameraAvailable] = useState<boolean>(
    Platform.OS !== 'web'
  );
  const [isCheckingAvailability, setIsCheckingAvailability] = useState<boolean>(
    Platform.OS === 'web'
  );
  const [cameraReady, setCameraReady] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<ScannerError | null>(null);
  const [scanError, setScanError] = useState<ScannerError | null>(null);
  const [scanFeedback, setScanFeedback] = useState<ScanFeedbackBanner | null>(
    null
  );
  const [searchingBarcode, setSearchingBarcode] = useState<string | null>(null);
  const [showSearchingOverlay, setShowSearchingOverlay] =
    useState<boolean>(false);
  const [flowState, setFlowState] = useState<ScannerFlowState>({
    step: 'scanning',
  });
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [completedBill, setCompletedBill] =
    useState<CompletedBillSummary | null>(null);
  const [torchEnabled, setTorchEnabled] = useState<boolean>(false);
  const [cameraInstanceKey, setCameraInstanceKey] = useState<number>(0);

  // Synchronous refs prevent duplicate camera frame processing and double bill submits.
  const isScanLockedRef = useRef<boolean>(false);
  const isConfirmingBillRef = useRef<boolean>(false);
  const deduplicatorRef = useRef(
    createScanDeduplicator(DUPLICATE_SCAN_COOLDOWN_MS)
  );
  const cartItemsRef = useRef<CartItem[]>(cartItems);
  cartItemsRef.current = cartItems;

  const errorTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const feedbackTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const searchingDelayRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lookupAbortRef = useRef<AbortController | null>(null);

  const clearTimers = useCallback(() => {
    if (errorTimeoutRef.current) {
      clearTimeout(errorTimeoutRef.current);
      errorTimeoutRef.current = null;
    }
    if (feedbackTimeoutRef.current) {
      clearTimeout(feedbackTimeoutRef.current);
      feedbackTimeoutRef.current = null;
    }
    if (searchingDelayRef.current) {
      clearTimeout(searchingDelayRef.current);
      searchingDelayRef.current = null;
    }
  }, []);

  const abortPendingLookup = useCallback(() => {
    if (lookupAbortRef.current) {
      lookupAbortRef.current.abort();
      lookupAbortRef.current = null;
    }
    if (searchingDelayRef.current) {
      clearTimeout(searchingDelayRef.current);
      searchingDelayRef.current = null;
    }
    setSearchingBarcode(null);
    setShowSearchingOverlay(false);
  }, []);

  useEffect(() => {
    return () => {
      clearTimers();
      abortPendingLookup();
    };
  }, [abortPendingLookup, clearTimers]);

  useEffect(() => {
    if (Platform.OS !== 'web') {
      return;
    }

    let cancelled = false;
    CameraView.isAvailableAsync()
      .then((available) => {
        if (cancelled) {
          return;
        }
        setIsWebCameraAvailable(available);
        if (!available) {
          setCameraError({
            code: 'CAMERA_UNAVAILABLE',
            title: 'Camera not available',
            message:
              'No camera was detected on this device. Please use an Android phone with a working camera.',
            recoverable: false,
          });
        }
      })
      .catch(() => {
        if (cancelled) {
          return;
        }
        setIsWebCameraAvailable(false);
        setCameraError({
          code: 'CAMERA_UNAVAILABLE',
          title: 'Camera not available',
          message: 'Unable to access camera hardware on this device.',
          recoverable: false,
        });
      })
      .finally(() => {
        if (!cancelled) {
          setIsCheckingAvailability(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Re-check camera permission when the shopkeeper returns from Android Settings.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void getPermission();
      }
    });

    return () => {
      subscription.remove();
    };
  }, [getPermission]);

  const handleRequestPermission = useCallback(async () => {
    try {
      await requestPermission();
    } catch {
      setCameraError({
        code: 'CAMERA_INIT_ERROR',
        title: 'Could not check camera permission',
        message:
          'Something went wrong while requesting camera permission. Please try again.',
        recoverable: true,
      });
    }
  }, [requestPermission]);

  const handleCameraReady = useCallback(() => {
    setCameraReady(true);
    setCameraError(null);
  }, []);

  const handleMountError = useCallback(
    (event: CameraMountError) => {
      abortPendingLookup();
      setCameraReady(false);
      isScanLockedRef.current = false;
      isConfirmingBillRef.current = false;
      const rawMessage = event?.message?.trim() ?? '';
      const isUnavailable =
        /unavailable|no camera|not found|disconnected/i.test(rawMessage);

      setCameraError({
        code: isUnavailable ? 'CAMERA_UNAVAILABLE' : 'CAMERA_INIT_ERROR',
        title: isUnavailable ? 'Camera unavailable' : 'Could not start camera',
        message: isUnavailable
          ? 'No working rear camera was found on this device.'
          : 'The camera failed to open. Close any other app using the camera and try again.',
        recoverable: true,
      });
    },
    [abortPendingLookup]
  );

  const handleRetryCamera = useCallback(() => {
    clearTimers();
    abortPendingLookup();
    isScanLockedRef.current = false;
    isConfirmingBillRef.current = false;
    deduplicatorRef.current.reset();
    setCameraError(null);
    setScanError(null);
    setScanFeedback(null);
    setSaveError(null);
    setCompletedBill(null);
    setIsSaving(false);
    setFlowState({ step: 'scanning' });
    setCameraReady(false);
    setCameraInstanceKey((prev) => prev + 1);
  }, [abortPendingLookup, clearTimers]);

  const showTransientScanError = useCallback((error: ScannerError) => {
    if (errorTimeoutRef.current) {
      clearTimeout(errorTimeoutRef.current);
    }
    setScanError(error);
    errorTimeoutRef.current = setTimeout(() => {
      setScanError(null);
      errorTimeoutRef.current = null;
    }, ERROR_BANNER_TIMEOUT_MS);
  }, []);

  const showTransientFeedback = useCallback((banner: ScanFeedbackBanner) => {
    if (feedbackTimeoutRef.current) {
      clearTimeout(feedbackTimeoutRef.current);
    }
    setScanFeedback(banner);
    feedbackTimeoutRef.current = setTimeout(() => {
      setScanFeedback(null);
      feedbackTimeoutRef.current = null;
    }, FEEDBACK_BANNER_TIMEOUT_MS);
  }, []);

  const resumeContinuousScanning = useCallback(() => {
    if (errorTimeoutRef.current) {
      clearTimeout(errorTimeoutRef.current);
      errorTimeoutRef.current = null;
    }
    abortPendingLookup();
    setScanError(null);
    setSaveError(null);
    setCompletedBill(null);
    setIsSaving(false);
    isConfirmingBillRef.current = false;
    setFlowState({ step: 'scanning' });
    isScanLockedRef.current = false;
  }, [abortPendingLookup]);

  const runProductLookup = useCallback(
    async (barcode: string) => {
      abortPendingLookup();
      const controller = new AbortController();
      lookupAbortRef.current = controller;

      setSaveError(null);
      setSearchingBarcode(barcode);
      searchingDelayRef.current = setTimeout(() => {
        setShowSearchingOverlay(true);
      }, SEARCHING_MODAL_DELAY_MS);

      try {
        const result = await defaultProductLookupService.identifyByBarcode(
          barcode,
          { signal: controller.signal }
        );

        if (controller.signal.aborted) {
          return;
        }

        if (searchingDelayRef.current) {
          clearTimeout(searchingDelayRef.current);
          searchingDelayRef.current = null;
        }
        setSearchingBarcode(null);
        setShowSearchingOverlay(false);
        lookupAbortRef.current = null;

        switch (result.status) {
          case 'found_local': {
            const availableQty = result.inventory?.availableQuantity ?? 0;
            const sellingPriceInr = result.pricing?.sellingPriceInr ?? null;
            const cartOutcome = addProductToCart(cartItemsRef.current, {
              product: result.product,
              sellingPriceInr,
              availableQuantity: availableQty,
            });

            const productLabel = [
              result.product.name ?? result.product.barcode,
              result.product.bottleSize,
            ]
              .filter(Boolean)
              .join(' • ');

            if (cartOutcome.ok) {
              playScanBeep();
              cartItemsRef.current = cartOutcome.items;
              onChangeCartItems?.(cartOutcome.items);

              if (sellingPriceInr === null || sellingPriceInr <= 0) {
                showTransientFeedback({
                  tone: 'warning',
                  title: `Added ${productLabel} (Price missing)`,
                  subtitle: `Cart Qty: ${cartOutcome.addedItem.quantity} • Set selling price in Inventory before confirming bill.`,
                });
              } else {
                showTransientFeedback({
                  tone: 'success',
                  title: `Added: ${productLabel}`,
                  subtitle: `Cart Qty: ${cartOutcome.addedItem.quantity} • ${formatCurrencyInr(sellingPriceInr)} each • Stock: ${availableQty}`,
                });
              }
            } else {
              showTransientFeedback({
                tone: 'error',
                title:
                  cartOutcome.reason === 'OUT_OF_STOCK'
                    ? 'Out of Stock'
                    : 'Stock Limit Reached',
                subtitle: cartOutcome.message,
              });
            }

            // Prepare scanner immediately for the next bottle.
            isScanLockedRef.current = false;
            return;
          }

          case 'found_external':
            if (result.isIncomplete) {
              setFlowState({
                step: 'manual_entry',
                barcode: result.product.barcode,
                initialProduct: result.product,
                initialPricing: null,
                autofillNotice:
                  'This product is not registered yet. Available details were autofilled—complete missing fields to register it before selling.',
                mode: 'create',
              });
              return;
            }
            setFlowState({
              step: 'found_external',
              product: result.product,
              isIncomplete: result.isIncomplete,
            });
            return;

          case 'not_found':
            setFlowState({
              step: 'not_found',
              barcode: result.barcode,
            });
            return;

          case 'error':
            setFlowState({
              step: 'lookup_error',
              barcode: result.barcode,
              message: result.message,
              canRetry: result.canRetry,
            });
            return;
        }
      } catch {
        if (controller.signal.aborted) {
          return;
        }
        if (searchingDelayRef.current) {
          clearTimeout(searchingDelayRef.current);
          searchingDelayRef.current = null;
        }
        setSearchingBarcode(null);
        setShowSearchingOverlay(false);
        lookupAbortRef.current = null;
        setFlowState({
          step: 'lookup_error',
          barcode,
          message:
            'Unexpected error while searching for this product. You can retry or register it manually.',
          canRetry: true,
        });
      }
    },
    [abortPendingLookup, onChangeCartItems, playScanBeep, showTransientFeedback]
  );

  const handleBarcodeScanned = useCallback(
    (scanningResult: BarcodeScanningResult) => {
      if (isScanLockedRef.current || flowState.step !== 'scanning') {
        return;
      }

      const rawData = scanningResult.data ?? '';
      const rawType = scanningResult.type ?? '';

      if (deduplicatorRef.current.shouldIgnore(rawData, rawType)) {
        return;
      }

      const outcome = validateBarcodeScan(scanningResult);
      deduplicatorRef.current.record(rawData, rawType);

      if (!outcome.ok) {
        showTransientScanError(outcome.error);
        return;
      }

      isScanLockedRef.current = true;
      if (errorTimeoutRef.current) {
        clearTimeout(errorTimeoutRef.current);
        errorTimeoutRef.current = null;
      }
      setScanError(null);
      void runProductLookup(outcome.result.rawValue);
    },
    [flowState.step, runProductLookup, showTransientScanError]
  );

  const handleConfirmExternal = useCallback(async () => {
    if (flowState.step !== 'found_external') {
      return;
    }

    setIsSaving(true);
    setSaveError(null);

    try {
      const saved = await defaultProductLookupService.confirmExternalProduct(
        flowState.product
      );
      setFlowState({
        step: 'found_local',
        product: saved.product,
        pricing: saved.pricing,
        justSavedMessage:
          'Product registered! Add stock and selling price in Inventory before selling.',
      });
      onInventoryChanged?.();
    } catch (error) {
      if (error instanceof DuplicateBarcodeError) {
        setSaveError('This barcode is already saved in your catalog.');
      } else if (error instanceof ProductValidationError) {
        setSaveError(error.message);
      } else {
        setSaveError('Could not save product locally. Please try again.');
      }
    } finally {
      setIsSaving(false);
    }
  }, [flowState, onInventoryChanged]);

  const handleSaveManualOrEdited = useCallback(
    async (input: ProductInput, pricingInput: ShopProductPricingInput) => {
      if (flowState.step !== 'manual_entry') {
        return;
      }

      setIsSaving(true);
      setSaveError(null);

      try {
        const saved =
          flowState.mode === 'edit'
            ? await defaultProductLookupService.updateProduct(
                flowState.barcode,
                input,
                pricingInput
              )
            : await defaultProductLookupService.registerManualProduct(
                input,
                pricingInput
              );

        setFlowState({
          step: 'found_local',
          product: saved.product,
          pricing: saved.pricing,
          justSavedMessage:
            flowState.mode === 'edit'
              ? 'Product details and prices updated!'
              : 'Product registered! Add stock from Inventory before selling.',
        });
        onInventoryChanged?.();
      } catch (error) {
        if (error instanceof DuplicateBarcodeError) {
          setSaveError(
            'A product with this barcode is already saved. Scan again to use it.'
          );
        } else if (error instanceof ProductValidationError) {
          setSaveError(error.message);
        } else {
          setSaveError('Could not save product. Please try again.');
        }
      } finally {
        setIsSaving(false);
      }
    },
    [flowState, onInventoryChanged]
  );

  const handleUpdateCartQuantity = useCallback(
    (productId: string, nextQuantity: number): string | null => {
      const outcome = updateCartItemQuantity(
        cartItemsRef.current,
        productId,
        nextQuantity
      );
      if (!outcome.ok) {
        return outcome.message;
      }
      cartItemsRef.current = outcome.items;
      onChangeCartItems?.(outcome.items);
      return null;
    },
    [onChangeCartItems]
  );

  const handleRemoveCartItem = useCallback(
    (productId: string) => {
      const next = removeCartItem(cartItemsRef.current, productId);
      cartItemsRef.current = next;
      onChangeCartItems?.(next);
    },
    [onChangeCartItems]
  );

  const handleClearCart = useCallback(() => {
    cartItemsRef.current = [];
    onChangeCartItems?.([]);
    setSaveError(null);
  }, [onChangeCartItems]);

  const handleConfirmBillSale = useCallback(async () => {
    if (isConfirmingBillRef.current || cartItemsRef.current.length === 0) {
      return;
    }

    const snapshotItems = [...cartItemsRef.current];
    const summary = computeCartSummary(snapshotItems);
    if (!summary.canConfirmSale) {
      setSaveError(
        'Ensure all items have a valid selling price and sufficient stock.'
      );
      return;
    }

    isConfirmingBillRef.current = true;
    setIsSaving(true);
    setSaveError(null);

    try {
      await defaultProductLookupService.confirmCartSale({
        items: snapshotItems.map((item) => ({
          productId: item.product.id,
          quantity: item.quantity,
        })),
      });

      cartItemsRef.current = [];
      onChangeCartItems?.([]);
      onInventoryChanged?.();
      setCompletedBill({
        items: snapshotItems,
        totalUnits: summary.totalUnits,
        grandTotalInr: summary.grandTotalInr,
      });
    } catch (error) {
      // Preserve cart items on failure so shopkeeper can edit or retry.
      if (
        error instanceof InsufficientStockError ||
        error instanceof ProductValidationError
      ) {
        setSaveError(error.message);
      } else {
        setSaveError(
          'Could not complete sale. Your cart was preserved—please try again.'
        );
      }
    } finally {
      isConfirmingBillRef.current = false;
      setIsSaving(false);
    }
  }, [onChangeCartItems, onInventoryChanged]);

  const handleToggleTorch = useCallback(() => {
    setTorchEnabled((prev) => !prev);
  }, []);

  if (
    !permission ||
    isCheckingAvailability ||
    !isWebCameraAvailable ||
    !permission.granted ||
    cameraError
  ) {
    return (
      <PermissionPrompt
        isChecking={!permission || isCheckingAvailability}
        canAskAgain={permission?.canAskAgain ?? true}
        cameraError={cameraError}
        onRequestPermission={handleRequestPermission}
        onRetryCamera={handleRetryCamera}
      />
    );
  }

  const cartSummary = computeCartSummary(cartItems);
  const isScanningActive = flowState.step === 'scanning';
  const isLookupBusy = Boolean(searchingBarcode);
  const scannerStatus: ScannerStatus = isLookupBusy
    ? 'scanned'
    : scanError
      ? 'error'
      : cameraReady
        ? 'ready'
        : 'initializing';

  const isScanningPaused =
    !isScanningActive || !cameraReady || showSearchingOverlay;

  return (
    <View style={styles.container}>
      <CameraView
        key={cameraInstanceKey}
        style={StyleSheet.absoluteFill}
        facing="back"
        enableTorch={torchEnabled}
        barcodeScannerSettings={{
          barcodeTypes: BARCODE_TYPES,
        }}
        onCameraReady={handleCameraReady}
        onMountError={handleMountError}
        onBarcodeScanned={isScanningPaused ? undefined : handleBarcodeScanned}
      />

      <ScannerOverlay
        status={scannerStatus}
        torchEnabled={torchEnabled}
        scanError={scanError}
        scanFeedback={scanFeedback}
        cartCount={cartSummary.totalUnits}
        cartTotalInr={cartSummary.grandTotalInr}
        onToggleTorch={handleToggleTorch}
        onOpenCart={() => {
          abortPendingLookup();
          isScanLockedRef.current = true;
          setSaveError(null);
          setCompletedBill(null);
          setFlowState({ step: 'cart' });
        }}
      />

      {showSearchingOverlay && searchingBarcode ? (
        <ProductLookupStatusCard
          mode="searching"
          barcode={searchingBarcode}
          onScanAgain={resumeContinuousScanning}
        />
      ) : null}

      {flowState.step === 'cart' ? (
        <CartBillModal
          items={cartItems}
          isConfirming={isSaving}
          confirmError={saveError}
          completedBill={completedBill}
          onUpdateQuantity={handleUpdateCartQuantity}
          onRemoveItem={handleRemoveCartItem}
          onClearCart={handleClearCart}
          onConfirmSale={() => {
            void handleConfirmBillSale();
          }}
          onOpenInventory={
            onNavigateToInventory
              ? () => {
                  resumeContinuousScanning();
                  onNavigateToInventory();
                }
              : undefined
          }
          onClose={resumeContinuousScanning}
        />
      ) : null}

      {flowState.step === 'not_found' ? (
        <ProductLookupStatusCard
          mode="not_found"
          barcode={flowState.barcode}
          onAddManually={() => {
            setSaveError(null);
            setFlowState({
              step: 'manual_entry',
              barcode: flowState.barcode,
              initialProduct: null,
              initialPricing: null,
              autofillNotice: null,
              mode: 'create',
            });
          }}
          onScanAgain={resumeContinuousScanning}
        />
      ) : null}

      {flowState.step === 'lookup_error' ? (
        <ProductLookupStatusCard
          mode="error"
          barcode={flowState.barcode}
          errorMessage={flowState.message}
          canRetry={flowState.canRetry}
          onRetry={() => {
            void runProductLookup(flowState.barcode);
          }}
          onAddManually={() => {
            setSaveError(null);
            setFlowState({
              step: 'manual_entry',
              barcode: flowState.barcode,
              initialProduct: null,
              initialPricing: null,
              autofillNotice: null,
              mode: 'create',
            });
          }}
          onScanAgain={resumeContinuousScanning}
        />
      ) : null}

      {flowState.step === 'found_local' ? (
        <ProductDetailsCard
          product={flowState.product}
          pricing={flowState.pricing}
          matchOrigin="local"
          justSavedMessage={flowState.justSavedMessage}
          closeActionLabel="Back to Scanner"
          onEditDetails={() => {
            setSaveError(null);
            setFlowState({
              step: 'manual_entry',
              barcode: flowState.product.barcode,
              initialProduct: flowState.product,
              initialPricing: flowState.pricing,
              autofillNotice: null,
              mode: 'edit',
            });
          }}
          onScanAgain={resumeContinuousScanning}
        />
      ) : null}

      {flowState.step === 'found_external' ? (
        <ProductDetailsCard
          product={flowState.product}
          matchOrigin="external"
          isIncompleteExternal={flowState.isIncomplete}
          isSaving={isSaving}
          saveError={saveError}
          onConfirmExternal={() => {
            void handleConfirmExternal();
          }}
          onEditDetails={() => {
            setSaveError(null);
            setFlowState({
              step: 'manual_entry',
              barcode: flowState.product.barcode,
              initialProduct: flowState.product,
              initialPricing: null,
              autofillNotice:
                'Autofilled from online catalog. Edit details and add your shop prices below.',
              mode: 'create',
            });
          }}
          onScanAgain={resumeContinuousScanning}
        />
      ) : null}

      {flowState.step === 'manual_entry' ? (
        <ManualProductForm
          key={`${flowState.barcode}_${flowState.mode}`}
          barcode={flowState.barcode}
          initialProduct={flowState.initialProduct}
          initialPricing={flowState.initialPricing}
          autofillNotice={flowState.autofillNotice}
          mode={flowState.mode}
          isSaving={isSaving}
          saveError={saveError}
          onSave={(input, pricingInput) => {
            void handleSaveManualOrEdited(input, pricingInput);
          }}
          onCancel={resumeContinuousScanning}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
});
