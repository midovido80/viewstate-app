import { circleRpc, type TrustCircle } from "./circleMatchingApi";
import type { CloudRequest } from "./workspaceCloud";
export type CircleDirectoryMember = {
  user_id: string;
  display_name: string;
  phone: string;
  state: string;
  is_owner: boolean;
  is_manager: boolean;
  starred: boolean;
};
export type CircleDirectory = {
  can_manage: boolean;
  members: CircleDirectoryMember[];
};
export async function setCircleMemberSetting(
  request: CloudRequest,
  circle: TrustCircle,
  actor: string,
  member: string,
  action: "star" | "unstar" | "promote" | "demote",
) {
  if (
    circle.owner_id !== actor ||
    ((action === "promote" || action === "demote") &&
      member === circle.owner_id)
  )
    throw new Error("CIRCLE_OWNER_REQUIRED");
  await circleRpc(request, "vs_circle_member_settings", {
    p_circle: circle.id,
    p_user: member,
    p_action: action,
  });
}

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
