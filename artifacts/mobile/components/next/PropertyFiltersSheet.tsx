import { useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Text } from "@/components/AppText";
import { TextInput } from "@/components/FormField";
import { CompactDropdown } from "@/components/FormChoices";
import { Action, AssistantSheet } from "@/components/assistant/ui";
import { useI18n } from "@/contexts/I18nContext";
import { useColors } from "@/hooks/useColors";
import { toEnglishDigits } from "@/constants/market";
import type { PropertyInventoryFilters } from "@/services/propertyInventoryFilters";

export function PropertyFiltersSheet({
  children,
  value,
  areas,
  advanced,
  onApply,
  onClear,
  onClose,
}: {
  children: ReactNode;
  value: PropertyInventoryFilters;
  areas: readonly { id: string; label: string }[];
  advanced: boolean;
  onApply(value: PropertyInventoryFilters): void;
  onClear(): void;
  onClose(): void;
}) {
  const { language, fonts, isRTL } = useI18n(),
    colors = useColors();
  const [draft, setDraft] = useState(value),
    [minimum, setMinimum] = useState(value.minimumPrice?.toString() ?? ""),
    [maximum, setMaximum] = useState(value.maximumPrice?.toString() ?? "");
  const [error, setError] = useState("");
  const ar = language === "ar",
    row = isRTL ? "row-reverse" : "row";
  const text = {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.foreground,
    textAlign: isRTL ? ("right" as const) : ("left" as const),
  };
  function apply() {
    const parse = (value: string) =>
      value.trim()
        ? Number(toEnglishDigits(value.trim()).replace(/,/g, ""))
        : undefined;
    const min = parse(minimum),
      max = parse(maximum);
    if (
      [min, max].some(
        (n) => n !== undefined && (!Number.isFinite(n) || n < 0),
      ) ||
      (min !== undefined && max !== undefined && min > max)
    ) {
      setError(
        ar
          ? "راجع حدود السعر؛ الحد الأدنى لا يتجاوز الأقصى."
          : "Check the price range; minimum must not exceed maximum.",
      );
      return;
    }
    onApply({ ...draft, minimumPrice: min, maximumPrice: max });
  }
  function counter(key: "bedrooms" | "bathrooms", label: string) {
    const count = draft[key] ?? 0;
    return (
      <View
        style={{
          direction: "ltr",
          flexDirection: row,
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <Text style={[text, { flex: 1 }]}>{label}</Text>
        <View
          style={{
            direction: "ltr",
            flexDirection: "row",
            alignItems: "center",
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: 10,
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={(ar ? "تقليل " : "Decrease ") + label}
            disabled={!count}
            onPress={() =>
              setDraft((d) => ({
                ...d,
                [key]: count > 1 ? count - 1 : undefined,
              }))
            }
            style={{
              width: 44,
              height: 44,
              alignItems: "center",
              justifyContent: "center",
              opacity: count ? 1 : 0.4,
            }}
          >
            <Feather name="minus" size={18} color={colors.primary} />
          </Pressable>
          <Text style={[text, { minWidth: 30, textAlign: "center" }]}>
            {count || (ar ? "أي" : "Any")}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={(ar ? "زيادة " : "Increase ") + label}
            onPress={() => setDraft((d) => ({ ...d, [key]: count + 1 }))}
            style={{
              width: 44,
              height: 44,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Feather name="plus" size={18} color={colors.primary} />
          </Pressable>
        </View>
      </View>
    );
  }
  return (
    <AssistantSheet
      title={ar ? "تصفية عقارات" : "Filter properties"}
      onClose={onClose}
      bottom
      footer={
        <>
          <View style={{ flex: 1 }}>
            <Action
              label={ar ? "تطبيق" : "Apply"}
              tone="primary"
              onPress={apply}
              testID="property-filters-apply"
            />
          </View>
          <Action
            label={ar ? "مسح" : "Clear"}
            tone="quiet"
            onPress={() => {
              setDraft({ areas: [] });
              setMinimum("");
              setMaximum("");
              setError("");
              onClear();
            }}
            testID="property-filters-clear"
          />
        </>
      }
    >
      {children}
      {advanced && (
        <View style={{ gap: 16 }}>
          <CompactDropdown
            label={ar ? "منطقة أو أكثر" : "One or more areas"}
            multiple
            options={areas.map((area) => ({
              value: area.id,
              label: area.label,
              selected: draft.areas.includes(area.id),
            }))}
            onSelect={(id) =>
              setDraft((d) => ({
                ...d,
                areas: d.areas.includes(id)
                  ? d.areas.filter((value) => value !== id)
                  : [...d.areas, id],
              }))
            }
            testID="property-filter-areas"
          />
          <Text style={text}>
            {ar ? "السعر المسجّل (د.ك)" : "Recorded price (KWD)"}
          </Text>
          <View style={{ direction: "ltr", flexDirection: row, gap: 12 }}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={text}>{ar ? "حد أدنى" : "Minimum"}</Text>
              <TextInput
                accessibilityLabel={ar ? "حد أدنى للسعر" : "Minimum price"}
                value={minimum}
                onChangeText={setMinimum}
                keyboardType="decimal-pad"
                invalid={!!error}
                style={{
                  minHeight: 48,
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: 10,
                  fontFamily: fonts.regular,
                  color: colors.foreground,
                }}
              />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={text}>{ar ? "حد أقصى" : "Maximum"}</Text>
              <TextInput
                accessibilityLabel={ar ? "حد أقصى للسعر" : "Maximum price"}
                value={maximum}
                onChangeText={setMaximum}
                keyboardType="decimal-pad"
                invalid={!!error}
                style={{
                  minHeight: 48,
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: 10,
                  fontFamily: fonts.regular,
                  color: colors.foreground,
                }}
              />
            </View>
          </View>
          <Text style={[text, { fontSize: 12, color: colors.mutedForeground }]}>
            {ar
              ? "حدود السعر بالدينار، حسب فترة الإيجار المسجّلة دون تحويل."
              : "KWD bounds use the recorded rental period without conversion."}
          </Text>
          {counter("bedrooms", ar ? "غرف من" : "Minimum bedrooms")}
          {counter("bathrooms", ar ? "حمامات من" : "Minimum bathrooms")}
        </View>
      )}
      {!!error && (
        <Text
          accessibilityRole="alert"
          style={[text, { color: colors.destructive }]}
        >
          {error}
        </Text>
      )}
    </AssistantSheet>
  );
}
