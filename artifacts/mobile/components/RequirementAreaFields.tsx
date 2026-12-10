import { View } from "react-native";
import { ChoiceTile as ChoiceChip } from "./FormChoices";
import { KuwaitAreaSelector } from "./KuwaitAreaSelector";
import { useI18n } from "@/contexts/I18nContext";

export function RequirementAreaFields({
  mode,
  selectedIds,
  onChange,
}: {
  mode: "all_kuwait" | "specific_areas" | undefined;
  selectedIds: readonly string[];
  onChange: (mode: "all_kuwait" | "specific_areas", ids: string[]) => void;
}) {
  const { language, isRTL } = useI18n();
  return (
    <View
      style={{
        flexDirection: isRTL ? "row-reverse" : "row",
        direction: "ltr",
        gap: 8,
        alignItems: "stretch",
      }}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <ChoiceChip
          label={language === "ar" ? "كل مناطق الكويت" : "All Kuwait"}
          selected={mode === "all_kuwait"}
          role="radio"
          testID="requirement-all-kuwait"
          onPress={() => onChange("all_kuwait", [])}
        />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <KuwaitAreaSelector
          placeholder={language === "ar" ? "اختر منطقة" : "Select area"}
          selectedIds={selectedIds}
          multiSelect
          testID="requirement-area-selector"
          onChange={(ids) =>
            onChange(
              ids.length || mode !== "all_kuwait"
                ? "specific_areas"
                : "all_kuwait",
              ids,
            )
          }
        />
      </View>
    </View>
  );
}
