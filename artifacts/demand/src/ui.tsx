import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text as NativeText,
  TextInput,
  View,
  type TextInputProps,
  type TextProps,
} from "react-native";
import Svg, { Path } from "react-native-svg";
import { font, theme } from "./theme";

export type IconName = React.ComponentProps<typeof MaterialCommunityIcons>["name"];
export function Icon({ name, size = 22, color = theme.color.primary }: { name: IconName; size?: number; color?: string }) {
  return <MaterialCommunityIcons name={name} size={size} color={color} accessible={false} />;
}

const variants = {
  display: { fontFamily: font.bold, fontSize: 30, lineHeight: 42 },
  title: { fontFamily: font.bold, fontSize: 23, lineHeight: 34 },
  heading: { fontFamily: font.bold, fontSize: 17, lineHeight: 26 },
  body: { fontFamily: font.regular, fontSize: 16, lineHeight: 26 },
  label: { fontFamily: font.medium, fontSize: 15, lineHeight: 24 },
  caption: { fontFamily: font.regular, fontSize: 13.5, lineHeight: 21 },
} as const;
export function Text({
  variant = "body",
  color = theme.color.text,
  style,
  ...props
}: TextProps & { variant?: keyof typeof variants; color?: string }) {
  return (
    <NativeText
      {...props}
      style={[{ color, textAlign: "right", writingDirection: "rtl" }, variants[variant], style]}
    />
  );
}

export function Brand() {
  return (
    <View style={s.brand} accessible accessibilityLabel="فيو ستيت ديماند">
      <Svg width={28} height={28} viewBox="0 0 80 80">
        <Path d="M8 9h15l18 38L59 9h14L42 74z" fill={theme.color.primary} />
        <Path d="M34 9h15l-8 19z" fill={theme.color.primary} opacity={0.5} />
      </Svg>
      <NativeText style={s.brandText}>
        ViewState <NativeText style={{ color: theme.color.primary }}>Demand</NativeText>
      </NativeText>
    </View>
  );
}

export function Button({
  title,
  onPress,
  kind = "primary",
  icon,
  busy,
  disabled,
  testID,
}: {
  title: string;
  onPress: () => void;
  kind?: "primary" | "secondary" | "quiet";
  icon?: IconName;
  busy?: boolean;
  disabled?: boolean;
  testID?: string;
}) {
  const ink = kind === "primary" ? theme.color.onPrimary : theme.color.primary;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        s.button,
        kind === "primary" && { backgroundColor: theme.color.primary },
        kind === "secondary" && { backgroundColor: theme.color.surface, borderColor: theme.color.controlBorder, borderWidth: 1 },
        pressed && { opacity: 0.8 },
        (disabled || busy) && { opacity: 0.6 },
      ]}
    >
      {busy ? <ActivityIndicator color={ink} /> : icon ? <Icon name={icon} color={ink} size={20} /> : null}
      <Text variant="label" color={ink} style={{ textAlign: "center", fontFamily: font.bold }}>{title}</Text>
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  role = "radio",
  icon,
  testID,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  role?: "radio" | "checkbox";
  icon?: IconName;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole={role}
      accessibilityState={{ checked: selected }}
      aria-checked={selected}
      onPress={onPress}
      style={({ pressed }) => [s.chip, selected && s.selected, pressed && { opacity: 0.8 }]}
    >
      {icon ? <Icon name={icon} size={18} color={selected ? theme.color.onPrimary : theme.color.primary} /> : null}
      <Text variant="label" color={selected ? theme.color.onPrimary : theme.color.text}>{label}</Text>
    </Pressable>
  );
}

export function Tile({ label, icon, selected, onPress, third, testID }: { label: string; icon: IconName; selected: boolean; onPress: () => void; third?: boolean; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      aria-checked={selected}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [s.tile, third && { maxWidth: "32%" }, selected && s.selected, pressed && { opacity: 0.8 }]}
    >
      <Icon name={icon} size={30} color={selected ? theme.color.onPrimary : theme.color.primary} />
      <Text variant="label" color={selected ? theme.color.onPrimary : theme.color.text} style={{ textAlign: "center" }}>{label}</Text>
    </Pressable>
  );
}

export function Group({ title, hint, error, children }: { title: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 10 }}>
      <View>
        <Text variant="heading">{title}</Text>
        {hint ? <Text variant="caption" color={theme.color.muted}>{hint}</Text> : null}
      </View>
      {children}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </View>
  );
}
export const Wrap = ({ children }: { children: React.ReactNode }) => <View style={s.wrap}>{children}</View>;

export function ErrorText({ children }: { children: string }) {
  return (
    <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }} accessibilityRole="alert">
      <Icon name="alert-circle-outline" size={18} color={theme.color.danger} />
      <Text variant="caption" color={theme.color.danger} style={{ flex: 1 }}>{children}</Text>
    </View>
  );
}

export function Field({ label, error, suffix, ltr, ...props }: TextInputProps & { label: string; error?: string; suffix?: string; ltr?: boolean }) {
  const [focused, setFocused] = React.useState(false);
  return (
    <View style={{ gap: 6, flex: props.multiline ? undefined : 1, minWidth: 0 }}>
      <Text variant="label">{label}</Text>
      <View
        style={[
          s.field,
          props.multiline && { minHeight: 96, alignItems: "flex-start", paddingVertical: 10 },
          focused && { borderColor: theme.color.focus, backgroundColor: theme.color.primarySoft },
          !!error && { borderColor: theme.color.danger, backgroundColor: theme.color.dangerSoft },
        ]}
      >
        <TextInput
          {...props}
          accessibilityLabel={label}
          placeholderTextColor={theme.color.muted}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[s.input, { writingDirection: ltr ? "ltr" : "rtl" }, props.multiline && { minHeight: 76, textAlignVertical: "top" }]}
        />
        {suffix ? <Text variant="caption" color={theme.color.muted}>{suffix}</Text> : null}
      </View>
      {error ? <ErrorText>{error}</ErrorText> : null}
    </View>
  );
}

export function Card({ children, tone }: { children: React.ReactNode; tone?: "match" | "soft" }) {
  return (
    <View style={[s.card, tone === "match" && { backgroundColor: theme.color.match, borderColor: theme.color.match }, tone === "soft" && { backgroundColor: theme.color.primarySoft, borderColor: theme.color.primarySoft }]}>
      {children}
    </View>
  );
}

export function Rows({ rows }: { rows: { label: string; value: string }[] }) {
  return (
    <View>
      {rows.map((row, index) => (
        <View key={row.label} style={[s.row, index > 0 && { borderTopWidth: 1, borderTopColor: theme.color.border }]}>
          <Text variant="caption" color={theme.color.muted} style={{ width: 86 }}>{row.label}</Text>
          <Text variant="label" style={{ flex: 1 }}>{row.value}</Text>
        </View>
      ))}
    </View>
  );
}

export function Header({ title, onBack }: { title?: string; onBack?: () => void }) {
  return (
    <View style={s.header}>
      {onBack ? (
        <Pressable testID="back" accessibilityRole="button" accessibilityLabel="رجوع" onPress={onBack} style={s.back}>
          <Icon name="arrow-right" size={24} color={theme.color.text} />
        </Pressable>
      ) : null}
      {title ? <Text variant="heading" accessibilityRole="header" style={{ flex: 1 }}>{title}</Text> : <Brand />}
    </View>
  );
}

const s = StyleSheet.create({
  brand: { flexDirection: "row", direction: "ltr", alignItems: "center", gap: 6, minHeight: 48 },
  brandText: { fontFamily: font.bold, fontSize: 20, color: theme.color.text, letterSpacing: -0.4 },
  button: { minHeight: 54, borderRadius: 14, paddingHorizontal: 20, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center" },
  chip: { minHeight: 48, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor: theme.color.border, backgroundColor: theme.color.surface, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center" },
  selected: { backgroundColor: theme.color.primary, borderColor: theme.color.primary },
  tile: { flexBasis: "30%", flexGrow: 1, minHeight: 92, borderRadius: 16, borderWidth: 1, borderColor: theme.color.border, backgroundColor: theme.color.surface, alignItems: "center", justifyContent: "center", gap: 6, padding: 8 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  field: { minHeight: 52, borderRadius: 12, borderWidth: 1, borderColor: theme.color.controlBorder, backgroundColor: theme.color.surface, flexDirection: "row", alignItems: "center", paddingHorizontal: 14, gap: 8 },
  input: { flex: 1, minWidth: 0, fontFamily: font.medium, fontSize: 17, color: theme.color.text, textAlign: "right", paddingVertical: 8, outlineWidth: 0 },
  card: { backgroundColor: theme.color.surface, borderRadius: 20, borderWidth: 1, borderColor: theme.color.border, padding: 18, gap: 10 },
  row: { flexDirection: "row", gap: 12, paddingVertical: 9 },
  header: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 60, paddingHorizontal: 16 },
  back: { width: 48, height: 48, alignItems: "center", justifyContent: "center", marginRight: -12 },
});
