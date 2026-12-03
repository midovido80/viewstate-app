import { Text } from "@/components/AppText";
import type { ReactNode } from "react";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import { useI18n } from "@/contexts/I18nContext";

export function RequirementServiceGroup({
  title,
  children,
  collapsible = false,
}: {
  title: string;
  children: ReactNode;
  collapsible?: boolean;
}) {
  const colors = useColors();
  const { fonts, isRTL } = useI18n();
  const [open, setOpen] = useState(!collapsible);
  return (
    <View
      style={[
        styles.group,
        { borderColor: colors.border, backgroundColor: colors.card },
      ]}
    >
      <Pressable
        disabled={!collapsible}
        accessibilityRole={collapsible ? "button" : undefined}
        accessibilityState={collapsible ? { expanded: open } : undefined}
        onPress={() => setOpen((value) => !value)}
        style={{ minHeight: 48, justifyContent: "center" }}
      >
        <Text
          accessibilityRole="header"
          style={[
            styles.title,
            {
              color: colors.foreground,
              backgroundColor: colors.background,
              fontFamily: fonts.bold,
              textAlign: isRTL ? "right" : "left",
            },
          ]}
        >
          {title}
          {collapsible ? (open ? " −" : " +") : ""}
        </Text>
      </Pressable>
      <View style={{ display: open ? "flex" : "none" }}>{children}</View>
    </View>
  );
}

export function RequirementServiceRow({
  label,
  checked,
  onPress,
  testID,
}: {
  label: string;
  checked: boolean;
  onPress(): void;
  testID?: string;
}) {
  const colors = useColors();
  const { fonts, isRTL } = useI18n();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      aria-checked={checked}
      onPress={onPress}
      style={[
        styles.option,
        styles.row,
        {
          flexDirection: isRTL ? "row-reverse" : "row",
          borderColor: colors.border,
        },
      ]}
    >
      <Text
        style={{
          flex: 1,
          textAlign: isRTL ? "right" : "left",
          color: colors.foreground,
          fontFamily: fonts.semiBold,
        }}
      >
        {label}
      </Text>
      <Feather
        name={checked ? "check-square" : "square"}
        size={22}
        color={checked ? colors.primary : colors.mutedForeground}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { borderWidth: 1, borderRadius: 12, overflow: "hidden" },
  title: { paddingHorizontal: 12, paddingVertical: 9, fontSize: 15 },
  row: {
    direction: "ltr",
    borderTopWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
  },
  option: {
    direction: "ltr",
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 7,
    alignItems: "center",
    gap: 10,
  },
});
