import { Tabs } from 'expo-router';
import { Image, ImageSourcePropType, View, useWindowDimensions } from 'react-native';
import { AppSidebar } from '@/components/ui';
import { useTheme } from '@/theme';

const TAB_ICONS: Record<string, ImageSourcePropType> = {
  index: require('../../assets/flaticon/home.png'),
  injections: require('../../assets/flaticon/syringe.png'),
  'side-effects': require('../../assets/flaticon/effects.png'),
  progress: require('../../assets/flaticon/progress.png'),
  settings: require('../../assets/flaticon/settings.png'),
};

export default function TabsLayout() {
  const { colors, isDark } = useTheme();
  const { width } = useWindowDimensions();
  // Em telas grandes a navegação vira sidebar e a barra inferior some.
  const showSidebar = width >= 960;

  const iconFor = (name: keyof typeof TAB_ICONS, focused: boolean) => (
    <View
      style={{
        width: 38,
        height: 28,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: focused ? (isDark ? colors.primarySoft : '#eaf3ff') : 'transparent',
      }}
    >
      <Image
        source={TAB_ICONS[name]}
        style={{ width: 23, height: 23, opacity: focused ? 1 : 0.7 }}
        resizeMode="contain"
      />
    </View>
  );

  const tabs = (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: isDark ? colors.primaryDark : '#1b5fc0',
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: 70,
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
          tabBarIcon: ({ focused }) => iconFor('index', focused),
        }}
      />
      <Tabs.Screen
        name="injections"
        options={{
          title: 'Injeções',
          tabBarIcon: ({ focused }) => iconFor('injections', focused),
        }}
      />
      <Tabs.Screen
        name="side-effects"
        options={{
          title: 'Efeitos',
          tabBarIcon: ({ focused }) => iconFor('side-effects', focused),
        }}
      />
      <Tabs.Screen
        name="progress"
        options={{
          title: 'Progresso',
          tabBarIcon: ({ focused }) => iconFor('progress', focused),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Ajustes',
          tabBarIcon: ({ focused }) => iconFor('settings', focused),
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
