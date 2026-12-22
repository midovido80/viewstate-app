import { useCallback, useEffect, useRef, useState } from "react";
import { Modal, StyleSheet, View } from "react-native";
import { Text } from "@/components/AppText";
import { Button } from "@/components/Button";
import { useColors } from "@/hooks/useColors";
import { useI18n } from "@/contexts/I18nContext";

export interface RecordChoice<Key extends string> {
  title: string;
  message: string;
  cancelLabel: string;
  actions: readonly { key: Key; label: string }[];
}

/**
 * Pauses a save until the user decides what to do about an existing record.
 * Resolves with the chosen action, or null when the user returns to the form.
 */
export function useRecordChoice<Key extends string>(testID: string) {
  const colors = useColors();
  const { fonts, isRTL } = useI18n();
  const [choice, setChoice] = useState<RecordChoice<Key> | null>(null);
  const pending = useRef<((key: Key | null) => void) | null>(null);
  const settle = useCallback((key: Key | null) => {
    const resolve = pending.current;
    pending.current = null;
    setChoice(null);
    resolve?.(key);
  }, []);
  useEffect(
    () => () => {
      pending.current?.(null);
      pending.current = null;
    },
    [],
  );
  const ask = useCallback(
    (next: RecordChoice<Key>) =>
      new Promise<Key | null>((resolve) => {
        pending.current?.(null);
        pending.current = resolve;
        setChoice(next);
      }),
    [],
  );
  const textAlign = isRTL ? ("right" as const) : ("left" as const);
  const dialog = (
    <Modal
      visible={choice !== null}
      transparent
      animationType="fade"
      onRequestClose={() => settle(null)}
    >
      <View style={styles.overlay}>
        {choice ? (
          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
                borderRadius: colors.cardRadius,
              },
            ]}
            testID={testID}
            accessibilityViewIsModal
          >
            <Text
              accessibilityRole="header"
              style={{
                color: colors.foreground,
                fontFamily: fonts.bold,
                fontSize: 19,
                textAlign,
              }}
            >
              {choice.title}
            </Text>
            <Text
              style={{
                color: colors.foreground,
                fontFamily: fonts.regular,
                textAlign,
              }}
            >
              {choice.message}
            </Text>
            {choice.actions.map((action, index) => (
              <Button
                key={action.key}
                title={action.label}
                onPress={() => settle(action.key)}
                variant={index === 0 ? undefined : "outline"}
                testID={`${testID}-${action.key}`}
              />
            ))}
            <Button
              title={choice.cancelLabel}
              onPress={() => settle(null)}
              variant="outline"
              testID={`${testID}-cancel`}
            />
          </View>
        ) : null}
      </View>
    </Modal>
  );
  return { ask, dialog };
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  card: { width: "100%", maxWidth: 420, borderWidth: 1, padding: 20, gap: 12 },
});
