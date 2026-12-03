import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { TextInput } from "@/components/FormField";
import { useFocusEffect } from "@react-navigation/native";
import { Text } from "@/components/AppText";
import { useColors } from "@/hooks/useColors";
import { useI18n } from "@/contexts/I18nContext";
import {
  VoiceDialogue,
  VoiceTurn,
  type VoiceScreen,
} from "@/services/voiceCapture";
import {
  startVoiceInput,
  speakVoiceReply,
  VOICE_EXPERIMENT_ENABLED,
} from "@/services/voiceCaptureAudio";

type Registration = { token: object; get: () => VoiceScreen };
const VoiceContext = createContext<
  ((registration: Registration) => () => void) | null
>(null);

export function useVoiceCaptureScreen(screen: VoiceScreen) {
  const register = useContext(VoiceContext);
  const latest = useRef(screen);
  latest.current = screen;
  useFocusEffect(
    useCallback(() => {
      if (!register) return;
      return register({ token: {}, get: () => latest.current });
    }, [register, screen.key]),
  );
}

export function VoiceCaptureExperiment({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!VOICE_EXPERIMENT_ENABLED) return <>{children}</>;
  return <VoiceCaptureSession>{children}</VoiceCaptureSession>;
}

function VoiceCaptureSession({ children }: { children: React.ReactNode }) {
  const colors = useColors();
  const { fonts } = useI18n();
  const [screen, setScreen] = useState<Registration | null>(null);
  const screenRef = useRef(screen);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(false);
  const activeRef = useRef(false);
  const [message, setMessage] = useState(
    "ابدأ الجلسة، ثم قل مساعدة لسماع أوامر الصفحة الحالية.",
  );
  const [transcript, setTranscript] = useState("");
  const [typed, setTyped] = useState("");
  const [listening, setListening] = useState(false);
  const dialogue = useRef(new VoiceDialogue());
  const turn = useRef(new VoiceTurn());
  const epoch = useRef(0);
  const cancelSpeech = useRef<(() => void) | undefined>(undefined);
  const processText = useRef<(text: string) => void>(() => {});

  const cancelAudio = useCallback(() => {
    epoch.current++;
    turn.current.cancel();
    try {
      cancelSpeech.current?.();
    } catch {
      /* Keep the manual form available if native speech disappears. */
    }
    cancelSpeech.current = undefined;
    setListening(false);
  }, []);
  const stop = useCallback(() => {
    activeRef.current = false;
    setActive(false);
    dialogue.current.reset();
    cancelAudio();
  }, [cancelAudio]);
  const reply = useCallback(
    (text: string) => {
      cancelAudio();
      setMessage(text);
      if (!activeRef.current) return;
      const revision = epoch.current;
      cancelSpeech.current = speakVoiceReply(text, () => {
        if (
          !activeRef.current ||
          epoch.current !== revision ||
          !screenRef.current
        )
          return;
        setListening(true);
        void turn.current.listen(
          startVoiceInput,
          (value) => {
            if (epoch.current !== revision) return;
            setListening(false);
            processText.current(value);
          },
          (failure) => {
            if (epoch.current !== revision) return;
            stop();
            setMessage(failure);
          },
        );
      });
    },
    [cancelAudio, stop],
  );

  const register = useCallback(
    (registration: Registration) => {
      screenRef.current = registration;
      dialogue.current.reset();
      setScreen(registration);
      return () => {
        if (screenRef.current?.token !== registration.token) return;
        screenRef.current = null;
        dialogue.current.reset();
        cancelAudio();
        setScreen(null);
      };
    },
    [cancelAudio],
  );

  processText.current = async (text) => {
    const registration = screenRef.current;
    if (!registration) return;
    cancelAudio();
    setTranscript(text);
    const resolution = dialogue.current.resolve(text, registration.get());
    if (resolution.kind === "stop") {
      stop();
      setMessage(resolution.message);
      return;
    }
    if (resolution.kind === "field") {
      try {
        reply(resolution.field.set(resolution.value));
      } catch {
        reply("لم أتمكن من تعديل الحقل. تابع من النموذج.");
      }
      return;
    }
    if (resolution.kind === "action") {
      try {
        const response = await resolution.action.run();
        if (screenRef.current === registration) reply(response);
      } catch {
        reply("تعذّر تنفيذ الأمر. راجع رسالة النموذج.");
      }
      return;
    }
    reply(resolution.message);
  };

  useEffect(() => {
    if (screen) reply(screen.get().prompt);
  }, [screen, reply]);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") stop();
    });
    const hidden = () => {
      if (typeof document !== "undefined" && document.hidden) stop();
    };
    if (typeof document !== "undefined")
      document.addEventListener("visibilitychange", hidden);
    return () => {
      activeRef.current = false;
      epoch.current++;
      turn.current.cancel();
      cancelSpeech.current?.();
      subscription.remove();
      if (typeof document !== "undefined")
        document.removeEventListener("visibilitychange", hidden);
    };
  }, [stop]);

  const button = (
    label: string,
    onPress: () => void,
    testID: string,
    disabled = false,
  ) => (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        { backgroundColor: colors.primary, opacity: disabled ? 0.5 : 1 },
      ]}
    >
      <Text
        style={{ color: colors.primaryForeground, fontFamily: fonts.semiBold }}
      >
        {label}
      </Text>
    </Pressable>
  );
  return (
    <VoiceContext.Provider value={register}>
      <View style={{ flex: 1 }}>{children}</View>
      <View
        testID="voice-experiment"
        style={[
          styles.panel,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        {button(
          open ? "إغلاق المساعد الصوتي" : "تجربة المساعد الصوتي",
          () => {
            if (open) stop();
            setOpen(!open);
          },
          "voice-toggle",
        )}
        {open && (
          <ScrollView
            style={{ maxHeight: 240 }}
            keyboardShouldPersistTaps="handled"
          >
            <Text
              style={[
                styles.text,
                { color: colors.foreground, fontFamily: fonts.regular },
              ]}
            >
              تجربة عربية بلا خدمات مدفوعة. قد يرسل محرّك الهاتف أو المتصفح
              الصوت لمعالجته عبر الإنترنت. لا نحفظ تسجيلات صوتية. تعمل الجلسة
              أثناء فتح هذه الشاشة.
            </Text>
            <Text
              testID="voice-status"
              accessibilityLiveRegion="polite"
              style={[
                styles.text,
                { color: colors.foreground, fontFamily: fonts.medium },
              ]}
            >
              {listening ? "أسمعك الآن…" : message}
            </Text>
            {!!transcript && (
              <Text
                testID="voice-transcript"
                style={[
                  styles.text,
                  { color: colors.mutedForeground, fontFamily: fonts.regular },
                ]}
              >
                سمعت: {transcript}
              </Text>
            )}
            <View style={styles.row}>
              {button(
                active ? "إيقاف الجلسة" : "بدء الجلسة",
                () => {
                  if (active) {
                    stop();
                    return;
                  }
                  activeRef.current = true;
                  setActive(true);
                  reply(
                    screenRef.current?.get().prompt ??
                      "هذه الصفحة لا تدعم الصوت في التجربة.",
                  );
                },
                "voice-start",
                !screen,
              )}
              {button(
                "مساعدة",
                () =>
                  reply(
                    screenRef.current?.get().prompt ??
                      "تابع يدويًا في هذه الصفحة.",
                  ),
                "voice-help",
              )}
            </View>
            <TextInput
              testID="voice-command-input"
              accessibilityLabel="تجربة أمر مكتوب"
              placeholder="جرّب: السعر ٤٥٠"
              value={typed}
              onChangeText={setTyped}
              style={[
                styles.input,
                {
                  color: colors.foreground,
                  borderColor: colors.border,
                  fontFamily: fonts.regular,
                },
              ]}
            />
            {button(
              "تنفيذ الأمر المكتوب",
              () => {
                if (typed.trim()) {
                  processText.current(typed);
                  setTyped("");
                }
              },
              "voice-command-send",
              !screen && !active,
            )}
          </ScrollView>
        )}
      </View>
    </VoiceContext.Provider>
  );
}

const styles = StyleSheet.create({
  panel: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderTopWidth: 1,
    gap: 6,
  },
  text: {
    textAlign: "right",
    writingDirection: "rtl",
    fontSize: 13,
    lineHeight: 20,
    marginVertical: 5,
  },
  row: { flexDirection: "row-reverse", gap: 8, flexWrap: "wrap" },
  button: {
    minHeight: 44,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    minHeight: 44,
    paddingHorizontal: 12,
    marginVertical: 8,
    textAlign: "right",
    writingDirection: "rtl",
  },
});
