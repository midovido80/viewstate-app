import test from "node:test";
import assert from "node:assert/strict";
import { circleFixture, asCircleUser } from "./fixture.ts";
const id = (n: number) =>
  `88881111-1111-4111-8111-${String(n).padStart(12, "0")}`;
test("directory is circle-bound, real profile phone is used, and delegated managers can invite/review but cannot change roles or remove members", async () => {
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
    for (let n = 1; n <= 5; n++) {
      await db.query("insert into auth.users(id) values($1)", [id(n)]);
      await db.query(
        "insert into public.user_profiles(user_id,display_name,phone,classification) values($1,$2,$3,'broker')",
        [id(n), `Member ${n}`, `+9655000000${n}`],
      );
    }
    await rpc(1, "vs_circle_create", [id(100), "A"]);
    await rpc(4, "vs_circle_create", [id(101), "B"]);
    await db.query(
      "insert into viewstate_circle.members(circle_id,user_id,state) values($1,$2,'active'),($1,$3,'active')",
      [id(100), id(2), id(3)],
    );
    const directory = await rpc(2, "vs_circle_directory", [id(100)]);
    assert.equal(directory.can_manage, false);
    assert.equal(directory.members.length, 3);
    assert.equal(
      directory.members.find((m: any) => m.user_id === id(2)).phone,
      "+96550000002",
    );
    assert.ok(!directory.members.some((m: any) => m.user_id === id(4)));
    await assert.rejects(rpc(4, "vs_circle_directory", [id(100)]));
    assert.equal(
      (
        await db.query<{ allowed: boolean }>(
          "select has_function_privilege('anon','public.vs_circle_directory(uuid)','execute') allowed",
        )
      ).rows[0].allowed,
      false,
    );
    await assert.rejects(
      rpc(2, "vs_circle_member_settings", [id(100), id(3), "promote"]),
      /CIRCLE_OWNER_REQUIRED/,
    );
    await rpc(1, "vs_circle_member_settings", [id(100), id(2), "star"]);
    await rpc(1, "vs_circle_member_settings", [id(100), id(2), "promote"]);
    assert.equal(
      (await rpc(2, "vs_circle_directory", [id(100)])).can_manage,
      true,
    );
    assert.equal(
      (await rpc(1, "vs_circle_directory", [id(100)])).members.find(
        (m: any) => m.user_id === id(2),
      ).starred,
      true,
    );
    await rpc(2, "vs_circle_invite_link", [id(100), "a".repeat(64)]);
    assert.ok(await rpc(3, "vs_circle_invite_preview", ["a".repeat(64)]));
    await assert.rejects(
      rpc(2, "vs_circle_member", [id(100), id(3), "revoke"]),
      /CIRCLE_OWNER_REQUIRED/,
    );
    await assert.rejects(
      rpc(2, "vs_circle_member_settings", [id(100), id(3), "promote"]),
      /CIRCLE_OWNER_REQUIRED/,
    );
    // A real pending Google identity is approved by the manager, through the existing audited review flow.
    await db.query(
      "update auth.users set email='member5@example.com',email_confirmed_at=now(),raw_app_meta_data='{\"providers\":[\"google\"]}' where id=$1",
      [id(5)],
    );
    await db.query(
      'insert into auth.identities(user_id,provider,identity_data) values($1,\'google\',\'{"email":"member5@example.com","email_verified":true}\')',
      [id(5)],
    );
    await rpc(2, "vs_circle_invite_phone", [id(100), "+96550000005"]);
    await rpc(5, "vs_circle_request_join", [id(100)]);
    const [review] = await rpc(2, "vs_circle_join_reviews", [id(100)]);
    assert.ok(review);
    await rpc(2, "vs_circle_review_join", [id(100), review.id, true]);
    assert.ok(
      (await rpc(5, "vs_circle_directory", [id(100)])).members.some(
        (m: any) => m.user_id === id(5),
      ),
    );
    await rpc(1, "vs_circle_member_settings", [id(100), id(2), "demote"]);
    await assert.rejects(
      rpc(2, "vs_circle_invite_link", [id(100), "b".repeat(64)]),
      /CIRCLE_OWNER_REQUIRED/,
    );
    assert.equal(
      await rpc(3, "vs_circle_invite_preview", ["a".repeat(64)]),
      null,
    );
    await rpc(1, "vs_circle_member", [id(100), id(2), "revoke"]);
    assert.equal(
      (
        await db.query<{ n: number }>(
          "select count(*)::int n from public.user_profiles where user_id=$1",
          [id(2)],
        )
      ).rows[0].n,
      1,
    );
    await assert.rejects(rpc(2, "vs_circle_directory", [id(100)]));
  } finally {
    await db.close();
  }
});
