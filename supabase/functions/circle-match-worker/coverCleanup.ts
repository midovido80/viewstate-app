type Claim = { object_name: string; claim_id: string };
/** Runs only behind the existing authenticated operator worker. No client path input. */
export async function cleanOrphanCovers(
  rpc: <T>(name: string, body?: Record<string, unknown>) => Promise<T>,
  url: string,
  key: string,
  request: typeof fetch = fetch,
): Promise<number> {
  const claims = await rpc<Claim[]>("vs_circle_claim_cover_cleanup");
  if (!Array.isArray(claims)) throw Error("COVER_CLEANUP_INVALID_CLAIMS");
  let removed = 0;
  await Promise.allSettled(
    claims.slice(0, 10).map(async (claim) => {
      if (
        !/^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f]{64}\.jpg$/.test(
          claim.object_name,
        ) ||
        !/^[0-9a-f-]{36}$/.test(claim.claim_id)
      )
        return;
      let success = false;
      try {
        const response = await request(
          `${url}/storage/v1/object/circle-property-covers`,
          {
            method: "DELETE",
            redirect: "error",
            signal: AbortSignal.timeout(8000),
            headers: {
              apikey: key,
              Authorization: `Bearer ${key}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ prefixes: [claim.object_name] }),
          },
        );
        success = response.ok;
        await response.body?.cancel();
      } catch {
        /* Queue retains the object for retry; never pretend removal succeeded. */
      }
      await rpc("vs_circle_finish_cover_cleanup", {
        p_object: claim.object_name,
        p_claim: claim.claim_id,
        p_success: success,
      });
      if (success) removed++;
    }),
  );
  return removed;
}
