import { StatusBar } from 'expo-status-bar';
import { Stack } from 'expo-router';
import { AuthProvider } from '../lib/AuthProvider';
import { LanguageProvider } from '../lib/i18n';
import { PriceSourceProvider } from '../lib/priceSource';
import { colors } from '../lib/theme';

export default function RootLayout() {
  return (
    <LanguageProvider>
      <PriceSourceProvider>
        <AuthProvider>
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen
              name="card/[id]"
              options={{
                headerShown: true,
                headerTransparent: false,
                title: '',
                headerStyle: { backgroundColor: colors.background },
                headerTintColor: colors.text,
              }}
            />
            <Stack.Screen
              name="stats"
              options={{
                headerShown: true,
                headerTransparent: false,
                title: '',
                headerStyle: { backgroundColor: colors.background },
                headerTintColor: colors.text,
              }}
            />
            <Stack.Screen
              name="sets"
              options={{
                headerShown: true,
                headerTransparent: false,
                title: '',
                headerStyle: { backgroundColor: colors.background },
                headerTintColor: colors.text,
              }}
            />
            <Stack.Screen
              name="set/[id]"
              options={{
                headerShown: true,
                headerTransparent: false,
                title: '',
                headerStyle: { backgroundColor: colors.background },
                headerTintColor: colors.text,
              }}
            />
            <Stack.Screen
              name="hunt"
              options={{
                headerShown: true,
                headerTransparent: false,
                title: '',
                headerStyle: { backgroundColor: colors.background },
                headerTintColor: colors.text,
              }}
            />
            <Stack.Screen
              name="collection/[id]"
              options={{
                headerShown: true,
                headerTransparent: false,
                title: '',
                headerStyle: { backgroundColor: colors.background },
                headerTintColor: colors.text,
              }}
            />
          </Stack>
          <StatusBar style="light" />
        </AuthProvider>
      </PriceSourceProvider>
    </LanguageProvider>
  );
}
