import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { LoadingSplash } from '../components/LoadingSplash';
import { PrimaryButton } from '../components/UI';
import { BookProvider, useBook } from '../context/BookContext';
import { colors, radius, spacing } from '../theme/tokens';

function RootNavigator() {
  const { ready, appUnlocked, unlockApp, settings, t } = useBook();
  const insets = useSafeAreaInsets();
  const [splashDone, setSplashDone] = useState(false);

  useEffect(() => {
    if (ready && splashDone && !appUnlocked) {
      void unlockApp();
    }
  }, [ready, splashDone, appUnlocked, unlockApp]);

  if (!splashDone) {
    return (
      <>
        <StatusBar style="dark" />
        <LoadingSplash onFinish={() => setSplashDone(true)} />
      </>
    );
  }

  if (!ready) {
    return (
      <View style={styles.center}>
        <StatusBar style="dark" />
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!appUnlocked) {
    return (
      <View
        style={[
          styles.lockScreen,
          {
            paddingTop: spacing.xl + insets.top,
            paddingBottom: spacing.xl + Math.max(insets.bottom, 12),
          },
        ]}
      >
        <StatusBar style="dark" />
        <View style={styles.artworkWrap}>
          <Image
            source={require('../../assets/fraternite-embrace.jpg')}
            style={styles.artwork}
            resizeMode="cover"
          />
        </View>
        <Text style={styles.lockTitle}>{settings.groupName}</Text>
        <Text style={styles.lockSub}>{t.settings.unlockAppTitle}</Text>
        <PrimaryButton
          label={t.settings.unlockAppButton}
          icon="finger-print-outline"
          onPress={() => void unlockApp()}
          style={styles.unlockButton}
        />
      </View>
    );
  }

  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerTitleStyle: {
            fontSize: 17,
            fontWeight: '600',
            color: colors.text,
          },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="meeting/[id]"
          options={{ title: t.meetings.title }}
        />
        <Stack.Screen name="loan/[id]" options={{ title: t.loans.title }} />
        <Stack.Screen
          name="member/[id]"
          options={{ title: t.members.profileTitle }}
        />
        <Stack.Screen
          name="settings"
          options={{ title: t.settings.title }}
        />
        <Stack.Screen
          name="bureau"
          options={{ title: t.bureau.title }}
        />
        <Stack.Screen
          name="sync"
          options={{ title: t.sync.title }}
        />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <BookProvider>
        <RootNavigator />
      </BookProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  lockScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
    padding: spacing.xl,
  },
  artworkWrap: {
    width: 104,
    height: 104,
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  artwork: {
    width: '100%',
    height: '100%',
  },
  lockTitle: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '600',
    color: colors.text,
    marginTop: spacing.lg,
    textAlign: 'center',
  },
  lockSub: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
    color: colors.textSecondary,
    marginTop: spacing.xs,
    textAlign: 'center',
  },
  unlockButton: {
    marginTop: spacing.xl,
    minWidth: 220,
  },
});
