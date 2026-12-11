import React from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import type { ScannerError } from '../types/scanner';

interface PermissionPromptProps {
  isChecking: boolean;
  canAskAgain: boolean;
  cameraError: ScannerError | null;
  onRequestPermission: () => void;
  onRetryCamera: () => void;
}

export function PermissionPrompt({
  isChecking,
  canAskAgain,
  cameraError,
  onRequestPermission,
  onRetryCamera,
}: PermissionPromptProps) {
  const handleOpenSettings = () => {
    void Linking.openSettings();
  };

  if (isChecking) {
    return (
      <View style={styles.container}>
        <ActivityIndicator size="large" color="#F59E0B" />
        <Text style={styles.title}>Checking camera access...</Text>
        <Text style={styles.message}>
          Please wait while we prepare the barcode scanner.
        </Text>
      </View>
    );
  }

  if (cameraError) {
    return (
      <View style={styles.container}>
        <View style={styles.card}>
          <Text style={styles.badgeError}>Camera Issue</Text>
          <Text style={styles.title}>{cameraError.title}</Text>
          <Text style={styles.message}>{cameraError.message}</Text>
          {cameraError.recoverable ? (
            <Pressable
              accessibilityRole="button"
              onPress={onRetryCamera}
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && styles.buttonPressed,
              ]}
            >
              <Text style={styles.primaryButtonText}>Try Again</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.badgeWarning}>Permission Needed</Text>
        <Text style={styles.title}>
          {canAskAgain ? 'Allow Camera Access' : 'Camera Permission Blocked'}
        </Text>
        <Text style={styles.message}>
          {canAskAgain
            ? 'This app needs access to your phone camera to scan barcodes on liquor bottles.'
            : 'Camera access was denied. Please enable Camera permission in your phone Settings, then return to this screen.'}
        </Text>

        {canAskAgain ? (
          <Pressable
            accessibilityRole="button"
            onPress={onRequestPermission}
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.buttonPressed,
            ]}
          >
            <Text style={styles.primaryButtonText}>Allow Camera</Text>
          </Pressable>
        ) : (
          <View style={styles.buttonGroup}>
            <Pressable
              accessibilityRole="button"
              onPress={handleOpenSettings}
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && styles.buttonPressed,
              ]}
            >
              <Text style={styles.primaryButtonText}>Open Phone Settings</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={onRequestPermission}
              style={({ pressed }) => [
                styles.secondaryButton,
                pressed && styles.buttonPressed,
              ]}
            >
              <Text style={styles.secondaryButtonText}>Check Permission Again</Text>
            </Pressable>
          </View>
        )}
      </View>
    </View>
  );
}

const topInset =
  Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) + 16 : 56;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F172A',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: topInset,
    paddingBottom: 24,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#1E293B',
    borderRadius: 16,
    padding: 24,
    borderWidth: 1,
    borderColor: '#334155',
  },
  badgeWarning: {
    alignSelf: 'flex-start',
    backgroundColor: '#78350F',
    color: '#FDE68A',
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    marginBottom: 12,
    overflow: 'hidden',
  },
  badgeError: {
    alignSelf: 'flex-start',
    backgroundColor: '#7F1D1D',
    color: '#FECACA',
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    marginBottom: 12,
    overflow: 'hidden',
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: '#F8FAFC',
    marginBottom: 10,
    textAlign: 'left',
  },
  message: {
    fontSize: 15,
    lineHeight: 22,
    color: '#CBD5E1',
    marginBottom: 24,
    textAlign: 'left',
  },
  buttonGroup: {
    gap: 12,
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
    paddingVertical: 13,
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
});
