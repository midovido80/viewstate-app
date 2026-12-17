import Animated from "react-native-reanimated";
import { useSettledResultsMotion } from "@/components/DiscoveryMotion";
import { PropertySearchControls } from "@/components/PropertySearchControls";
import { CirclePropertySearch } from "@/components/CirclePropertySearch";
import {
  emptyPropertyFilters,
  filterProperty,
} from "@/services/propertySearchFilters";
import { WorkspaceHeader } from "@/components/next/WorkspaceHeader";
import { SettingsNavigation } from "@/components/account/SettingsNavigation";
import { pilot2Theme as theme } from "@/constants/pilot2Theme";
import { PropertyCover } from "@/components/PropertyCover";
import { Text } from "@/components/AppText";
import { TextInput } from "@/components/FormField";
import { useUserData } from "@/contexts/UserDataContext";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useScreenInsets } from "@/hooks/useScreenInsets";
import type { Property, SeekerRequirement } from "@workspace/property-domain";
import { AccountButton as Button } from "@/components/account/AccountButton";
import { getAreaById } from "@/constants/kuwait-areas";
import { useI18n, type Translations } from "@/contexts/I18nContext";
import { useColors } from "@/hooks/useColors";
import {
  getSearchablePublicPropertyDescription,
  createGlobalSearch,
  type GlobalSearchData,
  type SearchMatchReason,
} from "@/services/globalSearch";
import { readPropertySourceSnapshot, type Person } from "@/services/people";

import {
  getWantedApartmentSubtypeLabel,
  isOfferedStudio,
} from "@/services/propertyDetailPresentation";
import { flexibleSearchTerms } from "@/services/flexibleSearch";
import {
  projectPropertyIntent,
  projectRequirementIntent,
} from "@/services/recordIntentPresentation";

import { assistantRepository } from "@/services/dailyAssistantDevice";
import { searchAssistantFollowups } from "@/services/assistantHome";
import { ASSISTANT_COPY } from "@/services/dailyAssistantCopy";
import type { Followup } from "@/services/dailyAssistant";
import { getPropertyCardSummary } from "@/services/cardSummaryPresentation";
import { formatPrice, formatRentalPrice } from "@/constants/market";

type SearchState =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly data: GlobalSearchData }
  | { readonly status: "error" };

interface ResultCardProps {
  readonly property?: Property;
  readonly kind?: string;
  readonly icon: keyof typeof Feather.glyphMap;
  readonly title: string;
  readonly subtitle: string;
  readonly testID: string;
  readonly onPress: () => void;
}

function ResultCard({
  property,
  kind,
  icon,
  title,
  subtitle,
  testID,
  onPress,
}: ResultCardProps) {
  const colors = {
    ...useColors(),
    background: theme.color.background,
    card: theme.color.surface,
    foreground: theme.color.text,
    mutedForeground: theme.color.muted,
    primary: theme.color.primary,
    border: theme.color.border,
    inputRadius: theme.radius.control,
    cardRadius: theme.radius.control,
  };
  const { isRTL, fonts } = useI18n();
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${subtitle}`}
      testID={testID}
      style={[
        styles.card,
        {
          backgroundColor: colors.card,
          borderColor: colors.border,
          borderRadius: colors.cardRadius,
          flexDirection: isRTL ? "row-reverse" : "row",
        },
      ]}
    >
      {property?.attachments?.some((item) => item.kind === "image") ? (
        <PropertyCover
          property={property}
          style={{ width: 72, height: 88, borderRadius: 12 }}
        />
      ) : (
        <View
          style={[styles.cardIcon, { backgroundColor: `${colors.primary}12` }]}
        >
          <Feather name={icon} size={20} color={colors.primary} />
        </View>
      )}
      <View style={styles.cardCopy}>
        {!!kind && (
          <Text
            style={{
              fontFamily: fonts.medium,
              fontSize: 12,
              color: theme.color.primary,
              textAlign: isRTL ? "right" : "left",
            }}
          >
            {kind}
          </Text>
        )}
        <Text
          style={[
            styles.cardTitle,
            {
              color: colors.foreground,
              fontFamily: fonts.semiBold,
              textAlign: isRTL ? "right" : "left",
            },
          ]}
        >
          {title.replace(" · ", "\n")}
        </Text>
        <Text
          style={[
            styles.cardSubtitle,
            {
              color: colors.mutedForeground,
              fontFamily: fonts.regular,
              textAlign: isRTL ? "right" : "left",
            },
          ]}
        >
          {subtitle}
        </Text>
      </View>
      <Feather
        name={isRTL ? "chevron-left" : "chevron-right"}
        size={20}
        color={colors.mutedForeground}
      />
    </TouchableOpacity>
  );
}

function propertyAreaLabel(
  property: Property,
  language: "en" | "ar",
  t: (key: keyof Translations) => string,
) {
  const area = getAreaById(property.core.locationArea.id);
  return area
    ? language === "ar"
      ? area.ar
      : area.en
    : t("search.area_unknown");
}

function requirementSubtitle(
  requirement: SeekerRequirement,
  language: "en" | "ar",
  t: (key: keyof Translations) => string,
) {
  const areaLabels = requirement.preferredAreaIds.map((areaId) => {
    const area = getAreaById(areaId);
    return area
      ? language === "ar"
        ? area.ar
        : area.en
      : t("search.area_unknown");
  });
  return [
    projectRequirementIntent(requirement, language).label,
    t(`propertyType.${requirement.propertyType}` as keyof Translations),
    getWantedApartmentSubtypeLabel(requirement, language),
    ...areaLabels,
  ]
    .filter(Boolean)
    .join("\n");
}

function matchReasonLabel(
  reason: SearchMatchReason,
  t: (key: keyof Translations) => string,
): string {
  return `${t(`search.match.${reason.kind}` as keyof Translations)} · ${t(`search.match.${reason.field}` as keyof Translations)}`;
}

function propertyTitle(
  property: Property,
  language: "en" | "ar",
  t: (key: keyof Translations) => string,
) {
  return [
    projectPropertyIntent(property, language).label,
    t(`propertyType.${property.core.propertyType}` as keyof Translations),
    ...(isOfferedStudio(property)
      ? [t("enrich.apartment_subtype.studio")]
      : []),
    propertyAreaLabel(property, language, t),
  ].join(" · ");
}

function propertySubtitle(
  property: Property,
  reason: SearchMatchReason,
  t: (key: keyof Translations) => string,
) {
  return [
    getSearchablePublicPropertyDescription(property).trim(),
    matchReasonLabel(reason, t),
  ]
    .filter(Boolean)
    .join("\n");
}

export default function GlobalSearchScreen() {
  const { store, assistantRepository } = useUserData();
  const router = useRouter();
  const insets = useScreenInsets();
  const colors = {
    ...useColors(),
    background: theme.color.background,
    card: theme.color.surface,
    foreground: theme.color.text,
    mutedForeground: theme.color.muted,
    primary: theme.color.primary,
    border: theme.color.border,
    inputRadius: theme.radius.control,
    cardRadius: theme.radius.control,
  };
  const { t, isRTL, fonts, language } = useI18n();
  const [query, setQuery] = useState("");
  const [source, setSource] = useState<"mine" | "circle">("mine");
  const [filters, setFilters] = useState(emptyPropertyFilters);
  const filtered = Boolean(
    filters.area.trim() || filters.minimum.trim() || filters.maximum.trim(),
  );
  const [scope, setScope] = useState<
    "all" | "properties" | "people" | "requirements" | "followups"
  >("all");
  const visible = (kind: typeof scope) => scope === "all" || scope === kind;
  const [state, setState] = useState<SearchState>({ status: "loading" });
  const [notice, setNotice] = useState("");
  const [followups, setFollowups] = useState<Followup[]>([]);
  const [followupsUnavailable, setFollowupsUnavailable] = useState(false);
  const loadGenerationRef = useRef(0);

  const loadRecords = useCallback(async () => {
    const generation = ++loadGenerationRef.current;
    setState({ status: "loading" });
    try {
      const [people, properties, requirements] = await Promise.all([
        store.getPeople(),
        store.getProperties(),
        store.getRequirements(),
      ]);
      const [linksRead, sourceReads] = await Promise.all([
        store.getPersonPropertyLinks().then(
          (links) => ({ links, failed: false }),
          () => ({ links: [] as const, failed: true }),
        ),
        readPropertySourceSnapshot(
          store,
          properties.map((property) => property.core.id),
        ),
      ]);
      const peopleById = new Map(people.map((person) => [person.id, person]));
      const linkedPersonIdsByProperty = new Map<string, string[]>();
      for (const link of linksRead.links) {
        const ids = linkedPersonIdsByProperty.get(link.propertyCoreId) ?? [];
        ids.push(link.personId);
        linkedPersonIdsByProperty.set(link.propertyCoreId, ids);
      }
      for (const { source } of sourceReads) {
        if (!source) continue;
        const ids = linkedPersonIdsByProperty.get(source.propertyCoreId) ?? [];
        ids.push(source.personId);
        linkedPersonIdsByProperty.set(source.propertyCoreId, ids);
      }
      const linkedPeopleByProperty = new Map<string, readonly Person[]>(
        [...linkedPersonIdsByProperty].map(([propertyId, ids]) => [
          propertyId,
          [...new Set(ids)].flatMap((personId) => {
            const linkedPerson = peopleById.get(personId);
            return linkedPerson ? [linkedPerson] : [];
          }),
        ]),
      );
      const linkedPersonMissing = [...linkedPersonIdsByProperty.values()].some(
        (ids) => ids.some((personId) => !peopleById.has(personId)),
      );
      if (loadGenerationRef.current === generation) {
        setState({
          status: "ready",
          data: {
            people,
            properties,
            requirements,
            linkedPeopleByProperty,
            linkedPeopleUnavailable:
              linksRead.failed ||
              sourceReads.some((read) => read.failed) ||
              linkedPersonMissing,
          },
        });
      }
    } catch {
      if (loadGenerationRef.current === generation)
        setState({ status: "error" });
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setFollowups([]);
      setFollowupsUnavailable(false);
      void assistantRepository
        .load()
        .then((value) => {
          if (active) setFollowups(value.tasks);
        })
        .catch(() => {
          if (active) setFollowupsUnavailable(true);
        });
      void loadRecords();
      return () => {
        active = false;
        loadGenerationRef.current += 1;
      };
    }, [loadRecords]),
  );

  const search = useMemo(
    () => (state.status === "ready" ? createGlobalSearch(state.data) : null),
    [state],
  );
  const results = useMemo(() => {
    if (!search) return null;
    const found = search(query);
    const properties =
      !query.trim() && filtered && state.status === "ready"
        ? state.data.properties
        : found.properties;
    return {
      ...found,
      properties: properties.filter((p) =>
        filterProperty(p, { ...filters, publisher: "" }),
      ),
    };
  }, [query, search, filters, filtered, state]);
  const taskResults = useMemo(
    () =>
      searchAssistantFollowups(
        followups,
        {
          people:
            state.status === "ready"
              ? state.data.people.map((p) => ({
                  id: p.id,
                  name: p.name,
                  client: false,
                }))
              : [],
          properties:
            state.status === "ready"
              ? state.data.properties.map((p) => {
                  const summary = getPropertyCardSummary(p, {
                    language,
                    translate: t,
                    formatPrice: (amount, currency) =>
                      formatPrice(amount, currency, language),
                    formatRentalPrice: (amount, currency, period) =>
                      formatRentalPrice(amount, currency, period, language, t),
                  });
                  return {
                    id: p.core.id,
                    title: [
                      summary.subtypeLabel || summary.typeLabel,
                      summary.areaLabel,
                    ]
                      .filter(Boolean)
                      .join(" · "),
                  };
                })
              : [],
        },
        query,
      ),
    [followups, state, query, language, t],
  );
  const hasQuery = flexibleSearchTerms(query).length > 0 || filtered;
  const hasRecords =
    !!state.status &&
    state.status === "ready" &&
    state.data.people.length +
      state.data.properties.length +
      state.data.requirements.length +
      followups.length >
      0;
  const resultCount = results
    ? (visible("people") ? results.people.length : 0) +
      (visible("properties") ? results.properties.length : 0) +
      (visible("requirements") ? results.requirements.length : 0) +
      (visible("followups") ? taskResults.length : 0)
    : 0;
  const hasResults = resultCount > 0;
  const resultsMotion = useSettledResultsMotion(
    JSON.stringify([
      source,
      scope,
      filters,
      results?.people.map((p) => p.id),
      results?.properties.map((p) => p.core.id),
      results?.requirements.map((r) => r.requirement.id),
    ]),
    state.status === "ready",
  );

  const recordMissing = () => {
    setNotice(t("search.record_missing"));
    void loadRecords();
  };

  const openPerson = async (person: Person) => {
    setNotice("");
    try {
      if (!(await store.getPerson(person.id))) return recordMissing();
      router.push(`/person/${encodeURIComponent(person.id)}` as never);
    } catch {
      setState({ status: "error" });
    }
  };

  const openProperty = async (property: Property) => {
    setNotice("");
    try {
      if (!(await store.getProperty(property.core.id))) return recordMissing();
      router.push(`/property/${encodeURIComponent(property.core.id)}` as never);
    } catch {
      setState({ status: "error" });
    }
  };

  const openRequirement = async (
    requirement: SeekerRequirement,
    seeker: Person | undefined,
  ) => {
    setNotice("");
    try {
      if (
        !seeker ||
        !(await store.getRequirement(requirement.id)) ||
        !(await store.getPerson(seeker.id))
      ) {
        return recordMissing();
      }
      router.push({
        pathname: "/requirement/view/[requirementId]",
        params: { requirementId: requirement.id },
      } as never);
    } catch {
      setState({ status: "error" });
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <WorkspaceHeader
        onBack={() =>
          router.canGoBack() ? router.back() : router.replace("/")
        }
      />
      <View
        style={{
          paddingHorizontal: 20,
          paddingTop: 8,
          paddingBottom: 20,
          gap: 4,
        }}
      >
        <Text
          accessibilityRole="header"
          style={{
            fontFamily: fonts.bold,
            fontSize: 24,
            lineHeight: 36,
            color: colors.foreground,
            textAlign: isRTL ? "right" : "left",
          }}
        >
          {language === "ar" ? "بحث موحّد" : "Unified search"}
        </Text>
        <Text
          style={{
            fontFamily: fonts.regular,
            fontSize: 14,
            color: colors.mutedForeground,
            textAlign: isRTL ? "right" : "left",
          }}
        >
          {language === "ar"
            ? "ابحث في عقاراتك والأشخاص والطلبات"
            : "Search your properties, people and requests"}
        </Text>
      </View>
      <View style={styles.searchWrap}>
        <Feather
          name="search"
          size={20}
          color={colors.mutedForeground}
          style={[styles.searchIcon, isRTL ? { right: 36 } : { left: 36 }]}
        />
        <TextInput
          value={query}
          onChangeText={(value) => {
            setQuery(value);
            setNotice("");
          }}
          placeholder={
            language === "ar"
              ? "ابحث باسم أو منطقة أو رقم"
              : "Search name, area or number"
          }
          placeholderTextColor={colors.mutedForeground}
          accessibilityLabel={
            language === "ar"
              ? "ابحث باسم أو منطقة أو رقم"
              : "Search name, area or number"
          }
          testID="global-search-input"
          returnKeyType="search"
          style={[
            styles.input,
            {
              color: colors.foreground,
              backgroundColor: colors.card,
              borderColor: colors.border,
              borderRadius: colors.inputRadius,
              fontFamily: fonts.regular,
              textAlign: isRTL ? "right" : "left",
            },
          ]}
        />
        {query.length ? (
          <TouchableOpacity
            onPress={() => setQuery("")}
            accessibilityRole="button"
            accessibilityLabel={t("matching.clear")}
            testID="global-search-clear"
            style={[styles.clearButton, isRTL ? { left: 32 } : { right: 32 }]}
          >
            <Feather name="x-circle" size={20} color={colors.mutedForeground} />
          </TouchableOpacity>
        ) : null}
      </View>

      <PropertySearchControls
        source={source}
        onSource={setSource}
        filters={filters}
        onFilters={setFilters}
      />
      {source === "mine" && (
        <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{
              flexDirection: isRTL ? "row-reverse" : "row",
              direction: "ltr",
              gap: 8,
              flexGrow: 1,
            }}
          >
            {(
              [
                ["all", "الكل", "All"],
                ["properties", "عقار", "Property"],
                ["people", "شخص", "Person"],
                ["requirements", "طلب", "Request"],
                ["followups", "متابعة", "Follow-up"],
              ] as const
            ).map(([key, ar, en]) => (
              <TouchableOpacity
                key={key}
                accessibilityRole="button"
                accessibilityState={{ selected: scope === key }}
                testID={"search-filter-" + key}
                onPress={() => setScope(key)}
                style={{
                  minHeight: 44,
                  minWidth: 64,
                  paddingHorizontal: 16,
                  justifyContent: "center",
                  alignItems: "center",
                  borderRadius: theme.radius.pill,
                  borderWidth: 1,
                  borderColor: scope === key ? colors.primary : colors.border,
                  backgroundColor: scope === key ? colors.primary : colors.card,
                }}
              >
                <Text
                  style={{
                    fontFamily: fonts.medium,
                    fontSize: 14,
                    color:
                      scope === key ? theme.color.onPrimary : colors.foreground,
                  }}
                >
                  {language === "ar" ? ar : en}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}
      {source === "mine" && hasQuery && state.status === "ready" && (
        <Text
          accessibilityLiveRegion="polite"
          style={{
            paddingHorizontal: 20,
            paddingBottom: 12,
            color: colors.mutedForeground,
            fontFamily: fonts.regular,
            textAlign: isRTL ? "right" : "left",
          }}
        >
          {resultCount} {language === "ar" ? "نتيجة" : "results"}
        </Text>
      )}
      {source === "circle" ? (
        <CirclePropertySearch query={query} filters={filters} />
      ) : (
        <Animated.ScrollView
          style={resultsMotion}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + 32 },
          ]}
        >
          {notice ? (
            <View
              style={[
                styles.notice,
                { backgroundColor: colors.card, borderColor: colors.warning },
              ]}
              testID="search-notice"
            >
              <Feather
                name="alert-circle"
                size={18}
                color={colors.foreground}
              />
              <Text
                style={{
                  color: colors.foreground,
                  fontFamily: fonts.medium,
                  textAlign: isRTL ? "right" : "left",
                  flex: 1,
                }}
              >
                {notice}
              </Text>
            </View>
          ) : null}

          {followupsUnavailable && (
            <Text
              accessibilityRole="alert"
              style={{ color: colors.destructive, fontFamily: fonts.regular }}
            >
              {ASSISTANT_COPY[language].loadError}
            </Text>
          )}
          {visible("followups") && taskResults.length > 0 && (
            <View style={styles.section} testID="search-section-followups">
              <Text
                style={[
                  styles.sectionTitle,
                  {
                    color: colors.foreground,
                    fontFamily: fonts.bold,
                    textAlign: isRTL ? "right" : "left",
                  },
                ]}
              >
                {ASSISTANT_COPY[language].allFollowups} · {taskResults.length}
              </Text>
              {taskResults.slice(0, 50).map((task) => (
                <ResultCard
                  key={task.id}
                  icon="calendar"
                  title={task.title}
                  subtitle={[
                    task.date,
                    task.time,
                    task.status === "pending"
                      ? ASSISTANT_COPY[language].homePending
                      : task.status === "done"
                        ? ASSISTANT_COPY[language].done
                        : ASSISTANT_COPY[language].cancelledFilter,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  testID={`search-followup-${task.id}`}
                  onPress={() =>
                    router.push({
                      pathname: "/",
                      params: { followupId: task.id },
                    } as never)
                  }
                />
              ))}
              {taskResults.length > 50 && (
                <Text
                  style={{
                    color: colors.mutedForeground,
                    fontFamily: fonts.regular,
                  }}
                >
                  {ASSISTANT_COPY[language].homeShowingFirst}
                </Text>
              )}
            </View>
          )}
          {state.status === "ready" &&
          hasQuery &&
          hasResults &&
          state.data.linkedPeopleUnavailable ? (
            <View
              style={[
                styles.notice,
                { backgroundColor: colors.card, borderColor: colors.warning },
              ]}
              testID="search-partial-results"
              accessibilityRole="alert"
            >
              <Feather
                name="alert-circle"
                size={18}
                color={colors.foreground}
              />
              <Text
                style={{
                  color: colors.foreground,
                  fontFamily: fonts.medium,
                  textAlign: isRTL ? "right" : "left",
                  flex: 1,
                }}
              >
                {t("search.load_failed")}
              </Text>
            </View>
          ) : null}

          {state.status === "loading" ? (
            <View style={styles.centerState} testID="search-loading">
              <ActivityIndicator color={colors.primary} />
              <Text
                style={{
                  color: colors.mutedForeground,
                  fontFamily: fonts.medium,
                }}
              >
                {t("search.loading")}
              </Text>
            </View>
          ) : state.status === "error" ? (
            <View style={styles.centerState} testID="search-error">
              <Feather
                name="alert-circle"
                size={34}
                color={colors.destructive}
              />
              <Text
                style={[
                  styles.stateText,
                  { color: colors.foreground, fontFamily: fonts.medium },
                ]}
              >
                {t("search.load_failed")}
              </Text>
              <Button
                title={t("search.retry")}
                onPress={() => void loadRecords()}
                variant="outline"
              />
            </View>
          ) : !hasRecords ? (
            <View style={styles.centerState} testID="search-empty">
              <Feather name="inbox" size={34} color={colors.mutedForeground} />
              <Text
                style={[
                  styles.stateText,
                  { color: colors.mutedForeground, fontFamily: fonts.medium },
                ]}
              >
                {t("search.empty")}
              </Text>
              <Button
                title={language === "ar" ? "إضافة عقار" : "Add a property"}
                testID="search-empty-add-property"
                onPress={() =>
                  router.push({
                    pathname: "/capture/transaction",
                    params: { mode: "offered", entry: "listing" },
                  })
                }
              />
              <Button
                title={language === "ar" ? "إضافة شخص" : "Add a person"}
                variant="outline"
                testID="search-empty-add-person"
                onPress={() => router.push("/person/new")}
              />
            </View>
          ) : !hasQuery ? (
            <View style={styles.centerState} testID="search-prompt">
              <View
                style={[
                  styles.largeIcon,
                  { backgroundColor: `${colors.primary}12` },
                ]}
              >
                <Feather name="search" size={34} color={colors.primary} />
              </View>
              <Text
                style={[
                  styles.stateText,
                  { color: colors.mutedForeground, fontFamily: fonts.medium },
                ]}
              >
                {t("search.prompt")}
              </Text>
            </View>
          ) : !hasResults ? (
            <View style={styles.centerState} testID="search-no-results">
              <Feather name="inbox" size={34} color={colors.mutedForeground} />
              <Text
                style={[
                  styles.stateText,
                  { color: colors.mutedForeground, fontFamily: fonts.medium },
                ]}
              >
                {t(
                  state.status === "ready" && state.data.linkedPeopleUnavailable
                    ? "search.load_failed"
                    : "search.no_results",
                )}
              </Text>
              {state.status === "ready" &&
                !state.data.linkedPeopleUnavailable && (
                  <Text
                    style={[
                      styles.stateText,
                      {
                        color: colors.mutedForeground,
                        fontFamily: fonts.regular,
                      },
                    ]}
                  >
                    {language === "ar"
                      ? "جرّب جزء من الاسم أو اسم المنطقة."
                      : "Try part of a name or the area name."}
                  </Text>
                )}
            </View>
          ) : (
            <>
              {visible("people") && results?.people.length ? (
                <View style={styles.section} testID="search-section-people">
                  <Text
                    style={[
                      styles.sectionTitle,
                      {
                        color: colors.foreground,
                        fontFamily: fonts.bold,
                        textAlign: isRTL ? "right" : "left",
                      },
                    ]}
                  >
                    {t("search.people")} · {results.people.length}
                  </Text>
                  {results.people.map((person) => (
                    <ResultCard
                      key={person.id}
                      kind={language === "ar" ? "شخص" : "Person"}
                      icon="user"
                      title={person.name}
                      subtitle={[
                        ...person.classifications.map((value) =>
                          t(
                            `people.classification.${value}` as keyof Translations,
                          ),
                        ),
                        matchReasonLabel(results.why.people.get(person.id)!, t),
                      ].join(" · ")}
                      onPress={() => void openPerson(person)}
                      testID={`search-person-${person.id}`}
                    />
                  ))}
                </View>
              ) : null}

              {visible("properties") && results?.properties.length ? (
                <View style={styles.section} testID="search-section-properties">
                  <Text
                    style={[
                      styles.sectionTitle,
                      {
                        color: colors.foreground,
                        fontFamily: fonts.bold,
                        textAlign: isRTL ? "right" : "left",
                      },
                    ]}
                  >
                    {t("search.properties")} · {results.properties.length}
                  </Text>
                  {results.properties.map((property) => (
                    <ResultCard
                      key={property.core.id}
                      property={property}
                      kind={language === "ar" ? "عقار" : "Property"}
                      icon="home"
                      title={propertyTitle(property, language, t)}
                      subtitle={propertySubtitle(
                        property,
                        results.why.properties.get(property.core.id)!,
                        t,
                      )}
                      onPress={() => void openProperty(property)}
                      testID={`search-property-${property.core.id}`}
                    />
                  ))}
                </View>
              ) : null}

              {visible("requirements") && results?.requirements.length ? (
                <View
                  style={styles.section}
                  testID="search-section-requirements"
                >
                  <Text
                    style={[
                      styles.sectionTitle,
                      {
                        color: colors.foreground,
                        fontFamily: fonts.bold,
                        textAlign: isRTL ? "right" : "left",
                      },
                    ]}
                  >
                    {t("search.requirements")} · {results.requirements.length}
                  </Text>
                  {results.requirements.map(({ requirement, seeker }) => (
                    <ResultCard
                      key={requirement.id}
                      kind={language === "ar" ? "طلب" : "Request"}
                      icon="target"
                      title={
                        seeker?.name ?? t("search.requirement_owner_unknown")
                      }
                      subtitle={`${requirementSubtitle(requirement, language, t)} · ${matchReasonLabel(results.why.requirements.get(requirement.id)!, t)}`}
                      onPress={() => void openRequirement(requirement, seeker)}
                      testID={`search-requirement-${requirement.id}`}
                    />
                  ))}
                </View>
              ) : null}
            </>
          )}
        </Animated.ScrollView>
      )}
      <SettingsNavigation />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    minHeight: 64,
    alignItems: "center",
    paddingHorizontal: 12,
    gap: 8,
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 24 },
  searchWrap: {
    paddingHorizontal: 20,
    paddingBottom: 12,
    justifyContent: "center",
  },
  searchIcon: { position: "absolute", zIndex: 1, top: 17 },
  input: { minHeight: 54, borderWidth: 1, paddingHorizontal: 44, fontSize: 16 },
  clearButton: {
    position: "absolute",
    zIndex: 1,
    top: 5,
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 6,
    width: "100%",
    maxWidth: 760,
    alignSelf: "center",
  },
  section: { marginBottom: 24, gap: 10 },
  sectionTitle: { fontSize: 18, marginBottom: 2 },
  card: {
    minHeight: 76,
    padding: 14,
    borderWidth: 1,
    alignItems: "center",
    gap: 12,
  },
  cardIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  cardCopy: { flex: 1, minWidth: 0, gap: 4 },
  cardTitle: { fontSize: 15, lineHeight: 23 },
  cardSubtitle: { fontSize: 14, lineHeight: 20 },
  centerState: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingTop: 72,
    gap: 16,
  },
  stateText: { textAlign: "center", fontSize: 16, lineHeight: 24 },
  largeIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  notice: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
});
