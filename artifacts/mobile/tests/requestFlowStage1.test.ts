import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL as NodeURL } from "node:url";

const source = (path: string) => readFile(fileURLToPath(new NodeURL(path, import.meta.url)), "utf8");

test("request stage 1 advances after the user's transaction tap and exposes short type choices", async () => {
  const transaction = await source("../app/capture/transaction.tsx");
  const propertyType = await source("../app/capture/property-type.tsx");
  assert.match(transaction, /advanceToPropertyTypes\(offerMode, 'rent'\)/);
  assert.match(transaction, /advanceToPropertyTypes\(offerMode, 'sale'\)/);
  assert.match(propertyType, /visibleTypes\.length <= 4/);
  assert.match(propertyType, /setTimeout\(\(\) => finishSelection\(\), 0\)/);
});

test("request stage 1 keeps the area confirmation fixed below the keyboard-aware scroll content", async () => {
  const selector = await source("../components/KuwaitAreaSelector.tsx");
  assert.match(selector, /KeyboardAwareScrollViewCompat/);
  assert.match(selector, /testID=\{`\$\{testID\}-apply`\}/);
  assert.match(selector, /localSelectedIds\.length/);
  assert.match(selector, /styles\.modalFooter/);
  assert.match(selector, /paddingBottom: Math\.max\(insets\.bottom, 16\)/);
  assert.match(selector, /<\/KeyboardAwareScrollViewCompat>[\s\S]*styles\.modalFooter/);
});

test("request stage 1 shows precise budget errors and preserves the saved occupancy review", async () => {
  const required = await source("../components/RequiredForm.tsx");
  const requirement = await source("../app/requirement/[requirementId].tsx");
  const studio = await source("../app/capture/studio.tsx");
  assert.match(required, /errorMessage\?: string/);
  assert.match(requirement, /الحد الأدنى أكبر من الحد الأقصى/);
  assert.match(studio, /values\.occupancy \? reviewItem/);
  assert.match(studio, /<RequirementAreaFields/);
  assert.doesNotMatch(studio, /t\('studio\.specific_areas'\)/);
  assert.doesNotMatch(studio, /Exact location.*values\.mapsLink \|\| '—'/s);
});

test("request stage 1 provides one owner picker with search, phone contacts, and new person actions", async () => {
  const view = await source("../app/requirement/view/[requirementId].tsx");
  const contacts = await source("../components/BatchContactImportModal.tsx");
  assert.match(view, /normalizeFlexibleSearchText/);
  assert.match(view, /requirement-link-phone/);
  assert.match(view, /requirement-new-person/);
  assert.match(contacts, /normalizeFlexibleSearchText\(search\)/);
  assert.match(contacts, /Use this person/);
});

test("request stage 1 reserves the trust-circle action space while it loads", async () => {
  const circle = await source("../components/CircleRequirementAction.tsx");
  assert.match(circle, /requirement-circle-loading-slot/);
  assert.match(circle, /minHeight: 92/);
});

test("property stage 1 preserves grouped and Arabic numeric input until validation", async () => {
  const { parseNumericInput } = await import("../services/numericInput");
  assert.equal(parseNumericInput("300.5", { trailingDecimal: true }), 300.5);
  assert.equal(parseNumericInput("٣٠٠٫٥", { trailingDecimal: true }), 300.5);
  assert.equal(parseNumericInput("1,200"), 1200);
  assert.equal(parseNumericInput("١٬٢٠٠"), 1200);
  assert.equal(parseNumericInput("12,34,5"), undefined);
  const studio = await source("../services/studioFormModel.ts");
  assert.match(studio, /block\?: string/);
  assert.match(studio, /values\.block\?\.trim\(\)/);
});
