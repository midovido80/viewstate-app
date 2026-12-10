import { useState } from "react";
import { Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Text } from "@/components/AppText";
import { pilot2Theme } from "@/constants/pilot2Theme";
import { useI18n } from "@/contexts/I18nContext";
import type { StudioFormValues } from "@/services/studioFormModel";
import {
  studioServiceSelected,
  toggleStudioService,
  type StudioServiceId,
} from "@/services/studioServiceSelection";

const services: readonly {
  id: StudioServiceId;
  label: readonly [string, string];
  icon: keyof typeof Feather.glyphMap;
}[] = [
  { id: "kitchen", label: ["Kitchen", "مطبخ"], icon: "coffee" },
  { id: "parking", label: ["Parking", "موقف"], icon: "truck" },
  { id: "guard", label: ["Guard", "حارس"], icon: "shield" },
  { id: "ac", label: ["A/C", "A/C"], icon: "wind" },
  { id: "hall", label: ["Hall", "صالة"], icon: "monitor" },
  { id: "balcony", label: ["Balcony", "بلكون"], icon: "grid" },
  { id: "gym", label: ["Gym", "جيم"], icon: "activity" },
  { id: "pool", label: ["Pool", "مسبح"], icon: "droplet" },
  { id: "elevator", label: ["Elevator", "مصعد"], icon: "arrow-up" },
];

/** Studio services are equal-width toggle targets, with secondary details collapsed. */
export function StudioServices({
  values,
  onChange,
}: {
  values: StudioFormValues;
  onChange: (values: StudioFormValues) => void;
}) {
  const { fonts, language, isRTL } = useI18n();
  const { fontScale } = useWindowDimensions();
  const [expanded, setExpanded] = useState(false);
  const [focusedService, setFocusedService] = useState<StudioServiceId | null>(
    null,
  );
  const [width, setWidth] = useState(0);
  const ar = language === "ar";
  const columns = fontScale > 1.4 ? 2 : 3;
  const gap = pilot2Theme.space.sm;
  const tileWidth = width ? (width - gap * (columns - 1)) / columns : undefined;
  const color = pilot2Theme.color;
  const labelStyle = {
    fontFamily: fonts.medium,
    color: color.text,
    textAlign: "center" as const,
  };
  return (
    <View style={{ gap: pilot2Theme.space.lg }}>
      <View
        testID="studio-service-grid"
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        style={[
          styles.grid,
          { direction: "ltr", flexDirection: isRTL ? "row-reverse" : "row" },
        ]}
      >
        {services.map((item) => {
          const selected = studioServiceSelected(values, item.id);
          return (
            <Pressable
              key={item.id}
              testID={`studio-service-${item.id}`}
              accessibilityRole="checkbox"
              accessibilityLabel={item.label[ar ? 1 : 0]}
              accessibilityState={{ checked: selected }}
              onFocus={() => setFocusedService(item.id)}
              onBlur={() => setFocusedService(null)}
              onPress={() => onChange(toggleStudioService(values, item.id))}
              style={({ pressed }) => [
                styles.tile,
                {
                  width: tileWidth,
                  flexBasis: tileWidth === undefined ? "30%" : undefined,
                  borderColor:
                    selected || focusedService === item.id
                      ? color.primary
                      : color.controlBorder,
                  backgroundColor: selected
                    ? color.primarySoft
                    : pressed
                      ? color.pressed
                      : color.surface,
                  borderWidth: focusedService === item.id ? 2 : 1,
                },
              ]}
            >
              {selected ? (
                <Feather
                  name="check"
                  size={16}
                  color={color.primary}
                  style={{ position: "absolute", top: gap, left: gap }}
                />
              ) : null}
              <Feather
                name={item.icon}
                size={pilot2Theme.size.icon}
                color={color.text}
              />
              <Text style={labelStyle}>{item.label[ar ? 1 : 0]}</Text>
            </Pressable>
          );
        })}
      </View>
      <Pressable
        testID="studio-extra-services"
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(!expanded)}
        style={[
          styles.disclosure,
          { direction: "ltr", flexDirection: isRTL ? "row-reverse" : "row" },
        ]}
      >
        <Feather
          name={
            expanded ? "chevron-down" : isRTL ? "chevron-left" : "chevron-right"
          }
          size={16}
          color={color.primary}
        />
        <Text style={labelStyle}>
          {ar ? "خدمات إضافية" : "Additional services"}
        </Text>
      </Pressable>
      {expanded ? (
        <View style={{ gap }}>
          <Pressable
            testID="studio-service-seaView"
            accessibilityRole="checkbox"
            accessibilityState={{
              checked: studioServiceSelected(values, "seaView"),
            }}
            onPress={() => onChange(toggleStudioService(values, "seaView"))}
            style={[
              styles.disclosure,
              {
                direction: "ltr",
                flexDirection: isRTL ? "row-reverse" : "row",
              },
            ]}
          >
            <Feather
              name={
                studioServiceSelected(values, "seaView")
                  ? "check-square"
                  : "square"
              }
              size={20}
              color={color.primary}
            />
            <Text style={labelStyle}>{ar ? "إطلالة بحرية" : "Sea view"}</Text>
          </Pressable>
          {studioServiceSelected(values, "ac") ? (
            <View
              style={[
                styles.grid,
                {
                  direction: "ltr",
                  flexDirection: isRTL ? "row-reverse" : "row",
                },
              ]}
            >
              {(["hasCentralAC", "hasSplitAC"] as const).map((field, index) => (
                <Pressable
                  key={field}
                  testID={`studio-ac-${field}`}
                  accessibilityRole="checkbox"
                  accessibilityState={{
                    checked: values.amenitySelections?.[field] === "yes",
                  }}
                  onPress={() =>
                    onChange({
                      ...values,
                      amenitySelections: {
                        ...values.amenitySelections,
                        [field]:
                          values.amenitySelections?.[field] === "yes"
                            ? "no"
                            : "yes",
                      },
                    })
                  }
                  style={[
                    styles.disclosure,
                    {
                      flex: 1,
                      backgroundColor:
                        values.amenitySelections?.[field] === "yes"
                          ? color.primarySoft
                          : color.surface,
                    },
                  ]}
                >
                  <Text style={labelStyle}>
                    {index === 0
                      ? ar
                        ? "مركزي"
                        : "Central"
                      : ar
                        ? "سبليت"
                        : "Split"}{" "}
                    {values.amenitySelections?.[field] === "yes" ? "✓" : ""}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexWrap: "wrap", gap: pilot2Theme.space.sm },
  tile: {
    minHeight: 80,
    padding: pilot2Theme.space.sm,
    alignItems: "center",
    justifyContent: "center",
    gap: pilot2Theme.space.sm,
    borderRadius: pilot2Theme.radius.control,
  },
  disclosure: {
    minHeight: pilot2Theme.size.touch,
    padding: pilot2Theme.space.md,
    borderRadius: pilot2Theme.radius.control,
    borderWidth: 1,
    borderColor: pilot2Theme.color.border,
    backgroundColor: pilot2Theme.color.surface,
    alignItems: "center",
    justifyContent: "flex-start",
    gap: pilot2Theme.space.sm,
  },
});
