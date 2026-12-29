import { useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "expo-router";
import { useUserData } from "@/contexts/UserDataContext";
import { useRealAccount } from "@/contexts/RealAccountContext";
import { useGuestAccount } from "@/contexts/GuestAccountContext";
import { useWorkspaceSync } from "@/contexts/WorkspaceSyncContext";
import {
  backupErrorMessage,
  manualBackupLimitLabel,
} from "@/services/manualBackupDevice";
import { createManualBackupJob } from "@/services/manualBackupJob";
import {
  workspaceSyncPhaseLabel,
  workspaceSyncFailureMessage,
} from "@/services/workspaceSyncStatus";
import {
  Body,
  Btn,
  Card,
  Confirm,
  ErrorText,
  Note,
  SectionLabel,
  useL,
} from "./ui";

export function DataActions() {
  const router = useRouter();
  const data = useUserData();
  const account = useRealAccount();
  const guest = useGuestAccount();
  const sync = useWorkspaceSync();
  const { L, language } = useL();
  const ar = language === "ar";
  const [confirm, setConfirm] = useState(false);
  const fallback = useRef(
    createManualBackupJob(async (profile, progress) => {
      if (!data.exportBackup) throw Error("BACKUP_STORAGE_UNAVAILABLE");
      return data.exportBackup(profile, progress);
    }),
  );
  const job = data.backupJob ?? fallback.current;
  const {
    busy,
    files: progress,
    result,
    error: failure,
    stage,
  } = useSyncExternalStore(job.subscribe, job.getSnapshot, job.getSnapshot);
  const message = !result
    ? ""
    : result.complete
      ? L(
          "تم تجهيز وفحص النسخة الكاملة وفتح خيارات الحفظ. اختَر مكانًا لحفظ ملف ZIP؛ فتح الخيارات وحده لا يؤكد حفظه خارج التطبيق.",
          "Complete archive prepared and verified. Choose where to save the ZIP; opening the chooser alone does not confirm an external copy was saved.",
        )
      : L(
          "النسخة غير مكتملة: " +
            result.missing.length +
            " ملف مسجّل غير متاح على الجهاز. البيانات المتاحة محفوظة في الملف، وقائمة النواقص في manifest.json. لا تعتمد عليها كنسخة كاملة.",
          "Incomplete archive: " +
            result.missing.length +
            " referenced files are unavailable on this device. Available data and a missing-file list are included. Do not rely on it as a complete backup.",
        );
  const error = failure ? backupErrorMessage(failure, ar) : "";
  const exportBackup = () => {
    setConfirm(false);
    void job.start(account?.profile ?? guest?.identity ?? null);
  };
  return (
    <>
      <SectionLabel>{L("استيراد عقارات", "Import properties")}</SectionLabel>
      <Card padded>
        <Body>
          {L(
            "أضف عقاراتك من نموذج Excel جاهز، مع معاينة الصفوف والأخطاء قبل الحفظ.",
            "Add properties using an Excel template, with row and error previews before saving.",
          )}
        </Body>
        <Btn
          testID="excel-import-open"
          label={L("استيراد عقارات من Excel", "Import properties from Excel")}
          onPress={() => router.push("/account/excel-import" as never)}
        />
      </Card>
      <SectionLabel>{L("نسخة احتياطية يدوية", "Manual backup")}</SectionLabel>
      <Card padded>
        <Body>
          {L(
            "ملف ZIP ببيانات هذه المساحة ومسوداتها وإعداداتها ومرفقاتها المتاحة على الجهاز. لا يحتاج نجاح المزامنة ولا يتضمن كلمات مرور أو جلسة الدخول.",
            "A ZIP of this workspace's device records, drafts, settings and available attachments. Works independently of cloud sync; excludes passwords and login sessions.",
          )}
        </Body>
        <Btn
          testID="manual-backup-export"
          label={
            busy && stage === "waiting"
              ? L(
                  "بانتظار انتهاء المزامنة الحالية…",
                  "Waiting for current sync…",
                )
              : busy && stage === "verifying"
                ? L("جاري فحص ملف النسخة…", "Verifying archive…")
                : busy
                  ? L(
                      `جاري تجهيز النسخة… ${progress} ملف`,
                      `Preparing backup… ${progress} files`,
                    )
                  : L("حفظ نسخة احتياطية كاملة", "Export full backup")
          }
          disabled={busy || !(data.backupJob || data.exportBackup)}
          onPress={() => setConfirm(true)}
        />
        {!!message && <Note>{message}</Note>}
        {!!error && <ErrorText>{error}</ErrorText>}
        <Note>
          {L(
            "حد التصدير الحالي " +
              manualBackupLimitLabel +
              "؛ إذا تجاوزته البيانات تتوقف العملية دون استبعاد ملفات. الاستعادة من ملف النسخة ليست متاحة من الواجهة حاليًا. احتفظ بالملف في مكان خاص وآمن.",
            "The current export limit is " +
              manualBackupLimitLabel +
              "; larger exports stop without omitting files. Restoring an archive is not available in the app yet. Keep it in a private, safe location.",
          )}
        </Note>
      </Card>
      <SectionLabel>
        {L("مزامنة نسخة الحساب", "Account synchronization")}
      </SectionLabel>
      <Card padded>
        <Body>
          {L("آخر مزامنة ناجحة: ", "Last successful sync: ") +
            (sync?.lastSuccess
              ? new Date(sync.lastSuccess).toLocaleString(
                  ar ? "ar-KW" : "en-GB",
                )
              : L(
                  "لم تُسجل مزامنة ناجحة بعد",
                  "No successful sync recorded yet",
                ))}
        </Body>
        {sync?.busy ? (
          <Note>{L("جاري محاولة المزامنة…", "Synchronizing…")}</Note>
        ) : sync?.status === "synced" ? (
          <Note>{L("نسخة الحساب محدثة.", "Account copy is up to date.")}</Note>
        ) : sync?.status === "conflict" ? (
          <Note warn>
            {L(
              "توجد اختلافات تحتاج مراجعتك قبل إكمال المزامنة.",
              "Differences need your review before synchronization can complete.",
            )}
          </Note>
        ) : sync?.status === "local" && !sync.supportCode ? (
          <Note>
            {L(
              "البيانات محفوظة على الجهاز؛ يمكنك بدء المزامنة الآن.",
              "Data is saved on this device; you can start synchronization now.",
            )}
          </Note>
        ) : (
          sync && (
            <Note warn>
              {workspaceSyncFailureMessage(
                sync.supportCode,
                sync.status === "offline" ? "offline" : sync.problem,
                ar,
              )}
            </Note>
          )
        )}
        {!sync?.busy && sync?.status !== "synced" && sync?.supportCode && (
          <Body>
            {L("رمز المشكلة: ", "Problem code: ") +
              sync.supportCode +
              "\n" +
              L("توقفت عند: ", "Stopped at: ") +
              workspaceSyncPhaseLabel(sync.phase, ar)}
          </Body>
        )}
        <Btn
          testID="manual-workspace-sync"
          label={L("مزامنة الآن", "Sync now")}
          disabled={!sync || sync.busy || busy}
          onPress={() => sync?.retry()}
        />
        {sync && sync.status !== "synced" && (
          <Btn
            label={L("عرض التفاصيل والمراجعة", "Review details")}
            kind="quiet"
            onPress={() => sync.review()}
          />
        )}
        {!sync && (
          <Note>
            {L(
              "المزامنة متاحة بعد تفعيل حساب Google. يمكنك حفظ نسخة يدوية لبيانات الضيف.",
              "Activate a Google account for synchronization. Guest data can still be backed up manually.",
            )}
          </Note>
        )}
      </Card>
      <Confirm
        visible={confirm}
        title={L("حفظ نسخة خاصة من بياناتك؟", "Export your private data?")}
        body={L(
          "الملف يتضمن بيانات الأشخاص والعقارات والملاحظات والمرفقات الخاصة. اختر مكان حفظ موثوقًا ولا تشاركه مع الآخرين.",
          "The file contains private people, properties, notes and attachments. Save it somewhere trusted and do not share it with others.",
        )}
        confirmLabel={L("تجهيز ملف النسخة", "Prepare archive")}
        onConfirm={() => void exportBackup()}
        onCancel={() => setConfirm(false)}
      />
    </>
  );
}
