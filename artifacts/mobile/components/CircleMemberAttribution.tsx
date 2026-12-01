import { useState } from "react";
import { Linking, Pressable, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Text } from "@/components/AppText";
import { useColors } from "@/hooks/useColors";
import { useI18n } from "@/contexts/I18nContext";
import { pilot2Theme as theme } from "@/constants/pilot2Theme";
import {
  circleMemberName,
  circleMemberPhone,
  type CircleMemberContact,
} from "@/services/circleMemberAttribution";

export function CircleMemberAttribution({
  member,
  own = false,
  label,
  onMatch,
  matchTestID,
  busy = false,
}: {
  member?: CircleMemberContact;
  own?: boolean;
  label?: string;
  onMatch?: () => void;
  matchTestID?: string;
  busy?: boolean;
}) {
  const { language, isRTL, fonts } = useI18n(),
    colors = useColors(),
    ar = language === "ar";
  const [failed, setFailed] = useState(false);
  const phone = member && circleMemberPhone(member.phone);
  const row = isRTL ? "row-reverse" : "row";
  const text = {
    color: colors.foreground,
    fontFamily: fonts.regular,
    textAlign: isRTL ? ("right" as const) : ("left" as const),
  };
  return (
    <View
      testID={`circle-member-${member?.user_id ?? "unavailable"}`}
      style={{ gap: 8 }}
    >
      <View
        style={{
          direction: "ltr",
          flexDirection: row,
          gap: 8,
          alignItems: "center",
        }}
      >
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: 18,
            backgroundColor: colors.secondary,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Feather name="user" size={18} color={colors.primary} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text
            selectable
            style={{ ...text, fontFamily: fonts.semiBold, fontSize: 13 }}
          >
            {label ?? (ar ? "مشاركة من" : "Shared by")}:{" "}
            {circleMemberName(member, ar)}
            {own ? (ar ? " (أنت)" : " (you)") : ""}
          </Text>
          {!!member?.company && (
            <Text
              selectable
              style={{ ...text, color: colors.mutedForeground, fontSize: 12 }}
            >
              {member.company}
            </Text>
          )}
        </View>
      </View>
      <View style={{ direction: "ltr", flexDirection: row, gap: 8 }}>
        {!own && phone && (
          <Pressable
            testID={`circle-call-member-${member?.user_id}`}
            accessibilityRole="button"
            accessibilityLabel={ar ? "الاتصال بالعضو" : "Call member"}
            disabled={busy}
            onPress={() => {
              setFailed(false);
              void Linking.openURL(`tel:${phone}`).catch(() => setFailed(true));
            }}
            style={{
              flex: 1,
              minHeight: 48,
              paddingHorizontal: 12,
              direction: "ltr",
              flexDirection: row,
              gap: 6,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 12,
              backgroundColor: theme.color.contact,
              opacity: busy ? 0.5 : 1,
            }}
          >
            <Feather name="phone" size={18} color={theme.color.onContact} />
            <Text
              style={{
                fontFamily: fonts.semiBold,
                fontSize: 14,
                color: theme.color.onContact,
              }}
            >
              {ar ? "اتصال" : "Call"}
            </Text>
          </Pressable>
        )}
        {onMatch && (
          <Pressable
            testID={matchTestID}
            accessibilityRole="button"
            accessibilityLabel={ar ? "طابق" : "Match"}
            disabled={busy}
            onPress={onMatch}
            style={{
              flex: 1,
              minHeight: 48,
              paddingHorizontal: 12,
              direction: "ltr",
              flexDirection: row,
              gap: 6,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 12,
              backgroundColor: theme.color.match,
              opacity: busy ? 0.5 : 1,
            }}
          >
            <Feather name="layers" size={18} color={theme.color.onMatch} />
            <Text
              style={{
                fontFamily: fonts.semiBold,
                fontSize: 14,
                color: theme.color.onMatch,
              }}
            >
              {ar ? "طابق" : "Match"}
            </Text>
          </Pressable>
        )}
      </View>
      {!own && !phone && (
        <Text style={{ ...text, fontSize: 12, color: colors.mutedForeground }}>
          {ar
            ? "رقم تواصل العضو غير متاح. يمكنك طلب التعاون عند وجود مطابقة."
            : "Member contact number unavailable. Request cooperation when a match is available."}
        </Text>
      )}
      {failed && (
        <Text
          accessibilityRole="alert"
          selectable
          style={{ ...text, fontSize: 12, color: colors.destructive }}
        >
          {ar
            ? "تعذّر فتح الاتصال. استخدم الرقم الظاهر للتواصل."
            : "Could not open the dialer. Use the displayed number."}{" "}
          {phone}
        </Text>
      )}
    </View>
  );
}
