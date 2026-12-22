import { useCallback } from "react";
import { useRouter } from "expo-router";
import type { Property } from "@workspace/property-domain";
import { getAreaById } from "@/constants/kuwait-areas";
import { formatPrice, formatRentalPrice } from "@/constants/market";
import { useI18n } from "@/contexts/I18nContext";
import { useUserData } from "@/contexts/UserDataContext";
import { useRecordChoice } from "@/hooks/useRecordChoice";
import { similarSavedProperties } from "@/services/recordDuplicates";

/** Asks before a manual save creates a second copy of a saved listing. */
export function useSimilarPropertyCheck() {
  const { store } = useUserData();
  const { language, t } = useI18n();
  const router = useRouter();
  const { ask, dialog } = useRecordChoice<"open" | "save">("similar-property");
  /** true: continue the save. false: the user stayed or opened the saved record. */
  const confirmSave = useCallback(
    async (candidate: Property): Promise<boolean> => {
      const similar = similarSavedProperties(
        candidate,
        await store.getProperties(),
      );
      const match = similar[0];
      if (!match) return true;
      const ar = language === "ar";
      const offer = match.activeOffer;
      const summary = [
        t(`propertyType.${match.core.propertyType}`),
        getAreaById(match.core.locationArea.id)?.[language],
        match.core.block
          ? `${ar ? "قطعة" : "Block"} ${match.core.block}`
          : undefined,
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
            ),
      ]
        .filter(Boolean)
        .join(" · ");
      const more =
        similar.length > 1
          ? ar
            ? `\nعدد العقارات المشابهة: ${similar.length}`
            : `\nSimilar properties: ${similar.length}`
          : "";
      const choice = await ask({
        title: ar ? "عندك عقار مشابه" : "You have a similar property",
        message: ar
          ? `${summary}${more}\nهل هذا عقار مختلف أم نفسه؟`
          : `${summary}${more}\nIs this a different property or the same one?`,
        cancelLabel: ar ? "رجوع للمراجعة" : "Back to review",
        actions: [
          {
            key: "open",
            label: ar ? "افتح العقار الموجود" : "Open the saved property",
          },
          {
            key: "save",
            label: ar ? "عقار مختلف، احفظه" : "Different property, save it",
          },
        ],
      });
      if (choice === "open")
        router.push(`/property/${encodeURIComponent(match.core.id)}` as never);
      return choice === "save";
    },
    [ask, language, router, store, t],
  );
  return { confirmSave, dialog };
}
