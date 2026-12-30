import { navigateHome } from "@/services/homeNavigation";
import { HomeButton } from "@/components/navigation/HomeButton";
import {
  PersonIdentity,
  PeopleContactButton,
} from "@/components/people/PeopleIdentity";
import { PersonFollowups } from "@/components/people/PersonFollowups";
import { pilot2Theme as theme } from "@/constants/pilot2Theme";
import { WorkspaceHeader } from "@/components/next/WorkspaceHeader";
import { Text } from "@/components/AppText";
import { CircleInviteComposer } from "@/components/CircleInviteComposer";
import { canInvitePerson } from "@/services/circleInvitations";
import { contactPhonePresentation } from "@/services/phoneEntry";
import { canOwnPropertyRequirement } from "@/services/people";
import { createFormSession } from "@/services/formSession";
import { useDraftBack, useLocalFormDraft } from "@/hooks/useDraftBack";
import { matchingTarget } from "@/services/matchingScope";
import { TextInput, FieldSelect } from "@/components/FormField";
import { useUserData } from "@/contexts/UserDataContext";
import { CANCEL_ACTION_COLOR } from "@/constants/cancelAction";
import {
  ApprovedAction,
  approvedNavigationStyle,
} from "@/components/ApprovedActions";
import { Feather } from "@expo/vector-icons";
import { getFloorTypeLabel } from "@/services/propertySectorSelection";
import {
  navigationButtonStyle,
  navigationButtonTextStyle,
} from "@/constants/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Linking,
  Modal,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useScreenInsets } from "@/hooks/useScreenInsets";
import { Property, type SeekerRequirement } from "@workspace/property-domain";
import { Button } from "@/components/Button";
import { ChoiceChip } from "@/components/ChoiceChip";
import { ChoiceTile, ChoiceGrid } from "@/components/ChoiceTile";
import { KeyboardAwareScrollViewCompat } from "@/components/KeyboardAwareScrollViewCompat";
import { getAreaById } from "@/constants/kuwait-areas";
import {
  formatPrice,
  formatRentalPrice,
  toEnglishDigits,
} from "@/constants/market";
import {
  canHydrateStudioRequirement,
  getStudioRequirementEditHref,
  getWantedApartmentSubtypeLabel,
} from "@/services/propertyDetailPresentation";
import { useColors } from "@/hooks/useColors";
import { useI18n, Translations } from "@/contexts/I18nContext";
import {
  createPerson,
  Person,
  PERSON_CLASSIFICATIONS,
  PersonClassification,
  PropertySource,
  PROPERTY_SOURCE_ROLES,
} from "@/services/people";
import {
  inferPhoneCountry,
  normalizePhoneForCountry,
  PHONE_COUNTRIES,
  PhoneCountryCode,
} from "@/services/phoneEntry";

import { openAndroidWhatsAppContactCompose } from "@/services/propertyShareIntent";
import { getPropertyCardSummary } from "@/services/cardSummaryPresentation";
import {
  projectPropertyIntent,
  projectRequirementIntent,
} from "@/services/recordIntentPresentation";
import { ensureStudioPropertySourceLink } from "@/services/studioSave";

export function getPersonWantedRequirementRoute(personId: string) {
  return {
    pathname: "/capture/transaction",
    params: { mode: "wanted", seekerId: personId },
  } as const;
}

type PersonLoadState = "loading" | "ready" | "missing" | "error";

export default function PersonDetailScreen() {
  const { store } = useUserData();
  const params = useLocalSearchParams<{
    personId?: string | string[];
    action?: string;
    saved?: string;
    requirementSaved?: string;
    requirementSavedId?: string;
  }>();
  const id = Array.isArray(params.personId)
    ? params.personId[0]
    : params.personId;
  const router = useRouter();
  const { storage: localDraftStorage } = useUserData();
  const colors = useColors();
  const insets = useScreenInsets();
  const { t, language, isRTL, fonts } = useI18n();
  const [person, setPerson] = useState<Person | null>(null);
  const [requirements, setRequirements] = useState<SeekerRequirement[]>([]);
  const [linked, setLinked] = useState<Property[]>([]);
  const [sourced, setSourced] = useState<
    { source: PropertySource; property: Property }[]
  >([]);
  const [properties, setProperties] = useState<Property[]>([]);
  const [propertySearch, setPropertySearch] = useState("");
  const [profileTab, setProfileTab] = useState<
    "requests" | "properties" | "followups"
  >("requests");
  const [matchingChooserOpen, setMatchingChooserOpen] = useState(false);
  const [mode, setMode] = useState<"detail" | "edit">("detail");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [phoneCountry, setPhoneCountry] = useState<PhoneCountryCode>("KW");
  const [notes, setNotes] = useState("");
  const [classifications, setClassifications] = useState<
    PersonClassification[]
  >([]);
  const [countryOpen, setCountryOpen] = useState(false);
  const [sourceAddChooserOpen, setSourceAddChooserOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [classificationChooserOpen, setClassificationChooserOpen] =
    useState(false);
  const [propertyActionChooserOpen, setPropertyActionChooserOpen] =
    useState(false);
  const [selectedSourceRole, setSelectedSourceRole] = useState<
    PropertySource["role"] | null
  >(null);
  const [selectedProperty, setSelectedProperty] = useState<Property | null>(
    null,
  );
  const [confirmation, setConfirmation] = useState("");
  const [linkBusy, setLinkBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [error, setError] = useState("");
  const [loadState, setLoadState] = useState<PersonLoadState>("loading");
  const [busy, setBusy] = useState(false);
  const [sourceUnlinkId, setSourceUnlinkId] = useState<string | null>(null);
  const [requirementReturnGuard, setRequirementReturnGuard] = useState(
    params.requirementSaved === "1",
  );
  const sourceRoles = PROPERTY_SOURCE_ROLES;

  useEffect(() => {
    if (params.saved !== "1") return;
    setConfirmation(language === "ar" ? "تم حفظ الشخص" : "Person saved");
    const timer = setTimeout(() => {
      setConfirmation("");
      router.setParams({ saved: undefined });
    }, 1800);
    return () => clearTimeout(timer);
  }, [language, params.saved, router]);

  useEffect(() => {
    if (!confirmation) return;
    const timer = setTimeout(() => setConfirmation(""), 1800);
    return () => clearTimeout(timer);
  }, [confirmation]);

  useEffect(() => {
    if (params.requirementSaved !== "1") return;
    setRequirementReturnGuard(true);
    setConfirmation(language === "ar" ? "تم حفظ الطلب" : "Requirement saved");
    const timer = setTimeout(() => {
      setRequirementReturnGuard(false);
      router.setParams({ requirementSaved: undefined });
    }, 750);
    return () => clearTimeout(timer);
  }, [language, params.requirementSaved, router]);

  const phoneInput = useRef<TextInput>(null),
    notesInput = useRef<TextInput>(null);
  const activeRoute = useRef(true);
  useFocusEffect(
    useCallback(() => {
      activeRoute.current = true;
      return () => {
        activeRoute.current = false;
      };
    }, []),
  );
  const personEditCommitted = useRef(false);
  const persistPersonEdit = useLocalFormDraft({
    identity: `person:edit:${id ?? ""}`,
    value: {
      name,
      phone,
      phoneCountry,
      notes,
      classifications,
      baseline: person,
    },
    ready: mode === "edit",
    completed: () => personEditCommitted.current,
    restore: (saved) => {
      setName(saved.name);
      setPhone(saved.phone);
      setPhoneCountry(saved.phoneCountry);
      setNotes(saved.notes);
      setClassifications(saved.classifications);
      if (saved.baseline) setPerson(saved.baseline);
    },
  });
  const { back: editBack, exit: editExit } = useDraftBack({
    enabled: mode === "edit",
    persist: persistPersonEdit,
    fallback: "/people",
    localExit: () => setMode("detail"),
    step: () => false,
  });
  const navigateBack = () => {
    if (mode === "edit") editBack();
    else if (router.canGoBack()) router.back();
    else router.replace("/people" as never);
  };
  const load = useCallback(async () => {
    setError("");
    setPerson(null);
    if (!id) {
      setLoadState("missing");
      return;
    }
    setLoadState("loading");
    try {
      const saved = await store.getPerson(id);
      if (!saved) {
        setLoadState("missing");
        return;
      }
      setPerson(saved);
      setLoadState("ready");
      try {
        const [links, sources, ownedRequirements] = await Promise.all([
          store.getLinksForPerson(id),
          store.getPropertySourcesForPerson(id),
          store.getRequirementsForSeeker(id),
        ]);
        setRequirements(ownedRequirements);
        const [results, sourceProperties] = await Promise.all([
          Promise.all(
            links.map((link) => store.getProperty(link.propertyCoreId)),
          ),
          Promise.all(
            sources.map((source) => store.getProperty(source.propertyCoreId)),
          ),
        ]);
        setLinked(results.filter((value): value is Property => value !== null));
        setSourced(
          sources.flatMap((source, index) => {
            const property = sourceProperties[index];
            return property ? [{ source, property }] : [];
          }),
        );
      } catch {
        setError(t("people.load_failed"));
      }
    } catch {
      setLoadState("error");
      setError(t("people.load_failed"));
    }
  }, [id, t]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const beginEdit = () => {
    if (!person) return;
    personEditCommitted.current = false;
    setName(person.name);
    setPhone(person.displayPhone);
    setPhoneCountry(
      inferPhoneCountry(person.displayPhone) ??
        inferPhoneCountry(person.normalizedPhone) ??
        "KW",
    );
    setNotes(person.notes);
    setClassifications([...person.classifications]);
    setMode("edit");
    setError("");
  };

  useEffect(() => {
    if (!person || loadState !== "ready" || requirementReturnGuard) return;
    if (params.action === "edit") {
      router.setParams({ action: undefined });
      beginEdit();
    }
    if (params.action === "delete") {
      router.setParams({ action: undefined });
      setDeleteOpen(true);
    }
    if (params.action === "match") {
      router.setParams({ action: undefined });
      if (canOwnPropertyRequirement(person)) setMatchingChooserOpen(true);
    }
    if (params.action === "whatsapp") {
      router.setParams({ action: undefined });
      void openWhatsApp();
    }
  }, [params.action, person?.id, loadState, requirementReturnGuard]);

  const save = async () => {
    if (!person || busy) return;
    setBusy(true);
    setError("");
    try {
      const replacement = createPerson({
        id: person.id,
        name,
        displayPhone: phone,
        normalizedPhone: normalizePhoneForCountry(phone, phoneCountry),
        notes,
        classifications,
      });
      if (!(await store.updatePerson(person, replacement)))
        throw new Error("PERSON_CHANGED");
      const resolved =
        (await store.getPeople()).find(
          (candidate) =>
            candidate.normalizedPhone === replacement.normalizedPhone,
        ) ?? replacement;
      personEditCommitted.current = true;
      await createFormSession(
        localDraftStorage,
        `person:edit:${id ?? ""}`,
      ).clear();
      if (!activeRoute.current) return;
      setPerson(resolved);
      setMode("detail");
      setConfirmation(language === "ar" ? "تم حفظ الشخص" : "Person saved");
      if (resolved.id !== person.id) {
        router.replace(`/person/${encodeURIComponent(resolved.id)}` as never);
      }
    } catch (caught) {
      const code = caught instanceof Error ? caught.message : "";
      setError(
        code === 'PERSON_PHONE_COLLISION'
          ? (language === 'ar' ? 'هذا الرقم مسجل لشخص آخر. لم تُحفظ التغييرات ولم يُدمج الشخصان. راجع الرقم أو افتح الشخص الموجود.' : 'This phone belongs to another person. Changes were not saved and the people were not merged. Review the number or open the existing person.')
        : code.includes("NAME")
          ? t("people.name_required")
          : code.includes("PHONE")
            ? t("people.phone_required")
            : code.includes("CLASSIFICATION")
              ? t("people.classification_required")
              : t("people.save_failed"),
      );
    } finally {
      setBusy(false);
    }
  };

  const openLink = async (preferredRole?: PropertySource["role"] | null) => {
    setPropertySearch("");
    setSelectedProperty(null);
    const eligibleRoles =
      person?.classifications.filter(
        (classification): classification is PropertySource["role"] =>
          sourceRoles.includes(classification as PropertySource["role"]),
      ) ?? [];
    setSelectedSourceRole(
      preferredRole && eligibleRoles.includes(preferredRole)
        ? preferredRole
        : eligibleRoles.length === 1
          ? eligibleRoles[0]
          : null,
    );
    setProperties(await store.getProperties());
    setLinkOpen(true);
  };

  const searchProperties = async (value: string) => {
    setPropertySearch(value);
    setProperties(
      value.trim()
        ? await store.searchProperties(value)
        : await store.getProperties(),
    );
  };

  const link = async () => {
    if (!person || !selectedProperty || !selectedSourceRole || linkBusy) return;
    setLinkBusy(true);
    setError("");
    try {
      if (!person.classifications.includes(selectedSourceRole)) {
        throw new Error("SOURCE_ROLE_MISMATCH");
      }
      await ensureStudioPropertySourceLink(
        selectedProperty.core.id,
        person.id,
        selectedSourceRole,
        store,
      );
      setLinkOpen(false);
      setSelectedProperty(null);
      setConfirmation(
        language === "ar"
          ? "تم ربط العقار بالشخص"
          : "Property linked to person",
      );
      await load();
    } catch {
      setError(t("people.link_action_failed"));
    } finally {
      setLinkBusy(false);
    }
  };

  const unlink = async (propertyCoreId: string) => {
    if (!person) return;
    setError("");
    try {
      await store.unlinkPersonFromProperty({
        personId: person.id,
        propertyCoreId,
      });
      await load();
    } catch {
      setError(t("people.unlink_failed"));
    }
  };

  const unlinkSource = async (propertyCoreId: string) => {
    setSourceUnlinkId(null);
    setError("");
    try {
      await store.removePropertySource(propertyCoreId);
      await load();
    } catch {
      setError(t("source.save_failed"));
    }
  };

  const confirmUnlink = (propertyCoreId: string) => {
    Alert.alert(t("people.unlink_title"), t("people.unlink_message"), [
      { text: t("people.unlink_cancel"), style: "cancel" },
      {
        text: t("people.unlink_confirm"),
        style: "destructive",
        onPress: () => void unlink(propertyCoreId),
      },
    ]);
  };

  const confirmSourceUnlink = (propertyCoreId: string) => {
    setSourceUnlinkId(propertyCoreId);
  };

  const call = async () => {
    if (!person) return;
    setError("");
    const phoneUrl = `tel:${person.normalizedPhone}`;
    try {
      if (!(await Linking.canOpenURL(phoneUrl))) {
        setError(t("people.call_unavailable"));
        return;
      }
      await Linking.openURL(phoneUrl);
    } catch {
      setError(t("people.call_unavailable"));
    }
  };

  const openWhatsApp = async () => {
    if (!person) return;
    setError("");
    try {
      await openAndroidWhatsAppContactCompose(person.normalizedPhone);
    } catch {
      setError(t("people.whatsapp_unavailable"));
    }
  };

  const remove = async () => {
    if (!person || busy) return;
    setBusy(true);
    try {
      if (await store.deletePerson(person.id)) {
        setDeleteOpen(false);
        router.replace("/people" as never);
      } else {
        setError(t("people.delete_failed"));
      }
    } catch {
      setError(t("people.delete_failed"));
    } finally {
      setBusy(false);
    }
  };

  if (loadState !== "ready" || !person) {
    const message =
      loadState === "loading"
        ? language === "ar"
          ? "جارٍ تحميل الشخص…"
          : "Loading Person…"
        : loadState === "missing"
          ? t("people.not_found")
          : error || t("people.load_failed");
    return (
      <View
        style={[
          styles.center,
          {
            backgroundColor: colors.background,
            paddingTop: mode === "detail" ? 0 : insets.top,
          },
        ]}
      >
        <Text
          testID={`person-detail-${loadState}`}
          style={{ color: colors.foreground, fontFamily: fonts.medium }}
        >
          {message}
        </Text>
        {loadState !== "loading" ? (
          <Button
            title={t("capture.back")}
            onPress={() => router.replace("/people" as never)}
            variant="outline"
          />
        ) : null}
      </View>
    );
  }

  const toggle = (value: PersonClassification) =>
    setClassifications((current) =>
      current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value],
    );
  const areaName = (property: Property) => {
    const area = getAreaById(property.core.locationArea.id);
    return area
      ? language === "ar"
        ? area.ar
        : area.en
      : property.core.locationArea.id;
  };
  const cardSummaryFormatters = {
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
  const inputStyle = [
    styles.input,
    {
      color: colors.foreground,
      backgroundColor: colors.card,
      borderColor: colors.primary,
      textAlign: isRTL ? ("right" as const) : ("left" as const),
      fontFamily: fonts.regular,
    },
  ];
  const selectedCountry =
    PHONE_COUNTRIES.find((country) => country.code === phoneCountry) ??
    PHONE_COUNTRIES[0];
  const eligibleSourceRoles = person.classifications.filter(
    (classification): classification is PropertySource["role"] =>
      sourceRoles.includes(classification as PropertySource["role"]),
  );
  const actionForClassification = (classification: PersonClassification) => {
    if (classification === "seeker") {
      router.push(getPersonWantedRequirementRoute(person.id) as never);
    } else if (classification === "owner") {
      router.push({
        pathname: "/capture/transaction",
        params: {
          mode: "offered",
          linkPersonId: person.id,
          sourceRole: "owner",
        },
      } as never);
    } else if (sourceRoles.includes(classification as PropertySource["role"])) {
      setSelectedSourceRole(classification as PropertySource["role"]);
      setPropertyActionChooserOpen(true);
    }
  };
  const activatePrimaryAction = () => {
    if (person.classifications.length === 1) {
      actionForClassification(person.classifications[0]);
    } else {
      setClassificationChooserOpen(true);
    }
  };
  const primaryActionTitle = (classification: PersonClassification) => {
    if (classification === "seeker")
      return language === "ar" ? "إضافة طلب" : "Add Requirement";
    if (classification === "owner")
      return language === "ar" ? "إضافة عقار معروض" : "Add Offered Property";
    return language === "ar" ? "إضافة أو ربط عقار" : "Add or Link Property";
  };
  const primaryActionLabel =
    person.classifications.length > 1
      ? language === "ar"
        ? "اختر الإجراء"
        : "Choose action"
      : primaryActionTitle(person.classifications[0]);
  const addPropertyForRole = (role: PropertySource["role"]) => {
    setSourceAddChooserOpen(false);
    router.push({
      pathname: "/capture/transaction",
      params: { mode: "offered", linkPersonId: person.id, sourceRole: role },
    } as never);
  };
  const beginAddProperty = () => {
    if (eligibleSourceRoles.length === 1)
      addPropertyForRole(eligibleSourceRoles[0]);
    else setSourceAddChooserOpen(true);
  };
  const linkableProperties = properties.filter(
    (property) => !linked.some((item) => item.core.id === property.core.id),
  );
  const selectedLinkSummary = selectedProperty
    ? getPropertyCardSummary(selectedProperty, cardSummaryFormatters)
    : null;
  const sourcedOnly = sourced.filter(
    ({ property }) =>
      !linked.some(
        (linkedProperty) => linkedProperty.core.id === property.core.id,
      ),
  );

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.background,
          paddingTop: mode === "detail" ? 0 : insets.top,
        },
      ]}
    >
      {mode === "detail" && <WorkspaceHeader onBack={navigateBack} />}
      {mode === "edit" && (
        <View
          style={[
            styles.header,
            { flexDirection: isRTL ? "row-reverse" : "row", gap: 12 },
          ]}
        >
          <TouchableOpacity
            onPress={navigateBack}
            testID="person-detail-back"
            accessibilityRole="button"
            style={[
              approvedNavigationStyle,
              mode === "edit" && { backgroundColor: colors.card },
              { flexDirection: isRTL ? "row-reverse" : "row", gap: 4 },
            ]}
          >
            <Feather
              name={isRTL ? "chevron-right" : "chevron-left"}
              size={18}
              color={mode === "edit" ? CANCEL_ACTION_COLOR : "#FFFFFF"}
            />
            <Text
              style={{
                color: mode === "edit" ? CANCEL_ACTION_COLOR : "#FFFFFF",
                fontFamily: fonts.semiBold,
              }}
            >
              {t("capture.back")}
            </Text>
          </TouchableOpacity>
          <Text
            numberOfLines={2}
            style={[
              styles.headerTitle,
              { color: colors.foreground, fontFamily: fonts.bold },
            ]}
          >
            {mode === "edit" ? t("people.edit") : t("people.detail")}
          </Text>
          <HomeButton onHome={() => editExit(() => navigateHome(router))} />
        </View>
      )}
      <KeyboardAwareScrollViewCompat
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 48 },
        ]}
        bottomOffset={mode === "edit" ? 72 : 20}
      >
        {error ? (
          <Text
            style={{ color: colors.destructive, fontFamily: fonts.medium }}
            testID="person-detail-error"
          >
            {error}
          </Text>
        ) : null}
        {mode === "edit" ? (
          <>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder={t("people.name")}
              style={inputStyle}
              testID="person-edit-name"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => phoneInput.current?.focus()}
            />
            <View
              style={[
                styles.phoneRow,
                { flexDirection: isRTL ? "row-reverse" : "row" },
              ]}
            >
              <FieldSelect
                active={countryOpen}
                onPress={() => setCountryOpen(true)}
                accessibilityRole="button"
                accessibilityLabel={t(selectedCountry.translationKey)}
                style={[
                  styles.countryButton,
                  { backgroundColor: colors.card, borderColor: colors.primary },
                ]}
                testID="person-edit-phone-country"
              >
                <Text
                  style={{
                    color: colors.foreground,
                    fontFamily: fonts.semiBold,
                    writingDirection: "ltr",
                    direction: "ltr",
                    textAlign: isRTL ? "right" : "left",
                  }}
                >
                  {selectedCountry.code} +
                  {toEnglishDigits(selectedCountry.dialCode)}
                </Text>
              </FieldSelect>
              <TextInput
                value={phone}
                onChangeText={setPhone}
                placeholder={t("people.phone")}
                keyboardType="phone-pad"
                style={[inputStyle, styles.phoneInput, styles.ltrText]}
                testID="person-edit-phone"
                ref={phoneInput}
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => notesInput.current?.focus()}
              />
            </View>
            <ChoiceGrid style={styles.choicesWrap}>
              {PERSON_CLASSIFICATIONS.map((value) => (
                <ChoiceTile
                  key={value}
                  label={t(
                    `people.classification.${value}` as keyof Translations,
                  )}
                  selected={classifications.includes(value)}
                  onPress={() => toggle(value)}
                  testID={`person-edit-classification-${value}`}
                  role="checkbox"
                />
              ))}
            </ChoiceGrid>
            <TextInput
              value={notes}
              onChangeText={setNotes}
              placeholder={t("people.notes")}
              multiline
              style={[inputStyle, styles.notes]}
              testID="person-edit-notes"
              ref={notesInput}
            />
            <Button
              title={t("people.save")}
              onPress={() => void save()}
              loading={busy}
              testID="person-edit-save"
            />
            <Button
              title={language === "ar" ? "إلغاء المسودة" : "Discard draft"}
              variant="outline"
              disabled={busy}
              onPress={() =>
                persistPersonEdit.confirmDiscard(() => setMode("detail"))
              }
              testID="person-edit-discard-draft"
            />
          </>
        ) : (
          <>
            <View
              style={{
                backgroundColor: theme.color.surface,
                borderColor: theme.color.border,
                borderWidth: 1,
                borderRadius: theme.radius.card,
                padding: theme.space.lg,
                gap: theme.space.lg,
              }}
            >
              <PersonIdentity person={person} large />
              <Button
                title={t("people.edit")}
                variant="outline"
                onPress={beginEdit}
                disabled={requirementReturnGuard}
                testID="person-edit"
              />
              <View
                style={{
                  direction: "ltr",
                  flexDirection: isRTL ? "row-reverse" : "row",
                  gap: theme.space.md,
                }}
              >
                <View style={{ flex: 1 }}>
                  <PeopleContactButton
                    label={t("people.call")}
                    onPress={() => void call()}
                    testID="person-call"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <PeopleContactButton
                    label={language === "ar" ? "طابق" : "Match"}
                    onPress={() => setMatchingChooserOpen(true)}
                    testID="person-profile-match"
                    match
                    disabled={!canOwnPropertyRequirement(person)}
                  />
                </View>
              </View>
              <ApprovedAction
                title={t("people.whatsapp")}
                onPress={() => void openWhatsApp()}
                variant="outline"
                icon="message-circle"
                layout="block"
                testID="person-whatsapp"
              />
              {canInvitePerson(person.classifications) && (
                <PersonCircleInvite person={person} />
              )}
            </View>
            <View
              style={{
                direction: "ltr",
                flexDirection: isRTL ? "row-reverse" : "row",
                borderBottomWidth: 1,
                borderBottomColor: theme.color.border,
              }}
            >
              {(["requests", "properties", "followups"] as const).map(
                (tab, index) => (
                  <TouchableOpacity
                    key={tab}
                    accessibilityRole="button"
                    accessibilityState={{ selected: profileTab === tab }}
                    testID={"person-tab-" + tab}
                    onPress={() => setProfileTab(tab)}
                    style={{
                      flex: 1,
                      minHeight: theme.size.touch,
                      justifyContent: "center",
                      borderBottomWidth: profileTab === tab ? 3 : 0,
                      borderBottomColor: theme.color.primary,
                    }}
                  >
                    <Text
                      style={{
                        fontFamily: fonts.semiBold,
                        color:
                          profileTab === tab
                            ? theme.color.primary
                            : theme.color.muted,
                        textAlign: "center",
                      }}
                    >
                      {
                        (language === "ar"
                          ? ["طلبات", "عقارات", "متابعة"]
                          : ["Requests", "Properties", "Follow-up"])[index]
                      }
                    </Text>
                  </TouchableOpacity>
                ),
              )}
            </View>
            {profileTab === "followups" && (
              <PersonFollowups personId={person.id} />
            )}
            {confirmation ? (
              <View
                style={[
                  styles.confirmation,
                  {
                    backgroundColor: colors.secondary,
                    borderColor: colors.success,
                  },
                ]}
                accessibilityRole="text"
                accessible
                accessibilityLiveRegion="polite"
                testID="person-action-confirmation"
              >
                <Text
                  style={{
                    color: colors.success,
                    fontFamily: fonts.medium,
                    textAlign: isRTL ? "right" : "left",
                  }}
                >
                  {confirmation}
                </Text>
              </View>
            ) : null}
            {params.requirementSavedId &&
              requirements.some(
                (requirement) => requirement.id === params.requirementSavedId,
              ) && (
                <Button
                  title={language === "ar" ? "مطابقة الآن" : "Match now"}
                  testID="person-saved-requirement-match"
                  onPress={() =>
                    router.push(
                      matchingTarget({
                        kind: "requirement",
                        id: String(params.requirementSavedId),
                      }) as never,
                    )
                  }
                />
              )}
            <View
              style={{
                display: profileTab === "requests" ? "flex" : "none",
                backgroundColor: colors.card,
                borderColor: theme.color.border,
                borderWidth: 1,
                borderRadius: theme.radius.card,
                padding: 16,
                gap: 12,
              }}
            >
              <View
                style={[
                  styles.sectionHeader,
                  { flexDirection: isRTL ? "row-reverse" : "row" },
                ]}
              >
                <Text
                  style={[
                    styles.sectionTitle,
                    {
                      color: theme.color.primary,
                      fontFamily: fonts.bold,
                      textAlign: isRTL ? "right" : "left",
                    },
                  ]}
                >
                  {t("requirements.property_requirements")}
                </Text>
              </View>
              {canOwnPropertyRequirement(person) ? (
                <ApprovedAction
                  title={
                    language === "ar" ? "إضافة متطلبات" : "Add requirement"
                  }
                  onPress={() => actionForClassification("seeker")}
                  icon="plus"
                  layout="block"
                  testID="person-requirement-create"
                  style={styles.raisedAction}
                />
              ) : null}
              {requirements.length === 0 ? (
                <Text
                  style={{
                    color: colors.mutedForeground,
                    textAlign: isRTL ? "right" : "left",
                  }}
                >
                  {t("requirements.none")}
                </Text>
              ) : (
                requirements.map((requirement) => {
                  const intent = projectRequirementIntent(
                    requirement,
                    language,
                  );
                  return (
                    <View
                      key={requirement.id}
                      style={[
                        styles.requirementCard,
                        {
                          backgroundColor: colors.card,
                          borderColor: colors.primary,
                        },
                      ]}
                      testID={`person-requirement-${requirement.id}`}
                    >
                      <Text
                        style={[
                          styles.requirementTitle,
                          {
                            color: colors.foreground,
                            fontFamily: fonts.semiBold,
                            textAlign: isRTL ? "right" : "left",
                          },
                        ]}
                      >
                        {intent.label} ·{" "}
                        {requirement.propertyType === "floor"
                          ? getFloorTypeLabel(
                              requirement.floorUse,
                              language,
                              t("propertyType.floor"),
                            )
                          : t(`propertyType.${requirement.propertyType}`)}
                        {getWantedApartmentSubtypeLabel(requirement, language)
                          ? ` · ${getWantedApartmentSubtypeLabel(requirement, language)}`
                          : ""}
                      </Text>
                      <Text
                        style={{
                          color: colors.mutedForeground,
                          textAlign: isRTL ? "right" : "left",
                        }}
                      >
                        {requirement.preferredAreaMode === "all_kuwait"
                          ? language === "ar"
                            ? "كل مناطق الكويت"
                            : "All Kuwait"
                          : requirement.preferredAreaIds
                              .map((areaId) => {
                                const area = getAreaById(areaId);
                                return area
                                  ? language === "ar"
                                    ? area.ar
                                    : area.en
                                  : language === "ar"
                                    ? "منطقة غير معروفة"
                                    : "Unknown area";
                              })
                              .join(" — ")}
                      </Text>
                      <Text
                        style={{
                          color: colors.foreground,
                          textAlign: isRTL ? "right" : "left",
                        }}
                      >
                        {requirement.budget.minimum === undefined
                          ? language === "ar"
                            ? "غير محدد"
                            : "Unspecified"
                          : formatPrice(
                              requirement.budget.minimum,
                              requirement.budget.currencyCode,
                              language,
                            )}
                        –
                        {requirement.budget.maximum === undefined
                          ? language === "ar"
                            ? "غير محدد"
                            : "Unspecified"
                          : formatPrice(
                              requirement.budget.maximum,
                              requirement.budget.currencyCode,
                              language,
                            )}
                      </Text>
                      {requirement.purpose === "rent" &&
                      requirement.bedroomsMinimum !== undefined ? (
                        <Text
                          style={{
                            color: colors.mutedForeground,
                            textAlign: isRTL ? "right" : "left",
                          }}
                        >
                          {requirement.bedroomsMinimum}+{" "}
                          {t("matching.bedrooms")}
                        </Text>
                      ) : null}
                      {requirement.purpose === "rent" &&
                      requirement.bathroomsMinimum !== undefined ? (
                        <Text
                          style={{
                            color: colors.mutedForeground,
                            textAlign: isRTL ? "right" : "left",
                          }}
                        >
                          {requirement.bathroomsMinimum}+{" "}
                          {t("matching.bathrooms")}
                        </Text>
                      ) : null}
                      <View
                        style={[
                          styles.secondaryActions,
                          {
                            flexDirection: isRTL ? "row-reverse" : "row",
                            gap: 12,
                          },
                        ]}
                      >
                        <ApprovedAction
                          title={t("requirements.view")}
                          onPress={() =>
                            router.push({
                              pathname: "/requirement/view/[requirementId]",
                              params: { requirementId: requirement.id },
                            } as never)
                          }
                          testID={`requirement-view-${requirement.id}`}
                        />
                        <ApprovedAction
                          title={t("requirements.find_matches")}
                          variant="outline"
                          onPress={() =>
                            router.push(
                              matchingTarget({
                                kind: "requirement",
                                id: requirement.id,
                              }) as never,
                            )
                          }
                          testID={`requirement-find-${requirement.id}`}
                        />
                      </View>
                      <ApprovedAction
                        title={t("requirements.edit")}
                        onPress={() =>
                          router.push(
                            canHydrateStudioRequirement(requirement)
                              ? (getStudioRequirementEditHref(
                                  requirement.id,
                                ) as never)
                              : ({
                                  pathname: "/requirement/[requirementId]",
                                  params: {
                                    requirementId: requirement.id,
                                    seekerId: person.id,
                                  },
                                } as never),
                          )
                        }
                        variant="outline"
                        style={{ flex: 0 }}
                        testID={`requirement-edit-${requirement.id}`}
                      />
                    </View>
                  );
                })
              )}
            </View>
            {profileTab === "followups" && person.notes ? (
              <Text
                style={[
                  styles.note,
                  {
                    color: colors.foreground,
                    backgroundColor: colors.card,
                    fontFamily: fonts.regular,
                    textAlign: isRTL ? "right" : "left",
                  },
                ]}
              >
                {person.notes}
              </Text>
            ) : null}
            <View
              style={{
                display: profileTab === "properties" ? "flex" : "none",
                backgroundColor: colors.card,
                borderColor: theme.color.border,
                borderWidth: 1,
                borderRadius: theme.radius.card,
                padding: 16,
                gap: 12,
              }}
            >
              <View
                style={[
                  styles.sectionHeader,
                  { flexDirection: isRTL ? "row-reverse" : "row" },
                ]}
              >
                <Text
                  style={[
                    styles.sectionTitle,
                    {
                      color: theme.color.primary,
                      fontFamily: fonts.bold,
                      textAlign: isRTL ? "right" : "left",
                    },
                  ]}
                >
                  {t("people.linked_properties")}
                </Text>
              </View>
              {eligibleSourceRoles.length > 0 ||
              !canOwnPropertyRequirement(person) ? (
                <View
                  style={[
                    styles.secondaryActions,
                    { flexDirection: isRTL ? "row-reverse" : "row", gap: 12 },
                  ]}
                >
                  <ApprovedAction
                    title={
                      eligibleSourceRoles.length
                        ? language === "ar"
                          ? "إضافة عقار"
                          : "Add property"
                        : primaryActionLabel
                    }
                    onPress={
                      eligibleSourceRoles.length
                        ? beginAddProperty
                        : activatePrimaryAction
                    }
                    icon="plus"
                    testID="person-primary-action"
                  />
                  {eligibleSourceRoles.length ? (
                    <ApprovedAction
                      title={t("people.link")}
                      onPress={() => void openLink()}
                      variant="outline"
                      icon="link"
                      testID="person-link-property"
                    />
                  ) : null}
                </View>
              ) : null}
              {linked.map((property) => {
                const summary = getPropertyCardSummary(
                  property,
                  cardSummaryFormatters,
                );
                const source = sourced.find(
                  (item) => item.property.core.id === property.core.id,
                )?.source;
                return (
                  <View
                    key={property.core.id}
                    style={[
                      styles.property,
                      {
                        borderColor: colors.primary,
                        backgroundColor: colors.card,
                      },
                    ]}
                  >
                    <TouchableOpacity
                      onPress={() =>
                        router.push(
                          `/property/${encodeURIComponent(property.core.id)}` as never,
                        )
                      }
                      testID={`linked-property-${property.core.id}`}
                      accessibilityRole="button"
                    >
                      <Text
                        style={{
                          color: colors.foreground,
                          fontFamily: fonts.semiBold,
                          textAlign: isRTL ? "right" : "left",
                        }}
                      >
                        {projectPropertyIntent(property, language).label} ·{" "}
                        {summary.typeLabel}
                        {summary.subtypeLabel
                          ? ` · ${summary.subtypeLabel}`
                          : ""}{" "}
                        · {summary.areaLabel}
                      </Text>
                      {summary.studioAreaLabel ? (
                        <Text
                          style={{
                            color: colors.mutedForeground,
                            fontFamily: fonts.regular,
                            textAlign: isRTL ? "right" : "left",
                          }}
                        >
                          {summary.studioAreaLabel}
                        </Text>
                      ) : null}
                      <Text
                        style={{
                          color: colors.mutedForeground,
                          fontFamily: fonts.regular,
                          textAlign: isRTL ? "right" : "left",
                        }}
                      >
                        {summary.valueLabel}
                        {source ? ` · ${t(`source.role.${source.role}`)}` : ""}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => confirmUnlink(property.core.id)}
                      testID={`unlink-property-${property.core.id}`}
                      accessibilityRole="button"
                      style={[
                        styles.unlinkButton,
                        { borderColor: colors.destructive },
                      ]}
                    >
                      <Text
                        style={{
                          color: colors.destructive,
                          fontFamily: fonts.medium,
                          textAlign: "center",
                        }}
                      >
                        {t("people.unlink")}
                      </Text>
                    </TouchableOpacity>
                    {source ? (
                      <TouchableOpacity
                        onPress={() => confirmSourceUnlink(property.core.id)}
                        testID={`unlink-source-property-${property.core.id}`}
                        accessibilityRole="button"
                        style={[
                          styles.unlinkButton,
                          { borderColor: colors.destructive },
                        ]}
                      >
                        <Text
                          style={{
                            color: colors.destructive,
                            fontFamily: fonts.medium,
                            textAlign: "center",
                          }}
                        >
                          {t("source.unlink")}
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                );
              })}
            </View>
            {profileTab === "properties" && sourcedOnly.length ? (
              <>
                <View
                  style={[
                    styles.sectionHeader,
                    { flexDirection: isRTL ? "row-reverse" : "row" },
                  ]}
                >
                  <Text
                    style={[
                      styles.sectionTitle,
                      {
                        color: colors.accent,
                        fontFamily: fonts.bold,
                        textAlign: isRTL ? "right" : "left",
                      },
                    ]}
                  >
                    {t("source.sourced_properties")}
                  </Text>
                </View>
                {sourcedOnly.map(({ source, property }) => {
                  const summary = getPropertyCardSummary(
                    property,
                    cardSummaryFormatters,
                  );
                  return (
                    <View
                      key={property.core.id}
                      style={[
                        styles.property,
                        {
                          borderColor: colors.primary,
                          backgroundColor: colors.card,
                        },
                      ]}
                    >
                      <TouchableOpacity
                        onPress={() =>
                          router.push(
                            `/property/${encodeURIComponent(property.core.id)}` as never,
                          )
                        }
                        testID={`source-property-${property.core.id}`}
                        accessibilityRole="button"
                      >
                        <Text
                          style={{
                            color: colors.foreground,
                            fontFamily: fonts.semiBold,
                            textAlign: isRTL ? "right" : "left",
                          }}
                        >
                          {projectPropertyIntent(property, language).label} ·{" "}
                          {summary.typeLabel}
                          {summary.subtypeLabel
                            ? ` · ${summary.subtypeLabel}`
                            : ""}{" "}
                          · {summary.areaLabel}
                        </Text>
                        {summary.studioAreaLabel ? (
                          <Text
                            style={{
                              color: colors.mutedForeground,
                              fontFamily: fonts.regular,
                              textAlign: isRTL ? "right" : "left",
                            }}
                          >
                            {summary.studioAreaLabel}
                          </Text>
                        ) : null}
                        <Text
                          style={{
                            color: colors.mutedForeground,
                            fontFamily: fonts.regular,
                            textAlign: isRTL ? "right" : "left",
                          }}
                        >
                          {summary.valueLabel} ·{" "}
                          {t(`source.role.${source.role}`)}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => confirmSourceUnlink(property.core.id)}
                        testID={`unlink-source-property-${property.core.id}`}
                        accessibilityRole="button"
                        style={[
                          styles.unlinkButton,
                          { borderColor: colors.destructive },
                        ]}
                      >
                        <Text
                          style={{
                            color: colors.destructive,
                            fontFamily: fonts.medium,
                            textAlign: "center",
                          }}
                        >
                          {t("source.unlink")}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  );
                })}
              </>
            ) : null}
            <ApprovedAction
              layout="block"
              icon="trash-2"
              style={{
                marginTop: 4,
                backgroundColor: "#FFF1F2",
                borderColor: "#F2B8C0",
              }}
              title={t("people.remove")}
              onPress={() => {
                if (!requirementReturnGuard) setDeleteOpen(true);
              }}
              disabled={busy || requirementReturnGuard}
              variant="danger"
              testID="person-remove"
            />
          </>
        )}
      </KeyboardAwareScrollViewCompat>

      {requirementReturnGuard ? (
        <View
          pointerEvents="auto"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          testID="requirement-return-click-guard"
          style={styles.requirementReturnGuard}
        />
      ) : null}

      <Modal
        visible={matchingChooserOpen}
        transparent
        animationType="none"
        onRequestClose={() => setMatchingChooserOpen(false)}
      >
        <View
          style={[styles.modalBackdrop, { backgroundColor: theme.color.scrim }]}
        >
          <View
            style={{
              backgroundColor: theme.color.surface,
              borderRadius: theme.radius.card,
              padding: theme.space.lg,
              gap: theme.space.md,
              maxHeight: "85%",
            }}
          >
            <Text
              accessibilityRole="header"
              style={{
                fontFamily: fonts.bold,
                color: theme.color.text,
                textAlign: isRTL ? "right" : "left",
              }}
            >
              {language === "ar"
                ? "اختر الطلب للمطابقة"
                : "Choose a request to match"}
            </Text>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: theme.space.sm }}
            >
              {requirements.map((request) => (
                <Button
                  key={request.id}
                  variant="outline"
                  title={`${projectRequirementIntent(request, language).label} · ${t(`propertyType.${request.propertyType}`)}`}
                  testID={`person-match-request-${request.id}`}
                  onPress={() => {
                    setMatchingChooserOpen(false);
                    router.push(
                      matchingTarget({
                        kind: "requirement",
                        id: request.id,
                      }) as never,
                    );
                  }}
                />
              ))}
              {!requirements.length && (
                <Button
                  title={language === "ar" ? "إضافة طلب" : "Add request"}
                  onPress={() => {
                    setMatchingChooserOpen(false);
                    actionForClassification("seeker");
                  }}
                />
              )}
            </ScrollView>
            <Button
              title={t("capture.cancel")}
              variant="outline"
              onPress={() => setMatchingChooserOpen(false)}
            />
          </View>
        </View>
      </Modal>
      <Modal
        visible={linkOpen}
        animationType="slide"
        onRequestClose={() => !linkBusy && setLinkOpen(false)}
      >
        <KeyboardAvoidingView
          style={[
            styles.container,
            { backgroundColor: colors.background, paddingTop: insets.top },
          ]}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View
            style={{
              minHeight: 64,
              paddingHorizontal: 16,
              flexDirection: isRTL ? "row-reverse" : "row",
              alignItems: "center",
              gap: 12,
            }}
          >
            <View style={{ width: 44 }} />
            <Text
              style={{
                flex: 1,
                fontFamily: fonts.bold,
                fontSize: 20,
                color: colors.foreground,
                textAlign: "center",
              }}
            >
              {t("people.link")}
            </Text>
            <TouchableOpacity
              onPress={() => setLinkOpen(false)}
              disabled={linkBusy}
              accessibilityRole="button"
              accessibilityLabel={t("capture.cancel")}
              testID="link-property-close"
              style={{
                width: 44,
                height: 44,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Feather name="x" size={26} color={colors.foreground} />
            </TouchableOpacity>
          </View>
          <Text
            style={{
              color: colors.mutedForeground,
              textAlign: "center",
              fontFamily: fonts.regular,
            }}
          >
            {language === "ar"
              ? "ربط العقار بجهة الاتصال المحددة"
              : "Link property to this contact"}
          </Text>
          <Text
            style={[
              styles.sectionTitle,
              {
                color: colors.foreground,
                fontFamily: fonts.semiBold,
                textAlign: isRTL ? "right" : "left",
                marginHorizontal: 16,
                marginTop: 12,
              },
            ]}
          >
            {language === "ar" ? "صفة العلاقة" : "Relationship role"}
          </Text>
          <ChoiceGrid
            style={[
              styles.choicesWrap,
              styles.roleChoices,
              { flexDirection: isRTL ? "row-reverse" : "row" },
            ]}
          >
            {eligibleSourceRoles.map((role) => (
              <ChoiceChip
                key={role}
                label={t(`source.role.${role}`)}
                selected={selectedSourceRole === role}
                onPress={() => !linkBusy && setSelectedSourceRole(role)}
                testID={`link-source-role-${role}`}
                role="radio"
              />
            ))}
          </ChoiceGrid>
          <TextInput
            value={propertySearch}
            onChangeText={(value) => void searchProperties(value)}
            placeholder={t("common.search")}
            placeholderTextColor={colors.mutedForeground}
            style={[inputStyle, styles.modalSearch]}
            testID="link-property-search"
            editable={!linkBusy}
          />
          <FlatList
            data={linkableProperties}
            keyExtractor={(property) => property.core.id}
            style={{ flex: 1 }}
            contentContainerStyle={{ padding: 16, gap: 12 }}
            keyboardShouldPersistTaps="handled"
            testID="link-property-list"
            initialNumToRender={12}
            windowSize={7}
            ListEmptyComponent={
              <Text
                style={{ color: colors.mutedForeground, textAlign: "center" }}
              >
                {language === "ar"
                  ? "لا توجد عقارات متاحة تطابق البحث."
                  : "No available properties match this search."}
              </Text>
            }
            renderItem={({ item: property }) => {
              const summary = getPropertyCardSummary(
                property,
                cardSummaryFormatters,
              );
              const selected = selectedProperty?.core.id === property.core.id;
              return (
                <TouchableOpacity
                  onPress={() => setSelectedProperty(property)}
                  disabled={linkBusy}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  style={[
                    styles.propertyChoice,
                    {
                      borderColor: selected ? colors.primary : colors.border,
                      backgroundColor: selected
                        ? theme.color.match
                        : colors.card,
                      flexDirection: isRTL ? "row-reverse" : "row",
                      alignItems: "center",
                      gap: 12,
                    },
                  ]}
                  testID={`link-property-choice-${property.core.id}`}
                >
                  <Feather
                    name={selected ? "check-circle" : "circle"}
                    color={selected ? colors.primary : colors.mutedForeground}
                    size={24}
                  />
                  <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
                    <Text
                      style={{
                        color: colors.foreground,
                        fontFamily: fonts.semiBold,
                        textAlign: isRTL ? "right" : "left",
                      }}
                    >
                      {summary.typeLabel}
                      {summary.subtypeLabel
                        ? ` · ${summary.subtypeLabel}`
                        : ""}{" "}
                      · {summary.areaLabel}
                    </Text>
                    <Text
                      style={{
                        color: colors.mutedForeground,
                        fontFamily: fonts.regular,
                        textAlign: isRTL ? "right" : "left",
                      }}
                    >
                      {projectPropertyIntent(property, language).label} ·{" "}
                      {summary.valueLabel}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            }}
          />
          <View
            testID="link-property-fixed-footer"
            style={{
              padding: 16,
              paddingBottom: Math.max(insets.bottom, 16),
              backgroundColor: colors.card,
              borderTopWidth: 1,
              borderColor: colors.primary,
              gap: 12,
              flexShrink: 0,
            }}
          >
            {selectedProperty ? (
              <View testID="link-property-confirmation" style={{ gap: 5 }}>
                <Text
                  style={{
                    color: colors.mutedForeground,
                    fontFamily: fonts.regular,
                    textAlign: isRTL ? "right" : "left",
                  }}
                >
                  {language === "ar" ? "العقار المختار" : "Selected property"}
                </Text>
                <Text
                  style={{
                    color: colors.foreground,
                    fontFamily: fonts.semiBold,
                    textAlign: isRTL ? "right" : "left",
                  }}
                >
                  {selectedLinkSummary?.typeLabel} ·{" "}
                  {selectedLinkSummary?.areaLabel}
                </Text>
                <Text
                  style={{
                    color: colors.mutedForeground,
                    fontFamily: fonts.regular,
                    textAlign: isRTL ? "right" : "left",
                  }}
                >
                  {selectedLinkSummary?.valueLabel}
                </Text>
              </View>
            ) : (
              <Text
                style={{
                  color: colors.mutedForeground,
                  fontFamily: fonts.regular,
                  textAlign: isRTL ? "right" : "left",
                }}
              >
                {language === "ar"
                  ? "اختر عقاراً من القائمة للربط."
                  : "Select a property to link."}
              </Text>
            )}
            {error ? (
              <Text
                accessibilityRole="alert"
                style={{ color: colors.destructive }}
              >
                {error}
              </Text>
            ) : null}
            <View
              style={{ flexDirection: isRTL ? "row-reverse" : "row", gap: 12 }}
            >
              <ApprovedAction
                title={language === "ar" ? "تأكيد الربط" : "Confirm link"}
                onPress={() => void link()}
                disabled={!selectedProperty || !selectedSourceRole || linkBusy}
                loading={linkBusy}
                testID="link-property-confirm"
              />
              <ApprovedAction
                title={t("capture.cancel")}
                onPress={() => setLinkOpen(false)}
                variant="outline"
                disabled={linkBusy}
                testID="link-property-cancel"
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal
        visible={sourceAddChooserOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSourceAddChooserOpen(false)}
      >
        <View style={[styles.modalBackdrop, { backgroundColor: "#00000055" }]}>
          <View
            style={{
              padding: 20,
              gap: 12,
              borderRadius: 20,
              backgroundColor: colors.card,
            }}
          >
            <Text
              style={{
                color: colors.foreground,
                fontFamily: fonts.bold,
                textAlign: isRTL ? "right" : "left",
              }}
            >
              {language === "ar"
                ? "اختر صفة مصدر العقار"
                : "Choose the property source role"}
            </Text>
            {eligibleSourceRoles.map((role) => (
              <ApprovedAction
                key={role}
                title={t(`source.role.${role}`)}
                onPress={() => addPropertyForRole(role)}
                variant="outline"
                style={{ flex: 0 }}
              />
            ))}
            <ApprovedAction
              title={t("capture.cancel")}
              onPress={() => setSourceAddChooserOpen(false)}
              variant="outline"
              style={{ flex: 0 }}
            />
          </View>
        </View>
      </Modal>

      <Modal
        visible={classificationChooserOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setClassificationChooserOpen(false)}
      >
        <View style={styles.overlay}>
          <View
            style={[
              styles.dialog,
              { backgroundColor: colors.card, borderColor: colors.primary },
            ]}
            testID="person-classification-action-chooser"
          >
            <Text
              style={[
                styles.sectionTitle,
                {
                  color: colors.accent,
                  fontFamily: fonts.bold,
                  textAlign: isRTL ? "right" : "left",
                },
              ]}
            >
              {language === "ar" ? "اختر الإجراء" : "Choose an action"}
            </Text>
            {person.classifications.map((classification) => (
              <Button
                key={classification}
                title={`${t(`people.classification.${classification}` as keyof Translations)} · ${primaryActionTitle(classification)}`}
                onPress={() => {
                  setClassificationChooserOpen(false);
                  actionForClassification(classification);
                }}
                variant="outline"
                testID={`person-classification-action-${classification}`}
              />
            ))}
            <Button
              title={t("capture.cancel")}
              onPress={() => setClassificationChooserOpen(false)}
              variant="outline"
            />
          </View>
        </View>
      </Modal>

      <Modal
        visible={propertyActionChooserOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setPropertyActionChooserOpen(false)}
      >
        <View style={styles.overlay}>
          <View
            style={[
              styles.dialog,
              { backgroundColor: colors.card, borderColor: colors.primary },
            ]}
            testID="person-property-action-chooser"
          >
            <Text
              style={[
                styles.sectionTitle,
                {
                  color: colors.accent,
                  fontFamily: fonts.bold,
                  textAlign: isRTL ? "right" : "left",
                },
              ]}
            >
              {language === "ar" ? "إضافة أو ربط عقار" : "Add or link property"}
            </Text>
            <Button
              title={language === "ar" ? "إضافة عقار" : "Add property"}
              onPress={() => {
                const role = selectedSourceRole;
                setPropertyActionChooserOpen(false);
                if (role && person.classifications.includes(role))
                  router.push({
                    pathname: "/capture/transaction",
                    params: {
                      mode: "offered",
                      linkPersonId: person.id,
                      sourceRole: role,
                    },
                  } as never);
              }}
              testID="person-add-property"
            />
            <Button
              title={t("people.link")}
              onPress={() => {
                const role = selectedSourceRole;
                setPropertyActionChooserOpen(false);
                void openLink(role);
              }}
              variant="outline"
              testID="person-link-existing-property"
            />
            <Button
              title={t("capture.cancel")}
              onPress={() => setPropertyActionChooserOpen(false)}
              variant="outline"
            />
          </View>
        </View>
      </Modal>

      <Modal
        visible={countryOpen}
        animationType="fade"
        transparent
        onRequestClose={() => setCountryOpen(false)}
      >
        <View
          style={[
            styles.modalBackdrop,
            { backgroundColor: `${colors.foreground}59` },
          ]}
        >
          <View
            style={[styles.countryPicker, { backgroundColor: colors.card }]}
          >
            <Text
              style={[
                styles.countryTitle,
                {
                  color: colors.foreground,
                  fontFamily: fonts.bold,
                  textAlign: isRTL ? "right" : "left",
                },
              ]}
            >
              {t("people.country")}
            </Text>
            {PHONE_COUNTRIES.map((country) => (
              <TouchableOpacity
                key={country.code}
                onPress={() => {
                  setPhoneCountry(country.code);
                  setCountryOpen(false);
                }}
                accessibilityRole="radio"
                accessibilityState={{ selected: phoneCountry === country.code }}
                style={[
                  styles.countryChoice,
                  {
                    borderBottomColor: colors.border,
                    flexDirection: isRTL ? "row-reverse" : "row",
                  },
                ]}
                testID={`person-edit-phone-country-${country.code}`}
              >
                <Text
                  style={[
                    styles.countryName,
                    {
                      color: colors.foreground,
                      fontFamily: fonts.medium,
                      textAlign: isRTL ? "right" : "left",
                    },
                  ]}
                >
                  {t(country.translationKey)}
                </Text>
                <Text
                  style={{
                    color: colors.mutedForeground,
                    fontFamily: fonts.regular,
                  }}
                >
                  {country.code} +{country.dialCode}
                </Text>
              </TouchableOpacity>
            ))}
            <Button
              title={t("capture.cancel")}
              onPress={() => setCountryOpen(false)}
              variant="outline"
              testID="person-edit-country-picker-cancel"
            />
          </View>
        </View>
      </Modal>

      <Modal
        visible={deleteOpen}
        transparent
        animationType="fade"
        onRequestClose={() => !busy && setDeleteOpen(false)}
      >
        <View style={styles.overlay}>
          <View
            style={[
              styles.dialog,
              { backgroundColor: colors.card, borderColor: colors.primary },
            ]}
            accessibilityRole="alert"
            testID="person-remove-dialog"
          >
            <Text
              style={[
                styles.sectionTitle,
                { color: colors.accent, fontFamily: fonts.bold },
              ]}
            >
              {t("people.remove_title")}
            </Text>
            <Text
              style={{
                color: colors.mutedForeground,
                fontFamily: fonts.regular,
              }}
            >
              {t("people.remove_message")}
            </Text>
            <Button
              title={t("capture.cancel")}
              onPress={() => setDeleteOpen(false)}
              variant="outline"
              disabled={busy}
              testID="person-remove-cancel"
            />
            <Button
              title={t("people.remove_confirm")}
              onPress={() => void remove()}
              variant="outline"
              loading={busy}
              testID="person-remove-confirm"
            />
          </View>
        </View>
      </Modal>

      <Modal
        visible={sourceUnlinkId !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setSourceUnlinkId(null)}
      >
        <View style={styles.overlay}>
          <View
            style={[
              styles.dialog,
              { backgroundColor: colors.card, borderColor: colors.primary },
            ]}
            accessibilityRole="alert"
            testID="person-source-unlink-dialog"
          >
            <Text
              style={[
                styles.sectionTitle,
                {
                  color: colors.accent,
                  fontFamily: fonts.bold,
                  textAlign: isRTL ? "right" : "left",
                },
              ]}
            >
              {t("source.unlink_title")}
            </Text>
            <Text
              style={{
                color: colors.mutedForeground,
                fontFamily: fonts.regular,
                textAlign: isRTL ? "right" : "left",
              }}
            >
              {t("source.unlink_message")}
            </Text>
            <Button
              title={t("source.unlink_cancel")}
              onPress={() => setSourceUnlinkId(null)}
              variant="outline"
              testID="person-source-unlink-cancel"
            />
            <Button
              title={t("source.unlink_confirm")}
              onPress={() =>
                sourceUnlinkId && void unlinkSource(sourceUnlinkId)
              }
              variant="outline"
              testID="person-source-unlink-confirm"
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

function PersonCircleInvite({ person }: { person: Person }) {
  const [open, setOpen] = useState(false);
  const { language } = useI18n();
  return (
    <View style={{ marginTop: 12 }}>
      <Button
        testID="person-circle-invite"
        variant="outline"
        title={
          language === "ar" ? "دعوة لدائرة الثقة" : "Invite to Trust Circle"
        }
        onPress={() => setOpen(true)}
      />
      {open && (
        <CircleInviteComposer person={person} onClose={() => setOpen(false)} />
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: "center", padding: 24, gap: 20 },
  header: {
    direction: "ltr",
    minHeight: 72,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerTitle: { flex: 1, fontSize: 16, textAlign: "center" },
  headerSide: { minWidth: 64 },
  headerActions: { alignItems: "center", justifyContent: "flex-end", gap: 8 },
  headerAction: { minHeight: 44, justifyContent: "center" },
  content: { padding: 16, gap: 16 },
  name: { fontSize: 23 },
  phone: { fontSize: 15 },
  input: {
    minHeight: 54,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    fontSize: 16,
  },
  phoneRow: { gap: 8 },
  phoneInput: { flex: 1 },
  countryButton: {
    minHeight: 54,
    justifyContent: "center",
    paddingHorizontal: 10,
    borderWidth: 1,
    borderRadius: 10,
  },
  notes: { minHeight: 110, paddingTop: 14, textAlignVertical: "top" },
  choicesWrap: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  actions: { gap: 10 },
  secondaryActions: { direction: "ltr", gap: 10 },
  requirementActions: { flexWrap: "wrap" },
  requirementAction: { flexGrow: 1, flexBasis: 120 },
  flex: { flex: 1 },
  ltrText: { writingDirection: "ltr", direction: "ltr", textAlign: "left" },
  note: { padding: 14, borderRadius: 10, lineHeight: 22 },
  confirmation: {
    alignSelf: "flex-start",
    maxWidth: "100%",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  roleChoices: { paddingHorizontal: 20, paddingTop: 8 },
  confirmLink: {
    marginTop: 10,
    padding: 14,
    borderWidth: 1,
    borderRadius: 12,
    gap: 10,
  },
  requirementCard: { borderWidth: 1, borderRadius: 12, padding: 14, gap: 8 },
  requirementTitle: { fontSize: 17 },
  sectionHeader: { justifyContent: "space-between", alignItems: "center" },
  raisedAction: {
    shadowColor: theme.color.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 3,
    elevation: 2,
  },
  sectionTitle: { fontSize: 18, width: "100%" },
  property: { borderWidth: 1, borderRadius: 10, padding: 14, gap: 12 },
  unlinkButton: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 10,
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  modalSearch: { margin: 16 },
  propertyChoice: {
    minHeight: 88,
    padding: 14,
    borderWidth: 1,
    borderRadius: 12,
  },
  modalBackdrop: { flex: 1, justifyContent: "center", padding: 24 },
  countryPicker: { borderRadius: 14, padding: 16, gap: 4 },
  countryTitle: { fontSize: 20, marginBottom: 8 },
  countryChoice: {
    minHeight: 50,
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
  },
  countryName: { flex: 1 },
  overlay: {
    flex: 1,
    backgroundColor: "rgba(10,29,31,.45)",
    justifyContent: "center",
    padding: 24,
  },
  requirementReturnGuard: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 1000,
    elevation: 1000,
  },
  dialog: { borderWidth: 1, borderRadius: 12, padding: 20, gap: 14 },
});
