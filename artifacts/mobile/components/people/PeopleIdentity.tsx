import { View, Pressable, StyleSheet } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Text } from "@/components/AppText";
import { PhoneNumberText } from "@/components/PhoneNumberText";
import { contactPhonePresentation } from "@/services/phoneEntry";
import type { Person } from "@/services/people";
import { useI18n, type Translations } from "@/contexts/I18nContext";
import {
  pilot2Theme as theme,
  pilot2Typography,
} from "@/constants/pilot2Theme";

export function PersonIdentity({
  person,
  large = false,
}: {
  person: Person;
  large?: boolean;
}) {
  const { fonts, isRTL, t } = useI18n();
  const type = pilot2Typography(fonts);
  return (
    <View
      style={[s.identity, { flexDirection: isRTL ? "row-reverse" : "row" }]}
    >
      <View style={[s.avatar, large && s.largeAvatar]} accessible={false}>
        <Text style={[type.title, { color: theme.color.primary }]}>
          {Array.from(person.name.trim())[0] ?? ""}
        </Text>
      </View>
      <View style={s.identityText}>
        <Text
          selectable
          style={[
            large ? type.title : type.heading,
            { color: theme.color.text, textAlign: isRTL ? "right" : "left" },
          ]}
        >
          {person.name}
        </Text>
        <PhoneNumberText
          style={[
            type.caption,
            { color: theme.color.muted, textAlign: isRTL ? "right" : "left" },
          ]}
        >
          {contactPhonePresentation(
            person.displayPhone,
            person.normalizedPhone,
          )}
        </PhoneNumberText>
        <View
          style={[s.badges, { flexDirection: isRTL ? "row-reverse" : "row" }]}
        >
          {person.classifications.map((role) => (
            <View key={role} style={s.badge}>
              <Text style={[type.caption, { color: theme.color.onMatch }]}>
                {t(`people.classification.${role}` as keyof Translations)}
              </Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

export function PeopleContactButton({
  onPress,
  label,
  testID,
  match = false,
  disabled = false,
}: {
  onPress(): void;
  label: string;
  testID: string;
  match?: boolean;
  disabled?: boolean;
}) {
  const { fonts, isRTL } = useI18n();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        s.contact,
        {
          flexDirection: isRTL ? "row-reverse" : "row",
          backgroundColor: match ? theme.color.match : theme.color.contact,
          opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
        },
      ]}
    >
      <Feather
        name={match ? "layers" : "phone"}
        size={theme.size.icon}
        color={match ? theme.color.onMatch : theme.color.onContact}
      />
      <Text
        style={[
          pilot2Typography(fonts).label,
          { color: match ? theme.color.onMatch : theme.color.onContact },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  identity: {
    direction: "ltr",
    alignItems: "center",
    gap: theme.space.md,
    flex: 1,
    minWidth: 0,
  },
  identityText: { flex: 1, minWidth: 0, gap: theme.space.xs },
  avatar: {
    width: theme.size.touch,
    height: theme.size.touch,
    borderRadius: theme.radius.pill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.color.primarySoft,
  },
  largeAvatar: { width: theme.size.avatar, height: theme.size.avatar },
  badges: { direction: "ltr", flexWrap: "wrap", gap: theme.space.xs },
  badge: {
    backgroundColor: theme.color.match,
    paddingHorizontal: theme.space.sm,
    borderRadius: theme.radius.pill,
  },
  contact: {
    direction: "ltr",
    minHeight: theme.size.touch,
    paddingHorizontal: theme.space.md,
    paddingVertical: theme.space.sm,
    gap: theme.space.sm,
    borderRadius: theme.radius.control,
    alignItems: "center",
    justifyContent: "center",
  },
});
