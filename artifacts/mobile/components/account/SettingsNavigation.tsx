import { View, Pressable, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { Text } from "@/components/AppText";
import { useI18n } from "@/contexts/I18nContext";
import {
  pilot2Theme as theme,
  pilot2Typography,
} from "@/constants/pilot2Theme";

const destinations = [
  { route: "/", icon: "home", ar: "رئيسية", en: "Home" },
  { route: "/properties", icon: "grid", ar: "عقارات", en: "Properties" },
  { route: "/circle", icon: "users", ar: "دائرة", en: "Circle" },
  { route: "/matching", icon: "layers", ar: "مطابقة", en: "Matches" },
  { route: "/people", icon: "user", ar: "أشخاص", en: "People" },
] as const;

export function SettingsNavigation() {
  const { isRTL, language, fonts } = useI18n();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  return (
    <View
      accessibilityLabel={
        language === "ar" ? "التنقل الرئيسي" : "Main navigation"
      }
      style={[
        s.bar,
        {
          paddingBottom: Math.max(insets.bottom, theme.space.sm),
          flexDirection: isRTL ? "row-reverse" : "row",
        },
      ]}
    >
      {destinations.map((item) => (
        <Pressable
          key={item.route}
          testID={`settings-nav-${item.en.toLowerCase()}`}
          accessibilityRole="button"
          onPress={() => router.navigate(item.route)}
          style={({ pressed }) => [
            s.item,
            pressed && { backgroundColor: theme.color.pressed },
          ]}
        >
          <Feather
            name={item.icon}
            color={theme.color.primary}
            size={theme.size.icon}
          />
          <Text
            style={[
              pilot2Typography(fonts).caption,
              { color: theme.color.text, textAlign: "center" },
            ]}
          >
            {language === "ar" ? item.ar : item.en}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
const s = StyleSheet.create({
  bar: {
    direction: "ltr",
    backgroundColor: theme.color.surface,
    borderTopWidth: 1,
    borderColor: theme.color.border,
    paddingTop: theme.space.sm,
    paddingHorizontal: theme.space.xs,
  },
  item: {
    flex: 1,
    minHeight: theme.size.touch,
    alignItems: "center",
    justifyContent: "center",
    gap: theme.space.xs,
    borderRadius: theme.radius.control,
    paddingVertical: theme.space.xs,
  },
});
