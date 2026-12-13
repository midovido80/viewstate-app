import { Text } from "@/components/AppText";
import {
  CANCEL_ACTION_COLOR,
  isCancelActionLabel,
} from "@/constants/cancelAction";
import {
  navigationButtonStyle,
  navigationButtonTextStyle,
} from "@/constants/navigation";
import {
  TouchableOpacity,
  ActivityIndicator,
  type ViewStyle,
  type TextStyle,
} from "react-native";
import { useColors } from "@/hooks/useColors";
import { useI18n } from "@/contexts/I18nContext";

interface ButtonProps {
  onPress: () => void;
  title: string;
  variant?: "primary" | "secondary" | "outline" | "whatsapp" | "navigation";
  size?: "default" | "large";
  disabled?: boolean;
  loading?: boolean;
  style?: ViewStyle;
  textStyle?: TextStyle;
  testID?: string;
}

/** A stable native press target across enabled, disabled and busy states. */
export function Button({
  onPress,
  title,
  variant = "primary",
  size = "default",
  disabled = false,
  loading = false,
  style,
  textStyle,
  testID,
}: ButtonProps) {
  const colors = useColors();
  const { fonts, t } = useI18n();
  const isBack = [
    t("capture.back"),
    t("studio.back"),
    "السابق",
    "Previous",
  ].includes(title);
  const isNavigation =
    variant === "navigation" ||
    [
      t("capture.back"),
      t("studio.back"),
      t("detail.edit"),
      t("home.title"),
    ].includes(title);
  const isCancel = isCancelActionLabel(title);
  const foreground = isCancel
    ? CANCEL_ACTION_COLOR
    : isBack
      ? colors.primary
      : isNavigation
        ? colors.pilot2
          ? colors.primary
          : navigationButtonTextStyle.color
        : variant === "whatsapp"
          ? colors.whatsappForeground
          : variant === "primary"
            ? "#FFFFFF"
            : variant === "outline"
              ? colors.primary
              : colors.foreground;
  const backgroundColor = isCancel
    ? colors.card
    : isBack
      ? colors.card
      : isNavigation
        ? colors.pilot2
          ? colors.card
          : navigationButtonStyle.backgroundColor
        : variant === "whatsapp"
          ? colors.whatsapp
          : variant === "primary"
            ? colors.primary
            : variant === "secondary"
              ? colors.secondary
              : colors.card;
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      testID={testID}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      style={[
        {
          minHeight: colors.pilot2 ? 48 : 56,
          borderRadius: 12,
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: 16,
          paddingVertical: 10,
          flexDirection: "row",
          gap: 8,
          borderWidth: 1,
          borderColor: variant === "outline" ? colors.primary : backgroundColor,
          backgroundColor,
          opacity: disabled || loading ? 0.55 : 1,
        },
        isNavigation && navigationButtonStyle,
        colors.pilot2 &&
          isNavigation && {
            backgroundColor: colors.card,
            borderColor: colors.border,
          },
        isBack && { backgroundColor: colors.card, borderColor: colors.primary },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={foreground} /> : null}
      <Text
        style={[
          {
            color: foreground,
            fontFamily: fonts.semiBold,
            fontSize: size === "large" ? 18 : colors.pilot2 ? 14 : 16,
            lineHeight: 23,
            textAlign: "center",
            flexShrink: 1,
          },
          textStyle,
          isCancel && { color: CANCEL_ACTION_COLOR },
        ]}
      >
        {title}
      </Text>
    </TouchableOpacity>
  );
}
