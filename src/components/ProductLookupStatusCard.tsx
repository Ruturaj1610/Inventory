import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

interface ProductLookupStatusCardProps {
  mode: 'searching' | 'not_found' | 'error';
  barcode: string;
  errorMessage?: string;
  canRetry?: boolean;
  onRetry?: () => void;
  onAddManually?: () => void;
  onScanAgain: () => void;
}

export function ProductLookupStatusCard({
  mode,
  barcode,
  errorMessage,
  canRetry = false,
  onRetry,
  onAddManually,
  onScanAgain,
}: ProductLookupStatusCardProps) {
  return (
    <View style={styles.backdrop}>
      <View style={styles.card}>
        {mode === 'searching' ? (
          <>
            <ActivityIndicator
              size="large"
              color="#F59E0B"
              style={styles.spinner}
            />
            <Text style={styles.heading}>Searching product...</Text>
            <Text style={styles.message}>
              Checking saved catalog and online product database for barcode{' '}
              <Text style={styles.barcodeInline}>{barcode}</Text>.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={onScanAgain}
              style={({ pressed }) => [
                styles.secondaryButton,
                pressed && styles.buttonPressed,
              ]}
            >
              <Text style={styles.secondaryButtonText}>Cancel & Scan Again</Text>
            </Pressable>
          </>
        ) : null}

        {mode === 'not_found' ? (
          <>
            <View style={styles.badgeNeutral}>
              <Text style={styles.badgeNeutralText}>No Match Found</Text>
            </View>
            <Text style={styles.heading}>Product not found</Text>
            <View style={styles.barcodeBox}>
              <Text style={styles.barcodeLabel}>Barcode</Text>
              <Text selectable style={styles.barcodeValue}>
                {barcode}
              </Text>
            </View>
            <Text style={styles.message}>
              This bottle is not registered yet and cannot be added to a sale.
              Register its details first, then add stock and selling price from
              Inventory.
            </Text>

            <View style={styles.buttonGroup}>
              {onAddManually ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={onAddManually}
                  style={({ pressed }) => [
                    styles.primaryButton,
                    pressed && styles.buttonPressed,
                  ]}
                >
                  <Text style={styles.primaryButtonText}>
                    Add Product Manually
                  </Text>
                </Pressable>
              ) : null}

              <Pressable
                accessibilityRole="button"
                onPress={onScanAgain}
                style={({ pressed }) => [
                  styles.secondaryButton,
                  pressed && styles.buttonPressed,
                ]}
              >
                <Text style={styles.secondaryButtonText}>Scan Again</Text>
              </Pressable>
            </View>
          </>
        ) : null}

        {mode === 'error' ? (
          <>
            <View style={styles.badgeError}>
              <Text style={styles.badgeErrorText}>Search Failed</Text>
            </View>
            <Text style={styles.heading}>Unable to look up product</Text>
            <View style={styles.barcodeBox}>
              <Text style={styles.barcodeLabel}>Barcode</Text>
              <Text selectable style={styles.barcodeValue}>
                {barcode}
              </Text>
            </View>
            <Text style={styles.message}>
              {errorMessage ??
                'Something went wrong while searching for this product.'}
            </Text>

            <View style={styles.buttonGroup}>
              {canRetry && onRetry ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={onRetry}
                  style={({ pressed }) => [
                    styles.primaryButton,
                    pressed && styles.buttonPressed,
                  ]}
                >
                  <Text style={styles.primaryButtonText}>Retry Search</Text>
                </Pressable>
              ) : null}

              {onAddManually ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={onAddManually}
                  style={({ pressed }) => [
                    canRetry ? styles.secondaryButton : styles.primaryButton,
                    pressed && styles.buttonPressed,
                  ]}
                >
                  <Text
                    style={
                      canRetry
                        ? styles.secondaryButtonText
                        : styles.primaryButtonText
                    }
                  >
                    Add Product Manually
                  </Text>
                </Pressable>
              ) : null}

              <Pressable
                accessibilityRole="button"
                onPress={onScanAgain}
                style={({ pressed }) => [
                  styles.ghostButton,
                  pressed && styles.buttonPressed,
                ]}
              >
                <Text style={styles.ghostButtonText}>Scan Again</Text>
              </Pressable>
            </View>
          </>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 20,
    elevation: 20,
    backgroundColor: 'rgba(15, 23, 42, 0.88)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#1E293B',
    borderRadius: 16,
    padding: 24,
    borderWidth: 1,
    borderColor: '#334155',
  },
  spinner: {
    marginBottom: 16,
  },
  badgeNeutral: {
    alignSelf: 'flex-start',
    backgroundColor: '#334155',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    marginBottom: 12,
  },
  badgeNeutralText: {
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '700',
  },
  badgeError: {
    alignSelf: 'flex-start',
    backgroundColor: '#7F1D1D',
    borderWidth: 1,
    borderColor: '#EF4444',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    marginBottom: 12,
  },
  badgeErrorText: {
    color: '#FECACA',
    fontSize: 12,
    fontWeight: '700',
  },
  heading: {
    color: '#F8FAFC',
    fontSize: 22,
    fontWeight: '700',
    marginBottom: 12,
  },
  barcodeBox: {
    backgroundColor: '#0F172A',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#334155',
    marginBottom: 14,
  },
  barcodeLabel: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  barcodeValue: {
    color: '#F8FAFC',
    fontSize: 20,
    fontWeight: '700',
  },
  barcodeInline: {
    color: '#F8FAFC',
    fontWeight: '700',
  },
  message: {
    color: '#CBD5E1',
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 22,
  },
  buttonGroup: {
    gap: 10,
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
});
