import {
  importPropertyPackage,
  PACKAGE_MAX_BYTES,
} from "@/services/propertyPackageImport";
import * as Crypto from "expo-crypto";
import { AttachmentStatus } from "@/components/MotionFeedback";
import { navigateHome } from "@/services/homeNavigation";
import { Text } from "@/components/AppText";
import { useImportAutosave } from "@/hooks/useImportAutosave";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { View } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import { Platform } from "react-native";
import { useUserData } from "@/contexts/UserDataContext";
import { useI18n } from "@/contexts/I18nContext";
import { useDraftBack, useLocalFormDraft } from "@/hooks/useDraftBack";
import { TextInput } from "@/components/FormField";
import { Button } from "@/components/Button";
import { NextPage, NextSurface } from "@/components/next/NextSurfaces";
import { ImportWizardPage } from "@/components/ImportWizardPage";
import { nextDesign as n } from "@/constants/nextDesign";
import { createImportInbox, type ImportEntry } from "@/services/importInbox";
import { generateDomainId } from "@/services/identity";
import { incomingImportNative } from "@/services/incomingImportNative";
import { createWebFileAttachments } from "@/services/attachments";
import {
  captureMessageDraft,
  capturePersonDraft,
} from "@/services/quickCapture";
import {
  validQuickPerson,
  type QuickPersonValues,
} from "@/services/quickPersonDraft";
import { QuickPersonCapture } from "@/components/QuickPersonCapture";
import { QuickImportList } from "@/components/QuickImportList";
import { BatchContactImportModal } from "@/components/BatchContactImportModal";
import { inferPhoneCountry } from "@/services/phoneEntry";
import type { ReviewedContactImportEntry } from "@/services/contactBatchImport";
import { CsvPersonImportModal } from "@/components/CsvPersonImportModal";

const emptyPerson = (): QuickPersonValues => ({
  name: "",
  phone: "",
  phoneCountry: "KW",
  notes: "",
  classifications: [],
});

export default function ImportInbox() {
  const { storage, media } = useUserData(),
    { language, fonts, isRTL } = useI18n(),
    router = useRouter();
  const params = useLocalSearchParams<{ source?: string }>();
  const copy = (ar: string, en: string) => (language === "ar" ? ar : en);
  const inbox = useMemo(() => createImportInbox(storage), [storage]);
  const [text, setText] = useState(""),
    [files, setFiles] = useState<ImportEntry["files"]>([]);
  const [id, setId] = useState(() => generateDomainId());
  const [entries, setEntries] = useState<ImportEntry[]>([]),
    [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [kind, setKind] = useState<"message" | "person">("message");
  const [addingFiles, setAddingFiles] = useState(false);
  const [notice, setNotice] = useState("");
  const [personCaptureId, setPersonCaptureId] = useState(() =>
    generateDomainId(),
  );
  const [personValues, setPersonValues] = useState(emptyPerson);
  const [contactsOpen, setContactsOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const saveFlight = useRef(false);
  const contactDraftIds = useRef(new Map<string, string>());
  const openedCsv = useRef(false);
  useEffect(() => {
    if (params.source === "csv" && !openedCsv.current) {
      openedCsv.current = true;
      setCsvOpen(true);
    }
  }, [params.source]);
  const persist = useLocalFormDraft({
    identity: "message-import-compose",
    value: { id, text, files },
    restore: (v) => {
      setId(v.id);
      setText(v.text);
      setFiles(v.files);
    },
  });
  useImportAutosave(JSON.stringify({ id, text, files }), persist, () =>
    setError(
      copy(
        "تعذر حفظ المسودة تلقائيًا؛ أعد المحاولة قبل الخروج.",
        "Could not autosave. Retry before leaving.",
      ),
    ),
  );
  const persistPerson = useLocalFormDraft({
    identity: "quick-person-compose",
    value: { id: personCaptureId, values: personValues },
    restore: (value) => {
      if (
        !validQuickPerson({ ...value.values, id: `quick-person-${value.id}` })
      )
        throw Error("QUICK_PERSON_DRAFT_INVALID");
      setPersonCaptureId(value.id);
      setPersonValues(value.values);
    },
  });
  useImportAutosave(
    JSON.stringify({ id: personCaptureId, values: personValues }),
    persistPerson,
    () =>
      setError(
        copy(
          "تعذر حفظ مسودة الشخص تلقائيًا. حاول مرة أخرى قبل الخروج.",
          "Could not autosave the person draft. Retry before leaving.",
        ),
      ),
  );
  const { back, exit: intakeExit } = useDraftBack({
    persist: async () => {
      await persist();
      await persistPerson();
    },
    fallback: "/",
  });
  const refresh = useCallback(async () => {
    try {
      setEntries(await inbox.read());
      setReady(true);
    } catch {
      setError(
        copy(
          "تعذر قراءة صندوق الاستيراد. لم تُحذف أي بيانات.",
          "Could not read the inbox. No data was deleted.",
        ),
      );
    }
  }, [inbox, language]);
  useFocusEffect(
    useCallback(() => {
      void refresh();
      return inbox.subscribe(() => {
        void refresh();
      });
    }, [refresh, inbox]),
  );
  const style = {
    minHeight: 48,
    borderWidth: 1,
    borderColor: n.border,
    borderRadius: 10,
    padding: 12,
    color: n.ink,
    backgroundColor: n.white,
    fontFamily: fonts.regular,
    textAlign: isRTL ? ("right" as const) : ("left" as const),
  };
  const addFiles = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: [
          "image/jpeg",
          "image/png",
          "image/webp",
          "video/mp4",
          "video/quicktime",
          "application/pdf",
        ],
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (picked.canceled) return;
      setAddingFiles(true);
      if (
        picked.assets.length + files.length > 20 ||
        picked.assets.some((f) => (f.size ?? 0) > 50 * 1024 * 1024)
      )
        throw Error("IMPORT_SIZE");
      let next = [...files];
      if (Platform.OS === "web") {
        const browserFiles = picked.assets
          .map((a) => a.file)
          .filter((f): f is File => !!f);
        if (browserFiles.length !== picked.assets.length)
          throw Error("FILE_MISSING");
        next = [
          ...files,
          ...(await createWebFileAttachments(
            `import-${id}`,
            files,
            browserFiles,
            generateDomainId,
            media.createIndexedDbWebAttachmentBlobStore(),
          )),
        ];
      } else {
        const fileStore = media.createExpoFileStore(FileSystem);
        for (const asset of picked.assets) {
          const mimeType = asset.mimeType ?? "";
          if (
            !/^(image\/(jpeg|png|webp)|video\/(mp4|quicktime)|application\/pdf)$/.test(
              mimeType,
            )
          )
            throw Error("UNSUPPORTED");
          const attachmentId = generateDomainId();
          const uri = await fileStore.copyToProperty(
            `import-${id}`,
            attachmentId,
            { uri: asset.uri, name: asset.name, mimeType },
          );
          next.push({
            id: attachmentId,
            uri,
            originalName: asset.name,
            mimeType,
            kind: mimeType.startsWith("image/")
              ? "image"
              : mimeType.startsWith("video/")
                ? "video"
                : "pdf",
            order: next.length,
          });
        }
      }
      // A picked attachment belongs to the composition until Review creates an inbox item.
      await persist.replace({ id, text, files: next });
      setFiles(next);
    } catch {
      setError(
        copy(
          "تعذر إضافة الملفات. الحد ٢٠ ملفًا، و٥٠ ميجابايت للملف. أعد المحاولة.",
          "Could not add files. Limit: 20 files, 50 MB each. Please retry.",
        ),
      );
    } finally {
      setBusy(false);
      setAddingFiles(false);
    }
  };
  const addPackage = async () => {
    if (saveFlight.current || busy) return;
    saveFlight.current = true;
    setBusy(true);
    setError("");
    try {
      // Preserve an unrelated composition; importing a package never replaces it.
      await persist();
      const picked = await DocumentPicker.getDocumentAsync({
        type: ["application/zip", "application/x-zip-compressed"],
        multiple: false,
        copyToCacheDirectory: true,
      });
      if (picked.canceled) return;
      const asset = picked.assets[0];
      if ((asset.size ?? 0) > PACKAGE_MAX_BYTES)
        throw Error("PROPERTY_PACKAGE_INVALID");
      const source =
        Platform.OS === "web" ? asset.file : new FileSystem.File(asset.uri);
      if (!source || source.size > PACKAGE_MAX_BYTES)
        throw Error("PROPERTY_PACKAGE_INVALID");
      const bytes = new Uint8Array(await source.arrayBuffer());
      const blobStore = media.createIndexedDbWebAttachmentBlobStore();
      const fileStore =
        Platform.OS === "web" ? null : media.createExpoFileStore(FileSystem);
      const entry = await importPropertyPackage({
        bytes,
        storage,
        assertActive: () => media.access?.assertActive(),
        hash: async (data) =>
          Array.from(
            new Uint8Array(
              await Crypto.digest(
                Crypto.CryptoDigestAlgorithm.SHA256,
                data.buffer.slice(
                  data.byteOffset,
                  data.byteOffset + data.byteLength,
                ) as ArrayBuffer,
              ),
            ),
            (b) => b.toString(16).padStart(2, "0"),
          ).join(""),
        write: async (draftId, fileId, file) => {
          if (Platform.OS === "web") {
            const uri =
              "viewstate-web-attachment:" +
              encodeURIComponent("import-" + draftId) +
              ":" +
              encodeURIComponent(fileId);
            await blobStore.put(
              uri,
              new Blob(
                [
                  file.bytes.buffer.slice(
                    file.bytes.byteOffset,
                    file.bytes.byteOffset + file.bytes.byteLength,
                  ) as ArrayBuffer,
                ],
                { type: file.mimeType },
              ),
            );
            return uri;
          }
          const dir = new FileSystem.Directory(
            FileSystem.Paths.cache,
            "package-" +
              (media.access?.cacheDirectory ?? "local").replace(/\//g, "-"),
          );
          dir.create({ idempotent: true, intermediates: true });
          const temp = new FileSystem.File(
            dir,
            fileId + "." + file.name.split(".").at(-1),
          );
          try {
            temp.write(file.bytes);
            return await fileStore!.copyToProperty(
              "import-" + draftId,
              fileId,
              { uri: temp.uri, name: file.name, mimeType: file.mimeType },
            );
          } finally {
            if (temp.exists) temp.delete();
          }
        },
        remove: async (uri) => {
          if (Platform.OS === "web") await blobStore.delete(uri);
          else await fileStore!.delete(uri);
        },
      });
      await refresh();
      setNotice(
        copy(
          entry.status === "transferred"
            ? "سبق حفظ هذه الباقة. افتح السجل من صندوق الاستيراد."
            : "الباقة محفوظة كمسودة خاصة. راجع البيانات والمرفقات قبل الحفظ.",
          entry.status === "transferred"
            ? "This package was already saved. Open its record from the import inbox."
            : "Package saved as a private draft. Review details and attachments before saving.",
        ),
      );
      if (
        entry.status === "transferred" ||
        entry.mergedInto ||
        entry.splitIds?.length
      )
        router.push("/intake" as never);
      else
        router.push(
          ("/intake-review/" + encodeURIComponent(entry.id)) as never,
        );
    } catch (error) {
      setError(
        copy(
          "تعذر استيراد الباقة: ملف تالف، صيغة غير مدعومة أو تجاوز للحد. اختر باقة ViewState سليمة: حتى ٢٠ مرفقًا، ٥٠ ميجابايت للملف و٦٠ ميجابايت إجمالًا. النص والملفات المحفوظة باقية.",
          "Could not import this package. Choose a valid ViewState ZIP: up to 20 attachments, 50 MB per file and 60 MB total. Saved text and files are retained.",
        ),
      );
    } finally {
      saveFlight.current = false;
      setBusy(false);
    }
  };
  const keepMessage = async (reviewNow = false) => {
    if (saveFlight.current || busy || (!text.trim() && !files.length)) return;
    saveFlight.current = true;
    setBusy(true);
    setError("");
    try {
      await persist();
      const entry: ImportEntry = {
        id,
        text,
        files,
        status: "received",
        createdAt: new Date().toISOString(),
      };
      await captureMessageDraft(storage, entry);
      await persist.replace({ id: generateDomainId(), text: "", files: [] });
      setNotice(
        copy(
          "تم حفظ المسودة. تقدر تكملها من صندوق الاستيراد.",
          "Draft saved. Continue it from the import inbox.",
        ),
      );
      if (reviewNow)
        router.push(`/intake-review/${encodeURIComponent(id)}` as never);
    } catch {
      setError(
        copy(
          "تعذر تأكيد الحفظ. الرسالة باقية؛ أعد المحاولة.",
          "Saving could not be confirmed. Your message is retained; retry.",
        ),
      );
    } finally {
      saveFlight.current = false;
      setBusy(false);
    }
  };
  const keepPerson = async () => {
    if (saveFlight.current || busy) return;
    saveFlight.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await persistPerson();
      await capturePersonDraft(storage, personCaptureId, personValues);
      await persistPerson.replace({
        id: generateDomainId(),
        values: emptyPerson(),
      });
      setNotice(
        copy(
          "تم حفظ مسودة الشخص دون إنشاء سجل نهائي. تقدر تكملها لاحقًا.",
          "Person draft saved without creating a final record. Continue it later.",
        ),
      );
    } catch {
      setError(
        copy(
          "تعذر تأكيد حفظ المسودة. أدخل اسمًا أو رقمًا أو ملاحظة وأعد المحاولة؛ بياناتك باقية.",
          "Could not confirm the draft. Enter a name, number or note and retry; your data is retained.",
        ),
      );
    } finally {
      saveFlight.current = false;
      setBusy(false);
    }
  };
  const keepContacts = async (
    selected: readonly ReviewedContactImportEntry[],
  ) => {
    for (const contact of selected) {
      let captureId = contactDraftIds.current.get(contact.key);
      if (!captureId) {
        captureId = generateDomainId();
        contactDraftIds.current.set(contact.key, captureId);
      }
      await capturePersonDraft(storage, captureId, {
        name: contact.name,
        phone: contact.displayPhone,
        phoneCountry: inferPhoneCountry(contact.normalizedPhone) ?? "KW",
        notes: "",
        classifications: [],
      });
    }
    setNotice(
      copy(
        "تم حفظ جهات الاتصال كمسودات للاستكمال؛ لم تُنشأ سجلات أشخاص.",
        "Contacts kept as drafts for later; no people were created.",
      ),
    );
  };
  return (
    <ImportWizardPage
      title={copy("التقاط سريع واستيراد", "Quick capture and import")}
      back={back}
      homeDisabled={busy}
      onHome={() => intakeExit(() => navigateHome(router))}
      subtitle={copy(
        "احفظ المتوفر الآن، وكمل التفاصيل لاحقًا. المسودة خاصة ولا تدخل المطابقة قبل حفظ السجل.",
        "Keep what you have now and complete it later. Drafts are private and stay outside matching until the record is saved.",
      )}
      footer={
        <>
          {error ? (
            <Text
              accessibilityRole="alert"
              style={{
                color: n.red,
                fontFamily: fonts.regular,
                textAlign: isRTL ? "right" : "left",
              }}
            >
              {error}
            </Text>
          ) : null}
          {kind === "message" && (
            <Button
              loading={busy}
              disabled={busy || !ready}
              title={copy("حفظ للاستكمال", "Save for later")}
              testID="quick-message-save"
              onPress={() => {
                if (!text.trim() && !files.length) {
                  setError(
                    copy(
                      "الصق الرسالة أو أضف مرفقات عشان نراجعها.",
                      "Paste a message or add attachments to review.",
                    ),
                  );
                  return;
                }
                void keepMessage();
              }}
            />
          )}
        </>
      }
    >
      <View style={{ flexDirection: isRTL ? "row-reverse" : "row", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Button
            title={copy("عقار أو طلب", "Property or request")}
            variant={kind === "message" ? "primary" : "outline"}
            disabled={busy}
            onPress={() => {
              setKind("message");
              setError("");
              setNotice("");
            }}
            testID="quick-kind-message"
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            title={copy("شخص", "Person")}
            variant={kind === "person" ? "primary" : "outline"}
            disabled={busy}
            onPress={() => {
              setKind("person");
              setError("");
              setNotice("");
            }}
            testID="quick-kind-person"
          />
        </View>
      </View>
      {!!notice && (
        <Text
          accessibilityLiveRegion="polite"
          style={{
            color: n.ink,
            fontFamily: fonts.medium,
            textAlign: isRTL ? "right" : "left",
          }}
        >
          {notice}
        </Text>
      )}
      {kind === "person" ? (
        <NextSurface title={copy("مسودة شخص", "Person draft")}>
          <QuickPersonCapture
            value={personValues}
            onChange={setPersonValues}
            busy={busy || !ready}
            onContacts={() => {
              contactDraftIds.current.clear();
              setContactsOpen(true);
            }}
            onSave={() => void keepPerson()}
          />
        </NextSurface>
      ) : (
        <>
          <NextSurface title={copy("رسالة جديدة", "New message")}>
            <TextInput
              accessibilityLabel={copy("الرسالة الأصلية", "Original message")}
              multiline
              maxLength={40000}
              editable={!busy}
              value={text}
              onChangeText={setText}
              placeholder={copy(
                "الصق نص العرض أو طلب العميل هنا…",
                "Paste an offer or client request…",
              )}
              style={[style, { minHeight: 150, textAlignVertical: "top" }]}
            />

            {addingFiles && <AttachmentStatus state="saving" />}
            {files.map((f) => (
              <AttachmentStatus
                key={f.id}
                state="saved"
                name={f.originalName}
              />
            ))}
            <Button
              variant="outline"
              disabled={busy}
              title={copy(
                "إضافة صور أو فيديو أو PDF",
                "Add photos, video or PDF",
              )}
              onPress={() => void addFiles()}
            />
            <Button
              variant="outline"
              disabled={busy || !ready}
              title={copy("استيراد باقة عقار ZIP", "Import property ZIP")}
              testID="import-property-package"
              onPress={() => void addPackage()}
            />
            <Button
              variant="outline"
              disabled={busy || !ready}
              title={copy("استيراد أشخاص من CSV", "Import people from CSV")}
              testID="import-people-csv"
              onPress={() => setCsvOpen(true)}
            />
            <Button
              title={copy("مراجعة الآن", "Review now")}
              variant="outline"
              disabled={busy || !ready || (!text.trim() && !files.length)}
              onPress={() => void keepMessage(true)}
              testID="quick-message-review-now"
            />
          </NextSurface>
        </>
      )}
      {error ? (
        <Text selectable accessibilityRole="alert" style={{ color: n.red }}>
          {error}
        </Text>
      ) : null}
      <NextSurface title={copy("صندوق الاستيراد", "Import inbox")}>
        {!ready ? (
          <Text>{copy("جارٍ القراءة…", "Loading…")}</Text>
        ) : !entries.length ? (
          <Text>
            {copy("لا توجد رسائل مستوردة بعد.", "No imported messages yet.")}
          </Text>
        ) : (
          <QuickImportList entries={entries} />
        )}
      </NextSurface>
      <Text style={{ color: n.muted, fontFamily: fonts.regular }}>
        {incomingImportNative
          ? copy(
              "يمكنك اختيار ViewState من قائمة مشاركة Android للمحتوى المدعوم.",
              "Choose ViewState in the Android share menu for supported content.",
            )
          : copy(
              Platform.OS === "ios"
                ? "استقبال مشاركة واتساب وقراءة النص من الصور غير متاحين على آيفون حاليًا. يمكنك لصق النص واختيار المرفقات هنا."
                : "المشاركة المباشرة وقراءة الصور تحتاج APK الجديد. يمكنك استخدام اللصق وإضافة المرفقات هنا.",
              Platform.OS === "ios"
                ? "WhatsApp share receiving and image text recognition are not available on iPhone yet. Paste text and choose attachments here."
                : "Direct receiving and image text recognition require the new Android APK. Pasting and attachments work here.",
            )}
      </Text>
      <BatchContactImportModal
        visible={contactsOpen}
        classifications={[]}
        onClose={() => setContactsOpen(false)}
        onImported={() => {}}
        onSaveDrafts={keepContacts}
      />
      <CsvPersonImportModal visible={csvOpen} onClose={() => setCsvOpen(false)} />
    </ImportWizardPage>
  );
}
