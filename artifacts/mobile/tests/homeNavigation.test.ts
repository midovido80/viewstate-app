import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { navigateHome } from "../services/homeNavigation";

const source = (file: string) => readFileSync(file, "utf8");

test("invalid Studio deep links retain a guarded Home escape", () => {
  const studio = source("app/capture/studio.tsx");
  const start = studio.indexOf("if (!isValidRoute)");
  const fallback = studio.slice(start, studio.indexOf("\n  return (", start));
  assert.match(fallback, /testID="studio-fallback-home"/);
  assert.match(fallback, /studioExit\(\(\) => navigateHome\(router\)\)/);
});

test("shared headers expose a visible Home shortcut, including review and account screens", () => {
  const button = source("components/navigation/HomeButton.tsx");
  assert.match(button, /الرئيسية/);
  assert.match(button, /Home/);
  assert.match(button, /minHeight: 44/);
  assert.match(button, /minWidth: 44/);
  assert.match(button, /row-reverse/);
  for (const file of [
    "components/next/WorkspaceHeader.tsx",
    "components/CaptureHeader.tsx",
    "components/account/ui.tsx",
    "components/next/NextSurfaces.tsx",
  ]) {
    assert.match(source(file), /HomeButton/, file);
  }
});

test("rendered Home control localizes its label, mirrors RTL, and delegates guarded exits", () => {
  let language = "ar",
    pathname = "/requirement/new";
  const calls: string[] = [];
  const element = (type: unknown, props: any) => ({ type, props });
  const compiled = ts.transpileModule(
    source("components/navigation/HomeButton.tsx"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
      },
    },
  ).outputText;
  const module = { exports: {} as any };
  const mockRequire = (id: string) => {
    if (id.includes("/services/homeNavigation")) return { navigateHome };
    if (id === "react/jsx-runtime") return { jsx: element, jsxs: element };
    if (id === "react-native")
      return {
        Pressable: "Pressable",
        StyleSheet: { create: (v: unknown) => v },
        Keyboard: { dismiss: () => calls.push("keyboard") },
      };
    if (id === "expo-router")
      return {
        usePathname: () => pathname,
        useRouter: () => ({
          dismissTo: (value: string) => calls.push(`dismiss:${value}`),
          navigate: (value: string) => calls.push(`navigate:${value}`),
        }),
      };
    if (id === "@expo/vector-icons") return { Feather: "Feather" };
    if (id.includes("AppText")) return { Text: "Text" };
    if (id.includes("useColors"))
      return { useColors: () => ({ primary: "#123" }) };
    if (id.includes("I18nContext"))
      return {
        useI18n: () => ({
          language,
          isRTL: language === "ar",
          fonts: { medium: "medium" },
        }),
      };
    throw Error(id);
  };
  new Function("require", "module", "exports", compiled)(
    mockRequire,
    module,
    module.exports,
  );
  const { HomeButton } = module.exports;
  const arabic = HomeButton({ onHome: () => calls.push("guard") });
  assert.equal(arabic.props.accessibilityLabel, "الرئيسية");
  assert.equal(arabic.props.children[1].props.children, "الرئيسية");
  assert.equal(arabic.props.style[1].flexDirection, "row-reverse");
  assert.equal(arabic.props.style[0].minHeight, 44);
  arabic.props.onPress();
  assert.deepEqual(calls, ["keyboard", "guard"]);
  language = "en";
  const english = HomeButton({});
  assert.equal(english.props.children[1].props.children, "Home");
  english.props.onPress();
  assert.deepEqual(calls.slice(-3), ["keyboard", "dismiss:/", "navigate:/"]);
  assert.equal(
    calls.at(-1),
    "navigate:/",
    "Home must explicitly select the Home tab after dismissing child screens",
  );
  const disabled = HomeButton({
    disabled: true,
    onHome: () => calls.push("unsafe"),
  });
  disabled.props.onPress();
  assert.ok(!calls.includes("unsafe"));
  pathname = "/";
  assert.equal(HomeButton({}), null);
});

test("editable route families wire Home through their draft exit rather than workflow Back", () => {
  for (const [file, exit] of [
    ["app/requirement/[requirementId].tsx", "formExit"],
    ["app/person/new.tsx", "personExit"],
    ["app/person/[personId].tsx", "editExit"],
    ["app/capture/studio.tsx", "studioExit"],
    ["app/intake.tsx", "intakeExit"],
    ["app/intake-review/[importId].tsx", "importExit"],
  ]) {
    assert.match(
      source(file),
      new RegExp(`onHome=\\{\\(\\) => ${exit}\\(`),
      file,
    );
    assert.doesNotMatch(source(file), /router\.dismissTo\(['"]\/['"]\)/, file);
  }
  assert.match(source("app/property/[propertyCoreId]/share.tsx"), /HomeButton/);
});
