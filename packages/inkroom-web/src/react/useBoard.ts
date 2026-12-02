import { useEffect, useRef, useState } from "react";
import { BoardClient } from "../core/client";
import {
  BoardController,
  type BoardControllerOptions,
  type TextEditRequest,
} from "../core/controller";

export interface UseBoardOptions extends Omit<BoardControllerOptions, "client"> {
  wsUrl?: string;
  onSessionEnded?: (reason?: string) => void;
}

export function useBoard(options: UseBoardOptions = {}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<BoardController | null>(null);
  const [, setTick] = useState(0);
  const [textEdit, setTextEdit] = useState<TextEditRequest | null>(null);

  if (!controllerRef.current) {
    const client = options.wsUrl ? new BoardClient({ url: options.wsUrl }) : undefined;
    controllerRef.current = new BoardController(null, { ...options, client });
  }

  const controller = controllerRef.current;

  useEffect(() => {
    controller.onTextEdit(setTextEdit);
    if (options.onSessionEnded) {
      controller.onSessionEnded(options.onSessionEnded);
    }
    const unsub = controller.subscribe(() => setTick((t) => t + 1));
    return () => {
      unsub();
    };
  }, [controller, options.onSessionEnded]);

  useEffect(() => {
    if (!options.wsUrl || !controller.client) return;
    controller.client.connect();
    return () => {
      controller.client?.disconnect();
    };
  }, [controller, options.wsUrl]);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    return controller.attach(el);
  }, [controller]);

  return {
    canvasRef,
    controller,
    textEdit,
    clearTextEdit: () => setTextEdit(null),
  };
}
