import { View, useWindowDimensions } from "react-native";
import { Text } from "@/components/AppText";
import { TextInput } from "@/components/FormField";
import { useI18n } from "@/contexts/I18nContext";
import {
  pilot2Theme as theme,
  pilot2Typography,
} from "@/constants/pilot2Theme";

export function RequestBudgetFields({
  minimum,
  maximum,
  onMinimumChange,
  onMaximumChange,
}: {
  minimum: string;
  maximum: string;
  onMinimumChange(value: string): void;
  onMaximumChange(value: string): void;
}) {
  const { fonts, isRTL, language } = useI18n();
  const { fontScale } = useWindowDimensions();
  return (
    <View
      style={{
        direction: "ltr",
        flexDirection:
          fontScale > 1.4 ? "column" : isRTL ? "row-reverse" : "row",
        gap: theme.space.md,
      }}
    >
      {(
        [
          [
            "min",
            minimum,
            onMinimumChange,
            language === "ar" ? "الحد الأدنى (د.ك)" : "Minimum (KWD)",
          ],
          [
            "max",
            maximum,
            onMaximumChange,
            language === "ar" ? "الحد الأقصى (د.ك)" : "Maximum (KWD)",
          ],
        ] as const
      ).map(([id, value, onChange, label]) => (
        <View key={id} style={{ flex: 1, gap: theme.space.xs }}>
          <Text
            style={[
              pilot2Typography(fonts).label,
              { color: theme.color.text, textAlign: isRTL ? "right" : "left" },
            ]}
          >
            {label}
          </Text>
          <TextInput
            value={value}
            onChangeText={onChange}
            accessibilityLabel={label}
            keyboardType="decimal-pad"
            testID={`requirement-budget-${id}`}
            style={[
              pilot2Typography(fonts).body,
              {
                minHeight: theme.size.touch,
                paddingHorizontal: theme.space.md,
                color: theme.color.text,
              },
            ]}
          />
        </View>
      ))}
    </View>
  );
}
