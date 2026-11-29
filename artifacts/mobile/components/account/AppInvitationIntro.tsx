import { View, StyleSheet } from "react-native";
import { Text } from "@/components/AppText";
import { IdentityBrand } from "./IdentityBrand";
import { IdentityButton } from "./IdentityButton";
import { useL } from "./ui";
import { VIEWSTATE_DOWNLOAD_URL } from "@/services/appSharing";
import {
  pilot2Theme as theme,
  pilot2Typography,
} from "@/constants/pilot2Theme";

export function AppInvitationIntro({
  onChoose,
  onShare,
  busy,
}: {
  onChoose(): void;
  onShare(): void;
  busy: boolean;
}) {
  const { L, fonts, row, align } = useL();
  const type = pilot2Typography(fonts);
  return (
    <View style={s.card}>
      <IdentityBrand compact />
      <Text accessibilityRole="header" style={[type.heading, s.center]}>
        {L("عرّف زملاءك بـ ViewState", "Introduce colleagues to ViewState")}
      </Text>
      <Text style={[type.body, s.center, { color: theme.color.muted }]}>
        {L(
          "شارك التطبيق مع زملائك للتعاون وتبادل الفرص العقارية.",
          "Share the app with colleagues to collaborate on property opportunities.",
        )}
      </Text>
      <View style={[s.steps, { flexDirection: row }]}>
        {[
          L("تحميل", "Download"),
          L("دخول بجوجل", "Google sign-in"),
          L("دعوة للدائرة", "Circle invitation"),
        ].map((label, i) => (
          <View key={label} style={s.step}>
            <Text style={[type.label, { color: theme.color.onMatch }]}>
              {i + 1}
            </Text>
            <Text
              style={[
                type.caption,
                { color: theme.color.onMatch, textAlign: "center" },
              ]}
            >
              {label}
            </Text>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: row, gap: 8, flexWrap: "wrap" }}>
        <View style={s.button}>
          <IdentityButton
            label={L("اختيار زملاء", "Choose colleagues")}
            onPress={onChoose}
            disabled={busy}
            testID="app-invite-choose"
          />
        </View>
        <View style={s.button}>
          <IdentityButton
            label={L("مشاركة الرابط", "Share link")}
            secondary
            onPress={onShare}
            disabled={busy}
            testID="app-share-general"
          />
        </View>
      </View>
      <View style={s.link}>
        <Text
          style={[type.label, { textAlign: align, color: theme.color.text }]}
        >
          {L("رابط التحميل", "Download link")}
        </Text>
        <Text
          selectable
          style={[
            type.caption,
            {
              color: theme.color.primary,
              writingDirection: "ltr",
              textAlign: "left",
            },
          ]}
        >
          {VIEWSTATE_DOWNLOAD_URL}
        </Text>
      </View>
      <Text
        style={[type.caption, { color: theme.color.muted, textAlign: align }]}
      >
        {L(
          "بعد تسجيل زميلك، أرسل له دعوة منفصلة للدائرة. إرسال واتساب بتأكيدك.",
          "After registration, send a separate circle invitation. You confirm WhatsApp sending.",
        )}
      </Text>
    </View>
  );
}
const s = StyleSheet.create({
  card: {
    backgroundColor: theme.color.surface,
    borderWidth: 1,
    borderColor: theme.color.border,
    borderRadius: theme.radius.card,
    padding: 20,
    gap: 16,
  },
  center: { textAlign: "center", color: theme.color.text },
  steps: {
    direction: "ltr",
    backgroundColor: theme.color.match,
    borderRadius: theme.radius.control,
    padding: 12,
    gap: 8,
  },
  step: { flex: 1, alignItems: "center", gap: 4 },
  button: { flexGrow: 1, flexBasis: "44%" },
  link: {
    padding: 12,
    gap: 4,
    borderRadius: theme.radius.control,
    backgroundColor: theme.color.background,
  },
});
