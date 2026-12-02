export function buildBoardWsUrl(
  apiBase: string,
  roomId: string,
  role: string,
  extraParams?: Record<string, string | undefined>,
  pathPrefix = "/api/v1/board"
): string {
  const wsBase = apiBase
    .replace(/\/$/, "")
    .replace(/^http:/i, "ws:")
    .replace(/^https:/i, "wss:");
  const cleanRoom = encodeURIComponent(roomId.trim().toUpperCase() || "DEFAULT");
  const params = new URLSearchParams();
  params.set("role", role);
  if (extraParams) {
    for (const [k, v] of Object.entries(extraParams)) {
      if (v !== undefined && v !== "") params.set(k, v);
    }
  }
  return `${wsBase}${pathPrefix}/ws/${cleanRoom}?${params.toString()}`;
}
