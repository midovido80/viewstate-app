import { TextInput } from "@/components/FormField";
import { View, Pressable, StyleSheet } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Text } from "@/components/AppText";
import { useI18n } from "@/contexts/I18nContext";
import {
  pilot2Theme as theme,
  pilot2Typography,
} from "@/constants/pilot2Theme";
import type { PeopleRoleFilter } from "@/services/peopleDirectory";

export function PeopleDirectoryControls({
  query,
  onQueryChange,
  group,
  onGroupChange,
}: {
  query: string;
  onQueryChange(value: string): void;
  group: PeopleRoleFilter;
  onGroupChange(value: PeopleRoleFilter): void;
}) {
  const router = useRouter();
  const { fonts, language, isRTL } = useI18n();
  const ar = language === "ar",
    type = pilot2Typography(fonts);
  return (
    <View style={s.controls}>
      <View
        style={[s.shortcuts, { flexDirection: isRTL ? "row-reverse" : "row" }]}
      >
        {(
          [
            ["briefcase", ar ? "فرص" : "Opportunities", "/circle"],
            [
              "home",
              ar ? "عقارات" : "Properties",
              "/properties?tab=properties",
            ],
            [
              "clipboard",
              ar ? "طلبات" : "Requests",
              "/properties?tab=requests",
            ],
            ["users", ar ? "أعضاء" : "Members", "/circle"],
          ] as const
        ).map(([icon, label, href]) => (
          <Pressable
            key={label}
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={() => router.push(href as never)}
            style={s.shortcut}
          >
            <View style={s.shortcutIcon}>
              <Feather
                name={icon}
                size={theme.size.icon}
                color={theme.color.primary}
              />
            </View>
            <Text
              style={[
                type.caption,
                { color: theme.color.text, textAlign: "center" },
              ]}
            >
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
      <View
        style={[s.search, { flexDirection: isRTL ? "row-reverse" : "row" }]}
      >
        <Feather
          name="search"
          size={theme.size.icon}
          color={theme.color.muted}
        />
        <TextInput
          placeholderTextColor={theme.color.muted}
          underlineColorAndroid="transparent"
          value={query}
          onChangeText={onQueryChange}
          accessibilityLabel={
            ar
              ? "ابحث عن شخص بالاسم أو الهاتف"
              : "Search people by name or phone"
          }
          placeholder={
            ar ? "ابحث عن اسم أو رقم هاتف…" : "Search name or phone…"
          }
          testID="people-search"
          style={[s.input, type.body, { textAlign: isRTL ? "right" : "left" }]}
        />
        {!!query && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ar ? "مسح البحث" : "Clear search"}
            onPress={() => onQueryChange("")}
            style={s.clear}
          >
            <Feather
              name="x"
              size={theme.size.icon}
              color={theme.color.muted}
            />
          </Pressable>
        )}
      </View>
      <View style={[s.roles, { flexDirection: isRTL ? "row-reverse" : "row" }]}>
        {(["all", "clients", "colleagues", "owners"] as const).map(
          (value, index) => {
            const selected = value === group;
            return (
              <Pressable
                key={value}
                testID={`people-role-${value}`}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => onGroupChange(value)}
                style={({ pressed }) => [
                  s.role,
                  {
                    backgroundColor: selected
                      ? theme.color.primary
                      : pressed
                        ? theme.color.pressed
                        : theme.color.primarySoft,
                  },
                ]}
              >
                <Text
                  style={[
                    type.label,
                    {
                      color: selected
                        ? theme.color.onPrimary
                        : theme.color.text,
                      textAlign: "center",
                    },
                  ]}
                >
                  {
                    (ar
                      ? ["الكل", "عملاء", "زملاء", "ملاك"]
                      : ["All", "Clients", "Colleagues", "Owners"])[index]
                  }
                </Text>
              </Pressable>
            );
          },
        )}
      </View>
    </View>
  );
}
const s = StyleSheet.create({
  controls: {
    paddingHorizontal: theme.space.lg,
    gap: theme.space.md,
    paddingBottom: theme.space.sm,
  },
  shortcuts: {
    direction: "ltr",
    gap: theme.space.sm,
    paddingVertical: theme.space.sm,
  },
  shortcut: {
    flex: 1,
    alignItems: "center",
    gap: theme.space.sm,
    minHeight: theme.size.touch,
  },
  shortcutIcon: {
    width: theme.size.touch,
    height: theme.size.touch,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  search: {
    direction: "ltr",
    alignItems: "center",
    backgroundColor: theme.color.surface,
    borderWidth: 0,
    borderRadius: theme.radius.control,
    paddingHorizontal: theme.space.sm,
  },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: theme.size.touch,
    color: theme.color.text,
    borderWidth: 0,
    backgroundColor: theme.color.surface,
  },
  clear: {
    minWidth: theme.size.touch,
    minHeight: theme.size.touch,
    alignItems: "center",
    justifyContent: "center",
  },
  roles: { direction: "ltr", gap: theme.space.sm },
  role: {
    flex: 1,
    minHeight: theme.size.touch,
    justifyContent: "center",
    borderRadius: theme.radius.pill,
    paddingHorizontal: theme.space.xs,
    paddingVertical: theme.space.sm,
  },
});
