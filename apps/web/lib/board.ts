import { buildBoardWsUrl, type LessonCue } from "inkroom";
import { getApiBase, getApiV1 } from "./api";

export type { LessonCue };

export interface BoardRoomInfo {
  room_id: string;
  elements_count: number;
  pad_count: number;
  studio_count: number;
  viewer_count: number;
}

export async function createBoardRoom(): Promise<BoardRoomInfo> {
  const res = await fetch(`${getApiV1()}/board/rooms`, { method: "POST" });
  if (!res.ok) throw new Error(`Failed to create board room (${res.status})`);
  return (await res.json()) as BoardRoomInfo;
}

export function getBoardWsUrl(
  roomId: string,
  role: "pad" | "studio" | "viewer" | "editor",
  token?: string
): string {
  return buildBoardWsUrl(
    getApiBase(),
    roomId,
    role,
    token ? { token } : undefined
  );
}
