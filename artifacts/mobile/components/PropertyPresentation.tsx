import React, { type ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { Feather } from "@expo/vector-icons";
import type { Property } from "@workspace/property-domain";
import { Text } from "./AppText";
import { PropertySpecIcon } from "./PropertySpecIcon";
import { useI18n } from "@/contexts/I18nContext";
import { useColors } from "@/hooks/useColors";
import { pilot2Theme, pilot2Typography } from "@/constants/pilot2Theme";
import { propertyPresentationFacts } from "@/services/propertyPresentationLayout";

/** known physical facts only; absent values never become placeholder specifications. */
export function PropertyPresentationFacts({
  property,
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
  const facts = propertyPresentationFacts(property, language);
  if (!facts.length) return null;
  return (
    <View
      testID="property-visual-facts"
      style={[
        {
          direction: "ltr",
          flexDirection: isRTL ? "row-reverse" : "row",
          flexWrap: "wrap",
          columnGap: space.md,
          rowGap: space.sm,
          paddingVertical: space.xs,
        },
        style,
      ]}
    >
      {facts.map((fact) => (
        <View
          key={fact.id}
          testID={`property-presentation-fact-${fact.id}`}
          style={{
            direction: "ltr",
            flexDirection: isRTL ? "row-reverse" : "row",
            alignItems: "center",
            gap: space.xs,
          }}
        >
          <PropertySpecIcon
            name={fact.icon}
            size={16}
            color={colors.mutedForeground}
          />
          <Text
            style={{
              ...type.caption,
              fontFamily: fonts.medium,
              color: colors.foreground,
              writingDirection: isRTL ? "rtl" : "ltr",
            }}
          >
            {fact.value}
            {fact.id === "area" ? "" : ` ${fact.label}`}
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
      <View
        style={{
          direction: "ltr",
          flexDirection: isRTL ? "row-reverse" : "row",
          gap: space.sm,
          alignItems: "flex-start",
        }}
      >
        <View style={{ gap: space.xs, flex: 1, minWidth: 0 }}>
          <Text
            testID={detail ? "property-detail-title" : "property-card-title"}
            accessibilityRole={detail ? "header" : undefined}
            style={{
              ...direction,
              ...type.heading,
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
            <Feather name="map-pin" size={16} color={colors.mutedForeground} />
            <Text
              testID={
                detail ? "property-compact-location" : "property-card-area"
              }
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
              alignItems: isRTL ? "flex-start" : "flex-end",
              maxWidth: "44%",
              gap: space.xs,
            }}
          >
            <Text
              testID={detail ? "property-compact-price" : "property-card-price"}
              style={{
                ...direction,
                ...(detail ? type.title : type.heading),
                fontFamily: fonts.bold,
                color: colors.foreground,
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
      </View>
      {facts}
    </View>
  );
}
