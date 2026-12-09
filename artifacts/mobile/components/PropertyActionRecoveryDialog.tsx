import { Modal, StyleSheet, View } from "react-native";
import { Text } from "@/components/AppText";
import { Button } from "@/components/Button";
import { useColors } from "@/hooks/useColors";
import { useI18n } from "@/contexts/I18nContext";

export function PropertyActionRecoveryDialog({
  reason,
  deleting,
  busy,
  onContinue,
  onDiscard,
  onCancel,
}: {
  reason: "draft" | "save" | "update" | null;
  deleting: boolean;
  busy: boolean;
  onContinue: () => void;
  onDiscard: () => void;
  onCancel: () => void;
}) {
  const colors = useColors();
  const { language, fonts, isRTL } = useI18n();
  const ar = language === "ar";
  const draft = reason === "draft";
  const title = draft
    ? ar
      ? "لهذا العقار مسودة تعديل"
      : "This property has an edit draft"
    : ar
      ? "حفظ العقار لم يكتمل"
      : "A property save is unfinished";
  const message = draft
    ? ar
      ? "يمكنك متابعة التعديل، أو تجاهل المسودة وتنفيذ العملية. تجاهل المسودة يلغي تعديلاتها غير المحفوظة فقط."
      : "Continue editing, or discard the draft and perform the action. Only the draft’s unsaved edits will be discarded."
    : reason === "save"
      ? ar
        ? "أكمل حفظ العقار من شاشة التسجيل، ثم أعد المحاولة. لن نتجاوز عملية الحفظ المعلقة."
        : "Complete the property save from capture, then retry. The pending save must finish first."
      : ar
        ? "راجع التحديث المعلق وأكمل حفظه، ثم أعد المحاولة. بيانات العقار ومسودته محفوظة."
        : "Review and finish the pending update, then retry. The property and its draft are retained.";
  return (
    <Modal
      visible={reason !== null}
      transparent
      animationType="fade"
      onRequestClose={() => !busy && onCancel()}
    >
      <View style={styles.overlay}>
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              borderRadius: colors.cardRadius,
            },
          ]}
          testID="property-action-recovery"
          accessibilityViewIsModal
        >
          <Text
            accessibilityRole="header"
            style={{
              color: colors.foreground,
              fontFamily: fonts.bold,
              fontSize: 19,
              textAlign: isRTL ? "right" : "left",
            }}
          >
            {title}
          </Text>
          <Text
            style={{
              color: colors.foreground,
              fontFamily: fonts.regular,
              textAlign: isRTL ? "right" : "left",
            }}
          >
            {message}
          </Text>
          <Button
            title={
              draft
                ? ar
                  ? "متابعة التعديل"
                  : "Continue editing"
                : ar
                  ? "مراجعة الحفظ المعلق"
                  : "Review pending save"
            }
            onPress={onContinue}
            disabled={busy}
            testID="property-action-resume"
          />
          {draft && (
            <Button
              title={
                deleting
                  ? ar
                    ? "تجاهل المسودة وحذف العقار"
                    : "Discard draft and delete property"
                  : ar
                    ? "تجاهل المسودة وتغيير الحالة"
                    : "Discard draft and change status"
              }
              onPress={onDiscard}
              disabled={busy}
              loading={busy}
              variant="outline"
              textStyle={{ color: colors.destructive }}
              style={{ borderColor: colors.destructive }}
              testID="property-action-discard"
            />
          )}
          <Button
            title={ar ? "إلغاء" : "Cancel"}
            onPress={onCancel}
            disabled={busy}
            variant="outline"
            testID="property-action-cancel"
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  card: { width: "100%", maxWidth: 420, borderWidth: 1, padding: 20, gap: 16 },
});
