import test from "node:test";
import assert from "node:assert/strict";
import { circleFixture, asCircleUser } from "./fixture";
const id = (n: number) =>
  `99991111-1111-4111-8111-${String(n).padStart(12, "0")}`;
test("cover requires explicit publisher consent; drafts, outsiders, revoked members and withdrawn publications never expose bytes", async () => {
  const db = await circleFixture();
  const rpc = (user: number, name: string, args: unknown[]) =>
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
  const visible = (user: number) =>
    asCircleUser(
      db,
      id(user),
      async (tx) =>
        (
          await tx.query(
            "select name from storage.objects where bucket_id=$1",
            ["circle-property-covers"],
          )
        ).rows,
    );
  try {
    for (const n of [1, 2, 3]) {
      await db.query("insert into auth.users(id) values($1)", [id(n)]);
      await db.query(
        "insert into public.user_profiles(user_id,display_name,phone,classification) values($1,$2,$3,'broker')",
        [id(n), `Broker ${n}`, `+9655000000${n}`],
      );
    }
    await rpc(1, "vs_circle_create", [id(100), "Trusted"]);
    await db.query(
      "insert into viewstate_circle.members(circle_id,user_id,state) values($1,$2,'active')",
      [id(100), id(2)],
    );
    const object = `${id(100)}/${id(1)}/${"a".repeat(64)}.jpg`;
    await asCircleUser(db, id(1), (tx) =>
      tx.query("insert into storage.objects(bucket_id,name) values($1,$2)", [
        "circle-property-covers",
        object,
      ]),
    );
    assert.deepEqual(
      await visible(2),
      [],
      "staged upload is invisible before publication",
    );
    await assert.rejects(
      rpc(1, "vs_circle_set_cover", [id(100), "source", object, true]),
      /CIRCLE_PUBLICATION_REQUIRED/,
    );
    await db.query(
      "insert into viewstate_circle.properties(id,circle_id,publisher_id,source_key,revision,state,facts,last_operation,operation_hash) values($1,$2,$3,'source',1,'published','{}',$4,'hash')",
      [id(200), id(100), id(1), id(300)],
    );
    await assert.rejects(
      rpc(1, "vs_circle_set_cover", [id(100), "source", object, false]),
      /CIRCLE_COVER_APPROVAL_REQUIRED/,
    );
    await assert.rejects(
      rpc(2, "vs_circle_set_cover", [id(100), "source", object, true]),
      /CIRCLE_PUBLICATION_REQUIRED/,
    );
    await rpc(1, "vs_circle_set_cover", [id(100), "source", object, true]);
    assert.deepEqual(await visible(2), [{ name: object }]);
    assert.deepEqual(await visible(3), []);
    await assert.rejects(
      rpc(3, "vs_circle_get_cover", [id(100), id(200)]),
      /CIRCLE_MEMBERSHIP_REQUIRED/,
    );
    await db.query(
      "update viewstate_circle.members set state='revoked' where circle_id=$1 and user_id=$2",
      [id(100), id(2)],
    );
    assert.deepEqual(await visible(2), []);
    await db.query(
      "update viewstate_circle.members set state='active' where circle_id=$1 and user_id=$2",
      [id(100), id(2)],
    );
    await db.query(
      "update viewstate_circle.properties set state='withdrawn' where id=$1",
      [id(200)],
    );
    assert.deepEqual(await visible(2), []);
    assert.equal(
      (
        await db.query<{ public: boolean }>(
          "select public from storage.buckets where id=$1",
          ["circle-property-covers"],
        )
      ).rows[0].public,
      false,
    );
    assert.equal(
      (
        await db.query<{ allowed: boolean }>(
          "select has_function_privilege('anon','public.vs_circle_get_cover(uuid,uuid)','execute') allowed",
        )
      ).rows[0].allowed,
      false,
    );
  } finally {
    await db.close();
  }
});
