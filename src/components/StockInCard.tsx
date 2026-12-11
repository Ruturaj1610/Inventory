import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  formatPriceInr,
  parseStockInQuantityInput,
} from '../services/productLookupService';
import type { ShopInventory, ShopProductPricing } from '../types/inventory';
import type { Product } from '../types/product';

interface StockInCardProps {
  product: Product;
  pricing: ShopProductPricing | null;
  inventory: ShopInventory | null;
  isSubmitting: boolean;
  submitError: string | null;
  onConfirmStockIn: (quantity: number, note: string | null) => void;
  onCancel: () => void;
}

const COMMON_CASE_QUANTITIES = [6, 12, 24, 48];

export function StockInCard({
  product,
  pricing,
  inventory,
  isSubmitting,
  submitError,
  onConfirmStockIn,
  onCancel,
}: StockInCardProps) {
  const [quantityText, setQuantityText] = useState<string>('');
  const [noteText, setNoteText] = useState<string>('');
  const [quantityError, setQuantityError] = useState<string | null>(null);
  const localSubmitGuardRef = useRef<boolean>(false);

  const currentQuantity = inventory?.availableQuantity ?? 0;
  const parsedPreview = parseStockInQuantityInput(quantityText);
  const previewQuantity = parsedPreview.ok ? parsedPreview.value : null;
  const updatedPreviewQuantity =
    previewQuantity !== null ? currentQuantity + previewQuantity : null;

  const formattedMrp = formatPriceInr(pricing?.mrpInr);
  const formattedSellingPrice = formatPriceInr(pricing?.sellingPriceInr);

  const handleQuantityChange = (text: string) => {
    setQuantityText(text);
    if (quantityError) {
      setQuantityError(null);
    }
  };

  const handleSubmit = () => {
    if (isSubmitting || localSubmitGuardRef.current) {
      return;
    }

    const validation = parseStockInQuantityInput(quantityText);
    if (!validation.ok) {
      setQuantityError(validation.error);
      return;
    }

    localSubmitGuardRef.current = true;
    setQuantityError(null);
    const trimmedNote = noteText.trim() || null;
    onConfirmStockIn(validation.value, trimmedNote);
  };

  // Release local tap guard once parent finishes submitting
  if (!isSubmitting && localSubmitGuardRef.current) {
    localSubmitGuardRef.current = false;
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.card}>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>Stock In (Add Received Bottles)</Text>
          </View>

          <Text style={styles.productName}>
            {product.name ?? 'Unnamed Product'}
          </Text>

          <View style={styles.summaryBox}>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Bottle Size</Text>
              <Text style={styles.summaryValue}>
                {product.bottleSize ?? '—'}
              </Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Barcode</Text>
              <Text style={styles.summaryValue}>{product.barcode}</Text>
            </View>
            {formattedMrp ? (
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>MRP</Text>
                <Text style={styles.summaryValue}>{formattedMrp}</Text>
              </View>
            ) : null}
            {formattedSellingPrice ? (
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Selling Price</Text>
                <Text style={styles.summaryValue}>{formattedSellingPrice}</Text>
              </View>
            ) : null}
            <View style={[styles.summaryRow, styles.summaryRowLast]}>
              <Text style={styles.summaryLabel}>Current Available Stock</Text>
              <Text style={styles.currentStockValue}>{currentQuantity}</Text>
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Quantity Received *</Text>
            <View style={styles.chipRow}>
              {COMMON_CASE_QUANTITIES.map((qty) => {
                const selected = quantityText.trim() === String(qty);
                return (
                  <Pressable
                    key={qty}
                    disabled={isSubmitting}
                    onPress={() => handleQuantityChange(String(qty))}
                    style={[styles.chip, selected && styles.chipSelected]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        selected && styles.chipTextSelected,
                      ]}
                    >
                      +{qty}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <TextInput
              value={quantityText}
              onChangeText={handleQuantityChange}
              placeholder="Enter received quantity (e.g., 12)"
              placeholderTextColor="#64748B"
              style={[styles.input, quantityError && styles.inputError]}
              keyboardType="number-pad"
              editable={!isSubmitting}
              returnKeyType="done"
            />
            {quantityError ? (
              <Text style={styles.fieldError}>{quantityError}</Text>
            ) : null}
          </View>

          {updatedPreviewQuantity !== null ? (
            <View style={styles.previewBox}>
              <Text style={styles.previewLabel}>Updated Stock Preview</Text>
              <Text style={styles.previewMath}>
                {currentQuantity} + {previewQuantity} ={' '}
                <Text style={styles.previewTotal}>{updatedPreviewQuantity}</Text>{' '}
                bottles
              </Text>
            </View>
          ) : null}

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Note (Optional)</Text>
            <TextInput
              value={noteText}
              onChangeText={setNoteText}
              placeholder="e.g., Case received / Invoice #104"
              placeholderTextColor="#64748B"
              style={styles.input}
              editable={!isSubmitting}
            />
          </View>

          {submitError ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{submitError}</Text>
            </View>
          ) : null}

          <View style={styles.buttonGroup}>
            <Pressable
              accessibilityRole="button"
              disabled={isSubmitting}
              onPress={handleSubmit}
              style={({ pressed }) => [
                styles.primaryButton,
                isSubmitting && styles.buttonDisabled,
                pressed && styles.buttonPressed,
              ]}
            >
              {isSubmitting ? (
                <ActivityIndicator color="#0F172A" />
              ) : (
                <Text style={styles.primaryButtonText}>Confirm Stock In</Text>
              )}
            </Pressable>

            <Pressable
              accessibilityRole="button"
              disabled={isSubmitting}
              onPress={onCancel}
              style={({ pressed }) => [
                styles.secondaryButton,
                isSubmitting && styles.buttonDisabled,
                pressed && styles.buttonPressed,
              ]}
            >
              <Text style={styles.secondaryButtonText}>Back to Product</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const topInset =
  Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) + 16 : 56;

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 20,
    elevation: 20,
    backgroundColor: '#0F172A',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 18,
    paddingTop: topInset,
    paddingBottom: 36,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    backgroundColor: '#1E293B',
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: '#334155',
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: '#064E3B',
    borderWidth: 1,
    borderColor: '#10B981',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    marginBottom: 12,
  },
  badgeText: {
    color: '#6EE7B7',
    fontSize: 12,
    fontWeight: '700',
  },
  productName: {
    color: '#F8FAFC',
    fontSize: 22,
    fontWeight: '700',
    marginBottom: 14,
  },
  summaryBox: {
    backgroundColor: '#0F172A',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: '#334155',
    marginBottom: 18,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
    gap: 12,
  },
  summaryRowLast: {
    borderBottomWidth: 0,
  },
  summaryLabel: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '600',
  },
  summaryValue: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '600',
    flexShrink: 1,
    textAlign: 'right',
  },
  currentStockValue: {
    color: '#FBBF24',
    fontSize: 18,
    fontWeight: '700',
  },
  fieldGroup: {
    marginBottom: 16,
  },
  label: {
    color: '#E2E8F0',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 8,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  chip: {
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#475569',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  chipSelected: {
    backgroundColor: '#F59E0B',
    borderColor: '#F59E0B',
  },
  chipText: {
    color: '#E2E8F0',
    fontSize: 14,
    fontWeight: '700',
  },
  chipTextSelected: {
    color: '#0F172A',
  },
  input: {
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#F8FAFC',
    fontSize: 16,
  },
  inputError: {
    borderColor: '#EF4444',
  },
  fieldError: {
    color: '#FCA5A5',
    fontSize: 13,
    marginTop: 6,
  },
  previewBox: {
    backgroundColor: '#064E3B',
    borderWidth: 1,
    borderColor: '#10B981',
    borderRadius: 10,
    padding: 12,
    marginBottom: 16,
  },
  previewLabel: {
    color: '#A7F3D0',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  previewMath: {
    color: '#ECFDF5',
    fontSize: 16,
    fontWeight: '600',
  },
  previewTotal: {
    color: '#FDE68A',
    fontSize: 18,
    fontWeight: '700',
  },
  errorBox: {
    backgroundColor: '#7F1D1D',
    borderWidth: 1,
    borderColor: '#EF4444',
    borderRadius: 10,
    padding: 12,
    marginBottom: 14,
  },
  errorText: {
    color: '#FEE2E2',
    fontSize: 14,
    lineHeight: 20,
  },
  buttonGroup: {
    gap: 10,
    marginTop: 4,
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
  buttonPressed: {
    opacity: 0.82,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
});
