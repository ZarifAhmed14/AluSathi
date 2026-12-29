export function clearPlannerSession(owner) {
  try {
    const key = "alusathi-planner-session";
    if (!owner || sessionStorage.getItem(key) !== owner)
      sessionStorage.removeItem("alusathi-transport-session-v2");
    if (owner) sessionStorage.setItem(key, owner);
    else sessionStorage.removeItem(key);
  } catch {
    /* Private browsing */
  }
}
