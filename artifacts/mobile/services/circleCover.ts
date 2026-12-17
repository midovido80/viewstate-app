import type { Property } from "@workspace/property-domain";
import { circleRpc, circlePropertyFacts } from "./circleMatchingApi";
import type { CloudRequest } from "./workspaceCloud";
export interface PreparedCircleCover {
  uri: string;
  bytes: ArrayBuffer;
  hash: string;
  attachmentId: string;
  sourceUri: string;
}
const bucket = "circle-property-covers";
export async function publishReviewedCircleProperty(
  request: CloudRequest,
  owner: string,
  circle: string,
  property: Property,
  operation: string,
  cover?: PreparedCircleCover,
) {
  if (!/^[0-9a-f-]{36}$/.test(owner) || !/^[0-9a-f-]{36}$/.test(circle))
    throw Error("CIRCLE_COVER_INVALID");
  const facts = circlePropertyFacts(property);
  if (!facts) throw Error("CIRCLE_LISTING_CHANGED");
  let object: string | null = null;
  if (cover) {
    if (
      !property.attachments?.some(
        (a) =>
          a.id === cover.attachmentId &&
          a.kind === "image" &&
          a.managedUri === cover.sourceUri,
      ) ||
      cover.bytes.byteLength > 2097152 ||
      !/^[a-f0-9]{64}$/.test(cover.hash)
    )
      throw Error("CIRCLE_COVER_INVALID");
    object = `${circle}/${owner}/${cover.hash}.jpg`;
    const uploaded = await request(`/storage/v1/object/${bucket}/${object}`, {
      method: "POST",
      body: cover.bytes,
      contentType: "image/jpeg",
      allowedStatus: [400, 409],
    });
    if (!uploaded.ok) {
      const error = await uploaded.json().catch(() => null);
      // Storage reports an existing immutable object as 400/Duplicate on some
      // versions and 409 on others. Never swallow another validation error.
      if (
        uploaded.status !== 409 &&
        error?.error !== "Duplicate" &&
        error?.code !== "Duplicate"
      )
        throw Error("CIRCLE_COVER_UPLOAD_FAILED");
    }
  }
  const revision = await circleRpc<number>(
    request,
    "vs_circle_my_publication",
    { p_circle: circle, p_source: facts.core.id },
  );
  await circleRpc(request, "vs_circle_publish_reviewed", {
    p_expected: revision,
    p_operation: operation,
    p_facts: facts,
    p_circle: circle,
    p_source: facts.core.id,
    p_object: object,
    p_approved: Boolean(cover),
  });
}
export async function readCircleCover(
  request: CloudRequest,
  circle: string,
  property: string,
): Promise<string | undefined> {
  const path = await circleRpc<string | null>(request, "vs_circle_get_cover", {
    p_circle: circle,
    p_property: property,
  });
  if (!path) return;
  if (!new RegExp(`^${circle}/[0-9a-f-]{36}/[0-9a-f]{64}\\.jpg$`).test(path))
    throw Error("CIRCLE_COVER_INVALID");
  const response = await request(
    `/storage/v1/object/authenticated/${bucket}/${path}`,
  );
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > 2097152) throw Error("CIRCLE_COVER_INVALID");
  let binary = "";
  for (let at = 0; at < bytes.length; at += 8192)
    binary += String.fromCharCode(...bytes.subarray(at, at + 8192));
  return `data:image/jpeg;base64,${btoa(binary)}`;
}
