import { Text } from "@/components/AppText";
import { useGuestAccount } from "@/contexts/GuestAccountContext";
import { useRealAccount } from "@/contexts/RealAccountContext";
import { ScrollView, View, Pressable } from "react-native";
import { useRouter } from "expo-router";
import { useAccountFoundation } from "@/contexts/AccountFoundationContext";
import { useAppUpdate } from "@/contexts/AppUpdateContext";
import { AccountHeader, Avatar, Card, ReadyBanner, Row, useL } from "./ui";
import { appVersion } from "./InfoSections";
import { DemandEntry } from "@/components/demand/DemandEntry";
import { SettingsNavigation } from "./SettingsNavigation";
import { pilot2Theme as theme } from "@/constants/pilot2Theme";

export default function AccountHub() {
  const account = useRealAccount(),
    guest = useGuestAccount();
  const { state } = useAccountFoundation();
  const { available } = useAppUpdate();
  const { L, fonts, row, align, language } = useL();
  const router = useRouter();
  const go = (section: string) => router.push(`/account/${section}` as never);
  const name =
    account?.profile.display_name ||
    guest?.identity.name ||
    state.profile.name.trim();
  return (
    <View style={{ flex: 1, backgroundColor: theme.color.background }}>
      <AccountHeader title={L("إعدادات", "Settings")} root />
      <ReadyBanner />
      <ScrollView
        contentContainerStyle={{
          padding: 16,
          gap: 12,
          width: "100%",
          maxWidth: 760,
          alignSelf: "center",
          paddingBottom: 24,
        }}
      >
        <Card hero padded>
          <Pressable
            accessibilityRole="button"
            testID="more-profile-card"
            onPress={() => go(name ? "profile" : "welcome")}
            style={{
              direction: "ltr",
              flexDirection: row,
              alignItems: "center",
              gap: 16,
              minHeight: 80,
            }}
          >
            <Avatar
              name={name}
              photo={account?.photo ?? state.profile.photo}
              size={64}
            />
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <Text
                style={{
                  fontFamily: fonts.bold,
                  fontSize: 18,
                  lineHeight: 28,
                  color: theme.color.text,
                  textAlign: align,
                }}
              >
                {name || L("ملفك الشخصي", "Your profile")}
              </Text>
              <Text
                style={{
                  fontFamily: fonts.regular,
                  fontSize: 13,
                  lineHeight: 21,
                  color: theme.color.muted,
                  textAlign: align,
                }}
              >
                {account?.profile.company ||
                  (guest
                    ? L("حساب ضيف", "Guest workspace")
                    : account?.email || L("على هذا الجهاز", "On this device"))}
              </Text>
            </View>
          </Pressable>
        </Card>
        <DemandEntry />
        <Card>
          <Row
            first
            icon="user"
            title={L("حسابي", "My account")}
            onPress={() => go("account")}
          />
          <Row
            icon="shield"
            title={L("الخصوصية والأمان", "Privacy & security")}
            onPress={() => go("privacy")}
          />
          <Row
            icon="globe"
            title={L("لغة", "Language")}
            sub={language === "ar" ? "العربية" : "English"}
            onPress={() => go("settings")}
            testID="more-language"
          />
          <Row
            icon="bell"
            title={L("إشعارات", "Notifications")}
            onPress={() => router.push("/account/notifications" as never)}
          />
          <Row
            icon="database"
            title={L("بياناتي", "My data")}
            onPress={() => go("data")}
          />
          <Row
            icon="download"
            title={L("تحديث التطبيق", "App updates")}
            sub={
              available
                ? L("تحديث متاح", "Update available")
                : `${L("الإصدار", "Version")} ${appVersion().version}`
            }
            onPress={() => go("updates")}
          />
          <Row
            icon="user-plus"
            title={L("دعوة زملاء", "Invite colleagues")}
            onPress={() => go("invite-app")}
            testID="settings-invite-app"
          />
          <Row
            icon="help-circle"
            title={L("مساعدة", "Help")}
            onPress={() => go("help")}
          />
        </Card>
        <View style={{ flexDirection: row, flexWrap: "wrap", gap: 8 }}>
          <Pressable
            accessibilityRole="button"
            onPress={() => go("settings")}
            style={{
              minHeight: 48,
              justifyContent: "center",
              paddingHorizontal: 8,
            }}
          >
            <Text
              style={{ fontFamily: fonts.medium, color: theme.color.primary }}
            >
              {L("تفضيلات التطبيق", "App preferences")}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => go("legal")}
            style={{
              minHeight: 48,
              justifyContent: "center",
              paddingHorizontal: 8,
            }}
          >
            <Text
              style={{ fontFamily: fonts.medium, color: theme.color.primary }}
            >
              {L("الخصوصية والشروط", "Privacy & terms")}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => go("about")}
            style={{
              minHeight: 48,
              justifyContent: "center",
              paddingHorizontal: 8,
            }}
          >
            <Text
              style={{ fontFamily: fonts.medium, color: theme.color.primary }}
            >
              {L("عن ViewState", "About ViewState")}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
      <SettingsNavigation />
    </View>
  );
}
