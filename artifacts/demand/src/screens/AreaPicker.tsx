import { useState } from "react";
import { Pressable, View } from "react-native";
import { KUWAIT_GOVERNORATES, areaName, getAreasByGovernorate, searchAreasSorted } from "../areas";
import { theme } from "../theme";
import { Chip, Field, Icon, Text, Wrap } from "../ui";

export function AreaPicker({ selected, onChange }: { selected: readonly string[]; onChange: (ids: string[]) => void }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const toggle = (id: string) =>
    onChange(selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]);
  const typed = query.trim();
  // The area with that very name comes before others in its governorate.
  const results = typed
    ? searchAreasSorted(typed, "ar").sort((a, b) => Number(b.ar.startsWith(typed)) - Number(a.ar.startsWith(typed)))
    : null;
  return (
    <View style={{ gap: 14 }}>
      {selected.length ? (
        <Wrap>
          {selected.map((id) => (
            <Pressable
              key={id}
              accessibilityRole="button"
              accessibilityLabel={`إزالة ${areaName(id)}`}
              onPress={() => toggle(id)}
              style={{ minHeight: 44, borderRadius: 999, backgroundColor: theme.color.primarySoft, flexDirection: "row", gap: 6, alignItems: "center", paddingHorizontal: 14 }}
            >
              <Text variant="label" color={theme.color.primary}>{areaName(id)}</Text>
              <Icon name="close" size={16} />
            </Pressable>
          ))}
        </Wrap>
      ) : null}
      <View style={{ flexDirection: "row" }}>
        <Field testID="area-search" label="ابحث عن منطقة" placeholder="مثال: السالمية" value={query} onChangeText={setQuery} />
      </View>
      {results ? (
        results.length ? (
          <Wrap>
            {results.map((area) => (
              <Chip key={area.id} testID={`area-${area.id}`} role="checkbox" label={area.ar} selected={selected.includes(area.id)} onPress={() => toggle(area.id)} />
            ))}
          </Wrap>
        ) : (
          <Text color={theme.color.muted}>لم نجد منطقة بهذا الاسم. جرّب اسمًا آخر أو اختر من المحافظات.</Text>
        )
      ) : null}
      {results ? null : KUWAIT_GOVERNORATES.map((governorate) => {
        const areas = getAreasByGovernorate(governorate.id, "ar");
        const count = areas.filter((area) => selected.includes(area.id)).length;
        const expanded = open === governorate.id;
        return (
          <View key={governorate.id} style={{ backgroundColor: theme.color.surface, borderRadius: 16, borderWidth: 1, borderColor: theme.color.border, overflow: "hidden" }}>
            <Pressable
              testID={`governorate-${governorate.id}`}
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              onPress={() => setOpen(expanded ? null : governorate.id)}
              style={{ minHeight: 54, flexDirection: "row", alignItems: "center", paddingHorizontal: 16, gap: 8 }}
            >
              <Text variant="heading" style={{ flex: 1 }}>{governorate.ar}</Text>
              {count ? <Text variant="caption" color={theme.color.primary}>{`اخترت ${count}`}</Text> : null}
              <Icon name={expanded ? "chevron-up" : "chevron-down"} color={theme.color.muted} />
            </Pressable>
            {expanded ? (
              <View style={{ padding: 12, paddingTop: 0 }}>
                <Wrap>
                  {areas.map((area) => (
                    <Chip key={area.id} testID={`area-${area.id}`} role="checkbox" label={area.ar} selected={selected.includes(area.id)} onPress={() => toggle(area.id)} />
                  ))}
                </Wrap>
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
