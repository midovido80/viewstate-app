import { SelectionMotion } from "./DiscoveryMotion";
import { useState } from "react";
import { View, Pressable } from "react-native";
import { Text } from "./AppText";
import { TextInput } from "./FormField";
import { useI18n } from "@/contexts/I18nContext";
import { useColors } from "@/hooks/useColors";
import type { PropertySearchFilters } from "@/services/propertySearchFilters";
export function PropertySearchControls({
  source,
  onSource,
  filters,
  onFilters,
}: {
  source: "mine" | "circle";
  onSource: (v: "mine" | "circle") => void;
  filters: PropertySearchFilters;
  onFilters: (v: PropertySearchFilters) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const { language, isRTL, fonts } = useI18n(),
    c = useColors(),
    ar = language === "ar";
  const row = {
    flexDirection: isRTL ? ("row-reverse" as const) : ("row" as const),
    gap: 8,
  };
  const input = (
    key: keyof PropertySearchFilters,
    placeholder: string,
    numeric = false,
  ) => (
    <TextInput
      accessibilityLabel={placeholder}
      placeholder={placeholder}
      value={filters[key]}
      onChangeText={(v) => onFilters({ ...filters, [key]: v })}
      keyboardType={numeric ? "decimal-pad" : "default"}
      style={{
        flex: 1,
        minHeight: 44,
        borderWidth: 1,
        borderColor: c.border,
        borderRadius: 12,
        paddingHorizontal: 10,
        color: c.foreground,
        textAlign: isRTL ? "right" : "left",
        fontFamily: fonts.regular,
      }}
    />
  );
  return (
    <View style={{ gap: 8, paddingHorizontal: 16, paddingBottom: 12 }}>
      <View style={row}>
        {(["mine", "circle"] as const).map((key) => (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityState={{ selected: source === key }}
            onPress={() => onSource(key)}
            style={{
              flex: 1,
              padding: 12,
              borderRadius: 12,
              backgroundColor: source === key ? c.primary : c.card,
              borderWidth: 1,
              borderColor: c.border,
            }}
          >
            <SelectionMotion selected={source === key}>
              <Text
                style={{
                  textAlign: "center",
                  color: source === key ? c.primaryForeground : c.foreground,
                  fontFamily: fonts.bold,
                }}
              >
                {key === "mine"
                  ? ar
                    ? "عقاراتي"
                    : "My properties"
                  : ar
                    ? "دائرة الثقة"
                    : "Trust Circles"}
              </Text>
            </SelectionMotion>
          </Pressable>
        ))}
      </View>
      <Pressable
        onPress={() => setExpanded((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        style={{ minHeight: 44, justifyContent: "center" }}
      >
        <Text>
          {ar
            ? "فلترة بالمنطقة والسعر والناشر"
            : "Filter by area, price and publisher"}{" "}
          {expanded ? "−" : "+"}
        </Text>
      </Pressable>
      {expanded && (
        <>
          <View style={row}>
            {input("area", ar ? "المنطقة" : "Area")}
            {source === "circle" &&
              input("publisher", ar ? "اسم الناشر" : "Publisher name")}
          </View>
          <View style={[row, { direction: "ltr" }]}>
            {input("minimum", ar ? "السعر من (د.ك)" : "Price from (KWD)", true)}
            {input("maximum", ar ? "السعر إلى (د.ك)" : "Price to (KWD)", true)}
          </View>
          <Text
            style={{
              fontSize: 12,
              color: c.mutedForeground,
              textAlign: isRTL ? "right" : "left",
            }}
          >
            {ar
              ? "فلاتر العقارات · أسعار الإيجار حسب مدة الإعلان"
              : "Property filters · rental prices use each listing’s period"}
          </Text>
        </>
      )}
    </View>
  );
}
