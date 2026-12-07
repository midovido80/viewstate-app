import { Text } from "@/components/AppText";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { Button } from "@/components/Button";
import { ImportCancelActions } from "@/components/ImportCancelActions";
import { useI18n } from "@/contexts/I18nContext";
import { useUserData } from "@/contexts/UserDataContext";
import type { ImportEntry } from "@/services/importInbox";
import { prepareQuickPersonSession } from "@/services/quickCapture";
import { resolvedPersonCapture } from "@/services/quickPersonDraft";
import { nextDesign as n } from "@/constants/nextDesign";

function ImportCard({ entry }: { entry: ImportEntry }) {
  const { storage, store } = useUserData();
  const { language, fonts, isRTL } = useI18n();
  const router = useRouter();
  const ar = language === "ar";
  const [savedPath, setSavedPath] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setLoading(true);
    void (async () => {
      if (entry.personDraft) {
        const person = await resolvedPersonCapture(entry, store);
        return person ? `/person/${encodeURIComponent(person.id)}` : undefined;
      }
      if (!entry.targetId) return undefined;
      const target = await (entry.targetKind === "requirement"
        ? store.getRequirement(entry.targetId)
        : store.getProperty(entry.targetId));
      return target
        ? entry.targetKind === "requirement"
          ? `/requirement/view/${encodeURIComponent(entry.targetId)}`
          : `/property/${encodeURIComponent(entry.targetId)}`
        : undefined;
    })()
      .then((path) => {
        if (active) {
          setSavedPath(path);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setLoading(false);
          setError(
            ar
              ? "تعذر التحقق من حالة السجل. حاول الاستكمال مرة أخرى."
              : "Could not check the saved record. Try continuing again.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [entry, store, ar]);
  const resume = async () => {
    if (busy || loading) return;
    setBusy(true);
    setError("");
    try {
      if (savedPath) router.push(savedPath as never);
      else if (entry.personDraft)
        router.push(
          (await prepareQuickPersonSession(storage, entry.id)) as never,
        );
      else
        router.push(`/intake-review/${encodeURIComponent(entry.id)}` as never);
    } catch {
      setError(
        ar
          ? "تعذر فتح المسودة. قد تكون محذوفة أو محفوظة بالفعل؛ ارجع لقائمة الاستيراد."
          : "Could not open the draft. It may have been deleted or saved; reopen the import list.",
      );
    } finally {
      setBusy(false);
    }
  };
  const align = isRTL ? ("right" as const) : ("left" as const);
  const missingSavedPerson =
    Boolean(entry.savedPersonId) && !loading && !savedPath && !error;
  return (
    <View
      style={{
        gap: 8,
        borderBottomWidth: 1,
        borderColor: n.border,
        paddingVertical: 12,
      }}
    >
      <Text
        style={{ color: n.muted, fontFamily: fonts.regular, textAlign: align }}
      >
        {savedPath || entry.savedPersonId
          ? ar
            ? "تم الحفظ — أثر استيراد"
            : "Saved — import receipt"
          : entry.personDraft
            ? ar
              ? "مسودة شخص"
              : "Person draft"
            : ar
              ? "مسودة عقار أو طلب"
              : "Property or request draft"}
      </Text>
      <Text
        numberOfLines={3}
        style={{ color: n.ink, fontFamily: fonts.medium, textAlign: align }}
      >
        {entry.personDraft
          ? [
              entry.personDraft.name,
              entry.personDraft.phone,
              entry.personDraft.notes,
            ]
              .filter(Boolean)
              .join(" · ")
          : entry.text || (ar ? "مرفقات بدون نص" : "Attachments without text")}
      </Text>
      {missingSavedPerson ? (
        <Text
          style={{
            color: n.muted,
            fontFamily: fonts.regular,
            textAlign: align,
          }}
        >
          {ar
            ? "الشخص المحفوظ لم يعد موجودًا. تقدر تحذف أثر الاستيراد."
            : "The saved person no longer exists. You can remove the import receipt."}
        </Text>
      ) : (
        <Button
          title={
            savedPath
              ? ar
                ? "فتح السجل المحفوظ"
                : "Open saved record"
              : ar
                ? "استكمال"
                : "Continue"
          }
          variant="outline"
          disabled={loading || busy}
          loading={busy}
          onPress={() => void resume()}
          testID={`quick-import-resume-${entry.id}`}
        />
      )}
      <ImportCancelActions
        importId={entry.id}
        busy={busy}
        allowReceiptRemoval
        onRemoved={() => {}}
      />
      {!!error && (
        <Text
          accessibilityRole="alert"
          style={{ color: n.red, textAlign: align }}
        >
          {error}
        </Text>
      )}
    </View>
  );
}
export function QuickImportList({ entries }: { entries: ImportEntry[] }) {
  return (
    <>
      {entries
        .slice()
        .reverse()
        .map((entry) => (
          <ImportCard key={entry.id} entry={entry} />
        ))}
    </>
  );
}
