import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { URL } from "node:url";
import ts from "typescript";
import {
  notifyRequirementSaved,
  subscribeSaveFeedback,
} from "../services/saveFeedback";

function fixture(reduced = false, platform = "android") {
  const values: number[] = [],
    timings: number[] = [],
    haptics: string[] = [];
  const chain = { duration: () => chain, reduceMotion: () => chain };
  const jsx = (type: unknown, props: unknown) => ({ type, props });
  const modules: Record<string, unknown> = {
    react: {
      useState: (v: unknown) => [v, () => {}],
      useRef: (v: unknown) => ({ current: v }),
      useEffect: () => {},
    },
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "react-native": {
      Platform: { OS: platform },
      Pressable: "Pressable",
      View: "View",
      ActivityIndicator: "Spinner",
    },
    "react-native-reanimated": {
      __esModule: true,
      default: {
        View: "AnimatedView",
        createAnimatedComponent: () => "AnimatedPressable",
      },
      Easing: { bezier: () => 0 },
      FadeIn: chain,
      FadeOut: chain,
      ZoomIn: chain,
      ReduceMotion: { System: "system" },
      useReducedMotion: () => reduced,
      useSharedValue: (initial: number) => {
        let value = initial;
        return {
          get: () => value,
          set: (v: number) => {
            value = v;
            values.push(v);
          },
        };
      },
      useAnimatedStyle: (f: () => unknown) => f(),
      withTiming: (v: number, config: any) => {
        timings.push(config.duration);
        assert.equal(config.reduceMotion, "system");
        return v;
      },
    },
    "expo-haptics": {
      ImpactFeedbackStyle: { Light: "light" },
      impactAsync: async (v: string) => {
        haptics.push(v);
      },
    },
    "@expo/vector-icons": { Feather: "Icon" },
    "./AppText": { Text: "Text" },
    "@/contexts/I18nContext": {
      useI18n: () => ({
        language: "ar",
        isRTL: true,
        fonts: { regular: "font", bold: "bold" },
      }),
    },
    "@/hooks/useScreenInsets": { useScreenInsets: () => ({ top: 20 }) },
    "@/services/saveFeedback": { subscribeSaveFeedback },
  };
  const exports: any = {};
  const source = readFileSync(
    new URL("../components/MotionFeedback.tsx", import.meta.url),
    "utf8",
  );
  const code = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  vm.runInNewContext(code, {
    exports,
    require: (name: string) => {
      if (!(name in modules)) throw Error(name);
      return modules[name];
    },
    setTimeout,
    clearTimeout,
  });
  return { component: exports, values, timings, haptics };
}
for (const platform of ["android", "ios"])
  test(`${platform}: long press feedback forwards handlers once and restores on release`, () => {
    const f = fixture(false, platform);
    let actions = 0,
      taps = 0,
      releases = 0;
    const tree = f.component.FeedbackPressable({
      disabled: false,
      onPress: () => taps++,
      onLongPress: () => actions++,
      onPressOut: () => releases++,
      children: "card",
      style: { flex: 1 },
    });
    tree.props.onLongPress({});
    assert.equal(actions, 1);
    assert.equal(taps, 0);
    assert.deepEqual(f.values, [0.985]);
    assert.deepEqual(f.haptics, ["light"]);
    tree.props.onPressOut({});
    assert.equal(releases, 1);
    assert.equal(f.values.at(-1), 1);
    assert.ok(f.timings.every((n) => n <= 150));
    tree.props.onPress({});
    assert.equal(taps, 1);
    const disabled = f.component.FeedbackPressable({
      disabled: true,
      onLongPress: () => actions++,
      children: "card",
    });
    assert.equal(disabled.props.disabled, true);
  });
test("reduced motion retains actions and statuses without entrance/hold motion or haptics", () => {
  const f = fixture(true);
  let actions = 0;
  f.component
    .FeedbackPressable({ onLongPress: () => actions++ })
    .props.onLongPress({});
  assert.equal(actions, 1);
  assert.deepEqual(f.values, []);
  assert.deepEqual(f.haptics, []);
  assert.equal(
    f.component.SaveSuccessMark({ style: {}, children: "check" }).props
      .entering,
    undefined,
  );
  for (const state of ["saving", "saved", "failed"]) {
    const tree = f.component.AttachmentStatus({ state, name: "photo.jpg" });
    assert.equal(tree.props.entering, undefined);
    const text = JSON.stringify(tree);
    assert.ok(text.includes("photo.jpg"));
    assert.equal(text.includes("Spinner"), state === "saving");
  }
});
test("transient save feedback never replays after unmount or lets a listener block save completion", () => {
  let count = 0;
  const stop = subscribeSaveFeedback(() => count++),
    stopBroken = subscribeSaveFeedback(() => {
      throw Error("view gone");
    });
  assert.doesNotThrow(notifyRequirementSaved);
  assert.equal(count, 1);
  stop();
  stopBroken();
  notifyRequirementSaved();
  assert.equal(count, 1);
  const stopNew = subscribeSaveFeedback(() => count++);
  assert.equal(
    count,
    1,
    "no stale account/save feedback on a new subscription",
  );
  stopNew();
});
