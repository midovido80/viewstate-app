import { Text } from "@/components/AppText";
import React from "react";
import { View } from "react-native";
import { useI18n } from "@/contexts/I18nContext";
import { useColors } from "@/hooks/useColors";
import { PropertySpecIcon } from "@/components/PropertySpecIcon";
import type { CompactPropertySpec } from "@/services/compactPropertyDetails";
import { pilot2Theme, pilot2Typography } from "@/constants/pilot2Theme";

export function CompactPropertySpecs({
  specs,
}: {
  specs: readonly CompactPropertySpec[];
  propertyType?: string;
}) {
  const { language, isRTL, fonts } = useI18n();
  const colors = useColors();
  const type = pilot2Typography(fonts);
  const space = pilot2Theme.space;
  if (!specs.length) return null;
  return (
    <View
      style={{
        backgroundColor: colors.card,
        borderRadius: pilot2Theme.radius.control,
        padding: space.lg,
      }}
      testID="property-compact-specifications"
    >
      <Text
        accessibilityRole="header"
        style={{
          ...type.heading,
          color: colors.foreground,
          textAlign: isRTL ? "right" : "left",
          marginBottom: space.sm,
        }}
      >
        {language === "ar" ? "تفاصيل إضافية" : "Additional details"}
      </Text>
      {specs.map((spec, index) => (
        <View
          key={spec.fieldId}
          testID={`property-spec-${spec.fieldId}`}
          style={{
            direction: "ltr",
            flexDirection: isRTL ? "row-reverse" : "row",
            alignItems: "center",
            gap: space.sm,
            paddingVertical: space.sm,
            borderTopWidth: index === 0 ? 0 : 1,
            borderColor: colors.border,
          }}
        >
          <PropertySpecIcon
            name={spec.icon}
            size={16}
            color={colors.mutedForeground}
          />
          <Text
            style={{
              ...type.label,
              color: colors.mutedForeground,
              flex: 1,
              minWidth: 0,
              textAlign: isRTL ? "right" : "left",
            }}
          >
            {spec.label}
          </Text>
          <Text
            style={{
              ...type.label,
              color: colors.foreground,
              flex: 1,
              minWidth: 0,
              textAlign: isRTL ? "left" : "right",
              writingDirection: isRTL ? "rtl" : "ltr",
            }}
          >
            {spec.value}
          </Text>
        </View>
      ))}
    </View>
  );
}
