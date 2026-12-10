import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/components/AppText";
import {
  PropertyPageSection,
  type PropertyPage,
} from "@/components/PropertyWizard";
import { pilot2Theme } from "@/constants/pilot2Theme";
import { useI18n } from "@/contexts/I18nContext";

/** Groups Studio fields using the approved compact form surface. */
export function StudioFormSection({
  children,
  title,
  page = 0,
  testID,
}: {
  children: ReactNode;
  title?: string;
  page?: PropertyPage;
  testID?: string;
}) {
  const { fonts, isRTL } = useI18n();
  return (
    <PropertyPageSection page={page}>
      <View testID={testID} style={styles.card}>
        {title ? (
          <Text
            accessibilityRole="header"
            style={{
              color: pilot2Theme.color.text,
              fontFamily: fonts.bold,
              fontSize: 18,
              textAlign: isRTL ? "right" : "left",
            }}
          >
            {title}
          </Text>
        ) : null}
        {children}
      </View>
    </PropertyPageSection>
  );
}

export const studioInputStyle = {
  minHeight: pilot2Theme.size.touch,
  borderWidth: 1,
  borderRadius: pilot2Theme.radius.control,
  borderColor: pilot2Theme.color.controlBorder,
  backgroundColor: pilot2Theme.color.surface,
  color: pilot2Theme.color.text,
} as const;

const styles = StyleSheet.create({
  card: {
    padding: pilot2Theme.space.lg,
    gap: pilot2Theme.space.lg,
    minWidth: 0,
    backgroundColor: pilot2Theme.color.surface,
    borderRadius: pilot2Theme.radius.card,
  },
});
