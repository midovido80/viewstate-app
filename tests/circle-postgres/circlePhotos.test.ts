import test from "node:test";
import assert from "node:assert/strict";
import { circleFixture, asCircleUser } from "./fixture";
const id = (n: number) =>
  `77771111-1111-4111-8111-${String(n).padStart(12, "0")}`;
const circle = id(100),
  source = "photos-source";
const facts = {
  core: {
    id: source,
    propertyType: "apartment",
    locationArea: { id: "salmiya" },
  },
  activeOffer: {
    id: "offer",
    propertyCoreId: source,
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
test("five photos: atomic publication, owner-bound paths, member RLS, idempotence, legacy clients, cleanup and revocation", async () => {
  const db = await circleFixture();
  try {
    for (const n of [1, 2, 3]) {
      await db.query("insert into auth.users(id) values($1)", [id(n)]);
      await db.query(
        "insert into public.user_profiles(user_id,display_name,phone,classification) values($1,'Broker',$2,'broker')",
        [id(n), `+9655000000${n}`],
      );
    }
    await asCircleUser(db, id(1), (tx) =>
      tx.query("select public.vs_circle_create($1,'Photos test')", [circle]),
    );
    await db.query(
      "insert into viewstate_circle.members(circle_id,user_id,state) values($1,$2,'active')",
      [circle, id(2)],
    );
    const photos = Array.from({ length: 5 }, (_, i) => ({
      image: `${circle}/${id(1)}/${String(i + 1).repeat(64)}.jpg`,
      thumbnail: `${circle}/${id(1)}/${String(i + 6).repeat(64)}.jpg`,
    }));
    // the fifth thumbnail uses hexadecimal a.
    photos[4].thumbnail = `${circle}/${id(1)}/${"a".repeat(64)}.jpg`;
    const publish = (list: any, rev = 0, op = id(200), approved = true) =>
      asCircleUser(
        db,
        id(1),
        async (tx) =>
          (
            await tx.query<{ data: any }>(
              "select public.vs_circle_publish_photos($1,$2,$3,$4,$5,$6,$7) data",
              [circle, source, rev, op, facts, list, approved],
            )
          ).rows[0].data,
      );
    const visible = (user: number) =>
      asCircleUser(
        db,
        id(user),
        async (tx) => (await tx.query("select name from storage.objects")).rows,
      );
    await assert.rejects(publish(photos), /UPLOAD_REQUIRED/);
    assert.equal(
      (await db.query("select * from viewstate_circle.properties")).rows.length,
      0,
    );
    for (const p of photos)
      for (const path of [p.image, p.thumbnail])
        await asCircleUser(db, id(1), (tx) =>
          tx.query(
            "insert into storage.objects(bucket_id,name,created_at) values('circle-property-covers',$1,now()-interval '2 days')",
            [path],
          ),
        );
    assert.equal((await visible(2)).length, 0);
    await assert.rejects(publish([...photos, photos[0]]), /APPROVAL/);
    await assert.rejects(publish(photos, 0, id(200), false), /APPROVAL/);
    await assert.rejects(
      publish([{ ...photos[0], image: photos[0].image.replace(id(1), id(2)) }]),
      /INVALID/,
    );
    const first = await publish(photos);
    assert.equal((await visible(2)).length, 10);
    assert.equal((await visible(3)).length, 0);
    const read = (user: number) =>
      asCircleUser(
        db,
        id(user),
        async (tx) =>
          (
            await tx.query<{ data: any }>(
              "select public.vs_circle_get_photos($1,$2) data",
              [circle, first.id],
            )
          ).rows[0].data,
      );
    assert.deepEqual(await read(2), photos);
    await assert.rejects(read(3), /MEMBERSHIP/);
    assert.deepEqual(await publish(photos), first);
    await assert.rejects(publish(photos.slice(0, 1)), /OPERATION_REUSED/);
    assert.deepEqual(
      (await db.query("select * from public.vs_circle_claim_cover_cleanup()"))
        .rows,
      [],
      "gallery references protect every full image and thumbnail",
    );
    await db.query(
      "update viewstate_circle.members set state='revoked' where circle_id=$1 and user_id=$2",
      [circle, id(2)],
    );
    assert.equal((await visible(2)).length, 0);
    await assert.rejects(read(2), /MEMBERSHIP/);
    await db.query(
      "update viewstate_circle.members set state='active' where circle_id=$1 and user_id=$2",
      [circle, id(2)],
    );
    await asCircleUser(db, id(1), (tx) =>
      tx.query(
        "select public.vs_circle_publish_reviewed($1,$2,$3,$4,$5,$6,true)",
        [circle, source, 1, id(201), facts, photos[0].image],
      ),
    );
    assert.equal(
      (await visible(2)).length,
      1,
      "legacy replacement removes old gallery atomically",
    );
    assert.equal((await read(2)).length, 1);
    await publish(photos, 2, id(202));
    await asCircleUser(db, id(1), (tx) =>
      tx.query("select public.vs_circle_publish($1,$2,$3,$4,$5,true)", [
        circle,
        source,
        3,
        id(203),
        facts,
      ]),
    );
    assert.equal((await visible(2)).length, 0);
    assert.deepEqual(await read(2), []);
    await db.query(
      "update viewstate_circle.cover_cleanup set not_before=now()-interval '1 second'",
    );
    assert.equal(
      (await db.query("select * from public.vs_circle_claim_cover_cleanup()"))
        .rows.length,
      10,
    );
    for (const fn of [
      "vs_circle_get_photos(uuid,uuid)",
      "vs_circle_publish_photos(uuid,text,bigint,uuid,jsonb,jsonb,boolean)",
    ])
      assert.equal(
        (
          await db.query<{ allowed: boolean }>(
            "select has_function_privilege('anon',$1,'execute') allowed",
            [`public.${fn}`],
          )
        ).rows[0].allowed,
        false,
      );
  } finally {
    await db.close();
  }
});
