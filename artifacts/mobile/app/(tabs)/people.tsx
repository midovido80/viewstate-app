import { Text } from "@/components/AppText";
import { useSyncedFocusEffect as useFocusEffect } from "@/hooks/useSyncedFocusEffect";
import { useUserData } from "@/contexts/UserDataContext";
import {
  RaisedFilterButton,
  useIntentFilterWidth,
} from "@/components/filters/RaisedFilterButton";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { PhoneNumberText } from "@/components/PhoneNumberText";
import { contactPhonePresentation } from "@/services/phoneEntry";
import { Feather } from "@expo/vector-icons";
import { useScreenInsets } from "@/hooks/useScreenInsets";
import { useColors } from "@/hooks/useColors";
import { useI18n, Translations } from "@/contexts/I18nContext";
import { readPropertySourceSnapshot, type Person } from "@/services/people";

import {
  formatPrice,
  formatRentalPrice,
  toEnglishDigits,
} from "@/constants/market";
import {
  filterPersonActivityLines,
  getPersonActivityMoreLabel,
  getPersonDirectIntentActivityLines,
  type PersonActivityLine,
} from "@/services/cardSummaryPresentation";

import { PrimaryTabHeader } from "@/components/PrimaryTabHeader";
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

const PEOPLE_FILTER_OPTIONS = [
  { key: "all" },
  { key: "offered", dimension: "directions", value: "offered" },
  { key: "wanted", dimension: "directions", value: "wanted" },
  { key: "sale", dimension: "transactions", value: "sale" },
  { key: "rent", dimension: "transactions", value: "rent" },
] as const;

export default function PeopleScreen() {
  const { store } = useUserData();
  const router = useRouter();
  const { contactsSaved } = useLocalSearchParams<{ contactsSaved?: string }>();
  const colors = useColors();
  const insets = useScreenInsets();
  const intentFilterWidth = useIntentFilterWidth();
  const { t, language, isRTL, fonts } = useI18n();
  const [people, setPeople] = useState<Person[]>([]);
  const [activityByPerson, setActivityByPerson] = useState<
    Map<string, PersonActivityLine[]>
  >(new Map());
  const [totalPeople, setTotalPeople] = useState(0);
  const [loading, setLoading] = useState(true);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filter, setFilter] = useState<ComposableRecordFilter>(
    EMPTY_COMPOSABLE_RECORD_FILTER,
  );
  const [sector, setSector] = useState<PropertySectorFilter>("all");
  const hasActivePeopleFilters =
    hasActiveRecordFilters(filter) || sector !== "all";
  const [error, setError] = useState("");

  useEffect(() => {
    if (!contactsSaved) return;
    setFilter(EMPTY_COMPOSABLE_RECORD_FILTER);
    setSector("all");
  }, [contactsSaved]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      setError("");
      void Promise.all([
        store.getPeople(),
        store.getProperties(),
        store.getRequirements(),
        store.getPersonPropertyLinks(),
      ])
        .then(async ([all, properties, requirements, links]) => {
          const sourceReads = await readPropertySourceSnapshot(
            store,
            properties.map((property) => property.core.id),
          );
          if (sourceReads.some((read) => read.failed))
            throw new Error("UNREADABLE_PROPERTY_SOURCE_STORAGE");
          const sources = sourceReads.flatMap((read) =>
            read.source ? [read.source] : [],
          );
          const formatters = {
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
          const activity = new Map(
            all.map(
              (person) =>
                [
                  person.id,
                  getPersonDirectIntentActivityLines(
                    person.id,
                    properties,
                    requirements,
                    links,
                    sources,
                    formatters,
                  ),
                ] as const,
            ),
          );
          if (!active) return;
          setTotalPeople(all.length);
          setPeople(all);
          setActivityByPerson(activity);
          setLoading(false);
        })
        .catch(() => {
          if (active) {
            setError(t("people.load_failed"));
            setLoading(false);
          }
        });
      return () => {
        active = false;
      };
    }, [store, t, language]),
  );

  const visibleActivityByPerson = new Map(
    people.map(
      (person) =>
        [
          person.id,
          filterPersonActivityLines(
            activityByPerson.get(person.id) ?? [],
            filter,
            sector,
          ),
        ] as const,
    ),
  );
  const visiblePeople = people.filter(
    (person) =>
      !hasActivePeopleFilters ||
      (visibleActivityByPerson.get(person.id)?.length ?? 0) > 0,
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <PrimaryTabHeader
        title={t("people.title")}
        compactSearch
        action={
          <TouchableOpacity
            accessibilityRole="button"
            testID="people-add"
            onPress={() => router.push("/person/new")}
            style={{
              minHeight: 44,
              flexDirection: isRTL ? "row-reverse" : "row",
              gap: 4,
              alignItems: "center",
            }}
          >
            <Feather name="plus" size={17} color={colors.primary} />
            <Text
              style={{
                color: colors.primary,
                fontFamily: fonts.semiBold,
                fontSize: 13,
              }}
            >
              {t("people.add")}
            </Text>
          </TouchableOpacity>
        }
      />
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityState={{ expanded: filtersOpen }}
        testID="people-toggle-filters"
        onPress={() => setFiltersOpen((open) => !open)}
        style={{
          minHeight: 44,
          paddingHorizontal: 18,
          flexDirection: isRTL ? "row-reverse" : "row",
          alignItems: "center",
          gap: 7,
        }}
      >
        <Feather name="sliders" size={16} color={colors.primary} />
        <Text
          style={{
            color: colors.primary,
            fontFamily: fonts.medium,
            fontSize: 13,
          }}
        >
          {hasActivePeopleFilters
            ? isRTL
              ? "فلاتر مفعّلة"
              : "Filters applied"
            : isRTL
              ? "الفلاتر"
              : "Filters"}
        </Text>
        <Feather
          name={filtersOpen ? "chevron-up" : "chevron-down"}
          size={15}
          color={colors.primary}
        />
      </TouchableOpacity>
      {filtersOpen && (
        <>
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
            testID="people-composable-filters"
          >
            {PEOPLE_FILTER_OPTIONS.map((option) => {
              const selected =
                option.key === "all"
                  ? !hasActivePeopleFilters
                  : option.dimension === "directions"
                    ? filter.directions.includes(option.value)
                    : filter.transactions.includes(option.value);
              return (
                <RaisedFilterButton
                  key={option.key}
                  onPress={() => {
                    if (option.key === "all") {
                      setFilter(EMPTY_COMPOSABLE_RECORD_FILTER);
                      setSector("all");
                    } else {
                      setFilter((current) =>
                        toggleRecordFilter(
                          current,
                          option.dimension,
                          option.value,
                        ),
                      );
                    }
                  }}
                  selected={selected}
                  style={{ width: intentFilterWidth }}
                  testID={`people-filter-${option.key}`}
                  accessibilityRole={
                    option.key === "all" ? "button" : "checkbox"
                  }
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
                          filter,
                          language,
                        )
                      : t(
                          `properties.filter.${option.key}` as keyof Translations,
                        )}
                  </Text>
                </RaisedFilterButton>
              );
            })}
          </ScrollView>
          <View
            style={[
              styles.sectorFilters,
              { flexDirection: "row", direction: isRTL ? "rtl" : "ltr" },
            ]}
            testID="people-sector-filters"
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
                  testID={`people-filter-${value}`}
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
        </>
      )}
      {error ? (
        <Text
          style={[styles.error, { color: colors.destructive }]}
          testID="people-error"
        >
          {error}
        </Text>
      ) : null}
      {contactsSaved && (
        <View
          accessibilityLiveRegion="polite"
          style={{
            marginHorizontal: 18,
            marginBottom: 8,
            padding: 10,
            gap: 8,
            borderRadius: 10,
            backgroundColor: colors.secondary,
            flexDirection: isRTL ? "row-reverse" : "row",
            alignItems: "center",
          }}
        >
          <Feather name="check-circle" size={18} color={colors.foreground} />
          <Text
            style={{
              flex: 1,
              color: colors.foreground,
              fontFamily: fonts.medium,
              textAlign: isRTL ? "right" : "left",
              writingDirection: isRTL ? "rtl" : "ltr",
            }}
          >
            {language === "ar"
              ? contactsSaved === "1"
                ? "تم حفظ جهة الاتصال"
                : "تم حفظ جهات الاتصال"
              : contactsSaved === "1"
                ? "Contact saved"
                : "Contacts saved"}
          </Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={t("capture.cancel")}
            onPress={() => router.setParams({ contactsSaved: undefined })}
            style={{
              minWidth: 44,
              minHeight: 44,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Feather name="x" size={18} color={colors.foreground} />
          </TouchableOpacity>
        </View>
      )}
      <FlatList
        data={visiblePeople}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.list,
          { paddingBottom: insets.bottom + 16 },
        ]}
        ListEmptyComponent={
          error ? null : loading ? (
            <ActivityIndicator
              style={styles.empty}
              color={colors.primary}
              testID="people-loading"
            />
          ) : (
            <Text
              style={[
                styles.empty,
                { color: colors.mutedForeground, fontFamily: fonts.medium },
              ]}
              testID={
                totalPeople === 0 ? "people-empty" : "people-no-filter-results"
              }
            >
              {totalPeople === 0
                ? t("people.empty")
                : hasActivePeopleFilters
                  ? t("people.no_filtered_results")
                  : t("people.empty")}
            </Text>
          )
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            onPress={() =>
              router.push(`/person/${encodeURIComponent(item.id)}` as never)
            }
            style={[
              styles.card,
              {
                direction: "ltr",
                backgroundColor: colors.card,
                borderColor: colors.primary,
                borderRadius: colors.cardRadius,
              },
            ]}
            testID={`person-card-${item.id}`}
            accessibilityRole="button"
            accessibilityLabel={`${item.name}, ${contactPhonePresentation(item.displayPhone, item.normalizedPhone)}`}
          >
            <Text
              style={[
                styles.name,
                {
                  color: colors.foreground,
                  fontFamily: fonts.semiBold,
                  textAlign: isRTL ? "right" : "left",
                  writingDirection: isRTL ? "rtl" : "ltr",
                },
              ]}
            >
              {item.name}
            </Text>
            <PhoneNumberText
              style={{
                color: colors.mutedForeground,
                fontFamily: fonts.regular,
                textAlign: isRTL ? "right" : "left",
                writingDirection: isRTL ? "rtl" : "ltr",
              }}
            >
              {contactPhonePresentation(
                item.displayPhone,
                item.normalizedPhone,
              )}
            </PhoneNumberText>
            <Text
              style={[
                styles.classes,
                {
                  color: colors.primary,
                  fontFamily: fonts.medium,
                  textAlign: isRTL ? "right" : "left",
                  writingDirection: isRTL ? "rtl" : "ltr",
                },
              ]}
            >
              {item.classifications
                .map((value) =>
                  t(`people.classification.${value}` as keyof Translations),
                )
                .join(" · ")}
            </Text>
            {(visibleActivityByPerson.get(item.id) ?? [])
              .slice(0, 2)
              .map((line) => (
                <TouchableOpacity
                  key={line.key}
                  onPress={(event) => {
                    event.stopPropagation();
                    router.push(line.href as never);
                  }}
                  testID={`person-activity-${line.key}`}
                  accessibilityRole="link"
                >
                  <Text
                    style={{
                      color: colors.foreground,
                      fontFamily: fonts.regular,
                      textAlign: isRTL ? "right" : "left",
                      writingDirection: isRTL ? "rtl" : "ltr",
                    }}
                  >
                    {line.label}
                  </Text>
                </TouchableOpacity>
              ))}
            {(visibleActivityByPerson.get(item.id)?.length ?? 0) > 2 ? (
              <Text
                style={{
                  color: colors.mutedForeground,
                  textAlign: isRTL ? "right" : "left",
                  writingDirection: isRTL ? "rtl" : "ltr",
                }}
              >
                {getPersonActivityMoreLabel(
                  visibleActivityByPerson.get(item.id)!.length - 2,
                  language,
                )}
              </Text>
            ) : null}
          </TouchableOpacity>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: { paddingHorizontal: 14, paddingTop: 4 },
  card: { padding: 12, borderWidth: 1, marginBottom: 8, gap: 4 },
  name: { fontSize: 16 },
  classes: { marginTop: 4, fontSize: 13 },
  empty: { textAlign: "center", paddingTop: 60 },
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
  error: { paddingHorizontal: 20 },
});
