import {
  ACTIVITY_LABEL,
  DEMAND_STEPS,
  DemandError,
  EXTRA_LABEL,
  FURNISHING_LABEL,
  KIND_LABEL,
  OCCUPANCY_LABEL,
  kindsFor,
  money,
  questionsFor,
  readAmount,
  stepErrors,
  suggestThousands,
  summaryRows,
  withPlace,
  type DemandActivity,
  type DemandForm,
  type DemandKind,
} from "@workspace/demand";
import { useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { areaName } from "../areas";
import type { Draft } from "../requests";
import { theme } from "../theme";
import { Button, Card, Chip, ErrorText, Field, Group, Header, Rows, Text, Tile, Wrap, type IconName } from "../ui";
import { AreaPicker } from "./AreaPicker";

const KIND_ICON: Record<DemandKind, IconName> = {
  apartment: "home-city-outline",
  studio: "bed-outline",
  floor: "layers-outline",
  house: "home-outline",
  villa: "home-variant-outline",
  chalet: "beach",
  building: "office-building-outline",
  shop: "storefront-outline",
  office: "briefcase-outline",
  warehouse: "warehouse",
  complex: "domain",
};
const TITLES = ["ماذا تريد؟", "في أي منطقة؟", "السعر والمواصفات", "كيف نتواصل معك؟"];

export function RequestForm({
  draft,
  onChange,
  onLeave,
  onSend,
}: {
  draft: Draft;
  onChange: (draft: Draft) => void;
  onLeave: () => void;
  onSend: () => Promise<void>;
}) {
  const { form, step } = draft;
  const [attempted, setAttempted] = useState(false);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState("");
  const scroll = useRef<ScrollView>(null);
  const name = DEMAND_STEPS[step];
  const errors = attempted ? stepErrors(form, name) : {};
  const set = (change: Partial<DemandForm>) => onChange({ ...draft, form: { ...form, ...change } });
  const go = (next: number) => {
    setAttempted(false);
    setFailure("");
    onChange({ ...draft, step: next });
    scroll.current?.scrollTo({ y: 0, animated: false });
  };
  const back = () => (step === 0 ? onLeave() : go(step - 1));
  const next = async () => {
    if (Object.keys(stepErrors(form, name)).length) {
      setAttempted(true);
      return;
    }
    if (step < DEMAND_STEPS.length - 1) return go(step + 1);
    if (sending) return;
    setSending(true);
    setFailure("");
    try {
      await onSend();
    } catch (error) {
      const code = error instanceof DemandError ? error.code : "failed";
      setFailure(
        code === "offline"
          ? "لم يصل طلبك بعد، وهو محفوظ عندك. تأكد من الإنترنت وأرسله مرة ثانية."
          : code === "limit"
            ? "أرسلت عدة طلبات اليوم. طلبك محفوظ عندك؛ حاول غدًا أو تواصل مع فيو ستيت."
            : "لم نتمكن من إرسال الطلب، وهو محفوظ عندك. راجع البيانات وحاول مرة ثانية.",
      );
      setSending(false);
    }
  };
  const ask = form.kind && form.purpose ? questionsFor(form.kind, form.purpose) : null;
  const missing = Object.values(errors).length > 0;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "web" ? undefined : "padding"}>
      <Header title={TITLES[step]} onBack={back} />
      <View
        accessibilityRole="progressbar"
        accessibilityLabel={`الخطوة ${step + 1} من ${DEMAND_STEPS.length}`}
        style={{ flexDirection: "row", gap: 6, paddingHorizontal: 16 }}
      >
        {DEMAND_STEPS.map((item, index) => (
          <View key={item} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: index <= step ? theme.color.primary : theme.color.border }} />
        ))}
      </View>
      <ScrollView ref={scroll} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 28, gap: 26 }}>
        {name === "place" ? (
          <>
            <Group title="إيجار أو شراء؟" error={errors.purpose}>
              <View style={{ flexDirection: "row", gap: 10 }}>
                <Tile testID="purpose-rent" icon="key-outline" label="إيجار" selected={form.purpose === "rent"} onPress={() => onChange({ ...draft, form: withPlace(form, "rent", form.kind) })} />
                <Tile testID="purpose-buy" icon="home-plus-outline" label="شراء" selected={form.purpose === "buy"} onPress={() => onChange({ ...draft, form: withPlace(form, "buy", form.kind) })} />
              </View>
            </Group>
            <Group title="نوع العقار" error={errors.kind}>
              <Wrap>
                {kindsFor(form.purpose ?? "rent").map((kind) => (
                  <Tile key={kind} third testID={`kind-${kind}`} icon={KIND_ICON[kind]} label={KIND_LABEL[kind]} selected={form.kind === kind} onPress={() => onChange({ ...draft, form: withPlace(form, form.purpose, kind) })} />
                ))}
              </Wrap>
            </Group>
          </>
        ) : null}

        {name === "areas" ? (
          <Group title="المناطق التي تناسبك" hint="اختر أكثر من منطقة لتزيد فرصتك." error={errors.areas}>
            <View style={{ alignItems: "flex-start" }}>
              <Chip testID="all-kuwait" role="checkbox" icon="map-outline" label="كل الكويت" selected={form.allKuwait} onPress={() => set({ allKuwait: !form.allKuwait })} />
            </View>
            {form.allKuwait ? null : <AreaPicker selected={form.areaIds} onChange={(areaIds) => set({ areaIds })} />}
          </Group>
        ) : null}

        {name === "details" && ask ? (
          <>
            {ask.period ? (
              <Group title="مدة الإيجار">
                <Wrap>
                  {(["daily", "monthly", "yearly"] as const).map((period) => (
                    <Chip key={period} label={{ daily: "يومي", monthly: "شهري", yearly: "سنوي" }[period]} selected={form.period === period} onPress={() => set({ period })} />
                  ))}
                </Wrap>
              </Group>
            ) : null}
            <Group title={form.purpose === "buy" ? "سعر الشراء" : { daily: "الإيجار اليومي", monthly: "الإيجار الشهري", yearly: "الإيجار السنوي" }[form.period]}>
              {form.openBudget ? null : (
                <>
                  <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
                    <Field testID="budget-from" label="من (اختياري)" ltr keyboardType="number-pad" inputMode="numeric" suffix="د.ك" value={form.budgetFrom} onChangeText={(budgetFrom) => set({ budgetFrom })} error={errors.budgetFrom} />
                    <Field testID="budget-to" label="إلى" ltr keyboardType="number-pad" inputMode="numeric" suffix="د.ك" value={form.budgetTo} onChangeText={(budgetTo) => set({ budgetTo })} error={errors.budgetTo} />
                  </View>
                  <Thousands form={form} field="budgetFrom" set={set} />
                  <Thousands form={form} field="budgetTo" set={set} />
                </>
              )}
              <View style={{ alignItems: "flex-start" }}>
                <Chip testID="open-budget" role="checkbox" label="السعر مفتوح" selected={form.openBudget} onPress={() => set({ openBudget: !form.openBudget })} />
              </View>
            </Group>
            {ask.occupancy ? (
              <Group title="السكن لمن؟">
                <Wrap>
                  {(["family", "bachelor", "women", "company_staff"] as const).map((value) => (
                    <Chip key={value} testID={`occupancy-${value}`} label={OCCUPANCY_LABEL[value]} selected={form.occupancy === value} onPress={() => set({ occupancy: form.occupancy === value ? undefined : value })} />
                  ))}
                </Wrap>
              </Group>
            ) : null}
            {ask.bedrooms ? <Count title="غرف النوم" testID="bedrooms" value={form.bedrooms} onChange={(bedrooms) => set({ bedrooms })} most={6} /> : null}
            {ask.bathrooms ? <Count title="الحمامات" testID="bathrooms" value={form.bathrooms} onChange={(bathrooms) => set({ bathrooms })} most={5} /> : null}
            {ask.activity ? (
              <Group title="نشاط المحل">
                <Wrap>
                  {(Object.keys(ACTIVITY_LABEL) as DemandActivity[]).map((value) => (
                    <Chip key={value} label={ACTIVITY_LABEL[value]} selected={form.activity === value} onPress={() => set({ activity: form.activity === value ? undefined : value })} />
                  ))}
                </Wrap>
              </Group>
            ) : null}
            {ask.furnishing ? (
              <Group title="الأثاث">
                <Wrap>
                  {(["furnished", "semi_furnished", "unfurnished"] as const).map((value) => (
                    <Chip key={value} label={FURNISHING_LABEL[value]} selected={form.furnishing === value} onPress={() => set({ furnishing: form.furnishing === value ? undefined : value })} />
                  ))}
                </Wrap>
              </Group>
            ) : null}
            <Group title="أشياء تهمك" hint="اختر المهم فقط. كل شرط إضافي يقلل النتائج.">
              <Wrap>
                {ask.extras.map((extra) => (
                  <Chip key={extra} testID={`extra-${extra}`} role="checkbox" label={EXTRA_LABEL[extra]} selected={form.extras.includes(extra)} onPress={() => set({ extras: form.extras.includes(extra) ? form.extras.filter((item) => item !== extra) : [...form.extras, extra] })} />
                ))}
              </Wrap>
            </Group>
            <View style={{ flexDirection: "row" }}>
              <Field label="أقل مساحة (اختياري)" ltr keyboardType="number-pad" inputMode="numeric" suffix="م²" value={form.minimumArea} onChangeText={(minimumArea) => set({ minimumArea })} error={errors.minimumArea} />
            </View>
          </>
        ) : null}

        {name === "contact" ? (
          <>
            <View style={{ gap: 14 }}>
              <View style={{ flexDirection: "row" }}>
                <Field testID="name" label="اسمك" autoComplete="name" maxLength={80} value={form.name} onChangeText={(value) => set({ name: value })} error={errors.name} />
              </View>
              <View style={{ flexDirection: "row" }}>
                <Field testID="phone" label="رقم هاتفك" ltr placeholder="5xxxxxxx" keyboardType="phone-pad" inputMode="tel" autoComplete="tel" value={form.phone} onChangeText={(phone) => set({ phone })} error={errors.phone} />
              </View>
              <Text variant="caption" color={theme.color.muted}>يظهر اسمك ورقمك لفريق فيو ستيت فقط، للرد على طلبك.</Text>
              <Field testID="note" label="ملاحظة (اختياري)" multiline maxLength={500} placeholder="مثال: قريب من مدرسة، أو الدور الأرضي" value={form.note} onChangeText={(note) => set({ note })} error={errors.note} />
            </View>
            <Card>
              <Text variant="heading">راجع طلبك</Text>
              <Rows rows={summaryRows({ ...form, note: "" }, areaName)} />
            </Card>
          </>
        ) : null}
      </ScrollView>
      <View style={{ padding: 16, gap: 10, borderTopWidth: 1, borderTopColor: theme.color.border, backgroundColor: theme.color.surface }}>
        {failure ? <ErrorText>{failure}</ErrorText> : missing ? <ErrorText>باقي شيء يحتاج إجابتك في هذه الصفحة.</ErrorText> : null}
        <Button testID="next" busy={sending} icon={step === 3 ? "send-outline" : undefined} title={step === 3 ? "أرسل الطلب إلى فيو ستيت" : "التالي"} onPress={() => void next()} />
      </View>
    </KeyboardAvoidingView>
  );
}

function Count({ title, value, onChange, most, testID }: { title: string; value?: number; onChange: (value: number | undefined) => void; most: number; testID: string }) {
  return (
    <Group title={title} hint="أقل عدد يناسبك">
      <Wrap>
        <Chip label="لا يهم" selected={value === undefined} onPress={() => onChange(undefined)} />
        {Array.from({ length: most }, (_, index) => index + 1).map((count) => (
          <Chip key={count} testID={`${testID}-${count}`} label={`${count}+`} selected={value === count} onPress={() => onChange(count)} />
        ))}
      </Wrap>
    </Group>
  );
}

function Thousands({ form, field, set }: { form: DemandForm; field: "budgetFrom" | "budgetTo"; set: (change: Partial<DemandForm>) => void }) {
  const suggestion = suggestThousands(form[field], form.purpose);
  const amount = readAmount(form[field]);
  if (suggestion)
    return (
      <View style={{ alignItems: "flex-start" }}>
        <Chip testID={`${field}-thousands`} icon="check" label={`تقصد ${money(suggestion)}؟`} selected={false} onPress={() => set({ [field]: String(suggestion) })} />
      </View>
    );
  return form.purpose === "buy" && amount ? (
    <Text variant="caption" color={theme.color.muted}>{`${field === "budgetFrom" ? "من" : "إلى"} ${money(amount)}`}</Text>
  ) : null;
}
