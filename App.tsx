import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { BottomTabBar, type AppTab } from './src/components/BottomTabBar';
import { InventoryScreen } from './src/screens/InventoryScreen';
import { ScannerScreen } from './src/screens/ScannerScreen';
import { syncCartWithInventoryRows } from './src/services/cartService';
import { defaultProductLookupService } from './src/services/productLookupService';
import type { CartItem } from './src/types/cart';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('scan');
  const [inventoryVersion, setInventoryVersion] = useState<number>(0);
  const [cartItems, setCartItems] = useState<CartItem[]>([]);

  const handleInventoryChanged = useCallback(() => {
    setInventoryVersion((prev) => prev + 1);
  }, []);

  // Keep any active cart items synchronized with latest shop prices & stock
  // whenever inventory/pricing is modified in Inventory or after a sale.
  useEffect(() => {
    if (cartItems.length === 0) {
      return;
    }

    let cancelled = false;
    defaultProductLookupService
      .listShopInventory()
      .then((rows) => {
        if (!cancelled) {
          setCartItems((prev) => syncCartWithInventoryRows(prev, rows));
        }
      })
      .catch(() => {
        // Ignore background refresh failures; validation re-runs on bill confirm.
      });

    return () => {
      cancelled = true;
    };
  }, [inventoryVersion, cartItems.length]);

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <View style={styles.content}>
        {activeTab === 'scan' ? (
          <ScannerScreen
            cartItems={cartItems}
            onChangeCartItems={setCartItems}
            onInventoryChanged={handleInventoryChanged}
            onNavigateToInventory={() => setActiveTab('inventory')}
          />
        ) : (
          <InventoryScreen
            refreshToken={inventoryVersion}
            onInventoryChanged={handleInventoryChanged}
            onNavigateToScan={() => setActiveTab('scan')}
          />
        )}
      </View>
      <BottomTabBar activeTab={activeTab} onSelectTab={setActiveTab} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  content: {
    flex: 1,
  },
});
