import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Platform, StyleSheet, Text, View } from 'react-native';
import { preventScreenCaptureAsync, enableAppSwitcherProtectionAsync } from 'expo-screen-capture';
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { LoadingSplash } from '../components/LoadingSplash';
import { PrimaryButton } from '../components/UI';
import { BookProvider, useBook } from '../context/BookContext';
import { colors, radius, spacing } from '../theme/tokens';

function RootNavigator() {
  const { ready, appUnlocked, startupError, unlockApp, settings, t } = useBook();
  const insets = useSafeAreaInsets();
  const [splashDone, setSplashDone] = useState(false);

  const [unlocking, setUnlocking] = useState(false);
  const [unlockFailed, setUnlockFailed] = useState(false);
  const fr = settings.language === 'fr';
  useEffect(() => {
    void preventScreenCaptureAsync('private-ledger').catch(() => undefined);
    if (Platform.OS === 'ios') {
      void enableAppSwitcherProtectionAsync(1).catch(() => undefined);
    }
  }, []);

  if (!splashDone) {
    return (
      <>
        <StatusBar style="dark" />
        <LoadingSplash onFinish={() => setSplashDone(true)} />
      </>
    );
  }

  if (startupError) {
    return (
      <View style={[styles.center, { padding: spacing.lg }]}>
        <Text style={styles.lockTitle}>{fr ? 'Registre protégé indisponible' : 'Protected ledger unavailable'}</Text>
        <Text style={styles.lockSub}>
          {fr ? 'Ne désinstallez pas l’application et n’effacez pas ses données. Contactez le responsable du registre pour obtenir une migration ou une récupération sécurisée.'
            : 'Do not uninstall the app or clear its data. Contact the ledger owner for a supported migration or recovery.'}
        </Text>
      </View>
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

  if (settings.appLockEnabled && !appUnlocked) {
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
        <Text style={styles.lockTitle}>Cotisation Fraternité</Text>
        <Text style={styles.lockSub}>{t.settings.unlockAppTitle}</Text>
        <PrimaryButton
          label={t.settings.unlockAppButton}
          icon="finger-print-outline"
          disabled={unlocking}
          onPress={async () => {
            setUnlocking(true);
            const ok = await unlockApp();
            setUnlockFailed(!ok);
            setUnlocking(false);
          }}
          style={styles.unlockButton}
        />
        {unlockFailed ? (
          <Text style={styles.lockSub}>
            {fr ? 'Déverrouillage refusé. Configurez un code de verrouillage de l’appareil, puis réessayez.'
              : 'Unlock failed. Make sure a device screen lock is configured, then try again.'}
          </Text>
        ) : null}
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
        <Stack.Screen name="meeting/[id]" options={{ title: t.meetings.title }} />
        <Stack.Screen name="loan/[id]" options={{ title: t.loans.title }} />
        <Stack.Screen name="member/[id]" options={{ title: t.members.profileTitle }} />
        <Stack.Screen name="bureau" options={{ title: t.bureau.title }} />
        <Stack.Screen name="settings" options={{ title: t.settings.title }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') {
    return (
      <View style={styles.center}>
        <Text>This ledger is only available in the protected native app.</Text>
        <Text>Ce registre est uniquement disponible dans l’application native protégée.</Text>
      </View>
    );
  }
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
