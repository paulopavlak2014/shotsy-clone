import type { ComponentProps } from 'react';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { View, useWindowDimensions } from 'react-native';
import { AppSidebar } from '@/components/ui';
import { useTheme } from '@/theme';
import { categoryInk, categoryTintFor, type CategoryTone } from '@/theme/tokens';

type IonName = ComponentProps<typeof Ionicons>['name'];

export default function TabsLayout() {
  const { colors, isDark } = useTheme();
  const { width } = useWindowDimensions();
  // Em telas grandes a navegação vira sidebar e a barra inferior some.
  const showSidebar = width >= 960;

  /** Cada aba tem um tom próprio (um de cada cor), ativo ou não. */
  const iconFor = (focused: boolean, active: IonName, inactive: IonName, tone: CategoryTone) => {
    const ink = categoryInk[tone];
    return (
      <View
        style={{
          width: 40,
          height: 28,
          borderRadius: 10,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: focused ? ink : categoryTintFor(tone, isDark),
        }}
      >
        <Ionicons name={focused ? active : inactive} size={19} color={focused ? '#ffffff' : ink} />
      </View>
    );
  };

  const tabs = (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.text,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: 68,
          paddingTop: 8,
          paddingBottom: 8,
          elevation: 0,
          ...(showSidebar ? { display: 'none' as const } : null),
        },
        tabBarLabelStyle: { fontSize: 10.5, fontWeight: '700', letterSpacing: 0.1 },
        tabBarItemStyle: { paddingVertical: 2 },
        headerShown: false,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Início',
          tabBarActiveTintColor: categoryInk.dose,
          tabBarIcon: ({ focused }) => iconFor(focused, 'home', 'home-outline', 'dose'),
        }}
      />
      <Tabs.Screen
        name="injections"
        options={{
          title: 'Injeções',
          tabBarActiveTintColor: categoryInk.mood,
          tabBarIcon: ({ focused }) => iconFor(focused, 'medkit', 'medkit-outline', 'mood'),
        }}
      />
      <Tabs.Screen
        name="side-effects"
        options={{
          title: 'Efeitos',
          tabBarActiveTintColor: categoryInk.effect,
          tabBarIcon: ({ focused }) => iconFor(focused, 'warning', 'warning-outline', 'effect'),
        }}
      />
      <Tabs.Screen
        name="progress"
        options={{
          title: 'Progresso',
          tabBarActiveTintColor: categoryInk.stock,
          tabBarIcon: ({ focused }) => iconFor(focused, 'trending-up', 'trending-up-outline', 'stock'),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Ajustes',
          tabBarActiveTintColor: categoryInk.pressure,
          tabBarIcon: ({ focused }) => iconFor(focused, 'settings', 'settings-outline', 'pressure'),
        }}
      />
    </Tabs>
  );

  if (!showSidebar) return tabs;

  return (
    <View style={{ flex: 1, flexDirection: 'row' }}>
      <AppSidebar />
      <View style={{ flex: 1 }}>{tabs}</View>
    </View>
  );
}
