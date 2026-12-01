import { View } from "react-native";
import { Feather } from "@expo/vector-icons";
import type {
  MatchResult,
  Property,
  SeekerRequirement,
} from "@workspace/property-domain";
import { Text } from "@/components/AppText";
import { useI18n } from "@/contexts/I18nContext";
import { useColors } from "@/hooks/useColors";
import { matchingComparisonRows } from "@/services/matchingPresentation";

export function MatchComparisonTable({
  result,
  requirement,
  property,
}: {
  result: MatchResult;
  requirement: SeekerRequirement;
  property?: Property;
}) {
  const { language, isRTL, fonts } = useI18n(),
    colors = useColors(),
    ar = language === "ar";
  const rows = matchingComparisonRows(result, requirement, property, language);
  const row = {
    direction: "ltr" as const,
    flexDirection: isRTL ? ("row-reverse" as const) : ("row" as const),
    alignItems: "stretch" as const,
  };
  const text = {
    color: colors.foreground,
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 20,
    textAlign: isRTL ? ("right" as const) : ("left" as const),
  };
  return (
    <View
      testID="match-comparison-table"
      style={{
        borderWidth: 1.5,
        borderColor: colors.primary,
        borderRadius: 16,
        overflow: "hidden",
        backgroundColor: colors.card,
      }}
    >
      <View
        style={{
          ...row,
          backgroundColor: colors.secondary,
          padding: 8,
          gap: 8,
        }}
      >
        {[
          ar ? "المواصفة" : "Criterion",
          ar ? "الطلب" : "Request",
          ar ? "العقار" : "Property",
        ].map((label) => (
          <Text
            key={label}
            style={{ ...text, fontFamily: fonts.bold, flex: 1 }}
          >
            {label}
          </Text>
        ))}
      </View>
      {rows.map((item, index) => (
        <View
          key={`${item.field}-${index}`}
          testID={`match-comparison-${item.field}`}
          style={{
            ...row,
            padding: 8,
            gap: 8,
            borderTopWidth: 1,
            borderColor: colors.border,
          }}
        >
          <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
            <Text selectable style={{ ...text, fontFamily: fonts.medium }}>
              {item.label}
            </Text>
            <View style={{ ...row, gap: 4, alignItems: "center" }}>
              <Feather
                name={
                  item.status === "matched"
                    ? "check-circle"
                    : item.status === "unknown"
                      ? "help-circle"
                      : "alert-circle"
                }
                size={15}
                color={
                  item.status === "matched"
                    ? colors.primary
                    : colors.mutedForeground
                }
              />
              <Text style={{ ...text, fontSize: 11, flexShrink: 1 }}>
                {item.statusLabel}
              </Text>
            </View>
          </View>
          <Text selectable style={{ ...text, flex: 1, minWidth: 0 }}>
            {item.requested}
          </Text>
          <Text selectable style={{ ...text, flex: 1, minWidth: 0 }}>
            {item.offered}
          </Text>
        </View>
      ))}
    </View>
  );
}
