// Both the detail response and the POST route use this decision.
export function canSendTask(mode, nbi, role, profile) {
  return mode === "production" && Boolean(nbi) &&
    (role === "admin" || (role === "viewer" && profile === "redes"));
}
