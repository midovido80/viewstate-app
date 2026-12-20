import { AttachmentStatus } from "@/components/MotionFeedback";
import { useState, useCallback } from "react";
import { View, ScrollView } from "react-native";
import { useLocalSearchParams, useRouter, useFocusEffect } from "expo-router";
import { Text } from "@/components/AppText";
import { Button } from "@/components/Button";
import { useUserData } from "@/contexts/UserDataContext";
import { useI18n } from "@/contexts/I18nContext";
import { useScreenInsets } from "@/hooks/useScreenInsets";
import { createImportInbox, type ImportEntry } from "@/services/importInbox";
import { incomingImportNative } from "@/services/incomingImportNative";
export default function ImportLink() {
  const { importId } = useLocalSearchParams<{ importId: string }>(),
    { storage, media } = useUserData(),
    router = useRouter(),
    { language } = useI18n(),
    insets = useScreenInsets(),
    ar = language === "ar";
  const [entries, setEntries] = useState<ImportEntry[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useFocusEffect(
    useCallback(() => {
      let live = true;
      const inbox = createImportInbox(storage);
      const read = () =>
        void inbox
          .read()
          .then((v) => {
            if (live) setEntries(v);
          })
          .catch(() =>
            setError(ar ? "تعذّر تحميل المسودات" : "Could not load drafts"),
          );
      read();
      const stop = inbox.subscribe(read);
      return () => {
        live = false;
        stop();
      };
    }, [storage, importId]),
  );
  const entry = entries.find((e) => e.id === importId),
    candidates = entries
      .filter(
        (e) =>
          e.id !== importId &&
          !e.personDraft &&
          e.status !== "transferred" &&
          !e.mergedInto &&
          !e.splitIds?.length,
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  async function link(target: string) {
    if (busy) return;
    setBusy(true);
    try {
      await createImportInbox(storage).merge(importId, target);
      router.replace(`/intake-review/${target}` as never);
    } catch {
      setError(
        ar
          ? "تعذّر الإلحاق. لم تُحذف المشاركة؛ حد المسودة ٢٠ ملفًا."
          : "Could not attach. Share retained; maximum 20 files per draft.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <ScrollView
      contentContainerStyle={{
        padding: 20,
        paddingTop: insets.top + 20,
        paddingBottom: insets.bottom + 20,
        gap: 16,
      }}
    >
      <Text
        style={{
          fontSize: 24,
          fontWeight: "bold",
          textAlign: ar ? "right" : "left",
        }}
      >
        {ar ? "هذه المشاركة لأي عقار؟" : "Which property is this share for?"}
      </Text>
      <Text>
        {entry?.text || (ar ? "مشاركة مرفقات" : "Shared attachments")}
      </Text>
      <Text>
        {entry?.files.length ?? 0}{" "}
        {ar ? "ملف محفوظ داخل التطبيق" : "files saved in the app"}
      </Text>
      {entry?.files.map((file) => (
        <AttachmentStatus
          key={file.id}
          state="saved"
          name={file.originalName}
        />
      ))}
      {(entry?.failures ?? []).map((f) => (
        <View
          key={f.index}
          style={{ padding: 12, backgroundColor: "#fff0ee", gap: 6 }}
        >
          <AttachmentStatus state={busy ? "saving" : "failed"} name={f.name} />
          <Text>
            {f.name} ·{" "}
            {f.error === "INVALID_PACKAGE"
              ? ar
                ? "يدعم الاستيراد باقات ViewState بصيغة ZIP فقط. اختر باقة صادرة من التطبيق؛ أو الصق وصف العقار وشارك الصور والفيديو مباشرة."
                : "ZIP import supports ViewState packages only. Choose a package exported by the app, or paste the property description and share photos and video directly."
              : f.error === "UNSUPPORTED_COMBINATION"
                ? ar
                  ? "شارك باقة ZIP وحدها حتى لا تختلط بعقار آخر."
                  : "Share a ZIP package on its own to avoid mixing properties."
                : f.error === "FILE_TOO_LARGE"
                  ? ar
                    ? "الحجم يتجاوز الحد"
                    : "Size limit exceeded"
                  : f.error === "UNSUPPORTED_FORMAT"
                    ? ar
                      ? "صيغة غير مدعومة"
                      : "Unsupported format"
                    : ar
                      ? "تعذّر حفظ الملف"
                      : "Could not save file"}
          </Text>
        </View>
      ))}
      {!!entry?.failures?.length && (
        <Button
          disabled={
            busy ||
            (!entry.id.startsWith("zip-") &&
              !entry.failures?.some((f) =>
                ["INVALID_PACKAGE", "UNSUPPORTED_COMBINATION"].includes(
                  f.error,
                ),
              ) &&
              !incomingImportNative?.retryFailed)
          }
          title={
            entry.id.startsWith("zip-") ||
            entry.failures?.some((f) =>
              ["INVALID_PACKAGE", "UNSUPPORTED_COMBINATION"].includes(f.error),
            )
              ? ar
                ? "اختر نفس باقة ZIP لإكمال الملفات الفاشلة"
                : "Choose the same ZIP to retry failed files"
              : ar
                ? "إعادة محاولة الملفات الفاشلة فقط"
                : "Retry failed files only"
          }
          onPress={() => {
            if (
              entry.id.startsWith("zip-") ||
              entry.failures?.some((f) =>
                ["INVALID_PACKAGE", "UNSUPPORTED_COMBINATION"].includes(
                  f.error,
                ),
              )
            ) {
              router.push("/intake" as never);
              return;
            }
            setBusy(true);
            void Promise.all(
              [
                ...new Set(
                  entry.failures?.map((f) => f.deliveryId ?? entry.id),
                ),
              ].map((id) =>
                incomingImportNative!.retryFailed!(
                  id,
                  media.access?.cacheDirectory ?? "legacy",
                ),
              ),
            )
              .then(() => {
                setError(
                  ar
                    ? "أُعيدت محاولة الملفات الفاشلة؛ تُحدّث الحالة بعد حفظها. أعد مشاركتها إذا انتهى إذن الوصول."
                    : "Failed files retried. Reopen inbox to refresh status; reshare if access expired.",
                );
              })
              .catch(() =>
                setError(
                  ar
                    ? "تعذّرت المحاولة. أعد مشاركة الملفات الفاشلة فقط."
                    : "Retry failed. Reshare only failed files.",
                ),
              )
              .finally(() => setBusy(false));
          }}
        />
      )}
      <Button
        disabled={busy || !entry}
        title={ar ? "عقار جديد" : "New property"}
        onPress={() => router.replace(`/intake-review/${importId}` as never)}
      />
      {candidates.map((draft, index) => (
        <View
          key={draft.id}
          style={{
            borderWidth: 1,
            borderColor: "#ccd9d5",
            borderRadius: 16,
            padding: 12,
            gap: 8,
          }}
        >
          <Text>
            {index === 0
              ? ar
                ? "آخر مسودة — اقتراح فقط"
                : "Latest draft — suggestion only"
              : ar
                ? "مسودة أخرى"
                : "Another draft"}
          </Text>
          <Text>
            {draft.text.slice(0, 130) ||
              (ar ? "مسودة مرفقات" : "Attachment draft")}
          </Text>
          <Text>
            {new Date(draft.createdAt).toLocaleString(ar ? "ar-KW" : "en-GB")} ·{" "}
            {draft.files.length} {ar ? "ملف" : "files"} · {draft.id.slice(-6)}
          </Text>
          <Button
            disabled={busy}
            title={ar ? "كمّل المسودة دي" : "Continue this draft"}
            onPress={() => void link(draft.id)}
          />
        </View>
      ))}
      {candidates.length > 0 && (
        <Text>
          {ar
            ? "الإلحاق يضيف النص الأصلي والمرفقات فقط. بياناتك المعدّلة تظل كما هي؛ راجع أي نص جديد قبل تطبيقه."
            : "Attaching adds original text and files only. Edited fields are preserved; review new text before applying it."}
        </Text>
      )}
      {!!error && <Text accessibilityRole="alert">{error}</Text>}
      <Button
        variant="outline"
        title={ar ? "لاحقًا — افتح الوارد" : "Later — open inbox"}
        onPress={() => router.replace("/intake")}
      />
    </ScrollView>
  );
}
