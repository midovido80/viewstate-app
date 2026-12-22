import { useState } from "react";
import { View } from "react-native";
import type { Property } from "@workspace/property-domain";
import { Text } from "@/components/AppText";
import { Button } from "@/components/Button";
import { MatchingResultCard } from "@/components/MatchingResultCard";
import { useColors } from "@/hooks/useColors";
import { useI18n } from "@/contexts/I18nContext";
import {
  matchingComparisonRows,
  matchingReviewRows,
} from "@/services/matchingPresentation";
import type { IncompleteMatch } from "@/services/matchingGroups";

const FIRST_VISIBLE = 5;

/** Close results the engine could not confirm because a detail is missing. */
export function MatchingIncompleteResults({
  items,
  properties,
  hasFullMatches,
  onOpenProperty,
  onOpenRequest,
  onCompleteProperty,
}: {
  items: readonly IncompleteMatch[];
  properties: readonly Property[];
  hasFullMatches: boolean;
  onOpenProperty: (propertyId: string) => void;
  onOpenRequest: (requirementId: string) => void;
  onCompleteProperty: (propertyId: string) => void;
}) {
  const colors = useColors();
  const { language, fonts, isRTL } = useI18n();
  const [showAll, setShowAll] = useState(false);
  if (!items.length) return null;
  const ar = language === "ar";
  const textAlign = isRTL ? ("right" as const) : ("left" as const);
  const visible = showAll ? items : items.slice(0, FIRST_VISIBLE);
  return (
    <View
      testID="matching-incomplete"
      style={{
        marginTop: 24,
        gap: 12,
        width: "100%",
        maxWidth: 840,
        alignSelf: "center",
      }}
    >
      <Text
        accessibilityRole="header"
        style={{
          color: colors.foreground,
          fontFamily: fonts.bold,
          fontSize: 17,
          textAlign,
        }}
      >
        {hasFullMatches
          ? ar
            ? "عقارات قريبة تحتاج بيانات"
            : "Close properties that need details"
          : ar
            ? "عندك عقار قريب، لكن بياناته ناقصة"
            : "You have a close property with missing details"}
      </Text>
      <Text
        style={{
          color: colors.mutedForeground,
          fontFamily: fonts.regular,
          textAlign,
        }}
      >
        {ar
          ? "أكمل المعلومات الناقصة عشان نتأكد من المطابقة."
          : "Complete the missing information to confirm the match."}
      </Text>
      {visible.map(({ person, requirement, result }, index) => {
        const property = properties.find(
          (item) => item.core.id === result.propertyId,
        );
        const missing = matchingReviewRows(
          matchingComparisonRows(result, requirement, property, language),
        )
          .visible.filter((row) => row.status === "unknown")
          .map((row) => row.label);
        return (
          <View
            key={`${requirement.id}:${result.propertyId}`}
            style={{ gap: 8 }}
          >
            {missing.length ? (
              <Text
                testID={`matching-missing-${requirement.id}-${result.propertyId}`}
                style={{
                  color: colors.foreground,
                  fontFamily: fonts.semiBold,
                  textAlign,
                }}
              >
                {ar
                  ? `الناقص: ${missing.join("، ")}`
                  : `Missing: ${missing.join(", ")}`}
              </Text>
            ) : null}
            <Button
              title={ar ? "أكمل بيانات العقار" : "Complete property details"}
              onPress={() => onCompleteProperty(result.propertyId)}
              testID={`matching-complete-${requirement.id}-${result.propertyId}`}
            />
            <MatchingResultCard
              rank={index + 1}
              result={result}
              requirement={requirement}
              personName={person.name}
              property={property}
              onPress={() => onOpenProperty(result.propertyId)}
              onViewRequirement={() => onOpenRequest(requirement.id)}
            />
          </View>
        );
      })}
      {visible.length < items.length ? (
        <Button
          title={
            ar ? `عرض الكل (${items.length})` : `Show all (${items.length})`
          }
          variant="outline"
          onPress={() => setShowAll(true)}
          testID="matching-incomplete-show-all"
        />
      ) : null}
    </View>
  );
}
