import test from "node:test";
import assert from "node:assert/strict";
import { circleFixture, asCircleUser } from "./fixture";

test("Android and iOS update delivery is isolated, idempotent and owner scoped", async () => {
  const db = await circleFixture();
  try {
    const owner = "11111111-1111-4111-8111-111111111111";
    const other = "22222222-2222-4222-8222-222222222222";
    await db.query("insert into auth.users(id) values($1),($2)", [
      owner,
      other,
    ]);
    for (const token of [
      "ExpoPushToken[android123]",
      "ExpoPushToken[ios123456]",
    ]) {
      await db.query(
        "insert into viewstate_circle.push_devices(token,user_id) values($1,$2)",
        [token, owner],
      );
    }
    const register = (
      who: string,
      token: string,
      channel: string,
      runtime: string,
    ) =>
      asCircleUser(db, who, (tx) =>
        tx.query("select public.vs_circle_update_device($1,$2,$3)", [
          token,
          channel,
          runtime,
        ]),
      );
    await register(
      owner,
      "ExpoPushToken[android123]",
      "viewstate-next-pilot",
      "viewstate-next-android-1",
    );
    await register(
      owner,
      "ExpoPushToken[ios123456]",
      "viewstate-ios-pilot",
      "viewstate-next-ios-1",
    );
    await register(
      other,
      "ExpoPushToken[ios123456]",
      "viewstate-next-pilot",
      "viewstate-next-android-1",
    );
    await register(
      owner,
      "ExpoPushToken[ios123456]",
      "viewstate-next-pilot",
      "viewstate-next-ios-1",
    );
    const announce = async (group: string, channel: string, runtime: string) =>
      (
        await db.query<{ count: number }>(
          "select public.vs_circle_announce_update($1,$2,$3) as count",
          [group, channel, runtime],
        )
      ).rows[0].count;
    const group = "33333333-3333-4333-8333-333333333333";
    assert.equal(
      await announce(group, "viewstate-ios-pilot", "viewstate-next-ios-1"),
      1,
    );
    assert.equal(
      await announce(group, "viewstate-ios-pilot", "viewstate-next-ios-1"),
      0,
    );
    assert.deepEqual(
      (
        await db.query(
          "select token from viewstate_circle.notification_delivery",
        )
      ).rows,
      [{ token: "ExpoPushToken[ios123456]" }],
    );
    assert.equal(
      await announce(
        "44444444-4444-4444-8444-444444444444",
        "viewstate-next-pilot",
        "viewstate-next-android-1",
      ),
      1,
    );
    await assert.rejects(
      announce(
        "55555555-5555-4555-8555-555555555555",
        "viewstate-next-pilot",
        "viewstate-next-ios-1",
      ),
      /PILOT_UPDATE_INVALID/,
    );
  } finally {
    await db.close();
  }
});
