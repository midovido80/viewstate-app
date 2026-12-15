import { useEffect, useRef, useState } from "react";
import { View, Pressable } from "react-native";
import { Text } from "./AppText";
import { RecordActionMenu, RecordActionsButton } from "./RecordActionMenu";
import {
  canRemoveCircleMember,
  removeCircleMember,
} from "@/services/circleMemberActions";
import type { TrustCircle } from "@/services/circleMatchingApi";
import type { CloudRequest } from "@/services/workspaceCloud";
import { useI18n } from "@/contexts/I18nContext";
import { useColors } from "@/hooks/useColors";

export function CircleMemberActions({
  circle,
  actor,
  member,
  request,
  onRemoved,
  children,
}: {
  circle: TrustCircle;
  actor: string;
  member: string;
  request: CloudRequest;
  onRemoved: () => void;
  children: React.ReactNode;
}) {
  const { language, isRTL, fonts } = useI18n();
  const colors = useColors();
  const ar = language === "ar";
  const [stage, setStage] = useState<"menu" | "confirm" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const flight = useRef(false),
    mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const allowed = canRemoveCircleMember(circle, actor, member);
  async function remove() {
    if (flight.current || !allowed) return;
    flight.current = true;
    setBusy(true);
    setError("");
    try {
      await removeCircleMember(request, circle, actor, member);
      if (mounted.current) {
        setStage(null);
        onRemoved();
      }
    } catch {
      if (mounted.current)
        setError(
          ar
            ? "تعذّر إخراج العضو. تحقق من الاتصال وصلاحيتك ثم حاول مرة أخرى."
            : "Could not remove the member. Check your connection and permissions, then retry.",
        );
    } finally {
      flight.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <View>
      <View
        style={{
          flexDirection: isRTL ? "row-reverse" : "row",
          alignItems: "center",
        }}
      >
        <Pressable
          disabled={!allowed || busy}
          onLongPress={() => setStage("menu")}
          style={{ flex: 1 }}
        >
          {children}
        </Pressable>
        {allowed && (
          <RecordActionsButton
            label={ar ? "إجراءات العضو" : "Member actions"}
            onPress={() => {
              setError("");
              setStage("menu");
            }}
          />
        )}
      </View>
      {error ? (
        <Text
          accessibilityRole="alert"
          style={{ color: colors.destructive, fontFamily: fonts.regular }}
        >
          {error}
        </Text>
      ) : null}
      <RecordActionMenu
        busy={busy}
        onClose={() => !busy && setStage(null)}
        menu={
          !allowed || !stage
            ? null
            : stage === "menu"
              ? {
                  title: ar ? "إجراءات العضو" : "Member actions",
                  actions: [
                    {
                      id: "remove-member",
                      label: ar ? "إخراج من الدائرة" : "Remove from circle",
                      danger: true,
                      onPress: () => setStage("confirm"),
                    },
                  ],
                }
              : {
                  title: ar ? "إخراج من الدائرة؟" : "Remove from circle?",
                  message: ar
                    ? `سيتم إخراج العضو من «${circle.name}» وسحب مشاركاته من هذه الدائرة. سيظل حسابه وسجله ضمن الأشخاص محفوظين، ولن تتأثر عضويته في الدوائر الأخرى.${error ? "\n" + error : ""}`
                    : `Remove this member and their shared records from “${circle.name}”. Their account, saved Person record and other circle memberships will remain.${error ? "\n" + error : ""}`,
                  actions: [
                    {
                      id: "confirm-remove-member",
                      label: busy
                        ? ar
                          ? "جارٍ الإخراج…"
                          : "Removing…"
                        : ar
                          ? "تأكيد الإخراج"
                          : "Confirm removal",
                      danger: true,
                      onPress: () => void remove(),
                    },
                  ],
                }
        }
      />
    </View>
  );
}
