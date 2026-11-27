const API_URL = import.meta.env.VITE_API_URL || "http://localhost:4000";

export function getTokens() {
  return {
    accessToken: localStorage.getItem("accessToken"),
    refreshToken: localStorage.getItem("refreshToken"),
  };
}

export function setTokens(tokens: { accessToken: string; refreshToken: string }) {
  localStorage.setItem("accessToken", tokens.accessToken);
  localStorage.setItem("refreshToken", tokens.refreshToken);
}

export function clearTokens() {
  localStorage.removeItem("accessToken");
  localStorage.removeItem("refreshToken");
}

async function refresh() {
  const { refreshToken } = getTokens();
  if (!refreshToken) return false;
  const res = await fetch(`${API_URL}/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken }),
  });
  if (!res.ok) return false;
  const json = await res.json();
  if (json.success) { setTokens(json.data); return true; }
  return false;
}

export async function api(path: string, init: RequestInit = {}, retry = true): Promise<any> {
  const { accessToken } = getTokens();
  const headers = new Headers(init.headers || {});
  if (!headers.has("Content-Type") && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
  const res = await fetch(`${API_URL}${path}`, { ...init, headers });
  if (res.status === 401 && retry && await refresh()) return api(path, init, false);
  const json = await res.json().catch(() => ({ success: false, error: "Invalid response" }));
  if (!res.ok || !json.success) throw new Error(json.error || "Request failed");
  return json.data;
}

export function sseUrl(projectId: string) {
  const { accessToken } = getTokens();
  return `${API_URL}/events/stream?projectId=${encodeURIComponent(projectId)}&accessToken=${encodeURIComponent(accessToken || "")}`;
}

export function assetUrl(path: string) {
  if (/^https?:/.test(path)) return path;
  return `${API_URL}${path.startsWith("/") ? "" : "/"}${path}`;
}

export { API_URL };
