import { useEffect, useRef, type ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
const fade = {
  duration: 120,
  easing: Easing.bezier(0.23, 1, 0.32, 1),
  reduceMotion: ReduceMotion.System,
};
/** Quiet-period fade only; preserves results, scroll position, focus and record keys. */
export function useSettledResultsMotion(signature: string, ready: boolean) {
  const reduced = useReducedMotion(),
    opacity = useSharedValue(1),
    previous = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!ready) return;
    if (previous.current === undefined) {
      previous.current = signature;
      return;
    }
    if (previous.current === signature) return;
    const timer = setTimeout(() => {
      previous.current = signature;
      if (!reduced) {
        opacity.set(0.82);
        opacity.set(withTiming(1, fade));
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [signature, ready, reduced, opacity]);
  useEffect(() => {
    if (reduced) {
      cancelAnimation(opacity);
      opacity.set(1);
    }
    return () => cancelAnimation(opacity);
  }, [reduced, opacity]);
  return useAnimatedStyle(() => ({ opacity: opacity.get() }));
}
export function SelectionMotion({
  selected,
  children,
}: {
  selected: boolean;
  children: ReactNode;
}) {
  const reduced = useReducedMotion(),
    opacity = useSharedValue(1),
    previous = useRef(selected);
  useEffect(() => {
    const changed = selected && !previous.current;
    previous.current = selected;
    if (changed && !reduced) {
      opacity.set(0.65);
      opacity.set(withTiming(1, fade));
    } else if (reduced) {
      cancelAnimation(opacity);
      opacity.set(1);
    }
  }, [selected, reduced, opacity]);
  useEffect(() => () => cancelAnimation(opacity), [opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return <Animated.View style={style}>{children}</Animated.View>;
}
export function useMatchPulse(count: number, ready: boolean) {
  const reduced = useReducedMotion(),
    scale = useSharedValue(1),
    previous = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!ready) return;
    const fresh = previous.current !== undefined && count > previous.current;
    previous.current = count;
    if (fresh && !reduced)
      scale.set(
        withSequence(
          withTiming(1.04, { ...fade, duration: 130 }),
          withTiming(1, { ...fade, duration: 130 }),
        ),
      );
  }, [count, ready, reduced, scale]);
  useEffect(() => {
    if (reduced) {
      cancelAnimation(scale);
      scale.set(1);
    }
    return () => cancelAnimation(scale);
  }, [reduced, scale]);
  return {
    style: useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] })),
    seen: () => {
      cancelAnimation(scale);
      scale.set(1);
    },
  };
}
export function StarMotion({
  active,
  children,
  style,
}: {
  active: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion(),
    scale = useSharedValue(1),
    previous = useRef(active);
  useEffect(() => {
    const added = active && !previous.current;
    previous.current = active;
    if (added && !reduced)
      scale.set(
        withSequence(
          withTiming(1.18, { ...fade, duration: 110 }),
          withTiming(1, { ...fade, duration: 130 }),
        ),
      );
    else if (!active || reduced) {
      cancelAnimation(scale);
      scale.set(1);
    }
  }, [active, reduced, scale]);
  useEffect(() => () => cancelAnimation(scale), [scale]);
  const animated = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
  }));
  return (
    <Animated.View
      style={[style, animated, { display: active ? "flex" : "none" }]}
    >
      {children}
    </Animated.View>
  );
}
