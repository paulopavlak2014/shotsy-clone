import type { ComponentProps } from 'react';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { View, useWindowDimensions } from 'react-native';
import { AppSidebar } from '@/components/ui';
import { useTheme } from '@/theme';

type IonName = ComponentProps<typeof Ionicons>['name'];

export default function TabsLayout() {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  // Em telas grandes a navegação vira sidebar e a barra inferior some.
  const showSidebar = width >= 960;

  const iconFor = (focused: boolean, active: IonName, inactive: IonName) => (
    <Ionicons name={focused ? active : inactive} size={23} color={focused ? colors.text : colors.textFaint} />
  );

  const tabs = (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.text,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: 64,
          paddingTop: 8,
          paddingBottom: 8,
          elevation: 0,
          ...(showSidebar ? { display: 'none' as const } : null),
        },
        tabBarLabelStyle: { fontSize: 10.5, fontWeight: '600', letterSpacing: 0.1 },
        tabBarItemStyle: { paddingVertical: 2 },
        headerShown: false,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'In?cio',
          tabBarIcon: ({ focused }) => iconFor(focused, 'home', 'home-outline'),
        }}
      />
      <Tabs.Screen
        name="injections"
        options={{
          title: 'Inje??es',
          tabBarIcon: ({ focused }) => iconFor(focused, 'medkit', 'medkit-outline'),
        }}
      />
      <Tabs.Screen
        name="side-effects"
        options={{
          title: 'Efeitos',
          tabBarIcon: ({ focused }) => iconFor(focused, 'warning', 'warning-outline'),
        }}
      />
      <Tabs.Screen
        name="progress"
        options={{
          title: 'Progresso',
          tabBarIcon: ({ focused }) => iconFor(focused, 'trending-up', 'trending-up-outline'),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Ajustes',
          tabBarIcon: ({ focused }) => iconFor(focused, 'settings', 'settings-outline'),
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
