import { PropertyFiltersSheet } from "@/components/next/PropertyFiltersSheet";
import { TextInput } from "@/components/FormField";
import { getAreaById } from "@/constants/kuwait-areas";
import {
  EMPTY_PROPERTY_INVENTORY_FILTERS,
  propertyMatchesInventoryFilters,
  type PropertyInventoryFilters,
} from "@/services/propertyInventoryFilters";
import { Text } from "@/components/AppText";
import { useRealAccount } from "@/contexts/RealAccountContext";
import { PropertyVisualCard } from "@/components/PropertyVisualSummary";
import { RecordDateFooter } from "@/components/RecordDateFooter";
import { PropertyCircleShare } from "@/components/PropertyCircleShare";
import type { Property } from "@workspace/property-domain";
import { matchingTarget } from "@/services/matchingScope";
import { useSyncedFocusEffect as useFocusEffect } from "@/hooks/useSyncedFocusEffect";
import { projectPropertyFacts } from "@/services/propertyFactProjection";
import { PropertySpecIcon } from "@/components/PropertySpecIcon";
import { PropertyCover } from "@/components/PropertyCover";
import { useUserData } from "@/contexts/UserDataContext";
import {
  RaisedFilterButton,
  useIntentFilterWidth,
} from "@/components/filters/RaisedFilterButton";
import { useState, useCallback, useRef, useEffect } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  View,
  FlatList,
  ScrollView,
  TouchableOpacity,
} from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import { useI18n, Translations } from "@/contexts/I18nContext";

import { AccountButton as Button } from "@/components/account/AccountButton";
import { useScreenInsets } from "@/hooks/useScreenInsets";
import { formatMatchingBudget } from "@/services/matchingPresentation";
import {
  formatPrice,
  formatRentalPrice,
  formatRentalCadence,
} from "@/constants/market";
import { WorkspaceHeader } from "@/components/next/WorkspaceHeader";
import {
  filterPropertyInventoryRows,
  type PropertyInventoryTab,
  getOfferedWantedHref,
  createOfferedWantedLoadCoordinator,
  loadOfferedWantedPresentation,
} from "@/services/offeredWantedPresentation";
import type { OfferedWantedRow } from "@/services/offeredWantedPresentation";
import type { OfferedWantedLoadResult } from "@/services/offeredWantedPresentation";
import {
  isOfferedStudio,
  isWantedStudio,
} from "@/services/propertyDetailPresentation";
import {
  getPropertyCardSummary,
  getRequirementCardSummary,
} from "@/services/cardSummaryPresentation";
import {
  projectRecordCardBadges,
  projectRecordIntent,
} from "@/services/recordIntentPresentation";
import {
  EMPTY_COMPOSABLE_RECORD_FILTER,
  hasActiveRecordFilters,
  getRecordTransactionFilterLabel,
  toggleRecordFilter,
  type ComposableRecordFilter,
} from "@/services/composableRecordFilters";

import {
  togglePropertySector,
  type PropertySectorFilter,
} from "@/services/propertySectorSelection";

const PROPERTY_FILTER_OPTIONS = [
  { key: "all" },
  { key: "sale", dimension: "transactions", value: "sale" },
  { key: "rent", dimension: "transactions", value: "rent" },
] as const;

export default function PropertiesScreen() {
  const { store } = useUserData();
  const account = useRealAccount();
  const router = useRouter();
  const { highlight, tab: requestedTab } = useLocalSearchParams<{
    tab?: string | string[];
    highlight?: string | string[];
  }>();
  const highlightedId = Array.isArray(highlight) ? highlight[0] : highlight;
  const listRef = useRef<FlatList<OfferedWantedRow> | null>(null);
  const colors = useColors();
  const { t, isRTL, language, fonts } = useI18n();
  const insets = useScreenInsets();
  const intentFilterWidth = useIntentFilterWidth();
  const loadCoordinatorRef = useRef(createOfferedWantedLoadCoordinator());

  const [loadResult, setLoadResult] = useState<OfferedWantedLoadResult | null>(
    null,
  );
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [extraFilters, setExtraFilters] = useState<PropertyInventoryFilters>(
    EMPTY_PROPERTY_INVENTORY_FILTERS,
  );
  const [sharingProperty, setSharingProperty] = useState<Property | null>(null);
  const [inventoryTab, setInventoryTab] =
    useState<PropertyInventoryTab>("properties");
  useEffect(() => {
    const tab = Array.isArray(requestedTab) ? requestedTab[0] : requestedTab;
    if (tab === "requests" || tab === "properties") {
      setInventoryTab(tab);
      router.setParams({ tab: undefined });
    }
  }, [requestedTab, router]);
  useEffect(() => {
    if (highlightedId) setInventoryTab("properties");
  }, [store, highlightedId]);
  const [filter, setFilter] = useState<ComposableRecordFilter>(
    EMPTY_COMPOSABLE_RECORD_FILTER,
  );
  const [sector, setSector] = useState<PropertySectorFilter>("all");
  const filterSnapshot = useRef({ filter, sector, extraFilters });
  const extraActive =
    inventoryTab === "properties" &&
    (extraFilters.areas.length > 0 ||
      extraFilters.minimumPrice !== undefined ||
      extraFilters.maximumPrice !== undefined ||
      extraFilters.bedrooms !== undefined ||
      extraFilters.bathrooms !== undefined);
  function closeFilters() {
    setFilter(filterSnapshot.current.filter);
    setSector(filterSnapshot.current.sector);
    setExtraFilters(filterSnapshot.current.extraFilters);
    setFiltersOpen(false);
  }

  const rows = loadResult?.rows ?? [];

  useEffect(() => {
    if (
      highlightedId &&
      rows.some((item) => item.kind === "offered" && item.id === highlightedId)
    ) {
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
    }
  }, [highlightedId, rows]);

  useFocusEffect(
    useCallback(() => {
      const requestSequence = loadCoordinatorRef.current.begin();
      setLoadResult(null);
      void loadOfferedWantedPresentation(store).then((result) => {
        if (loadCoordinatorRef.current.isCurrent(requestSequence))
          setLoadResult(result);
      });
      return () => {
        loadCoordinatorRef.current.invalidate(requestSequence);
      };
    }, [store, highlightedId]),
  );

  const transactionFilter = {
    ...filter,
    directions: [
      inventoryTab === "properties"
        ? ("offered" as const)
        : ("wanted" as const),
    ],
  };
  const inventoryRows = rows.filter(
    (row) =>
      row.kind === (inventoryTab === "properties" ? "offered" : "wanted"),
  );
  const visibleRows = filterPropertyInventoryRows(
    rows,
    inventoryTab,
    filter,
    query,
    sector,
  ).filter(
    (row) =>
      row.kind !== "offered" ||
      propertyMatchesInventoryFilters(row.property, extraFilters),
  );
  const availableAreas = [
    ...new Set(
      rows
        .filter((row) => row.kind === "offered")
        .map((row) => row.property.core.locationArea.id),
    ),
  ].map((id) => {
    const area = getAreaById(id);
    return { id, label: area ? (language === "ar" ? area.ar : area.en) : id };
  });
  const prioritizedRows = highlightedId
    ? [
        ...visibleRows.filter(
          (row) => row.kind === "offered" && row.id === highlightedId,
        ),
        ...visibleRows.filter(
          (row) => row.kind !== "offered" || row.id !== highlightedId,
        ),
      ]
    : visibleRows;

  const renderItem = ({ item }: { item: OfferedWantedRow }) => {
    const property = item.kind === "offered" ? item.property : null;
    const requirement = item.kind === "wanted" ? item.requirement : null;
    const isHighlighted = item.kind === "offered" && item.id === highlightedId;
    const type = property?.core.propertyType ?? requirement?.propertyType;
    const isStudio = property
      ? isOfferedStudio(property)
      : requirement
        ? isWantedStudio(requirement)
        : false;
    const transaction = item.transaction;
    const facts = property
      ? projectPropertyFacts(property).templateFacts
      : undefined;
    const cardFacts = facts
      ? [
          {
            key: "bedroomCount",
            icon: "bed-outline" as const,
            value: facts.bedroomCount,
          },
          {
            key: "bathroomCount",
            icon: "shower" as const,
            value: facts.bathroomCount,
          },
          {
            key: "areaSquareMeters",
            icon: "set-square" as const,
            value: facts.areaSquareMeters,
          },
        ].filter((f) => typeof f.value === "number" && Number.isFinite(f.value))
      : [];
    const summaryFormatters = {
      language,
      translate: (key: string) => t(key as keyof Translations),
      formatPrice: (amount: number, currencyCode: string) =>
        formatPrice(amount, currencyCode, language),
      formatRentalPrice: (
        amount: number,
        currencyCode: string,
        period?: string,
      ) =>
        formatRentalPrice(amount, currencyCode, period, language, (key) =>
          t(key as keyof Translations),
        ),
    };
    const summary = property
      ? getPropertyCardSummary(property, summaryFormatters)
      : requirement
        ? getRequirementCardSummary(requirement, summaryFormatters)
        : null;
    const areaLabel = summary?.areaLabel ?? "";
    const priceLabel = requirement
      ? formatMatchingBudget(requirement, language) +
        (requirement.purpose === "rent"
          ? " · " + formatRentalCadence(requirement.rentalPeriodId, t)
          : "")
      : (summary?.valueLabel ?? "");
    const typeLabel =
      summary?.typeLabel ??
      (type ? t(`propertyType.${type}` as keyof Translations) : "");
    const subtypeLabel =
      summary?.subtypeLabel ??
      (isStudio ? t("enrich.apartment_subtype.studio") : undefined);
    const intent = projectRecordIntent(item.kind, transaction, language);
    const badges = projectRecordCardBadges(intent, typeLabel, subtypeLabel);
    const personTargets =
      item.kind === "offered"
        ? (item.personTargets ?? (item.person ? [item.person] : []))
        : item.person
          ? [item.person]
          : [];

    return (
      <View
        style={[
          styles.card,
          {
            backgroundColor: colors.card,
            borderColor: isHighlighted ? colors.primary : colors.border,
            borderRadius: colors.cardRadius,
            padding: item.kind === "offered" ? 0 : 16,
          },
        ]}
      >
        {item.kind === "offered" ? (
          <PropertyVisualCard
            createdAt={item.createdAt}
            property={item.property}
            title={[typeLabel, subtypeLabel].filter(Boolean).join(" · ")}
            area={areaLabel}
            price={priceLabel}
            onPress={() =>
              router.push(getOfferedWantedHref(item.kind, item.id) as never)
            }
            onShareToCircles={() => setSharingProperty(item.property)}
            testID={`property-card-${item.id}`}
          />
        ) : (
          <TouchableOpacity
            onPress={() =>
              router.push(getOfferedWantedHref(item.kind, item.id) as any)
            }
            testID={`requirement-card-${item.id}`}
            accessibilityRole="button"
            accessibilityLabel={`${badges.map((badge) => badge.label).join(", ")}, ${areaLabel}`}
            style={{ flexDirection: "row", gap: 12, alignItems: "stretch" }}
          >
            {property && (
              <PropertyCover
                property={property}
                label={typeLabel}
                style={{ width: 102, minHeight: 146, borderRadius: 13 }}
              />
            )}
            <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
              {requirement && (
                <Text
                  style={{
                    color: colors.foreground,
                    fontFamily: fonts.bold,
                    fontSize: 17,
                    textAlign: isRTL ? "right" : "left",
                  }}
                >
                  {typeLabel} ·{" "}
                  {requirement.purpose === "rent"
                    ? isRTL
                      ? "للإيجار"
                      : "For rent"
                    : isRTL
                      ? "للشراء"
                      : "To buy"}
                  {areaLabel ? " · " + areaLabel : ""}
                </Text>
              )}
              <View
                style={[
                  styles.cardHeader,
                  { flexDirection: "row", direction: isRTL ? "rtl" : "ltr" },
                ]}
              >
                <View
                  style={{
                    flexDirection: "row",
                    direction: isRTL ? "rtl" : "ltr",
                    alignItems: "center",
                    gap: 5,
                    flexWrap: "wrap",
                    flex: 1,
                  }}
                  testID={`record-badges-${item.kind}-${item.id}`}
                >
                  {badges.map((badge) => (
                    <View
                      key={badge.key}
                      style={[
                        styles.badge,
                        { backgroundColor: colors.primary + "1A" },
                      ]}
                      testID={
                        badge.key === "intent"
                          ? `record-intent-badge-${item.kind}-${item.id}`
                          : badge.key === "type"
                            ? `record-type-badge-${item.kind}-${item.id}`
                            : isStudio
                              ? `studio-badge-${item.kind}-${item.id}`
                              : `record-subtype-badge-${item.kind}-${item.id}`
                      }
                    >
                      <Text
                        style={[
                          styles.badgeText,
                          { color: colors.primary, fontFamily: fonts.medium },
                        ]}
                      >
                        {badge.label}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>

              <View style={[styles.cardBody, { paddingTop: 4, gap: 5 }]}>
                <Text
                  style={[
                    styles.price,
                    {
                      color: colors.primary,
                      fontFamily: fonts.bold,
                      textAlign: isRTL ? "right" : "left",
                    },
                  ]}
                >
                  {priceLabel}
                </Text>
                {cardFacts.length > 0 && (
                  <View
                    style={{
                      flexDirection: "row",
                      gap: 10,
                      flexWrap: "wrap",
                      marginTop: 5,
                      direction: isRTL ? "rtl" : "ltr",
                    }}
                  >
                    {cardFacts.map((fact) => (
                      <View
                        key={fact.key}
                        accessibilityLabel={`${fact.key === "bedroomCount" ? (language === "ar" ? "غرف النوم" : "Bedrooms") : fact.key === "bathroomCount" ? (language === "ar" ? "الحمامات" : "Bathrooms") : language === "ar" ? "المساحة بالمتر المربع" : "Area in square meters"}: ${fact.value}`}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 3,
                        }}
                      >
                        <PropertySpecIcon
                          name={fact.icon}
                          size={16}
                          color={colors.mutedForeground}
                        />
                        <Text
                          style={{
                            color: colors.mutedForeground,
                            fontFamily: fonts.medium,
                            fontSize: 12,
                          }}
                        >
                          {String(fact.value)}
                          {fact.key === "areaSquareMeters"
                            ? language === "ar"
                              ? " م²"
                              : " m²"
                            : ""}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
                {summary?.studioAreaLabel ? (
                  <Text
                    testID={`studio-area-summary-${item.kind}-${item.id}`}
                    style={[
                      styles.location,
                      {
                        color: colors.mutedForeground,
                        fontFamily: fonts.regular,
                        textAlign: isRTL ? "right" : "left",
                      },
                    ]}
                  >
                    {summary.studioAreaLabel}
                  </Text>
                ) : null}
              </View>
            </View>
          </TouchableOpacity>
        )}
        {isHighlighted ? (
          <View
            testID={`property-just-saved-${item.id}`}
            style={{
              backgroundColor: colors.accent + "1A",
              borderRadius: 12,
              paddingHorizontal: 8,
              paddingVertical: 4,
            }}
          >
            <Text
              style={{
                color: colors.accent,
                fontFamily: fonts.medium,
                fontSize: 12,
              }}
            >
              {t("properties.just_saved")}
            </Text>
          </View>
        ) : null}
        {requirement && (
          <>
            <Text
              style={{
                color: colors.mutedForeground,
                fontFamily: fonts.regular,
                textAlign: isRTL ? "right" : "left",
                marginTop: 6,
              }}
            >
              {[
                requirement.bedroomsMinimum !== undefined
                  ? `${language === "ar" ? "غرف النوم" : "Bedrooms"} · ${requirement.bedroomsMinimum}${isRTL ? " فأكثر" : "+"}`
                  : "",
                requirement.bathroomsMinimum !== undefined
                  ? `${language === "ar" ? "الحمامات" : "Bathrooms"} · ${requirement.bathroomsMinimum}${isRTL ? " فأكثر" : "+"}`
                  : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            <Button
              title={language === "ar" ? "طابق" : "Match"}
              variant="outline"
              onPress={() =>
                router.push(
                  matchingTarget({
                    kind: "requirement",
                    id: requirement.id,
                  }) as never,
                )
              }
              testID={`request-match-${requirement.id}`}
            />
          </>
        )}
        {item.kind === "wanted" && !item.person ? (
          <TouchableOpacity
            onPress={() =>
              router.push(
                `/requirement/view/${encodeURIComponent(item.id)}?link=1` as never,
              )
            }
            accessibilityRole="button"
            accessibilityLabel={
              language === "ar" ? "ربط الطلب بشخص" : "Link request to a person"
            }
            style={[
              styles.personTarget,
              { alignSelf: isRTL ? "flex-end" : "flex-start" },
            ]}
            testID={`requirement-unassigned-${item.id}`}
          >
            <Feather
              name="user-plus"
              size={14}
              color={colors.mutedForeground}
            />
            <Text
              style={{
                color: colors.mutedForeground,
                fontFamily: fonts.medium,
                fontSize: 13,
              }}
            >
              {language === "ar" ? "غير مرتبط بشخص" : "Not linked to a Person"}
            </Text>
          </TouchableOpacity>
        ) : null}
        {personTargets.map((person, index) => (
          <TouchableOpacity
            key={person.id}
            onPress={(event) => {
              event.stopPropagation();
              router.push(`/person/${encodeURIComponent(person.id)}` as any);
            }}
            style={[
              styles.personTarget,
              { alignSelf: isRTL ? "flex-end" : "flex-start" },
            ]}
            testID={
              index === 0
                ? `person-target-${item.kind}-${item.id}`
                : `person-target-${item.kind}-${item.id}-${person.id}`
            }
            accessibilityRole="button"
            accessibilityLabel={`${t("properties.person_target")}: ${person.name}`}
          >
            <Feather name="user" size={14} color={colors.primary} />
            <Text
              style={{
                color: colors.primary,
                fontFamily: fonts.medium,
                fontSize: 13,
              }}
            >
              {person.name}
            </Text>
          </TouchableOpacity>
        ))}
        {item.kind === "wanted" && (
          <RecordDateFooter timestamp={item.createdAt} />
        )}
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {sharingProperty && (
        <PropertyCircleShare
          key={sharingProperty.core.id}
          property={sharingProperty}
          onClose={() => setSharingProperty(null)}
        />
      )}
      <WorkspaceHeader />
      <View
        style={{
          direction: "ltr",
          flexDirection: isRTL ? "row-reverse" : "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          paddingHorizontal: 18,
          paddingVertical: 4,
        }}
      >
        <Text
          accessibilityRole="header"
          style={{
            color: colors.foreground,
            fontFamily: fonts.bold,
            fontSize: 24,
            lineHeight: 36,
          }}
        >
          {language === "ar" ? "عقارات" : "Properties"}
        </Text>
        <TouchableOpacity
          accessibilityRole="button"
          testID="btn-capture"
          onPress={() =>
            router.push({
              pathname: "/capture/transaction",
              params: {
                mode: inventoryTab === "properties" ? "offered" : "wanted",
              },
            })
          }
          style={{
            minHeight: 44,
            flexDirection: isRTL ? "row-reverse" : "row",
            gap: 6,
            alignItems: "center",
            paddingHorizontal: 14,
            borderRadius: 12,
            backgroundColor: colors.primary,
          }}
        >
          <Feather name="plus" size={17} color={colors.primaryForeground} />
          <Text
            style={{
              color: colors.primaryForeground,
              fontFamily: fonts.semiBold,
              fontSize: 14,
            }}
          >
            {inventoryTab === "requests"
              ? isRTL
                ? "طلب"
                : "Request"
              : isRTL
                ? "عقار"
                : "Property"}
          </Text>
        </TouchableOpacity>
      </View>

      <View style={{ paddingHorizontal: 18, paddingBottom: 4 }}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          accessibilityLabel={
            language === "ar"
              ? "بحث في عقارات وطلبات"
              : "Search properties and requests"
          }
          placeholder={
            language === "ar"
              ? "ابحث عن عقار، منطقة أو مرجع…"
              : "Search property, area or reference…"
          }
          style={{
            minHeight: 48,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: 12,
            fontFamily: fonts.regular,
            color: colors.foreground,
            backgroundColor: colors.card,
          }}
        />
      </View>
      {loadResult ? (
        Object.entries(loadResult.errors).filter(([, failed]) => failed)
          .length > 0 ? (
          <View
            style={[
              styles.errorBanner,
              {
                backgroundColor: colors.destructive + "1A",
                borderColor: colors.destructive,
              },
            ]}
            testID="properties-load-warnings"
            accessibilityRole="alert"
          >
            {loadResult.errors.properties ? (
              <Text
                style={[
                  styles.errorText,
                  { color: colors.foreground, fontFamily: fonts.medium },
                ]}
              >
                {t("properties.load_failed")}
              </Text>
            ) : null}
            {loadResult.errors.requirements ? (
              <Text
                style={[
                  styles.errorText,
                  { color: colors.foreground, fontFamily: fonts.regular },
                ]}
              >
                {t("properties.requirements_unavailable")}
              </Text>
            ) : null}
            {loadResult.errors.people ? (
              <Text
                style={[
                  styles.errorText,
                  { color: colors.foreground, fontFamily: fonts.regular },
                ]}
              >
                {t("properties.people_unavailable")}
              </Text>
            ) : null}
            {loadResult.errors.sources ? (
              <Text
                style={[
                  styles.errorText,
                  { color: colors.foreground, fontFamily: fonts.regular },
                ]}
              >
                {t("properties.sources_unavailable")}
              </Text>
            ) : null}
            {loadResult.errors.links ? (
              <Text
                style={[
                  styles.errorText,
                  { color: colors.foreground, fontFamily: fonts.regular },
                ]}
              >
                {language === "ar"
                  ? "تعذر تحميل روابط الأشخاص بالعقارات."
                  : "Property links could not be loaded."}
              </Text>
            ) : null}
          </View>
        ) : null
      ) : null}

      <View
        accessibilityRole="tablist"
        style={[
          styles.sectorFilters,
          { direction: "ltr", flexDirection: isRTL ? "row-reverse" : "row" },
        ]}
        testID="property-inventory-tabs"
      >
        {(["properties", "requests"] as const).map((tab) => {
          const selected = tab === inventoryTab;
          return (
            <TouchableOpacity
              key={tab}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              testID={`inventory-tab-${tab}`}
              onPress={() => {
                setInventoryTab(tab);
                listRef.current?.scrollToOffset({ offset: 0, animated: false });
              }}
              style={{
                flex: 1,
                minHeight: 44,
                alignItems: "center",
                justifyContent: "center",
                borderBottomWidth: 2,
                borderBottomColor: selected ? colors.primary : colors.border,
              }}
            >
              <Text
                style={{
                  color: selected ? colors.primary : colors.mutedForeground,
                  fontFamily: selected ? fonts.bold : fonts.medium,
                }}
              >
                {tab === "properties"
                  ? language === "ar"
                    ? "عروض"
                    : "Offers"
                  : language === "ar"
                    ? "طلبات"
                    : "Requests"}
              </Text>
            </TouchableOpacity>
          );
        })}
        <TouchableOpacity
          accessibilityRole="button"
          testID="inventory-open-circle"
          accessibilityHint={
            account
              ? undefined
              : isRTL
                ? "يتطلب حساب Google"
                : "Requires a Google account"
          }
          onPress={() => router.push("/trust-circle" as never)}
          style={{
            flex: 1,
            minHeight: 44,
            alignItems: "center",
            justifyContent: "center",
            borderBottomWidth: 2,
            borderBottomColor: colors.border,
          }}
        >
          <Text style={{ color: colors.primary, fontFamily: fonts.medium }}>
            {language === "ar" ? "دائرة" : "Circle"}
          </Text>
        </TouchableOpacity>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{
          flexGrow: 0,
          flexShrink: 0,
          minHeight: 44,
          direction: isRTL ? "rtl" : "ltr",
        }}
        contentContainerStyle={[
          styles.filters,
          { flexDirection: "row", direction: isRTL ? "rtl" : "ltr" },
        ]}
        testID="properties-composable-filters"
      >
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={isRTL ? "تصفية العقارات" : "Filter properties"}
          accessibilityState={{ expanded: filtersOpen }}
          testID="properties-toggle-filters"
          onPress={() => {
            filterSnapshot.current = { filter, sector, extraFilters };
            setFiltersOpen(true);
          }}
          style={{
            minHeight: 44,
            width: 44,
            justifyContent: "center",
            flexDirection: isRTL ? "row-reverse" : "row",
            alignItems: "center",
            gap: 7,
          }}
        >
          <Feather name="sliders" size={16} color={colors.primary} />
        </TouchableOpacity>
        {PROPERTY_FILTER_OPTIONS.map((option) => {
          const selected =
            option.key === "all"
              ? !hasActiveRecordFilters(filter) &&
                sector === "all" &&
                !extraActive
              : filter.transactions.includes(option.value);
          return (
            <RaisedFilterButton
              key={option.key}
              onPress={() => {
                if (option.key === "all") {
                  setFilter(EMPTY_COMPOSABLE_RECORD_FILTER);
                  setSector("all");
                  setExtraFilters(EMPTY_PROPERTY_INVENTORY_FILTERS);
                } else {
                  setFilter((current) =>
                    toggleRecordFilter(current, option.dimension, option.value),
                  );
                }
              }}
              selected={selected}
              style={{ width: Math.max(64, intentFilterWidth + 12) }}
              testID={`properties-filter-${option.key}`}
              accessibilityRole={option.key === "all" ? "button" : "checkbox"}
              aria-checked={option.key === "all" ? undefined : selected}
            >
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.9}
                maxFontSizeMultiplier={1.3}
                style={{
                  color: selected ? colors.background : colors.foreground,
                  fontFamily: fonts.medium,
                  fontSize: 12,
                  lineHeight: 18,
                }}
              >
                {option.key === "sale" || option.key === "rent"
                  ? getRecordTransactionFilterLabel(
                      option.key,
                      transactionFilter,
                      language,
                    )
                  : t(`properties.filter.${option.key}` as keyof Translations)}
              </Text>
            </RaisedFilterButton>
          );
        })}
      </ScrollView>

      {filtersOpen && (
        <PropertyFiltersSheet
          value={extraFilters}
          areas={availableAreas}
          advanced={inventoryTab === "properties"}
          onClose={closeFilters}
          onApply={(value) => {
            setExtraFilters(value);
            setFiltersOpen(false);
          }}
          onClear={() => {
            setExtraFilters(EMPTY_PROPERTY_INVENTORY_FILTERS);
            setFilter(EMPTY_COMPOSABLE_RECORD_FILTER);
            setSector("all");
          }}
        >
          <View
            style={[
              styles.sectorFilters,
              { flexDirection: "row", direction: isRTL ? "rtl" : "ltr" },
            ]}
            testID="properties-sector-filters"
          >
            {(["residential", "commercial"] as const).map((value) => {
              const selected = sector === value;
              return (
                <RaisedFilterButton
                  key={value}
                  onPress={() =>
                    setSector((current) => togglePropertySector(current, value))
                  }
                  selected={selected}
                  style={styles.sectorChip}
                  testID={`properties-filter-${value}`}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  aria-checked={selected}
                >
                  <Text
                    numberOfLines={1}
                    maxFontSizeMultiplier={1.3}
                    style={{
                      color: selected
                        ? colors.primaryForeground
                        : colors.foreground,
                      fontFamily: fonts.medium,
                      fontSize: 13,
                      lineHeight: 18,
                    }}
                  >
                    {value === "residential"
                      ? language === "ar"
                        ? "سكني"
                        : "Residential"
                      : language === "ar"
                        ? "تجاري"
                        : "Commercial"}
                  </Text>
                </RaisedFilterButton>
              );
            })}
          </View>
        </PropertyFiltersSheet>
      )}

      <FlatList
        ref={listRef}
        data={prioritizedRows}
        keyExtractor={(item) => item.key}
        renderItem={renderItem}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: insets.bottom + 16 },
        ]}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            {loadResult === null ? (
              <ActivityIndicator color={colors.primary} />
            ) : loadResult.errors.properties ||
              loadResult.errors.requirements ||
              loadResult.errors.people ||
              loadResult.errors.sources ||
              loadResult.errors.links ? null : (
              <>
                <Feather
                  name="home"
                  size={48}
                  color={colors.mutedForeground}
                  style={{ marginBottom: 16 }}
                />
                <Text
                  style={[
                    styles.emptyText,
                    { color: colors.mutedForeground, fontFamily: fonts.medium },
                  ]}
                >
                  {inventoryTab === "requests"
                    ? language === "ar"
                      ? "لا توجد طلبات تطابق الفلاتر"
                      : "No client requests match these filters"
                    : t(
                        inventoryRows.length === 0
                          ? "properties.empty_all"
                          : "properties.no_matches",
                      )}
                </Text>
              </>
            )}
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  errorBanner: {
    marginHorizontal: 20,
    marginTop: 8,
    padding: 12,
    borderWidth: 1,
    borderRadius: 10,
    gap: 4,
  },
  errorText: {
    fontSize: 13,
  },
  filters: {
    paddingTop: 5,
    paddingHorizontal: 20,
    paddingBottom: 5,
    gap: 6,
    flexWrap: "nowrap",
  },
  sectorFilters: {
    paddingTop: 5,
    paddingHorizontal: 20,
    paddingBottom: 5,
    gap: 8,
  },
  sectorChip: {
    flex: 1,
    minHeight: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  listContent: {
    paddingHorizontal: 14,
    paddingTop: 4,
  },
  card: {
    borderWidth: 0,
    padding: 0,
    marginBottom: 12,
    shadowColor: "#172C4D",
    shadowOpacity: 0.04,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 3 },
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  badgeText: {
    fontSize: 12,
  },
  cardBody: {
    gap: 4,
  },
  personTarget: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 8,
  },
  price: {
    fontSize: 20,
  },
  location: {
    fontSize: 14,
  },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 64,
  },
  emptyText: {
    fontSize: 16,
  },
});
