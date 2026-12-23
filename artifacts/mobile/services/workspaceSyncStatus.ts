export type SyncProblem =
  | "offline"
  | "pending"
  | "missing_media"
  | "media_access"
  | "damaged_state"
  | "storage"
  | "invalid_data"
  | "server"
  | "unknown";

const supportCodes = new Set([
  "ACCOUNT_CONNECTION_UNAVAILABLE",
  "SYNC_REAUTHENTICATE",
  "SYNC_LOCAL_CHANGED",
  "SYNC_RETRY_AFTER_CONCURRENT_EDIT",
  "SYNC_MEDIA_MISSING",
  "MEDIA_OWNER_MISMATCH",
  "SYNC_MEDIA_HASH",
  "SYNC_MEDIA_HASH_MISMATCH",
  "SYNC_MEDIA_REFERENCE",
  "SYNC_STATE_DAMAGED",
  "SYNC_RECOVERY_NEEDS_REVIEW",
  "SYNC_JOURNAL_DAMAGED",
  "SYNC_JOURNAL_CONCURRENT_CHANGE",
  "SYNC_STATE_WRITE_FAILED",
  "SYNC_JOURNAL_FAILED",
  "SYNC_ASSISTANT_READBACK_FAILED",
  "SYNC_UNREADABLE_LOCAL_DATA",
  "SYNC_INVALID_WORKSPACE",
  "SYNC_INVALID_DELETION",
  "SYNC_INVALID_REQUIREMENT",
  "SYNC_INVALID_PROPERTY",
  "SYNC_INVALID_SOURCE",
  "SYNC_INVALID_LINK",
  "SYNC_INVALID_RECORD_ID",
  "SYNC_CONTACT_CONFLICT",
  "SYNC_ID_MISMATCH",
  "SYNC_UNKNOWN_RECORD_KIND",
  "SYNC_CLOUD_FORMAT",
  "SYNC_HTTP_400",
  "SYNC_HTTP_401",
  "SYNC_HTTP_403",
  "SYNC_HTTP_404",
  "SYNC_HTTP_409",
  "SYNC_HTTP_413",
  "SYNC_HTTP_422",
]);

export function workspaceSyncSupportCode(error: unknown): string {
  return error instanceof Error && supportCodes.has(error.message)
    ? error.message
    : "SYNC_UNKNOWN_ERROR";
}

const syncPhases: Record<string, readonly [string, string]> = {
  session: ["التحقق من اتصال الحساب", "Account connection"],
  profile_read: [
    "قراءة بيانات الحساب على الجهاز",
    "Reading device account details",
  ],
  profile_save: ["حفظ بيانات الحساب", "Saving account details"],
  database_read: ["قراءة سجلات الجهاز", "Reading device records"],
  assistant_read: ["قراءة المتابعات", "Reading follow-ups"],
  journal_read: [
    "قراءة سجل استكمال المزامنة",
    "Reading synchronization recovery journal",
  ],
  state_read: ["قراءة حالة المزامنة السابقة", "Reading previous sync state"],
  state_write: ["حفظ حالة المزامنة", "Saving sync state"],
  attachment_read: ["قراءة مرفقات الجهاز", "Reading device attachments"],
  attachment_hash: ["التحقق من المرفقات", "Verifying attachments"],
  attachment_write: [
    "حفظ مرفقات الحساب على الجهاز",
    "Saving account attachments on device",
  ],
  media_upload: ["رفع المرفقات", "Uploading attachments"],
  media_download: ["تنزيل المرفقات", "Downloading attachments"],
  cloud_read: ["قراءة نسخة الحساب", "Reading account copy"],
  cloud_write: ["حفظ نسخة الحساب", "Saving account copy"],
  validation: ["التحقق من السجلات والارتباطات", "Validating records and links"],
  local_apply: [
    "تطبيق المزامنة على الجهاز",
    "Applying synchronization on device",
  ],
};
export function workspaceSyncPhaseLabel(phase: string | null, ar: boolean) {
  return (
    syncPhases[phase ?? ""]?.[ar ? 0 : 1] ??
    (ar ? "مرحلة غير محددة" : "Unspecified stage")
  );
}
export function workspaceSyncDiagnosticCode(error: unknown, phase: string) {
  const known = workspaceSyncSupportCode(error);
  if (known !== "SYNC_UNKNOWN_ERROR") return known;
  if (error instanceof Error) {
    if (
      /^(UNREADABLE_(PERSON|PROPERTY|REQUIREMENT|PERSON_PROPERTY_LINK|PROPERTY_SOURCE)_STORAGE|UNREADABLE_PROPERTY_SOURCE)$/.test(
        error.message,
      )
    )
      return "SYNC_UNREADABLE_LOCAL_DATA";
    if (phase === "assistant_read" && error.message === "damaged")
      return "SYNC_ASSISTANT_DAMAGED";
    if (/SQLITE_BUSY|database is locked/i.test(error.message))
      return "SYNC_DATABASE_BUSY";
    if (/SQLITE_FULL|ENOSPC|disk.*full|no space left/i.test(error.message))
      return "SYNC_DEVICE_STORAGE_FULL";
  }
  return Object.hasOwn(syncPhases, phase)
    ? `SYNC_STAGE_${phase.toUpperCase()}`
    : "SYNC_UNKNOWN_ERROR";
}

export function workspaceSyncProblem(error: unknown): SyncProblem {
  const code = error instanceof Error ? error.message : "";
  if (code === "SYNC_ASSISTANT_DAMAGED") return "invalid_data";
  if (["SYNC_DATABASE_BUSY", "SYNC_DEVICE_STORAGE_FULL"].includes(code))
    return "storage";
  if (/CONNECTION|FETCH|NETWORK|REAUTHENTICATE|HTTP_40[13]/i.test(code))
    return "offline";
  if (["SYNC_LOCAL_CHANGED", "SYNC_RETRY_AFTER_CONCURRENT_EDIT"].includes(code))
    return "pending";
  if (code === "SYNC_MEDIA_MISSING") return "missing_media";
  if (
    /^(MEDIA_OWNER_MISMATCH|SYNC_MEDIA_(HASH|HASH_MISMATCH|REFERENCE))$/.test(
      code,
    )
  )
    return "media_access";
  if (
    [
      "SYNC_STATE_DAMAGED",
      "SYNC_RECOVERY_NEEDS_REVIEW",
      "SYNC_JOURNAL_DAMAGED",
      "SYNC_JOURNAL_CONCURRENT_CHANGE",
    ].includes(code)
  )
    return "damaged_state";
  if (
    [
      "SYNC_STATE_WRITE_FAILED",
      "SYNC_JOURNAL_FAILED",
      "SYNC_ASSISTANT_READBACK_FAILED",
    ].includes(code)
  )
    return "storage";
  if (["SYNC_ID_MISMATCH", "SYNC_UNKNOWN_RECORD_KIND"].includes(code))
    return "invalid_data";
  if (/^SYNC_(UNREADABLE_LOCAL_DATA|INVALID_|CONTACT_CONFLICT)/.test(code))
    return "invalid_data";
  if (/^SYNC_(HTTP_|CLOUD_FORMAT)/.test(code)) return "server";
  return "unknown";
}

export function workspaceSyncProblemMessage(
  problem: SyncProblem,
  ar: boolean,
): string {
  const messages: Record<SyncProblem, readonly [string, string]> = {
    offline: [
      "تعذّر الاتصال بنسخة حسابك الخاصة. التغييرات محفوظة على هذا الجهاز وستُعاد المحاولة عند الاتصال.",
      "Your private account copy is offline. Changes remain on this device and will retry when connected.",
    ],
    pending: [
      "تغيّرت بيانات الجهاز أثناء الحفظ. سنعيد المحاولة تلقائيًا دون استبدال تعديلاتك.",
      "Device data changed while saving. We will retry without replacing your edits.",
    ],
    missing_media: [
      "تعذّر العثور على ملف صورة أو مرفق محفوظ ضمن سجلاتك. راجع مرفقات العقارات؛ لم نحذف أي مرفق أو ننشره للدوائر.",
      "An attachment file referenced by your records is missing. Review property attachments; none were deleted or shared with circles.",
    ],
    media_access: [
      "تعذّر التحقق من ملف مرفق أو صلاحية الوصول إليه. أوقفنا مزامنته لحماية بياناتك؛ لم نحذف الملف.",
      "An attachment could not be verified or accessed. Its synchronization stopped to protect your data; the file was not deleted.",
    ],
    damaged_state: [
      "معلومات متابعة الحفظ تحتاج مراجعة آمنة قبل جمع نسخة الجهاز ونسخة حسابك. لا تمسح بيانات التطبيق.",
      "Saved synchronization progress needs safe review before combining device and account copies. Do not clear app data.",
    ],
    invalid_data: [
      "يوجد سجل محلي أو ارتباط يحتاج تصحيحًا قبل الحفظ في حسابك. بيانات الجهاز محفوظة؛ راجع السجل ولا تمسح بيانات التطبيق.",
      "A local record or link needs correction before saving to your account. Device data is preserved; do not clear app data.",
    ],
    storage: [
      "تعذّر تأكيد حفظ معلومات متابعة نسخة الحساب على هذا الجهاز. أعد المحاولة، وإذا استمرت المشكلة أبلغ الدعم مع رمز المشكلة. لا تمسح بيانات التطبيق.",
      "Synchronization progress could not be confirmed on this device. Retry; if it persists, contact support with the problem code. Do not clear app data.",
    ],
    server: [
      "تعذّر حفظ نسخة حسابك الخاصة على الخادم. يمكنك متابعة العمل على الجهاز وإعادة المحاولة.",
      "Your private account copy could not be saved on the server. Continue working locally and retry.",
    ],
    unknown: [
      "لم يكتمل تحديث نسخة حسابك الخاصة. بيانات الجهاز محفوظة. أعد المحاولة، وإذا استمرت المشكلة أبلغ الدعم من الإعدادات.",
      "Your private account copy did not finish updating. Device data is preserved. Retry; if it persists, contact support from Settings.",
    ],
  };
  return messages[problem][ar ? 0 : 1];
}

export function workspaceSyncFailureMessage(
  code: string | null,
  problem: SyncProblem,
  ar: boolean,
) {
  if (code === "SYNC_DATABASE_BUSY")
    return ar
      ? "قاعدة بيانات الجهاز مشغولة بعملية أخرى. انتظر انتهاء الحفظ ثم أعد المحاولة."
      : "The device database is busy. Wait for the current save, then retry.";
  if (code === "SYNC_DEVICE_STORAGE_FULL")
    return ar
      ? "مساحة تخزين الجهاز غير كافية لإكمال العملية. وفّر مساحة خارج بيانات التطبيق ثم أعد المحاولة."
      : "Device storage is full. Free space outside this app's data, then retry.";
  if (code === "SYNC_ASSISTANT_DAMAGED")
    return ar
      ? "تعذّرت قراءة بيانات المتابعات على الجهاز. احتفظ بنسخة يدوية وأرسل رمز المشكلة؛ لم نستبدل السجلات."
      : "Device follow-up data could not be read. Keep a manual archive and report the code; records were not replaced.";
  return workspaceSyncProblemMessage(problem, ar);
}
