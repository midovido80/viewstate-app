import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import { screenInsets } from "../services/screenInsets";
import { kitchensApply } from "@workspace/property-domain";
import { STUDIO_FORM_FIELD_ORDER } from "../services/studioCatalog";
import {
  createStudioFormValues,
  buildStudioRequirement,
  readStudioRequirement,
} from "../services/studioFormModel";

test("modal controls clear device edges even when the toolbar or sync banner consumed the screen top", async () => {
  const source = await readFile(
    process.env.REQUEST_INSETS_SOURCE ?? "hooks/useScreenInsets.ts",
    "utf8",
  );
  const context = { banner: {}, device: {} };
  for (const chrome of [true, false])
    for (const banner of [true, false]) {
      const device = { top: 48, bottom: 34, left: 12, right: 4 };
      const exports: any = {};
      const modules: Record<string, unknown> = {
        react: {
          useContext: (key: unknown) =>
            key === context.device ? device : banner,
        },
        "@/contexts/WorkspaceBannerContext": {
          WorkspaceBannerContext: context.banner,
        },
        "@/contexts/DeviceInsetsContext": {
          DeviceInsetsContext: context.device,
        },
        "@/components/AppChrome": { useAppChrome: () => chrome },
        "react-native": {
          Platform: { OS: "android" },
          StatusBar: { currentHeight: 24 },
          useWindowDimensions: () => ({ width: 390 }),
        },
        "react-native-safe-area-context": {
          useSafeAreaInsets: () => ({
            ...device,
            top: chrome ? 0 : device.top,
          }),
        },
        "@/services/screenInsets": { screenInsets },
      };
      const compiled = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS },
      }).outputText;
      new Function("require", "exports", compiled)(
        (name: string) => modules[name],
        exports,
      );
      assert.equal(exports.useScreenInsets().top, chrome || banner ? 0 : 56);
      assert.deepEqual(exports.useScreenInsets("modal"), {
        ...device,
        top: 56,
        bottom: 46,
      });
    }
});

function findNode(
  source: string,
  match: (node: ts.Node, file: ts.SourceFile) => boolean,
) {
  const file = ts.createSourceFile(
    "screen.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  let found: ts.Node | undefined;
  function visit(node: ts.Node) {
    if (!found && match(node, file)) found = node;
    ts.forEachChild(node, visit);
  }
  visit(file);
  assert.ok(found);
  return { node: found, file };
}

test("contact selection replaces the previous person only for a single request owner", async () => {
  const source = await readFile(
    "components/BatchContactImportModal.tsx",
    "utf8",
  );
  const { node, file } = findNode(
    source,
    (n) =>
      ts.isVariableDeclaration(n) && n.name.getText() === "toggleCandidate",
  );
  const expression = (node as ts.VariableDeclaration).initializer!.getText(
    file,
  );
  const compiled = ts.transpileModule(`return (${expression});`, {}).outputText;
  for (const singleSelection of [true, false]) {
    let selected: any = {};
    const toggle = new Function(
      "setSelected",
      "inferPhoneCountry",
      "normalizePhoneForCountry",
      "confirm",
      "singleSelection",
      compiled,
    )(
      (update: any) => {
        selected = update(selected);
      },
      () => "KW",
      (value: string) => `+965${value.replace(/\D/g, "")}`,
      async () => undefined,
      singleSelection,
    );
    const first = { key: "first", phones: [{ key: "1", phone: "50000000" }] };
    const second = { key: "second", phones: [{ key: "2", phone: "60000000" }] };
    toggle(first);
    toggle(second);
    assert.deepEqual(
      Object.keys(selected),
      singleSelection ? ["second"] : ["first", "second"],
    );
    toggle(second);
    assert.deepEqual(Object.keys(selected), singleSelection ? [] : ["first"]);
  }
});

test("request kitchen controls exclude residential types and retain applicable commercial types", async () => {
  const source = await readFile("app/requirement/[requirementId].tsx", "utf8");
  const { node, file } = findNode(
    source,
    (n) =>
      ts.isJsxSelfClosingElement(n) && n.tagName.getText() === "KitchenFields",
  );
  let parent = node.parent;
  while (!ts.isBinaryExpression(parent)) parent = parent.parent;
  const guard = new Function(
    "needsSize",
    "kitchensApply",
    "propertyType",
    "floorUse",
    "propertyUse",
    `return (${parent.left.getText(file)});`,
  );
  for (const type of [
    "apartment",
    "house",
    "villa",
    "chalet",
    "floor",
    "other_built_property",
  ]) {
    assert.equal(
      guard(false, kitchensApply, type, "residential", "residential"),
      false,
      type,
    );
  }
  for (const type of ["office", "shop", "floor", "other_built_property"]) {
    assert.equal(
      guard(true, kitchensApply, type, "commercial", "commercial"),
      true,
      type,
    );
  }
});

test("a phone contact fills the owner form for review before saving and linking the original request", async () => {
  const source = await readFile("app/person/new.tsx", "utf8");
  const { node, file } = findNode(
    source,
    (n) => ts.isJsxAttribute(n) && n.name.getText() === "onSaveDrafts",
  );
  const expression = (
    (node as ts.JsxAttribute).initializer as ts.JsxExpression
  ).expression!.getText(file);
  const compiled = ts.transpileModule(`return (${expression});`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const draft: Record<string, string> = {};
  const fill = new Function(
    "returnRequirementId",
    "language",
    "setName",
    "setPhone",
    "setPhoneCountry",
    "setEntryMode",
    "inferPhoneCountry",
    compiled,
  )(
    "original-request",
    "ar",
    (v: string) => (draft.name = v),
    (v: string) => (draft.phone = v),
    (v: string) => (draft.country = v),
    (v: string) => (draft.mode = v),
    () => "KW",
  );
  const contact = { name: "عميل تجربة", normalizedPhone: "+96550000000" };
  await fill([contact]);
  assert.deepEqual(draft, {
    name: contact.name,
    phone: contact.normalizedPhone,
    country: "KW",
    mode: "manual",
  });
  await assert.rejects(fill([contact, contact]), /اختر شخصًا واحدًا/);
  assert.match(source, /linkRequirementToSeeker/);
  assert.match(source, /requirementId: returnRequirementId/);
});

test("the Wanted Studio form renders its existing kitchen preference", async () => {
  const source = await readFile("app/capture/studio.tsx", "utf8");
  const { node, file } = findNode(
    source,
    (n) =>
      ts.isCallExpression(n) &&
      n.expression.getText() === "STUDIO_FORM_FIELD_ORDER[mode].filter" &&
      n.arguments[0].getText().includes("['parking'"),
  );
  const filter = new Function(
    `return (${(node as ts.CallExpression).arguments[0].getText(file)});`,
  )();
  const fields = STUDIO_FORM_FIELD_ORDER.wanted.filter(filter);
  assert.ok(fields.includes("kitchen"));
  assert.ok(fields.includes("hall"));
  assert.ok(!fields.includes("mapsLink"));
});

test("the production Studio save projection retains with-kitchen and without-kitchen choices", async () => {
  const source = await readFile("app/capture/studio.tsx", "utf8");
  const { node, file } = findNode(
    source,
    (n) =>
      ts.isCallExpression(n) &&
      n.expression.getText() === "buildStudioRequirement",
  );
  const project = new Function(
    "values",
    `return (${(node as ts.CallExpression).arguments[0].getText(file)});`,
  );
  for (const kitchen of ["required", "must_not_have"] as const) {
    const values = {
      ...createStudioFormValues("wanted", "rent"),
      kitchen,
      preferredAreaMode: "all_kuwait" as const,
      budgetMaximum: "500",
    };
    const requirement = buildStudioRequirement(
      project(values),
      "44444444-4444-4444-8444-444444444444",
      undefined,
    );
    assert.equal(readStudioRequirement(requirement).kitchen, kitchen);
  }
});

test("Studio save exits through draft protection without stepping back from review", async () => {
  const studio = await readFile("app/capture/studio.tsx", "utf8");
  const hook = await readFile("hooks/useDraftBack.ts", "utf8");
  const navigation = findNode(
    studio,
    (n) =>
      ts.isPropertyAssignment(n) &&
      n.name.getText() === "navigate" &&
      n.getText().includes("/requirement/view/"),
  );
  const leaving = findNode(
    hook,
    (n) => ts.isVariableDeclaration(n) && n.name.getText() === "leave",
  );
  const exiting = findNode(
    hook,
    (n) => ts.isPropertyAssignment(n) && n.name.getText() === "exit",
  );
  const compile = (expression: string, names: string[], values: unknown[]) =>
    new Function(
      ...names,
      ts.transpileModule(`return (${expression});`, {
        compilerOptions: { target: ts.ScriptTarget.ES2022 },
      }).outputText,
    )(...values);
  let steps = 0,
    persisted = 0,
    permitted = false;
  const pending: { current: (() => void) | null } = { current: null };
  const router = {
    replace: (target: unknown) => {
      destination = target;
    },
  };
  let destination: unknown;
  const leaveExpression = (
    (leaving.node as ts.VariableDeclaration).initializer as ts.CallExpression
  ).arguments[0].getText(leaving.file);
  const leave = compile(
    leaveExpression,
    [
      "flight",
      "pending",
      "latest",
      "active",
      "router",
      "setPermitted",
      "Alert",
    ],
    [
      { current: false },
      pending,
      {
        current: {
          completed: () => false,
          step: () => {
            steps++;
            return true;
          },
          persist: async () => {
            persisted++;
            return true;
          },
        },
      },
      { current: true },
      router,
      (value: boolean) => {
        permitted = value;
      },
      { alert: () => assert.fail("Unexpected persistence failure") },
    ],
  );
  let completion: Promise<void> | undefined;
  const exit = compile(
    (exiting.node as ts.PropertyAssignment).initializer.getText(exiting.file),
    ["leave"],
    [
      (...args: unknown[]) => {
        completion = leave(...args);
        return completion;
      },
    ],
  );
  const navigate = compile(
    (navigation.node as ts.PropertyAssignment).initializer.getText(
      navigation.file,
    ),
    ["studioExit", "router", "candidate", "editing", "ownerId"],
    [exit, router, { id: "original-studio-request" }, false, undefined],
  );
  navigate();
  assert.ok(completion, "Save must use the explicit draft exit");
  await completion;
  assert.equal(steps, 0);
  assert.equal(persisted, 1);
  assert.equal(permitted, true);
  assert.equal(destination, undefined);
  assert.ok(pending.current);
  pending.current();
  assert.deepEqual(destination, {
    pathname: "/requirement/view/[requirementId]",
    params: { requirementId: "original-studio-request", postSave: "1" },
  });
});
