import React, { type ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { Feather } from "@expo/vector-icons";
import type { Property } from "@workspace/property-domain";
import { Text } from "./AppText";
import { PropertySpecIcon } from "./PropertySpecIcon";
import { useI18n } from "@/contexts/I18nContext";
import { useColors } from "@/hooks/useColors";
import { pilot2Theme, pilot2Typography } from "@/constants/pilot2Theme";
import { propertyVisualFacts } from "@/services/propertyVisualPresentation";

/** known physical facts only; absent values never become placeholder specifications. */
export function PropertyPresentationFacts({
  property,
  compact = false,
  style,
}: {
  property: Property;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { language, fonts, isRTL } = useI18n();
  const colors = useColors(),
    type = pilot2Typography(fonts),
    space = pilot2Theme.space;
  const facts = propertyVisualFacts(property, language).slice(
    0,
    compact ? 4 : 5,
  );
  if (!facts.length) return null;
  return (
    <View
      testID="property-visual-facts"
      style={[
        {
          direction: "ltr",
          flexDirection: isRTL ? "row-reverse" : "row",
          flexWrap: "wrap",
          gap: space.sm,
        },
        style,
      ]}
    >
      {facts.map((fact) => (
        <View
          key={fact.id}
          testID={`property-presentation-fact-${fact.id}`}
          style={{
            flexGrow: 1,
            flexBasis: compact ? "20%" : "28%",
            minWidth: compact ? 56 : 80,
            alignItems: "center",
            justifyContent: "center",
            gap: space.xs,
            paddingVertical: space.md,
            paddingHorizontal: space.xs,
            backgroundColor: colors.background,
            borderRadius: pilot2Theme.radius.control,
          }}
        >
          <PropertySpecIcon
            name={fact.icon}
            size={pilot2Theme.size.icon}
            color={colors.primary}
          />
          <Text
            style={{
              ...type.label,
              fontFamily: fonts.bold,
              color: colors.foreground,
              textAlign: "center",
            }}
          >
            {fact.value}
          </Text>
          <Text
            style={{
              ...type.caption,
              color: colors.mutedForeground,
              textAlign: "center",
            }}
          >
            {fact.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** preserves the caller's resolved identity and price, including its conflict/privacy projection. */
export function PropertyPresentationSummary({
  title,
  location,
  price,
  cadence,
  status,
  facts,
  variant = "card",
  style,
}: {
  title: string;
  location: string;
  price?: string;
  cadence?: string;
  status: ReactNode;
  facts?: ReactNode;
  variant?: "card" | "detail";
  style?: StyleProp<ViewStyle>;
}) {
  const { fonts, isRTL } = useI18n();
  const colors = useColors(),
    type = pilot2Typography(fonts),
    space = pilot2Theme.space;
  const detail = variant === "detail";
  const direction = {
    direction: "ltr" as const,
    writingDirection: isRTL ? ("rtl" as const) : ("ltr" as const),
    textAlign: isRTL ? ("right" as const) : ("left" as const),
  };
  return (
    <View
      testID={detail ? "property-identity-card" : "property-card-content"}
      style={[{ direction: "ltr", gap: space.md }, style]}
    >
      {status}
      <View style={{ gap: space.xs }}>
        <Text
          testID={detail ? "property-detail-title" : "property-card-title"}
          accessibilityRole={detail ? "header" : undefined}
          style={{
            ...direction,
            ...(detail ? type.title : type.heading),
            fontFamily: fonts.bold,
            color: colors.foreground,
          }}
        >
          {title}
        </Text>
        <View
          style={{
            direction: "ltr",
            flexDirection: isRTL ? "row-reverse" : "row",
            alignItems: "center",
            gap: space.sm,
          }}
        >
          <Feather
            name="map-pin"
            size={pilot2Theme.size.icon}
            color={colors.mutedForeground}
          />
          <Text
            testID={detail ? "property-compact-location" : "property-card-area"}
            style={{
              ...direction,
              ...type.label,
              color: colors.mutedForeground,
              flex: 1,
              minWidth: 0,
            }}
          >
            {location}
          </Text>
        </View>
      </View>
      {price !== undefined && (
        <View
          style={{
            direction: "ltr",
            flexDirection: isRTL ? "row-reverse" : "row",
            flexWrap: "wrap",
            alignItems: "baseline",
            gap: space.sm,
          }}
        >
          <Text
            testID={detail ? "property-compact-price" : "property-card-price"}
            style={{
              ...direction,
              ...type.title,
              color: colors.primary,
              flexShrink: 1,
            }}
          >
            {price}
          </Text>
          {!!cadence && (
            <Text
              testID="property-compact-cadence"
              style={{
                ...direction,
                ...type.label,
                color: colors.mutedForeground,
              }}
            >
              {cadence}
            </Text>
          )}
        </View>
      )}
      {facts}
    </View>
  );
}
