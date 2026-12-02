import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { useSyncedFocusEffect } from "@/hooks/useSyncedFocusEffect";
import { useUserData } from "@/contexts/UserDataContext";
import { useI18n } from "@/contexts/I18nContext";
import { Text } from "@/components/AppText";
import { Button } from "@/components/Button";
import type { Followup } from "@/services/dailyAssistant";
import {
  pilot2Theme as theme,
  pilot2Typography,
} from "@/constants/pilot2Theme";

export function PersonFollowups({ personId }: { personId: string }) {
  const { assistantRepository } = useUserData();
  const { language, fonts, isRTL } = useI18n(),
    router = useRouter();
  const [state, setState] = useState<
    | { kind: "loading" }
    | { kind: "error" }
    | { kind: "ready"; tasks: Followup[] }
  >({ kind: "loading" });
  const [retry, setRetry] = useState(0);
  useSyncedFocusEffect(
    useCallback(() => {
      let active = true;
      setState({ kind: "loading" });
      void assistantRepository.load().then(
        (data) => {
          if (active)
            setState({
              kind: "ready",
              tasks: data.tasks.filter((task) => task.personId === personId),
            });
        },
        () => {
          if (active) setState({ kind: "error" });
        },
      );
      return () => {
        active = false;
      };
    }, [assistantRepository, personId, retry]),
  );
  const ar = language === "ar",
    type = pilot2Typography(fonts);
  return (
    <View style={{ gap: theme.space.md }} testID="person-followups">
      <Button
        title={ar ? "إضافة متابعة" : "Add follow-up"}
        testID="person-add-followup"
        onPress={() =>
          router.push({
            pathname: "/",
            params: { followupPersonId: personId },
          } as never)
        }
      />
      {state.kind === "loading" ? (
        <ActivityIndicator
          accessibilityLabel={
            ar ? "جارٍ تحميل المتابعات" : "Loading follow-ups"
          }
          color={theme.color.primary}
        />
      ) : state.kind === "error" ? (
        <>
          <Text
            accessibilityRole="alert"
            style={[type.body, { color: theme.color.danger }]}
          >
            {ar
              ? "تعذّر تحميل المتابعات. حاول مرة أخرى."
              : "Could not load follow-ups. Try again."}
          </Text>
          <Button
            title={ar ? "إعادة المحاولة" : "Retry"}
            variant="outline"
            onPress={() => setRetry((value) => value + 1)}
          />
        </>
      ) : (
        <>
          {!state.tasks.length && (
            <Text
              style={[
                type.body,
                {
                  color: theme.color.muted,
                  textAlign: isRTL ? "right" : "left",
                },
              ]}
            >
              {ar
                ? "لا توجد متابعات لهذا الشخص بعد."
                : "No follow-ups for this person yet."}
            </Text>
          )}
          {state.tasks.slice(0, 20).map((task) => (
            <Pressable
              key={task.id}
              accessibilityRole="button"
              testID={`person-followup-${task.id}`}
              onPress={() =>
                router.push({
                  pathname: "/",
                  params: { followupId: task.id },
                } as never)
              }
              style={{
                padding: theme.space.lg,
                borderWidth: 1,
                borderColor: theme.color.border,
                borderRadius: theme.radius.card,
                backgroundColor: theme.color.surface,
                gap: theme.space.sm,
              }}
            >
              <Text
                selectable
                style={[
                  type.heading,
                  {
                    color: theme.color.text,
                    textAlign: isRTL ? "right" : "left",
                  },
                ]}
              >
                {task.title}
              </Text>
              <Text
                selectable
                style={[
                  type.body,
                  {
                    color: theme.color.muted,
                    textAlign: isRTL ? "right" : "left",
                  },
                ]}
              >
                {task.date} {task.time} ·{" "}
                {ar
                  ? {
                      pending: "قيد المتابعة",
                      done: "مكتملة",
                      cancelled: "ملغاة",
                    }[task.status]
                  : task.status}
              </Text>
            </Pressable>
          ))}
          {state.tasks.length > 20 && (
            <Button
              variant="outline"
              title={ar ? "عرض جميع المتابعات" : "View all follow-ups"}
              onPress={() => router.push("/" as never)}
            />
          )}
        </>
      )}
    </View>
  );
}
