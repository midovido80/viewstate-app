import {
  Pressable,
  StyleSheet,
  Keyboard,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { usePathname, useRouter } from "expo-router";
import { Text } from "@/components/AppText";
import { useI18n } from "@/contexts/I18nContext";
import { useColors } from "@/hooks/useColors";
import { navigateHome } from "@/services/homeNavigation";

export function HomeButton({
  onHome,
  style,
  color,
  disabled = false,
  testID = "navigation-home",
}: {
  onHome?: () => void;
  style?: StyleProp<ViewStyle>;
  color?: string;
  disabled?: boolean;
  testID?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { language, isRTL, fonts } = useI18n();
  const colors = useColors();
  const label = language === "ar" ? "الرئيسية" : "Home";
  if (pathname === "/") return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      disabled={disabled}
      accessibilityState={{ disabled }}
      onPress={() => {
        Keyboard.dismiss();
        if (disabled) return;
        if (onHome) onHome();
        else navigateHome(router);
      }}
      style={[
        styles.button,
        {
          flexDirection: isRTL ? "row-reverse" : "row",
          opacity: disabled ? 0.5 : 1,
        },
        style,
      ]}
    >
      <Feather name="home" size={18} color={color ?? colors.primary} />
      <Text
        numberOfLines={1}
        style={{
          color: color ?? colors.primary,
          fontFamily: fonts.medium,
          fontSize: 13,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 8,
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    borderRadius: 10,
  },
});
