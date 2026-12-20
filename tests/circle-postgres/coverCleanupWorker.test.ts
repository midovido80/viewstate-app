import test from "node:test";
import assert from "node:assert/strict";
import { cleanOrphanCovers } from "../../supabase/functions/circle-match-worker/coverCleanup";
test("orphan bytes are removed via Storage API and failures remain retryable", async () => {
  const object = `99991111-1111-4111-8111-000000000001/99991111-1111-4111-8111-000000000002/${"a".repeat(64)}.jpg`;
  const finishes: Record<string, unknown>[] = [];
  const claim = {
    object_name: object,
    claim_id: "99991111-1111-4111-8111-000000000003",
  };
  const rpc = async <T>(
    name: string,
    body?: Record<string, unknown>,
  ): Promise<T> => {
    if (name === "vs_circle_claim_cover_cleanup") return [claim] as T;
    assert.equal(name, "vs_circle_finish_cover_cleanup");
    finishes.push(body!);
    return undefined as T;
  };
  const request: typeof fetch = async (url, options) => {
    assert.equal(
      String(url),
      "https://test.supabase.co/storage/v1/object/circle-property-covers",
    );
    assert.equal(options?.method, "DELETE");
    assert.deepEqual(JSON.parse(String(options?.body)), { prefixes: [object] });
    return new Response("[]", { status: 200 });
  };
  assert.equal(
    await cleanOrphanCovers(
      rpc,
      "https://test.supabase.co",
      "test-role",
      request,
    ),
    1,
  );
  assert.equal(finishes[0].p_success, true);
  assert.equal(
    await cleanOrphanCovers(
      rpc,
      "https://test.supabase.co",
      "test-role",
      async () => {
        throw Error("offline");
      },
    ),
    0,
  );
  assert.equal(finishes[1].p_success, false);
});
