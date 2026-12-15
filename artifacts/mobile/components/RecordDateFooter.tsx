import { View } from "react-native";
import { Text } from "./AppText";
import { useI18n } from "@/contexts/I18nContext";
import { useColors } from "@/hooks/useColors";
import { recordDateLabel } from "@/services/recordDatePresentation";
export function RecordDateFooter({ timestamp }: { timestamp?: number }) {
  const { language, isRTL, fonts } = useI18n(),
    colors = useColors();
  return (
    <View
      style={{
        borderTopWidth: 0.5,
        borderTopColor: colors.border,
        paddingTop: 6,
        paddingBottom: 8,
        paddingHorizontal: 12,
        marginTop: 6,
      }}
    >
      <Text
        testID="record-date-footer"
        style={{
          fontFamily: fonts.regular,
          fontSize: 11,
          lineHeight: 17,
          color: colors.mutedForeground,
          textAlign: isRTL ? "right" : "left",
        }}
      >
        {recordDateLabel(timestamp, language)}
      </Text>
    </View>
  );
}
