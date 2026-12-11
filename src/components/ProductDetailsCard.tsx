import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { formatPriceInr } from '../services/productLookupService';
import type { ShopInventory, ShopProductPricing } from '../types/inventory';
import type { Product } from '../types/product';

interface ProductDetailsCardProps {
  product: Product;
  pricing?: ShopProductPricing | null;
  inventory?: ShopInventory | null;
  matchOrigin: 'local' | 'external';
  isIncompleteExternal?: boolean;
  justSavedMessage?: string | null;
  isSaving?: boolean;
  saveError?: string | null;
  onConfirmExternal?: () => void;
  onSellOneBottle?: () => void;
  onStockIn?: () => void;
  onEditDetails: () => void;
  onScanAgain: () => void;
  closeActionLabel?: string;
}

interface DetailRowProps {
  label: string;
  value: string | null;
}

function DetailRow({ label, value }: DetailRowProps) {
  if (!value) {
    return null;
  }

  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text selectable style={styles.detailValue}>
        {value}
      </Text>
    </View>
  );
}

export function ProductDetailsCard({
  product,
  pricing = null,
  inventory = null,
  matchOrigin,
  isIncompleteExternal = false,
  justSavedMessage = null,
  isSaving = false,
  saveError = null,
  onConfirmExternal,
  onSellOneBottle,
  onStockIn,
  onEditDetails,
  onScanAgain,
  closeActionLabel = 'Scan Again',
}: ProductDetailsCardProps) {
  const [imageLoadFailed, setImageLoadFailed] = useState<boolean>(false);
  const [confirmingSale, setConfirmingSale] = useState<boolean>(false);
  const saleTapGuardRef = useRef<boolean>(false);

  const availableQuantity = inventory?.availableQuantity ?? 0;
  const isOutOfStock = availableQuantity <= 0;

  useEffect(() => {
    setImageLoadFailed(false);
  }, [product.imageUrl]);

  useEffect(() => {
    setConfirmingSale(false);
    saleTapGuardRef.current = false;
  }, [product.id, availableQuantity, justSavedMessage, saveError]);

  if (!isSaving && saleTapGuardRef.current) {
    saleTapGuardRef.current = false;
  }

  const showConfirmAction =
    matchOrigin === 'external' &&
    !isIncompleteExternal &&
    Boolean(onConfirmExternal);

  const formattedMrp = formatPriceInr(pricing?.mrpInr);
  const formattedSellingPrice = formatPriceInr(pricing?.sellingPriceInr);

  const handleConfirmSalePress = () => {
    if (
      !onSellOneBottle ||
      isSaving ||
      isOutOfStock ||
      saleTapGuardRef.current
    ) {
      return;
    }
    saleTapGuardRef.current = true;
    onSellOneBottle();
  };

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.card}>
          {justSavedMessage ? (
            <View style={styles.savedBanner}>
              <Text style={styles.savedBannerText}>{justSavedMessage}</Text>
            </View>
          ) : null}

          <View
            style={[
              styles.badge,
              matchOrigin === 'local'
                ? styles.badgeConfirmed
                : isIncompleteExternal
                  ? styles.badgeWarning
                  : styles.badgeExternal,
            ]}
          >
            <Text
              style={[
                styles.badgeText,
                matchOrigin === 'local'
                  ? styles.badgeConfirmedText
                  : isIncompleteExternal
                    ? styles.badgeWarningText
                    : styles.badgeExternalText,
              ]}
            >
              {matchOrigin === 'local'
                ? 'Saved Product'
                : isIncompleteExternal
                  ? 'Incomplete Details Found'
                  : 'Online Match — Confirm Details'}
            </Text>
          </View>

          {product.imageUrl && !imageLoadFailed ? (
            <View style={styles.imageWrapper}>
              <Image
                source={{ uri: product.imageUrl }}
                style={styles.productImage}
                resizeMode="contain"
                onError={() => setImageLoadFailed(true)}
              />
            </View>
          ) : null}

          <Text style={styles.productName}>
            {product.name ?? 'Unnamed Product'}
          </Text>

          {matchOrigin === 'external' ? (
            <Text style={styles.noticeText}>
              {isIncompleteExternal
                ? 'Some required details are missing. Complete and verify the bottle details before saving.'
                : 'Found in the online product database. Confirm to save, or edit details and add your shop prices.'}
            </Text>
          ) : null}

          <View style={styles.detailsBox}>
            <DetailRow label="Brand" value={product.brand} />
            <DetailRow label="Category" value={product.category} />
            <DetailRow label="Bottle Size" value={product.bottleSize} />
            <DetailRow label="Manufacturer" value={product.manufacturer} />
            <DetailRow label="Barcode" value={product.barcode} />
          </View>

          {matchOrigin === 'local' ? (
            <View style={styles.pricingBox}>
              <Text style={styles.pricingTitle}>Your Shop Inventory & Pricing</Text>
              <DetailRow label="MRP" value={formattedMrp} />
              <DetailRow label="Selling Price" value={formattedSellingPrice} />
              <View style={[styles.detailRow, styles.detailRowLast]}>
                <View style={styles.stockRowHeader}>
                  <View>
                    <Text style={styles.detailLabel}>Available Quantity</Text>
                    <Text
                      style={[
                        styles.stockValue,
                        isOutOfStock && styles.stockValueOut,
                      ]}
                    >
                      {availableQuantity}
                    </Text>
                  </View>
                  {isOutOfStock ? (
                    <View style={styles.outOfStockPill}>
                      <Text style={styles.outOfStockPillText}>Out of Stock</Text>
                    </View>
                  ) : null}
                </View>
              </View>
            </View>
          ) : null}

          {saveError ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{saveError}</Text>
            </View>
          ) : null}

          {matchOrigin === 'local' && confirmingSale ? (
            <View style={styles.confirmBox}>
              <Text style={styles.confirmTitle}>Confirm sale of 1 bottle?</Text>
              <Text style={styles.confirmDetail}>
                {product.name ?? 'Product'}
                {product.bottleSize ? ` (${product.bottleSize})` : ''}
              </Text>
              <Text style={styles.confirmMath}>
                Stock: {availableQuantity} → {Math.max(0, availableQuantity - 1)}
                {formattedSellingPrice
                  ? `  •  Price: ${formattedSellingPrice}`
                  : ''}
              </Text>

              <View style={styles.confirmButtons}>
                <Pressable
                  accessibilityRole="button"
                  disabled={isSaving || isOutOfStock}
                  onPress={handleConfirmSalePress}
                  style={({ pressed }) => [
                    styles.confirmSaleButton,
                    (isSaving || isOutOfStock) && styles.buttonDisabled,
                    pressed && styles.buttonPressed,
                  ]}
                >
                  {isSaving ? (
                    <ActivityIndicator color="#052E16" />
                  ) : (
                    <Text style={styles.confirmSaleButtonText}>
                      Confirm Sale
                    </Text>
                  )}
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  disabled={isSaving}
                  onPress={() => setConfirmingSale(false)}
                  style={({ pressed }) => [
                    styles.secondaryButton,
                    pressed && styles.buttonPressed,
                  ]}
                >
                  <Text style={styles.secondaryButtonText}>Cancel</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={styles.buttonGroup}>
              {matchOrigin === 'local' && onSellOneBottle ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: isSaving || isOutOfStock }}
                  disabled={isSaving || isOutOfStock}
                  onPress={() => setConfirmingSale(true)}
                  style={({ pressed }) => [
                    styles.sellButton,
                    isOutOfStock && styles.sellButtonDisabled,
                    pressed && !isOutOfStock && styles.buttonPressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.sellButtonText,
                      isOutOfStock && styles.sellButtonTextDisabled,
                    ]}
                  >
                    {isOutOfStock ? 'Out of Stock' : 'Sell 1 Bottle'}
                  </Text>
                </Pressable>
              ) : null}

              {matchOrigin === 'local' && onStockIn ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={isSaving}
                  onPress={onStockIn}
                  style={({ pressed }) => [
                    styles.primaryButton,
                    pressed && styles.buttonPressed,
                  ]}
                >
                  <Text style={styles.primaryButtonText}>
                    Add Stock (Stock In)
                  </Text>
                </Pressable>
              ) : null}

              {showConfirmAction ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={isSaving}
                  onPress={onConfirmExternal}
                  style={({ pressed }) => [
                    styles.primaryButton,
                    isSaving && styles.buttonDisabled,
                    pressed && styles.buttonPressed,
                  ]}
                >
                  {isSaving ? (
                    <ActivityIndicator color="#0F172A" />
                  ) : (
                    <Text style={styles.primaryButtonText}>
                      Confirm & Save Product
                    </Text>
                  )}
                </Pressable>
              ) : null}

              {matchOrigin === 'external' && isIncompleteExternal ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={onEditDetails}
                  style={({ pressed }) => [
                    styles.primaryButton,
                    pressed && styles.buttonPressed,
                  ]}
                >
                  <Text style={styles.primaryButtonText}>
                    Complete & Save Details
                  </Text>
                </Pressable>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  disabled={isSaving}
                  onPress={onEditDetails}
                  style={({ pressed }) => [
                    styles.secondaryButton,
                    pressed && styles.buttonPressed,
                  ]}
                >
                  <Text style={styles.secondaryButtonText}>
                    Edit Details & Prices
                  </Text>
                </Pressable>
              )}

              <Pressable
                accessibilityRole="button"
                disabled={isSaving}
                onPress={onScanAgain}
                style={({ pressed }) => [
                  matchOrigin === 'local'
                    ? styles.secondaryButton
                    : styles.ghostButton,
                  pressed && styles.buttonPressed,
                ]}
              >
                <Text
                  style={
                    matchOrigin === 'local'
                      ? styles.secondaryButtonText
                      : styles.ghostButtonText
                  }
                >
                  {closeActionLabel}
                </Text>
              </Pressable>
            </View>
          )}
        </View>
      </ScrollView>
    </View>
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
    paddingHorizontal: 20,
    paddingTop: topInset,
    paddingBottom: 32,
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
  savedBanner: {
    backgroundColor: '#064E3B',
    borderWidth: 1,
    borderColor: '#10B981',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginBottom: 14,
  },
  savedBannerText: {
    color: '#A7F3D0',
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
  },
  badge: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    marginBottom: 14,
    borderWidth: 1,
  },
  badgeConfirmed: {
    backgroundColor: '#064E3B',
    borderColor: '#10B981',
  },
  badgeExternal: {
    backgroundColor: '#1E3A8A',
    borderColor: '#3B82F6',
  },
  badgeWarning: {
    backgroundColor: '#78350F',
    borderColor: '#F59E0B',
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  badgeConfirmedText: {
    color: '#6EE7B7',
  },
  badgeExternalText: {
    color: '#BFDBFE',
  },
  badgeWarningText: {
    color: '#FDE68A',
  },
  imageWrapper: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  productImage: {
    width: '100%',
    height: 160,
  },
  productName: {
    color: '#F8FAFC',
    fontSize: 22,
    fontWeight: '700',
    marginBottom: 10,
  },
  noticeText: {
    color: '#CBD5E1',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 14,
  },
  detailsBox: {
    backgroundColor: '#0F172A',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#334155',
    marginBottom: 14,
  },
  pricingBox: {
    backgroundColor: '#0F172A',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 6,
    borderWidth: 1,
    borderColor: '#334155',
    marginBottom: 18,
  },
  pricingTitle: {
    color: '#FBBF24',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  detailRow: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  detailRowLast: {
    borderBottomWidth: 0,
  },
  detailLabel: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 3,
  },
  detailValue: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '600',
  },
  stockRowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  stockValue: {
    color: '#34D399',
    fontSize: 22,
    fontWeight: '700',
  },
  stockValueOut: {
    color: '#F87171',
  },
  outOfStockPill: {
    backgroundColor: '#7F1D1D',
    borderWidth: 1,
    borderColor: '#EF4444',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  outOfStockPillText: {
    color: '#FECACA',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  confirmBox: {
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#10B981',
    borderRadius: 12,
    padding: 16,
  },
  confirmTitle: {
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 6,
  },
  confirmDetail: {
    color: '#CBD5E1',
    fontSize: 14,
    marginBottom: 4,
  },
  confirmMath: {
    color: '#6EE7B7',
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 14,
  },
  confirmButtons: {
    gap: 10,
  },
  confirmSaleButton: {
    backgroundColor: '#10B981',
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 10,
    alignItems: 'center',
  },
  confirmSaleButtonText: {
    color: '#052E16',
    fontSize: 16,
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
  },
  sellButton: {
    backgroundColor: '#10B981',
    paddingVertical: 15,
    paddingHorizontal: 20,
    borderRadius: 10,
    alignItems: 'center',
  },
  sellButtonDisabled: {
    backgroundColor: '#334155',
    borderWidth: 1,
    borderColor: '#475569',
  },
  sellButtonText: {
    color: '#052E16',
    fontSize: 17,
    fontWeight: '700',
  },
  sellButtonTextDisabled: {
    color: '#94A3B8',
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
  ghostButton: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignItems: 'center',
  },
  ghostButtonText: {
    color: '#CBD5E1',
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
