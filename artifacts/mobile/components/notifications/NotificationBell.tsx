import { Pressable, StyleSheet, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Text } from "@/components/AppText";
import { useI18n } from "@/contexts/I18nContext";
import { useMatchNotifications } from "@/contexts/MatchNotificationsContext";
import { useCircleNotifications } from "@/contexts/CircleNotificationsContext";
import { useAppUpdate } from "@/contexts/AppUpdateContext";
import { circleUnreadCount } from "@/services/notificationFeed";

export function NotificationBell({
  color,
  size = 21,
  testID,
}: {
  color: string;
  size?: number;
  testID?: string;
}) {
  const router = useRouter();
  const { language, fonts } = useI18n();
  const notices = useMatchNotifications();
  const { inbox } = useCircleNotifications();
  const update = useAppUpdate();
  const count =
    notices.unread +
    circleUnreadCount(inbox.unread, inbox.entries) +
    Number(update.available);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        language === "ar"
          ? `الإشعارات، ${count} غير مقروءة`
          : `Notifications, ${count} unread`
      }
      testID={testID}
      onPress={() => router.push("/notifications")}
      style={styles.button}
    >
      <Feather name="bell" size={size} color={color} />
      {count > 0 && (
        <View
          testID="notification-count"
          pointerEvents="none"
          style={styles.badge}
        >
          <Text
            allowFontScaling={false}
            style={[styles.text, { fontFamily: fonts.bold }]}
          >
            {count > 99 ? "99+" : String(count)}
          </Text>
        </View>
      )}
    </Pressable>
  );
}
const styles = StyleSheet.create({
  button: {
    width: 44,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: 3,
    right: 1,
    minWidth: 19,
    height: 19,
    paddingHorizontal: 3,
    borderRadius: 10,
    backgroundColor: "#C62828",
    borderWidth: 1.5,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  text: {
    fontSize: 10,
    lineHeight: 14,
    color: "#FFFFFF",
    includeFontPadding: false,
    textAlign: "center",
    writingDirection: "ltr",
  },
});
