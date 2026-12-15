import { circleRpc, type TrustCircle } from "./circleMatchingApi";
import type { CloudRequest } from "./workspaceCloud";

export function canRemoveCircleMember(
  circle: TrustCircle,
  actor: string,
  member: string,
) {
  return (
    circle.owner_id === actor && member !== circle.owner_id && member !== actor
  );
}

/** Revokes this membership only. The API has no local-person deletion capability. */
export async function removeCircleMember(
  request: CloudRequest,
  circle: TrustCircle,
  actor: string,
  member: string,
) {
  if (!canRemoveCircleMember(circle, actor, member))
    throw new Error("CIRCLE_OWNER_REQUIRED");
  await circleRpc(request, "vs_circle_member", {
    p_circle: circle.id,
    p_user: member,
    p_action: "revoke",
  });
}
