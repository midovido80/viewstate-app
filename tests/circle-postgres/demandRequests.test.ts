import test from "node:test";
import assert from "node:assert/strict";
import { circleFixture, asCircleUser } from "./fixture.ts";
import {
  EMPTY_DEMAND_FORM,
  buildDemandFacts,
  kindsFor,
  questionsFor,
} from "../../lib/demand/src/index.ts";

const id = (n: number) =>
  `9999aaaa-1111-4111-8111-${String(n).padStart(12, "0")}`;
const secret = (character: string) => character.repeat(64);
type Db = Awaited<ReturnType<typeof circleFixture>>;
const call = async (
  tx: Pick<Db, "query">,
  name: string,
  args: readonly unknown[],
) => {
  const slots = args.map((_, index) => "$" + (index + 1)).join(",");
  const result = await tx.query<{ data: any }>(
    "select public." + name + "(" + slots + ") data",
    [...args],
  );
  return result.rows[0].data;
};
/** A customer has no account: PostgREST runs these calls as anon. */
const customer = (db: Db, name: string, args: readonly unknown[], ip = "") =>
  db.transaction(async (tx) => {
    if (ip)
      await tx.query("select set_config('request.headers',$1,true)", [
        JSON.stringify({ "cf-connecting-ip": ip }),
      ]);
    await tx.exec("set local role anon");
    return call(tx as never, name, args);
  });
const operator = (
  db: Db,
  user: number,
  name: string,
  args: readonly unknown[] = [],
) => asCircleUser(db, id(user), (tx) => call(tx, name, args));

const facts = buildDemandFacts({
  ...EMPTY_DEMAND_FORM,
  purpose: "rent",
  kind: "apartment",
  areaIds: ["salmiya"],
  budgetTo: "450",
  bedrooms: 2,
  occupancy: "women",
});
const submission = (n: number, phone = "+96550000001", key = secret("a")) => [
  id(n),
  key,
  "سارة",
  phone,
  facts,
  "قريب من المدرسة",
];
const offer = {
  propertyType: "apartment",
  transaction: "rent",
  areaId: "salmiya",
  priceAmount: 420,
  rentalPeriodId: "monthly",
  bedrooms: 2,
};

async function setup() {
  const db = await circleFixture();
  for (const n of [1, 2, 3])
    await db.query("insert into auth.users(id) values($1)", [id(n)]);
  await db.query(
    "insert into viewstate_demand.operators(user_id) values($1),($2)",
    [id(1), id(2)],
  );
  return db;
}

test("a request reaches the team and the answer returns to that customer only", async () => {
  const db = await setup();
  try {
    const sent = await customer(db, "vs_demand_submit", submission(10));
    assert.equal(sent.state, "new");
    // Retrying a send whose answer was lost keeps one request, with the latest text.
    const corrected = submission(10);
    corrected[5] = "نص قديم";
    await customer(db, "vs_demand_submit", corrected);
    await customer(db, "vs_demand_submit", submission(10));
    const inbox = await operator(db, 1, "vs_demand_inbox");
    assert.equal(inbox.length, 1);
    assert.deepEqual(inbox[0].facts, facts);
    assert.equal(inbox[0].phone, "+96550000001");
    assert.equal(inbox[0].note, "قريب من المدرسة");
    assert.deepEqual(await operator(db, 1, "vs_demand_access"), {
      operator: true,
      waiting: 1,
    });

    const reply = [id(10), id(50), "وجدنا لك شقة", offer];
    await assert.rejects(
      operator(db, 1, "vs_demand_reply", reply),
      /DEMAND_CLAIM_REQUIRED/,
    );
    const claimed = await operator(db, 1, "vs_demand_claim", [id(10)]);
    assert.equal(claimed.state, "reviewing");
    const late = submission(10);
    late[2] = "اسم آخر";
    await customer(db, "vs_demand_submit", late);
    const unchanged = await operator(db, 1, "vs_demand_inbox");
    assert.equal(unchanged[0].customer_name, "سارة");
    await assert.rejects(
      operator(db, 2, "vs_demand_claim", [id(10)]),
      /DEMAND_ALREADY_CLAIMED/,
    );
    await assert.rejects(
      operator(db, 1, "vs_demand_reply", [
        id(10),
        id(50),
        "x",
        { ...offer, ownerPhone: "99999999" },
      ]),
      /DEMAND_INVALID/,
    );
    await operator(db, 1, "vs_demand_reply", reply);
    await operator(db, 1, "vs_demand_reply", reply);

    const seen = await customer(db, "vs_demand_status", [id(10), secret("a")]);
    assert.equal(seen.state, "offered");
    assert.equal(seen.replies.length, 1);
    assert.deepEqual(seen.replies[0].offer, offer);
    assert.deepEqual(Object.keys(seen).sort(), [
      "created_at",
      "id",
      "replies",
      "state",
      "updated_at",
    ]);
    await assert.rejects(
      customer(db, "vs_demand_status", [id(10), secret("b")]),
      /DEMAND_NOT_FOUND/,
    );

    const respond = (value: string) =>
      customer(db, "vs_demand_respond", [id(10), secret("a"), id(50), value]);
    assert.equal((await respond("declined")).state, "reviewing");
    assert.equal((await respond("interested")).state, "interested");
    const closed = await operator(db, 1, "vs_demand_close", [id(10)]);
    assert.equal(closed.state, "closed");
    await assert.rejects(respond("declined"), /DEMAND_FINISHED/);
  } finally {
    await db.close();
  }
});

test("only approved team accounts read requests, and nobody reaches the tables directly", async () => {
  const db = await setup();
  try {
    await customer(db, "vs_demand_submit", submission(10));
    assert.deepEqual(await operator(db, 3, "vs_demand_access"), {
      operator: false,
      waiting: 0,
    });
    const guarded: [string, unknown[]][] = [
      ["vs_demand_inbox", []],
      ["vs_demand_claim", [id(10)]],
      ["vs_demand_close", [id(10)]],
      ["vs_demand_reply", [id(10), id(50), "x", null]],
    ];
    for (const [name, args] of guarded) {
      await assert.rejects(
        operator(db, 3, name, args),
        /DEMAND_OPERATOR_REQUIRED/,
      );
      await assert.rejects(customer(db, name, args), /permission denied/);
    }
    for (const role of ["anon", "authenticated"])
      await assert.rejects(
        db.transaction(async (tx) => {
          await tx.exec("set local role " + role);
          await tx.query("select * from viewstate_demand.requests");
        }),
        /permission denied/,
      );
    await assert.rejects(
      asCircleUser(db, id(3), (tx) =>
        tx.query("insert into viewstate_demand.operators values($1)", [id(3)]),
      ),
      /permission denied/,
    );
  } finally {
    await db.close();
  }
});

test("malformed, repeated and cancelled requests are refused", async () => {
  const db = await setup();
  try {
    const bad = (index: number, value: unknown) =>
      submission(10).map((item, i) => (i === index ? value : item));
    for (const args of [
      bad(1, "short"),
      bad(2, " "),
      bad(3, "50000001"),
      bad(4, { ...facts, seekerId: "x" }),
      bad(4, { ...facts, purpose: "other" }),
      bad(5, "x".repeat(501)),
    ])
      await assert.rejects(
        customer(db, "vs_demand_submit", args),
        /DEMAND_INVALID/,
      );
    for (let n = 20; n < 25; n++)
      await customer(db, "vs_demand_submit", submission(n));
    await assert.rejects(
      customer(db, "vs_demand_submit", submission(25)),
      /DEMAND_LIMIT/,
    );
    await customer(db, "vs_demand_submit", submission(20));
    await assert.rejects(
      customer(
        db,
        "vs_demand_submit",
        submission(20, "+96550000001", secret("b")),
      ),
      /DEMAND_INVALID/,
    );
    const ip = "203.0.113.9";
    for (let n = 30; n < 40; n++)
      await customer(
        db,
        "vs_demand_submit",
        submission(n, "+965500001" + n),
        ip,
      );
    await assert.rejects(
      customer(db, "vs_demand_submit", submission(40, "+96550000199"), ip),
      /DEMAND_LIMIT/,
    );
    const cancelled = await customer(db, "vs_demand_cancel", [
      id(20),
      secret("a"),
    ]);
    assert.equal(cancelled.state, "cancelled");
    await assert.rejects(
      operator(db, 1, "vs_demand_claim", [id(20)]),
      /DEMAND_FINISHED/,
    );
  } finally {
    await db.close();
  }
});

test("every form the customer can fill in is accepted by the server", async () => {
  const db = await setup();
  try {
    for (const purpose of ["rent", "buy"] as const)
      for (const kind of kindsFor(purpose)) {
        const value = buildDemandFacts({
          ...EMPTY_DEMAND_FORM,
          purpose,
          kind,
          allKuwait: kind === "shop",
          areaIds: kind === "shop" ? [] : ["salmiya", "hawalli"],
          openBudget: kind === "villa",
          budgetTo: "350000",
          minimumArea: "100",
          bedrooms: 3,
          bathrooms: 2,
          occupancy: "company_staff",
          furnishing: "furnished",
          activity: "clinic",
          extras: questionsFor(kind, purpose).extras,
        });
        const { rows } = await db.query<{ ok: boolean }>(
          "select viewstate_circle.valid_request_facts($1::jsonb) ok",
          [JSON.stringify(value)],
        );
        assert.equal(rows[0].ok, true, purpose + " " + kind);
      }
  } finally {
    await db.close();
  }
});
