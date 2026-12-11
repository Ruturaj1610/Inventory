import React from 'react';
import {
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { formatCurrencyInr } from '../services/cartService';
import type { ScannerError, ScannerStatus } from '../types/scanner';

export interface ScanFeedbackBanner {
  tone: 'success' | 'warning' | 'error';
  title: string;
  subtitle?: string;
}

interface ScannerOverlayProps {
  status: ScannerStatus;
  torchEnabled: boolean;
  scanError: ScannerError | null;
  scanFeedback: ScanFeedbackBanner | null;
  cartCount: number;
  cartTotalInr: number;
  onToggleTorch: () => void;
  onOpenCart: () => void;
}

function getStatusLabel(status: ScannerStatus): string {
  switch (status) {
    case 'initializing':
      return 'Starting camera...';
    case 'ready':
      return 'Ready to sell — Scan bottle barcode';
    case 'scanned':
      return 'Checking barcode...';
    case 'error':
      return 'Check barcode and try again';
  }
}

export function ScannerOverlay({
  status,
  torchEnabled,
  scanError,
  scanFeedback,
  cartCount,
  cartTotalInr,
  onToggleTorch,
  onOpenCart,
}: ScannerOverlayProps) {
  const statusLabel = getStatusLabel(status);

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <View style={styles.topSection}>
        <View style={styles.headerRow}>
          <Text style={styles.headerTitle}>Quick Sale Scanner</Text>
          <Pressable
            accessibilityRole="button"
            onPress={onOpenCart}
            style={({ pressed }) => [
              styles.cartHeaderButton,
              cartCount > 0 && styles.cartHeaderButtonActive,
              pressed && styles.buttonPressed,
            ]}
          >
            <Text
              style={[
                styles.cartHeaderText,
                cartCount > 0 && styles.cartHeaderTextActive,
              ]}
            >
              Cart ({cartCount})
            </Text>
          </Pressable>
        </View>

        <View
          style={[
            styles.statusPill,
            status === 'scanned' && styles.statusPillSuccess,
            status === 'error' && styles.statusPillError,
          ]}
        >
          <View
            style={[
              styles.statusDot,
              status === 'ready' && styles.dotReady,
              status === 'scanned' && styles.dotSuccess,
              status === 'error' && styles.dotError,
            ]}
          />
          <Text style={styles.statusText}>{statusLabel}</Text>
        </View>
      </View>

      <View style={styles.middleRow} pointerEvents="none">
        <View style={styles.sideMask} />
        <View style={styles.scanFrame}>
          <View style={[styles.corner, styles.cornerTopLeft]} />
          <View style={[styles.corner, styles.cornerTopRight]} />
          <View style={[styles.corner, styles.cornerBottomLeft]} />
          <View style={[styles.corner, styles.cornerBottomRight]} />
        </View>
        <View style={styles.sideMask} />
      </View>

      <View style={styles.bottomSection}>
        {scanError ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerTitle}>{scanError.title}</Text>
            <Text style={styles.errorBannerText}>{scanError.message}</Text>
          </View>
        ) : scanFeedback ? (
          <View
            style={[
              styles.feedbackBanner,
              scanFeedback.tone === 'success' && styles.feedbackSuccess,
              scanFeedback.tone === 'warning' && styles.feedbackWarning,
              scanFeedback.tone === 'error' && styles.feedbackError,
            ]}
          >
            <Text style={styles.feedbackTitle}>{scanFeedback.title}</Text>
            {scanFeedback.subtitle ? (
              <Text style={styles.feedbackSubtitle}>
                {scanFeedback.subtitle}
              </Text>
            ) : null}
          </View>
        ) : (
          <Text style={styles.hintText}>
            Scan a registered bottle to add 1 unit to Cart automatically.
          </Text>
        )}

        <View style={styles.controlsRow}>
          <Pressable
            accessibilityRole="button"
            onPress={onToggleTorch}
            style={({ pressed }) => [
              styles.torchButton,
              torchEnabled && styles.torchButtonActive,
              pressed && styles.buttonPressed,
            ]}
          >
            <Text
              style={[
                styles.torchButtonText,
                torchEnabled && styles.torchButtonTextActive,
              ]}
            >
              {torchEnabled ? 'Flash: ON' : 'Flash: OFF'}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={onOpenCart}
            style={({ pressed }) => [
              styles.openCartButton,
              cartCount > 0 && styles.openCartButtonActive,
              pressed && styles.buttonPressed,
            ]}
          >
            <Text
              style={[
                styles.openCartButtonText,
                cartCount > 0 && styles.openCartButtonTextActive,
              ]}
            >
              {cartCount > 0
                ? `View Bill (${cartCount}) • ${formatCurrencyInr(cartTotalInr)}`
                : 'View Cart (0)'}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const topInset =
  Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) + 12 : 52;
const FRAME_WIDTH = 280;
const FRAME_HEIGHT = 170;
const CORNER_SIZE = 26;
const CORNER_THICKNESS = 4;

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'space-between',
  },
  topSection: {
    backgroundColor: 'rgba(15, 23, 42, 0.76)',
    paddingTop: topInset,
    paddingBottom: 14,
    paddingHorizontal: 16,
    alignItems: 'center',
    gap: 10,
  },
  headerRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: {
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '700',
  },
  cartHeaderButton: {
    backgroundColor: 'rgba(30, 41, 59, 0.95)',
    borderWidth: 1,
    borderColor: '#475569',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  cartHeaderButtonActive: {
    backgroundColor: '#F59E0B',
    borderColor: '#F59E0B',
  },
  cartHeaderText: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '700',
  },
  cartHeaderTextActive: {
    color: '#0F172A',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(30, 41, 59, 0.92)',
    borderWidth: 1,
    borderColor: '#475569',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  statusPillSuccess: {
    borderColor: '#10B981',
    backgroundColor: 'rgba(6, 78, 59, 0.9)',
  },
  statusPillError: {
    borderColor: '#EF4444',
    backgroundColor: 'rgba(127, 29, 29, 0.9)',
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#F59E0B',
    marginRight: 8,
  },
  dotReady: {
    backgroundColor: '#22C55E',
  },
  dotSuccess: {
    backgroundColor: '#34D399',
  },
  dotError: {
    backgroundColor: '#F87171',
  },
  statusText: {
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: '600',
  },
  middleRow: {
    flexDirection: 'row',
    height: FRAME_HEIGHT,
  },
  sideMask: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.58)',
  },
  scanFrame: {
    width: FRAME_WIDTH,
    height: FRAME_HEIGHT,
    backgroundColor: 'transparent',
    position: 'relative',
  },
  corner: {
    position: 'absolute',
    width: CORNER_SIZE,
    height: CORNER_SIZE,
    borderColor: '#F59E0B',
  },
  cornerTopLeft: {
    top: 0,
    left: 0,
    borderTopWidth: CORNER_THICKNESS,
    borderLeftWidth: CORNER_THICKNESS,
    borderTopLeftRadius: 6,
  },
  cornerTopRight: {
    top: 0,
    right: 0,
    borderTopWidth: CORNER_THICKNESS,
    borderRightWidth: CORNER_THICKNESS,
    borderTopRightRadius: 6,
  },
  cornerBottomLeft: {
    bottom: 0,
    left: 0,
    borderBottomWidth: CORNER_THICKNESS,
    borderLeftWidth: CORNER_THICKNESS,
    borderBottomLeftRadius: 6,
  },
  cornerBottomRight: {
    bottom: 0,
    right: 0,
    borderBottomWidth: CORNER_THICKNESS,
    borderRightWidth: CORNER_THICKNESS,
    borderBottomRightRadius: 6,
  },
  bottomSection: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 20,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  hintText: {
    color: '#E2E8F0',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  feedbackBanner: {
    width: '100%',
    maxWidth: 400,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  feedbackSuccess: {
    backgroundColor: 'rgba(6, 78, 59, 0.94)',
    borderColor: '#10B981',
  },
  feedbackWarning: {
    backgroundColor: 'rgba(120, 53, 15, 0.94)',
    borderColor: '#F59E0B',
  },
  feedbackError: {
    backgroundColor: 'rgba(127, 29, 29, 0.94)',
    borderColor: '#EF4444',
  },
  feedbackTitle: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
  },
  feedbackSubtitle: {
    color: '#E2E8F0',
    fontSize: 13,
    marginTop: 3,
    textAlign: 'center',
  },
  errorBanner: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: 'rgba(127, 29, 29, 0.92)',
    borderWidth: 1,
    borderColor: '#EF4444',
    borderRadius: 12,
    padding: 12,
  },
  errorBannerTitle: {
    color: '#FECACA',
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 4,
    textAlign: 'center',
  },
  errorBannerText: {
    color: '#FEE2E2',
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
  controlsRow: {
    width: '100%',
    maxWidth: 420,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  torchButton: {
    backgroundColor: 'rgba(30, 41, 59, 0.94)',
    borderWidth: 1,
    borderColor: '#475569',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
  },
  torchButtonActive: {
    backgroundColor: '#F59E0B',
    borderColor: '#F59E0B',
  },
  torchButtonText: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '600',
  },
  torchButtonTextActive: {
    color: '#0F172A',
  },
  openCartButton: {
    flex: 1,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#475569',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  openCartButtonActive: {
    backgroundColor: '#10B981',
    borderColor: '#10B981',
  },
  openCartButtonText: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '700',
  },
  openCartButtonTextActive: {
    color: '#052E16',
  },
  buttonPressed: {
    opacity: 0.82,
  },
});
