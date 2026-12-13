import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import { sourceMatch, sourceIndex } from "./sourceAssertions";

function compileExpression(
  sourceFile: ts.SourceFile,
  expression: ts.Expression,
  parameters: readonly string[],
  values: readonly unknown[],
): (...args: unknown[]) => unknown {
  const compiled = ts.transpileModule(
    `return (${expression.getText(sourceFile)});`,
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.None,
      },
    },
  ).outputText;
  return new Function(...parameters, compiled)(...values) as (
    ...args: unknown[]
  ) => unknown;
}

test("New person Back restores method selection without clearing the manual draft", async () => {
  const source = await readFile("app/person/new.tsx", "utf8");
  const file = ts.createSourceFile("new.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let stepExpression: ts.Expression | undefined;
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && node.expression.getText(file) === "useDraftBack") {
      const options = node.arguments[0];
      if (options && ts.isObjectLiteralExpression(options)) {
        const step = options.properties.find(item => ts.isPropertyAssignment(item) && item.name.getText(file) === "step");
        if (step && ts.isPropertyAssignment(step)) stepExpression = step.initializer;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  assert.ok(stepExpression);
  for (const saving of [false, true]) {
    const draft = { name: "اسم تجريبي", phone: "50000000", notes: "ملاحظة", classifications: ["broker"], mode: "manual" };
    let dismissals = 0;
    const step = compileExpression(file, stepExpression, ["saving", "entryMode", "Keyboard", "setError", "setEntryMode"], [saving, draft.mode, { dismiss: () => dismissals++ }, () => {}, (mode: string) => { draft.mode = mode; }]);
    assert.equal(step(), true);
    assert.deepEqual(draft, { name: "اسم تجريبي", phone: "50000000", notes: "ملاحظة", classifications: ["broker"], mode: saving ? "manual" : "choose" });
    assert.equal(dismissals, saving ? 0 : 1);
  }
  const chooseStep = compileExpression(file, stepExpression, ["saving", "entryMode"], [false, "choose"]);
  assert.equal(chooseStep(), false);
  assert.ok(source.indexOf('testID="person-import-entry"') < source.indexOf('testID="person-manual-entry"'));
  assert.match(source, /person-change-to-contacts/);
});

test("Person primary actions follow assigned classifications and retain a visible Edit action", async () => {
  const source = await readFile("app/person/[personId].tsx", "utf8");

  sourceMatch(
    source,
    /const primaryActionTitle = \(classification: PersonClassification\)/,
  );
  sourceMatch(source, /classification === 'seeker'.*Add Requirement/s);
  sourceMatch(source, /classification === 'owner'.*Add Offered Property/s);
  sourceMatch(source, /getPersonWantedRequirementRoute\(person\.id\)/);
  sourceMatch(
    source,
    /pathname: '\/capture\/transaction',\s*params: \{ mode: 'wanted', seekerId: personId \}/,
  );
  sourceMatch(source, /person\.classifications\.length > 1/);
  sourceMatch(source, /person\.classifications\.map\(classification =>/);
  sourceMatch(source, /eligibleSourceRoles/);
  assert.equal((source.match(/testID="person-edit"/g) ?? []).length, 1);
  assert.ok(
    source.indexOf('testID="person-edit"') >
      source.indexOf("<KeyboardAwareScrollViewCompat"),
  );
  sourceMatch(source, /flexDirection: isRTL \? 'row-reverse' : 'row'/);
  sourceMatch(source, /language === 'ar' \? 'اختر الإجراء' : 'Choose action'/);
});

test("Owner and property chooser Offered actions enter the transaction route with exact source context", async () => {
  const source = await readFile("app/person/[personId].tsx", "utf8");
  const ownerActionBlock = source.slice(
    source.indexOf("const actionForClassification"),
    source.indexOf("const activatePrimaryAction"),
  );
  const propertyChooser = source.slice(
    sourceIndex(source, "<Modal visible={propertyActionChooserOpen}"),
    source.indexOf(
      "</Modal>",
      sourceIndex(source, "<Modal visible={propertyActionChooserOpen}"),
    ),
  );

  sourceMatch(
    ownerActionBlock,
    /classification === 'owner'\) \{\s*router\.push\(\{\s*pathname: '\/capture\/transaction',\s*params: \{ mode: 'offered', linkPersonId: person\.id, sourceRole: 'owner' \}/,
  );
  sourceMatch(
    propertyChooser,
    /if \(role && person\.classifications\.includes\(role\)\) router\.push\(\{\s*pathname: '\/capture\/transaction',\s*params: \{ mode: 'offered', linkPersonId: person\.id, sourceRole: role \}/,
  );

  const ast = ts.createSourceFile(
    "person-actions.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  let ownerActionExpression: ts.Expression | undefined;
  let addPropertyHandler: ts.Expression | undefined;
  const visit = (node: ts.Node) => {
    if (
      ts.isVariableDeclaration(node) &&
      node.name.getText(ast) === "actionForClassification"
    ) {
      ownerActionExpression = node.initializer;
    }
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      node.tagName.getText(ast) === "Button"
    ) {
      const attributes = node.attributes.properties;
      const testId = attributes.find(
        (attribute) =>
          ts.isJsxAttribute(attribute) &&
          attribute.name.getText(ast) === "testID" &&
          attribute.initializer &&
          ts.isStringLiteral(attribute.initializer) &&
          attribute.initializer.text === "person-add-property",
      );
      if (testId) {
        const onPress = attributes.find(
          (attribute) =>
            ts.isJsxAttribute(attribute) &&
            attribute.name.getText(ast) === "onPress",
        );
        if (
          onPress &&
          ts.isJsxAttribute(onPress) &&
          onPress.initializer &&
          ts.isJsxExpression(onPress.initializer)
        ) {
          addPropertyHandler = onPress.initializer.expression;
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(ast);
  assert.ok(
    ownerActionExpression && addPropertyHandler,
    "both production Offered action handlers must be found",
  );

  const exactPersonId = "person / exact β?source=owner";
  const person = {
    id: exactPersonId,
    classifications: ["owner", "building_guard"],
  };
  const ownerRoutes: unknown[] = [];
  const routeToTransaction = (target: unknown) => ownerRoutes.push(target);
  const ownerHandler = compileExpression(
    ast,
    ownerActionExpression!,
    [
      "router",
      "person",
      "sourceRoles",
      "setSelectedSourceRole",
      "setPropertyActionChooserOpen",
    ],
    [
      { push: routeToTransaction },
      person,
      ["owner", "building_guard"],
      () => undefined,
      () => undefined,
    ],
  );
  ownerHandler("owner");
  assert.deepEqual(ownerRoutes, [
    {
      pathname: "/capture/transaction",
      params: {
        mode: "offered",
        linkPersonId: exactPersonId,
        sourceRole: "owner",
      },
    },
  ]);

  const chooserRoutes: unknown[] = [];
  let chooserClosed = false;
  const chooserHandler = compileExpression(
    ast,
    addPropertyHandler!,
    ["router", "person", "selectedSourceRole", "setPropertyActionChooserOpen"],
    [
      { push: (target: unknown) => chooserRoutes.push(target) },
      person,
      "building_guard",
      (open: boolean) => {
        chooserClosed = !open;
      },
    ],
  );
  chooserHandler();
  assert.equal(chooserClosed, true);
  assert.deepEqual(chooserRoutes, [
    {
      pathname: "/capture/transaction",
      params: {
        mode: "offered",
        linkPersonId: exactPersonId,
        sourceRole: "building_guard",
      },
    },
  ]);
});

test("Link Property modal orders valid role selection before search and requires final confirmation", async () => {
  const source = await readFile("app/person/[personId].tsx", "utf8");
  const modal = source.slice(
    sourceIndex(source, "<Modal visible={linkOpen}"),
    source.indexOf("</Modal>", sourceIndex(source, "<Modal visible={linkOpen}")),
  );
  const role = modal.indexOf("link-source-role-${role}");
  const search = modal.indexOf('testID="link-property-search"');
  const choices = modal.indexOf("link-property-choice-${property.core.id}");
  const explicitConfirmation = modal.indexOf('testID="link-property-confirm"');

  assert.ok(
    role >= 0 &&
      role < search &&
      search < choices &&
      choices < explicitConfirmation,
  );
  sourceMatch(modal, /eligibleSourceRoles\.map\(\(?role/);
  sourceMatch(modal, /selectedSourceRole === role/);
  sourceMatch(modal, /selectedProperty \? \(/);
  sourceMatch(modal, /Selected property/);
  assert.doesNotMatch(modal.slice(choices), /link-source-role-\$\{role\}/);

  const link = source.slice(
    source.indexOf("const link = async () =>"),
    source.indexOf("const unlink = async"),
  );
  sourceMatch(link, /person\.classifications\.includes\(selectedSourceRole\)/);
  sourceMatch(
    link,
    /ensureStudioPropertySourceLink\(selectedProperty\.core\.id, person\.id, selectedSourceRole, store\)/,
  );
  sourceMatch(
    source,
    /const openLink = async \(preferredRole\?: PropertySource\['role'\] \| null\)/,
  );
  sourceMatch(source, /void openLink\(role\)/);
  sourceMatch(source, /selectedSourceRole === role/);
});

test("Person Details omits duplicate activity links but retains dedicated linked cards", async () => {
  const source = await readFile("app/person/[personId].tsx", "utf8");
  assert.doesNotMatch(
    source,
    /person-direct-activity|personActivity|person-activity-/,
  );
  sourceMatch(source, /testID=\{`person-requirement-\$\{requirement\.id\}`\}/);
  sourceMatch(source, /testID=\{`linked-property-\$\{property\.core\.id\}`\}/);
  sourceMatch(source, /testID=\{`source-property-\$\{property\.core\.id\}`\}/);
  const peopleList = await readFile("app/(tabs)/people.tsx", "utf8");
  sourceMatch(peopleList, /testID=\{`person-activity-\$\{line\.key\}`\}/);
});

test("Person-origin Summary preserves an exact role and creates both source directions", async () => {
  const source = await readFile("app/capture/summary.tsx", "utf8");
  sourceMatch(
    source,
    /getStudioPersonSourceRole\(linkedPerson, selectedSourceRole\)/,
  );
  sourceMatch(source, /if \(!resolvedSourceRole\)/);
  sourceMatch(source, /personId: linkPersonId, role: resolvedSourceRole/);
  const context = await readFile("contexts/CaptureContext.tsx", "utf8");
  sourceMatch(
    context,
    /completeSource: \(propertyCoreId, source\) => ensureStudioPropertySourceLink\(propertyCoreId, source.personId, source.role, store\)/,
  );
  assert.doesNotMatch(
    source,
    /store\.linkPersonToProperty\(|store\.setPropertySource\(/,
  );
});

test("post-save success uses brief localized feedback instead of a large action panel", async () => {
  const source = await readFile("app/person/[personId].tsx", "utf8");
  sourceMatch(source, /params\.saved !== '1'/);
  sourceMatch(source, /setTimeout\(\(\) => \{\s*setConfirmation\(''\);/);
  sourceMatch(source, /testID="person-action-confirmation"/);
  sourceMatch(source, /language === 'ar' \? 'تم حفظ الشخص' : 'Person saved'/);
  sourceMatch(
    source,
    /if \(!confirmation\) return;[\s\S]*setTimeout\(\(\) => setConfirmation\(''\), 1800\)/,
  );
  sourceMatch(source, /accessibilityRole="text"/);
  sourceMatch(source, /accessibilityLiveRegion="polite"/);
  sourceMatch(
    source,
    /setMode\('detail'\);\s*setConfirmation\(language === 'ar' \? 'تم حفظ الشخص' : 'Person saved'\)/,
  );
  sourceMatch(
    source,
    /params\.requirementSaved !== '1'[\s\S]*setConfirmation\(language === 'ar' \? 'تم حفظ الطلب' : 'Requirement saved'\)/,
  );
  sourceMatch(
    source,
    /confirmation: \{ alignSelf: 'flex-start'[\s\S]*borderWidth: 1/,
  );
  assert.doesNotMatch(
    source,
    /savedBox|person-saved-next-step|person-saved-add-property/,
  );
});

test("Person and Requirement saved confirmation uses neutral success styling", async () => {
  const source = await readFile("app/person/[personId].tsx", "utf8");
  const confirmation = source.slice(
    source.indexOf('testID="person-action-confirmation"') - 360,
    source.indexOf('testID="person-action-confirmation"') + 500,
  );
  sourceMatch(confirmation, /backgroundColor: colors\.secondary/);
  sourceMatch(confirmation, /borderColor: colors\.success/);
  sourceMatch(confirmation, /color: colors\.success/);
  assert.doesNotMatch(confirmation, /colors\.accent|colors\.destructive/);
});

test("Property linking keeps final confirmation outside the virtualized property list", async () => {
  const source = await readFile("app/person/[personId].tsx", "utf8");
  const modal = source.slice(
    sourceIndex(source, "<Modal visible={linkOpen}"),
    source.indexOf("</Modal>", sourceIndex(source, "<Modal visible={linkOpen}")),
  );
  const list = modal.indexOf("<FlatList");
  const footer = modal.indexOf('testID="link-property-fixed-footer"');
  assert.ok(list >= 0 && footer > list);
  sourceMatch(modal.slice(list, footer), /data=\{linkableProperties\}/);
  sourceMatch(modal.slice(list, footer), /initialNumToRender=\{12\}/);
  sourceMatch(
    modal.slice(list, footer),
    /testID=\{`link-property-choice-\$\{property.core.id\}`\}/,
  );
  sourceMatch(modal.slice(footer), /testID="link-property-confirm"/);
  sourceMatch(
    modal.slice(footer),
    /!selectedProperty \|\| !selectedSourceRole \|\| linkBusy/,
  );
  sourceMatch(modal.slice(footer), /selectedLinkSummary\?\.valueLabel/);
  assert.doesNotMatch(modal.slice(footer), /<ScrollView|<FlatList/);
});
