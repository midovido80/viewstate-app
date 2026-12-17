import Animated from "react-native-reanimated";
import { useSettledResultsMotion } from "./DiscoveryMotion";
import { CircleCoverImage } from "./CircleCoverImage";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import type { Property } from "@workspace/property-domain";
import { Text } from "./AppText";
import { CircleSharedDetails } from "./CircleSharedDetails";
import { useRealAccount } from "@/contexts/RealAccountContext";
import { useI18n } from "@/contexts/I18nContext";
import { useColors } from "@/hooks/useColors";
import { circleRpc, listTrustCircles } from "@/services/circleMatchingApi";
import {
  CircleMatchingSource,
  type SharedCircleProperty,
} from "@/services/circleMatchingSource";
import type { CircleDirectory } from "@/services/circleMemberActions";
import {
  filterProperty,
  type PropertySearchFilters,
} from "@/services/propertySearchFilters";
import { createGlobalSearch } from "@/services/globalSearch";
import { getPropertyCardSummary } from "@/services/cardSummaryPresentation";
import { getAreaById } from "@/constants/kuwait-areas";
import { formatPrice, formatRentalPrice } from "@/constants/market";
type Row = {
  viewer: string;
  circleId: string;
  circleName: string;
  row: SharedCircleProperty;
  property: Property;
  publisher: string;
};
export function CirclePropertySearch({
  query,
  filters,
}: {
  query: string;
  filters: PropertySearchFilters;
}) {
  const account = useRealAccount(),
    { language, isRTL, t } = useI18n(),
    c = useColors(),
    ar = language === "ar";
  const [rows, setRows] = useState<Row[]>([]),
    [busy, setBusy] = useState(true),
    [failed, setFailed] = useState(false),
    [reload, setReload] = useState(0),
    [detail, setDetail] = useState<Row>();
  useEffect(() => {
    let live = true;
    setRows([]);
    setDetail(undefined);
    setFailed(false);
    setBusy(true);
    if (!account) {
      setBusy(false);
      return;
    }
    void (async () => {
      const circles = await listTrustCircles(account.request);
      const loaded = await Promise.all(
        circles.map(async (circle) => {
          const [catalog, directory] = await Promise.all([
            circleRpc<SharedCircleProperty[]>(
              account.request,
              "vs_circle_catalog",
              { p_circle: circle.id },
            ),
            circleRpc<CircleDirectory>(account.request, "vs_circle_directory", {
              p_circle: circle.id,
            }),
          ]);
          const candidates = await new CircleMatchingSource(
            async () => catalog,
          ).getCandidates();
          return candidates.map(({ property }) => {
            const row = catalog.find((r) => r.id === property.core.id)!;
            return {
              viewer: account.profile.user_id,
              circleId: circle.id,
              circleName: circle.name,
              row,
              property,
              publisher:
                directory.members.find((m) => m.user_id === row.publisher_id)
                  ?.display_name ?? (ar ? "ناشر الإعلان" : "Publisher"),
            };
          });
        }),
      );
      account.assertActive();
      if (live) setRows(loaded.flat());
    })()
      .catch(() => {
        if (live) setFailed(true);
      })
      .finally(() => {
        if (live) setBusy(false);
      });
    return () => {
      live = false;
    };
  }, [account?.profile.user_id, reload]);
  const safeDetail =
    detail?.viewer === account?.profile.user_id ? detail : undefined;
  const filtered = rows.filter(
    (item) =>
      item.viewer === account?.profile.user_id &&
      filterProperty(item.property, filters, item.publisher) &&
      (!query.trim() ||
        createGlobalSearch({
          people: [],
          properties: [item.property],
          requirements: [],
        })(query).properties.length > 0),
  );
  const resultMotion = useSettledResultsMotion(
    filtered.map((item) => item.circleId + item.row.id).join(":"),
    !busy && !failed,
  );
  if (!account)
    return (
      <Text>
        {ar
          ? "سجّل الدخول للبحث في دوائرك."
          : "Sign in to search your circles."}
      </Text>
    );
  return (
    <Animated.ScrollView
      style={resultMotion}
      contentContainerStyle={{ padding: 16, gap: 12 }}
    >
      {busy ? (
        <ActivityIndicator />
      ) : failed ? (
        <Pressable onPress={() => setReload((n) => n + 1)}>
          <Text>
            {ar
              ? "تعذّر تحميل عقارات الدوائر — أعد المحاولة"
              : "Could not load circle listings — retry"}
          </Text>
        </Pressable>
      ) : !filtered.length ? (
        <Text>
          {ar
            ? "لا توجد عقارات مشاركة تطابق البحث والفلاتر."
            : "No shared listings match your search and filters."}
        </Text>
      ) : (
        filtered.map((item) => (
          <Pressable
            key={item.circleId + item.row.id}
            accessibilityRole="button"
            onPress={() => setDetail(item)}
            style={{
              backgroundColor: c.card,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: c.border,
              padding: 14,
              gap: 8,
            }}
          >
            <CircleCoverImage
              circleId={item.circleId}
              propertyId={item.row.id}
            />
            <Text
              style={{
                textAlign: isRTL ? "right" : "left",
                color: c.foreground,
                fontWeight: "bold",
              }}
            >
              {item.property.listingTitle ||
                t(`propertyType.${item.property.core.propertyType}` as never)}
            </Text>
            <Text>
              {
                getAreaById(item.property.core.locationArea.id)?.[
                  language === "ar" ? "ar" : "en"
                ]
              }
            </Text>
            <Text>
              {item.property.activeOffer.transaction === "rent"
                ? formatRentalPrice(
                    item.property.activeOffer.rentalPrice.amount,
                    item.property.activeOffer.rentalPrice.currencyCode,
                    item.property.activeOffer.rentalPeriodId,
                    language,
                    (key) => t(key as never),
                  )
                : formatPrice(
                    item.property.activeOffer.salePrice.amount,
                    item.property.activeOffer.salePrice.currencyCode,
                    language,
                  )}
            </Text>
            <Text>
              {item.publisher} · {item.circleName}
            </Text>
          </Pressable>
        ))
      )}
      <CircleSharedDetails
        circleId={safeDetail?.circleId}
        publicationId={safeDetail?.row.id}
        property={safeDetail?.property}
        onClose={() => setDetail(undefined)}
      />
    </Animated.ScrollView>
  );
}
