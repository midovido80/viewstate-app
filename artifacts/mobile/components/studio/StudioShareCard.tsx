import { View } from "react-native";
import { Text } from "@/components/AppText";
import { pilot2Theme } from "@/constants/pilot2Theme";
import { useI18n } from "@/contexts/I18nContext";

/** Renders the exact share payload, with emphasis on the transaction and price. */
export function StudioShareCard({
  text,
  testID = "share-preview",
}: {
  text: string;
  testID?: string;
}) {
  const { fonts, isRTL } = useI18n();
  return (
    <View
      testID={testID}
      style={{
        backgroundColor: pilot2Theme.color.surface,
        borderWidth: 1,
        borderColor: pilot2Theme.color.border,
        borderRadius: pilot2Theme.radius.card,
        padding: pilot2Theme.space.xl,
        gap: pilot2Theme.space.lg,
      }}
    >
      {text
        .split("\n")
        .filter(Boolean)
        .map((line, index) => (
          <Text
            selectable
            key={`${index}:${line}`}
            style={{
              color: line.startsWith("🔑")
                ? pilot2Theme.color.primary
                : pilot2Theme.color.text,
              fontFamily:
                line.startsWith("🔑") || line.startsWith("💰")
                  ? fonts.bold
                  : fonts.regular,
              fontSize: line.startsWith("💰")
                ? 24
                : line.startsWith("🔑")
                  ? 20
                  : 16,
              lineHeight: 28,
              textAlign: isRTL ? "right" : "left",
              writingDirection: isRTL ? "rtl" : "ltr",
            }}
          >
            {line}
          </Text>
        ))}
    </View>
  );
}
