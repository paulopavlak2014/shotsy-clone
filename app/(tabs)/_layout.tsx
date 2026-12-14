import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { View, useWindowDimensions } from 'react-native';
import { AppSidebar } from '@/components/ui';
import { useTheme } from '@/theme';

export default function TabsLayout() {
  const { isDark, colors } = useTheme();
  const { width } = useWindowDimensions();
  // Em telas grandes a navegação vira sidebar e a barra inferior some.
  const showSidebar = width >= 960;

  const tabs = (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          borderTopWidth: 0,
          borderRadius: 26,
          marginHorizontal: 12,
          marginBottom: 8,
          elevation: 10,
          shadowColor: colors.shadow,
          shadowOffset: { width: 0, height: -2 },
          shadowOpacity: isDark ? 0.5 : 0.1,
          shadowRadius: 16,
          height: 62,
          paddingTop: 6,
          paddingBottom: 6,
          ...(showSidebar ? { display: 'none' as const } : null),
        },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600', letterSpacing: 0.2 },
        tabBarIconStyle: { marginBottom: 2 },
        headerShown: false,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Início',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="home-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="injections"
        options={{
          title: 'Injeções',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="medkit-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="side-effects"
        options={{
          title: 'Efeitos',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="warning-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="progress"
        options={{
          title: 'Progresso',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="trending-up-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Ajustes',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="settings-outline" size={size} color={color} />
          ),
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
