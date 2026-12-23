import { SaveSuccessMark } from "@/components/MotionFeedback";
import { useUserData } from "@/contexts/UserDataContext";
import { PropertyCircleShare } from "@/components/PropertyCircleShare";
import type { Property } from "@workspace/property-domain";
import { Text } from "@/components/AppText";
import { useDraftBack } from "@/hooks/useDraftBack";
import { matchingEntryHref } from "@/services/matchingScope";
import { useRef, useState, useEffect } from "react";
import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { useScreenInsets } from "@/hooks/useScreenInsets";
import { Button } from "@/components/Button";
import { useColors } from "@/hooks/useColors";
import { useI18n } from "@/contexts/I18nContext";
import { getPropertySuccessRoutes } from "@/services/propertyDetailPresentation";

export default function SuccessScreen() {
  const router = useRouter();
  const { store } = useUserData();
  const [savedProperty, setSavedProperty] = useState<Property>();
  const [sharing, setSharing] = useState(false);
  const navigationStartedRef = useRef(false);
  const {
    propertyCoreId,
    linkPersonId,
    basicCaptureFollowUp,
    basicApartmentFollowUp,
  } = useLocalSearchParams<{
    propertyCoreId?: string;
    linkPersonId?: string;
    basicCaptureFollowUp?: string;
    basicApartmentFollowUp?: string;
  }>();
  useEffect(() => {
    let active = true;
    if (propertyCoreId)
      void store
        .getProperty(propertyCoreId)
        .then((p) => {
          if (active) setSavedProperty(p ?? undefined);
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [propertyCoreId, store]);
  const colors = useColors();
  const insets = useScreenInsets();
  const { t, isRTL, fonts, language } = useI18n();
  const closeSavedFlow = (destination: string) => {
    router.dismissAll();
    router.replace(destination as never);
  };
  const { back: savedBack, exit: savedExit } = useDraftBack({
    persist: async () => true,
    localExit: () =>
      closeSavedFlow(
        linkPersonId
          ? `/person/${encodeURIComponent(linkPersonId)}`
          : propertyCoreId
            ? `/property/${encodeURIComponent(propertyCoreId)}`
            : "/properties",
      ),
  });
  const navigateOnce = (destination: string, replace = false) => {
    if (navigationStartedRef.current) return;
    navigationStartedRef.current = true;
    savedExit(() => closeSavedFlow(destination));
  };
  const destinations = getPropertySuccessRoutes(propertyCoreId);
  const showCaptureFollowUp =
    basicCaptureFollowUp === "1" || basicApartmentFollowUp === "1";

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.background,
          paddingTop: insets.top + 24,
          paddingBottom: Math.max(insets.bottom, 20),
        },
      ]}
    >
      <SaveSuccessMark
        style={[styles.iconWrap, { backgroundColor: colors.success }]}
      >
        <Feather name="check" size={42} color={colors.primaryForeground} />
      </SaveSuccessMark>
      <Text
        style={[
          styles.title,
          {
            color: colors.foreground,
            fontFamily: fonts.bold,
            textAlign: isRTL ? "right" : "left",
          },
        ]}
      >
        {t("summary.success")}
      </Text>
      <Text
        style={[
          styles.detail,
          {
            color: colors.mutedForeground,
            fontFamily: fonts.regular,
            textAlign: isRTL ? "right" : "left",
          },
        ]}
      >
        {language === "ar"
          ? "اتحفظ عندك فقط — لم يُنشر في دائرة الثقة. الحساب المسجل يزامن البيانات والمرفقات إلى مساحة سحابية خاصة؛ الضيف يحفظها على الجهاز. تقدر تشاركه الآن أو تدعو زميلًا لاحقًا بدون إعادة إدخاله."
          : "Saved to your account only — not published to Trust Circles. Signed-in accounts sync data and attachments to private cloud storage; guests save on this device. Share now or invite a colleague later without entering it again."}
      </Text>
      {propertyCoreId && !showCaptureFollowUp && <Button
        title={language === 'ar' ? 'استكمل البيانات والصور' : 'Complete details and photos'}
        onPress={() => navigateOnce(`/property/${encodeURIComponent(propertyCoreId)}/enrich`)}
        size="large" testID="saved-complete-details"
      />}
      {savedProperty && (
        <Button
          title={
            language === "ar" ? "شارك في دائرة الثقة" : "Share to Trust Circles"
          }
          onPress={() => setSharing(true)}
          testID="saved-share-circle"
        />
      )}
      {sharing && savedProperty && (
        <PropertyCircleShare
          property={savedProperty}
          onClose={() => setSharing(false)}
        />
      )}
      <Button
        title={t("capture.back")}
        onPress={savedBack}
        variant="outline"
        testID="saved-flow-back"
      />
      <View style={styles.spacer} />
      {propertyCoreId && (
        <Button
          title={language === "ar" ? "مطابقة الآن" : "Match now"}
          onPress={() =>
            navigateOnce(
              matchingEntryHref({ kind: "property", id: propertyCoreId }),
            )
          }
          size="large"
          testID="property-match-now"
        />
      )}
      {showCaptureFollowUp && propertyCoreId ? (
        <>
          <Button
            title={t("summary.add_details")}
            onPress={() =>
              navigateOnce(
                `/property/${encodeURIComponent(propertyCoreId)}/enrich`,
              )
            }
            size="large"
            testID="btn-add-property-details"
          />
          <Button
          title={t("summary.later")}
            onPress={() => navigateOnce(destinations.home, true)}
            variant="outline"
            size="large"
            testID="btn-finish-later"
          />
        </>
      ) : propertyCoreId ? (
        <>
          <Button
            title={t("summary.view_property")}
            onPress={() =>
              destinations.detail && navigateOnce(destinations.detail)
            }
            size="large"
            testID="btn-view-property"
          />
          <Button
            title={t("summary.view_properties")}
            onPress={() =>
              destinations.properties && navigateOnce(destinations.properties)
            }
            variant="outline"
            size="large"
            testID="btn-view-properties"
          />
          <Button
            title={t("summary.done")}
            onPress={() => navigateOnce("/", true)}
            variant="outline"
            size="large"
            testID="btn-later"
          />
        </>
      ) : (
        <Button
          title={t("summary.done")}
          onPress={() =>
            navigateOnce(
              linkPersonId
                ? `/person/${encodeURIComponent(linkPersonId)}`
                : "/",
              true,
            )
          }
          variant="outline"
          size="large"
          testID="btn-later"
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 20,
  },
  iconWrap: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 72,
    marginBottom: 32,
  },
  title: {
    fontSize: 28,
    lineHeight: 36,
    marginBottom: 12,
  },
  detail: {
    fontSize: 16,
    lineHeight: 24,
  },
  spacer: {
    flex: 1,
  },
});
