import { CircleMemberAttribution } from "./CircleMemberAttribution";
import type { CircleMemberContact } from "@/services/circleMemberAttribution";
import { Text } from "@/components/AppText";
import { useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MatchComparisonTable } from "./MatchComparisonTable";
import { Modal, ScrollView, View } from "react-native";
import {
  evaluateMatch,
  type Property,
  type SeekerRequirement,
} from "@workspace/property-domain";
import { normalizeMyPropertyCandidate } from "@/services/myPropertiesMatchingSource";
import {
  matchingExplanationText,
  formatMatchingBudget,
} from "@/services/matchingPresentation";
import { getAreaById } from "@/constants/kuwait-areas";
import { formatPrice, formatRentalPrice } from "@/constants/market";
import { useColors } from "@/hooks/useColors";
import { useI18n } from "@/contexts/I18nContext";
import { Button } from "./Button";
import { PropertyFactStrip } from "./PropertyVisualSummary";

export type CircleOpportunity = {
  id: string;
  property: Property;
  requirement: SeekerRequirement;
  ownProperty: boolean;
};
export function CircleMatchDetails({
  opportunity,
  member,
  onClose,
  onCooperate,
}: {
  opportunity: CircleOpportunity;
  member?: CircleMemberContact;
  onClose: () => void;
  onCooperate?: () => void;
}) {
  const { language, isRTL, fonts, t } = useI18n(),
    colors = useColors(),
    insets = useSafeAreaInsets();
  const [comparison, setComparison] = useState(false);
  const ar = language === "ar",
    { property, requirement, ownProperty } = opportunity;
  const candidate = normalizeMyPropertyCandidate(property);
  const result = candidate
    ? evaluateMatch(requirement, candidate, { strictFields: ["location"] })
    : undefined;
  const offer = property.activeOffer;
  const price =
    offer.transaction === "rent"
      ? formatRentalPrice(
          offer.rentalPrice.amount,
          offer.rentalPrice.currencyCode,
          offer.rentalPeriodId,
          language,
          t,
        )
      : formatPrice(
          offer.salePrice.amount,
          offer.salePrice.currencyCode,
          language,
        );
  const text = {
    color: colors.foreground,
    fontFamily: fonts.regular,
    textAlign: isRTL ? ("right" as const) : ("left" as const),
    lineHeight: 24,
  };
  const card = {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.primary,
    padding: 16,
    borderRadius: 14,
    gap: 8,
  };
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View
        style={{
          flex: 1,
          backgroundColor: colors.background,
          paddingTop: insets.top + 8,
          paddingBottom: insets.bottom,
          paddingHorizontal: 16,
          gap: 12,
        }}
      >
        <Text
          accessibilityRole="header"
          style={{
            ...text,
            fontFamily: fonts.bold,
            fontSize: 21,
            lineHeight: 32,
          }}
        >
          {ar ? "تفاصيل المطابقة" : "Match details"}
        </Text>
        <View
          style={{
            direction: "ltr",
            flexDirection: isRTL ? "row-reverse" : "row",
            gap: 8,
          }}
        >
          <View style={{ flex: 1 }}>
            <Button
              title={ar ? "تفاصيل" : "Details"}
              variant={comparison ? "outline" : "primary"}
              onPress={() => setComparison(false)}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              title={ar ? "مقارنة المواصفات" : "Compare"}
              variant={comparison ? "primary" : "outline"}
              onPress={() => setComparison(true)}
            />
          </View>
        </View>
        <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 16 }}>
          {result && (
            <View
              style={{
                ...card,
                backgroundColor: colors.secondary,
                direction: "ltr",
                flexDirection: isRTL ? "row-reverse" : "row",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <Text style={{ ...text, fontFamily: fonts.semiBold }}>
                {ar ? "توافق المواصفات" : "Specification fit"}
              </Text>
              <Text
                style={{
                  ...text,
                  color: colors.primary,
                  fontFamily: fonts.bold,
                  fontSize: 26,
                }}
              >
                {result.score}%
              </Text>
            </View>
          )}
          {comparison && result ? (
            <MatchComparisonTable
              result={result}
              requirement={requirement}
              property={property}
            />
          ) : (
            <>
              <CircleMemberAttribution
                member={member}
                label={
                  ar
                    ? ownProperty
                      ? "صاحب طلب العميل"
                      : "صاحب مشاركة العقار"
                    : ownProperty
                      ? "Request shared by"
                      : "Property shared by"
                }
              />
              <View style={card}>
                <Text style={{ ...text, fontFamily: fonts.bold }}>
                  {ownProperty
                    ? ar
                      ? "طلب عميل زميلك"
                      : "Your colleague’s client request"
                    : ar
                      ? "طلب عميلك"
                      : "Your client request"}
                </Text>
                <Text style={text}>
                  {requirement.preferredAreaMode === "all_kuwait"
                    ? ar
                      ? "كل مناطق الكويت"
                      : "All Kuwait"
                    : requirement.preferredAreaIds
                        .map((id) => getAreaById(id)?.[language] ?? id)
                        .join("، ")}
                </Text>
                <Text style={text}>
                  {formatMatchingBudget(requirement, language)}
                </Text>
                {requirement.bedroomsMinimum !== undefined && (
                  <Text style={text}>
                    {ar ? "غرف النوم المطلوبة: " : "Bedrooms needed: "}
                    {requirement.bedroomsMinimum}
                  </Text>
                )}
              </View>
              <View style={card}>
                <Text style={{ ...text, fontFamily: fonts.bold }}>
                  {ownProperty
                    ? ar
                      ? "عقارك المشارك"
                      : "Your shared property"
                    : ar
                      ? "عقار زميلك"
                      : "Your colleague’s property"}
                </Text>
                <Text style={text}>
                  {t(`propertyType.${property.core.propertyType}`)} •{" "}
                  {getAreaById(property.core.locationArea.id)?.[language] ??
                    property.core.locationArea.id}
                </Text>
                <Text style={text}>{price}</Text>
                <PropertyFactStrip property={property} compact />
              </View>
              <Text style={{ ...text, fontFamily: fonts.bold, fontSize: 18 }}>
                {ar ? "ليش طابقناهم؟" : "Why this match?"}
              </Text>
              {result?.explanations.map((item, index) => (
                <Text
                  key={index}
                  style={{
                    ...text,
                    color:
                      item.status === "matched"
                        ? colors.foreground
                        : colors.mutedForeground,
                  }}
                >
                  {matchingExplanationText(item, language)}
                </Text>
              ))}
            </>
          )}
          <Text style={text}>
            {ar
              ? "المعاينة والتوفر يحتاجون تأكيد من الزميل. بيانات العميل والمالك ما تنعرض في الدائرة."
              : "Confirm availability and viewing with your colleague. Client and owner details stay private."}
          </Text>
        </ScrollView>
        {onCooperate ? (
          <Button
            title={ar ? "طلب تعاون" : "Request cooperation"}
            onPress={onCooperate}
          />
        ) : (
          <Text style={text}>
            {ar
              ? "طلب التعاون موجود في قائمة الفرص."
              : "Cooperation request is available in Opportunities."}
          </Text>
        )}
        <Button
          title={ar ? "إغلاق" : "Close"}
          variant="outline"
          onPress={onClose}
        />
      </View>
    </Modal>
  );
}
