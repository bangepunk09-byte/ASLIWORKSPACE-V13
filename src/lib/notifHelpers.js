/**
 * Lightweight notification classification helpers (kept dependency-free so AppContext
 * does not pull TopNotificationPopup, common.jsx, or date-fns into the initial boot chunk).
 */
export function hasTopNotifQuickAction(notif) {
  if (!notif) return false;
  const {
    type,
    access_request,
    conversation_id,
    task_id,
    group_id,
    requester_id,
    archive_request_id,
    post_id,
    link,
  } = notif;
  const isAccessReq = type === "access_request" || type === "access_request_card" || !!access_request;
  const isGroupJoinReq = type === "group_join_request" && Boolean(group_id && requester_id);
  const isGroupInvite = type === "group_invitation" && Boolean(group_id);
  const isArchiveDeleteReq = type === "archive_month_delete" && Boolean(archive_request_id);
  const isMessage = type === "message" || type === "dm" || !!conversation_id;
  const isProfileVerify = type === "profile_verify" || type === "profile_verified";
  const isBerandaPost =
    type === "post_new" ||
    type === "post_mention" ||
    type === "post_reply" ||
    type === "announcement" ||
    Boolean(post_id) ||
    (typeof link === "string" && link.startsWith("/beranda"));
  return Boolean(
    isAccessReq ||
      isGroupJoinReq ||
      isGroupInvite ||
      isArchiveDeleteReq ||
      isMessage ||
      task_id ||
      isProfileVerify ||
      isBerandaPost
  );
}
