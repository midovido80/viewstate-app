import { NotificationBell } from "@/components/notifications/NotificationBell";
import { HomeButton } from "@/components/navigation/HomeButton";
import { Text } from "@/components/AppText";
import { VisualThemeContext } from "@/contexts/VisualThemeContext";
import { DeviceInsetsContext } from "@/contexts/DeviceInsetsContext";
import {
  isRequirementEditorPath,
  isCircleWorkspacePath,
  isAccountWorkspacePath,
  isHomeWorkspacePath,
  isPropertyWorkspacePath,
  isCollaborationWorkspacePath,
} from "@/services/screenInsets";
import { HomeQuickAdd } from "@/components/assistant/HomeQuickAdd";
import { homeQuickRoute } from "@/services/assistantHome";
import { isNotificationScreen } from "@/services/notificationFeed";
import React, { createContext, useContext, useState } from "react";
import { Keyboard, Modal, Pressable, View } from "react-native";
import {
  SafeAreaInsetsContext,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { usePathname, useRouter } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useI18n } from "@/contexts/I18nContext";
import { useColors } from "@/hooks/useColors";
import { nextDesign as n } from "@/constants/nextDesign";
const ChromeContext = createContext(false);
export const useAppChrome = () => useContext(ChromeContext);
/** A persistent toolbar and local sheet: changing language never navigates away from an editor. */
export function AppChrome({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets(),
    colors = useColors(),
    router = useRouter();
  const pathname = usePathname();
  const { language, setLanguage, fonts } = useI18n();
  const standalone =
    isCollaborationWorkspacePath(pathname) ||
    isHomeWorkspacePath(pathname) ||
    isPropertyWorkspacePath(pathname) ||
    isAccountWorkspacePath(pathname) ||
    isNotificationScreen(pathname) ||
    isRequirementEditorPath(pathname) ||
    isCircleWorkspacePath(pathname) ||
    pathname === "/intake" ||
    pathname.startsWith("/intake-review/");
  const [sheet, setSheet] = useState(false);
  const ar = language === "ar";
  const openSettings = () => {
    Keyboard.dismiss();
    setSheet(true);
  };
  const tool = (
    icon: "settings" | "bell" | "home",
    label: string,
    action: () => void,
  ) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={action}
      style={{
        width: 48,
        height: 48,
        borderRadius: 10,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Feather name={icon} size={19} color="white" />
    </Pressable>
  );
  return (
    <ChromeContext.Provider value={!standalone}>
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        {!standalone && (
          <>
            <View
              testID="app-global-toolbar"
              style={{
                paddingTop: insets.top,
                backgroundColor: n.blue,
                paddingHorizontal: 6,
                direction: "ltr",
              }}
            >
              <View
                style={{
                  height: 48,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <View style={{ flexDirection: "row", width: 96 }}>
                  {tool(
                    "settings",
                    ar ? "الإعدادات" : "Settings",
                    openSettings,
                  )}
                  <NotificationBell color="white" size={19} />
                </View>
                <View
                  style={{
                    position: "absolute",
                    left: 96,
                    right: 96,
                    alignItems: "center",
                  }}
                >
                  <HomeButton color="white" />
                </View>
                <HomeQuickAdd
                  compact
                  onAction={(action) => {
                    Keyboard.dismiss();
                    const href = homeQuickRoute(action);
                    if (href) router.push(href as never);
                    else
                      router.navigate({
                        pathname: "/",
                        params: {
                          quickAction: action,
                          quickActionKey: String(Date.now()),
                        },
                      } as never);
                  }}
                />
              </View>
            </View>
            <View
              style={{
                backgroundColor: n.background,
                paddingHorizontal: 18,
                paddingVertical: 5,
              }}
            >
              <Pressable
                testID="next-global-search"
                accessibilityRole="button"
                accessibilityLabel={
                  ar
                    ? "ابحث عن عقار أو شخص أو طلب"
                    : "Search properties, people or requests"
                }
                onPress={() => router.push("/search" as never)}
                style={{
                  minHeight: 44,
                  borderRadius: 10,
                  backgroundColor: n.white,
                  borderWidth: 1,
                  borderColor: n.border,
                  paddingHorizontal: 12,
                  direction: "ltr",
                  flexDirection: ar ? "row-reverse" : "row",
                  alignItems: "center",
                  gap: 9,
                }}
              >
                <Feather name="search" size={18} color={n.muted} />
                <Text
                  style={{
                    flex: 1,
                    color: n.muted,
                    fontFamily: fonts.regular,
                    fontSize: 13,
                    textAlign: ar ? "right" : "left",
                  }}
                >
                  {ar
                    ? "ابحث عن عقار أو شخص أو طلب"
                    : "Search properties, people or requests"}
                </Text>
              </Pressable>
            </View>
          </>
        )}
        <DeviceInsetsContext.Provider value={insets}>
          <SafeAreaInsetsContext.Provider
            value={{ ...insets, top: standalone ? insets.top : 0 }}
          >
            <VisualThemeContext.Provider
              value={
                isPropertyWorkspacePath(pathname) ||
                isCollaborationWorkspacePath(pathname)
                  ? "pilot2"
                  : "classic"
              }
            >
              {children}
            </VisualThemeContext.Provider>
          </SafeAreaInsetsContext.Provider>
        </DeviceInsetsContext.Provider>
        <Modal
          visible={sheet && !standalone}
          transparent
          animationType="slide"
          onRequestClose={() => setSheet(false)}
        >
          <View
            style={{
              flex: 1,
              justifyContent: "flex-end",
              backgroundColor: "#00000066",
            }}
          >
            <Pressable
              accessibilityLabel={ar ? "إغلاق" : "Close"}
              onPress={() => setSheet(false)}
              style={{ flex: 1 }}
            />
            <View
              style={{
                backgroundColor: colors.card,
                padding: 20,
                paddingBottom: Math.max(insets.bottom, 20),
                borderTopLeftRadius: 20,
                borderTopRightRadius: 20,
                maxHeight: "75%",
                gap: 16,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <Pressable
                  onPress={() => setSheet(false)}
                  accessibilityRole="button"
                  accessibilityLabel={ar ? "إغلاق" : "Close"}
                  style={{ padding: 10 }}
                >
                  <Feather name="x" size={22} color={colors.foreground} />
                </Pressable>
                <Text
                  style={{
                    fontFamily: fonts.bold,
                    fontSize: 20,
                    color: colors.foreground,
                  }}
                >
                  {ar ? "الإعدادات" : "Settings"}
                </Text>
              </View>

              <Text
                style={{
                  fontFamily: fonts.semiBold,
                  textAlign: ar ? "right" : "left",
                  color: colors.foreground,
                }}
              >
                {ar ? "اللغة" : "Language"}
              </Text>
              <View style={{ flexDirection: "row", gap: 10 }}>
                {(["ar", "en"] as const).map((value) => (
                  <Pressable
                    key={value}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: language === value }}
                    onPress={() => setLanguage(value)}
                    style={{
                      flex: 1,
                      minHeight: 44,
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: colors.border,
                      backgroundColor:
                        language === value ? colors.primary : colors.card,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Text
                      style={{
                        fontFamily: fonts.semiBold,
                        color: language === value ? "white" : colors.foreground,
                      }}
                    >
                      {value === "ar" ? "العربية" : "English"}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setSheet(false);
                  router.push("/account" as never);
                }}
                style={{ minHeight: 44, justifyContent: "center" }}
              >
                <Text
                  style={{
                    color: colors.primary,
                    fontFamily: fonts.semiBold,
                    textAlign: ar ? "right" : "left",
                  }}
                >
                  {ar ? "كل إعدادات الحساب" : "All account settings"}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setSheet(false);
                  router.push("/next-guide" as never);
                }}
                style={{ minHeight: 44, justifyContent: "center" }}
              >
                <Text
                  style={{
                    color: colors.primary,
                    fontFamily: fonts.semiBold,
                    textAlign: ar ? "right" : "left",
                  }}
                >
                  {ar ? "دليل البداية" : "Getting started"}
                </Text>
              </Pressable>
            </View>
          </View>
        </Modal>
      </View>
    </ChromeContext.Provider>
  );
}
