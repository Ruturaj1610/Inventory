import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

export type AppTab = 'scan' | 'inventory';

interface BottomTabBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
}

const TABS: ReadonlyArray<{ key: AppTab; label: string }> = [
  { key: 'scan', label: 'Scan' },
  { key: 'inventory', label: 'Inventory' },
];

export function BottomTabBar({ activeTab, onSelectTab }: BottomTabBarProps) {
  return (
    <View style={styles.container}>
      {TABS.map((tab) => {
        const isActive = activeTab === tab.key;
        return (
          <Pressable
            key={tab.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            onPress={() => onSelectTab(tab.key)}
            style={({ pressed }) => [
              styles.tabButton,
              isActive && styles.tabButtonActive,
              pressed && styles.tabPressed,
            ]}
          >
            <View
              style={[
                styles.indicator,
                isActive && styles.indicatorActive,
              ]}
            />
            <Text
              style={[
                styles.tabLabel,
                isActive && styles.tabLabelActive,
              ]}
            >
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    backgroundColor: '#0F172A',
    borderTopWidth: 1,
    borderTopColor: '#334155',
    paddingBottom: Platform.OS === 'ios' ? 20 : 8,
    paddingTop: 4,
    paddingHorizontal: 12,
    gap: 8,
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 10,
  },
  tabButtonActive: {
    backgroundColor: '#1E293B',
  },
  tabPressed: {
    opacity: 0.8,
  },
  indicator: {
    width: 28,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'transparent',
    marginBottom: 5,
  },
  indicatorActive: {
    backgroundColor: '#F59E0B',
  },
  tabLabel: {
    color: '#94A3B8',
    fontSize: 15,
    fontWeight: '600',
  },
  tabLabelActive: {
    color: '#FBBF24',
    fontWeight: '700',
  },
});
