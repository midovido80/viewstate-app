import { View, Pressable } from "react-native";
import { useRouter } from "expo-router";
import { Text } from "@/components/AppText";
import { useCapture } from "@/contexts/CaptureContext";
import { useI18n } from "@/contexts/I18nContext";
import { getPropertyFormRoute } from "@/services/propertyFormRoutes";
import { pilot2Theme as theme } from "@/constants/pilot2Theme";

export function PropertyDraftCard() {
  const capture = useCapture();
  const router = useRouter();
  const { language, fonts, isRTL, t } = useI18n();
  const { draft, captureDetails } = capture;
  const populated =
    Object.entries(draft).some(
      ([key, value]) =>
        !["propertyCoreId", "offerId"].includes(key) &&
        value !== undefined &&
        value !== "",
    ) ||
    Object.values(captureDetails).some(
      (value) => value !== undefined && value !== "",
    );
  if (
    !capture.isReady ||
    capture.draftLoadFailed ||
    !populated ||
    capture.saveRecoveryStatus !== "none"
  )
    return null;
  const ar = language === "ar";
  return (
    <View
      testID="home-property-draft"
      style={{
        padding: 16,
        gap: 8,
        borderWidth: 1,
        borderColor: theme.color.controlBorder,
        borderRadius: 12,
        backgroundColor: theme.color.surface,
      }}
    >
      <Text
        style={{
          color: theme.color.text,
          fontFamily: fonts.semiBold,
          textAlign: isRTL ? "right" : "left",
        }}
      >
        {ar ? "عندك عقار لم يكتمل" : "You have an unfinished property"}
      </Text>
      <Text
        style={{
          color: theme.color.muted,
          fontFamily: fonts.regular,
          textAlign: isRTL ? "right" : "left",
        }}
      >
        {[
          draft.propertyType ? t(`propertyType.${draft.propertyType}`) : "",
          draft.transaction ? t(`transaction.${draft.transaction}`) : "",
        ]
          .filter(Boolean)
          .join(" · ") ||
          (ar
            ? "بياناتك المدخلة محفوظة في المسودة"
            : "Your entries are saved in the draft")}
      </Text>
      <Pressable
        accessibilityRole="button"
        testID="home-resume-property-draft"
        onPress={() => {
          const target =
            draft.propertyType && draft.transaction
              ? getPropertyFormRoute({
                  mode: "offered",
                  propertyType: draft.propertyType,
                  transaction: draft.transaction,
                  apartmentSubtype:
                    draft.apartmentSubtype ??
                    (captureDetails.apartmentSubtype as never),
                })
              : {
                  pathname: "/capture/transaction",
                  params: {
                    mode: "offered",
                    entry: "listing",
                    ...(draft.transaction
                      ? { transaction: draft.transaction }
                      : {}),
                  },
                };
          router.push(target as never);
        }}
        style={{ minHeight: 48, justifyContent: "center" }}
      >
        <Text
          style={{
            color: theme.color.primary,
            fontFamily: fonts.semiBold,
            textAlign: isRTL ? "right" : "left",
          }}
        >
          {ar ? "أكمل المسودة" : "Continue draft"}
        </Text>
      </Pressable>
    </View>
  );
}
