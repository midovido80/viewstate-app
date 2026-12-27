import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import type { savePersonPhoneContact } from "../services/personPhoneContact";

type ExportOptions = Parameters<typeof savePersonPhoneContact>[0];

/** renders the real screen with synthetic repositories and native boundary stand-ins. */
async function screenFixture(
  result = "saved",
  phoneChoice: string | null = "update",
) {
  const state: unknown[] = [],
    refs: { current: unknown }[] = [];
  let cursor = 0,
    refCursor = 0;
  const calls: string[] = [],
    prompts: { title: string; message: string }[] = [];
  let failSave = false;
  let exported: ExportOptions | undefined;
  const element = (type: unknown, props: any) => ({ type, props });
  const dependencies: Record<string, unknown> = {
    react: {
      useState: (initial: unknown) => {
        const index = cursor++;
        if (!(index in state)) state[index] = initial;
        return [
          state[index],
          (value: unknown) => {
            state[index] =
              typeof value === "function" ? value(state[index]) : value;
          },
        ];
      },
      useRef: (current: unknown) =>
        refs[refCursor++] ?? (refs[refCursor - 1] = { current }),
      useCallback: (fn: unknown) => fn,
      useEffect: () => {},
    },
    "react/jsx-runtime": { jsx: element, jsxs: element, Fragment: "Fragment" },
    "react-native": {
      StyleSheet: { create: (value: unknown) => value },
      Platform: { OS: "android" },
      View: "View",
      Modal: "Modal",
      Switch: "Switch",
      TouchableOpacity: "TouchableOpacity",
      Keyboard: { dismiss() {} },
    },
    "expo-router": {
      useRouter: () => ({
        replace() {
          calls.push("navigate");
        },
      }),
      useLocalSearchParams: () => ({}),
      useFocusEffect: () => {},
    },
    "@/services/people": await import("../services/people"),
    "@/services/phoneEntry": await import("../services/phoneEntry"),
    "@/services/recordDuplicates": {
      personWithSamePhoneAndOtherName: () => undefined,
    },
    "@/services/personPhoneContact": {
      savePersonPhoneContact: async (options: ExportOptions) => {
        calls.push("phone");
        exported = options;
        if (result === "conflict") {
          const update = await options.confirm({
            id: "phone-1",
            name: "الاسم القديم",
            contactType: "person" as never,
          });
          calls.push(update ? "update" : "keep");
          return "skipped";
        }
        return result;
      },
    },
    "@/hooks/useDraftBack": {
      useLocalFormDraft: () => async () => {
        calls.push("draft");
      },
      useDraftBack: () => ({ back() {}, exit: (fn: () => void) => fn() }),
    },
    "@/contexts/UserDataContext": {
      useUserData: () => ({
        storage: {},
        store: {
          getPeople: async () => [],
          savePerson: async (person: unknown) => {
            calls.push("app");
            if (failSave) throw Error("SAVE_FAILED");
            return person;
          },
        },
      }),
    },
    "@/contexts/I18nContext": {
      useI18n: () => ({
        language: "ar",
        isRTL: true,
        t: (key: string) => key,
        fonts: {},
      }),
    },
    "@/hooks/useScreenInsets": {
      useScreenInsets: () => ({ top: 0, bottom: 0 }),
    },
    "@/hooks/useColors": { useColors: () => ({}) },
    "@/hooks/useRecordChoice": {
      useRecordChoice: () => ({
        dialog: null,
        ask: async (prompt: { title: string; message: string }) => {
          prompts.push(prompt);
          return phoneChoice;
        },
      }),
    },
    "@/hooks/useImportAutosave": { useImportAutosave() {} },
    "@/services/identity": { generateDomainId: () => "person-1" },
  };
  const compiled = ts.transpileModule(
    await readFile("app/person/new.tsx", "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
      },
    },
  ).outputText;
  const module = { exports: {} as any };
  new Function("require", "module", "exports", compiled)(
    (id: string) =>
      dependencies[id] ?? new Proxy({}, { get: (_target, key) => String(key) }),
    module,
    module.exports,
  );
  const find = (node: any, id: string): any => {
    if (!node) return;
    if (Array.isArray(node))
      return node.map((child) => find(child, id)).find(Boolean);
    return node.props?.testID === id ? node : find(node.props?.children, id);
  };
  let tree: any;
  const render = () => {
    cursor = 0;
    refCursor = 0;
    tree = module.exports.default();
  };
  const get = (id: string) => {
    const node = find(tree, id);
    assert.ok(node, `missing ${id}`);
    return node.props;
  };
  render();
  get("person-classification-owner").onPress();
  render();
  get("person-manual-entry").onPress();
  render();
  get("person-name").onChangeText("أحمد");
  get("person-phone").onChangeText("50001234");
  get("person-notes").onChangeText("ملاحظة");
  render();
  const save = async () => {
    get("person-save").onPress();
    await new Promise((resolve) => setImmediate(resolve));
    render();
  };
  return {
    get,
    render,
    calls,
    prompts,
    save,
    exported: () => exported,
    failSave: () => {
      failSave = true;
    },
  };
}

test("native person form defaults to app-only and exposes an accessible opt-in", async () => {
  const f = await screenFixture();
  assert.equal(f.get("person-add-to-phone").value, false);
  assert.equal(
    f.get("person-add-to-phone").accessibilityLabel,
    "إضافة إلى جهات اتصال الهاتف",
  );
  await f.save();
  assert.deepEqual(f.calls, ["app", "draft", "navigate"]);
});

test("opt-in exports the resolved person only after application save", async () => {
  const f = await screenFixture();
  f.get("person-add-to-phone").onValueChange(true);
  f.render();
  await f.save();
  assert.deepEqual(f.calls, ["app", "draft", "phone", "navigate"]);
  assert.equal(f.exported()?.person.name, "أحمد");
  assert.equal(f.exported()?.person.normalizedPhone, "+96550001234");
});

for (const choice of ["update", null]) {
  test(`phone conflict choice ${choice ?? "leave unchanged"} completes the original person save`, async () => {
    const f = await screenFixture("conflict", choice);
    f.get("person-add-to-phone").onValueChange(true);
    f.render();
    await f.save();
    assert.ok(f.prompts[0].message.includes("الاسم القديم"));
    assert.ok(f.prompts[0].message.includes("أحمد"));
    assert.ok(f.calls.includes(choice === "update" ? "update" : "keep"));
    assert.equal(f.calls.at(-1), "navigate");
  });
}

test("permission refusal and device failure explain the phone outcome after saving the person", async () => {
  for (const result of ["denied", "limited", "error"]) {
    const f = await screenFixture(result);
    f.get("person-add-to-phone").onValueChange(true);
    f.render();
    await f.save();
    assert.equal(f.prompts[0].title, "تم حفظ الشخص في التطبيق");
    assert.equal(f.calls.at(-1), "navigate");
  }
});

test("failed application save never writes to phone contacts", async () => {
  const f = await screenFixture();
  f.get("person-add-to-phone").onValueChange(true);
  f.render();
  f.failSave();
  await f.save();
  assert.deepEqual(f.calls, ["app"]);
});
