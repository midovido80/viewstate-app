import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { URL } from "node:url";
import vm from "node:vm";
import ts from "typescript";
function fixture(reduced = false) {
  let cursor = 0;
  const slots: any[] = [],
    pending: Array<() => void> = [],
    timers = new Map<number, () => void>();
  let serial = 0;
  const timings: number[] = [],
    cancellations: any[] = [];
  const slot = (init: () => any) => {
    const i = cursor++;
    return slots[i] ?? (slots[i] = init());
  };
  const jsx = (type: any, props: any) => ({ type, props });
  const modules: any = {
    react: {
      useRef: (v: any) => slot(() => ({ current: v })),
      useEffect: (fn: any, deps: any[]) => {
        const state = slot(() => ({ deps: undefined, cleanup: undefined }));
        if (!state.deps || deps.some((v, i) => v !== state.deps[i])) {
          pending.push(() => {
            state.cleanup?.();
            state.cleanup = fn();
          });
          state.deps = deps;
        }
      },
    },
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "react-native-reanimated": {
      __esModule: true,
      default: { View: "AnimatedView" },
      ReduceMotion: { System: "system" },
      Easing: { bezier: () => 0 },
      useReducedMotion: () => reduced,
      useSharedValue: (v: any) =>
        slot(() => ({
          get: () => v,
          set: (next: any) => {
            v = next;
          },
        })),
      useAnimatedStyle: (fn: any) => fn(),
      cancelAnimation: (v: any) => cancellations.push(v),
      withTiming: (v: number, config: any) => {
        assert.equal(config.reduceMotion, "system");
        timings.push(config.duration);
        return v;
      },
      withSequence: (...values: any[]) => values.at(-1),
    },
  };
  const exports: any = {};
  const code = ts.transpileModule(
    readFileSync(
      new URL("../components/DiscoveryMotion.tsx", import.meta.url),
      "utf8",
    ),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    },
  ).outputText;
  vm.runInNewContext(code, {
    exports,
    require: (name: string) => {
      assert.ok(modules[name], name);
      return modules[name];
    },
    setTimeout: (fn: () => void) => {
      timers.set(++serial, fn);
      return serial;
    },
    clearTimeout: (id: number) => timers.delete(id),
  });
  return {
    component: exports,
    timings,
    cancellations,
    render: (fn: () => any) => {
      cursor = 0;
      const result = fn();
      pending.splice(0).forEach((fn) => fn());
      return result;
    },
    flush: () => {
      const jobs = [...timers.values()];
      timers.clear();
      jobs.forEach((fn) => fn());
    },
    unmount: () => slots.forEach((s) => s.cleanup?.()),
  };
}
test("results debounce rapid changes and preserve the first snapshot", () => {
  const f = fixture();
  const render = (v: string, ready = true) =>
    f.render(() => f.component.useSettledResultsMotion(v, ready));
  render("first");
  assert.equal(f.timings.length, 0);
  render("second");
  render("third");
  f.flush();
  assert.deepEqual(f.timings, [120]);
  render("third");
  f.flush();
  assert.equal(f.timings.length, 1);
  render("fourth");
  f.unmount();
  f.flush();
  assert.equal(f.timings.length, 1);
});
test("matches pulse once on an increase, skip initial/decrease and stop when opened", () => {
  const f = fixture();
  const render = (n: number, ready = true) =>
    f.render(() => f.component.useMatchPulse(n, ready));
  render(0, false);
  render(4);
  assert.equal(f.timings.length, 0);
  render(5);
  assert.deepEqual(f.timings, [130, 130]);
  render(5);
  render(3);
  assert.equal(f.timings.length, 2);
  render(3).seen();
  assert.ok(f.cancellations.length);
  f.unmount();
});
test("star pulses only after false to true, not an existing star or removal", () => {
  const f = fixture();
  const render = (active: boolean) =>
    f.render(() => f.component.StarMotion({ active, children: "star" }));
  render(true);
  assert.equal(f.timings.length, 0);
  render(false);
  render(true);
  assert.deepEqual(f.timings, [110, 130]);
  render(true);
  render(false);
  assert.equal(f.timings.length, 2);
});
test("source selection fades only when selected", () => {
  const f = fixture();
  const render = (selected: boolean) =>
    f.render(() =>
      f.component.SelectionMotion({ selected, children: "source" }),
    );
  render(false);
  render(true);
  render(true);
  assert.deepEqual(f.timings, [120]);
});
for (const name of [
  "useSettledResultsMotion",
  "useMatchPulse",
  "StarMotion",
  "SelectionMotion",
])
  test(`${name} respects reduced motion`, () => {
    const f = fixture(true);
    const run = (on: boolean) =>
      f.render(() =>
        name === "useSettledResultsMotion"
          ? f.component[name](on ? "new" : "old", true)
          : name === "useMatchPulse"
            ? f.component[name](on ? 2 : 1, true)
            : f.component[name]({
                active: on,
                selected: on,
                children: "label",
              }),
      );
    run(false);
    run(true);
    f.flush();
    assert.deepEqual(f.timings, []);
    f.unmount();
  });
