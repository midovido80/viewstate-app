import { isCollaborationWorkspacePath } from "@/services/screenInsets";
import { usePathname } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { pilot2Theme as theme } from "@/constants/pilot2Theme";
import { Text } from "@/components/AppText";
import React, { useEffect, useRef, useState } from "react";
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import type { Tabs } from "expo-router";
import { useI18n } from "@/contexts/I18nContext";
import { useColors } from "@/hooks/useColors";
import { useScreenInsets } from "@/hooks/useScreenInsets";
import { nextDesign as n } from "@/constants/nextDesign";
import { NavigationIcon, type NavigationDestination } from "./NavigationIcon";

type Props = Parameters<
  NonNullable<React.ComponentProps<typeof Tabs>["tabBar"]>
>[0];
const destinations: readonly NavigationDestination[] = [
  "index",
  "properties",
  "circle",
  "matching",
  "people",
];

function TabIconMotion({
  selected,
  children,
}: {
  selected: boolean;
  children: React.ReactNode;
}) {
  const raised = useSharedValue(selected ? -12 : 0);
  useEffect(() => {
    raised.set(
      withSpring(selected ? -12 : 0, {
        duration: 400,
        dampingRatio: 1,
        reduceMotion: ReduceMotion.System,
      }),
    );
  }, [selected, raised]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: raised.get() }],
  }));
  return <Animated.View style={[styles.icon, style]}>{children}</Animated.View>;
}

export function RaisedTabBar({ state, descriptors, navigation }: Props) {
  const pathname = usePathname();
  const pilotHome =
    pathname === "/" ||
    pathname === "/properties" ||
    isCollaborationWorkspacePath(pathname);
  const { isRTL, fonts, language } = useI18n(),
    colors = useColors(),
    insets = useScreenInsets();
  const visibleDestinations = destinations.filter((name) =>
    state.routes.some((route) => route.name === name),
  );
  const active = visibleDestinations.findIndex(
    (name) => name === state.routes[state.index]?.name,
  );
  const [rowWidth, setRowWidth] = useState(0);
  const indicatorX = useSharedValue(0);
  const measured = useRef(false);
  useEffect(() => {
    if (!rowWidth || active < 0) return;
    const slot = rowWidth / visibleDestinations.length;
    const visualIndex = isRTL
      ? visibleDestinations.length - 1 - active
      : active;
    const target = slot * (visualIndex + 0.5) - 48;
    indicatorX.set(
      measured.current
        ? withSpring(target, {
            duration: 400,
            dampingRatio: 1,
            reduceMotion: ReduceMotion.System,
          })
        : target,
    );
    measured.current = true;
  }, [active, rowWidth, isRTL, visibleDestinations.length, indicatorX]);
  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: indicatorX.get() }],
  }));
  const surface = pilotHome ? theme.color.surface : colors.card;
  return (
    <View
      accessibilityRole="tablist"
      testID="raised-tab-bar"
      style={[
        styles.bar,
        {
          backgroundColor: pilotHome ? theme.color.surface : colors.card,
          paddingBottom: insets.bottom,
          paddingLeft: Math.max(insets.left, 8),
          paddingRight: Math.max(insets.right, 8),
        },
      ]}
    >
      <View
        {...(Platform.OS === "web" ? { dir: "ltr" as const } : {})}
        onLayout={(event) => setRowWidth(event.nativeEvent.layout.width)}
        style={[styles.row, { flexDirection: isRTL ? "row-reverse" : "row" }]}
      >
        {rowWidth > 0 && active >= 0 && (
          <Animated.View
            pointerEvents="none"
            accessible={false}
            style={[styles.indicator, indicatorStyle]}
          >
            <Svg width={96} height={30} viewBox="0 0 96 30">
              <Path
                d="M0 30 C18 30 19 0 48 0 C77 0 78 30 96 30 Z"
                fill={surface}
              />
            </Svg>
            <View
              style={[
                styles.activeCircle,
                {
                  backgroundColor: theme.color.primarySoft,
                  borderColor: theme.color.primary,
                },
              ]}
            />
          </Animated.View>
        )}
        {visibleDestinations.map((destination) => {
          const route = state.routes.find((item) => item.name === destination);
          if (!route) return null;
          const { options } = descriptors[route.key];
          const selected = state.routes[state.index].key === route.key;
          const compactTitles = {
            index: "رئيسية",
            properties: "عقارات",
            circle: "دائرة",
            matching: "مطابقة",
            people: "أشخاص",
          };
          const title =
            pilotHome && language === "ar"
              ? compactTitles[destination]
              : (options.title ?? destination);
          return (
            <Pressable
              key={route.key}
              testID={`nav-${destination}`}
              accessibilityRole="tab"
              aria-selected={selected}
              accessibilityState={{ selected }}
              accessibilityLabel={options.tabBarAccessibilityLabel ?? title}
              onPress={() => {
                const event = navigation.emit({
                  type: "tabPress",
                  target: route.key,
                  canPreventDefault: true,
                });
                if (!selected && !event.defaultPrevented)
                  navigation.navigate(route.name, route.params);
              }}
              onLongPress={() =>
                navigation.emit({ type: "tabLongPress", target: route.key })
              }
              style={({ pressed }) => [
                styles.button,
                pilotHome && {
                  backgroundColor: "transparent",
                  borderWidth: 0,
                  minHeight: 54,
                  borderRadius: 0,
                },
                pressed &&
                  (pilotHome
                    ? { backgroundColor: theme.color.primarySoft }
                    : styles.pressed),
              ]}
            >
              <TabIconMotion selected={selected}>
                {pilotHome ? (
                  <Feather
                    name={
                      (
                        {
                          index: "home",
                          properties: "grid",
                          circle: "users",
                          matching: "layers",
                          people: "user",
                        } as const
                      )[destination]
                    }
                    size={22}
                    color={selected ? theme.color.primary : theme.color.muted}
                  />
                ) : (
                  <NavigationIcon
                    destination={destination}
                    selected={selected}
                    size={30}
                  />
                )}
              </TabIconMotion>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
                maxFontSizeMultiplier={1.3}
                style={[
                  styles.label,
                  {
                    fontFamily: selected ? fonts.bold : fonts.medium,
                    color: pilotHome
                      ? selected
                        ? theme.color.primary
                        : theme.color.muted
                      : selected
                        ? n.blue
                        : n.muted,
                    writingDirection: isRTL ? "rtl" : "ltr",
                  },
                ]}
              >
                {title}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  bar: {
    position: "relative",
    zIndex: 100,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: n.border,
  },
  row: { position: "relative", direction: "ltr", alignItems: "stretch" },
  indicator: { position: "absolute", left: 0, top: -25, width: 96, height: 64 },
  activeCircle: {
    position: "absolute",
    top: 13,
    left: 26,
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
  },
  icon: {
    width: 44,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  button: {
    flex: 1,
    minWidth: 0,
    minHeight: 68,
    paddingHorizontal: 3,
    paddingVertical: 7,
    gap: 4,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
    backgroundColor: "transparent",
  },
  pressed: { backgroundColor: "#DFEAFA" },
  label: { fontSize: 12, lineHeight: 18, textAlign: "center", flexShrink: 1 },
});
