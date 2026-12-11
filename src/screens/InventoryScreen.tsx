import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { ManualProductForm } from '../components/ManualProductForm';
import { ProductDetailsCard } from '../components/ProductDetailsCard';
import { StockInCard } from '../components/StockInCard';
import {
  LOW_STOCK_MAX_THRESHOLD,
  buildInventoryDashboardItems,
  computeInventorySummary,
  filterInventoryItems,
  getStockStatus,
} from '../services/inventoryDashboardService';
import {
  DuplicateBarcodeError,
  InsufficientStockError,
  ProductValidationError,
  defaultProductLookupService,
  formatPriceInr,
} from '../services/productLookupService';
import type {
  InventoryDashboardItem,
  InventoryFilter,
  ShopProductPricingInput,
  StockStatus,
} from '../types/inventory';
import type { ProductInput } from '../types/product';

interface InventoryScreenProps {
  refreshToken: number;
  onInventoryChanged?: () => void;
  onNavigateToScan?: () => void;
}

type InventoryModalState =
  | { step: 'list' }
  | {
      step: 'details';
      item: InventoryDashboardItem;
      justSavedMessage: string | null;
    }
  | { step: 'stock_in'; item: InventoryDashboardItem }
  | { step: 'edit'; item: InventoryDashboardItem };

const FILTER_OPTIONS: ReadonlyArray<{ key: InventoryFilter; label: string }> = [
  { key: 'all', label: 'All Products' },
  { key: 'in_stock', label: 'In Stock' },
  { key: 'low_stock', label: 'Low Stock' },
  { key: 'out_of_stock', label: 'Out of Stock' },
];

function getStatusBadgeLabel(status: StockStatus): string {
  switch (status) {
    case 'in_stock':
      return 'In Stock';
    case 'low_stock':
      return 'Low Stock';
    case 'out_of_stock':
      return 'Out of Stock';
  }
}

export function InventoryScreen({
  refreshToken,
  onInventoryChanged,
  onNavigateToScan,
}: InventoryScreenProps) {
  const [items, setItems] = useState<InventoryDashboardItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeFilter, setActiveFilter] = useState<InventoryFilter>('all');
  const [modalState, setModalState] = useState<InventoryModalState>({
    step: 'list',
  });
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const isStockSubmittingRef = useRef<boolean>(false);
  const isSaleSubmittingRef = useRef<boolean>(false);

  const loadInventory = useCallback(async () => {
    setLoadError(null);
    try {
      const rows = await defaultProductLookupService.listShopInventory();
      setItems(buildInventoryDashboardItems(rows, LOW_STOCK_MAX_THRESHOLD));
    } catch {
      setLoadError('Could not load saved inventory from local storage.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInventory();
  }, [loadInventory, refreshToken]);

  const summary = useMemo(() => computeInventorySummary(items), [items]);

  const filteredItems = useMemo(
    () =>
      filterInventoryItems(items, {
        query: searchQuery,
        filter: activeFilter,
      }),
    [items, searchQuery, activeFilter]
  );

  const handleConfirmStockIn = useCallback(
    async (quantity: number, note: string | null) => {
      if (modalState.step !== 'stock_in' || isStockSubmittingRef.current) {
        return;
      }

      isStockSubmittingRef.current = true;
      setIsSaving(true);
      setSaveError(null);

      try {
        const result = await defaultProductLookupService.recordStockIn({
          productId: modalState.item.product.id,
          quantity,
          note,
        });

        const updatedQty = result.inventory.availableQuantity;
        const updatedItem: InventoryDashboardItem = {
          ...modalState.item,
          inventory: result.inventory,
          availableQuantity: updatedQty,
          stockStatus: getStockStatus(updatedQty, LOW_STOCK_MAX_THRESHOLD),
        };

        setModalState({
          step: 'details',
          item: updatedItem,
          justSavedMessage: `Added ${result.movement.quantity} bottles. Updated stock: ${updatedQty}`,
        });
        await loadInventory();
        onInventoryChanged?.();
      } catch (error) {
        if (error instanceof ProductValidationError) {
          setSaveError(error.message);
        } else {
          setSaveError('Could not update stock. Please try again.');
        }
      } finally {
        isStockSubmittingRef.current = false;
        setIsSaving(false);
      }
    },
    [loadInventory, modalState, onInventoryChanged]
  );

  const handleQuickSaleOneBottle = useCallback(async () => {
    if (modalState.step !== 'details' || isSaleSubmittingRef.current) {
      return;
    }

    isSaleSubmittingRef.current = true;
    setIsSaving(true);
    setSaveError(null);

    try {
      const result = await defaultProductLookupService.recordQuickSale({
        productId: modalState.item.product.id,
      });

      const updatedQty = result.inventory.availableQuantity;
      const updatedItem: InventoryDashboardItem = {
        ...modalState.item,
        inventory: result.inventory,
        availableQuantity: updatedQty,
        stockStatus: getStockStatus(updatedQty, LOW_STOCK_MAX_THRESHOLD),
      };

      setModalState({
        step: 'details',
        item: updatedItem,
        justSavedMessage: `Sold 1 bottle. Updated stock: ${updatedQty}`,
      });
      await loadInventory();
      onInventoryChanged?.();
    } catch (error) {
      if (error instanceof InsufficientStockError) {
        setSaveError(error.message);
      } else if (error instanceof ProductValidationError) {
        setSaveError(error.message);
      } else {
        setSaveError('Could not record sale. Please try again.');
      }
    } finally {
      isSaleSubmittingRef.current = false;
      setIsSaving(false);
    }
  }, [loadInventory, modalState, onInventoryChanged]);

  const handleSaveEdit = useCallback(
    async (input: ProductInput, pricingInput: ShopProductPricingInput) => {
      if (modalState.step !== 'edit') {
        return;
      }

      setIsSaving(true);
      setSaveError(null);

      try {
        const saved = await defaultProductLookupService.updateProduct(
          modalState.item.product.barcode,
          input,
          pricingInput
        );

        const availableQuantity = saved.inventory?.availableQuantity ?? 0;
        const updatedItem: InventoryDashboardItem = {
          product: saved.product,
          pricing: saved.pricing,
          inventory: saved.inventory,
          availableQuantity,
          stockStatus: getStockStatus(
            availableQuantity,
            LOW_STOCK_MAX_THRESHOLD
          ),
        };

        setModalState({
          step: 'details',
          item: updatedItem,
          justSavedMessage: 'Product details and prices updated!',
        });
        await loadInventory();
        onInventoryChanged?.();
      } catch (error) {
        if (error instanceof DuplicateBarcodeError) {
          setSaveError('Another product already uses this barcode.');
        } else if (error instanceof ProductValidationError) {
          setSaveError(error.message);
        } else {
          setSaveError('Could not update product details. Please try again.');
        }
      } finally {
        setIsSaving(false);
      }
    },
    [loadInventory, modalState, onInventoryChanged]
  );

  const renderProductRow = useCallback(
    ({ item }: { item: InventoryDashboardItem }) => {
      const mrpText = formatPriceInr(item.pricing?.mrpInr);
      const sellingText = formatPriceInr(item.pricing?.sellingPriceInr);

      return (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setSaveError(null);
            setModalState({
              step: 'details',
              item,
              justSavedMessage: null,
            });
          }}
          style={({ pressed }) => [
            styles.productCard,
            pressed && styles.cardPressed,
          ]}
        >
          <View style={styles.productTopRow}>
            <View style={styles.productTitleCol}>
              <Text style={styles.productName} numberOfLines={2}>
                {item.product.name ?? 'Unnamed Product'}
              </Text>
              <Text style={styles.productSub}>
                {[item.product.brand, item.product.bottleSize]
                  .filter(Boolean)
                  .join(' • ')}
              </Text>
            </View>

            <View
              style={[
                styles.qtyBadge,
                item.stockStatus === 'in_stock' && styles.qtyBadgeInStock,
                item.stockStatus === 'low_stock' && styles.qtyBadgeLowStock,
                item.stockStatus === 'out_of_stock' && styles.qtyBadgeOutOfStock,
              ]}
            >
              <Text
                style={[
                  styles.qtyNumber,
                  item.stockStatus === 'in_stock' && styles.qtyTextInStock,
                  item.stockStatus === 'low_stock' && styles.qtyTextLowStock,
                  item.stockStatus === 'out_of_stock' && styles.qtyTextOutOfStock,
                ]}
              >
                {item.availableQuantity}
              </Text>
              <Text
                style={[
                  styles.qtyStatusLabel,
                  item.stockStatus === 'in_stock' && styles.qtyTextInStock,
                  item.stockStatus === 'low_stock' && styles.qtyTextLowStock,
                  item.stockStatus === 'out_of_stock' && styles.qtyTextOutOfStock,
                ]}
              >
                {getStatusBadgeLabel(item.stockStatus)}
              </Text>
            </View>
          </View>

          <View style={styles.metaRow}>
            <Text style={styles.barcodeText}>Barcode: {item.product.barcode}</Text>
          </View>

          <View style={styles.priceRow}>
            <Text style={styles.priceText}>
              MRP: <Text style={styles.priceValue}>{mrpText ?? '—'}</Text>
            </Text>
            <Text style={styles.priceText}>
              Selling:{' '}
              <Text style={styles.priceValue}>{sellingText ?? '—'}</Text>
            </Text>
          </View>
        </Pressable>
      );
    },
    []
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Shop Inventory</Text>
          <Text style={styles.headerSubtitle}>
            Offline local catalog & stock
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setIsLoading(true);
            void loadInventory();
          }}
          style={({ pressed }) => [
            styles.refreshButton,
            pressed && styles.buttonPressed,
          ]}
        >
          <Text style={styles.refreshButtonText}>Refresh</Text>
        </Pressable>
      </View>

      <View style={styles.summaryRow}>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryValue}>{summary.totalProducts}</Text>
          <Text style={styles.summaryLabel}>Products</Text>
        </View>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryValue}>
            {summary.totalAvailableBottles}
          </Text>
          <Text style={styles.summaryLabel}>Bottles</Text>
        </View>
        <View style={styles.summaryCard}>
          <Text
            style={[
              styles.summaryValue,
              summary.lowStockProducts > 0 && styles.summaryLowValue,
            ]}
          >
            {summary.lowStockProducts}
          </Text>
          <Text style={styles.summaryLabel}>Low Stock</Text>
        </View>
      </View>

      <View style={styles.searchContainer}>
        <TextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search name, brand, or barcode..."
          placeholderTextColor="#64748B"
          style={styles.searchInput}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
        />
        {searchQuery.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => setSearchQuery('')}
            style={styles.clearButton}
          >
            <Text style={styles.clearButtonText}>Clear</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.filterContainer}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterScrollContent}
        >
          {FILTER_OPTIONS.map((option) => {
            const selected = activeFilter === option.key;
            return (
              <Pressable
                key={option.key}
                accessibilityRole="button"
                onPress={() => setActiveFilter(option.key)}
                style={[
                  styles.filterChip,
                  selected && styles.filterChipSelected,
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    selected && styles.filterChipTextSelected,
                  ]}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {loadError ? (
        <View style={styles.centerState}>
          <Text style={styles.errorText}>{loadError}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setIsLoading(true);
              void loadInventory();
            }}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonText}>Try Again</Text>
          </Pressable>
        </View>
      ) : isLoading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color="#F59E0B" />
          <Text style={styles.emptyText}>Loading inventory...</Text>
        </View>
      ) : (
        <FlatList
          data={filteredItems}
          keyExtractor={(item) => item.product.id}
          renderItem={renderProductRow}
          contentContainerStyle={
            filteredItems.length === 0
              ? styles.emptyListContent
              : styles.listContent
          }
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.centerState}>
              <Text style={styles.emptyHeading}>
                {items.length === 0
                  ? 'No products saved yet'
                  : 'No matching products'}
              </Text>
              <Text style={styles.emptyText}>
                {items.length === 0
                  ? 'Scan a bottle barcode to register your first product and add stock.'
                  : 'Try another name, brand, barcode, or clear your filter.'}
              </Text>
              {items.length === 0 && onNavigateToScan ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={onNavigateToScan}
                  style={styles.primaryButton}
                >
                  <Text style={styles.primaryButtonText}>Go to Scanner</Text>
                </Pressable>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setSearchQuery('');
                    setActiveFilter('all');
                  }}
                  style={styles.secondaryButton}
                >
                  <Text style={styles.secondaryButtonText}>
                    Clear Search & Filters
                  </Text>
                </Pressable>
              )}
            </View>
          }
        />
      )}

      {modalState.step === 'details' ? (
        <ProductDetailsCard
          product={modalState.item.product}
          pricing={modalState.item.pricing}
          inventory={modalState.item.inventory}
          matchOrigin="local"
          justSavedMessage={modalState.justSavedMessage}
          isSaving={isSaving}
          saveError={saveError}
          closeActionLabel="Back to Inventory"
          onSellOneBottle={() => {
            void handleQuickSaleOneBottle();
          }}
          onStockIn={() => {
            setSaveError(null);
            setModalState({
              step: 'stock_in',
              item: modalState.item,
            });
          }}
          onEditDetails={() => {
            setSaveError(null);
            setModalState({
              step: 'edit',
              item: modalState.item,
            });
          }}
          onScanAgain={() => {
            setSaveError(null);
            setModalState({ step: 'list' });
          }}
        />
      ) : null}

      {modalState.step === 'stock_in' ? (
        <StockInCard
          key={modalState.item.product.id}
          product={modalState.item.product}
          pricing={modalState.item.pricing}
          inventory={modalState.item.inventory}
          isSubmitting={isSaving}
          submitError={saveError}
          onConfirmStockIn={(quantity, note) => {
            void handleConfirmStockIn(quantity, note);
          }}
          onCancel={() => {
            setSaveError(null);
            setModalState({
              step: 'details',
              item: modalState.item,
              justSavedMessage: null,
            });
          }}
        />
      ) : null}

      {modalState.step === 'edit' ? (
        <ManualProductForm
          key={`${modalState.item.product.barcode}_edit`}
          barcode={modalState.item.product.barcode}
          initialProduct={modalState.item.product}
          initialPricing={modalState.item.pricing}
          autofillNotice={null}
          mode="edit"
          isSaving={isSaving}
          saveError={saveError}
          onSave={(input, pricingInput) => {
            void handleSaveEdit(input, pricingInput);
          }}
          onCancel={() => {
            setSaveError(null);
            setModalState({
              step: 'details',
              item: modalState.item,
              justSavedMessage: null,
            });
          }}
        />
      ) : null}
    </View>
  );
}

const topInset =
  Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) + 12 : 52;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F172A',
    paddingTop: topInset,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginBottom: 14,
  },
  headerTitle: {
    color: '#F8FAFC',
    fontSize: 22,
    fontWeight: '700',
  },
  headerSubtitle: {
    color: '#94A3B8',
    fontSize: 13,
    marginTop: 2,
  },
  refreshButton: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  refreshButtonText: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '600',
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    marginBottom: 14,
  },
  summaryCard: {
    flex: 1,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  summaryValue: {
    color: '#F8FAFC',
    fontSize: 20,
    fontWeight: '700',
  },
  summaryLowValue: {
    color: '#FBBF24',
  },
  summaryLabel: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 3,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginBottom: 10,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: '#F8FAFC',
    fontSize: 15,
  },
  clearButton: {
    backgroundColor: '#334155',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
  },
  clearButtonText: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '600',
  },
  filterContainer: {
    marginBottom: 10,
  },
  filterScrollContent: {
    paddingHorizontal: 16,
    gap: 8,
  },
  filterChip: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  filterChipSelected: {
    backgroundColor: '#F59E0B',
    borderColor: '#F59E0B',
  },
  filterChipText: {
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '600',
  },
  filterChipTextSelected: {
    color: '#0F172A',
    fontWeight: '700',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 24,
    gap: 10,
  },
  emptyListContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
    justifyContent: 'center',
  },
  productCard: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 14,
    padding: 14,
  },
  cardPressed: {
    opacity: 0.84,
  },
  productTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 8,
  },
  productTitleCol: {
    flex: 1,
  },
  productName: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 3,
  },
  productSub: {
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '500',
  },
  qtyBadge: {
    minWidth: 74,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignItems: 'center',
    borderWidth: 1,
  },
  qtyBadgeInStock: {
    backgroundColor: '#064E3B',
    borderColor: '#10B981',
  },
  qtyBadgeLowStock: {
    backgroundColor: '#78350F',
    borderColor: '#F59E0B',
  },
  qtyBadgeOutOfStock: {
    backgroundColor: '#7F1D1D',
    borderColor: '#EF4444',
  },
  qtyNumber: {
    fontSize: 17,
    fontWeight: '700',
  },
  qtyStatusLabel: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  qtyTextInStock: {
    color: '#6EE7B7',
  },
  qtyTextLowStock: {
    color: '#FDE68A',
  },
  qtyTextOutOfStock: {
    color: '#FECACA',
  },
  metaRow: {
    marginBottom: 6,
  },
  barcodeText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },
  priceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#334155',
    paddingTop: 8,
    gap: 12,
  },
  priceText: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '600',
  },
  priceValue: {
    color: '#F8FAFC',
    fontWeight: '700',
  },
  centerState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 40,
    paddingHorizontal: 20,
    gap: 10,
  },
  emptyHeading: {
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptyText: {
    color: '#94A3B8',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 8,
  },
  errorText: {
    color: '#FCA5A5',
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 8,
  },
  primaryButton: {
    backgroundColor: '#F59E0B',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 10,
  },
  primaryButtonText: {
    color: '#0F172A',
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryButton: {
    backgroundColor: '#334155',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 10,
  },
  secondaryButtonText: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '600',
  },
  buttonPressed: {
    opacity: 0.82,
  },
});
