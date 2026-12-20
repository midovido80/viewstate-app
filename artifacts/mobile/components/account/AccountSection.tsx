import { useGuestAccount } from "@/contexts/GuestAccountContext";
import { useRealAccount } from "@/contexts/RealAccountContext";
import React, { useState } from "react";
import { useRouter } from "expo-router";
import { useAccountFoundation } from "@/contexts/AccountFoundationContext";
import { accountProvider } from "@/services/accountProvider";
import {
  AccountScreen,
  Badge,
  Body,
  Btn,
  Card,
  Confirm,
  Note,
  Row,
  SectionLabel,
  Sheet,
  useCanWrite,
  useL,
} from "./ui";

function LegacyAccountSection() {
  const { state, clearLocalSettings } = useAccountFoundation();
  const { canWrite, busy } = useCanWrite();
  const { L } = useL();
  const router = useRouter();
  const [session, setSession] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearError, setClearError] = useState<string | null>(null);
  const status = accountProvider.configured
    ? L("غير مرتبط", "Not connected")
    : L("غير متاح بعد", "Unavailable");
  const methods = [
    {
      key: "phone",
      icon: "smartphone" as const,
      title: L("رقم الهاتف", "Phone number"),
    },
    { key: "google", icon: "mail" as const, title: "Google" },
    { key: "apple", icon: "mail" as const, title: "Apple" },
  ];
  const clear = async () => {
    setClearError(null);
    try {
      await clearLocalSettings();
      setClearing(false);
    } catch {
      setClearError(
        L(
          "لم يتم المسح؛ بقيت الإعدادات كما هي.",
          "Nothing was cleared; settings are unchanged.",
        ),
      );
    }
  };
  return (
    <AccountScreen
      title={L("حسابي", "My account")}
      subtitle={L(
        "ملف محلي على هذا الجهاز. تسجيل الدخول الحقيقي غير مفعّل بعد.",
        "A local profile on this device. Real sign-in is not active yet.",
      )}
    >
      <Card>
        <Row
          first
          icon="user"
          title={L("الملف الشخصي", "Personal profile")}
          sub={state.profile.name || L("لم يُضبط بعد", "Not set up yet")}
          onPress={() => router.push("/account/profile" as never)}
        />
      </Card>

      <SectionLabel>{L("وسائل الدخول", "SIGN-IN METHODS")}</SectionLabel>
      <Card>
        {methods.map((m, i) => (
          <Row
            key={m.key}
            first={i === 0}
            icon={m.icon}
            title={m.title}
            sub={L(
              "لا توجد خدمة دخول معتمدة مرتبطة بالتطبيق",
              "No approved sign-in service is configured",
            )}
            right={<Badge kind="off" text={status} />}
            onPress={() =>
              router.push(
                `/account/${m.key === "phone" ? "phone" : "provider"}${m.key === "phone" ? "" : `?method=${m.key}`}` as never,
              )
            }
          />
        ))}
      </Card>
      <Note>
        {L(
          "لا يتم الربط ولا التحقق ولا إرسال رسائل SMS. لن نعرض أي وسيلة على أنها موثّقة قبل تفعيل خدمة حقيقية.",
          "No linking, verification or SMS takes place. No method will be shown as verified until a real service is enabled.",
        )}
      </Note>

      <SectionLabel>{L("هذا الجهاز", "THIS DEVICE")}</SectionLabel>
      <Card>
        <Row
          first
          icon="hard-drive"
          title={L("التخزين المحلي الحالي", "Current local storage")}
          sub={L(
            "ليست جلسة دخول • ليست قائمة أجهزة",
            "Not a sign-in session • Not a device list",
          )}
          onPress={() => setSession(true)}
        />
        <Row
          icon="log-out"
          title={L("تسجيل الخروج وتبديل الحساب", "Sign out & switch account")}
          sub={L("غير متاح", "Unavailable")}
          onPress={() => setUnavailable(true)}
        />
        <Row
          icon="user-x"
          title={L("حذف الحساب", "Delete account")}
          sub={L("غير متاح", "Unavailable")}
          onPress={() => setUnavailable(true)}
        />
      </Card>

      <SectionLabel>{L("إعادة الضبط", "RESET")}</SectionLabel>
      <Btn
        kind="danger"
        icon="rotate-ccw"
        label={L(
          "مسح الملف الشخصي والإعدادات المحلية",
          "Clear local profile & settings",
        )}
        onPress={() => {
          setClearError(null);
          setClearing(true);
        }}
        disabled={!canWrite}
      />

      <Sheet
        visible={session}
        title={L("التخزين المحلي الحالي", "Current local storage")}
        onClose={() => setSession(false)}
      >
        <Body>
          {L(
            "الملف الشخصي والإعدادات محفوظة في تخزين هذا التطبيق على هذا الجهاز فقط.",
            "Your profile and settings are kept in this app’s storage on this device only.",
          )}
        </Body>
        <Body muted>
          {L(
            "لا توجد جلسة دخول، ولا مزامنة سحابية، ولا حماية حساب. أي شخص يستخدم هذا الجهاز يرى نفس البيانات.",
            "There is no sign-in session, no cloud sync and no account protection. Anyone using this device sees the same data.",
          )}
        </Body>
        <Btn label={L("فهمت", "Got it")} onPress={() => setSession(false)} />
      </Sheet>
      <Sheet
        visible={unavailable}
        title={L("غير متاح حاليًا", "Not available yet")}
        onClose={() => setUnavailable(false)}
      >
        <Body>
          {L(
            "العقارات والأشخاص والطلبات والوسائط محفوظة على مستوى الجهاز، وليست مرتبطة بحساب.",
            "Properties, people, requests and media are stored per device, not per account.",
          )}
        </Body>
        <Body muted>
          {L(
            "لذلك لا يمكن تسجيل الخروج أو تبديل الحساب أو حذف حساب بأمان. ستتوفر هذه الخيارات بعد تفعيل حسابات حقيقية منفصلة.",
            "So sign out, account switching and account deletion cannot be offered safely. They will come with real, separated accounts.",
          )}
        </Body>
        <Btn
          label={L("فهمت", "Got it")}
          onPress={() => setUnavailable(false)}
        />
      </Sheet>
      <Confirm
        visible={clearing}
        destructive
        busy={busy}
        error={clearError}
        title={L("مسح الإعدادات المحلية؟", "Clear local settings?")}
        body={L(
          "سيُمسح الاسم والصورة واختيارات المشاركة والإشعارات وتقليل الحركة ومسودات الملاحظات فقط. اللغة تبقى. لا يُحذف أي حساب أو عقار أو شخص أو طلب أو ملف وسائط.",
          "Clears only name, photo, sharing, notification and motion choices, and feedback drafts. Language stays. No account, property, person, request or media is deleted.",
        )}
        confirmLabel={L("مسح الإعدادات المحلية", "Clear local settings")}
        onCancel={() => setClearing(false)}
        onConfirm={() => void clear()}
      />
    </AccountScreen>
  );
}

function RealAccountSection() {
  const account = useRealAccount()!;
  const { L } = useL();
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  return (
    <AccountScreen title={L("حسابي", "My account")} subtitle={account.email}>
      <Card>
        <Row
          first
          icon="user"
          title={account.profile.display_name}
          sub={account.profile.phone}
          onPress={() => router.push("/account/profile" as never)}
        />
        <Row
          icon="mail"
          title="Google"
          sub={L(
            "تم التحقق من الهوية باستخدام Google",
            "Identity verified with Google",
          )}
        />
      </Card>

      <Btn
        icon="log-out"
        label={L("تسجيل الخروج وتبديل الحساب", "Sign out & switch account")}
        onPress={() => setLeaving(true)}
      />
      <Note>
        {L(
          "بياناتك ومرفقات العقارات تُزامن تلقائيًا إلى مساحة خاصة بحسابك، وليست منشورة للدائرة. حذف سجل لا يمسح نسخ الاستعادة السابقة. حذف الحساب نهائيًا غير متاح في هذه المرحلة التجريبية.",
          "Your data and property attachments sync automatically to private account storage, not to the circle. Deleting a record does not erase previous recovery revisions. Permanent account deletion is not available in this pilot.",
        )}
      </Note>
      <Confirm
        visible={leaving}
        title={L("تسجيل الخروج؟", "Sign out?")}
        body={L(
          "ستُغلق بياناتك على هذا الجهاز. يمكنك تسجيل الدخول بالحساب نفسه لاستكمال عملك، أو اختيار حساب آخر ببيانات منفصلة.",
          "Your data will close on this device. Sign in with the same account to continue, or choose another account with separate data.",
        )}
        confirmLabel={L("تسجيل الخروج", "Sign out")}
        onCancel={() => setLeaving(false)}
        onConfirm={() => void account.signOut()}
      />
    </AccountScreen>
  );
}
function GuestAccountSection() {
  const guest = useGuestAccount()!;
  const { L } = useL();
  const router = useRouter();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const activate = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await guest.activate();
    } catch {
      setError(
        L(
          "تعذّر بدء التفعيل. بيانات الضيف محفوظة؛ حاول مجددًا.",
          "Could not start activation. Guest data is preserved; retry.",
        ),
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <AccountScreen
      title={L("حسابي", "My account")}
      subtitle={L("وضع الضيف — بيانات محلية", "Guest mode — local data")}
    >
      <Card>
        <Row
          first
          icon="user"
          title={guest.identity.name}
          sub={guest.identity.phone || L("الهاتف غير مضاف", "No phone added")}
          onPress={() => router.push("/account/profile" as never)}
        />
      </Card>
      <Note>
        {L(
          "استخدم العقارات والعملاء والمطابقة والمتابعات محليًا دون تسجيل. لا توجد نسخة احتياطية سحابية؛ يستطيع من يستخدم الجهاز فتح مساحة الضيف.",
          "Use properties, clients, matching and follow-ups locally without sign-in. There is no cloud backup; anyone using this device can open its guest workspace.",
        )}
      </Note>
      <Btn
        testID="activate-guest-account"
        icon="unlock"
        busy={busy}
        label={L("تفعيل حسابي", "Activate my account")}
        onPress={() => void activate()}
      />
      <Note>
        {L(
          "بعد التحقق من Google، تختار نقل بيانات الضيف إلى هذا الحساب أو البدء دون نقل. بيانات الحساب المسجل ومرفقات العقارات تُزامن تلقائيًا إلى مساحة سحابية خاصة بحسابك، ولا تُنشر للدائرة دون اختيارك. حذف السجل لا يمسح نسخ الاستعادة السابقة؛ حذف الحساب نهائيًا غير متاح في النسخة التجريبية.",
          "After Google verification, choose whether to bring guest data into this account or continue without importing. Signed-in account data and property attachments sync automatically to private account storage; circle publication requires your choice. Deleting a record does not erase previous recovery revisions. Account deletion is not available in this pilot.",
        )}
      </Note>
      {error ? <Body>{error}</Body> : null}
    </AccountScreen>
  );
}
export function AccountSection() {
  const account = useRealAccount(),
    guest = useGuestAccount();
  return account ? (
    <RealAccountSection />
  ) : guest ? (
    <GuestAccountSection />
  ) : (
    <LegacyAccountSection />
  );
}
