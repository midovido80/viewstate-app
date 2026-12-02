import assert from "node:assert/strict";
import test from "node:test";
import {
  createPeopleDirectorySearch,
  personInDirectoryGroup,
} from "../services/peopleDirectory";
import {
  getRequirementPropertyTypes,
  getPropertyTypeChoices,
} from "../services/propertySectorSelection";
import type { Person } from "../services/people";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import { matchingTarget } from "../services/matchingScope";

const people: Person[] = [
  {
    id: "a",
    name: "أحمد العتيبي",
    displayPhone: "٥٠٠٠١٢٣٤",
    normalizedPhone: "+96550001234",
    classifications: ["buy_seeker", "owner"],
    notes: "private-only-marker",
  },
  {
    id: "b",
    name: "فهد المطيري",
    displayPhone: "60001234",
    normalizedPhone: "+96560001234",
    classifications: ["broker"],
    notes: "",
  },
];

test("directory groups retain a multi-role person in every applicable category without changing roles", () => {
  assert.equal(personInDirectoryGroup(people[0], "clients"), true);
  assert.equal(personInDirectoryGroup(people[0], "owners"), true);
  assert.equal(personInDirectoryGroup(people[0], "colleagues"), false);
  assert.equal(personInDirectoryGroup(people[1], "colleagues"), true);
  assert.deepEqual(people[0].classifications, ["buy_seeker", "owner"]);
});

test("directory search combines Arabic normalization, international phone digits and role filters locally", () => {
  const search = createPeopleDirectorySearch(people);
  assert.deepEqual(
    search("احمد", "clients").map((p) => p.id),
    ["a"],
  );
  assert.deepEqual(
    search("50001234", "owners").map((p) => p.id),
    ["a"],
  );
  assert.deepEqual(search("فهد", "owners"), []);
  assert.deepEqual(search("private-only-marker", "all"), []);
  assert.deepEqual(
    search("", "all").map((p) => p.id),
    ["a", "b"],
  );
});

test("request sectors use only existing types and keep rental restrictions and named floors", () => {
  for (const purpose of ["buy", "rent"] as const) {
    const residential = getRequirementPropertyTypes("residential", purpose);
    const commercial = getRequirementPropertyTypes("commercial", purpose);
    assert.ok(residential.includes("apartment"));
    assert.ok(!residential.includes("shop"));
    assert.ok(commercial.includes("shop"));
    assert.ok(!commercial.includes("apartment"));
    assert.ok(!commercial.includes("land" as never));
    assert.equal(commercial.includes("commercial_complex"), purpose === "buy");
  }
  assert.ok(
    getPropertyTypeChoices("residential").includes("residential_floor"),
  );
  assert.ok(
    !getPropertyTypeChoices("residential").includes("commercial_floor"),
  );
});

test("existing floor category changes delegate to the confirmation-preserving floor transition", async () => {
  const source = await readFile("app/requirement/[requirementId].tsx", "utf8");
  const file = ts.createSourceFile(
    "editor.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  let handler: ts.Expression | undefined;
  const visit = (node: ts.Node) => {
    if (
      ts.isVariableDeclaration(node) &&
      node.name.getText(file) === "transitionType"
    )
      handler = node.initializer;
    ts.forEachChild(node, visit);
  };
  visit(file);
  assert.ok(handler);
  const compiled = ts.transpileModule(`return (${handler.getText(file)});`, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.None,
    },
  }).outputText;
  for (const sector of ["commercial", "residential"]) {
    const calls: string[] = [];
    const transition = new Function(
      "propertyType",
      "typeSector",
      "transitionFloor",
      compiled,
    )("floor", sector, (use: string) => calls.push(use));
    transition("floor");
    assert.deepEqual(calls, [sector]);
  }
});

test("people shortcuts specify both inventory destinations so retained tab state cannot win", async () => {
  const controls = await readFile(
    "components/people/PeopleDirectoryControls.tsx",
    "utf8",
  );
  assert.ok(controls.includes("/properties?tab=requests"));
  assert.ok(controls.includes("/properties?tab=properties"));
});

test("inventory consumes each shortcut intent, including the same destination after a manual tab change", async () => {
  const source = await readFile("app/(tabs)/properties.tsx", "utf8");
  const file = ts.createSourceFile(
    "properties.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  let callback: ts.Expression | undefined;
  const visit = (node: ts.Node) => {
    if (
      ts.isCallExpression(node) &&
      node.expression.getText(file) === "useEffect" &&
      node.arguments[1]?.getText(file).includes("requestedTab")
    )
      callback = node.arguments[0];
    ts.forEachChild(node, visit);
  };
  visit(file);
  assert.ok(callback);
  const compiled = ts.transpileModule(`return (${callback.getText(file)});`, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.None,
    },
  }).outputText;
  let requestedTab: string | string[] | undefined;
  let selected = "properties";
  const router = {
    setParams: (params: { tab?: string }) => {
      requestedTab = params.tab;
    },
  };
  for (const destination of [
    "requests",
    "requests",
    "properties",
    "properties",
  ]) {
    selected = destination === "requests" ? "properties" : "requests";
    requestedTab = destination;
    new Function("requestedTab", "setInventoryTab", "router", compiled)(
      requestedTab,
      (tab: string) => {
        selected = tab;
      },
      router,
    )();
    assert.equal(selected, destination);
    assert.equal(
      requestedTab,
      undefined,
      "the next identical shortcut must create a new route intent",
    );
  }
});

test("profile matching chooser opens the exact selected request and clears stale property scope", async () => {
  const source = await readFile("app/person/[personId].tsx", "utf8");
  const file = ts.createSourceFile(
    "person.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  let handler: ts.Expression | undefined;
  const visit = (node: ts.Node) => {
    if (
      ts.isJsxSelfClosingElement(node) &&
      node.tagName.getText(file) === "Button"
    ) {
      const attributes = node.attributes.properties;
      if (
        attributes.some(
          (attribute) =>
            ts.isJsxAttribute(attribute) &&
            attribute.name.getText(file) === "testID" &&
            attribute.initializer
              ?.getText(file)
              .includes("person-match-request-"),
        )
      ) {
        const press = attributes.find(
          (attribute) =>
            ts.isJsxAttribute(attribute) &&
            attribute.name.getText(file) === "onPress",
        );
        if (
          press &&
          ts.isJsxAttribute(press) &&
          press.initializer &&
          ts.isJsxExpression(press.initializer)
        )
          handler = press.initializer.expression;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  assert.ok(handler);
  const compiled = ts.transpileModule(`return (${handler.getText(file)});`, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.None,
    },
  }).outputText;
  const routes: ReturnType<typeof matchingTarget>[] = [];
  let open = true;
  const request = { id: "request exact / &" };
  new Function(
    "setMatchingChooserOpen",
    "router",
    "matchingTarget",
    "request",
    compiled,
  )(
    (value: boolean) => {
      open = value;
    },
    { push: (route: ReturnType<typeof matchingTarget>) => routes.push(route) },
    matchingTarget,
    request,
  )();
  assert.equal(open, false);
  assert.equal(routes.length, 1);
  assert.equal(routes[0].pathname, "/matching");
  assert.equal(routes[0].params.scope, "requirement");
  assert.equal(routes[0].params.requirementId, request.id);
  assert.equal(routes[0].params.propertyId, "");
});
