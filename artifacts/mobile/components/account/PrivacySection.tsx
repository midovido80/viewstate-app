import { Text } from "@/components/AppText";
import { useRealAccount } from "@/contexts/RealAccountContext";
import React, { useCallback, useEffect, useState } from "react";
import { Platform, View, Switch } from "react-native";
import { useRouter } from "expo-router";
import { useAccountColors as useColors } from "./accountTheme";
import { useAccountFoundation } from "@/contexts/AccountFoundationContext";
import {
  fictionalSharePreview,
  type ShareChoices,
} from "@/services/accountFoundation";
import {
  readAccountPermissions,
  openAccountDeviceSettings,
  type AccountPermissions,
  type DevicePermission,
} from "@/services/accountDevice";
import {
  AccountScreen,
  Badge,
  Btn,
  Card,
  ErrorText,
  Note,
  Row,
  SectionLabel,
  Sheet,
  ToggleRow,
  tone,
  useCanWrite,
  useL,
} from "./ui";

const KEYS: (keyof ShareChoices)[] = ["source", "location", "media", "notes"];
function useShareLabels() {
  const { L } = useL();
  return {
    source: [
      L("إظهار بيانات المالك أو الوسيط", "Include owner / broker details"),
      L("بيانات المصدر", "Source details"),
    ],
    location: [
      L("إظهار الموقع الدقيق", "Include precise location"),
      L("الموقع الدقيق", "Precise location"),
    ],
    media: [
      L("إرفاق الصور والملفات", "Include photos & files"),
      L("الوسائط والملفات", "Media & files"),
    ],
    notes: [
      L("إظهار الملاحظات الداخلية", "Include internal notes"),
      L("الملاحظات الداخلية", "Internal notes"),
    ],
  } as Record<keyof ShareChoices, [string, string]>;
}

export function PreviewSheet({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { state } = useAccountFoundation();
  const { L, language, fonts, align, row } = useL();
  const colors = useColors();
  const labels = useShareLabels();
  const [snap, setSnap] = useState<ShareChoices>(state.sharing);
  useEffect(() => {
    if (visible) setSnap({ ...state.sharing });
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  const [notice, ...lines] = fictionalSharePreview(language, snap);
  return (
    <Sheet
      visible={visible}
      title={L("معاينة مشاركة — مثال", "Share preview — example")}
      onClose={onClose}
    >
      <Badge kind="warn" text={notice} />
      <View
        style={{
          backgroundColor: tone.heroBg,
          borderColor: "#D6E5F8",
          borderWidth: 1,
          borderRadius: 14,
          padding: 16,
          marginTop: 10,
        }}
      >
        {lines.map((line, i) => (
          <Text
            key={line}
            style={{
              color: i === 0 ? colors.accent : colors.foreground,
              fontFamily: i === 0 ? fonts.bold : fonts.regular,
              fontSize: i === 0 ? 17 : 13.5,
              lineHeight: 22,
              textAlign: align,
              marginVertical: 2,
            }}
          >
            {line}
          </Text>
        ))}
      </View>
      <Text
        style={{
          color: colors.mutedForeground,
          fontFamily: fonts.semiBold,
          fontSize: 12.5,
          marginTop: 16,
          textAlign: align,
        }}
      >
        {L("جرّب لهذا المثال فقط", "TRY FOR THIS EXAMPLE ONLY")}
      </Text>
      {KEYS.map((k) => (
        <View
          key={k}
          style={{
            flexDirection: row,
            alignItems: "center",
            paddingVertical: 6,
          }}
        >
          <Text
            style={{
              flex: 1,
              fontFamily: fonts.medium,
              color: colors.foreground,
              textAlign: align,
            }}
          >
            {labels[k][1]}
          </Text>
          <Switch
            accessibilityLabel={labels[k][1]}
            value={snap[k]}
            onValueChange={(v) => setSnap((p) => ({ ...p, [k]: v }))}
            trackColor={{ true: colors.primary, false: "#CAD5E3" }}
            thumbColor="#FFFFFF"
          />
        </View>
      ))}
      <Note>
        {L(
          "هذه التبديلات لا تغيّر الافتراضيات ولا مشاركة العقارات الفعلية، ولا يُرسل شيء من هنا.",
          "These switches change neither your defaults nor actual property sharing, and nothing is sent from here.",
        )}
      </Note>
      <Btn kind="danger" label={L("إغلاق", "Close")} onPress={onClose} />
    </Sheet>
  );
}

export function PrivacySection() {
  const account = useRealAccount();
  const router = useRouter();
  const { L } = useL();
  const [preview, setPreview] = useState(false);
  return (
    <AccountScreen title={L("الخصوصية والأمان", "Privacy & security")}>
      <Card>
        <SectionLabel>{L("بياناتك ومشاركتها", "Your data and sharing")}</SectionLabel>
        <Note>{L("عند مشاركة عقار أو معايير طلب، لا تُرسل هوية المالك أو العميل وبيانات تواصله تلقائيًا. تختار بيانات التواصل والمصدر والموقع الدقيق والمرفقات من شاشة المشاركة. الملاحظات الخاصة لا تُشارك.", "Sharing a property or request criteria does not automatically include the owner’s or client’s identity and contact details. Choose contacts, source, precise location and attachments on the sharing screen. Private notes are never shared.")}</Note>
        <Note>{L("تُقرأ أسماء جهات الاتصال وأرقامها عند فتح سجل الهاتف، ولا تُحفظ قبل المراجعة والتأكيد. يمكنك الإضافة يدويًا أو لصق رابط الموقع دون منح أذونات الهاتف أو الموقع.", "Contact names and numbers are read when you open phone contacts and saved only after review and confirmation. Manual entry and pasted location links remain available without contacts or location permission.")}</Note>
        <Note>{L("المشاركة عبر النظام تفتح التطبيقات المتوافقة المثبتة على هاتفك. اختر المستلم داخل تطبيق المشاركة؛ اختيار مستلم في ViewState لا يرسل الرسالة إليه تلقائيًا.", "System sharing opens compatible apps on your phone. Choose the recipient in that app; selecting someone in ViewState does not send the message automatically.")}</Note>
        <Note>{L("في دائرة الثقة، تُشارك المواصفات العامة ويظهر اسمك ومكتبك ورقم تواصلك للأعضاء. تبقى هوية العميل وبيانات المالك والملاحظات الخاصة محجوبة، حتى عند طلب التعاون. الرسالة الأصلية المستوردة خاصة ولا تدخل في وصف المشاركة.", "In a trust circle, public specifications and your name, company and contact number are visible to members. Client identity, owner details and private notes remain hidden, including during cooperation requests. Imported original messages are private and excluded from shared descriptions.")}</Note>
        <Note>{L("الدخول إلى الحساب يتم عبر Google. بيانات الضيف تبقى على الجهاز دون إرسال الاسم أو الهاتف إلى الإنترنت، وليست نسخة احتياطية سحابية؛ حذف التطبيق أو بيانات المتصفح قد يفقدها، ويستطيع مستخدم الجهاز فتح مساحة الضيف.", "Account sign-in uses Google. Guest data remains on this device; guest name and phone are not sent online. It is not a cloud backup: uninstalling or clearing browser data may lose it, and anyone using the device can open the guest workspace.")}</Note>
        <Note>{L("دعوات الدائرة تستخدم الأرقام المختارة للوصول إلى الحساب. قراءة سجل الهاتف لا تستورد الأشخاص ولا ترفع السجل إلى الخادم. يوافق الزميل على مشاركة اسمه وبريده قبل مراجعة عضويته، ومعالجة الدعوة لا تؤكد وصولها. مشاركة العقار داخل الدائرة لا تشمل الصور أو العنوان الدقيق.", "Circle invitations use selected numbers to find accounts. Reading phone contacts does not import people or upload the address book. Your colleague agrees to share their name and email before membership review; processing does not confirm delivery. Circle property sharing excludes photos and precise addresses.")}</Note>
      </Card>
      <Card>
        <Row
          first
          icon="share-2"
          title={L("اختيارات المشاركة الافتراضية", "Default sharing choices")}
          sub={L("للمعاينة فقط", "Preview only")}
          onPress={() => router.push("/account/sharing" as never)}
        />
        <Row
          icon="eye"
          title={L("معاينة مشاركة عقار", "Preview a property share")}
          sub={L("مثال وهمي", "Fictional example")}
          onPress={() => setPreview(true)}
        />
        <Row
          icon="lock"
          title={L("أذونات التطبيق", "App permissions")}
          sub={L("جهات الاتصال والموقع والصور", "Contacts, location & photos")}
          onPress={() => router.push("/account/permissions" as never)}
        />
        <Row
          icon="file-text"
          title={L("الخصوصية والشروط", "Privacy & terms")}
          sub={L("مسودة للمراجعة", "Draft for review")}
          onPress={() => router.push("/account/legal" as never)}
        />
      </Card>
      <PreviewSheet visible={preview} onClose={() => setPreview(false)} />
    </AccountScreen>
  );
}

export function SharingSection() {
  const { state, setSharing } = useAccountFoundation();
  const { canWrite, busy } = useCanWrite();
  const { L } = useL();
  const labels = useShareLabels();
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const change = async (k: keyof ShareChoices, v: boolean) => {
    setError(null);
    try {
      await setSharing(k, v);
    } catch {
      setError(L("لم يُحفظ التغيير.", "Change was not saved."));
    }
  };
  return (
    <AccountScreen
      title={L("اختيارات المشاركة", "Sharing defaults")}
      subtitle={L(
        "تُحفظ كتفضيل على هذا الجهاز.",
        "Saved as a preference on this device.",
      )}
    >
      <Note warn>
        {L(
          "هذه الاختيارات لا تغيّر حاليًا ما يُشارك من شاشات العقار الفعلية. تُستخدم في المعاينة الوهمية فقط.",
          "These choices do not currently change what actual property screens share. They feed the fictional preview only.",
        )}
      </Note>
      <Card>
        {KEYS.map((k, i) => (
          <ToggleRow
            key={k}
            first={i === 0}
            title={labels[k][0]}
            value={state.sharing[k]}
            disabled={!canWrite || busy}
            onChange={(v) => void change(k, v)}
          />
        ))}
      </Card>
      <ErrorText>{error}</ErrorText>
      <Btn
        icon="eye"
        label={L("معاينة المثال", "Preview the example")}
        onPress={() => setPreview(true)}
      />
      <PreviewSheet visible={preview} onClose={() => setPreview(false)} />
    </AccountScreen>
  );
}

export function PermissionsSection() {
  const { L } = useL();
  const [perms, setPerms] = useState<AccountPermissions | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setPerms(await readAccountPermissions());
    } catch {
      setError(
        L("تعذّرت قراءة حالة الأذونات.", "Could not read permission status."),
      );
    } finally {
      setLoading(false);
    }
  }, [L]);
  useEffect(() => {
    void refresh();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const label = (p?: DevicePermission) =>
    !p
      ? L("…", "…")
      : {
          granted: L("مسموح", "Allowed"),
          denied: L("مرفوض", "Denied"),
          undetermined: L("يُطلب عند الاستخدام", "Ask when used"),
          limited: L("وصول محدود", "Limited access"),
          unavailable: L("غير متاح هنا", "Unavailable here"),
        }[p];
  const kind = (p?: DevicePermission) =>
    (p === "granted"
      ? "ok"
      : p === "denied" || p === "limited"
        ? "warn"
        : "off") as "ok" | "warn" | "off";
  const open = async () => {
    setError(null);
    try {
      await openAccountDeviceSettings();
    } catch {
      setError(
        L(
          "تعذّر فتح إعدادات النظام. افتح الإعدادات > التطبيقات > ViewState يدويًا.",
          "Could not open system settings. Open Settings > Apps > ViewState manually.",
        ),
      );
    }
  };
  const web = Platform.OS === "web";
  return (
    <AccountScreen
      title={L("أذونات التطبيق", "App permissions")}
      subtitle={L(
        "الحالة الفعلية من النظام. لا نطلب أي إذن من هنا.",
        "Actual status from the system. No permission is requested here.",
      )}
    >
      <Card>
        {(
          [
            ["contacts", "users", L("جهات الاتصال", "Contacts")],
            ["location", "map-pin", L("الموقع الحالي", "Current location")],
            ["photos", "image", L("الصور", "Photos")],
          ] as const
        ).map(([k, icon, title], i) => (
          <Row
            key={k}
            first={i === 0}
            icon={icon}
            title={title}
            right={<Badge kind={kind(perms?.[k])} text={label(perms?.[k])} />}
          />
        ))}
      </Card>
      <ErrorText>{error}</ErrorText>
      <Btn
        kind="secondary"
        icon="refresh-cw"
        label={L("تحديث الحالة", "Refresh status")}
        onPress={() => void refresh()}
        busy={loading}
      />
      {web ? (
        <Note>
          {L(
            "في المتصفح: افتح إعدادات الموقع من رمز القفل بجانب العنوان لتغيير الأذونات.",
            "In a browser: use the lock icon next to the address bar to change site permissions.",
          )}
        </Note>
      ) : (
        <Btn
          icon="settings"
          label={L("فتح إعدادات النظام", "Open system settings")}
          onPress={() => void open()}
        />
      )}
      <Note>
        {L(
          "رفض الإذن لا يوقف العمل: يمكنك إضافة الأشخاص يدويًا ولصق رابط الموقع بدل GPS. يُطلب الإذن فقط عند استخدام الميزة.",
          "Denying keeps manual entry available: add people by hand or paste a location link instead of GPS. Permission is asked only when a feature is used.",
        )}
      </Note>
    </AccountScreen>
  );
}
