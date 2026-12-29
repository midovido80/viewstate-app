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
  propertyOfferStatus,
  propertyCardHeading,
} from "@/services/propertyVisualPresentation";
import {
  PropertyPresentationFacts,
  PropertyPresentationSummary,
} from "./PropertyPresentation";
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
  return <PropertyPresentationFacts property={property} compact={compact} />;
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
        borderWidth: 1,
        borderColor: colors.border,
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
          backgroundColor: colors.card,
        })}
      >
        <View
          style={{ aspectRatio: 16 / 9, backgroundColor: colors.background }}
        >
          <PropertyCover
            property={property}
            label={heading}
            style={{ width: "100%", height: "100%" }}
          />
          {property.attachments?.some((file) => file.kind === "image") && (
            <View
              style={{
                position: "absolute",
                bottom: theme.space.md,
                left: theme.space.md,
                paddingHorizontal: theme.space.sm,
                paddingVertical: theme.space.xs,
                borderRadius: theme.radius.pill,
                backgroundColor: colors.card,
                direction: "ltr",
                flexDirection: isRTL ? "row-reverse" : "row",
                alignItems: "center",
                gap: theme.space.xs,
              }}
            >
              <Feather name="image" size={16} color={colors.foreground} />
              <Text
                style={{
                  fontFamily: fonts.medium,
                  color: colors.foreground,
                  fontSize: 12,
                  lineHeight: 20,
                }}
              >
                {
                  property.attachments.filter((file) => file.kind === "image")
                    .length
                }{" "}
                {language === "ar" ? "صور" : "photos"}
              </Text>
            </View>
          )}
        </View>
        <View style={{ padding: theme.space.lg }}>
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
          direction: "ltr",
          flexDirection: isRTL ? "row-reverse" : "row",
          alignItems: "center",
          borderTopWidth: 1,
          borderColor: colors.border,
          paddingHorizontal: theme.space.lg,
        }}
      >
        <Pressable
          accessibilityRole="button"
          testID={testID + "-open"}
          onPress={onPress}
          style={({ pressed }) => ({
            flex: 1,
            minHeight: theme.size.touch,
            justifyContent: "center",
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Text
            style={{
              fontFamily: fonts.medium,
              fontSize: 14,
              lineHeight: 22,
              color: colors.primary,
              textAlign: isRTL ? "right" : "left",
            }}
          >
            {language === "ar" ? "عرض التفاصيل" : "View details"}
          </Text>
        </Pressable>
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
  const { language } = useI18n();
  const location = [
    area,
    property.core.block?.trim()
      ? (language === "ar" ? "قطعة " : "Block ") + property.core.block.trim()
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <PropertyPresentationSummary
      title={propertyCardHeading(property, title)}
      location={location}
      price={price}
      status={<PropertyStatus property={property} />}
      facts={<PropertyFactStrip property={property} compact />}
    />
  );
}
