const LEGACY_KEY = "smart_classroom_auth";
const ACTIVE_ROLE_KEY = "smart_classroom_active_role";

function keyForRole(role) {
  return `smart_classroom_auth_${role}`;
}

function roleFromPath() {
  if (window.location.pathname.startsWith("/student")) return "student";
  if (window.location.pathname.startsWith("/faculty")) return "faculty";
  return null;
}

function parseAuth(value) {
  try {
    return JSON.parse(value || "null");
  } catch {
    return null;
  }
}

export function saveAuth(data) {
  const role = data?.role;
  if (!role) return;

  sessionStorage.setItem(keyForRole(role), JSON.stringify(data));
  sessionStorage.setItem(ACTIVE_ROLE_KEY, role);
  localStorage.removeItem(LEGACY_KEY);
}

export function getAuth(role = null) {
  const targetRole = role || roleFromPath() || sessionStorage.getItem(ACTIVE_ROLE_KEY);

  if (targetRole) {
    const current = parseAuth(sessionStorage.getItem(keyForRole(targetRole)));
    if (current?.role === targetRole) return current;
  }

  // Migrate an existing login from the earlier single-key localStorage setup.
  const legacy = parseAuth(localStorage.getItem(LEGACY_KEY));
  if (legacy?.role) {
    sessionStorage.setItem(keyForRole(legacy.role), JSON.stringify(legacy));
    sessionStorage.setItem(ACTIVE_ROLE_KEY, legacy.role);
    localStorage.removeItem(LEGACY_KEY);
    if (!targetRole || legacy.role === targetRole) return legacy;
  }

  return null;
}

export function clearAuth(role = null) {
  const targetRole = role || roleFromPath() || sessionStorage.getItem(ACTIVE_ROLE_KEY);
  if (targetRole) {
    sessionStorage.removeItem(keyForRole(targetRole));
    if (sessionStorage.getItem(ACTIVE_ROLE_KEY) === targetRole) {
      sessionStorage.removeItem(ACTIVE_ROLE_KEY);
    }
  } else {
    sessionStorage.removeItem(keyForRole("student"));
    sessionStorage.removeItem(keyForRole("faculty"));
    sessionStorage.removeItem(ACTIVE_ROLE_KEY);
  }
}

export function authToken(role = null) {
  return getAuth(role)?.token || null;
}

export function authHeaders(role = null) {
  const t = authToken(role);
  return t ? { Authorization: `Bearer ${t}` } : {};
}

export function jsonHeaders(role = null) {
  return { "Content-Type": "application/json", ...authHeaders(role) };
}
