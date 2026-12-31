import test from "node:test";
import assert from "node:assert/strict";
import { circleFixture, asCircleUser } from "./fixture.ts";
const id = (n: number) =>
  `66666666-6666-4666-8666-${String(n).padStart(12, "0")}`;
test("shared request criteria stay within active circle membership without client identity or another circle records", async () => {
  const db = await circleFixture();
  const rpc = (user: number, name: string, args: unknown[] = []) =>
    asCircleUser(
      db,
      id(user),
      async (tx) =>
        (
          await tx.query<{ data: any }>(
            `select public.${name}(${args.map((_, i) => "$" + (i + 1)).join(",")}) data`,
            args,
          )
        ).rows[0].data,
    );
  try {
    for (let n = 1; n <= 4; n++)
      await db.query("insert into auth.users(id) values($1)", [id(n)]);
    await rpc(1, "vs_circle_create", [id(100), "Test circle"]);
    await rpc(4, "vs_circle_create", [id(101), "Other circle"]);
    await db.query(
      "insert into viewstate_circle.members(circle_id,user_id,state) values($1,$2,'active'),($1,$3,'invited')",
      [id(100), id(2), id(3)],
    );
    const facts = {
      propertyType: "apartment",
      purpose: "buy",
      notes: "",
      preferredAreaMode: "specific_areas",
      preferredAreaIds: ["salmiya"],
      budget: { maximum: 150000, currencyCode: "KWD" },
      bedroomsMinimum: 3,
    };
    await rpc(1, "vs_circle_request", [
      id(100),
      id(200),
      JSON.stringify(facts),
    ]);
    await rpc(4, "vs_circle_request", [
      id(101),
      id(201),
      JSON.stringify({
        ...facts,
        budget: { maximum: 999999, currencyCode: "KWD" },
      }),
    ]);
    const workspace = await rpc(2, "vs_circle_matching_workspace", [id(100)]);
    assert.equal(workspace.requests.length, 1);
    const request = workspace.requests[0];
    assert.equal(request.local_id, null);
    assert.equal(request.facts.budget, undefined);
    assert.deepEqual(request.facts.preferredAreaIds, ["salmiya"]);
    assert.equal(request.facts.bedroomsMinimum, undefined, 'unmatched members receive only the minimal summary');
    assert.equal("notes" in request.facts, false);
    assert.equal("personId" in request.facts, false);
    assert.equal(JSON.stringify(workspace).includes("999999"), false);
    for (const user of [3, 4])
      await assert.rejects(() =>
        rpc(user, "vs_circle_matching_workspace", [id(100)]),
      );
    await db.query(
      "update viewstate_circle.members set state='revoked' where circle_id=$1 and user_id=$2",
      [id(100), id(2)],
    );
    await assert.rejects(() =>
      rpc(2, "vs_circle_matching_workspace", [id(100)]),
    );
    await asCircleUser(db, id(1), async (tx) => {
      await tx.query("select public.vs_circle_request($1,$2,null,true)", [
        id(100),
        id(200),
      ]);
    });
    assert.equal(
      (await rpc(1, "vs_circle_matching_workspace", [id(100)])).requests.length,
      0,
    );
  } finally {
    await db.close();
  }
});
