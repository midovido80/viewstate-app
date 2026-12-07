import { Text } from "@/components/AppText";
import { useState } from "react";
import { Modal, View } from "react-native";
import { TextInput } from "@/components/FormField";
import { Button } from "@/components/Button";
import { PhoneCountrySheet } from "@/components/PhoneCountrySheet";
import { useI18n } from "@/contexts/I18nContext";
import { nextDesign as n } from "@/constants/nextDesign";
import { PHONE_COUNTRIES } from "@/services/phoneEntry";
import type { QuickPersonValues } from "@/services/quickPersonDraft";

export function QuickPersonCapture({
  value,
  onChange,
  onContacts,
  onSave,
  busy,
}: {
  value: QuickPersonValues;
  onChange(value: QuickPersonValues): void;
  onContacts(): void;
  onSave(): void;
  busy: boolean;
}) {
  const { language, isRTL, fonts, t } = useI18n();
  const ar = language === "ar";
  const [countryOpen, setCountryOpen] = useState(false);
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
  const country = PHONE_COUNTRIES.find(
    (item) => item.code === value.phoneCountry,
  )!;
  return (
    <View style={{ gap: 12 }}>
      <Text
        style={{
          color: n.muted,
          fontFamily: fonts.regular,
          textAlign: style.textAlign,
        }}
      >
        {ar
          ? "احفظ المتوفر الآن. تختار صفة الشخص وتكمل البيانات قبل حفظه في الأشخاص."
          : "Keep what you have now. Choose the role and complete the existing fields before saving the person."}
      </Text>
      <Button
        title={
          ar ? "اختيار من جهات اتصال الهاتف" : "Choose from phone contacts"
        }
        variant="outline"
        disabled={busy}
        onPress={onContacts}
        testID="quick-person-contacts"
      />
      <TextInput
        accessibilityLabel={t("people.name")}
        placeholder={t("people.name")}
        value={value.name}
        editable={!busy}
        maxLength={1000}
        onChangeText={(name) => onChange({ ...value, name })}
        style={style}
        testID="quick-person-name"
      />
      <Button
        title={`${t(country.translationKey)} (+${country.dialCode})`}
        variant="outline"
        disabled={busy}
        onPress={() => setCountryOpen(true)}
      />
      <TextInput
        accessibilityLabel={t("people.phone")}
        placeholder={t("people.phone")}
        keyboardType="phone-pad"
        value={value.phone}
        editable={!busy}
        maxLength={200}
        onChangeText={(phone) => onChange({ ...value, phone })}
        style={[style, { direction: "ltr", textAlign: "left" }]}
        testID="quick-person-phone"
      />
      <TextInput
        accessibilityLabel={t("people.notes")}
        placeholder={t("people.notes")}
        multiline
        value={value.notes}
        editable={!busy}
        maxLength={40000}
        onChangeText={(notes) => onChange({ ...value, notes })}
        style={style}
        testID="quick-person-notes"
      />
      <Button
        title={ar ? "حفظ للاستكمال" : "Save for later"}
        disabled={busy}
        loading={busy}
        onPress={onSave}
        testID="quick-person-save"
      />
      <Modal
        transparent
        visible={countryOpen}
        animationType="none"
        onRequestClose={() => setCountryOpen(false)}
      >
        <PhoneCountrySheet
          country={value.phoneCountry}
          onSelect={(phoneCountry) => {
            onChange({ ...value, phoneCountry });
            setCountryOpen(false);
          }}
          onClose={() => setCountryOpen(false)}
        />
      </Modal>
    </View>
  );
}
