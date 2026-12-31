/** @jsxImportSource nativewind */
// NativeWind's JSX here so the root view's `vars()` (the ledger palette) reach the NativeWind screens.
import '../../global.css';
import { useEffect, useState } from 'react';
import { AppState, View, useColorScheme } from 'react-native';
import { vars } from 'nativewind';
import { applyAppearance, loadAppearance } from '@/lib/appearance';
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider,
  useRouter,
  useSegments,
  type Href,
} from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, focusManager } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';

import { AskHost } from '@/components/ui/ask-host';
import { Colors, FontAssets } from '@/constants/theme';
import ledger from '@/constants/ledger';
import { SessionProvider, useSession } from '@/lib/session';
import { initOutbox } from '@/lib/outbox';
import { useOutboxTriggers } from '@/lib/use-outbox';

SplashScreen.preventAutoHideAsync();

// React Native has no window focus event, so React Query never refetched when the app came back to the front:
// a worker opening it in the morning saw yesterday's figures. AppState is the phone's version of focus.
focusManager.setEventListener((setFocused) => {
  const sub = AppState.addEventListener('change', (state) => setFocused(state === 'active'));
  return () => sub.remove();
});

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, gcTime: 1000 * 60 * 60 * 24 } },
});

const persister = createAsyncStoragePersister({ storage: AsyncStorage, key: 'fms:query-cache' });

const navLight = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: Colors.light.ground,
    card: Colors.light.surface,
    text: Colors.light.ink,
    border: Colors.light.line,
    primary: Colors.light.primary,
  },
};

const navDark = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: Colors.dark.ground,
    card: Colors.dark.surface,
    text: Colors.dark.ink,
    border: Colors.dark.line,
    primary: Colors.dark.primary,
  },
};

const LIGHT_VARS = vars(ledger.ledgerVars(ledger.light));
const DARK_VARS = vars(ledger.ledgerVars(ledger.dark));

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const [fontsLoaded, fontError] = useFonts(FontAssets);

  // The saved light/dark choice is applied before the first frame, so there is no flash of the
  // wrong theme. loadAppearance never rejects (it falls back to the default, light).
  const [appearanceReady, setAppearanceReady] = useState(false);
  useEffect(() => {
    void loadAppearance().then((pref) => {
      try {
        applyAppearance(pref);
      } catch (e) {
        // If appearance application fails, we still mark ready so the splash doesn't hang.
        console.warn('Could not apply saved appearance', e);
      }
      setAppearanceReady(true);
    });
  }, []);

  // Started early so the sync banner has a queue to read, but deliberately
  // NOT awaited: every outbox function awaits initOutbox() itself, and
  // gating the first render on storage means a slow or wedged database
  // (expo-sqlite's web build can hang waiting on a worker) shows a blank
  // app forever instead of a usable one.
  useEffect(() => {
    void initOutbox();
  }, []);

  const ready = (fontsLoaded || !!fontError) && appearanceReady;

  useEffect(() => {
    if (ready) {
      SplashScreen.hideAsync();
    }
  }, [ready]);

  if (!ready) return null;

  return (
    <PersistQueryClientProvider client={queryClient} persistOptions={{ persister }}>
      <SessionProvider>
        <ThemeProvider value={colorScheme === 'dark' ? navDark : navLight}>
          {/* The ledger palette as CSS variables, so NativeWind classes resolve against the current scheme. */}
          <View style={[{ flex: 1 }, colorScheme === 'dark' ? DARK_VARS : LIGHT_VARS]}>
            {/* Without it a release build kept Android's white status icons, unreadable on the light ground
                (Expo Go set dark ones itself, which hid it). "auto" follows the app's light/dark choice. */}
            <StatusBar style="auto" />
            <RootStack />
          </View>
        </ThemeProvider>
      </SessionProvider>
    </PersistQueryClientProvider>
  );
}

function RootStack() {
  useOutboxTriggers();

  // Every screen draws its own blue header (Page or FormScreen), so
  // the navigator's header is off everywhere — left on, it stacks a second bar
  // above each screen titled with the raw route name.
  return (
    <>
      <AuthGate />
      <Stack screenOptions={{ headerShown: false }} />
      <AskHost />
    </>
  );
}

/** Sends people to login without a session, to the forced password change on a temp password,
 *  and away from login once signed in. change-password stays reachable when signed in (Settings). */
function AuthGate() {
  const { signedIn, mustChangePassword, isLoading } = useSession();
  const segments = useSegments();
  const router = useRouter();
  const first = segments[0] as string | undefined;

  useEffect(() => {
    if (isLoading) return;
    if (!signedIn) {
      if (first !== 'login') router.replace('/login' as Href);
    } else if (mustChangePassword) {
      if (first !== 'change-password') router.replace('/change-password' as Href);
    } else if (first === 'login') {
      router.replace('/');
    }
  }, [signedIn, mustChangePassword, isLoading, first, router]);

  return null;
}
