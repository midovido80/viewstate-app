import { Pressable, StyleSheet, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Text } from "@/components/AppText";
import { useI18n } from "@/contexts/I18nContext";
import {
  pilot2Theme as theme,
  pilot2Typography,
} from "@/constants/pilot2Theme";
import type { Followup } from "@/services/dailyAssistant";
import type { Property } from "@workspace/property-domain";
import { PropertyCover } from "@/components/PropertyCover";

export function FollowupCard({
  task,
  subtitle,
  time,
  date,
  timeline = false,
  onPress,
  property,
}: {
  task: Followup;
  subtitle: string;
  time: string;
  date: string;
  timeline?: boolean;
  onPress: () => void;
  property?: Property;
}) {
  const { language, isRTL, fonts } = useI18n();
  const ar = language === "ar",
    type = pilot2Typography(fonts),
    row = isRTL ? "row-reverse" : "row";
  const align = isRTL ? "right" : "left";
  const done = task.status === "done";
  const icon = done
    ? "check"
    : task.kind === "viewing"
      ? "home"
      : task.kind === "call"
        ? "phone"
        : task.kind === "available"
          ? "bookmark"
          : "edit-3";
  const tint = task.kind === "note" ? theme.color.onMatch : theme.color.primary;
  return (
    <Pressable
      testID={`assistant-task-${task.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${task.title}, ${date}, ${time}`}
      onPress={onPress}
      style={[s.row, { flexDirection: row }]}
    >
      {timeline && (
        <View style={s.time}>
          <Text
            style={[
              type.label,
              {
                color: theme.color.text,
                textAlign: "center",
                writingDirection: "ltr",
              },
            ]}
          >
            {time}
          </Text>
          <View style={s.dot} />
        </View>
      )}
      <View style={[s.card, { flexDirection: row }]}>
        {property?.attachments?.some((item) => item.kind === "image") ? (
          <PropertyCover
            property={property}
            style={{ width: 54, height: 64, borderRadius: 10 }}
          />
        ) : (
          <View
            style={[
              s.icon,
              {
                backgroundColor:
                  task.kind === "note"
                    ? theme.color.match
                    : theme.color.primarySoft,
              },
            ]}
          >
            <Feather name={icon} size={23} color={tint} />
          </View>
        )}
        <View style={s.copy}>
          <Text
            numberOfLines={2}
            style={[
              type.label,
              {
                fontFamily: fonts.bold,
                color: theme.color.text,
                textAlign: align,
              },
            ]}
          >
            {task.title}
          </Text>
          {!!subtitle && (
            <Text
              numberOfLines={2}
              style={[
                type.caption,
                { color: theme.color.muted, textAlign: align },
              ]}
            >
              {subtitle}
            </Text>
          )}
          {timeline && (
            <View
              style={[
                s.badge,
                {
                  alignSelf: isRTL ? "flex-end" : "flex-start",
                  backgroundColor: done
                    ? theme.color.primarySoft
                    : theme.color.match,
                },
              ]}
            >
              <Text
                style={[
                  type.caption,
                  { color: done ? theme.color.primary : theme.color.onMatch },
                ]}
              >
                {done
                  ? ar
                    ? "مكتمل"
                    : "Done"
                  : task.kind === "viewing"
                    ? ar
                      ? "مجدولة"
                      : "Scheduled"
                    : ar
                      ? "قيد متابعة"
                      : "Pending"}
              </Text>
            </View>
          )}
        </View>
        {!timeline && (
          <View style={s.date}>
            <Text
              style={[
                type.caption,
                { color: theme.color.muted, textAlign: "center" },
              ]}
            >
              {date}
            </Text>
            <Text
              style={[
                type.caption,
                { color: theme.color.muted, textAlign: "center" },
              ]}
            >
              {time}
            </Text>
          </View>
        )}
      </View>
    </Pressable>
  );
}
const s = StyleSheet.create({
  row: { direction: "ltr", alignItems: "stretch", gap: 10, minHeight: 76 },
  card: {
    direction: "ltr",
    flex: 1,
    minWidth: 0,
    alignItems: "center",
    padding: 12,
    gap: 10,
    borderRadius: theme.radius.control,
    backgroundColor: theme.color.surface,
    borderWidth: 1,
    borderColor: theme.color.border,
  },
  icon: {
    width: 44,
    height: 48,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  date: {
    maxWidth: 72,
    borderStartWidth: 1,
    borderColor: theme.color.border,
    paddingStart: 8,
  },
  time: {
    width: 58,
    paddingTop: 12,
    borderEndWidth: 1,
    borderColor: theme.color.border,
  },
  dot: {
    position: "absolute",
    width: 8,
    height: 8,
    borderRadius: 4,
    top: 20,
    end: -4,
    backgroundColor: theme.color.primary,
  },
  badge: {
    borderRadius: theme.radius.pill,
    paddingHorizontal: 10,
    marginTop: 4,
  },
});
