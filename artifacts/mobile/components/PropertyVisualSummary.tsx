import { FeedbackPressable } from "./MotionFeedback";
import { Text } from "@/components/AppText";
import { RecordDateFooter } from "./RecordDateFooter";
import React, { useState } from "react";
import { RecordActionMenu, RecordActionsButton } from "./RecordActionMenu";
import { Pressable, View } from "react-native";
import type { Property } from "@workspace/property-domain";
import { Feather } from "@expo/vector-icons";
import { useI18n } from "@/contexts/I18nContext";
import { useColors } from "@/hooks/useColors";
import {
  propertyVisualFacts,
  propertyOfferStatus,
  propertyCardHeading,
  propertyCardSpecifications,
} from "@/services/propertyVisualPresentation";
import { PropertySpecIcon } from "@/components/PropertySpecIcon";
import { nextDesign as n } from "@/constants/nextDesign";
import { useRouter } from "expo-router";
import { matchingTarget } from "@/services/matchingScope";
import { PropertyCover } from "@/components/PropertyCover";
import { pilot2Theme as theme } from "@/constants/pilot2Theme";
export function PropertyStatus({ property }: { property: Property }) {
  const { language, fonts, isRTL } = useI18n(),
    s = propertyOfferStatus(property, language);
  return (
    <View
      style={{
        direction: "ltr",
        alignSelf: isRTL ? "flex-end" : "flex-start",
        borderRadius: 6,
        backgroundColor: s.background,
        paddingHorizontal: 8,
        paddingVertical: 2,
      }}
    >
      <Text
        style={{
          fontFamily: fonts.medium,
          color: s.color,
          fontSize: 14,
          lineHeight: 21,
          textAlign: isRTL ? "right" : "left",
          writingDirection: isRTL ? "rtl" : "ltr",
        }}
      >
        {s.label}
      </Text>
    </View>
  );
}
export function PropertyFactStrip({
  property,
  compact = false,
}: {
  property: Property;
  compact?: boolean;
}) {
  const { language, isRTL, fonts } = useI18n(),
    colors = useColors(),
    facts = propertyVisualFacts(property, language);
  if (!facts.length) return null;
  return (
    <View
      testID="property-visual-facts"
      style={{
        direction: "ltr",
        flexDirection: isRTL ? "row-reverse" : "row",
        gap: compact ? 6 : 0,
        flexWrap: compact ? "nowrap" : "wrap",
        borderWidth: compact ? 0 : 1,
        borderColor: n.border,
        overflow: "hidden",
        backgroundColor: compact ? "transparent" : colors.card,
        borderRadius: 12,
        paddingVertical: compact ? 2 : 12,
      }}
    >
      {facts.map((f) => (
        <View
          key={f.id}
          style={{
            flex: compact ? 1 : undefined,
            width: compact ? undefined : "50%",
            minWidth: 0,
            minHeight: compact ? undefined : 68,
            padding: compact ? 0 : 10,
            borderWidth: compact ? 0 : 0.5,
            borderColor: n.border,
            alignItems: "center",
            justifyContent: "center",
            gap: 4,
          }}
        >
          <PropertySpecIcon
            name={f.icon}
            size={compact ? 17 : 23}
            color={colors.primary}
          />
          <Text
            style={{
              fontFamily: fonts.semiBold,
              color: colors.foreground,
              fontSize: compact ? 11 : 14,
              textAlign: "center",
            }}
          >
            {f.value}
          </Text>
          {!compact && (
            <Text
              style={{
                fontFamily: fonts.regular,
                color: colors.mutedForeground,
                fontSize: 11,
                textAlign: "center",
              }}
            >
              {f.label}
            </Text>
          )}
        </View>
      ))}
    </View>
  );
}
export function PropertyVisualCard({
  property,
  title,
  area,
  price,
  onPress,
  onShareToCircles,
  createdAt,
  testID,
}: {
  property: Property;
  title: string;
  area: string;
  price: string;
  onPress: () => void;
  onShareToCircles?: () => void;
  createdAt?: number;
  testID: string;
}) {
  const { isRTL, fonts, language } = useI18n(),
    colors = useColors(),
    router = useRouter();
  const heading = propertyCardHeading(property, title);
  const [actionsOpen, setActionsOpen] = useState(false);
  const choose = (work: () => void) => () => {
    setActionsOpen(false);
    work();
  };
  return (
    <View
      style={{
        direction: "ltr",
        backgroundColor: colors.card,
        borderRadius: colors.cardRadius,
        borderWidth: 1.5,
        borderColor: theme.color.primary,
        overflow: "hidden",
      }}
    >
      <FeedbackPressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${heading}, ${area}, ${price}`}
        onPress={onPress}
        onLongPress={() => setActionsOpen(true)}
        style={({ pressed }) => ({
          opacity: pressed ? 0.85 : 1,
          direction: "ltr",
          flexDirection: isRTL ? "row-reverse" : "row",
          alignItems: "stretch",
          gap: 12,
          padding: 12,
        })}
      >
        <PropertyCover
          property={property}
          label={heading}
          style={{ width: 96, height: 112, borderRadius: 12 }}
        />
        <View style={{ flex: 1, minWidth: 0 }}>
          <PropertyCardContent
            property={property}
            title={title}
            area={area}
            price={price}
          />
        </View>
      </FeedbackPressable>
      <RecordActionMenu
        onClose={() => setActionsOpen(false)}
        menu={
          actionsOpen
            ? {
                title: heading,
                actions: [
                  {
                    id: "view",
                    label: language === "ar" ? "عرض التفاصيل" : "View details",
                    onPress: choose(onPress),
                  },
                  {
                    id: "edit",
                    label: language === "ar" ? "تعديل العقار" : "Edit property",
                    onPress: choose(() =>
                      router.push(
                        `/property/${encodeURIComponent(property.core.id)}?edit=1` as never,
                      ),
                    ),
                  },
                  {
                    id: "match",
                    label: language === "ar" ? "طابق" : "Match",
                    onPress: choose(() =>
                      router.push(
                        matchingTarget({
                          kind: "property",
                          id: property.core.id,
                        }) as never,
                      ),
                    ),
                  },
                  ...(onShareToCircles
                    ? [
                        {
                          id: "share",
                          label:
                            language === "ar"
                              ? "شارك في دائرة"
                              : "Share to circles",
                          onPress: choose(onShareToCircles),
                        },
                      ]
                    : []),
                  {
                    id: "delete",
                    label:
                      language === "ar" ? "حذف العقار…" : "Delete property…",
                    danger: true,
                    onPress: choose(() =>
                      router.push(
                        `/property/${encodeURIComponent(property.core.id)}?action=delete` as never,
                      ),
                    ),
                  },
                ],
              }
            : null
        }
      />
      <View
        style={{
          alignItems: isRTL ? "flex-start" : "flex-end",
          paddingHorizontal: 8,
        }}
      >
        <RecordActionsButton
          label={language === "ar" ? "إجراءات العقار" : "Property actions"}
          onPress={() => setActionsOpen(true)}
        />
      </View>
      <RecordDateFooter timestamp={createdAt} />
    </View>
  );
}

export function PropertyCardContent({
  property,
  title,
  area,
  price,
}: {
  property: Property;
  title: string;
  area: string;
  price: string;
}) {
  const { isRTL, fonts, language } = useI18n(),
    colors = useColors();
  const heading = propertyCardHeading(property, title);
  const specifications = propertyCardSpecifications(property, language);
  // Android's paragraph alignment is inherited separately from bidi text shaping.
  const text = {
    direction: "ltr" as const,
    writingDirection: isRTL ? ("rtl" as const) : ("ltr" as const),
    textAlign: isRTL ? ("right" as const) : ("left" as const),
  };
  return (
    <View testID="property-card-content" style={{ direction: "ltr", gap: 3 }}>
      <View
        style={{
          direction: "ltr",
          flexDirection: "column",
          alignItems: "stretch",
          gap: 6,
        }}
      >
        <Text
          testID="property-card-title"
          style={[
            text,
            {
              flexShrink: 1,
              fontFamily: fonts.bold,
              fontSize: 16,
              lineHeight: 23,
              color: colors.cardForeground,
            },
          ]}
        >
          {heading}
        </Text>
        <PropertyStatus property={property} />
      </View>
      {specifications ? (
        <Text
          testID="property-card-specifications"
          style={[
            text,
            {
              fontFamily: fonts.medium,
              fontSize: 14,
              lineHeight: 22,
              color: colors.foreground,
            },
          ]}
        >
          {specifications}
        </Text>
      ) : null}
      <View
        style={{
          direction: "ltr",
          flexDirection: isRTL ? "row-reverse" : "row",
          alignItems: "center",
          gap: colors.spacing,
        }}
      >
        <Feather name="map-pin" size={16} color={colors.mutedForeground} />
        <Text
          testID="property-card-area"
          style={[
            text,
            {
              flex: 1,
              fontFamily: fonts.regular,
              fontSize: 14,
              lineHeight: 21,
              color: colors.mutedForeground,
            },
          ]}
        >
          {area}
        </Text>
      </View>
      <Text
        testID="property-card-price"
        style={[
          text,
          {
            fontFamily: fonts.bold,
            fontSize: 17,
            lineHeight: 24,
            color: colors.primary,
          },
        ]}
      >
        {price}
      </Text>
    </View>
  );
}
