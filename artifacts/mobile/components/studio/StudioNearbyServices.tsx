import { useState } from "react";
import { Pressable, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Text } from "@/components/AppText";
import { StudioFormSection } from "./StudioFormSection";
import { pilot2Theme } from "@/constants/pilot2Theme";
import { useI18n } from "@/contexts/I18nContext";
import { DEMO_NEARBY_SERVICES } from "@/services/propertyDemoCatalog";

/** Keeps frequent nearby choices visible without dropping the complete service catalog. */
export function StudioNearbyServices({
  values,
  onChange,
}: {
  values: readonly string[];
  onChange: (values: readonly string[]) => void;
}) {
  const { language, isRTL, fonts } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const primaryIds = ["supermarket", "school", "mosque"];
  const items = primaryIds.map((id) =>
    DEMO_NEARBY_SERVICES.find((item) => item.id === id)!,
  );
  const rest = DEMO_NEARBY_SERVICES.filter(
    (item) => !primaryIds.includes(item.id),
  );
  const choices = expanded
    ? [...items, ...rest]
    : [...items, ...rest.filter((item) => values.includes(item.id))];
  const [width, setWidth] = useState(0);
  return (
    <StudioFormSection
      page={1}
      title={language === "ar" ? "الخدمات القريبة" : "Nearby services"}
      testID="nearby-services-section"
    >
      <View
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        style={{
          direction: "ltr",
          flexDirection: isRTL ? "row-reverse" : "row",
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        {choices.map((item) => (
          <Pressable
            key={item.id}
            testID={`nearby-service-${item.id}`}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: values.includes(item.id) }}
            onPress={() =>
              onChange(
                values.includes(item.id)
                  ? values.filter((id) => id !== item.id)
                  : [...values, item.id],
              )
            }
            style={{
              width: width ? (width - 16) / 3 : "30%",
              minHeight: 64,
              padding: 8,
              alignItems: "center",
              justifyContent: "center",
              direction: "ltr",
              flexDirection: isRTL ? "row-reverse" : "row",
              gap: 4,
              borderWidth: 1,
              borderColor: values.includes(item.id)
                ? pilot2Theme.color.primary
                : pilot2Theme.color.controlBorder,
              backgroundColor: values.includes(item.id)
                ? pilot2Theme.color.primarySoft
                : pilot2Theme.color.surface,
              borderRadius: pilot2Theme.radius.control,
            }}
          >
            <Feather
              name={values.includes(item.id) ? "check-square" : "square"}
              size={16}
              color={pilot2Theme.color.primary}
            />
            <Text
              style={{
                flexShrink: 1,
                fontFamily: fonts.regular,
                fontSize: 14,
                color: pilot2Theme.color.text,
                textAlign: "center",
              }}
            >
              {item.id === "supermarket"
                ? language === "ar"
                  ? "جمعية"
                  : "Co-op"
                : item.label[language === "ar" ? 1 : 0]}
            </Text>
          </Pressable>
        ))}
      </View>
      <Pressable
        testID="studio-more-nearby"
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(!expanded)}
        style={{
          minHeight: 48,
          alignItems: isRTL ? "flex-end" : "flex-start",
          justifyContent: "center",
        }}
      >
        <Text
          style={{ color: pilot2Theme.color.primary, fontFamily: fonts.medium }}
        >
          {expanded
            ? language === "ar"
              ? "أقل"
              : "Less"
            : language === "ar"
              ? "المزيد"
              : "More"}
        </Text>
      </Pressable>
    </StudioFormSection>
  );
}
