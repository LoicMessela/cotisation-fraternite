import { Ionicons } from '@expo/vector-icons';
import { Tabs, router } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBook } from '../../context/BookContext';
import { colors, radius, spacing } from '../../theme/tokens';

export default function TabsLayout() {
  const { t, settings } = useBook();
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, 8);

  const settingsButton = () => (
    <Pressable
      onPress={() => router.push('/settings')}
      hitSlop={8}
      style={({ pressed }) => [
        styles.settingsBtn,
        pressed && { opacity: 0.65 },
      ]}
      accessibilityRole="button"
      accessibilityLabel={t.settings.title}
    >
      <Ionicons name="settings-outline" size={22} color={colors.text} />
    </Pressable>
  );

  const homeHeaderTitle = () => (
    <View style={styles.homeHeaderRow}>
      <Text style={styles.homeHeaderName} numberOfLines={1}>
        {settings.groupName}
      </Text>
      {settings.seasonName ? (
        <View style={styles.seasonBadge}>
          <Text style={styles.seasonBadgeText} numberOfLines={1}>
            {settings.seasonName}
          </Text>
        </View>
      ) : null}
    </View>
  );

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarAllowFontScaling: false,
        tabBarLabelStyle: {
          fontSize: 11,
          lineHeight: 14,
          fontWeight: '500',
        },
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          borderTopWidth: StyleSheet.hairlineWidth,
          height: 60 + bottomInset,
          paddingBottom: bottomInset,
          paddingTop: 8,
        },
        headerStyle: {
          backgroundColor: colors.background,
        },
        headerTintColor: colors.text,
        headerTitleStyle: {
          fontSize: 17,
          fontWeight: '600',
          color: colors.text,
        },
        headerShadowVisible: false,
        headerRight: settingsButton,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t.tabs.home,
          headerTitle: homeHeaderTitle,
          tabBarIcon: ({ color }) => (
            <Ionicons
              name="home-outline"
              size={22}
              color={typeof color === 'string' ? color : colors.textMuted}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="meetings"
        options={{
          title: t.tabs.meetings,
          headerTitle: t.meetings.title,
          tabBarIcon: ({ color }) => (
            <Ionicons
              name="book-outline"
              size={22}
              color={typeof color === 'string' ? color : colors.textMuted}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="solidarity"
        options={{
          title: t.tabs.solidarity,
          headerTitle: t.solidarity.title,
          tabBarIcon: ({ color }) => (
            <Ionicons
              name="heart-outline"
              size={22}
              color={typeof color === 'string' ? color : colors.textMuted}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="loans"
        options={{
          title: t.tabs.loans,
          headerTitle: t.loans.title,
          tabBarIcon: ({ color }) => (
            <Ionicons
              name="cash-outline"
              size={22}
              color={typeof color === 'string' ? color : colors.textMuted}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="members"
        options={{
          title: t.tabs.members,
          headerTitle: t.members.title,
          tabBarIcon: ({ color }) => (
            <Ionicons
              name="people-outline"
              size={22}
              color={typeof color === 'string' ? color : colors.textMuted}
            />
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  settingsBtn: {
    width: 44,
    height: 44,
    marginRight: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.control,
  },
  homeHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  homeHeaderName: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
    color: colors.text,
  },
  seasonBadge: {
    backgroundColor: colors.surfaceMuted,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  seasonBadgeText: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '500',
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
});
