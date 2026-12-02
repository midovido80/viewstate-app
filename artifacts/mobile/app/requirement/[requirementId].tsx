import { VisualThemeContext } from "@/contexts/VisualThemeContext";
import { Text } from "@/components/AppText";
import { WorkspaceHeader } from "@/components/next/WorkspaceHeader";
import { pilot2Theme as theme } from "@/constants/pilot2Theme";
import { RequestBudgetFields } from "@/components/people/RequestBudgetFields";
import {
  getBuiltPropertySector,
  getRequirementPropertyTypes,
  type PropertySectorFilter,
} from "@/services/propertySectorSelection";
import { ImportCancelActions } from "@/components/ImportCancelActions";
import { withActiveImport } from "@/services/importLifecycle";
import { Feather } from "@expo/vector-icons";
import { RequestSection } from "@/components/RequestSection";
import { migrateRequestDraft } from "@/services/requestDraftMigration";
import { RequestReview } from "@/components/RequestReview";
import {
  RequirementServiceGroup,
  RequirementServiceRow,
} from "@/components/RequirementServiceRows";
import { useRealAccount } from "@/contexts/RealAccountContext";
import { setCircleRequirementMatching } from "@/services/circleMatchingApi";
import { importedSessionIdentity } from "@/services/importFormSessions";
import { useDraftBack, useLocalFormDraft } from "@/hooks/useDraftBack";
import { KitchenFields } from "@/components/KitchenFields";
import { kitchensApply, type KitchenSpec } from "@workspace/property-domain";
import {
  hasOfficeRequirementServices,
  type CommercialRequirementServices as CommercialServices,
} from "@workspace/property-domain";
import { CommercialRequirementServices } from "@/components/CommercialRequirementServices";
import { commercialServicesSummary } from "@/services/commercialRequirementPresentation";
import { TextInput } from "@/components/FormField";
import { useUserData } from "@/contexts/UserDataContext";
import {
  RequiredField,
  RequiredFormProvider,
  RequiredFormHint,
  useRequiredForm,
} from "@/components/RequiredForm";
import {
  commercialProperty,
  residentialUnit,
  requirementCompletionFields,
  withExplicitCountChoice,
} from "@/services/requiredMatchingFields";
import { NearbyServicesSelector } from "@/components/NearbyServicesSelector";
import {
  COMMERCIAL_NEARBY_SERVICES,
  DEMO_NEARBY_SERVICES,
} from "@/services/propertyDemoCatalog";
import {
  navigationButtonStyle,
  navigationButtonTextStyle,
} from "@/constants/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Pressable,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import {
  parseFloorUse,
  getFloorTypeLabel,
} from "@/services/propertySectorSelection";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useScreenInsets } from "@/hooks/useScreenInsets";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import {
  PROPERTY_TYPES,
  type CatalogPreference,
  type FloorUse,
  type PropertyType,
  type RequirementOccupancy,
  type RequirementPurpose,
  type RequirementRentalPeriodId,
  type ResidentialAmenity,
  type SeekerRequirement,
} from "@workspace/property-domain";
import { Button } from "@/components/Button";
import { ChoiceTile as ChoiceChip, ChoiceGrid } from "@/components/FormChoices";
import { KuwaitAreaSelector } from "@/components/KuwaitAreaSelector";
import { NumericQuickPick } from "@/components/NumericQuickPick";
import { RequirementCatalogPreferences } from "@/components/RequirementCatalogPreferences";
import { KeyboardAwareScrollViewCompat } from "@/components/KeyboardAwareScrollViewCompat";
import { useColors } from "@/hooks/useColors";
import { useI18n } from "@/contexts/I18nContext";
import { formatPrice, MARKET_CONFIG } from "@/constants/market";
import { generateDomainId } from "@/services/identity";

import {
  buildPersonRequirement,
  formValuesFromRequirement,
  parseOptionalRequirementNumber,
  type RequirementFormValues,
} from "@/services/personRequirementWorkflow";
import { localizedRequirementIssue } from "@/services/requirementIssueMessage";
import {
  retryRequirementNavigation,
  retryRequirementReadback,
  RequirementRouteGeneration,
  savePersonRequirement,
  shouldRenderRequirementRecoveryControls,
  tryStartRequirementSave,
  verifyUncertainRequirementWrite,
} from "@/services/requirementSaveOutcome";
import {
  getGenericRequirementApartmentSubtype,
  getGenericRequirementApartmentSubtypePreference,
  parseGenericRequirementApartmentSubtype,
  getRequirementCatalogFields,
  getRequirementPresentationFields,
  type GenericRequirementApartmentSubtype,
} from "@/services/requirementFieldMap";
import {
  getPropertyFormRoute,
  getRequirementEditFormTarget,
} from "@/services/propertyFormRoutes";
import { getAreaById } from "@/constants/kuwait-areas";
import { getApplicablePropertyFormFields } from "@/services/propertyFormCatalog";
import { projectRequirementIntent } from "@/services/recordIntentPresentation";
import {
  canHydrateStudioRequirement,
  getWantedApartmentSubtypeLabel,
  getWantedStudioContextRows,
  getWantedStudioDisplayRows,
  isWantedStudio,
} from "@/services/propertyDetailPresentation";

const RENT_SERVICES = ["swimmingPool", "gym", "seaView"] as const;
const AMENITY_LABELS: Record<string, { en: string; ar: string }> = {
  swimmingPool: { en: "Swimming pool", ar: "مسبح" },
  gym: { en: "Gym", ar: "نادي رياضي" },
  seaView: { en: "Sea view", ar: "إطلالة بحرية" },
  centralAC: { en: "Central A/C", ar: "تكييف مركزي" },
  private_roof: { en: "Private roof", ar: "سطح خاص" },
};
for (const [id, en, ar] of [
  ["heating", "Heating", "تدفئة"],
  ["balcony", "Balcony", "بلكونة"],
  ["maid_room", "Maid room", "غرفة خادمة"],
  ["laundry_room", "Laundry room", "غرفة غسيل"],
  ["solar_heater", "Solar heater", "سخان شمسي"],
  ["elevator", "Elevator", "مصعد"],
  ["garden", "Garden", "حديقة"],
  ["security_guard", "Security / Guard", "أمن وحراسة"],
  ["bbq_area", "BBQ area", "منطقة شواء"],
  ["hasPool", "Swimming pool", "مسبح"],
  ["hasWaterfront", "Waterfront", "واجهة مائية"],
  ["hasColdStorage", "Cold storage", "تخزين بارد"],
] as const)
  AMENITY_LABELS[id] = { en, ar };
const localizedPreferenceName = (
  value: string,
  language: string,
  propertyType: PropertyType,
  floorUse?: FloorUse,
) =>
  AMENITY_LABELS[value]?.[language === "ar" ? "ar" : "en"] ??
  (
    {
      Bedrooms: language === "ar" ? "غرف النوم" : "Bedrooms",
      Bathrooms: language === "ar" ? "الحمامات" : "Bathrooms",
      "Master bedrooms": language === "ar" ? "غرف ماستر" : "Master bedrooms",
      "Living rooms": language === "ar" ? "غرف المعيشة" : "Living rooms",
      "Driver room": language === "ar" ? "غرفة سائق" : "Driver room",
    } as Record<string, string>
  )[value] ??
  getRequirementCatalogFields(propertyType, floorUse).find(
    (field) => field.field === value,
  )?.label[language === "ar" ? 1 : 0] ??
  (value === "centralAC"
    ? language === "ar"
      ? "تكييف مركزي"
      : "Central A/C"
    : value);
type AreaMode = "specific_areas" | "all_kuwait";
type Extension = {
  preferredAreaMode?: AreaMode;
  masterBedroomsMinimum?: number;
  driverRoom?: boolean;
  preferredAmenityExclusions?: readonly ResidentialAmenity[];
};
type NumberField =
  | "bedroomsMinimum"
  | "bathroomsMinimum"
  | "masterBedroomsMinimum"
  | "livingRoomCount"
  | "parkingSpaceCount"
  | "floorNumber"
  | "builtUpAreaSquareMeters";

export function getStudioRequirementRouteTarget(
  requirementId: string,
  studio: boolean,
  hydratable: boolean,
):
  | { readonly kind: "studio"; readonly href: string }
  | { readonly kind: "blocked" }
  | { readonly kind: "generic" } {
  const target = getRequirementEditFormTarget(
    requirementId,
    "",
    studio,
    hydratable,
  );
  if (target.kind === "generic") return { kind: "generic" };
  return target;
}

const isResidential = (type: PropertyType, floorUse?: FloorUse) =>
  ["apartment", "house", "villa", "chalet"].includes(type) ||
  (type === "floor" && floorUse === "residential");
let catalogInvalidBridge: (field: string, invalid: boolean) => void = () =>
  undefined;

export default function RequirementEditor() {
  return (
    <VisualThemeContext.Provider value="pilot2">
      <RequirementEditorContent />
    </VisualThemeContext.Provider>
  );
}

function RequirementEditorContent() {
  const { importId } = useLocalSearchParams<{ importId?: string | string[] }>();
  const key =
    typeof importId === "string"
      ? importId
      : Array.isArray(importId)
        ? importId[0]
        : undefined;
  return <RequirementForm key={key ? `import:${key}` : "original"} />;
}
function RequirementForm() {
  const { store, storage } = useUserData();
  const {
    requirementId,
    seekerId,
    edit,
    purpose: purposeParam,
    propertyType: propertyTypeParam,
    apartmentSubtype: apartmentSubtypeParam,
    floorUse: floorUseParam,
    propertyUse: propertyUseParam,
    importId,
  } = useLocalSearchParams<{
    importId?: string;
    requirementId: string | string[];
    seekerId?: string | string[];
    edit?: string | string[];
    purpose?: string | string[];
    propertyType?: string | string[];
    apartmentSubtype?: string | string[];
    floorUse?: string | string[];
    propertyUse?: string | string[];
  }>();
  const routeRequirementId = Array.isArray(requirementId)
    ? requirementId[0]
    : requirementId;
  const editing = routeRequirementId !== "new";
  const router = useRouter();
  const colors = useColors();
  const insets = useScreenInsets();
  const { t, language, isRTL, fonts } = useI18n();
  const ownerFromRoute = Array.isArray(seekerId) ? seekerId[0] : seekerId;
  const routePurpose = Array.isArray(purposeParam)
    ? purposeParam[0]
    : purposeParam;
  const routePropertyType = Array.isArray(propertyTypeParam)
    ? propertyTypeParam[0]
    : propertyTypeParam;
  const routeApartmentSubtype = Array.isArray(apartmentSubtypeParam)
    ? apartmentSubtypeParam[0]
    : apartmentSubtypeParam;
  const initialFloorUse = parseFloorUse(
    Array.isArray(floorUseParam) ? floorUseParam[0] : floorUseParam,
  );
  const initialPurpose: RequirementPurpose =
    routePurpose === "buy" || routePurpose === "rent" ? routePurpose : "rent";
  const initialPropertyType: PropertyType = PROPERTY_TYPES.includes(
    routePropertyType as PropertyType,
  )
    ? (routePropertyType as PropertyType)
    : "apartment";
  const initialApartmentSubtype:
    GenericRequirementApartmentSubtype | undefined =
    parseGenericRequirementApartmentSubtype(routeApartmentSubtype);
  const hasExplicitCatalogSelection =
    (routePurpose === "rent" || routePurpose === "buy") &&
    PROPERTY_TYPES.includes(routePropertyType as PropertyType) &&
    (routePropertyType !== "apartment" ||
      initialApartmentSubtype !== undefined);
  const startsAtSpecifications = editing || hasExplicitCatalogSelection;
  const scopeKey = editing
    ? `requirement:${routeRequirementId}`
    : `requirement:new:${ownerFromRoute ?? "missing"}`;
  const [baseline, setBaseline] = useState<SeekerRequirement | null>(null);
  const [recordLoaded, setRecordLoaded] = useState(false);
  const [step, setStep] = useState(startsAtSpecifications ? 4 : 0);
  const [showCatalogBackControls, setShowCatalogBackControls] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [reviewEdit, setReviewEdit] = useState(false);
  const [purpose, setPurpose] = useState<RequirementPurpose>(initialPurpose);
  const [propertyType, setPropertyType] =
    useState<PropertyType>(initialPropertyType);
  const [apartmentSubtype, setApartmentSubtype] = useState<
    GenericRequirementApartmentSubtype | undefined
  >(initialApartmentSubtype);
  const [floorUse, setFloorUse] = useState<FloorUse | undefined>(
    initialPropertyType === "floor" ? initialFloorUse : undefined,
  );
  const initialPropertyUse = parseFloorUse(
    Array.isArray(propertyUseParam) ? propertyUseParam[0] : propertyUseParam,
  );
  const [propertyUse, setPropertyUse] = useState<FloorUse | undefined>(
    initialPropertyUse,
  );
  const [typeSector, setTypeSector] = useState<PropertySectorFilter>(
    () =>
      getBuiltPropertySector(
        initialPropertyType,
        initialFloorUse ?? initialPropertyUse,
      ) ?? "all",
  );
  useEffect(() => {
    const current = getBuiltPropertySector(
      propertyType,
      floorUse ?? propertyUse,
    );
    if (current) setTypeSector(current);
  }, [propertyType, floorUse, propertyUse]);
  const [ownerName, setOwnerName] = useState("");
  useEffect(() => {
    let active = true;
    setOwnerName("");
    if (ownerFromRoute)
      void store.getPerson(ownerFromRoute).then(
        (person) => {
          if (active) setOwnerName(person?.name ?? "");
        },
        () => {},
      );
    return () => {
      active = false;
    };
  }, [ownerFromRoute, store]);
  const [areaMode, setAreaMode] = useState<AreaMode | undefined>();
  const [areas, setAreas] = useState<string[]>([]);
  const [bedrooms, setBedrooms] = useState("");
  const [bathrooms, setBathrooms] = useState("");
  const [masterBedrooms, setMasterBedrooms] = useState("");
  const [kitchenDraftInvalid, setKitchenDraftInvalid] = useState(false);
  const [kitchens, setKitchens] = useState<
    readonly KitchenSpec[] | undefined
  >();
  const [occupancy, setOccupancy] = useState<
    RequirementOccupancy | undefined
  >();
  const [livingRooms, setLivingRooms] = useState("");
  const [parking, setParking] = useState("");
  const [floorNumber, setFloorNumber] = useState("");
  const [requiredArea, setRequiredArea] = useState("");
  const [driverRoom, setDriverRoom] = useState<boolean | undefined>();
  const [catalog, setCatalog] = useState<readonly CatalogPreference[]>([]);
  const [invalidCatalogFields, setInvalidCatalogFields] = useState<
    ReadonlySet<string>
  >(new Set());
  const [amenities, setAmenities] = useState<readonly ResidentialAmenity[]>([]);
  const [excludedAmenities, setExcludedAmenities] = useState<
    readonly ResidentialAmenity[]
  >([]);
  const [services, setServices] = useState<string[]>([]);
  const [centralACPreference, setCentralACPreference] = useState<
    boolean | undefined
  >();
  const [unspecified, setUnspecified] = useState<
    NonNullable<SeekerRequirement["unspecifiedFields"]>
  >([]);
  const [minimum, setMinimum] = useState("");
  const [maximum, setMaximum] = useState("");
  const [cadence, setCadence] = useState<RequirementRentalPeriodId | undefined>(
    "monthly",
  );
  const [notes, setNotes] = useState("");
  const [commercialActivity, setCommercialActivity] = useState("");
  const [commercialServices, setCommercialServices] =
    useState<CommercialServices>({});
  const [automaticNumberCount, setAutomaticNumberCount] = useState("");
  const [bathroomsEnabled, setBathroomsEnabled] = useState(false);
  const [kitchenEnabled, setKitchenEnabled] = useState(false);
  const [nearbyServices, setNearbyServices] = useState<readonly string[]>([]);
  const draftId = useRef(editing ? routeRequirementId : generateDomainId());
  const studioForwardedId = useRef<string | null>(null);
  const newStudioForwardedKey = useRef<string | null>(null);
  const saveFlight = useRef(false);
  const confirmedRequirement = useRef<SeekerRequirement | null>(null);
  const uncertainRequirement = useRef<SeekerRequirement | null>(null);
  const editConflictRequirement = useRef<SeekerRequirement | null>(null);
  const routeGeneration = useRef(new RequirementRouteGeneration());
  const [recoveryAction, setRecoveryAction] = useState<
    "readback" | "navigation" | "verify" | "edit_conflict" | null
  >(null);

  useLayoutEffect(() => {
    routeGeneration.current.advance();
    saveFlight.current = false;
    confirmedRequirement.current = null;
    uncertainRequirement.current = null;
    editConflictRequirement.current = null;
    setRecoveryAction(null);
    setSaving(false);
    return () => {
      routeGeneration.current.advance();
    };
  }, [editing, routeRequirementId, ownerFromRoute]);

  useEffect(() => {
    setBaseline(null);
    setRecordLoaded(!editing);
    setError("");
    setStep(startsAtSpecifications ? 4 : 0);
    setShowCatalogBackControls(false);
    setInvalidCatalogFields(new Set());
    confirmedRequirement.current = null;
    uncertainRequirement.current = null;
    editConflictRequirement.current = null;
    setRecoveryAction(null);
    draftId.current = editing ? routeRequirementId : generateDomainId();
    setPurpose(initialPurpose);
    setPropertyType(initialPropertyType);
    setApartmentSubtype(initialApartmentSubtype);
    setFloorUse(initialPropertyType === "floor" ? initialFloorUse : undefined);
    setAreaMode(undefined);
    setAreas([]);
    setBedrooms("");
    setBathrooms("");
    setMasterBedrooms("");
    setLivingRooms("");
    setParking("");
    setFloorNumber("");
    setRequiredArea("");
    setUnspecified([]);
    setPropertyUse(initialPropertyUse);
    setCommercialActivity("");
    setCommercialServices({});
    setAutomaticNumberCount("");
    setBathroomsEnabled(false);
    setKitchenEnabled(false);
    setNearbyServices([]);
    setDriverRoom(undefined);
    setCatalog([
      ...getGenericRequirementApartmentSubtypePreference(
        initialApartmentSubtype,
      ),
    ]);
    setAmenities([]);
    setExcludedAmenities([]);
    setServices([]);
    setCentralACPreference(undefined);
    setMinimum("");
    setMaximum("");
    setCadence("monthly");
    setNotes("");
    if (!editing) return;
    let cancelled = false;
    void store
      .getRequirement(routeRequirementId)
      .then((record) => {
        if (cancelled) return;
        if (!record) {
          setRecordLoaded(true);
          return;
        }
        setBaseline(record);
        setUnspecified(record.unspecifiedFields ?? []);
        setRecordLoaded(true);
        const form = formValuesFromRequirement(
          record,
        ) as RequirementFormValues & Extension;
        const savedApartmentSubtype = getGenericRequirementApartmentSubtype(
          form.catalogPreferences,
        );
        setApartmentSubtype(savedApartmentSubtype);
        const number = (field: NumberField) => {
          const item = form.catalogPreferences?.find(
            (value) => value.field === field && value.kind === "number",
          );
          return item?.kind === "number" ? String(item.value) : "";
        };
        setPropertyUse(form.propertyUse);
        setPurpose(form.purpose);
        setPropertyType(form.propertyType);
        setFloorUse(form.floorUse);
        setAreas([...form.preferredAreaIds]);
        setAreaMode(
          (record as SeekerRequirement & Extension).preferredAreaMode ??
            (record.preferredAreaIds.length ? "specific_areas" : undefined),
        );
        setBedrooms(
          form.bedroomsMinimum === undefined
            ? ""
            : String(form.bedroomsMinimum),
        );
        setBathrooms(
          form.bathroomsMinimum === undefined
            ? ""
            : String(form.bathroomsMinimum),
        );
        setMasterBedrooms(
          (record as SeekerRequirement & Extension).masterBedroomsMinimum ===
            undefined
            ? ""
            : String(
                (record as SeekerRequirement & Extension).masterBedroomsMinimum,
              ),
        );
        setLivingRooms(number("livingRoomCount"));
        setParking(number("parkingSpaceCount"));
        setFloorNumber(number("floorNumber"));
        setRequiredArea(number("builtUpAreaSquareMeters"));
        setDriverRoom((record as SeekerRequirement & Extension).driverRoom);
        const legacyMaid =
          form.catalogPreferences?.some(
            (item) =>
              item.field === "hasMaidRoom" &&
              item.kind === "feature" &&
              item.value,
          ) === true;
        setCatalog(
          (form.catalogPreferences ?? []).filter(
            (item) =>
              ![
                "livingRoomCount",
                "parkingSpaceCount",
                "floorNumber",
                "builtUpAreaSquareMeters",
                "hasMaidRoom",
              ].includes(item.field),
          ),
        );
        setAmenities([
          ...(record.preferredAmenities ?? []),
          ...(legacyMaid ? ["maid_room" as const] : []),
        ]);
        setServices(
          RENT_SERVICES.flatMap((value) =>
            form[value] === true
              ? [value]
              : form[value] === false
                ? [`${value}:excluded`]
                : [],
          ),
        );
        setCentralACPreference(form.centralAC);
        setExcludedAmenities([
          ...((record as SeekerRequirement & Extension)
            .preferredAmenityExclusions ?? []),
        ]);
        const legacyActivity = form.catalogPreferences?.find(
          (item) =>
            item.field === "commercialActivity" && item.kind === "choice",
        );
        const legacyActivityLabels: Record<string, readonly [string, string]> =
          {
            office: ["Office", "مكتب"],
            retail: ["Retail", "تجزئة"],
            restaurant: ["Restaurant", "مطعم"],
            clinic: ["Clinic", "عيادة"],
            warehouse: ["Warehouse", "مستودع"],
          };
        setCommercialActivity(
          form.commercialActivity ??
            (legacyActivity?.kind === "choice"
              ? (legacyActivityLabels[legacyActivity.value]?.[
                  language === "ar" ? 1 : 0
                ] ?? legacyActivity.value)
              : ""),
        );
        setCommercialServices(
          form.commercialServices
            ? { ...form.commercialServices, automaticNumberCount: undefined }
            : {},
        );
        setAutomaticNumberCount(
          form.commercialServices?.automaticNumberCount === undefined
            ? ""
            : String(form.commercialServices.automaticNumberCount),
        );
        setBathroomsEnabled(form.commercialServices?.bathrooms !== undefined);
        setKitchenEnabled(form.commercialServices?.kitchen !== undefined);
        setKitchens(form.kitchens);
        setOccupancy(form.occupancy);
        setCadence(form.rentalPeriodId);
        setMinimum(
          form.minimumBudget === undefined ? "" : String(form.minimumBudget),
        );
        setMaximum(
          form.maximumBudget === undefined ? "" : String(form.maximumBudget),
        );
        setNotes(form.notes);
        setNearbyServices(form.preferredNearbyServices ?? []);
      })
      .catch(() => {
        if (cancelled) return;
        setError(
          language === "ar"
            ? "تعذر تحميل المتطلب المطلوب."
            : "The requested Requirement could not be loaded.",
        );
        setRecordLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [
    editing,
    routeRequirementId,
    ownerFromRoute,
    initialPurpose,
    initialPropertyType,
    initialApartmentSubtype,
    initialFloorUse,
    startsAtSpecifications,
  ]);

  const editRequested = (Array.isArray(edit) ? edit[0] : edit) === "1";
  useEffect(() => {
    if (
      editing ||
      routePropertyType !== "apartment" ||
      routeApartmentSubtype !== "studio"
    )
      return;
    const key = `${ownerFromRoute ?? ""}:${routePurpose ?? ""}`;
    if (newStudioForwardedKey.current === key) return;
    const target = getPropertyFormRoute({
      mode: "wanted",
      transaction: initialPurpose === "buy" ? "sale" : "rent",
      propertyType: "apartment",
      apartmentSubtype: "studio",
      ...(ownerFromRoute ? { seekerId: ownerFromRoute } : {}),
    });
    if (target.kind === "studio") {
      newStudioForwardedKey.current = key;
      router.replace({
        pathname: target.pathname,
        params: target.params,
      } as never);
    }
  }, [
    editing,
    routePropertyType,
    routeApartmentSubtype,
    ownerFromRoute,
    routePurpose,
    initialPurpose,
    router,
  ]);

  useEffect(() => {
    if (
      !editRequested ||
      !recordLoaded ||
      !baseline ||
      !isWantedStudio(baseline)
    )
      return;
    const target = getStudioRequirementRouteTarget(
      baseline.id,
      true,
      canHydrateStudioRequirement(baseline),
    );
    if (target.kind === "studio" && studioForwardedId.current !== baseline.id) {
      studioForwardedId.current = baseline.id;
      router.replace(target.href as never);
    }
  }, [editRequested, recordLoaded, baseline, router]);

  const catalogWithCore = useMemo(() => {
    const applicable = new Set(
      getApplicablePropertyFormFields(
        propertyType,
        floorUse,
        apartmentSubtype,
      ).map((field) => field.field),
    );
    const values = catalog.filter(
      (item) =>
        ![
          "livingRoomCount",
          "parkingSpaceCount",
          "floorNumber",
          "builtUpAreaSquareMeters",
        ].includes(item.field) &&
        !(
          commercialProperty(propertyType, { floorUse, propertyUse }) &&
          ["intendedUse", "commercialActivity"].includes(item.field)
        ),
    );
    const numeric = (
      field: NumberField,
      value: string,
      comparison: "minimum" | "exact",
    ) => {
      const parsed = parseOptionalRequirementNumber(value, {
        integer:
          comparison !== "minimum" || field !== "builtUpAreaSquareMeters",
      });
      return parsed.ok && parsed.value !== undefined
        ? [{ field, kind: "number" as const, comparison, value: parsed.value }]
        : [];
    };
    return [
      ...values,
      ...(applicable.has("livingRoomCount")
        ? numeric("livingRoomCount", livingRooms, "minimum")
        : []),
      ...((
        commercialProperty(propertyType, { floorUse, propertyUse })
          ? commercialServices.parkingTypes?.includes("private")
          : applicable.has("parkingSpaceCount")
      )
        ? numeric("parkingSpaceCount", parking, "minimum")
        : []),
      ...(applicable.has("floorNumber")
        ? numeric("floorNumber", floorNumber, "exact")
        : []),
      ...(applicable.has("builtUpAreaSquareMeters") ||
      commercialProperty(propertyType, { floorUse, propertyUse })
        ? numeric("builtUpAreaSquareMeters", requiredArea, "minimum")
        : []),
    ];
  }, [
    catalog,
    livingRooms,
    parking,
    floorNumber,
    requiredArea,
    propertyType,
    floorUse,
    propertyUse,
    apartmentSubtype,
    commercialServices.parkingTypes,
  ]);

  const candidate = () => {
    if (
      editing &&
      (!recordLoaded || !baseline || baseline.id !== routeRequirementId)
    )
      return {
        ok: false as const,
        message:
          language === "ar"
            ? "تعذر تحميل المتطلب المطلوب."
            : "The requested Requirement could not be loaded.",
      };
    const ownerId = baseline?.seekerId ?? ownerFromRoute;
    const parse = (value: string, integer = true) =>
      parseOptionalRequirementNumber(value, { integer });
    const min = parse(minimum, false);
    const max = parse(maximum, false);
    const beds = parse(bedrooms);
    const baths = parse(bathrooms);
    const masters = parse(masterBedrooms);
    const builtArea = parse(requiredArea, false);
    const commercial = commercialProperty(propertyType, {
      floorUse,
      propertyUse,
    });
    const office = hasOfficeRequirementServices(propertyType, floorUse);
    const count = parse(automaticNumberCount);
    if (
      commercial &&
      commercialServices.parkingTypes?.includes("private") &&
      !parse(parking).ok
    )
      return {
        ok: false as const,
        message:
          language === "ar"
            ? "أدخل عددًا صحيحًا للمواقف الخاصة."
            : "Enter a valid whole number for private parking.",
      };
    if (
      office &&
      (!count.ok ||
        (bathroomsEnabled && !commercialServices.bathrooms) ||
        (kitchenEnabled && !commercialServices.kitchen))
    )
      return {
        ok: false as const,
        message:
          language === "ar"
            ? "صحح عدد الأرقام الآلية واختر خاص أو مشترك للخدمات المحددة."
            : "Correct the PACI count and choose private or shared for selected facilities.",
      };
    if (!areaMode)
      return {
        ok: false as const,
        message:
          language === "ar" ? "اختر نطاق المناطق." : "Choose an area scope.",
      };
    if (propertyType === "floor" && !floorUse)
      return {
        ok: false as const,
        message:
          language === "ar" ? "اختر استخدام الدور." : "Choose the floor use.",
      };
    if (areaMode === "specific_areas" && !areas.length)
      return {
        ok: false as const,
        message:
          language === "ar"
            ? "اختر منطقة واحدة على الأقل."
            : "Select at least one area.",
      };
    if (
      !min.ok ||
      !max.ok ||
      !beds.ok ||
      !baths.ok ||
      !masters.ok ||
      !builtArea.ok ||
      invalidCatalogFields.size > 0
    )
      return {
        ok: false as const,
        message:
          language === "ar" ? "أدخل أرقاماً صالحة." : "Enter valid numbers.",
      };
    const values = {
      unspecifiedFields: unspecified,
      purpose,
      propertyType,
      preferredAreaIds: areaMode === "all_kuwait" ? [] : areas,
      preferredAreaMode: areaMode,
      minimumBudget: min.value,
      maximumBudget: max.value,
      currencyCode: MARKET_CONFIG.currencyCode,
      notes,
      ...(kitchensApply(propertyType, floorUse ?? propertyUse) &&
      kitchens !== undefined
        ? { kitchens }
        : {}),
      preferredNearbyServices: nearbyServices,
      ...(commercialActivity.trim() && commercial
        ? { commercialActivity: commercialActivity.trim() }
        : {}),
      ...(commercial
        ? {
            commercialServices: {
              ...(office
                ? commercialServices
                : { parkingTypes: commercialServices.parkingTypes }),
              ...(office && count.ok && count.value !== undefined
                ? { automaticNumberCount: count.value }
                : {}),
            },
          }
        : {}),
      ...(beds.value !== undefined ? { bedroomsMinimum: beds.value } : {}),
      ...(baths.value !== undefined ? { bathroomsMinimum: baths.value } : {}),
      ...(masters.value !== undefined
        ? { masterBedroomsMinimum: masters.value }
        : {}),
      ...(purpose === "rent"
        ? {
            rentalPeriodId: cadence,
            preserveUnknownRentalPeriod: editing && !cadence,
            ...(occupancy ? { occupancy } : {}),
          }
        : {}),
      ...(purpose === "rent" &&
      (services.includes("swimmingPool") ||
        services.includes("swimmingPool:excluded"))
        ? { swimmingPool: services.includes("swimmingPool") }
        : {}),
      ...(purpose === "rent" &&
      (services.includes("gym") || services.includes("gym:excluded"))
        ? { gym: services.includes("gym") }
        : {}),
      ...(purpose === "rent" &&
      (services.includes("seaView") || services.includes("seaView:excluded"))
        ? { seaView: services.includes("seaView") }
        : {}),
      ...(centralACPreference !== undefined
        ? { centralAC: centralACPreference }
        : {}),
      ...(amenities.length ? { preferredAmenities: amenities } : {}),
      ...(excludedAmenities.length
        ? { preferredAmenityExclusions: excludedAmenities }
        : {}),
      ...(catalogWithCore.length
        ? { catalogPreferences: catalogWithCore }
        : {}),
      ...(floorUse ? { floorUse } : {}),
      ...(propertyType === "other_built_property" && propertyUse
        ? { propertyUse }
        : {}),
      ...(driverRoom !== undefined ? { driverRoom } : {}),
    } as RequirementFormValues & Extension;
    const result = buildPersonRequirement(
      baseline?.id ?? draftId.current,
      ownerId,
      values,
    );
    return result.ok
      ? result
      : {
          ok: false as const,
          message: localizedRequirementIssue(result.issues[0], language),
        };
  };

  const transitionType = (next: PropertyType) => {
    if (next === propertyType) {
      if (next === "floor" && typeSector !== "all") transitionFloor(typeSector);
      return;
    }
    const nextFloorUse =
      next === "floor" && typeSector !== "all" ? typeSector : floorUse;
    const nextResidential =
      next === "floor" && nextFloorUse === undefined
        ? true
        : isResidential(next, next === "floor" ? nextFloorUse : undefined);
    const nextSubtype = next === "apartment" ? apartmentSubtype : undefined;
    const nextAllowed = new Set(
      getRequirementCatalogFields(
        next,
        next === "floor" ? nextFloorUse : undefined,
        nextSubtype,
      ).map((item) => item.field),
    );
    const removedCatalog =
      next === "floor" && nextFloorUse === undefined
        ? []
        : catalog.filter((item) => !nextAllowed.has(item.field));
    const hasCore =
      bedrooms || bathrooms || masterBedrooms || livingRooms || driverRoom;
    const nextHasCentralAC = getApplicablePropertyFormFields(
      next,
      next === "floor" ? nextFloorUse : undefined,
      nextSubtype,
    ).some((field) => field.field === "hasCentralAC");
    const removedNames = [
      ...(Object.keys(commercialServices).length ||
      automaticNumberCount ||
      commercialActivity
        ? [
            language === "ar"
              ? "خدمات العقار والنشاط التجاري"
              : "Property services and commercial activity",
          ]
        : []),
      ...(!nextResidential
        ? [
            bedrooms && "Bedrooms",
            bathrooms && "Bathrooms",
            masterBedrooms && "Master bedrooms",
            livingRooms && "Living rooms",
            driverRoom && "Driver room",
          ].filter(Boolean)
        : []),
      ...removedCatalog.map((item) => item.field),
      ...(!nextResidential
        ? [
            ...amenities,
            ...excludedAmenities,
            ...(driverRoom ? ["driverRoom"] : []),
            ...services,
          ]
        : []),
      ...(centralACPreference !== undefined && !nextHasCentralAC
        ? ["centralAC"]
        : []),
    ]
      .map((value) =>
        localizedPreferenceName(
          String(value),
          language,
          next,
          next === "floor" ? nextFloorUse : undefined,
        ),
      )
      .filter(Boolean);
    const apply = () => {
      setCommercialServices({});
      setAutomaticNumberCount("");
      setBathroomsEnabled(false);
      setKitchenEnabled(false);
      if (
        !commercialProperty(next, {
          floorUse: next === "floor" ? nextFloorUse : undefined,
        })
      )
        setCommercialActivity("");
      setPropertyType(next);
      if (next !== "floor") setFloorUse(undefined);
      else setFloorUse(nextFloorUse);
      if (next !== "apartment") setApartmentSubtype(undefined);
      setParking("");
      const allowed = new Set(
        getRequirementCatalogFields(
          next,
          next === "floor" ? nextFloorUse : undefined,
          nextSubtype,
        ).map((item) => item.field),
      );
      if (!(next === "floor" && nextFloorUse === undefined))
        setCatalog((current) =>
          current.filter((item) => allowed.has(item.field)),
        );
      if (!nextResidential) {
        setBedrooms("");
        setBathrooms("");
        setMasterBedrooms("");
        setLivingRooms("");
        setDriverRoom(undefined);
        setAmenities([]);
        setExcludedAmenities([]);
        setServices([]);
      }
      if (!nextHasCentralAC) setCentralACPreference(undefined);
    };
    if ((hasCore && !nextResidential) || removedNames.length) {
      const message =
        language === "ar"
          ? `سيؤدي التغيير إلى إزالة مواصفات غير متوافقة: ${removedNames.join("، ")}`
          : `Changing type removes incompatible preferences: ${removedNames.join(", ")}`;
      if (typeof window !== "undefined" && window.confirm) {
        if (window.confirm(message)) apply();
      } else
        Alert.alert(t("transition.requirement.title"), message, [
          { text: t("capture.cancel") },
          { text: t("transition.remove_confirm"), onPress: apply },
        ]);
    } else apply();
  };

  const transitionFloor = (next: FloorUse) => {
    if (next === floorUse) return;
    const nextAllowed = new Set(
      getRequirementCatalogFields("floor", next).map((item) => item.field),
    );
    const removedCatalog = catalog.filter(
      (item) => !nextAllowed.has(item.field),
    );
    const hasResidential =
      bedrooms ||
      bathrooms ||
      masterBedrooms ||
      livingRooms ||
      parking ||
      driverRoom;
    const removedNames = [
      ...removedCatalog.map((item) => item.field),
      ...(next === "commercial"
        ? [
            ...amenities,
            ...excludedAmenities,
            ...(driverRoom ? ["driverRoom"] : []),
            ...services,
          ]
        : []),
    ];
    const apply = () => {
      setCommercialServices({});
      setAutomaticNumberCount("");
      setBathroomsEnabled(false);
      setKitchenEnabled(false);
      if (next !== "commercial") setCommercialActivity("");
      setFloorUse(next);
      const allowed = new Set(
        getRequirementCatalogFields("floor", next).map((item) => item.field),
      );
      setCatalog((current) =>
        current.filter((item) => allowed.has(item.field)),
      );
      if (next === "commercial") {
        setBedrooms("");
        setBathrooms("");
        setMasterBedrooms("");
        setLivingRooms("");
        setDriverRoom(undefined);
        setAmenities([]);
        setExcludedAmenities([]);
        setServices([]);
      }
    };
    if (
      (propertyType === "floor" && next === "commercial" && hasResidential) ||
      removedNames.length
    ) {
      const names = removedNames.map((value) =>
        localizedPreferenceName(String(value), language, "floor", next),
      );
      const message =
        language === "ar"
          ? `سيؤدي التغيير إلى إزالة مواصفات غير متوافقة: ${names.join("، ")}`
          : `Changing floor use removes incompatible preferences: ${names.join(", ")}`;
      if (typeof window !== "undefined" && window.confirm) {
        if (window.confirm(message)) apply();
      } else
        Alert.alert(t("transition.requirement.title"), message, [
          { text: t("capture.cancel") },
          { text: t("transition.remove_confirm"), onPress: apply },
        ]);
    } else apply();
  };
  const changePurpose = (next: RequirementPurpose) => {
    if (next === purpose) return;
    if (purpose === "rent" && next === "buy" && services.length > 0) {
      const message =
        language === "ar"
          ? "سيؤدي الشراء إلى إزالة خدمات الإيجار."
          : "Buy removes rent-only services.";
      const apply = () => {
        setPurpose(next);
        setServices([]);
        setOccupancy(undefined);
      };
      if (typeof window !== "undefined" && window.confirm) {
        if (window.confirm(message)) apply();
      } else
        Alert.alert(t("transition.requirement.title"), message, [
          { text: t("capture.cancel") },
          { text: t("transition.remove_confirm"), onPress: apply },
        ]);
      return;
    }
    setPurpose(next);
  };

  const needsSize = commercialProperty(propertyType, { floorUse, propertyUse });
  const officeServices = hasOfficeRequirementServices(propertyType, floorUse);
  const validCommercialServices =
    !kitchenDraftInvalid &&
    (!officeServices ||
      (parseOptionalRequirementNumber(automaticNumberCount, { integer: true })
        .ok &&
        (!bathroomsEnabled || !!commercialServices.bathrooms) &&
        (!kitchenEnabled || !!commercialServices.kitchen))) &&
    (!needsSize ||
      !commercialServices.parkingTypes?.includes("private") ||
      parseOptionalRequirementNumber(parking, { integer: true }).ok);
  const requiredForm = useRequiredForm(
    requirementCompletionFields({
      type: propertyType,
      floorUse,
      propertyUse,
      areaMode,
      areas,
      bedrooms,
      bathrooms,
      size: requiredArea,
      minimum,
      maximum,
      unspecified,
    }),
  );
  const focusCommercialError = () =>
    requiredForm.focus(
      !parseOptionalRequirementNumber(automaticNumberCount, { integer: true })
        .ok
        ? "commercial-services"
        : bathroomsEnabled && !commercialServices.bathrooms
          ? "commercial-bathrooms"
          : kitchenEnabled && !commercialServices.kitchen
            ? "commercial-kitchen"
            : "commercial-services",
    );
  const validateRequired = () => {
    const missing = requiredForm.validate();
    if (!missing.length) return true;
    const id = missing[0];
    setStep(id === "budget" || id === "areas" ? 4 : 3);
    return false;
  };
  const unspecifiedChoice = (
    field: NonNullable<SeekerRequirement["unspecifiedFields"]>[number],
  ) => (
    <ChoiceChip
      label={
        language === "ar"
          ? field === "budget"
            ? "ميزانية مفتوحة"
            : "غير محدد"
          : field === "budget"
            ? "Open budget"
            : "Unspecified"
      }
      selected={unspecified.includes(field)}
      role="checkbox"
      testID={`requirement-unspecified-${field}`}
      onPress={() => {
        setUnspecified((current) =>
          current.includes(field)
            ? current.filter((id) => id !== field)
            : [...current, field],
        );
        if (field === "budget") {
          setMinimum("");
          setMaximum("");
        }
        if (field === "bedrooms") setBedrooms("");
        if (field === "bathrooms") setBathrooms("");
        if (field === "area") setRequiredArea("");
      }}
    />
  );
  const chooseRequiredCount =
    (field: "bedrooms" | "bathrooms", setter: (value: string) => void) =>
    (value: string) => {
      setUnspecified((current) =>
        withExplicitCountChoice(current, field, value),
      );
      setter(value);
    };
  const constrain =
    (
      field: NonNullable<SeekerRequirement["unspecifiedFields"]>[number],
      setter: (value: string) => void,
    ) =>
    (value: string) => {
      if (value.trim())
        setUnspecified((current) => current.filter((id) => id !== field));
      setter(value);
    };

  const review = () => {
    if (!validateRequired()) return;
    if (!areaMode || (areaMode === "specific_areas" && !areas.length)) {
      setStep(4);
      setError(
        language === "ar"
          ? "اختر نطاق المناطق ومنطقة."
          : "Choose an area scope and area.",
      );
      return;
    }
    if (propertyType === "floor" && !floorUse) {
      setStep(1);
      setError(
        language === "ar" ? "اختر استخدام الدور." : "Choose the floor use.",
      );
      return;
    }
    if (
      (coreApplicable &&
        [bedrooms, bathrooms, masterBedrooms, livingRooms].some(
          (value) => !parseOptionalRequirementNumber(value).ok,
        )) ||
      (applicableCoreFields.has("parkingSpaceCount") &&
        !parseOptionalRequirementNumber(parking).ok) ||
      (applicableCoreFields.has("floorNumber") &&
        !parseOptionalRequirementNumber(floorNumber).ok) ||
      (applicableCoreFields.has("builtUpAreaSquareMeters") &&
        !parseOptionalRequirementNumber(requiredArea, { integer: false }).ok)
    ) {
      setStep(3);
      setError(
        language === "ar"
          ? "صحح المواصفات الأساسية."
          : "Correct the core specifications.",
      );
      return;
    }
    if (
      !parseOptionalRequirementNumber(minimum, { integer: false }).ok ||
      !parseOptionalRequirementNumber(maximum, { integer: false }).ok
    ) {
      setStep(4);
      setError(language === "ar" ? "صحح الميزانية." : "Correct the budget.");
      return;
    }
    if (!validCommercialServices) {
      setStep(3);
      focusCommercialError();
      setError(
        label(
          "Correct the selected commercial services.",
          "صحح خدمات العقار المحددة.",
        ),
      );
      return;
    }
    const result = candidate();
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setError("");
    setReviewEdit(false);
    requiredForm.scrollRef.current?.scrollTo({ y: 0, animated: false });
    setStep(5);
  };
  const nextStep = () => {
    if (
      step === 1 &&
      (typeSector === "all" ||
        !getRequirementPropertyTypes(typeSector, purpose).includes(
          propertyType,
        ) ||
        (propertyType === "floor" &&
          floorUse !== undefined &&
          floorUse !== typeSector))
    ) {
      setError(
        language === "ar"
          ? "اختر نوع عقار من القسم المحدد، أو ارجع للقسم السابق."
          : "Choose a property type in this category, or return to the previous category.",
      );
      return;
    }
    if (reviewEdit && step === 4) {
      review();
      return;
    }
    if (step === 1 && propertyType === "floor" && !floorUse) {
      setError(
        language === "ar"
          ? "اختر استخدام الدور: سكني أو تجاري."
          : "Choose Floor use: Residential or Commercial.",
      );
      return;
    }
    const fieldsForStep =
      step === 4
        ? ["areas", "budget"]
        : step === 2
          ? ["areas"]
          : step === 3
            ? ["propertyUse", "bedrooms", "bathrooms", "area"]
            : [];
    if (
      requiredForm.fields.some(
        (field) => fieldsForStep.includes(field.id) && !field.valid,
      )
    ) {
      requiredForm.validate();
      return;
    }
    if (step === 3 && !validCommercialServices) {
      focusCommercialError();
      setError(
        label(
          "Correct the PACI count and select private or shared for the selected facilities.",
          "صحح عدد الأرقام الآلية واختر خاص أو مشترك للخدمات المحددة.",
        ),
      );
      return;
    }
    setError("");
    if (startsAtSpecifications && step === 1) setShowCatalogBackControls(false);
    setStep((value) =>
      value === 1 || value === 2 ? 4 : value === 4 ? 3 : value + 1,
    );
  };
  const previousStep = () => {
    setReviewEdit(false);
    setError("");
    if (step === 3) {
      setStep(4);
      return;
    }
    if (step === 5) {
      setStep(3);
      return;
    }
    if (!editing && hasExplicitCatalogSelection && step === 4) {
      if (router.canGoBack()) router.back();
      else
        router.replace({
          pathname: "/capture/property-type",
          params: {
            mode: "wanted",
            transaction: purpose === "buy" ? "sale" : "rent",
            propertyType,
            ...(ownerFromRoute ? { seekerId: ownerFromRoute } : {}),
            ...(floorUse ? { sector: floorUse, floorUse } : {}),
          },
        } as never);
      return;
    }
    if (startsAtSpecifications && step === 4) {
      setShowCatalogBackControls(true);
      setStep(1);
      return;
    }
    setStep((value) => (value === 4 ? 1 : value - 1));
  };
  const persistForm = useLocalFormDraft({
    migrate: migrateRequestDraft,
    identity: importedSessionIdentity(
      `requirement:${editing ? routeRequirementId : "new"}:${ownerFromRoute ?? ""}:${initialPurpose}:${initialPropertyType}:${initialApartmentSubtype ?? ""}:${initialFloorUse ?? ""}`,
      typeof importId === "string" ? importId : undefined,
    ),
    value: {
      requestDraftVersion: 2,
      step,
      showCatalogBackControls,
      purpose,
      propertyType,
      apartmentSubtype,
      floorUse,
      propertyUse,
      areaMode,
      areas,
      bedrooms,
      bathrooms,
      masterBedrooms,
      kitchens,
      occupancy,
      livingRooms,
      parking,
      floorNumber,
      requiredArea,
      unspecified,
      driverRoom,
      catalog,
      amenities,
      excludedAmenities,
      services,
      centralACPreference,
      minimum,
      maximum,
      cadence,
      notes,
      commercialActivity,
      commercialServices,
      automaticNumberCount,
      bathroomsEnabled,
      kitchenEnabled,
      nearbyServices,
      baseline,
      draftIdentity: draftId.current,
    },
    ready: recordLoaded,
    complete: !!confirmedRequirement.current,
    completed: () => !!confirmedRequirement.current,
    restore: (saved) => {
      setStep(saved.step);
      setShowCatalogBackControls(saved.showCatalogBackControls);
      setPurpose(saved.purpose);
      setPropertyType(saved.propertyType);
      setApartmentSubtype(saved.apartmentSubtype);
      setFloorUse(saved.floorUse);
      setPropertyUse(saved.propertyUse);
      setAreaMode(saved.areaMode);
      setAreas(saved.areas);
      setBedrooms(saved.bedrooms);
      setBathrooms(saved.bathrooms);
      setMasterBedrooms(saved.masterBedrooms);
      setKitchens(saved.kitchens);
      setOccupancy(saved.occupancy);
      setLivingRooms(saved.livingRooms);
      setParking(saved.parking);
      setFloorNumber(saved.floorNumber);
      setRequiredArea(saved.requiredArea);
      setUnspecified(saved.unspecified);
      setDriverRoom(saved.driverRoom);
      setCatalog(saved.catalog);
      setAmenities(saved.amenities);
      setExcludedAmenities(saved.excludedAmenities);
      setServices(saved.services);
      setCentralACPreference(saved.centralACPreference);
      setMinimum(saved.minimum);
      setMaximum(saved.maximum);
      setCadence(saved.cadence);
      setNotes(saved.notes);
      setCommercialActivity(saved.commercialActivity);
      setCommercialServices(saved.commercialServices);
      setAutomaticNumberCount(saved.automaticNumberCount);
      setBathroomsEnabled(saved.bathroomsEnabled);
      setKitchenEnabled(saved.kitchenEnabled);
      setNearbyServices(saved.nearbyServices);
      setBaseline(saved.baseline);
      draftId.current = saved.draftIdentity;
    },
  });
  const { back: formBack, exit: formExit } = useDraftBack({
    persist: persistForm,
    fallback: ownerFromRoute
      ? `/person/${encodeURIComponent(ownerFromRoute)}`
      : "/people",
    completed: () => !!confirmedRequirement.current,
    step: () => {
      if (
        step === 3 ||
        step === 5 ||
        (!startsAtSpecifications && step !== 0) ||
        (startsAtSpecifications && step === 4 && editing)
      ) {
        previousStep();
        return true;
      }
      return false;
    },
  });
  const changeApartmentSubtype = (next: GenericRequirementApartmentSubtype) => {
    setApartmentSubtype(next);
    setCatalog((current) => [
      ...current.filter((item) => item.field !== "apartmentSubtype"),
      ...getGenericRequirementApartmentSubtypePreference(next),
    ]);
  };
  const apartmentSubtypeLabel = (value: string) =>
    getWantedApartmentSubtypeLabel(
      {
        propertyType,
        catalogPreferences: [
          { field: "apartmentSubtype", kind: "choice", value },
        ],
      },
      language,
    ) ?? value;
  const account = useRealAccount();
  // A successful write closes the wizard through its explicit exit, bypassing
  // the Back step handler before React Navigation processes the replacement.
  const leaveSavedRequirement = (
    requirement: SeekerRequirement,
    go: () => void,
  ) => {
    confirmedRequirement.current = requirement;
    formExit(() => {
      try {
        go();
      } catch {
        setRecoveryAction("navigation");
        setError(
          localizedRequirementIssue(
            { code: "save_navigation_failed" },
            language,
          ),
        );
      }
    });
  };

  const save = async (circleId?: string) => {
    if (!validateRequired()) return;
    if (
      !tryStartRequirementSave(
        saveFlight,
        !!confirmedRequirement.current,
        !!uncertainRequirement.current,
        !!editConflictRequirement.current,
      )
    )
      return;
    const generation = routeGeneration.current.capture();
    const isCurrentRoute = () => routeGeneration.current.isCurrent(generation);
    setError("");
    try {
      const result = candidate();
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setSaving(true);
      const outcome = await savePersonRequirement({
        candidate: result.value,
        baseline,
        store,
        navigate: async () => {
          if (!isCurrentRoute()) return;
          let unconfirmedCircle: string | undefined;
          if (circleId && account) {
            try {
              await setCircleRequirementMatching(
                account.request,
                circleId,
                result.value,
                true,
              );
            } catch {
              unconfirmedCircle = circleId;
            }
          }
          if (!isCurrentRoute()) return;
          leaveSavedRequirement(result.value, () => {
            if (result.value.seekerId && !circleId) {
              router.replace({
                pathname: "/person/[personId]",
                params: {
                  personId: result.value.seekerId,
                  requirementSaved: "1",
                  requirementSavedId: result.value.id,
                },
              } as never);
            } else {
              router.replace({
                pathname: "/requirement/view/[requirementId]",
                params: {
                  requirementId: result.value.id,
                  ...(circleId
                    ? { unconfirmedCircle }
                    : !editing
                      ? { postSave: "1" }
                      : {}),
                },
              } as never);
            }
          });
        },
      });
      if (isCurrentRoute()) {
        applySaveOutcome(outcome, result.value);
      }
    } finally {
      if (isCurrentRoute()) {
        setSaving(false);
        saveFlight.current = false;
      }
    }
  };
  const saveWithImport = async (...args: Parameters<typeof save>) => {
    try {
      await withActiveImport(
        storage,
        typeof importId === "string" ? importId : undefined,
        () => save(...args),
      );
    } catch {
      setError(
        language === "ar"
          ? "هذا الاستيراد ملغي أو غير متاح. ارجع لصندوق الاستيراد."
          : "This import is cancelled or unavailable. Return to the import inbox.",
      );
    }
  };

  const personDetailsNavigation = (requirement: SeekerRequirement) =>
    requirement.seekerId
      ? router.replace({
          pathname: "/person/[personId]",
          params: { personId: requirement.seekerId },
        } as never)
      : router.replace({
          pathname: "/requirement/view/[requirementId]",
          params: { requirementId: requirement.id },
        } as never);
  const applySaveOutcome = (
    outcome: Awaited<ReturnType<typeof savePersonRequirement>>,
    requirement: SeekerRequirement,
  ) => {
    if (outcome.status === "saved") {
      confirmedRequirement.current = requirement;
      uncertainRequirement.current = null;
      editConflictRequirement.current = null;
      setRecoveryAction(null);
      setError("");
    } else if (outcome.status === "missing_person") {
      setError(
        localizedRequirementIssue({ code: "save_missing_person" }, language),
      );
    } else if (outcome.status === "non_seeker") {
      setError(
        localizedRequirementIssue({ code: "save_non_seeker" }, language),
      );
    } else if (outcome.status === "saved_readback_failed") {
      confirmedRequirement.current = requirement;
      setRecoveryAction("readback");
      setError(
        localizedRequirementIssue({ code: "save_readback_failed" }, language),
      );
    } else if (outcome.status === "saved_navigation_failed") {
      confirmedRequirement.current = requirement;
      setRecoveryAction("navigation");
      setError(
        localizedRequirementIssue({ code: "save_navigation_failed" }, language),
      );
    } else if (outcome.status === "edit_conflict") {
      editConflictRequirement.current = requirement;
      setRecoveryAction("edit_conflict");
      setError(
        localizedRequirementIssue({ code: "save_edit_conflict" }, language),
      );
    } else if (outcome.conflict) {
      if (!outcome.retryAllowed) {
        uncertainRequirement.current = requirement;
        setRecoveryAction("verify");
      }
      setError(localizedRequirementIssue({ code: "save_conflict" }, language));
    } else {
      if (!outcome.retryAllowed) {
        uncertainRequirement.current = requirement;
        setRecoveryAction("verify");
      }
      setError(
        localizedRequirementIssue(
          {
            code: outcome.retryAllowed
              ? "save_storage_failure"
              : "save_storage_uncertain",
          },
          language,
        ),
      );
    }
  };
  const retryRecoveryAction = async () => {
    if (saveFlight.current) return;
    const confirmed = confirmedRequirement.current;
    const uncertain = uncertainRequirement.current;
    const target = confirmed ?? uncertain;
    if (!target || recoveryAction === "edit_conflict") return;
    saveFlight.current = true;
    const generation = routeGeneration.current.capture();
    const isCurrentRoute = () => routeGeneration.current.isCurrent(generation);
    setSaving(true);
    try {
      const navigate = () => {
        if (isCurrentRoute())
          leaveSavedRequirement(target, () => personDetailsNavigation(target));
      };
      if (recoveryAction === "navigation") {
        const outcome = await retryRequirementNavigation(navigate);
        if (isCurrentRoute()) applySaveOutcome(outcome, target);
      } else if (recoveryAction === "readback" || recoveryAction === "verify") {
        const outcome =
          recoveryAction === "verify"
            ? await verifyUncertainRequirementWrite({
                candidate: target,
                store,
                navigate,
              })
            : await retryRequirementReadback({
                candidate: target,
                store,
                navigate,
              });
        if (outcome.status === "storage_failure" && outcome.retryAllowed) {
          if (isCurrentRoute()) {
            uncertainRequirement.current = null;
            confirmedRequirement.current = null;
            setRecoveryAction(null);
            setError(
              localizedRequirementIssue(
                { code: "save_storage_failure" },
                language,
              ),
            );
          }
        } else if (outcome.status === "storage_failure" && outcome.conflict) {
          if (isCurrentRoute())
            setError(
              localizedRequirementIssue({ code: "save_conflict" }, language),
            );
        } else if (isCurrentRoute()) {
          applySaveOutcome(outcome, target);
        }
      }
    } finally {
      if (isCurrentRoute()) {
        setSaving(false);
        saveFlight.current = false;
      }
    }
  };
  const openPersonDetails = async () => {
    const target =
      confirmedRequirement.current ?? editConflictRequirement.current;
    if (!target || saveFlight.current) return;
    saveFlight.current = true;
    const generation = routeGeneration.current.capture();
    const isCurrentRoute = () => routeGeneration.current.isCurrent(generation);
    try {
      if (isCurrentRoute()) {
        if (confirmedRequirement.current)
          leaveSavedRequirement(target, () =>
            router.replace({
              pathname: "/requirement/view/[requirementId]",
              params: { requirementId: target.id },
            } as never),
          );
        else formExit(() => personDetailsNavigation(target));
      }
    } catch {
      if (isCurrentRoute() && confirmedRequirement.current) {
        setRecoveryAction("navigation");
        setError(
          localizedRequirementIssue(
            { code: "save_navigation_failed" },
            language,
          ),
        );
      }
    } finally {
      if (isCurrentRoute()) saveFlight.current = false;
    }
  };
  const confirmReopenLatest = () => {
    const message =
      language === "ar"
        ? "لم تُحفظ تعديلاتك الحالية. ستفقدها إذا فتحت أحدث نسخة من المتطلب. هل تريد المتابعة؟"
        : "Your current edits were not saved. Opening the latest Requirement will discard them. Continue?";
    if (typeof window !== "undefined" && typeof window.confirm === "function") {
      if (window.confirm(message)) void openPersonDetails();
      return;
    }
    Alert.alert(
      language === "ar" ? "تعديلات غير محفوظة" : "Unsaved edits",
      message,
      [
        { text: t("capture.cancel"), style: "cancel" },
        {
          text: language === "ar" ? "افتح أحدث نسخة" : "Open latest",
          style: "destructive",
          onPress: () => void openPersonDetails(),
        },
      ],
    );
  };

  const coreApplicable = isResidential(propertyType, floorUse);
  const unitApplicable = residentialUnit(propertyType, {
    floorUse,
    propertyUse,
  });
  const label = (english: string, arabic: string) =>
    english === "Amenities" ? "" : language === "ar" ? arabic : english;
  const applicableCoreFields = new Set(
    getApplicablePropertyFormFields(
      propertyType,
      floorUse,
      apartmentSubtype,
    ).map((field) => field.field),
  );
  const catalogDefinitions = getRequirementCatalogFields(
    propertyType,
    floorUse,
    apartmentSubtype,
  );
  const {
    leading: leadingFields,
    specifications: otherSpecificationFields,
    amenities: amenityCatalogFields,
  } = getRequirementPresentationFields(
    propertyType,
    floorUse,
    apartmentSubtype,
  );
  const editableLeadingFields = leadingFields.filter(
    (field) =>
      field !== "apartmentSubtype" &&
      !(needsSize && ["intendedUse", "commercialActivity"].includes(field)),
  );
  const editableSpecificationFields = otherSpecificationFields.filter(
    (field) =>
      !(needsSize && ["intendedUse", "commercialActivity"].includes(field)),
  );
  const toggleCommercialFacility = (field: "bathrooms" | "kitchen") => {
    const enabled = field === "bathrooms" ? bathroomsEnabled : kitchenEnabled;
    if (field === "bathrooms") setBathroomsEnabled(!enabled);
    else setKitchenEnabled(!enabled);
    if (enabled)
      setCommercialServices((current) => {
        const next = { ...current };
        delete next[field];
        return next;
      });
  };
  const showPreferredAmenities =
    !officeServices &&
    (coreApplicable ||
      applicableCoreFields.has("hasCentralAC") ||
      amenityCatalogFields.length > 0);
  const poolCatalogApplies = amenityCatalogFields.includes("hasPool");
  const catalogPool = catalog.find(
    (item) => item.field === "hasPool" && item.kind === "feature",
  );
  const poolSelected =
    (catalogPool?.kind === "feature" && catalogPool.value === true) ||
    services.includes("swimmingPool");
  const poolExcluded =
    catalogPool?.kind === "feature" &&
    catalogPool.value === false &&
    !services.includes("swimmingPool");
  const setPoolPreference = (value: boolean | undefined) => {
    setServices((current) =>
      current.filter(
        (item) => item !== "swimmingPool" && item !== "swimmingPool:excluded",
      ),
    );
    setCatalog((current) => [
      ...current.filter((item) => item.field !== "hasPool"),
      ...(value === undefined
        ? []
        : [{ field: "hasPool" as const, kind: "feature" as const, value }]),
    ]);
  };
  const toggleService = (service: (typeof RENT_SERVICES)[number]) =>
    setServices((current) =>
      current.includes(service)
        ? current.filter((item) => item !== service)
        : [
            ...current.filter((item) => item !== `${service}:excluded`),
            service,
          ],
    );
  const [draftActions, setDraftActions] = useState(false);
  const visualStep = startsAtSpecifications
    ? step === 4
      ? 0
      : step === 3
        ? 1
        : 2
    : step;
  const steps = startsAtSpecifications
    ? [
        label("Request basics", "أساسيات الطلب"),
        label("Specifications", "المواصفات"),
        label("Review", "المراجعة"),
      ]
    : [
        label("Purpose", "الغرض"),
        label("Type", "النوع"),
        label("Areas", "المناطق"),
        label("Specifications", "المواصفات"),
        label("Budget", "الميزانية"),
        label("Review", "المراجعة"),
      ];
  catalogInvalidBridge = (field, invalid) =>
    setInvalidCatalogFields((current) => {
      const next = new Set(current);
      if (invalid) next.add(field);
      else next.delete(field);
      return next;
    });

  if (editing && editRequested && !recordLoaded) {
    return (
      <View
        style={[
          styles.container,
          { backgroundColor: colors.background, paddingTop: insets.top },
        ]}
      >
        <View style={styles.content}>
          <Text
            style={{ color: colors.foreground, fontFamily: fonts.medium }}
            testID="studio-requirement-forwarding"
          >
            {language === "ar" ? "جارٍ تحميل المتطلب…" : "Loading Requirement…"}
          </Text>
        </View>
      </View>
    );
  }
  if (editing && editRequested && recordLoaded && !baseline) {
    return (
      <View
        style={[
          styles.container,
          { backgroundColor: colors.background, paddingTop: insets.top },
        ]}
      >
        <View style={styles.content}>
          <Text
            style={{ color: colors.destructive, fontFamily: fonts.medium }}
            testID="studio-requirement-unavailable"
          >
            {language === "ar"
              ? "تعذر تحميل متطلب الاستوديو هذا بأمان للتعديل."
              : "This Studio Requirement cannot be safely loaded for editing."}
          </Text>
          <Button
            title={t("capture.back")}
            onPress={() =>
              router.canGoBack()
                ? router.back()
                : router.replace("/people" as never)
            }
            variant="outline"
          />
        </View>
      </View>
    );
  }

  if (editing && recordLoaded && baseline && isWantedStudio(baseline)) {
    const studioTarget = getStudioRequirementRouteTarget(
      baseline.id,
      true,
      canHydrateStudioRequirement(baseline),
    );
    if (studioTarget.kind !== "studio") {
      return (
        <View
          style={[
            styles.container,
            { backgroundColor: colors.background, paddingTop: insets.top },
          ]}
        >
          <View
            style={[
              styles.header,
              { flexDirection: isRTL ? "row-reverse" : "row" },
            ]}
          >
            <TouchableOpacity
              onPress={() =>
                router.canGoBack()
                  ? router.back()
                  : router.replace("/people" as never)
              }
              testID="studio-requirement-back"
            >
              <Text style={{ color: colors.primary }}>{t("capture.back")}</Text>
            </TouchableOpacity>
            <Text
              style={[
                styles.title,
                { color: colors.foreground, fontFamily: fonts.bold },
              ]}
            >
              {label("Studio Requirement", "متطلب استوديو")}
            </Text>
            <View />
          </View>
          <View style={styles.content}>
            <Text
              style={{ color: colors.destructive, fontFamily: fonts.medium }}
              testID="studio-requirement-unavailable"
            >
              {label(
                "This Studio Requirement cannot be safely opened for editing.",
                "لا يمكن فتح متطلب الاستوديو هذا بأمان للتعديل.",
              )}
            </Text>
          </View>
        </View>
      );
    }
    if (editRequested) {
      return (
        <View
          style={[
            styles.container,
            { backgroundColor: colors.background, paddingTop: insets.top },
          ]}
        >
          <View style={styles.content}>
            <Text
              style={{ color: colors.foreground, fontFamily: fonts.medium }}
              testID="studio-requirement-forwarding"
            >
              {label(
                "Opening Studio Requirement editor…",
                "جارٍ فتح محرر متطلب الاستوديو…",
              )}
            </Text>
          </View>
        </View>
      );
    }
    const studioRows = getWantedStudioDisplayRows(baseline, language);
    const contextRows = getWantedStudioContextRows(baseline, language);
    const areaText =
      baseline.preferredAreaMode === "all_kuwait"
        ? label("All Kuwait", "كل مناطق الكويت")
        : baseline.preferredAreaIds
            .map((id) => {
              const area = getAreaById(id);
              return area ? (language === "ar" ? area.ar : area.en) : id;
            })
            .join(", ");
    const budgetText = `${baseline.budget.minimum ?? "—"}–${baseline.budget.maximum ?? "—"} ${baseline.budget.currencyCode}`;
    const editStudio = () => router.push(studioTarget.href as never);
    return (
      <View
        style={[
          styles.container,
          { backgroundColor: colors.background, paddingTop: insets.top },
        ]}
      >
        <View
          style={[
            styles.header,
            { flexDirection: isRTL ? "row-reverse" : "row" },
          ]}
        >
          <TouchableOpacity
            onPress={() =>
              router.canGoBack()
                ? router.back()
                : router.replace("/people" as never)
            }
            testID="studio-requirement-back"
          >
            <Text style={{ color: colors.primary }}>{t("capture.back")}</Text>
          </TouchableOpacity>
          <Text
            style={[
              styles.title,
              { color: colors.foreground, fontFamily: fonts.bold },
            ]}
          >
            {label("Studio Requirement", "متطلب استوديو")}
          </Text>
          <View />
        </View>
        <KeyboardAwareScrollViewCompat
          contentContainerStyle={styles.content}
          bottomOffset={80}
        >
          <Text style={[styles.heading, { color: colors.foreground }]}>
            {label("Wanted apartment", "الشقة المطلوبة")}
          </Text>
          <Text style={[styles.summary, { color: colors.mutedForeground }]}>
            {label("Studio", "استوديو")}
          </Text>
          {contextRows.map((row) => (
            <Text
              key={row.field}
              style={[styles.summary, { color: colors.foreground }]}
              testID={`studio-requirement-${row.field}`}
            >
              {`${row.label}: ${row.value}`}
            </Text>
          ))}
          <Text style={[styles.summary, { color: colors.foreground }]}>
            {`${label("Preferred areas", "المناطق المفضلة")}: ${areaText || label("Any area", "أي منطقة")}`}
          </Text>
          <Text style={[styles.summary, { color: colors.foreground }]}>
            {`${label("Budget range", "نطاق الميزانية")}: ${budgetText}`}
          </Text>
          <View style={{ gap: 8 }}>
            {studioRows.map((row) => (
              <Text
                key={row.field}
                style={[styles.summary, { color: colors.foreground }]}
                testID={`studio-requirement-${row.field}`}
              >
                {`${row.label}: ${row.value}`}
              </Text>
            ))}
          </View>
          {baseline.notes.trim() ? (
            <Text style={[styles.summary, { color: colors.foreground }]}>
              {`${label("Notes", "الملاحظات")}: ${baseline.notes}`}
            </Text>
          ) : null}
        </KeyboardAwareScrollViewCompat>
        <View
          style={[
            styles.footer,
            { paddingBottom: Math.max(insets.bottom, 16) },
          ]}
        >
          <Button
            title={label("Edit Studio Requirement", "تعديل متطلب الاستوديو")}
            onPress={editStudio}
            style={styles.flex}
            testID="studio-requirement-edit"
          />
        </View>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: colors.background, paddingTop: 0 },
      ]}
    >
      <WorkspaceHeader onBack={formBack} />
      <View
        style={[
          styles.header,
          { paddingVertical: 8, minHeight: 48 },
          { flexDirection: isRTL ? "row-reverse" : "row" },
        ]}
      >
        <Text
          accessibilityRole="header"
          style={[
            styles.title,
            {
              color: colors.foreground,
              fontFamily: fonts.bold,
              textAlign: isRTL ? "right" : "left",
            },
          ]}
        >
          {editing ? t("requirements.edit") : t("requirements.add")}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label("Draft options", "خيارات المسودة")}
          accessibilityState={{ expanded: draftActions }}
          onPress={() => {
            if (typeof importId === "string")
              formExit(() =>
                router.push(`/intake-review/${importId}` as never),
              );
            else setDraftActions((value) => !value);
          }}
          style={styles.menu}
        >
          <Feather name="more-horizontal" size={24} color={colors.foreground} />
        </Pressable>
      </View>
      <ImportCancelActions
        importId={typeof importId === "string" ? importId : undefined}
        busy={saving}
        pending={!!uncertainRequirement.current}
        saved={!!confirmedRequirement.current || !!baseline}
        discard={persistForm.discard}
        exit={formExit}
        onEdit={
          step === 5 ? () => setStep(startsAtSpecifications ? 4 : 2) : undefined
        }
      />
      <View
        style={[
          styles.progress,
          { flexDirection: isRTL ? "row-reverse" : "row" },
        ]}
      >
        {steps.map((name, index) => (
          <Text
            key={name}
            accessibilityState={{ selected: visualStep === index }}
            style={[
              styles.step,
              {
                color:
                  visualStep === index
                    ? colors.primary
                    : colors.mutedForeground,
                fontFamily: visualStep === index ? fonts.bold : fonts.regular,
              },
            ]}
          >
            {name}
          </Text>
        ))}
      </View>
      {draftActions && (
        <Pressable
          accessibilityRole="button"
          style={[styles.draftAction, { backgroundColor: colors.card }]}
          disabled={saving}
          onPress={() => {
            setDraftActions(false);
            persistForm.confirmDiscard(() =>
              formExit(() =>
                router.canGoBack()
                  ? router.back()
                  : router.replace("/people" as never),
              ),
            );
          }}
          testID="requirement-discard-draft"
        >
          <Text
            style={{
              color: colors.destructive,
              fontFamily: fonts.semiBold,
              textAlign: isRTL ? "right" : "left",
            }}
          >
            {label("Discard draft", "إلغاء المسودة")}
          </Text>
        </Pressable>
      )}
      {(startsAtSpecifications || step >= 1) && (
        <View
          testID="requirement-pinned-property-type"
          style={{
            paddingHorizontal: 20,
            paddingVertical: 10,
            backgroundColor: theme.color.primarySoft,
            borderBottomWidth: 1,
            borderBottomColor: theme.color.border,
          }}
        >
          <Text
            style={{
              color: theme.color.primary,
              fontFamily: fonts.semiBold,
              textAlign: isRTL ? "right" : "left",
            }}
          >
            {label("Required property", "العقار المطلوب")}:{" "}
            {propertyType === "floor"
              ? getFloorTypeLabel(floorUse, language, t("propertyType.floor"))
              : propertyType === "apartment" && apartmentSubtype
                ? `${t("propertyType.apartment")} · ${apartmentSubtypeLabel(apartmentSubtype)}`
                : t(`propertyType.${propertyType}`)}
          </Text>
        </View>
      )}
      <KeyboardAvoidingView behavior="padding" style={styles.body}>
        <RequiredFormProvider value={requiredForm}>
          <View
            ref={requiredForm.viewportRef}
            style={{ flex: 1, minHeight: 0 }}
          >
            <KeyboardAwareScrollViewCompat
              ref={requiredForm.scrollRef}
              onScroll={requiredForm.onScroll}
              scrollEventThrottle={16}
              contentContainerStyle={styles.content}
              bottomOffset={80}
              keyboardShouldPersistTaps="handled"
            >
              {!!ownerName && (
                <View
                  style={{
                    padding: theme.space.md,
                    borderRadius: theme.radius.control,
                    backgroundColor: theme.color.surface,
                    borderWidth: 1,
                    borderColor: theme.color.border,
                    gap: theme.space.xs,
                  }}
                >
                  <Text
                    style={{
                      fontFamily: fonts.medium,
                      color: theme.color.muted,
                      textAlign: isRTL ? "right" : "left",
                    }}
                  >
                    {label("Client", "العميل")}
                  </Text>
                  <Text
                    selectable
                    style={{
                      fontFamily: fonts.semiBold,
                      color: theme.color.text,
                      textAlign: isRTL ? "right" : "left",
                    }}
                  >
                    {ownerName}
                  </Text>
                </View>
              )}
              <View
                style={{
                  direction: "ltr",
                  flexDirection: isRTL ? "row-reverse" : "row",
                  gap: theme.space.sm,
                  padding: theme.space.md,
                  borderRadius: theme.radius.control,
                  backgroundColor: theme.color.match,
                }}
              >
                <Feather name="lock" size={18} color={theme.color.onMatch} />
                <Text
                  style={{
                    flex: 1,
                    fontFamily: fonts.regular,
                    color: theme.color.onMatch,
                    textAlign: isRTL ? "right" : "left",
                  }}
                >
                  {label(
                    "Client identity and contact details stay private when request criteria are shared.",
                    "تبقى هوية العميل وبيانات تواصله خاصة عند مشاركة معايير الطلب.",
                  )}
                </Text>
              </View>

              <RequiredFormHint />
              {shouldRenderRequirementRecoveryControls(
                !!error,
                recoveryAction,
              ) ? (
                <View>
                  {error ? (
                    <Text
                      style={{ color: colors.destructive }}
                      testID="requirement-error"
                    >
                      {error}
                    </Text>
                  ) : null}
                  {recoveryAction && recoveryAction !== "edit_conflict" && (
                    <View style={styles.recoveryActions}>
                      <TouchableOpacity
                        onPress={() => void retryRecoveryAction()}
                        disabled={saving}
                        testID="requirement-save-recovery"
                      >
                        <Text style={{ color: colors.primary }}>
                          {recoveryAction === "verify"
                            ? label("Check save status", "تحقق من حالة الحفظ")
                            : recoveryAction === "readback"
                              ? label(
                                  "Retry confirmation",
                                  "أعد محاولة التأكيد",
                                )
                              : label(
                                  "Retry opening Person Details",
                                  "أعد محاولة فتح تفاصيل الشخص",
                                )}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}
                  {recoveryAction === "edit_conflict" && (
                    <View style={styles.recoveryActions}>
                      <TouchableOpacity
                        onPress={confirmReopenLatest}
                        disabled={saving}
                        testID="requirement-reopen-latest"
                      >
                        <Text style={{ color: colors.primary }}>
                          {label(
                            "Return to Person Details to reopen latest",
                            "عُد إلى تفاصيل الشخص لإعادة فتح أحدث نسخة",
                          )}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              ) : null}
              {confirmedRequirement.current && (
                <TouchableOpacity
                  onPress={() => void openPersonDetails()}
                  disabled={saving}
                  testID="requirement-open-person-details"
                >
                  <Text style={{ color: colors.primary }}>
                    {label("Open saved request", "افتح الطلب المحفوظ")}
                  </Text>
                </TouchableOpacity>
              )}
              {step === 0 && (
                <>
                  <Text
                    style={[
                      styles.heading,
                      {
                        textAlign: isRTL ? "right" : "left",
                        writingDirection: isRTL ? "rtl" : "ltr",
                      },
                    ]}
                  >
                    {t("requirements.purpose")}
                  </Text>
                  <ChoiceGrid style={styles.wrap}>
                    {(["rent", "buy"] as const).map((value) => (
                      <ChoiceChip
                        key={value}
                        label={t(`requirements.purpose.${value}`)}
                        selected={purpose === value}
                        onPress={() => changePurpose(value)}
                        testID={`requirement-purpose-${value}`}
                        role="radio"
                      />
                    ))}
                  </ChoiceGrid>
                </>
              )}
              {step === 1 && (
                <>
                  <Text
                    style={{
                      fontFamily: fonts.semiBold,
                      color: theme.color.text,
                      textAlign: isRTL ? "right" : "left",
                    }}
                  >
                    {language === "ar" ? "القسم العقاري" : "Property category"}
                  </Text>
                  <View
                    style={{
                      direction: "ltr",
                      flexDirection: isRTL ? "row-reverse" : "row",
                      gap: theme.space.sm,
                    }}
                  >
                    {(["residential", "commercial"] as const).map((sector) => (
                      <Pressable
                        key={sector}
                        testID={"requirement-sector-" + sector}
                        accessibilityRole="button"
                        accessibilityState={{ selected: typeSector === sector }}
                        onPress={() => setTypeSector(sector)}
                        style={{
                          flex: 1,
                          minHeight: theme.size.touch,
                          borderRadius: theme.radius.control,
                          backgroundColor:
                            typeSector === sector
                              ? theme.color.primary
                              : theme.color.primarySoft,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Text
                          style={{
                            fontFamily: fonts.medium,
                            color:
                              typeSector === sector
                                ? theme.color.onPrimary
                                : theme.color.text,
                          }}
                        >
                          {sector === "residential"
                            ? label("Residential", "سكني")
                            : label("Commercial", "تجاري")}
                        </Text>
                      </Pressable>
                    ))}
                  </View>

                  <Text
                    style={[
                      styles.heading,
                      {
                        textAlign: isRTL ? "right" : "left",
                        writingDirection: isRTL ? "rtl" : "ltr",
                      },
                    ]}
                  >
                    {t("requirements.property_type")}
                  </Text>
                  <ChoiceGrid style={styles.wrap}>
                    {getRequirementPropertyTypes(typeSector, purpose).map(
                      (value) => (
                        <ChoiceChip
                          key={value}
                          label={
                            value === "floor"
                              ? getFloorTypeLabel(
                                  typeSector === "all" ? floorUse : typeSector,
                                  language,
                                  t("propertyType.floor"),
                                )
                              : t(`propertyType.${value}`)
                          }
                          selected={
                            propertyType === value &&
                            (value !== "floor" || floorUse === typeSector)
                          }
                          onPress={() => transitionType(value)}
                          testID={`requirement-type-${value}`}
                          role="radio"
                        />
                      ),
                    )}
                  </ChoiceGrid>
                  {showCatalogBackControls && propertyType === "apartment" && (
                    <>
                      <Text
                        style={[
                          styles.heading,
                          {
                            textAlign: isRTL ? "right" : "left",
                            writingDirection: isRTL ? "rtl" : "ltr",
                          },
                        ]}
                      >
                        {label("Apartment subtype", "نوع الشقة")}
                      </Text>
                      <ChoiceGrid style={styles.wrap}>
                        {(["standard_apartment", "duplex"] as const).map(
                          (value) => (
                            <ChoiceChip
                              key={value}
                              label={apartmentSubtypeLabel(value)}
                              selected={apartmentSubtype === value}
                              onPress={() => changeApartmentSubtype(value)}
                              testID={`requirement-apartment-subtype-${value}`}
                              role="radio"
                            />
                          ),
                        )}
                      </ChoiceGrid>
                    </>
                  )}
                  {propertyType === "floor" && (
                    <>
                      <Text
                        style={[
                          styles.heading,
                          {
                            textAlign: isRTL ? "right" : "left",
                            writingDirection: isRTL ? "rtl" : "ltr",
                          },
                        ]}
                      >
                        {label("Floor use", "استخدام الدور")}
                      </Text>
                      <ChoiceGrid style={styles.wrap}>
                        {(["residential", "commercial"] as const).map(
                          (value) => (
                            <ChoiceChip
                              key={value}
                              label={label(
                                value === "residential"
                                  ? "Residential"
                                  : "Commercial",
                                value === "residential" ? "سكني" : "تجاري",
                              )}
                              selected={floorUse === value}
                              onPress={() => transitionFloor(value)}
                              testID={`requirement-floor-use-${value}`}
                              role="radio"
                            />
                          ),
                        )}
                      </ChoiceGrid>
                    </>
                  )}
                </>
              )}
              {step === 2 && (
                <RequiredField id="areas">
                  <Text
                    style={[
                      styles.heading,
                      {
                        textAlign: isRTL ? "right" : "left",
                        writingDirection: isRTL ? "rtl" : "ltr",
                      },
                    ]}
                  >
                    {t("requirements.areas")}
                  </Text>
                  <View
                    style={[styles.wrap, { direction: isRTL ? "rtl" : "ltr" }]}
                  >
                    <ChoiceChip
                      label={label("All Kuwait", "كل مناطق الكويت")}
                      selected={areaMode === "all_kuwait"}
                      onPress={() => {
                        setAreaMode("all_kuwait");
                        setAreas([]);
                      }}
                      testID="requirement-all-kuwait"
                      role="radio"
                    />
                    <ChoiceChip
                      label={label("Specific areas", "مناطق محددة")}
                      selected={areaMode !== "all_kuwait"}
                      onPress={() => setAreaMode("specific_areas")}
                      testID="requirement-specific-areas"
                      role="radio"
                    />
                  </View>
                  {areaMode !== "all_kuwait" && (
                    <KuwaitAreaSelector
                      selectedIds={areas}
                      onChange={(ids) => {
                        setAreas(ids);
                        if (ids.length) setAreaMode("specific_areas");
                      }}
                      multiSelect
                      testID="requirement-area-selector"
                    />
                  )}
                </RequiredField>
              )}
              {step === 3 && (
                <View testID="requirement-core-step">
                  <RequestSection
                    title={
                      propertyType === "whole_building" ||
                      propertyType === "commercial_complex"
                        ? label("Building and units", "المبنى والوحدات")
                        : propertyType === "warehouse"
                          ? label(
                              "Use and specifications",
                              "الاستخدام والمواصفات",
                            )
                          : label("Rooms and area", "الغرف والمساحة")
                    }
                  >
                    {propertyType === "other_built_property" && (
                      <RequiredField
                        id="propertyUse"
                        label={label("Property use", "تصنيف العقار")}
                      >
                        <ChoiceGrid>
                          {(["residential", "commercial"] as const).map(
                            (value) => (
                              <ChoiceChip
                                key={value}
                                label={
                                  value === "residential"
                                    ? label("Residential", "سكني")
                                    : label("Commercial", "تجاري")
                                }
                                selected={propertyUse === value}
                                role="radio"
                                onPress={() => {
                                  setPropertyUse(value);
                                  if (value !== "commercial") {
                                    setCommercialServices({});
                                    setAutomaticNumberCount("");
                                    setCommercialActivity("");
                                    setBathroomsEnabled(false);
                                    setKitchenEnabled(false);
                                  }
                                  setBedrooms("");
                                  setBathrooms("");
                                  setRequiredArea("");
                                  setUnspecified((current) =>
                                    current.filter(
                                      (field) => field === "budget",
                                    ),
                                  );
                                }}
                              />
                            ),
                          )}
                        </ChoiceGrid>
                      </RequiredField>
                    )}

                    {needsSize && (
                      <View style={{ gap: 8 }}>
                        <Text
                          style={{
                            color: colors.foreground,
                            fontFamily: fonts.semiBold,
                          }}
                        >
                          {label("Commercial activity", "النشاط التجاري")}
                        </Text>
                        <TextInput
                          value={commercialActivity}
                          onChangeText={setCommercialActivity}
                          maxLength={250}
                          placeholder={label(
                            "Enter the commercial activity",
                            "اكتب النشاط التجاري",
                          )}
                          style={styles.input}
                          testID="requirement-commercial-activity"
                          accessibilityLabel={label(
                            "Commercial activity",
                            "النشاط التجاري",
                          )}
                        />
                      </View>
                    )}
                    {editableLeadingFields.length > 0 && (
                      <RequirementCatalogPreferences
                        scopeKey={`${scopeKey}:leading`}
                        propertyType={propertyType}
                        floorUse={floorUse}
                        values={catalog}
                        onChange={setCatalog}
                        onInvalidChange={catalogInvalidBridge}
                        fields={editableLeadingFields}
                      />
                    )}
                    {unitApplicable && (
                      <>
                        <RequiredField id="bedrooms">
                          <NumericQuickPick
                            inline
                            scopeKey={scopeKey}
                            label={label(
                              "Bedrooms — at least",
                              "غرف النوم — على الأقل",
                            )}
                            value={bedrooms}
                            onChangeText={chooseRequiredCount(
                              "bedrooms",
                              setBedrooms,
                            )}
                            testID="requirement-bedrooms-quick-pick"
                          />
                        </RequiredField>
                        <NumericQuickPick
                          inline
                          scopeKey={scopeKey}
                          label={label(
                            "Master bedrooms — at least",
                            "غرف ماستر — على الأقل",
                          )}
                          value={masterBedrooms}
                          onChangeText={setMasterBedrooms}
                          quickPickValues={[0, 1, 2, 3, 4, 5]}
                          testID="requirement-master-bedrooms"
                        />
                        <RequiredField id="bathrooms">
                          <NumericQuickPick
                            inline
                            scopeKey={scopeKey}
                            label={label(
                              "Bathrooms — at least",
                              "الحمامات — على الأقل",
                            )}
                            value={bathrooms}
                            onChangeText={chooseRequiredCount(
                              "bathrooms",
                              setBathrooms,
                            )}
                            testID="requirement-bathrooms-quick-pick"
                          />
                        </RequiredField>
                        <NumericQuickPick
                          inline
                          scopeKey={scopeKey}
                          label={label(
                            "Living rooms — at least",
                            "الصالات — على الأقل",
                          )}
                          value={livingRooms}
                          onChangeText={setLivingRooms}
                          quickPickValues={[0, 1, 2, 3, 4, 5]}
                          testID="requirement-living-rooms"
                        />
                      </>
                    )}
                    {!needsSize &&
                      applicableCoreFields.has("parkingSpaceCount") && (
                        <NumericQuickPick
                          inline
                          scopeKey={scopeKey}
                          label={label(
                            "Parking — at least",
                            "المواقف — على الأقل",
                          )}
                          value={parking}
                          onChangeText={setParking}
                          quickPickValues={[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]}
                          testID="requirement-parking"
                        />
                      )}
                    {applicableCoreFields.has("floorNumber") && (
                      <NumericQuickPick
                        inline
                        scopeKey={scopeKey}
                        label={label("Floor", "الطابق")}
                        value={floorNumber}
                        onChangeText={setFloorNumber}
                        testID="requirement-floor-number"
                      />
                    )}
                    {(needsSize ||
                      applicableCoreFields.has("builtUpAreaSquareMeters")) && (
                      <RequiredField
                        id="area"
                        label={label(
                          "Required area (m²)",
                          "المساحة المطلوبة (م²)",
                        )}
                      >
                        <TextInput
                          value={requiredArea}
                          onChangeText={constrain("area", setRequiredArea)}
                          placeholder={label(
                            "Required area (m²)",
                            "المساحة المطلوبة (م²)",
                          )}
                          keyboardType="decimal-pad"
                          style={styles.input}
                          testID="requirement-required-area"
                        />
                        {needsSize && unspecifiedChoice("area")}
                      </RequiredField>
                    )}
                    {editableSpecificationFields.length > 0 && (
                      <RequirementCatalogPreferences
                        scopeKey={`${scopeKey}:specifications`}
                        propertyType={propertyType}
                        floorUse={floorUse}
                        values={catalog}
                        onChange={setCatalog}
                        onInvalidChange={catalogInvalidBridge}
                        fields={editableSpecificationFields}
                      />
                    )}
                    {purpose === "rent" && coreApplicable && (
                      <>
                        <Text
                          style={[
                            styles.heading,
                            {
                              textAlign: isRTL ? "right" : "left",
                              writingDirection: isRTL ? "rtl" : "ltr",
                            },
                          ]}
                        >
                          {label("Occupancy", "الإشغال")}
                        </Text>
                        <ChoiceGrid style={styles.wrap}>
                          {(
                            [
                              "family",
                              "bachelor",
                              "company_staff",
                              "women",
                              "mixed",
                            ] as const
                          ).map((value) => (
                            <ChoiceChip
                              key={value}
                              label={
                                value === "family"
                                  ? label("Family", "عائلي")
                                  : value === "bachelor"
                                    ? label("Bachelors", "عزاب")
                                    : value === "company_staff"
                                      ? label("Companies", "شركات")
                                      : value === "women"
                                        ? label("Women", "سيدات")
                                        : label("Mixed", "مختلط")
                              }
                              selected={occupancy === value}
                              onPress={() =>
                                setOccupancy((current) =>
                                  current === value ? undefined : value,
                                )
                              }
                              role="radio"
                            />
                          ))}
                        </ChoiceGrid>
                      </>
                    )}
                    {kitchensApply(propertyType, floorUse ?? propertyUse) && (
                      <KitchenFields
                        scopeKey={`requirement:${propertyType}:kitchens`}
                        value={kitchens}
                        onChange={setKitchens}
                        commercial={needsSize}
                        onInvalidChange={(invalid) =>
                          setKitchenDraftInvalid(invalid)
                        }
                      />
                    )}
                  </RequestSection>
                  {showPreferredAmenities && (
                    <View
                      style={styles.services}
                      testID="requirement-amenities-flow"
                    >
                      <Text
                        accessibilityRole="header"
                        style={[
                          styles.heading,
                          {
                            color: colors.foreground,
                            fontFamily: fonts.bold,
                            textAlign: isRTL ? "right" : "left",
                          },
                        ]}
                      >
                        {label(
                          "Which services are required?",
                          "شنو الخدمات المطلوبة؟",
                        )}
                      </Text>
                      <Text
                        style={{
                          color: colors.mutedForeground,
                          textAlign: isRTL ? "right" : "left",
                        }}
                      >
                        {label(
                          "You can select more than one service.",
                          "تقدر تختار أكثر من خدمة.",
                        )}
                      </Text>
                      {propertyType === "chalet" && (
                        <RequirementServiceGroup
                          title={label("Pool and sea", "المسبح والبحر")}
                        >
                          <RequirementServiceRow
                            label={label("Pool", "مسبح")}
                            state={
                              poolExcluded ||
                              services.includes("swimmingPool:excluded")
                                ? "excluded"
                                : poolSelected
                                  ? "required"
                                  : "unset"
                            }
                            onPress={() =>
                              setPoolPreference(poolSelected ? undefined : true)
                            }
                            onExclude={() =>
                              setPoolPreference(
                                poolExcluded ||
                                  services.includes("swimmingPool:excluded")
                                  ? undefined
                                  : false,
                              )
                            }
                            testID="requirement-service-swimmingPool"
                          />
                          <RequirementCatalogPreferences
                            scopeKey={"chalet-waterfront"}
                            propertyType={propertyType}
                            values={catalog}
                            onChange={setCatalog}
                            fields={["hasWaterfront"]}
                            inlineFeatures
                          />
                        </RequirementServiceGroup>
                      )}
                      {coreApplicable && (
                        <RequirementServiceGroup
                          title={label("Property amenities", "مرافق العقار")}
                          collapsible
                        >
                          {purpose === "rent" &&
                            propertyType !== "chalet" &&
                            RENT_SERVICES.map((service) => {
                              const pool =
                                service === "swimmingPool" &&
                                poolCatalogApplies;
                              const selected = pool
                                ? poolSelected
                                : services.includes(service);
                              return (
                                <RequirementServiceRow
                                  key={service}
                                  label={
                                    AMENITY_LABELS[service][
                                      language === "ar" ? "ar" : "en"
                                    ]
                                  }
                                  state={
                                    (pool && poolExcluded) ||
                                    services.includes(`${service}:excluded`)
                                      ? "excluded"
                                      : selected
                                        ? "required"
                                        : "unset"
                                  }
                                  onPress={() =>
                                    pool
                                      ? setPoolPreference(
                                          selected ? undefined : true,
                                        )
                                      : toggleService(service)
                                  }
                                  onExclude={
                                    pool
                                      ? () =>
                                          setPoolPreference(
                                            poolExcluded ? undefined : false,
                                          )
                                      : () =>
                                          setServices((current) =>
                                            current.includes(
                                              `${service}:excluded`,
                                            )
                                              ? current.filter(
                                                  (item) =>
                                                    item !==
                                                    `${service}:excluded`,
                                                )
                                              : [
                                                  ...current.filter(
                                                    (item) => item !== service,
                                                  ),
                                                  `${service}:excluded`,
                                                ],
                                          )
                                  }
                                  testID={"requirement-service-" + service}
                                />
                              );
                            })}
                          <RequirementCatalogPreferencesProxy
                            keys={[
                              "elevator",
                              "garden",
                              "bbq_area",
                              "private_roof",
                              "balcony",
                            ]}
                            amenities={amenities}
                            excluded={excludedAmenities}
                            onAmenitiesChange={setAmenities}
                            onExcludedChange={setExcludedAmenities}
                          />
                        </RequirementServiceGroup>
                      )}
                      {(coreApplicable ||
                        applicableCoreFields.has("hasCentralAC")) && (
                        <RequirementServiceGroup
                          title={label("Inside the unit", "داخل الوحدة")}
                          collapsible
                        >
                          {applicableCoreFields.has("hasCentralAC") && (
                            <RequirementServiceRow
                              label={
                                AMENITY_LABELS.centralAC[
                                  language === "ar" ? "ar" : "en"
                                ]
                              }
                              state={
                                centralACPreference === undefined
                                  ? "unset"
                                  : centralACPreference
                                    ? "required"
                                    : "excluded"
                              }
                              onPress={() =>
                                setCentralACPreference((value) =>
                                  value === true ? undefined : true,
                                )
                              }
                              onExclude={() =>
                                setCentralACPreference((value) =>
                                  value === false ? undefined : false,
                                )
                              }
                              testID="requirement-central-ac"
                            />
                          )}
                          {coreApplicable && (
                            <RequirementCatalogPreferencesProxy
                              keys={[
                                "heating",
                                "maid_room",
                                "laundry_room",
                                "solar_heater",
                              ]}
                              amenities={amenities}
                              excluded={excludedAmenities}
                              onAmenitiesChange={setAmenities}
                              onExcludedChange={setExcludedAmenities}
                            />
                          )}
                        </RequirementServiceGroup>
                      )}
                      {(coreApplicable ||
                        amenityCatalogFields.some(
                          (field) => purpose !== "rent" || field !== "hasPool",
                        )) && (
                        <RequirementServiceGroup
                          title={label("Building services", "خدمات المبنى")}
                          collapsible
                        >
                          {coreApplicable && (
                            <>
                              <RequirementServiceRow
                                label={label("Driver room", "غرفة سائق")}
                                state={
                                  driverRoom === undefined
                                    ? "unset"
                                    : driverRoom
                                      ? "required"
                                      : "excluded"
                                }
                                onPress={() =>
                                  setDriverRoom((value) =>
                                    value === true ? undefined : true,
                                  )
                                }
                                onExclude={() =>
                                  setDriverRoom((value) =>
                                    value === false ? undefined : false,
                                  )
                                }
                                testID="requirement-driver-room"
                              />
                              <RequirementCatalogPreferencesProxy
                                keys={["security_guard"]}
                                amenities={amenities}
                                excluded={excludedAmenities}
                                onAmenitiesChange={setAmenities}
                                onExcludedChange={setExcludedAmenities}
                              />
                            </>
                          )}
                          <RequirementCatalogPreferences
                            scopeKey={
                              "requirement-catalog:" +
                              propertyType +
                              ":" +
                              (floorUse ?? "none")
                            }
                            propertyType={propertyType}
                            floorUse={floorUse}
                            values={catalog}
                            onChange={setCatalog}
                            onInvalidChange={catalogInvalidBridge}
                            fields={
                              propertyType === "chalet"
                                ? amenityCatalogFields.filter(
                                    (field) =>
                                      field !== "hasPool" &&
                                      field !== "hasWaterfront",
                                  )
                                : coreApplicable && purpose === "rent"
                                  ? amenityCatalogFields.filter(
                                      (field) => field !== "hasPool",
                                    )
                                  : amenityCatalogFields
                            }
                            inlineFeatures
                          />
                        </RequirementServiceGroup>
                      )}
                    </View>
                  )}
                  {needsSize && (
                    <CommercialRequirementServices
                      register={requiredForm.register}
                      office={officeServices}
                      value={commercialServices}
                      onChange={(next) => {
                        if (!next.parkingTypes?.includes("private"))
                          setParking("");
                        setCommercialServices(next);
                      }}
                      count={automaticNumberCount}
                      onCountChange={setAutomaticNumberCount}
                      centralAC={centralACPreference}
                      onCentralACChange={setCentralACPreference}
                      bathroomsEnabled={bathroomsEnabled}
                      kitchenEnabled={kitchenEnabled}
                      onToggleFacility={toggleCommercialFacility}
                    />
                  )}
                  {needsSize &&
                    commercialServices.parkingTypes?.includes("private") && (
                      <NumericQuickPick
                        inline
                        scopeKey={scopeKey}
                        label={label(
                          "Private parking count",
                          "عدد المواقف الخاصة",
                        )}
                        value={parking}
                        onChangeText={setParking}
                        quickPickValues={[0, 1, 2, 3, 4, 5]}
                        testID="requirement-private-parking-count"
                      />
                    )}
                </View>
              )}
              {step === 4 && (
                <>
                  <RequestSection
                    title={label(
                      "Where does the client want?",
                      "وين يبي العميل؟",
                    )}
                  >
                    {
                      <RequiredField id="areas">
                        <Text
                          style={[
                            styles.heading,
                            {
                              textAlign: isRTL ? "right" : "left",
                              writingDirection: isRTL ? "rtl" : "ltr",
                            },
                          ]}
                        >
                          {t("requirements.areas")}
                        </Text>
                        <View
                          style={[
                            styles.wrap,
                            { direction: isRTL ? "rtl" : "ltr" },
                          ]}
                        >
                          <ChoiceChip
                            label={label("All Kuwait", "كل مناطق الكويت")}
                            selected={areaMode === "all_kuwait"}
                            onPress={() => {
                              setAreaMode("all_kuwait");
                              setAreas([]);
                            }}
                            testID="requirement-all-kuwait"
                            role="radio"
                          />
                          <ChoiceChip
                            label={label("Specific areas", "مناطق محددة")}
                            selected={areaMode === "specific_areas"}
                            onPress={() => setAreaMode("specific_areas")}
                            testID="requirement-specific-areas"
                            role="radio"
                          />
                        </View>
                        {areaMode !== "all_kuwait" && (
                          <KuwaitAreaSelector
                            selectedIds={areas}
                            onChange={(ids) => {
                              setAreas(ids);
                              if (ids.length) setAreaMode("specific_areas");
                            }}
                            multiSelect
                            testID="requirement-area-selector"
                          />
                        )}
                      </RequiredField>
                    }
                  </RequestSection>
                  <RequestSection
                    title={label("What is the budget?", "كم ميزانيته؟")}
                  >
                    <RequiredField id="budget" label={t("requirements.budget")}>
                      <RequestBudgetFields
                        minimum={minimum}
                        maximum={maximum}
                        onMinimumChange={constrain("budget", setMinimum)}
                        onMaximumChange={constrain("budget", setMaximum)}
                      />
                      {unspecifiedChoice("budget")}
                    </RequiredField>
                    {purpose === "rent" && (
                      <>
                        <Text
                          style={{
                            textAlign: isRTL ? "right" : "left",
                            fontFamily: fonts.semiBold,
                          }}
                        >
                          {label("Price cadence", "دورية السعر")}
                        </Text>
                        <Text
                          style={{
                            textAlign: isRTL ? "right" : "left",
                            color: colors.mutedForeground,
                          }}
                        >
                          {label(
                            "Price period, not contract duration.",
                            "هذي دورية السعر، مو مدة العقد.",
                          )}
                        </Text>
                        <View
                          style={[
                            styles.wrap,
                            { direction: isRTL ? "rtl" : "ltr" },
                          ]}
                        >
                          {(["daily", "monthly", "yearly"] as const).map(
                            (value) => (
                              <ChoiceChip
                                key={value}
                                label={
                                  value === "daily"
                                    ? label("Daily", "يومياً")
                                    : value === "monthly"
                                      ? label("Monthly", "شهرياً")
                                      : label("Yearly", "سنوياً")
                                }
                                selected={cadence === value}
                                onPress={() => setCadence(value)}
                                testID={`requirement-rental-period-${value}`}
                                role="radio"
                              />
                            ),
                          )}
                        </View>
                      </>
                    )}
                  </RequestSection>
                  <RequestSection
                    title={label("Notes — optional", "ملاحظات — اختياري")}
                    collapsible
                  >
                    <TextInput
                      value={notes}
                      onChangeText={setNotes}
                      multiline
                      style={[styles.input, styles.notes]}
                      testID="requirement-notes"
                    />
                  </RequestSection>
                </>
              )}
              {step === 5 &&
                (() => {
                  const result = candidate();
                  return result.ok ? (
                    <RequestReview
                      requirement={result.value}
                      onEdit={(section) => {
                        if (saving) return;
                        setReviewEdit(true);
                        setStep(
                          section === "budget" ||
                            section === "location" ||
                            section === "notes"
                            ? 4
                            : section === "overview"
                              ? 1
                              : 3,
                        );
                      }}
                    />
                  ) : (
                    <Text accessibilityRole="alert">{result.message}</Text>
                  );
                })()}
            </KeyboardAwareScrollViewCompat>
          </View>
        </RequiredFormProvider>
        <View
          style={[
            styles.footer,
            { paddingBottom: Math.max(insets.bottom, 16) },
          ]}
        >
          <View
            style={[
              styles.actions,
              { flexDirection: isRTL ? "row-reverse" : "row" },
            ]}
          >
            <Button
              title={t("capture.back")}
              onPress={formBack}
              variant="outline"
              style={styles.flex}
            />
            {step === 3 ? (
              <Button
                title={label("Next: review", "التالي: المراجعة")}
                onPress={review}
                style={styles.flex}
                testID="requirement-next"
              />
            ) : step === 5 ? (
              <Button
                title={label("Save request", "حفظ الطلب")}
                onPress={() => void saveWithImport()}
                disabled={
                  saving ||
                  !!confirmedRequirement.current ||
                  !!uncertainRequirement.current ||
                  !!editConflictRequirement.current ||
                  kitchenDraftInvalid
                }
                loading={saving}
                style={styles.flex}
                testID="requirement-save"
              />
            ) : (
              <Button
                title={
                  step === 4
                    ? label("Next: specifications", "التالي: المواصفات")
                    : t("capture.next")
                }
                onPress={nextStep}
                style={styles.flex}
                testID="requirement-next"
              />
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

function RequirementCatalogPreferencesProxy({
  keys,
  amenities,
  excluded,
  onAmenitiesChange,
  onExcludedChange,
}: {
  keys: readonly ResidentialAmenity[];
  amenities: readonly ResidentialAmenity[];
  excluded: readonly ResidentialAmenity[];
  onAmenitiesChange(values: readonly ResidentialAmenity[]): void;
  onExcludedChange(values: readonly ResidentialAmenity[]): void;
}) {
  const { language } = useI18n();
  return (
    <>
      {keys.map((amenity) => {
        const required = amenities.includes(amenity);
        const isExcluded = excluded.includes(amenity);
        const set = (next: "required" | "excluded" | "unset") => {
          onAmenitiesChange([
            ...amenities.filter((value) => value !== amenity),
            ...(next === "required" ? [amenity] : []),
          ]);
          onExcludedChange([
            ...excluded.filter((value) => value !== amenity),
            ...(next === "excluded" ? [amenity] : []),
          ]);
        };
        return (
          <RequirementServiceRow
            key={amenity}
            label={AMENITY_LABELS[amenity][language === "ar" ? "ar" : "en"]}
            state={isExcluded ? "excluded" : required ? "required" : "unset"}
            onPress={() => set(required ? "unset" : "required")}
            onExclude={() => set(isExcluded ? "unset" : "excluded")}
            testID={"requirement-preferred-amenity-" + amenity}
          />
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  menu: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  progress: {
    direction: "ltr",
    justifyContent: "space-around",
    paddingHorizontal: 12,
    paddingBottom: 10,
    gap: 4,
    flexWrap: "wrap",
  },
  step: { fontSize: 13 },
  draftAction: { padding: 12, marginHorizontal: 16, borderRadius: 10 },
  services: { gap: 9, marginVertical: 10 },
  reviewCard: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 6 },
  reviewRow: {
    direction: "ltr",
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: 8,
    gap: 10,
  },
  container: { flex: 1 },
  body: { flex: 1 },
  header: {
    direction: "ltr",
    minHeight: 60,
    padding: 20,
    alignItems: "center",
    justifyContent: "space-between",
  },
  title: { fontSize: 19 },
  content: { padding: 20, gap: 12 },
  heading: { fontSize: 20, marginTop: 6, marginBottom: 8 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: "#999",
    borderRadius: 12,
    paddingHorizontal: 14,
    marginBottom: 8,
  },
  notes: { minHeight: 110, textAlignVertical: "top", paddingTop: 12 },
  summaryTitle: { fontSize: 17, fontWeight: "700" },
  summary: { fontSize: 15, lineHeight: 22 },
  recoveryActions: { gap: 10, paddingVertical: 8 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, padding: 16 },
  actions: { direction: "ltr", gap: 10 },
  flex: { flex: 1 },
});
