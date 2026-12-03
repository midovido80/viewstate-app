import { Text } from "@/components/AppText";
import { useVoiceCaptureScreen } from '@/hooks/useVoiceCaptureScreen';
import { CompactDropdown } from "@/components/FormChoices";
import {
  pilot2Theme as theme,
  pilot2Typography,
} from "@/constants/pilot2Theme";
import React, { useState } from "react";
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useScreenInsets } from "@/hooks/useScreenInsets";
import { useCapture } from "@/contexts/CaptureContext";
import { useI18n, Translations } from "@/contexts/I18nContext";
import { useColors } from "@/hooks/useColors";
import { CaptureHeader } from "@/components/CaptureHeader";
import { ChoiceCard as SelectCard, ChoiceGrid } from "@/components/FormChoices";
import { Button } from "@/components/Button";
import {
  APARTMENT_SUBTYPES,
  PROPERTY_TYPES,
  type ApartmentSubtype,
  type Transaction,
} from "@workspace/property-domain";
import {
  getPropertyTypeChoices,
  getBuiltPropertySector,
  canonicalPropertyTypeChoice,
  restorePropertyTypeChoice,
  getPropertyTypeChoiceLabel,
  parseFloorUse,
  parsePropertySector,
  togglePropertySector,
  type PropertySectorFilter,
  type PropertyTypeChoice,
} from "@/services/propertySectorSelection";
import {
  applyFloorTransition,
  createFloorTransitionProposal,
  type FloorTransitionProposal,
} from "@/services/amenityTypeTransitions";
import { getPropertyFormRoute } from "@/services/propertyFormRoutes";

type OfferMode = "offered" | "wanted";
type ApartmentSubtypeChoice = ApartmentSubtype | "standard";

function firstParam(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

export default function PropertyTypeScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    mode?: string | string[];
    transaction?: string | string[];
    seekerId?: string | string[];
    linkPersonId?: string | string[];
    sourceRole?: string | string[];
    apartmentSubtype?: string | string[];
    propertyType?: string | string[];
    sector?: string | string[];
    floorUse?: string | string[];
    propertyUse?: string | string[];
  }>();
  const colors = useColors();
  const insets = useScreenInsets();
  const {
    draft,
    updateDraft,
    captureDetails,
    replaceCaptureDetails,
    updateCaptureDetails,
    getCurrentCaptureDetails,
  } = useCapture();
  const { t, fonts, isRTL, language } = useI18n();
  const initialType = firstParam(params.propertyType);
  const [propertyType, setPropertyType] = useState<
    PropertyTypeChoice | undefined
  >(
    PROPERTY_TYPES.includes(initialType as (typeof PROPERTY_TYPES)[number])
      ? restorePropertyTypeChoice(
          initialType as (typeof PROPERTY_TYPES)[number],
          firstParam(params.apartmentSubtype),
          firstParam(params.floorUse) ?? firstParam(params.sector),
        )
      : firstParam(params.mode)
        ? undefined
        : restorePropertyTypeChoice(
            draft.propertyType,
            draft.apartmentSubtype,
            captureDetails.floorUse,
          ),
  );
  const rawSubtype = firstParam(params.apartmentSubtype);
  const apartmentSubtype: ApartmentSubtypeChoice | undefined =
    rawSubtype === "standard"
      ? "standard"
      : APARTMENT_SUBTYPES.includes(rawSubtype as ApartmentSubtype)
        ? (rawSubtype as ApartmentSubtype)
        : undefined;
  const rawMode = firstParam(params.mode);
  const mode: OfferMode | undefined =
    rawMode === "wanted"
      ? "wanted"
      : rawMode === "offered" || rawMode === undefined
        ? "offered"
        : undefined;
  const rawTransaction = firstParam(params.transaction);
  const transaction: Transaction | undefined =
    rawTransaction === "sale" || rawTransaction === "rent"
      ? rawTransaction
      : rawTransaction === undefined && rawMode === undefined
        ? draft.transaction
        : undefined;
  const seekerId = firstParam(params.seekerId);
  const linkPersonId = firstParam(params.linkPersonId);
  const sourceRole = firstParam(params.sourceRole);
  const [sector, setSector] = useState<PropertySectorFilter>(
    parsePropertySector(firstParam(params.sector)) !== "all"
      ? parsePropertySector(firstParam(params.sector))
      : rawMode === "wanted" && propertyType
        ? (getBuiltPropertySector(
            canonicalPropertyTypeChoice(propertyType).propertyType,
            canonicalPropertyTypeChoice(propertyType).floorUse ??
              firstParam(params.propertyUse),
          ) ?? "all")
        : "all",
  );
  const [selectedPropertyUse, setSelectedPropertyUse] = useState(
    parseFloorUse(firstParam(params.propertyUse)),
  );
  const propertyUse = sector === "all" ? selectedPropertyUse : sector;
  const otherUseRequired =
    mode === "offered" &&
    propertyType === "other_built_property" &&
    !propertyUse;
  const [floorConfirmation, setFloorConfirmation] =
    useState<FloorTransitionProposal | null>(null);
  const visibleTypes = getPropertyTypeChoices(sector, transaction);
  const selectedCanonical = propertyType
    ? canonicalPropertyTypeChoice(propertyType)
    : undefined;
  const isFloor = selectedCanonical?.propertyType === "floor";
  const floorUse = selectedCanonical?.floorUse;
  const chooseSector = (pressed: PropertySectorFilter) => {
    const next = togglePropertySector(sector, pressed);
    setSector(next);
    setSelectedPropertyUse(undefined);
    const keepType =
      propertyType && getPropertyTypeChoices(next).includes(propertyType);
    if (!keepType) setPropertyType(undefined);
    router.setParams({
      sector: next,
      floorUse: keepType ? selectedCanonical?.floorUse : undefined,
      propertyUse: undefined,
      ...(!keepType
        ? { propertyType: undefined, apartmentSubtype: undefined }
        : {}),
    });
  };
  const choosePropertyType = (nextType: PropertyTypeChoice) => {
    setPropertyType(nextType);
    const canonical = canonicalPropertyTypeChoice(nextType);
    router.setParams({
      ...canonical,
      floorUse: canonical.floorUse,
      apartmentSubtype: nextType === "duplex" ? "duplex" : undefined,
    });
  };

  const finishSelection = () => {
    if (
      (mode === "wanted" && sector === "all") ||
      otherUseRequired ||
      !propertyType ||
      !visibleTypes.includes(propertyType) ||
      !mode ||
      (isFloor && !floorUse) ||
      (rawTransaction !== undefined && !transaction)
    )
      return;
    const canonical = canonicalPropertyTypeChoice(propertyType);
    const selectedSubtype =
      propertyType === "duplex" ? "duplex" : apartmentSubtype;
    const target = getPropertyFormRoute({
      mode,
      ...(transaction ? { transaction } : {}),
      propertyType: canonical.propertyType,
      ...(selectedSubtype ? { apartmentSubtype: selectedSubtype } : {}),
      ...(isFloor && floorUse ? { floorUse } : {}),
      ...(seekerId ? { seekerId } : {}),
      ...(linkPersonId ? { linkPersonId } : {}),
      ...(sourceRole ? { sourceRole } : {}),
    });
    if (
      target.kind === "apartment-subtype" ||
      target.kind === "studio" ||
      target.kind === "wanted"
    ) {
      router.push({
        pathname: target.pathname,
        params: {
          ...target.params,
          ...(propertyType === "other_built_property" && propertyUse
            ? { propertyUse }
            : {}),
        },
      } as never);
      return;
    }

    if (
      !updateDraft({
        propertyType: canonical.propertyType,
        apartmentSubtype:
          canonical.propertyType === "apartment"
            ? selectedSubtype === "standard"
              ? "standard_apartment"
              : selectedSubtype
            : undefined,
        ...(transaction ? { transaction } : {}),
      })
    )
      return;
    if (
      target.kind === "floor" &&
      draft.propertyType !== canonical.propertyType
    ) {
      replaceCaptureDetails({
        ...(floorUse ? { floorUse } : {}),
        ...(captureDetails.areaSquareMeters !== undefined
          ? { areaSquareMeters: captureDetails.areaSquareMeters }
          : {}),
        ...(captureDetails.areaUnit
          ? { areaUnit: captureDetails.areaUnit }
          : {}),
        ...(captureDetails.nearbyServices
          ? { nearbyServices: captureDetails.nearbyServices }
          : {}),
        ...(captureDetails.manualLocationText
          ? { manualLocationText: captureDetails.manualLocationText }
          : {}),
        ...(captureDetails.mapsLink
          ? { mapsLink: captureDetails.mapsLink }
          : {}),
        ...(captureDetails.coordinates
          ? { coordinates: captureDetails.coordinates }
          : {}),
        ...(captureDetails.attachments
          ? { attachments: captureDetails.attachments }
          : {}),
      });
    }
    if (
      mode === "offered" &&
      propertyType === "other_built_property" &&
      propertyUse &&
      !updateCaptureDetails({ propertyUse })
    )
      return;
    if (
      propertyType === "duplex" &&
      !updateCaptureDetails({ apartmentSubtype: "duplex" })
    )
      return;
    if (
      target.kind === "floor" &&
      floorUse &&
      !updateCaptureDetails({ floorUse })
    )
      return;
    router.push({
      pathname: target.pathname,
      params: target.params,
    } as never);
  };

  const handleNext = () => {
    if (
      mode === "offered" &&
      isFloor &&
      floorUse &&
      draft.propertyType === "floor"
    ) {
      const proposal = createFloorTransitionProposal(
        `property-sector:${draft.propertyCoreId ?? "new"}`,
        captureDetails,
        floorUse,
      );
      if (proposal?.affected.length) {
        setFloorConfirmation(proposal);
        return;
      }
    }
    finishSelection();
  };

  useVoiceCaptureScreen({
    key: "capture-property-type",
    prompt:
      "قل سكني أو تجاري، ثم اسم النوع مثل شقة، ثم التالي. التجربة تكمل إدخال بيانات الشقة العادية؛ بقية النماذج متاحة يدويًا.",
    actions: floorConfirmation
      ? []
      : [
          ...(["residential", "commercial"] as const).map((group) => ({
            phrases: group === "residential" ? ["سكني"] : ["تجاري"],
            run: () => {
              if (sector !== group) chooseSector(group);
              return "اختر اسم نوع العقار، مثل شقة. ثم قل التالي.";
            },
          })),
          ...(sector === "all"
            ? []
            : getPropertyTypeChoices(sector, transaction).map((type) => ({
                phrases: [
                  getPropertyTypeChoiceLabel(
                    type,
                    "ar",
                    t(
                      `propertyType.${canonicalPropertyTypeChoice(type).propertyType}` as keyof Translations,
                    ),
                  ),
                ],
                run: () => {
                  setSelectedPropertyUse(sector);
                  choosePropertyType(type);
                  router.setParams({ sector, propertyUse: sector });
                  return "تم اختيار نوع العقار. قل التالي.";
                },
              }))),
          {
            phrases: ["التالي", "متابعة"],
            run: () => {
              if (
                !propertyType ||
                !visibleTypes.includes(propertyType) ||
                !mode ||
                otherUseRequired ||
                (isFloor && !floorUse) ||
                (mode === "wanted" && sector === "all")
              )
                return "أكمل فئة العقار ونوعه أولًا.";
              handleNext();
              return "تابع اختيار النوع الفرعي من الصفحة الحالية.";
            },
          },
        ],
  });

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <CaptureHeader step={2} totalSteps={4} />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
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
          {t("propertyType.title")}
        </Text>
        <View style={{ gap: 12 }}>
          {mode === "wanted" && (
            <>
              <View
                style={{
                  direction: "ltr",
                  flexDirection: isRTL ? "row-reverse" : "row",
                  gap: theme.space.sm,
                }}
              >
                {(["residential", "commercial"] as const).map((group) => (
                  <TouchableOpacity
                    key={group}
                    accessibilityRole="button"
                    accessibilityState={{ selected: sector === group }}
                    testID={`request-sector-${group}`}
                    onPress={() => chooseSector(group)}
                    style={{
                      flex: 1,
                      minHeight: theme.size.touch,
                      justifyContent: "center",
                      alignItems: "center",
                      borderRadius: theme.radius.control,
                      backgroundColor:
                        sector === group
                          ? theme.color.primary
                          : theme.color.primarySoft,
                    }}
                  >
                    <Text
                      style={[
                        pilot2Typography(fonts).label,
                        {
                          color:
                            sector === group
                              ? theme.color.onPrimary
                              : theme.color.text,
                        },
                      ]}
                    >
                      {group === "residential"
                        ? language === "ar"
                          ? "سكني"
                          : "Residential"
                        : language === "ar"
                          ? "تجاري"
                          : "Commercial"}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              {sector === "all" ? (
                <Text
                  style={{
                    color: theme.color.muted,
                    fontFamily: fonts.regular,
                    textAlign: isRTL ? "right" : "left",
                  }}
                >
                  {language === "ar"
                    ? "اختر سكني أو تجاري لعرض أنواع العقارات."
                    : "Choose Residential or Commercial to see property types."}
                </Text>
              ) : (
                <CompactDropdown
                  label={language === "ar" ? "نوع العقار" : "Property type"}
                  testID="request-property-type"
                  options={getPropertyTypeChoices(sector, transaction).map(
                    (type) => ({
                      value: type,
                      testID: `select-type-${type}`,
                      label: getPropertyTypeChoiceLabel(
                        type,
                        language,
                        t(
                          `propertyType.${canonicalPropertyTypeChoice(type).propertyType}` as keyof Translations,
                        ),
                      ),
                      selected: propertyType === type,
                    }),
                  )}
                  onSelect={(value) => {
                    setSelectedPropertyUse(sector);
                    choosePropertyType(value as PropertyTypeChoice);
                    router.setParams({ sector, propertyUse: sector });
                  }}
                />
              )}
            </>
          )}
          {mode !== "wanted" &&
            (["residential", "commercial"] as const).map((group) => (
              <CompactDropdown
                key={group}
                label={
                  group === "residential"
                    ? language === "ar"
                      ? "سكني"
                      : "Residential"
                    : language === "ar"
                      ? "تجاري"
                      : "Commercial"
                }
                testID={`property-type-${group}`}
                options={getPropertyTypeChoices(group, transaction).map(
                  (type) => ({
                    value: type,
                    testID: `select-type-${type}`,
                    label: getPropertyTypeChoiceLabel(
                      type,
                      language,
                      t(
                        `propertyType.${canonicalPropertyTypeChoice(type).propertyType}` as keyof Translations,
                      ),
                    ),
                    selected:
                      propertyType === type &&
                      (sector === group ||
                        (sector === "all" && type !== "other_built_property")),
                  }),
                )}
                onSelect={(value) => {
                  setSector(group);
                  setSelectedPropertyUse(group);
                  choosePropertyType(value as PropertyTypeChoice);
                  router.setParams({ sector: group, propertyUse: group });
                }}
              />
            ))}
        </View>
        {mode === "offered" &&
        propertyType === "other_built_property" &&
        sector === "all" ? (
          <View
            testID="property-other-use-selection"
            style={styles.floorChoices}
          >
            <Text
              style={{ color: colors.foreground, fontFamily: fonts.semiBold }}
            >
              {language === "ar" ? "استخدام العقار" : "Property use"}
            </Text>
            <ChoiceGrid>
              {(["residential", "commercial"] as const).map((value) => (
                <SelectCard
                  key={value}
                  title={
                    value === "residential"
                      ? language === "ar"
                        ? "سكني"
                        : "Residential"
                      : language === "ar"
                        ? "تجاري"
                        : "Commercial"
                  }
                  selected={selectedPropertyUse === value}
                  testID={`select-other-use-${value}`}
                  onSelect={() => {
                    setSelectedPropertyUse(value);
                    router.setParams({ propertyUse: value });
                  }}
                />
              ))}
            </ChoiceGrid>
          </View>
        ) : null}
      </ScrollView>
      <Modal
        visible={floorConfirmation !== null}
        transparent
        onRequestClose={() => setFloorConfirmation(null)}
      >
        <View style={styles.backdrop}>
          <View style={[styles.confirmation, { backgroundColor: colors.card }]}>
            <Text style={{ color: colors.foreground }}>
              {t("transition.floor.message")}
            </Text>
            <Button
              title={language === "ar" ? "إلغاء" : "Cancel"}
              variant="outline"
              onPress={() => setFloorConfirmation(null)}
              testID="sector-floor-transition-cancel"
            />
            <Button
              title={language === "ar" ? "متابعة" : "Confirm"}
              onPress={() => {
                if (!floorConfirmation) return;
                const next = applyFloorTransition(
                  `property-sector:${draft.propertyCoreId ?? "new"}`,
                  getCurrentCaptureDetails(),
                  floorConfirmation,
                );
                setFloorConfirmation(null);
                if (!next) return;
                if (replaceCaptureDetails(next)) finishSelection();
              }}
              testID="sector-floor-transition-confirm"
            />
          </View>
        </View>
      </Modal>
      <View
        style={[
          styles.footer,
          {
            paddingBottom: Math.max(insets.bottom, 20),
            backgroundColor: colors.background,
            borderTopWidth: 1,
            borderTopColor: colors.border,
          },
        ]}
      >
        <Button
          title={t("capture.next")}
          onPress={handleNext}
          disabled={
            (mode === "wanted" && sector === "all") ||
            !propertyType ||
            !visibleTypes.includes(propertyType) ||
            (isFloor && !floorUse) ||
            !mode ||
            (rawTransaction !== undefined && !transaction) ||
            otherUseRequired
          }
          size="large"
          testID="btn-next"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sectors: { gap: 8, marginBottom: 20 },
  sector: {
    flex: 1,
    minWidth: 44,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  floorChoices: { marginTop: 12, gap: 8 },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "center",
    padding: 20,
  },
  confirmation: { borderRadius: 16, padding: 20, gap: 12 },
  container: { flex: 1 },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 40 },
  title: { fontSize: 28, marginBottom: 32 },
  footer: { paddingHorizontal: 20, paddingTop: 16 },
});
