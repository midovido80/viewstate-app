import { NotificationBell } from "@/components/notifications/NotificationBell";
import { HomeButton } from "@/components/navigation/HomeButton";
import { Pressable, StyleSheet, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Text } from "@/components/AppText";
import { ViewStateMark } from "@/components/brand/ViewStateBrand";
import { useI18n } from "@/contexts/I18nContext";
import { useScreenInsets } from "@/hooks/useScreenInsets";
import { pilot2Theme as theme } from "@/constants/pilot2Theme";

export function WorkspaceHeader({
  onBack,
  onHome,
  homeDisabled = false,
  showHome = true,
}: {
  onBack?: () => void;
  onHome?: () => void;
  homeDisabled?: boolean;
  showHome?: boolean;
}) {
  const router = useRouter(),
    insets = useScreenInsets();
  const { language, fonts, isRTL } = useI18n();
  const ar = language === "ar";
  return (
    <View
      style={[
        s.header,
        {
          paddingTop: insets.top,
          flexDirection: isRTL ? "row-reverse" : "row",
        },
      ]}
    >
      <StatusBar style="dark" />
      {onBack && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={ar ? "رجوع" : "Back"}
          onPress={onBack}
          style={s.tool}
        >
          <Feather
            name={isRTL ? "corner-up-right" : "corner-up-left"}
            size={22}
            color={theme.color.text}
          />
        </Pressable>
      )}
      <View style={s.brand}>
        <View style={s.wordmark}>
          <ViewStateMark size={24} color={theme.color.primary} />
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.65}
            style={{
              flexShrink: 1,
              fontFamily: fonts.bold,
              fontSize: 20,
              color: theme.color.text,
              writingDirection: "ltr",
            }}
          >
            ViewState
          </Text>
        </View>
        <Text
          style={{
            fontFamily: fonts.regular,
            fontSize: 12,
            color: theme.color.muted,
            textAlign: ar ? "right" : "left",
          }}
        >
          {ar ? "الكويت" : "Kuwait"}
        </Text>
      </View>
      <View style={s.tools}>
        {showHome && <HomeButton onHome={onHome} disabled={homeDisabled} />}
        <NotificationBell color={theme.color.text} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={ar ? "إعدادات" : "Settings"}
          onPress={() => router.push("/account")}
          style={s.tool}
        >
          <Feather name="settings" size={21} color={theme.color.text} />
        </Pressable>
      </View>
    </View>
  );
}
const s = StyleSheet.create({
  header: {
    direction: "ltr",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 12,
    paddingBottom: 4,
    backgroundColor: theme.color.background,
  },
  brand: { flex: 1, minWidth: 0, gap: 1, paddingHorizontal: 8 },
  wordmark: {
    flexDirection: "row",
    direction: "ltr",
    gap: 5,
    alignItems: "center",
    alignSelf: "flex-end",
    maxWidth: "100%",
  },
  tools: { flexDirection: "row-reverse", direction: "ltr" },
  tool: {
    width: 44,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
  },
});
