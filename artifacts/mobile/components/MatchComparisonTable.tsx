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
import { pilot2Theme, pilot2Typography } from "@/constants/pilot2Theme";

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
  const type = pilot2Typography(fonts);
  const space = pilot2Theme.space;
  const row = {
    direction: "ltr" as const,
    flexDirection: isRTL ? ("row-reverse" as const) : ("row" as const),
    alignItems: "stretch" as const,
  };
  const text = {
    ...type.label,
    color: colors.foreground,
    textAlign: isRTL ? ("right" as const) : ("left" as const),
    fontVariant: ["tabular-nums"] as "tabular-nums"[],
  };
  return (
    <View
      testID="match-comparison-table"
      style={{
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: pilot2Theme.radius.control,
        overflow: "hidden",
        backgroundColor: colors.card,
      }}
    >
      <View
        style={{
          ...row,
          backgroundColor: colors.secondary,
          padding: space.sm,
          gap: space.sm,
        }}
      >
        {[
          ar ? "المواصفة" : "Criterion",
          ar ? "الطلب" : "Request",
          ar ? "العقار" : "Property",
        ].map((label) => (
          <Text
            key={label}
            style={{ ...text, fontFamily: fonts.bold, flex: 1, minWidth: 0 }}
          >
            {label}
          </Text>
        ))}
      </View>
      {rows.map((item, index) => {
        const matched = item.status === "matched";
        const unknown = item.status === "unknown";
        const foreground = matched
          ? colors.agreementForeground
          : unknown
            ? colors.unconfirmedForeground
            : colors.differenceForeground;
        const background = matched
          ? colors.agreementSurface
          : unknown
            ? colors.unconfirmedSurface
            : colors.differenceSurface;
        return (
          <View
            key={`${item.field}-${index}`}
            testID={`match-comparison-${item.field}`}
            style={{
              ...row,
              padding: space.sm,
              gap: space.sm,
              backgroundColor: background,
              borderTopWidth: 1,
              borderColor: colors.border,
            }}
          >
            <View style={{ flex: 1, minWidth: 0, gap: space.xs }}>
              <Text selectable style={{ ...text, fontFamily: fonts.medium }}>
                {item.label}
              </Text>
              <View style={{ ...row, gap: space.xs, alignItems: "center" }}>
                <Feather
                  name={
                    matched
                      ? "check-circle"
                      : unknown
                        ? "help-circle"
                        : "alert-circle"
                  }
                  size={16}
                  color={foreground}
                />
                <Text
                  style={{
                    ...text,
                    ...type.caption,
                    color: foreground,
                    flexShrink: 1,
                  }}
                >
                  {item.statusLabel}
                </Text>
              </View>
            </View>
            <Text
              selectable
              style={{
                ...text,
                flex: 1,
                minWidth: 0,
                fontFamily: fonts.regular,
              }}
            >
              {item.requested}
            </Text>
            <Text
              selectable
              style={{
                ...text,
                flex: 1,
                minWidth: 0,
                color: foreground,
                fontFamily: fonts.bold,
              }}
            >
              {item.offered}
            </Text>
          </View>
        );
      })}
    </View>
  );
}
