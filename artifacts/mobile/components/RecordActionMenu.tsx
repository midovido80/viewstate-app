import { Modal, Pressable, ScrollView, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Text } from "./AppText";
import { useColors } from "@/hooks/useColors";
import { useI18n } from "@/contexts/I18nContext";
import { useScreenInsets } from "@/hooks/useScreenInsets";

export type RecordAction = {
  id: string;
  label: string;
  onPress: () => void;
  danger?: boolean;
  disabled?: boolean;
};
export type RecordMenu = {
  title: string;
  message?: string;
  actions: RecordAction[];
};

export function RecordActionsButton({
  onPress,
  label,
}: {
  onPress: () => void;
  label: string;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        minWidth: 48,
        minHeight: 48,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Feather name="more-horizontal" size={22} color={colors.primary} />
    </Pressable>
  );
}

export function RecordActionMenu({
  menu,
  onClose,
  busy = false,
}: {
  menu: RecordMenu | null;
  onClose: () => void;
  busy?: boolean;
}) {
  const colors = useColors();
  const { language, fonts, isRTL } = useI18n();
  const insets = useScreenInsets();
  const text = {
    color: colors.foreground,
    fontFamily: fonts.medium,
    textAlign: isRTL ? ("right" as const) : ("left" as const),
  };
  return (
    <Modal
      visible={!!menu}
      transparent
      animationType="fade"
      onRequestClose={() => !busy && onClose()}
    >
      <View
        style={{
          flex: 1,
          justifyContent: "flex-end",
          backgroundColor: "#00000066",
          paddingTop: insets.top + 16,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            language === "ar" ? "إغلاق القائمة" : "Close menu"
          }
          disabled={busy}
          onPress={onClose}
          style={{ flex: 1 }}
        />
        <View
          accessibilityViewIsModal
          style={{
            backgroundColor: colors.card,
            borderTopLeftRadius: 20,
            borderTopRightRadius: 20,
            padding: 20,
            paddingBottom: insets.bottom + 16,
            maxHeight: "85%",
            gap: 12,
          }}
        >
          <Text
            accessibilityRole="header"
            style={[text, { fontFamily: fonts.bold, fontSize: 19 }]}
          >
            {menu?.title}
          </Text>
          {menu?.message && <Text style={text}>{menu.message}</Text>}
          <ScrollView>
            {menu?.actions.map((action) => (
              <Pressable
                key={action.id}
                testID={`record-action-${action.id}`}
                accessibilityRole="button"
                disabled={busy || action.disabled}
                onPress={action.onPress}
                style={({ pressed }) => ({
                  minHeight: 52,
                  justifyContent: "center",
                  opacity: busy || action.disabled ? 0.5 : pressed ? 0.7 : 1,
                  borderBottomWidth: 1,
                  borderColor: colors.border,
                })}
              >
                <Text
                  style={[text, action.danger && { color: colors.destructive }]}
                >
                  {action.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
          <Pressable
            testID="record-action-cancel"
            accessibilityRole="button"
            disabled={busy}
            onPress={onClose}
            style={{ minHeight: 48, justifyContent: "center" }}
          >
            <Text style={text}>{language === "ar" ? "إلغاء" : "Cancel"}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
