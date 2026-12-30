import test from "node:test";
import assert from "node:assert/strict";
import { circleRpc } from "../services/circleMatchingApi";
test('H4 HTTP 409 returns a safe conflict reason without retrying a write', async () => {
  let calls = 0;
  await assert.rejects(circleRpc(async (_path, options) => {
    calls++;
    assert.ok(options?.allowedStatus?.includes(409));
    return Response.json({code: 'PT409', message: 'CIRCLE_SOURCE_STATUS_CONFLICT'}, {status: 409});
  }, 'vs_circle_publish'), /CIRCLE_SOURCE_STATUS_CONFLICT/);
  assert.equal(calls, 1);
});
import {
  compactRequirementRows,
  requirementChoiceTitle,
} from "../services/compactRequirementPresentation";
import type { SeekerRequirement } from "@workspace/property-domain";

test("temporary circle reads retry once, but membership writes and authorization failures are never replayed", async () => {
  let reads = 0;
  const rows = await circleRpc(async () => {
    if (++reads === 1) throw new TypeError("Network request failed");
    return new Response("[]");
  }, "vs_circle_list");
  assert.deepEqual(rows, []);
  assert.equal(reads, 2);
  let writes = 0;
  await assert.rejects(
    circleRpc(async () => {
      writes++;
      throw new TypeError("Network request failed");
    }, "vs_circle_member"),
  );
  assert.equal(writes, 1);
  let denied = 0;
  await assert.rejects(
    circleRpc(async () => {
      denied++;
      return new Response('{"message":"denied"}', { status: 400 });
    }, "vs_circle_directory"),
  );
  assert.equal(denied, 1);
});

test("request choices identify duplex and area; compact display removes repetition while preserving recorded criteria, open budget and false values", () => {
  const request: SeekerRequirement = {
    id: "r",
    propertyType: "apartment",
    purpose: "rent",
    rentalPeriodId: "monthly",
    preferredAreaMode: "specific_areas",
    preferredAreaIds: ["salmiya"],
    budget: { minimum: 500, maximum: 600, currencyCode: "KWD" },
    occupancy: "family",
    bedroomsMinimum: 2,
    bathroomsMinimum: 2,
    notes: "ملاحظة",
    catalogPreferences: [
      { field: "apartmentSubtype", kind: "choice", value: "duplex" },
      { field: "furnishing", kind: "choice", value: "unfurnished" },
    ],
    centralAC: false,
  };
  const before = structuredClone(request),
    translate = (key: string) => key;
  assert.match(requirementChoiceTitle(request, "ar", translate), /دوبلكس/);
  assert.match(requirementChoiceTitle(request, "ar", translate), /السالمية/);
  assert.doesNotMatch(
    requirementChoiceTitle(request, "ar", translate),
    /طلبي|طلب مشارك/,
  );
  const rows = compactRequirementRows(request, "ar", translate);
  assert.equal(rows.filter((row) => row.field === "budget").length, 1);
  assert.match(
    rows.find((row) => row.field === "budget")!.value,
    /500.*600.*شهري/,
  );
  assert.equal(rows.find((row) => row.field === "centralAC")?.value, "لا");
  assert.ok(
    !rows.some((row) =>
      [
        "purpose",
        "propertyType",
        "apartmentSubtype",
        "rentalPeriodId",
        "budget.minimum",
        "budget.maximum",
      ].includes(row.field),
    ),
  );
  assert.equal(
    rows.find((row) => row.field === "bedroomsMinimum")?.value,
    "2+",
  );
  assert.deepEqual(request, before);
  const open = compactRequirementRows(
    {
      ...request,
      budget: { currencyCode: "KWD" },
      unspecifiedFields: ["budget"],
      rentalPeriodId: undefined,
    },
    "ar",
    translate,
  );
  assert.equal(
    open.find((row) => row.field === "budget")?.value,
    "ميزانية مفتوحة",
  );
});

test("circle actions report only safe actionable error codes and never treat rejected RPCs as success", async () => {
  for (const code of [
    "CIRCLE_COOPERATION_COOLDOWN",
    "CIRCLE_MEMBER_REQUEST_LIMIT",
    "CIRCLE_REQUEST_LIMIT",
  ]) {
    await assert.rejects(
      circleRpc(
        async () =>
          new Response(JSON.stringify({ message: code }), { status: 400 }),
        "vs_circle_cooperation_request",
      ),
      new RegExp(code),
    );
  }
  await assert.rejects(
    circleRpc(
      async () =>
        new Response(JSON.stringify({ message: "PRIVATE_DATABASE_DETAIL" }), {
          status: 400,
        }),
      "vs_circle_request",
    ),
    /^Error: CIRCLE_ACTION_FAILED$/,
  );
});

import {
  canRemoveCircleMember,
  removeCircleMember,
} from "../services/circleMemberActions";

test("only the owner can remove another member and removal targets one circle without touching saved people", async () => {
  const circle = { id: "circle-a", name: "A", owner_id: "owner" };
  assert.equal(canRemoveCircleMember(circle, "owner", "member"), true);
  assert.equal(canRemoveCircleMember(circle, "owner", "owner"), false);
  assert.equal(canRemoveCircleMember(circle, "member", "other"), false);
  const calls: { path: string; body: unknown }[] = [];
  const request = async (path: string, options: any) => {
    calls.push({ path, body: JSON.parse(options.body) });
    return new Response(null, { status: 204 });
  };
  await assert.rejects(
    removeCircleMember(request, circle, "member", "other"),
    /CIRCLE_OWNER_REQUIRED/,
  );
  await assert.rejects(
    removeCircleMember(request, circle, "owner", "owner"),
    /CIRCLE_OWNER_REQUIRED/,
  );
  assert.equal(calls.length, 0);
  await removeCircleMember(request, circle, "owner", "member");
  assert.deepEqual(calls, [
    {
      path: "/rest/v1/rpc/vs_circle_member",
      body: { p_circle: "circle-a", p_user: "member", p_action: "revoke" },
    },
  ]);
  await assert.rejects(
    removeCircleMember(
      async () => new Response("{}", { status: 400 }),
      circle,
      "owner",
      "member",
    ),
    /CIRCLE_ACTION_FAILED/,
  );
});

import { readFile } from "node:fs/promises";
import ts from "typescript";

test("member menu requires confirmation, cancellation makes no request, and repeated confirmation submits once", async () => {
  const source = await readFile("components/CircleMemberActions.tsx", "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const slots: any[] = [];
  let cursor = 0,
    calls = 0,
    removed = 0;
  let finish: () => void = () => {};
  const element = (type: any, props: any) => ({ type, props });
  const module = { exports: {} as any };
  new Function("require", "module", "exports", compiled)(
    (id: string) => {
      if (id === "react/jsx-runtime") return { jsx: element, jsxs: element };
      if (id === "react")
        return {
          useState: (initial: any) => {
            const index = cursor++;
            if (!(index in slots)) slots[index] = initial;
            return [
              slots[index],
              (value: any) => {
                slots[index] = value;
              },
            ];
          },
          useRef: (initial: any) => {
            const index = cursor++;
            return (slots[index] ??= { current: initial });
          },
          useEffect: (effect: () => void) => effect(),
        };
      if (id === "react-native")
        return { View: "View", Pressable: "Pressable" };
      if (id.endsWith("/MotionFeedback")) return { FeedbackPressable: "Pressable" };
      if (id.endsWith("/AppText")) return { Text: "Text" };
      if (id.endsWith("/RecordActionMenu"))
        return { RecordActionMenu: "Menu", RecordActionsButton: "More" };
      if (id.endsWith("/circleMemberActions"))
        return {
          canRemoveCircleMember,
          removeCircleMember: async () => {
            calls++;
            await new Promise<void>((resolve) => {
              finish = resolve;
            });
          },
        };
      if (id.endsWith("/I18nContext"))
        return {
          useI18n: () => ({
            language: "ar",
            isRTL: true,
            fonts: { regular: "font" },
          }),
        };
      if (id.endsWith("/useColors"))
        return { useColors: () => ({ destructive: "red" }) };
      throw Error(id);
    },
    module,
    module.exports,
  );
  const props = {
    circle: { id: "a", name: "A", owner_id: "owner" },
    actor: "owner",
    member: "member",
    request: async () => new Response(),
    onRemoved: () => removed++,
    children: "Member",
  };
  const render = () => {
    cursor = 0;
    return module.exports.CircleMemberActions(props);
  };
  let tree = render();
  tree.props.children[0].props.children[1].props.onPress();
  let menu = render().props.children[2].props;
  menu.menu.actions.find((item: any) => item.id === "remove-member").onPress();
  menu = render().props.children[2].props;
  assert.match(menu.menu.message, /الأشخاص محفوظين/);
  menu.onClose();
  assert.equal(calls, 0);
  tree = render();
  tree.props.children[0].props.children[1].props.onPress();
  render()
    .props.children[2].props.menu.actions.find(
      (item: any) => item.id === "remove-member",
    )
    .onPress();
  const confirm = render().props.children[2].props.menu.actions[0].onPress;
  confirm();
  confirm();
  assert.equal(calls, 1);
  finish();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(removed, 1);
  props.actor = "not-owner";
  assert.equal(render().props.children[0].props.children[1], false);
});
