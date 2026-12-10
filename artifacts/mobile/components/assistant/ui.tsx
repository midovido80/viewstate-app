import { useColors } from "@/hooks/useColors";
import { Text } from "@/components/AppText";
import { TextInput } from "@/components/FormField";
import React from "react";
import {
  View,
  Pressable,
  Modal,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
  type TextInputProps,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { useI18n } from "@/contexts/I18nContext";
import { useScreenInsets } from "@/hooks/useScreenInsets";
import { s, assistantTone as c } from "./styles";
export function useAssistantUI() {
  const { isRTL, fonts } = useI18n();
  // The app root already sets layout direction. Reversing the row again mirrors RTL twice.
  return {
    fonts,
    row: "row" as const,
    align: isRTL ? ("right" as const) : ("left" as const),
  };
}
export function CountBadge({
  count,
  label,
}: {
  count: number;
  label?: string;
}) {
  const { fonts } = useAssistantUI();
  return (
    <View
      accessibilityLabel={label ?? String(count)}
      style={[s.badge, !count && s.badgeZero]}
    >
      <Text
        style={[
          s.badgeText,
          { fontFamily: fonts.semiBold, color: count ? "#FFFFFF" : c.red },
        ]}
      >
        {count}
      </Text>
    </View>
  );
}
export function Action({
  label,
  onPress,
  icon,
  tone = "secondary",
  disabled,
  testID,
}: {
  label: string;
  onPress: () => void;
  icon?: React.ComponentProps<typeof Feather>["name"];
  tone?: "primary" | "secondary" | "quiet" | "danger" | "success";
  disabled?: boolean;
  testID?: string;
}) {
  const { fonts, row } = useAssistantUI();
  const colors = useColors();
  const palette = colors.pilot2
    ? {
        ...c,
        blue: colors.primary,
        ink: colors.foreground,
        pale: colors.secondary,
        neutral: colors.card,
      }
    : c;
  const color =
    tone === "primary"
      ? "#FFFFFF"
      : tone === "danger"
        ? palette.red
        : tone === "success"
          ? palette.green
          : tone === "quiet"
            ? palette.ink
            : palette.blue;
  const backgroundColor =
    tone === "primary"
      ? palette.blue
      : tone === "danger"
        ? palette.redBg
        : tone === "success"
          ? palette.greenBg
          : tone === "quiet"
            ? palette.neutral
            : palette.pale;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.button,
        {
          flexDirection: row,
          backgroundColor,
          opacity: disabled ? 0.45 : pressed ? 0.75 : 1,
        },
      ]}
    >
      {icon && <Feather name={icon} size={17} color={color} />}
      <Text
        style={[
          s.buttonText,
          { color, fontFamily: fonts.semiBold, flexShrink: 1 },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}
export function AssistantText({
  children,
  muted,
  bold,
  size = 14,
  color,
  center,
}: {
  children: React.ReactNode;
  muted?: boolean;
  bold?: boolean;
  size?: number;
  color?: string;
  center?: boolean;
}) {
  const { fonts, align } = useAssistantUI();
  const colors = useColors();
  return (
    <Text
      style={{
        color: color ?? (muted ? colors.mutedForeground : colors.foreground),
        fontFamily: bold ? fonts.semiBold : fonts.regular,
        fontSize: size,
        lineHeight: size * 1.55,
        textAlign: center ? "center" : align,
        flexShrink: 1,
      }}
    >
      {children}
    </Text>
  );
}
export function AssistantField({
  label,
  error,
  ...props
}: TextInputProps & { label: string; error?: string }) {
  const { fonts, align } = useAssistantUI();
  return (
    <View style={s.field}>
      <Text style={[s.label, { fontFamily: fonts.semiBold, textAlign: align }]}>
        {label}
      </Text>
      <TextInput
        {...props}
        invalid={!!error}
        accessibilityLabel={label}
        placeholderTextColor={c.muted}
        style={[
          s.input,
          { fontFamily: fonts.regular, textAlign: align },
          !!error && { borderColor: c.red, backgroundColor: c.redBg },
          props.multiline && { minHeight: 90, textAlignVertical: "top" },
          props.style,
        ]}
      />
      {error ? (
        <AssistantText color={c.red} size={13}>
          {error}
        </AssistantText>
      ) : null}
    </View>
  );
}
export function AlertNote({
  children,
  onRetry,
  retryLabel,
}: {
  children: React.ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <View accessibilityRole="alert" style={s.alert}>
      <AssistantText color={c.red}>{children}</AssistantText>
      {onRetry && (
        <Action label={retryLabel ?? ""} onPress={onRetry} tone="danger" />
      )}
    </View>
  );
}
export function AssistantSheet({
  title,
  onClose,
  children,
  footer,
  busy,
  bottom = false,
  animationType = "none",
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  busy?: boolean;
  bottom?: boolean;
  animationType?: "none" | "slide";
}) {
  const insets = useScreenInsets("modal"),
    { row, fonts, align } = useAssistantUI();
  return (
    <Modal
      visible
      transparent
      animationType={animationType}
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={busy ? () => undefined : onClose}
    >
      <KeyboardAvoidingView
        behavior={
          Platform.OS === "ios"
            ? "padding"
            : Platform.OS === "android"
              ? "height"
              : undefined
        }
        style={[
          s.backdrop,
          {
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
            paddingLeft: Math.max(16, insets.left),
            paddingRight: Math.max(16, insets.right),
          },
          bottom && { justifyContent: "flex-end" },
        ]}
      >
        <Pressable
          accessibilityLabel={title}
          accessibilityRole="button"
          accessible={false}
          importantForAccessibility="no"
          tabIndex={-1}
          disabled={busy}
          onPress={onClose}
          style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0 }}
        />
        <View
          accessibilityViewIsModal
          style={[s.sheet, { direction: align === "right" ? "rtl" : "ltr" }]}
        >
          <View style={[s.sheetHeader, { flexDirection: row }]}>
            <Text
              accessibilityRole="header"
              style={[
                s.sectionTitle,
                s.grow,
                { fontFamily: fonts.bold, textAlign: align },
              ]}
            >
              {title}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={align === "right" ? "إغلاق" : "Close"}
              disabled={busy}
              style={s.iconButton}
              onPress={onClose}
            >
              <Feather name="x" color={c.ink} size={23} />
            </Pressable>
          </View>
          <ScrollView
            style={s.sheetBody}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={s.sheetContent}
            bounces={false}
          >
            {children}
          </ScrollView>
          {footer ? (
            <View style={[s.sheetFooter, { flexDirection: row }]}>
              {busy && <ActivityIndicator color={c.blue} />}
              {footer}
            </View>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
