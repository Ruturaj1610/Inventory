import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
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
  validateProductForm,
  type ProductFormErrors,
  type ProductFormValues,
} from '../services/productLookupService';
import type {
  ShopProductPricing,
  ShopProductPricingInput,
} from '../types/inventory';
import type { Product, ProductDataSource, ProductInput } from '../types/product';

interface ManualProductFormProps {
  barcode: string;
  initialProduct?: Product | null;
  initialPricing?: ShopProductPricing | null;
  autofillNotice?: string | null;
  mode: 'create' | 'edit';
  isSaving: boolean;
  saveError: string | null;
  onSave: (input: ProductInput, pricing: ShopProductPricingInput) => void;
  onCancel: () => void;
}

const COMMON_CATEGORIES = [
  'Whisky',
  'Beer',
  'Wine',
  'Rum',
  'Vodka',
  'Gin',
  'Brandy',
];

const COMMON_BOTTLE_SIZES = [
  '90 ml',
  '180 ml',
  '330 ml',
  '375 ml',
  '500 ml',
  '650 ml',
  '750 ml',
  '1 L',
];

function ReviewRow({ label, value }: { label: string; value: string | null }) {
  if (!value || !value.trim()) {
    return null;
  }

  return (
    <View style={styles.reviewRow}>
      <Text style={styles.reviewLabel}>{label}</Text>
      <Text style={styles.reviewValue}>{value.trim()}</Text>
    </View>
  );
}

function formatInitialPrice(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '';
  }
  return String(value);
}

export function ManualProductForm({
  barcode,
  initialProduct = null,
  initialPricing = null,
  autofillNotice = null,
  mode,
  isSaving,
  saveError,
  onSave,
  onCancel,
}: ManualProductFormProps) {
  const [values, setValues] = useState<ProductFormValues>({
    name: initialProduct?.name ?? '',
    brand: initialProduct?.brand ?? '',
    category: initialProduct?.category ?? '',
    bottleSize: initialProduct?.bottleSize ?? '',
    manufacturer: initialProduct?.manufacturer ?? '',
    imageUrl: initialProduct?.imageUrl ?? '',
    mrp: formatInitialPrice(initialPricing?.mrpInr),
    sellingPrice: formatInitialPrice(initialPricing?.sellingPriceInr),
  });
  const [errors, setErrors] = useState<ProductFormErrors>({});
  const [isReviewStep, setIsReviewStep] = useState<boolean>(false);
  const [parsedPricing, setParsedPricing] = useState<ShopProductPricingInput>({
    mrpInr: initialPricing?.mrpInr ?? null,
    sellingPriceInr: initialPricing?.sellingPriceInr ?? null,
  });
  const [previewFailed, setPreviewFailed] = useState<boolean>(false);

  useEffect(() => {
    setPreviewFailed(false);
  }, [values.imageUrl]);

  const updateField = (field: keyof ProductFormValues, nextValue: string) => {
    setValues((prev) => ({ ...prev, [field]: nextValue }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  };

  const handleReviewPress = () => {
    const validation = validateProductForm(values);
    if (!validation.isValid) {
      setErrors(validation.errors);
      return;
    }
    setErrors({});
    setParsedPricing(validation.parsedPricing);
    setIsReviewStep(true);
  };

  const handleConfirmSave = () => {
    const validation = validateProductForm(values);
    if (!validation.isValid) {
      setErrors(validation.errors);
      setIsReviewStep(false);
      return;
    }

    const dataSource: ProductDataSource =
      initialProduct?.dataSource === 'open_food_facts'
        ? 'open_food_facts'
        : 'manual';

    onSave(
      {
        barcode,
        name: values.name.trim(),
        brand: values.brand.trim(),
        category: values.category.trim(),
        bottleSize: values.bottleSize.trim(),
        manufacturer: values.manufacturer.trim() || null,
        imageUrl: values.imageUrl.trim() || null,
        dataSource,
      },
      validation.parsedPricing
    );
  };

  const trimmedImageUrl = values.imageUrl.trim();
  const canShowImagePreview =
    /^https?:\/\/\S+$/i.test(trimmedImageUrl) && !previewFailed;

  if (isReviewStep) {
    const formattedMrp = formatPriceInr(parsedPricing.mrpInr);
    const formattedSellingPrice = formatPriceInr(parsedPricing.sellingPriceInr);

    return (
      <View style={styles.container}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.card}>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>Review Details</Text>
            </View>

            <Text style={styles.heading}>Confirm Product Information</Text>
            <Text style={styles.subtitle}>
              Please check the details below before saving. Each bottle size
              has its own barcode record.
            </Text>

            {canShowImagePreview ? (
              <View style={styles.imagePreviewBox}>
                <Image
                  source={{ uri: trimmedImageUrl }}
                  style={styles.imagePreview}
                  resizeMode="contain"
                  onError={() => setPreviewFailed(true)}
                />
              </View>
            ) : null}

            <View style={styles.reviewBox}>
              <ReviewRow label="Barcode" value={barcode} />
              <ReviewRow label="Product Name" value={values.name} />
              <ReviewRow label="Brand" value={values.brand} />
              <ReviewRow label="Category" value={values.category} />
              <ReviewRow label="Bottle Size" value={values.bottleSize} />
              <ReviewRow label="Manufacturer" value={values.manufacturer} />
              <ReviewRow label="Image Link" value={values.imageUrl} />
              <ReviewRow label="MRP (Shop Record)" value={formattedMrp} />
              <ReviewRow
                label="Selling Price (Your Shop)"
                value={formattedSellingPrice}
              />
            </View>

            {saveError ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{saveError}</Text>
              </View>
            ) : null}

            <View style={styles.buttonGroup}>
              <Pressable
                accessibilityRole="button"
                disabled={isSaving}
                onPress={handleConfirmSave}
                style={({ pressed }) => [
                  styles.primaryButton,
                  isSaving && styles.buttonDisabled,
                  pressed && styles.buttonPressed,
                ]}
              >
                {isSaving ? (
                  <ActivityIndicator color="#0F172A" />
                ) : (
                  <Text style={styles.primaryButtonText}>Save Product</Text>
                )}
              </Pressable>

              <Pressable
                accessibilityRole="button"
                disabled={isSaving}
                onPress={() => setIsReviewStep(false)}
                style={({ pressed }) => [
                  styles.secondaryButton,
                  pressed && styles.buttonPressed,
                ]}
              >
                <Text style={styles.secondaryButtonText}>Back to Edit</Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </View>
    );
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
            <Text style={styles.badgeText}>
              {mode === 'edit' ? 'Edit Product & Prices' : 'Add Product'}
            </Text>
          </View>

          <Text style={styles.heading}>
            {mode === 'edit' ? 'Update Bottle Details' : 'Enter Bottle Details'}
          </Text>
          <Text style={styles.subtitle}>
            Fields marked with * are required. You can edit any autofilled
            detail.
          </Text>

          {autofillNotice ? (
            <View style={styles.autofillBanner}>
              <Text style={styles.autofillBannerText}>{autofillNotice}</Text>
            </View>
          ) : null}

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Barcode</Text>
            <View style={styles.readOnlyField}>
              <Text selectable style={styles.readOnlyText}>
                {barcode}
              </Text>
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Product Name *</Text>
            <TextInput
              value={values.name}
              onChangeText={(text) => updateField('name', text)}
              placeholder="e.g., Royal Challenge Classic Whisky"
              placeholderTextColor="#64748B"
              style={[styles.input, errors.name && styles.inputError]}
              autoCapitalize="words"
              returnKeyType="next"
            />
            {errors.name ? (
              <Text style={styles.fieldError}>{errors.name}</Text>
            ) : null}
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Brand *</Text>
            <TextInput
              value={values.brand}
              onChangeText={(text) => updateField('brand', text)}
              placeholder="e.g., Royal Challenge"
              placeholderTextColor="#64748B"
              style={[styles.input, errors.brand && styles.inputError]}
              autoCapitalize="words"
              returnKeyType="next"
            />
            {errors.brand ? (
              <Text style={styles.fieldError}>{errors.brand}</Text>
            ) : null}
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Category *</Text>
            <View style={styles.chipRow}>
              {COMMON_CATEGORIES.map((item) => {
                const selected =
                  values.category.trim().toLowerCase() === item.toLowerCase();
                return (
                  <Pressable
                    key={item}
                    onPress={() => updateField('category', item)}
                    style={[styles.chip, selected && styles.chipSelected]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        selected && styles.chipTextSelected,
                      ]}
                    >
                      {item}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <TextInput
              value={values.category}
              onChangeText={(text) => updateField('category', text)}
              placeholder="Or type category (e.g., Country Liquor)"
              placeholderTextColor="#64748B"
              style={[styles.input, errors.category && styles.inputError]}
              autoCapitalize="words"
            />
            {errors.category ? (
              <Text style={styles.fieldError}>{errors.category}</Text>
            ) : null}
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Bottle Size *</Text>
            <View style={styles.chipRow}>
              {COMMON_BOTTLE_SIZES.map((size) => {
                const selected =
                  values.bottleSize.trim().toLowerCase() === size.toLowerCase();
                return (
                  <Pressable
                    key={size}
                    onPress={() => updateField('bottleSize', size)}
                    style={[styles.chip, selected && styles.chipSelected]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        selected && styles.chipTextSelected,
                      ]}
                    >
                      {size}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <TextInput
              value={values.bottleSize}
              onChangeText={(text) => updateField('bottleSize', text)}
              placeholder="Or enter bottle size (e.g., 375 ml)"
              placeholderTextColor="#64748B"
              style={[styles.input, errors.bottleSize && styles.inputError]}
            />
            {errors.bottleSize ? (
              <Text style={styles.fieldError}>{errors.bottleSize}</Text>
            ) : null}
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Manufacturer (Optional)</Text>
            <TextInput
              value={values.manufacturer}
              onChangeText={(text) => updateField('manufacturer', text)}
              placeholder="e.g., United Spirits Ltd."
              placeholderTextColor="#64748B"
              style={styles.input}
              autoCapitalize="words"
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Product Image URL (Optional)</Text>
            {canShowImagePreview ? (
              <View style={styles.imagePreviewBox}>
                <Image
                  source={{ uri: trimmedImageUrl }}
                  style={styles.imagePreview}
                  resizeMode="contain"
                  onError={() => setPreviewFailed(true)}
                />
              </View>
            ) : null}
            <TextInput
              value={values.imageUrl}
              onChangeText={(text) => updateField('imageUrl', text)}
              placeholder="https://..."
              placeholderTextColor="#64748B"
              style={[styles.input, errors.imageUrl && styles.inputError]}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />
            {errors.imageUrl ? (
              <Text style={styles.fieldError}>{errors.imageUrl}</Text>
            ) : null}
          </View>

          <View style={styles.pricingSection}>
            <Text style={styles.sectionTitle}>Your Shop Pricing (Optional)</Text>
            <Text style={styles.sectionHint}>
              Saved only for your shop. Leave blank if you do not have the price
              yet.
            </Text>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>MRP (Printed on Bottle, ₹)</Text>
              <TextInput
                value={values.mrp}
                onChangeText={(text) => updateField('mrp', text)}
                placeholder="e.g., 250"
                placeholderTextColor="#64748B"
                style={[styles.input, errors.mrp && styles.inputError]}
                keyboardType="decimal-pad"
              />
              {errors.mrp ? (
                <Text style={styles.fieldError}>{errors.mrp}</Text>
              ) : null}
            </View>

            <View style={styles.fieldGroupLast}>
              <Text style={styles.label}>Selling Price (Your Shop Price, ₹)</Text>
              <TextInput
                value={values.sellingPrice}
                onChangeText={(text) => updateField('sellingPrice', text)}
                placeholder="e.g., 250"
                placeholderTextColor="#64748B"
                style={[styles.input, errors.sellingPrice && styles.inputError]}
                keyboardType="decimal-pad"
              />
              {errors.sellingPrice ? (
                <Text style={styles.fieldError}>{errors.sellingPrice}</Text>
              ) : null}
            </View>
          </View>

          {saveError ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{saveError}</Text>
            </View>
          ) : null}

          <View style={styles.buttonGroup}>
            <Pressable
              accessibilityRole="button"
              onPress={handleReviewPress}
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && styles.buttonPressed,
              ]}
            >
              <Text style={styles.primaryButtonText}>Review & Save</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={onCancel}
              style={({ pressed }) => [
                styles.secondaryButton,
                pressed && styles.buttonPressed,
              ]}
            >
              <Text style={styles.secondaryButtonText}>Cancel & Scan Again</Text>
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
    paddingHorizontal: 18,
    paddingTop: topInset,
    paddingBottom: 36,
  },
  card: {
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
    backgroundColor: '#1E293B',
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: '#334155',
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: '#334155',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    marginBottom: 12,
  },
  badgeText: {
    color: '#FDE68A',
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
    color: '#94A3B8',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 16,
  },
  autofillBanner: {
    backgroundColor: '#1E3A8A',
    borderWidth: 1,
    borderColor: '#3B82F6',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 16,
  },
  autofillBannerText: {
    color: '#DBEAFE',
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '600',
  },
  fieldGroup: {
    marginBottom: 16,
  },
  fieldGroupLast: {
    marginBottom: 0,
  },
  label: {
    color: '#E2E8F0',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 8,
  },
  readOnlyField: {
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  readOnlyText: {
    color: '#FBBF24',
    fontSize: 16,
    fontWeight: '700',
  },
  imagePreviewBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 10,
    marginBottom: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  imagePreview: {
    width: '100%',
    height: 120,
  },
  input: {
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#F8FAFC',
    fontSize: 15,
  },
  inputError: {
    borderColor: '#EF4444',
  },
  fieldError: {
    color: '#FCA5A5',
    fontSize: 13,
    marginTop: 6,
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
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipSelected: {
    backgroundColor: '#F59E0B',
    borderColor: '#F59E0B',
  },
  chipText: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '600',
  },
  chipTextSelected: {
    color: '#0F172A',
  },
  pricingSection: {
    backgroundColor: '#0F172A',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#334155',
    padding: 14,
    marginBottom: 18,
  },
  sectionTitle: {
    color: '#FBBF24',
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 4,
  },
  sectionHint: {
    color: '#94A3B8',
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 14,
  },
  reviewBox: {
    backgroundColor: '#0F172A',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#334155',
    marginBottom: 18,
  },
  reviewRow: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  reviewLabel: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 3,
  },
  reviewValue: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '600',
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
