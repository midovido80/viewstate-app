import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  View,
  type PressableProps,
} from "react-native";
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  ZoomIn,
} from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { Feather } from "@expo/vector-icons";
import { Text } from "./AppText";
import { useI18n } from "@/contexts/I18nContext";
import { useScreenInsets } from "@/hooks/useScreenInsets";
import { subscribeSaveFeedback } from "@/services/saveFeedback";
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const timing = {
  duration: 120,
  easing: Easing.bezier(0.23, 1, 0.32, 1),
  reduceMotion: ReduceMotion.System,
};
/** One transition per gesture, never per-frame React work; business handlers stay unchanged. */
export function FeedbackPressable({
  style,
  onLongPress,
  onPressIn,
  onPressOut,
  children,
  ...props
}: PressableProps) {
  const reduced = useReducedMotion(),
    scale = useSharedValue(1),
    [pressed, setPressed] = useState(false);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
  }));
  useEffect(
    () => () => {
      scale.set(1);
    },
    [scale],
  );
  return (
    <AnimatedPressable
      {...props}
      style={[
        typeof style === "function"
          ? style({ pressed, hovered: false })
          : style,
        animatedStyle,
      ]}
      onPressIn={(event) => {
        setPressed(true);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        setPressed(false);
        scale.set(withTiming(1, timing));
        onPressOut?.(event);
      }}
      onLongPress={
        onLongPress
          ? (event) => {
              if (!reduced) scale.set(withTiming(0.985, timing));
              if (Platform.OS !== "web" && !reduced)
                void Haptics.impactAsync(
                  Haptics.ImpactFeedbackStyle.Light,
                ).catch(() => {});
              onLongPress(event);
            }
          : undefined
      }
    >
      {typeof children === "function"
        ? children({ pressed, hovered: false })
        : children}
    </AnimatedPressable>
  );
}
export function SaveSuccessMark({
  style,
  children,
}: {
  style: import("react-native").StyleProp<import("react-native").ViewStyle>;
  children: import("react").ReactNode;
}) {
  const reduced = useReducedMotion();
  return (
    <Animated.View
      entering={
        reduced
          ? undefined
          : ZoomIn.duration(220).reduceMotion(ReduceMotion.System)
      }
      style={style}
    >
      {children}
    </Animated.View>
  );
}
export function SaveFeedbackHost() {
  const { language, isRTL, fonts } = useI18n(),
    insets = useScreenInsets(),
    reduced = useReducedMotion();
  const [message, setMessage] = useState<number>(),
    timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    const stop = subscribeSaveFeedback(() => {
      setMessage(Date.now());
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setMessage(undefined), 1800);
    });
    return () => {
      stop();
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: insets.top + 12,
        left: 20,
        right: 20,
        zIndex: 10000,
        alignItems: "center",
      }}
    >
      {message !== undefined && (
        <Animated.View
          entering={
            reduced
              ? undefined
              : FadeIn.duration(180).reduceMotion(ReduceMotion.System)
          }
          exiting={
            reduced
              ? undefined
              : FadeOut.duration(120).reduceMotion(ReduceMotion.System)
          }
          style={{
            backgroundColor: "#E5F5EC",
            borderColor: "#74A48E",
            borderWidth: 1,
            borderRadius: 16,
            padding: 14,
            flexDirection: isRTL ? "row-reverse" : "row",
            gap: 10,
            alignItems: "center",
          }}
        >
          <Feather name="check-circle" size={24} color="#17634A" />
          <Text
            accessibilityLiveRegion="polite"
            style={{ fontFamily: fonts.bold, color: "#17634A" }}
          >
            {language === "ar" ? "تم حفظ الطلب" : "Request saved"}
          </Text>
        </Animated.View>
      )}
    </View>
  );
}
export function AttachmentStatus({
  state,
  name,
}: {
  state: "saving" | "saved" | "failed";
  name?: string;
}) {
  const { language, isRTL, fonts } = useI18n(),
    reduced = useReducedMotion(),
    ar = language === "ar";
  const text =
    state === "saved"
      ? ar
        ? "محفوظ داخل التطبيق"
        : "Saved in the app"
      : state === "failed"
        ? ar
          ? "تعذّر الحفظ — يحتاج إعادة محاولة"
          : "Save failed — retry needed"
        : ar
          ? "جارٍ حفظ المرفقات…"
          : "Saving attachments…";
  return (
    <Animated.View
      key={state}
      entering={
        reduced
          ? undefined
          : FadeIn.duration(160).reduceMotion(ReduceMotion.System)
      }
      style={{
        flexDirection: isRTL ? "row-reverse" : "row",
        alignItems: "center",
        gap: 8,
        paddingVertical: 6,
      }}
    >
      {state === "saving" ? (
        <ActivityIndicator size="small" color="#17634A" />
      ) : (
        <Feather
          name={state === "saved" ? "check-circle" : "alert-circle"}
          size={18}
          color={state === "saved" ? "#17634A" : "#B43636"}
        />
      )}
      <Text
        accessibilityLiveRegion="polite"
        style={{
          flex: 1,
          fontFamily: fonts.regular,
          color: state === "failed" ? "#B43636" : "#17634A",
          textAlign: isRTL ? "right" : "left",
        }}
      >
        {name ? `${name} · ` : ""}
        {text}
      </Text>
    </Animated.View>
  );
}
