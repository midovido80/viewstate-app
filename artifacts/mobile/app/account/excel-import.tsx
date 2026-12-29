import { useState } from "react";
import { FlatList, Pressable, StyleSheet, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import { Text } from "@/components/AppText";
import { Button } from "@/components/Button";
import { AccountHeader, Confirm } from "@/components/account/ui";
import { useI18n } from "@/contexts/I18nContext";
import { useColors } from "@/hooks/useColors";
import { useExcelPropertyImport } from "@/hooks/useExcelPropertyImport";
import { useScreenInsets } from "@/hooks/useScreenInsets";
import { EXCEL_COLUMNS } from "@/services/excelPropertyImport";

export default function ExcelImportScreen() {
  const { language, fonts, isRTL } = useI18n();
  const ar = language === "ar",
    L = (arabic: string, english: string) => (ar ? arabic : english);
  const colors = useColors(),
    insets = useScreenInsets(),
    router = useRouter();
  const state = useExcelPropertyImport(ar);
  const [confirm, setConfirm] = useState(false);
  const text = {
    color: colors.foreground,
    fontFamily: fonts.regular,
    textAlign: isRTL ? ("right" as const) : ("left" as const),
    fontSize: 15,
    lineHeight: 24,
  };
  const card = [
    styles.card,
    { backgroundColor: colors.card, borderColor: colors.border },
  ];
  const statuses = {
    saved: L("تم الحفظ", "Saved"),
    existing: L("محفوظ سابقًا — لم يتغير", "Already saved — unchanged"),
    similar: L(
      "ظهر عقار مشابه بعد المعاينة؛ راجع التحذير ثم حدده مجددًا إذا كان مختلفًا.",
      "A similar property appeared after preview. Review the warning and select again if different.",
    ),
    invalid: L(
      "لم يُحفظ: بيانات غير صالحة أو مرجع محذوف",
      "Not saved: invalid data or deleted reference",
    ),
    failed: L("تعذر تأكيد الحفظ — أعد المحاولة", "Save unconfirmed — retry"),
  };
  return (
    <View
      style={[styles.screen, { backgroundColor: colors.background }]}
      testID="excel-import-screen"
    >
      <Stack.Screen options={{ headerShown: false }} />
      <AccountHeader
        title={L("استيراد عقارات من Excel", "Import properties from Excel")}
      />
      <FlatList
        data={state.rows}
        keyExtractor={(row) => String(row.number)}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 24 },
        ]}
        ListHeaderComponent={
          <View style={styles.gap}>
            <View style={card}>
              <Text style={[text, { fontFamily: fonts.bold, fontSize: 20 }]}>
                {L(
                  "أضف عقاراتك دفعة واحدة",
                  "Add your properties in one batch",
                )}
              </Text>
              <Text style={text}>
                {L(
                  "١. نزّل النموذج وأضف كل عقار في صف مستقل.\n٢. ارفع الملف وراجع البيانات والأخطاء.\n٣. أكد حفظ الصفوف المحددة فقط.",
                  "1. Download the template; one property per row.\n2. Upload and review data and errors.\n3. Confirm saving selected rows only.",
                )}
              </Text>
              <Text style={text}>
                {L(
                  "حتى 500 عقار و5 ميغابايت • XLSX • السعر بالدينار والمساحة بالمتر المربع. عقارات معروضة دون الأراضي.",
                  "Up to 500 properties and 5 MB • XLSX • KWD and square metres. Offered properties, excluding land.",
                )}
              </Text>
              <Text style={text}>
                {L(
                  "احتفظ بمرجع ثابت وفريد لكل عقار. إعادة رفع المرجع تتخطى العقار السابق ولا تعدله. صحح الأخطاء في Excel ثم أعد رفع الملف.",
                  "Keep a stable, unique reference per property. Re-upload skips an existing reference without editing it. Fix errors in Excel and upload again.",
                )}
              </Text>
              <Button
                title={L("تنزيل النموذج الجاهز", "Download template")}
                variant="outline"
                onPress={() => void state.template()}
                disabled={!!state.busy}
                loading={state.busy === "template"}
                testID="excel-template"
              />
              <Button
                title={
                  state.rows.length
                    ? L(
                        "رفع ملف آخر أو مصحح",
                        "Upload another or corrected file",
                      )
                    : L("اختيار ملف Excel", "Choose Excel file")
                }
                onPress={() => void state.pick()}
                disabled={!!state.busy}
                loading={state.busy === "read"}
                testID="excel-pick"
              />
            </View>
            {!!state.error && (
              <View style={card} accessibilityRole="alert" testID="excel-error">
                <Text style={[text, { color: colors.destructive }]}>
                  {state.error}
                </Text>
              </View>
            )}
            {!!state.notice && (
              <View style={card} testID="excel-notice">
                <Text style={text}>{state.notice}</Text>
              </View>
            )}
            {state.rows.length > 0 && (
              <View style={card} testID="excel-summary">
                <Text style={[text, { fontFamily: fonts.bold }]}>
                  {state.name}
                </Text>
                <Text style={text}>
                  {L(
                    `الإجمالي: ${state.rows.length} • أخطاء: ${state.rows.filter((r) => r.errors.length).length} • محدد للحفظ: ${state.selected.size}`,
                    `Total: ${state.rows.length} • With errors: ${state.rows.filter((r) => r.errors.length).length} • Selected: ${state.selected.size}`,
                  )}
                </Text>
                <Text style={text}>
                  {L(
                    "رفع الملف ومعاينته لا يحفظان العقارات. الصفوف المشابهة غير محددة تلقائيًا؛ حددها فقط إذا كانت عقارات مختلفة.",
                    "Uploading and previewing do not save properties. Similar rows are not selected automatically; select them only if they represent different properties.",
                  )}
                </Text>
                <Button
                  title={
                    state.busy === "save"
                      ? L(
                          `جاري الحفظ… ${state.results.length}`,
                          `Saving… ${state.results.length}`,
                        )
                      : L(
                          `حفظ الصفوف المحددة (${state.selected.size})`,
                          `Save selected rows (${state.selected.size})`,
                        )
                  }
                  disabled={!!state.busy || !state.selected.size}
                  loading={state.busy === "save"}
                  onPress={() => setConfirm(true)}
                  testID="excel-save"
                />
                {!!state.results.length && (
                  <Text style={text} testID="excel-results">
                    {L(
                      `حُفظ: ${state.results.filter((r) => r.status === "saved").length} • محفوظ سابقًا: ${state.results.filter((r) => r.status === "existing").length} • لم يُحفظ: ${state.results.filter((r) => !["saved", "existing"].includes(r.status)).length}`,
                      `Saved: ${state.results.filter((r) => r.status === "saved").length} • Already saved: ${state.results.filter((r) => r.status === "existing").length} • Not saved: ${state.results.filter((r) => !["saved", "existing"].includes(r.status)).length}`,
                    )}
                  </Text>
                )}
              </View>
            )}
          </View>
        }
        renderItem={({ item: row }) => {
          const result = state.results.find(
            (result) => result.number === row.number,
          );
          const propertyId = result?.propertyId ?? row.existingId;
          return (
            <View style={card} testID={`excel-row-${row.number}`}>
              <Pressable
                accessibilityRole="checkbox"
                aria-checked={state.selected.has(row.number)}
                accessibilityState={{
                  checked: state.selected.has(row.number),
                  disabled:
                    !!state.busy ||
                    !!row.errors.length ||
                    !!row.existingId ||
                    !row.property,
                }}
                accessibilityLabel={L(
                  `تحديد الصف ${row.number}، ${row.reference}`,
                  `Select row ${row.number}, ${row.reference}`,
                )}
                disabled={
                  !!state.busy ||
                  !!row.errors.length ||
                  !!row.existingId ||
                  !row.property
                }
                onPress={() => state.toggle(row)}
                style={styles.selection}
                testID={`excel-select-${row.number}`}
              >
                <Text style={[text, { fontFamily: fonts.bold }]}>
                  {state.selected.has(row.number) ? "☑ " : "☐ "}
                  {L(`الصف ${row.number}`, `Row ${row.number}`)} ·{" "}
                  {row.reference}
                </Text>
              </Pressable>
              {row.values.map((value, index) =>
                value ? (
                  <Text key={index} style={text}>
                    {EXCEL_COLUMNS[index]}: {value}
                  </Text>
                ) : null,
              )}
              {row.errors.map((error, i) => (
                <Text
                  key={`error-${i}`}
                  style={[text, { color: colors.destructive }]}
                >
                  {L("خطأ: ", "Error: ")}
                  {ar ? error.ar : error.en}
                </Text>
              ))}
              {row.warnings.map((warning, i) => (
                <Text
                  key={`warning-${i}`}
                  style={[text, { fontFamily: fonts.bold }]}
                >
                  {L("تنبيه: ", "Warning: ")}
                  {ar ? warning.ar : warning.en}
                </Text>
              ))}
              {result && (
                <Text
                  style={[
                    text,
                    {
                      color:
                        result.status === "saved" ||
                        result.status === "existing"
                          ? colors.success
                          : colors.destructive,
                    },
                  ]}
                >
                  {statuses[result.status]}
                </Text>
              )}
              {propertyId && (
                <Button
                  title={L(
                    "فتح العقار واستكمال التفاصيل",
                    "Open property and complete details",
                  )}
                  variant="outline"
                  disabled={!!state.busy}
                  onPress={() =>
                    router.push(
                      `/property/${encodeURIComponent(propertyId)}` as never,
                    )
                  }
                />
              )}
            </View>
          );
        }}
      />
      <Confirm
        visible={confirm}
        title={L("حفظ العقارات المحددة؟", "Save selected properties?")}
        body={L(
          `سيتم إنشاء ${state.selected.size} سجل كحد أقصى داخل حسابك، وتدخل في المزامنة المعتادة. الصفوف غير المحددة والأخطاء لن تُحفظ. إذا توقفت العملية، أعد رفع الملف بنفس المراجع للاستكمال دون تكرار.`,
          `Up to ${state.selected.size} records will be created in your workspace and join normal synchronization. Unselected and invalid rows are excluded. If interrupted, upload the file with the same references to continue without duplicates.`,
        )}
        confirmLabel={L("تأكيد الحفظ", "Confirm save")}
        onConfirm={() => {
          setConfirm(false);
          void state.save();
        }}
        onCancel={() => setConfirm(false)}
      />
    </View>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    width: "100%",
    maxWidth: 760,
    alignSelf: "center",
    paddingHorizontal: 16,
    gap: 12,
  },
  gap: { gap: 12 },
  card: { padding: 16, gap: 12, borderWidth: 1, borderRadius: 16 },
  selection: { minHeight: 48, justifyContent: "center" },
});
