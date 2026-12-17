import test from "node:test";
import assert from "node:assert/strict";
import { circleFixture, asCircleUser } from "./fixture";
const id = (n: number) =>
  `88881111-1111-4111-8111-${String(n).padStart(12, "0")}`;
test("reviewed publication rolls back facts and cover together, protects staged bytes, and replays once", async () => {
  const db = await circleFixture();
  const rpc = (user: number, args: unknown[]) =>
    asCircleUser(
      db,
      id(user),
      async (tx) =>
        (
          await tx.query<{ data: any }>(
            "select public.vs_circle_publish_reviewed($1,$2,$3,$4,$5,$6,$7) data",
            args,
          )
        ).rows[0].data,
    );
  const facts = {
    core: {
      id: "atomic-source",
      propertyType: "apartment",
      locationArea: { id: "salmiya" },
    },
    activeOffer: {
      id: "offer",
      propertyCoreId: "atomic-source",
      transaction: "rent",
      rentalPrice: { amount: 400, currencyCode: "KWD" },
      rentalPeriodId: "monthly",
    },
    typeDetails: {
      propertyType: "apartment",
      apartmentSubtype: "standard_apartment",
      bedroomCount: 2,
      bathroomCount: 1,
    },
  };
  try {
    for (const n of [1, 2, 3]) {
      await db.query("insert into auth.users(id) values($1)", [id(n)]);
      await db.query(
        "insert into public.user_profiles(user_id,display_name,phone,classification) values($1,$2,$3,'broker')",
        [id(n), "Test broker " + n, "+9655000000" + n],
      );
    }
    await asCircleUser(db, id(1), (tx) =>
      tx.query("select public.vs_circle_create($1,$2)", [
        id(100),
        "Test circle",
      ]),
    );
    await db.query(
      "insert into viewstate_circle.members(circle_id,user_id,state) values($1,$2,'active')",
      [id(100), id(2)],
    );
    const object = `${id(100)}/${id(1)}/${"a".repeat(64)}.jpg`;
    const args = [id(100), "atomic-source", 0, id(200), facts, object, true];
    await assert.rejects(rpc(1, args), /CIRCLE_COVER_APPROVAL_REQUIRED/);
    assert.equal(
      (await db.query("select * from viewstate_circle.properties")).rows.length,
      0,
      "failed cover rolls back publication",
    );
    await asCircleUser(db, id(1), (tx) =>
      tx.query("insert into storage.objects(bucket_id,name) values($1,$2)", [
        "circle-property-covers",
        object,
      ]),
    );
    const visible = (user: number) =>
      asCircleUser(db, id(user), (tx) =>
        tx.query("select name from storage.objects"),
      );
    assert.equal((await visible(2)).rows.length, 0, "staged bytes private");
    await assert.rejects(rpc(3, args), /CIRCLE_MEMBERSHIP_REQUIRED/);
    const first = await rpc(1, args);
    assert.equal(first.revision, 1);
    assert.equal((await visible(2)).rows.length, 1);
    const before = (
      await db.query(
        "select revision from viewstate_circle.circles where id=$1",
        [id(100)],
      )
    ).rows;
    assert.deepEqual(await rpc(1, args), first);
    assert.deepEqual(
      (
        await db.query(
          "select revision from viewstate_circle.circles where id=$1",
          [id(100)],
        )
      ).rows,
      before,
      "replay does not bump or re-publish",
    );
    await assert.rejects(
      rpc(1, [...args.slice(0, 5), null, false]),
      /CIRCLE_OPERATION_REUSED/,
    );
    await assert.rejects(
      rpc(1, [
        id(100),
        "atomic-source",
        1,
        id(201),
        {
          ...facts,
          activeOffer: {
            ...facts.activeOffer,
            rentalPrice: { amount: 450, currencyCode: "KWD" },
          },
        },
        object.replace("aaaa", "bbbb"),
        true,
      ]),
      /CIRCLE_COVER_APPROVAL_REQUIRED/,
    );
    const current = (
      await db.query<{ revision: number; facts: any }>(
        "select revision,facts from viewstate_circle.properties",
      )
    ).rows[0];
    assert.equal(current.revision, 1);
    assert.equal(current.facts.activeOffer.rentalPrice.amount, 400);
    await rpc(1, [id(100), "atomic-source", 1, id(202), facts, null, false]);
    assert.equal(
      (await visible(2)).rows.length,
      0,
      "explicit facts-only publish removes former cover",
    );
    const privileges = await db.query<{ allowed: boolean }>(
      "select has_function_privilege('anon','public.vs_circle_publish_reviewed(uuid,text,bigint,uuid,jsonb,text,boolean)','execute') allowed",
    );
    assert.equal(privileges.rows[0].allowed, false);
  } finally {
    await db.close();
  }
});
