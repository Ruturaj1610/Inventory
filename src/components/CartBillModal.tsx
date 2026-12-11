import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  computeCartSummary,
  formatCurrencyInr,
  getCartLineTotal,
} from '../services/cartService';
import type { CartItem } from '../types/cart';

export interface CompletedBillSummary {
  items: CartItem[];
  totalUnits: number;
  grandTotalInr: number;
}

interface CartBillModalProps {
  items: CartItem[];
  isConfirming: boolean;
  confirmError: string | null;
  completedBill: CompletedBillSummary | null;
  onUpdateQuantity: (productId: string, nextQuantity: number) => string | null;
  onRemoveItem: (productId: string) => void;
  onClearCart: () => void;
  onConfirmSale: () => void;
  onOpenInventory?: () => void;
  onClose: () => void;
}

export function CartBillModal({
  items,
  isConfirming,
  confirmError,
  completedBill,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
  onConfirmSale,
  onOpenInventory,
  onClose,
}: CartBillModalProps) {
  const [quantityWarning, setQuantityWarning] = useState<string | null>(null);
  const [confirmingClear, setConfirmingClear] = useState<boolean>(false);
  const confirmTapGuardRef = useRef<boolean>(false);

  if (!isConfirming && confirmTapGuardRef.current) {
    confirmTapGuardRef.current = false;
  }

  const summary = computeCartSummary(items);
  const hasInsufficientStockItem = items.some(
    (item) => item.quantity > item.availableQuantity
  );

  const handleConfirmPress = () => {
    if (!summary.canConfirmSale || isConfirming || confirmTapGuardRef.current) {
      return;
    }
    confirmTapGuardRef.current = true;
    onConfirmSale();
  };

  if (completedBill) {
    return (
      <View style={styles.container}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.card}>
            <View style={styles.successBadge}>
              <Text style={styles.successBadgeText}>Sale Confirmed</Text>
            </View>
            <Text style={styles.heading}>Bill Completed</Text>
            <Text style={styles.subtitle}>
              Sold {completedBill.totalUnits} bottle(s). Inventory stock and
              sale history have been updated.
            </Text>

            <View style={styles.billBox}>
              <Text style={styles.billTitle}>Sales Receipt</Text>
              {completedBill.items.map((item) => {
                const unitPrice = formatCurrencyInr(item.sellingPriceInr);
                const lineTotal = formatCurrencyInr(getCartLineTotal(item));
                return (
                  <View key={item.product.id} style={styles.billLine}>
                    <Text style={styles.billLineText}>
                      {item.product.name ?? item.product.barcode} | Qty{' '}
                      {item.quantity} | {unitPrice} |{' '}
                      <Text style={styles.billLineTotal}>{lineTotal}</Text>
                    </Text>
                  </View>
                );
              })}

              <View style={styles.grandTotalRow}>
                <Text style={styles.grandTotalLabel}>Grand Total</Text>
                <Text style={styles.grandTotalValue}>
                  {formatCurrencyInr(completedBill.grandTotalInr)}
                </Text>
              </View>
              <Text style={styles.receiptDisclaimer}>
                Internal sales receipt — not a tax invoice
              </Text>
            </View>

            <Pressable
              accessibilityRole="button"
              onPress={onClose}
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && styles.buttonPressed,
              ]}
            >
              <Text style={styles.primaryButtonText}>Start Next Sale</Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.topHeader}>
        <View>
          <Text style={styles.headerTitle}>
            Cart ({summary.totalUnits})
          </Text>
          <Text style={styles.headerSub}>
            {summary.distinctItems} product(s) •{' '}
            {formatCurrencyInr(summary.grandTotalInr)}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          disabled={isConfirming}
          onPress={onClose}
          style={({ pressed }) => [
            styles.headerCloseButton,
            pressed && styles.buttonPressed,
          ]}
        >
          <Text style={styles.headerCloseText}>Back to Scan</Text>
        </Pressable>
      </View>

      {items.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyHeading}>Cart is empty</Text>
          <Text style={styles.emptyText}>
            Scan bottle barcodes on the Scan screen to add items to this bill.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.buttonPressed,
            ]}
          >
            <Text style={styles.primaryButtonText}>Scan Bottles</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContentList}
          showsVerticalScrollIndicator={false}
        >
          {quantityWarning ? (
            <View style={styles.warningBox}>
              <Text style={styles.warningText}>{quantityWarning}</Text>
            </View>
          ) : null}

          {items.map((item) => {
            const hasPrice =
              item.sellingPriceInr !== null && item.sellingPriceInr > 0;
            const lineTotal = getCartLineTotal(item);
            const atMaxStock = item.quantity >= item.availableQuantity;
            const exceedsStock = item.quantity > item.availableQuantity;

            return (
              <View key={item.product.id} style={styles.itemCard}>
                <View style={styles.itemHeaderRow}>
                  <View style={styles.itemTitleWrap}>
                    <Text style={styles.itemName}>
                      {item.product.name ?? item.product.barcode}
                    </Text>
                    <Text style={styles.itemMeta}>
                      {[
                        item.product.bottleSize,
                        `Stock: ${item.availableQuantity}`,
                      ]
                        .filter(Boolean)
                        .join(' • ')}
                    </Text>
                  </View>

                  <Pressable
                    accessibilityRole="button"
                    disabled={isConfirming}
                    onPress={() => {
                      setQuantityWarning(null);
                      onRemoveItem(item.product.id);
                    }}
                    style={styles.removeButton}
                  >
                    <Text style={styles.removeButtonText}>Remove</Text>
                  </Pressable>
                </View>

                {!hasPrice ? (
                  <View style={styles.missingPriceTag}>
                    <Text style={styles.missingPriceText}>
                      Selling price missing — enter price in Inventory before
                      confirming sale.
                    </Text>
                  </View>
                ) : null}

                {exceedsStock ? (
                  <View style={styles.missingPriceTag}>
                    <Text style={styles.missingPriceText}>
                      Cart quantity exceeds available stock (
                      {item.availableQuantity}). Reduce quantity to continue.
                    </Text>
                  </View>
                ) : null}

                <View style={styles.itemControlsRow}>
                  <View style={styles.priceBlock}>
                    <Text style={styles.smallLabel}>Selling Price</Text>
                    <Text style={styles.unitPriceText}>
                      {hasPrice
                        ? formatCurrencyInr(item.sellingPriceInr)
                        : 'Missing'}
                    </Text>
                  </View>

                  <View style={styles.stepper}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={isConfirming}
                      onPress={() => {
                        setQuantityWarning(null);
                        onUpdateQuantity(item.product.id, item.quantity - 1);
                      }}
                      style={styles.stepperButton}
                    >
                      <Text style={styles.stepperButtonText}>−</Text>
                    </Pressable>
                    <Text style={styles.stepperQty}>{item.quantity}</Text>
                    <Pressable
                      accessibilityRole="button"
                      disabled={isConfirming || atMaxStock}
                      onPress={() => {
                        const err = onUpdateQuantity(
                          item.product.id,
                          item.quantity + 1
                        );
                        setQuantityWarning(err);
                      }}
                      style={[
                        styles.stepperButton,
                        atMaxStock && styles.stepperButtonDisabled,
                      ]}
                    >
                      <Text
                        style={[
                          styles.stepperButtonText,
                          atMaxStock && styles.stepperButtonTextDisabled,
                        ]}
                      >
                        +
                      </Text>
                    </Pressable>
                  </View>

                  <View style={styles.lineTotalBlock}>
                    <Text style={styles.smallLabel}>Line Total</Text>
                    <Text style={styles.lineTotalText}>
                      {lineTotal !== null ? formatCurrencyInr(lineTotal) : '—'}
                    </Text>
                  </View>
                </View>
              </View>
            );
          })}

          <View style={styles.billBox}>
            <Text style={styles.billTitle}>Bill Preview</Text>
            {items.map((item) => {
              const unitPrice =
                item.sellingPriceInr !== null && item.sellingPriceInr > 0
                  ? formatCurrencyInr(item.sellingPriceInr)
                  : 'Price missing';
              const lineTotal =
                item.sellingPriceInr !== null && item.sellingPriceInr > 0
                  ? formatCurrencyInr(getCartLineTotal(item))
                  : '—';

              return (
                <View key={item.product.id} style={styles.billLine}>
                  <Text style={styles.billLineText}>
                    {item.product.name ?? item.product.barcode} | Qty{' '}
                    {item.quantity} | {unitPrice} |{' '}
                    <Text style={styles.billLineTotal}>{lineTotal}</Text>
                  </Text>
                </View>
              );
            })}

            <View style={styles.grandTotalRow}>
              <Text style={styles.grandTotalLabel}>Grand Total</Text>
              <Text style={styles.grandTotalValue}>
                {formatCurrencyInr(summary.grandTotalInr)}
              </Text>
            </View>
            <Text style={styles.receiptDisclaimer}>
              Internal sales receipt — not a tax invoice
            </Text>
          </View>

          {summary.missingPriceItems.length > 0 ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>
                Selling price is missing for{' '}
                {summary.missingPriceItems
                  .map((i) => i.product.name ?? i.product.barcode)
                  .join(', ')}
                . Set the selling price in Inventory before confirming this
                sale.
              </Text>
              {onOpenInventory ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={onOpenInventory}
                  style={styles.inlineInventoryButton}
                >
                  <Text style={styles.inlineInventoryButtonText}>
                    Go to Inventory
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {hasInsufficientStockItem ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>
                Adjust quantities that exceed available stock before confirming.
              </Text>
            </View>
          ) : null}

          {confirmError ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{confirmError}</Text>
            </View>
          ) : null}

          {confirmingClear ? (
            <View style={styles.clearConfirmBox}>
              <Text style={styles.clearConfirmText}>
                Clear all items from cart?
              </Text>
              <View style={styles.clearConfirmButtons}>
                <Pressable
                  accessibilityRole="button"
                  disabled={isConfirming}
                  onPress={() => {
                    setConfirmingClear(false);
                    setQuantityWarning(null);
                    onClearCart();
                  }}
                  style={styles.dangerButton}
                >
                  <Text style={styles.dangerButtonText}>Yes, Clear Cart</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setConfirmingClear(false)}
                  style={styles.secondaryButton}
                >
                  <Text style={styles.secondaryButtonText}>Keep Cart</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={styles.actionGroup}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{
                  disabled: !summary.canConfirmSale || isConfirming,
                }}
                disabled={!summary.canConfirmSale || isConfirming}
                onPress={handleConfirmPress}
                style={({ pressed }) => [
                  styles.confirmSaleButton,
                  (!summary.canConfirmSale || isConfirming) &&
                    styles.buttonDisabled,
                  pressed && summary.canConfirmSale && styles.buttonPressed,
                ]}
              >
                {isConfirming ? (
                  <ActivityIndicator color="#052E16" />
                ) : (
                  <Text style={styles.confirmSaleButtonText}>
                    Confirm Sale ({formatCurrencyInr(summary.grandTotalInr)})
                  </Text>
                )}
              </Pressable>

              <Pressable
                accessibilityRole="button"
                disabled={isConfirming}
                onPress={() => setConfirmingClear(true)}
                style={({ pressed }) => [
                  styles.secondaryButton,
                  pressed && styles.buttonPressed,
                ]}
              >
                <Text style={styles.secondaryButtonText}>Clear Cart</Text>
              </Pressable>
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const topInset =
  Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) + 12 : 52;

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 30,
    elevation: 30,
    backgroundColor: '#0F172A',
    paddingTop: topInset,
  },
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  headerTitle: {
    color: '#F8FAFC',
    fontSize: 22,
    fontWeight: '700',
  },
  headerSub: {
    color: '#94A3B8',
    fontSize: 13,
    marginTop: 2,
  },
  headerCloseButton: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
  },
  headerCloseText: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '600',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
  },
  scrollContentList: {
    padding: 16,
    paddingBottom: 32,
    gap: 12,
  },
  card: {
    backgroundColor: '#1E293B',
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: '#334155',
  },
  successBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#064E3B',
    borderWidth: 1,
    borderColor: '#10B981',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    marginBottom: 12,
  },
  successBadgeText: {
    color: '#6EE7B7',
    fontSize: 12,
    fontWeight: '700',
  },
  heading: {
    color: '#F8FAFC',
    fontSize: 22,
    fontWeight: '700',
    marginBottom: 6,
  },
  subtitle: {
    color: '#CBD5E1',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 16,
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 28,
    gap: 12,
  },
  emptyHeading: {
    color: '#F8FAFC',
    fontSize: 20,
    fontWeight: '700',
  },
  emptyText: {
    color: '#94A3B8',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 8,
  },
  itemCard: {
    backgroundColor: '#1E293B',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#334155',
    gap: 10,
  },
  itemHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  itemTitleWrap: {
    flex: 1,
  },
  itemName: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '700',
  },
  itemMeta: {
    color: '#94A3B8',
    fontSize: 13,
    marginTop: 2,
  },
  removeButton: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#334155',
  },
  removeButtonText: {
    color: '#FCA5A5',
    fontSize: 12,
    fontWeight: '700',
  },
  missingPriceTag: {
    backgroundColor: '#7F1D1D',
    borderWidth: 1,
    borderColor: '#EF4444',
    borderRadius: 8,
    padding: 8,
  },
  missingPriceText: {
    color: '#FECACA',
    fontSize: 12,
    fontWeight: '600',
  },
  itemControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#334155',
    paddingTop: 10,
    gap: 8,
  },
  priceBlock: {
    minWidth: 72,
  },
  smallLabel: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '600',
    marginBottom: 2,
  },
  unitPriceText: {
    color: '#E2E8F0',
    fontSize: 14,
    fontWeight: '700',
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0F172A',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#334155',
  },
  stepperButton: {
    width: 38,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperButtonDisabled: {
    opacity: 0.35,
  },
  stepperButtonText: {
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '700',
  },
  stepperButtonTextDisabled: {
    color: '#64748B',
  },
  stepperQty: {
    color: '#FBBF24',
    fontSize: 16,
    fontWeight: '700',
    minWidth: 28,
    textAlign: 'center',
  },
  lineTotalBlock: {
    alignItems: 'flex-end',
    minWidth: 76,
  },
  lineTotalText: {
    color: '#34D399',
    fontSize: 15,
    fontWeight: '700',
  },
  billBox: {
    backgroundColor: '#0F172A',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#334155',
    marginBottom: 4,
  },
  billTitle: {
    color: '#FBBF24',
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 10,
  },
  billLine: {
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  billLineText: {
    color: '#E2E8F0',
    fontSize: 14,
    lineHeight: 20,
  },
  billLineTotal: {
    color: '#F8FAFC',
    fontWeight: '700',
  },
  grandTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 12,
    marginTop: 4,
  },
  grandTotalLabel: {
    color: '#F8FAFC',
    fontSize: 17,
    fontWeight: '700',
  },
  grandTotalValue: {
    color: '#34D399',
    fontSize: 22,
    fontWeight: '700',
  },
  receiptDisclaimer: {
    color: '#64748B',
    fontSize: 12,
    marginTop: 10,
  },
  warningBox: {
    backgroundColor: '#78350F',
    borderWidth: 1,
    borderColor: '#F59E0B',
    borderRadius: 10,
    padding: 12,
  },
  warningText: {
    color: '#FDE68A',
    fontSize: 13,
    fontWeight: '600',
  },
  errorBox: {
    backgroundColor: '#7F1D1D',
    borderWidth: 1,
    borderColor: '#EF4444',
    borderRadius: 10,
    padding: 12,
    gap: 10,
  },
  errorText: {
    color: '#FEE2E2',
    fontSize: 13,
    lineHeight: 19,
  },
  inlineInventoryButton: {
    alignSelf: 'flex-start',
    backgroundColor: '#F59E0B',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  inlineInventoryButtonText: {
    color: '#0F172A',
    fontSize: 13,
    fontWeight: '700',
  },
  clearConfirmBox: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#EF4444',
    borderRadius: 12,
    padding: 14,
    gap: 10,
  },
  clearConfirmText: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '700',
  },
  clearConfirmButtons: {
    gap: 8,
  },
  actionGroup: {
    gap: 10,
  },
  confirmSaleButton: {
    backgroundColor: '#10B981',
    paddingVertical: 15,
    paddingHorizontal: 20,
    borderRadius: 10,
    alignItems: 'center',
  },
  confirmSaleButtonText: {
    color: '#052E16',
    fontSize: 16,
    fontWeight: '700',
  },
  primaryButton: {
    backgroundColor: '#F59E0B',
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 10,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: '#0F172A',
    fontSize: 16,
    fontWeight: '700',
  },
  secondaryButton: {
    backgroundColor: '#334155',
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 10,
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '600',
  },
  dangerButton: {
    backgroundColor: '#DC2626',
    paddingVertical: 13,
    paddingHorizontal: 20,
    borderRadius: 10,
    alignItems: 'center',
  },
  dangerButtonText: {
    color: '#FEF2F2',
    fontSize: 15,
    fontWeight: '700',
  },
  buttonPressed: {
    opacity: 0.82,
  },
  buttonDisabled: {
    opacity: 0.45,
  },
});
