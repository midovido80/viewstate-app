import test from "node:test";
import assert from "node:assert/strict";
import { circleFixture, asCircleUser } from "./fixture";
const id = (n: number) =>
  `99991111-1111-4111-8111-${String(n).padStart(12, "0")}`;
test("cover collection respects shared references, grace period, claims and withdrawal", async () => {
  const db = await circleFixture();
  try {
    await db.query("insert into auth.users(id) values($1)", [id(1)]);
    await db.query(
      "insert into public.user_profiles(user_id,display_name,phone,classification) values($1,'Broker','+96550000001','broker')",
      [id(1)],
    );
    await asCircleUser(db, id(1), (tx) =>
      tx.query("select public.vs_circle_create($1,'Trusted')", [id(100)]),
    );
    for (const [n, source] of [
      [200, "one"],
      [201, "two"],
    ] as const) {
      await db.query(
        "insert into viewstate_circle.properties(id,circle_id,publisher_id,source_key,revision,state,facts,last_operation,operation_hash) values($1,$2,$3,$4,1,'published','{}',$5,'hash')",
        [id(n), id(100), id(1), source, id(n + 100)],
      );
    }
    const object = `${id(100)}/${id(1)}/${"a".repeat(64)}.jpg`;
    await db.query(
      "insert into storage.objects(bucket_id,name,created_at) values('circle-property-covers',$1,now()-interval '2 days')",
      [object],
    );
    const set = (source: string, name: string | null) =>
      asCircleUser(db, id(1), (tx) =>
        tx.query("select public.vs_circle_set_cover($1,$2,$3,true)", [
          id(100),
          source,
          name,
        ]),
      );
    const claim = async () =>
      (
        await db.query<{ object_name: string; claim_id: string }>(
          "select * from public.vs_circle_claim_cover_cleanup()",
        )
      ).rows;
    await set("one", object);
    await set("two", object);
    await set("one", null);
    await db.exec(
      "update viewstate_circle.cover_cleanup set not_before=now()-interval '1 second'",
    );
    assert.deepEqual(
      await claim(),
      [],
      "other live reference protects identical image",
    );
    await set("two", null);
    assert.deepEqual(
      await claim(),
      [],
      "recent unlink has a full-day grace even for old bytes",
    );
    await db.exec(
      "update viewstate_circle.cover_cleanup set not_before=now()-interval '1 second'",
    );
    const [job] = await claim();
    assert.equal(job.object_name, object);
    await assert.rejects(set("one", object), /CIRCLE_COVER_CLEANUP_RETRY/);
    assert.equal(
      (await db.query("select * from storage.objects where name=$1", [object]))
        .rows.length,
      1,
      "SQL only claims; never erases storage metadata",
    );
    await db.query(
      "select public.vs_circle_finish_cover_cleanup($1,$2,false)",
      [object, job.claim_id],
    );
    await set("one", object); // Failed storage deletion may be cancelled safely by reattachment.
    assert.deepEqual(
      (await db.query("select * from viewstate_circle.cover_cleanup")).rows,
      [],
    );
    await db.query(
      "update viewstate_circle.properties set state='withdrawn' where id=$1",
      [id(200)],
    );
    assert.deepEqual(
      (await db.query("select * from viewstate_circle.property_covers")).rows,
      [],
    );
    assert.equal(
      (await db.query("select * from viewstate_circle.cover_cleanup")).rows
        .length,
      1,
    );
    const staged = `${id(100)}/${id(1)}/${"b".repeat(64)}.jpg`;
    await db.query(
      "insert into storage.objects(bucket_id,name,created_at) values('circle-property-covers',$1,now()-interval '2 days')",
      [staged],
    );
    assert.equal(
      (await claim())[0].object_name,
      staged,
      "abandoned uploads are discovered",
    );
    for (const role of ["anon", "authenticated"]) {
      const r = await db.query<{ allowed: boolean }>(
        "select has_function_privilege($1,'public.vs_circle_claim_cover_cleanup()','execute') allowed",
        [role],
      );
      assert.equal(r.rows[0].allowed, false);
    }
  } finally {
    await db.close();
  }
});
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
