import React, { useEffect, useRef, useState } from "react";
import type { ThemeId, ToolId } from "../core/controller";
import type { BoardElement } from "../core/protocol";
import type { BackgroundStyle } from "../core/render/background";
import type { StencilDef } from "../core/render/stencils";
import { ConnectionBadge } from "./ConnectionBadge";
import { StencilPicker } from "./StencilPicker";
import { StylePanel } from "./StylePanel";
import { TextEditorOverlay } from "./TextEditorOverlay";
import { Toolbar } from "./Toolbar";
import { ZoomControls } from "./ZoomControls";
import { useBoard } from "./useBoard";

export interface WhiteboardProps {
  wsUrl?: string;
  role?: "editor" | "viewer" | "pad" | "studio";
  tools?: "all" | ToolId[];
  stencils?: "system-design" | false | StencilDef[];
  background?: BackgroundStyle;
  theme?: ThemeId;
  toolbarPosition?: "top" | "bottom" | "left";
  toolbarMode?: "bar" | "drawer";
  initialScene?: BoardElement[];
  onChange?: (elements: BoardElement[]) => void;
  onSessionEnded?: (reason?: string) => void;
  headerStart?: React.ReactNode;
  headerEnd?: React.ReactNode;
  className?: string;
}

export function Whiteboard({
  wsUrl,
  role = "editor",
  tools = "all",
  stencils = "system-design",
  background = "dots",
  theme = "light",
  toolbarPosition = "top",
  toolbarMode = "bar",
  initialScene,
  onChange,
  onSessionEnded,
  headerStart,
  headerEnd,
  className = "",
}: WhiteboardProps) {
  const readOnly = role === "viewer";
  const [stencilsOpen, setStencilsOpen] = useState(false);
  const [styleOpen, setStyleOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const { canvasRef, controller, textEdit, clearTextEdit } = useBoard({
    wsUrl,
    background,
    theme,
    readOnly,
    followViewport: readOnly || role === "studio",
    canDriveViewport: !readOnly,
    initialElements: initialScene,
    onSessionEnded,
  });

  useEffect(() => {
    controller.setBackground(background);
  }, [controller, background]);

  useEffect(() => {
    controller.setTheme(theme);
  }, [controller, theme]);

  useEffect(() => {
    if (onChange) controller.onChange(onChange);
  }, [controller, onChange]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;

      if (e.code === "Space") {
        controller.setSpacePanning(true);
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) controller.redo();
        else controller.undo();
        return;
      }
      if (mod && e.key.toLowerCase() === "d") {
        e.preventDefault();
        controller.duplicateSelected();
        return;
      }
      if (mod && e.key.toLowerCase() === "c") {
        controller.copySelected();
        return;
      }
      if (mod && e.key.toLowerCase() === "v") {
        controller.pasteClipboard();
        return;
      }
      if (mod && (e.key === "=" || e.key === "+")) {
        e.preventDefault();
        controller.zoomBy(1.25);
        return;
      }
      if (mod && e.key === "-") {
        e.preventDefault();
        controller.zoomBy(1 / 1.25);
        return;
      }
      if (mod && e.key === "0") {
        e.preventDefault();
        controller.zoomTo(1);
        return;
      }
      if (e.shiftKey && e.key === "!") {
        e.preventDefault();
        controller.zoomToFit();
        return;
      }
      if (e.key === "Backspace" || e.key === "Delete") {
        controller.deleteSelected();
        return;
      }
      if (readOnly) return;

      const map: Record<string, ToolId> = {
        v: "select",
        h: "hand",
        p: "pen",
        i: "highlighter",
        e: "eraser",
        l: "line",
        a: "arrow",
        r: "rect",
        o: "ellipse",
        d: "diamond",
        t: "text",
        n: "sticky",
        k: "laser",
      };
      const lower = e.key.toLowerCase();
      if (lower === "s" && stencils !== false) {
        controller.setTool("stencil");
        setStencilsOpen((o) => !o);
      } else if (map[lower]) {
        controller.setTool(map[lower]);
        setStencilsOpen(false);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") controller.setSpacePanning(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [controller, readOnly, stencils]);

  const canvasCssW = rootRef.current?.clientWidth || 1280;

  return (
    <div
      ref={rootRef}
      className={`gb-root ${className}`}
      data-gb-theme={theme}
    >
      <canvas
        ref={canvasRef}
        className="gb-canvas"
        style={{
          cursor:
            readOnly || controller.tool === "hand"
              ? "grab"
              : controller.tool === "select"
                ? "default"
                : "crosshair",
        }}
      />

      <div className="gb-top-left-hud">
        {headerStart}
        {wsUrl && <ConnectionBadge connected={controller.connected} />}
      </div>

      <div className="gb-top-right-hud">{headerEnd}</div>

      {!readOnly && (
        <Toolbar
          controller={controller}
          tools={tools}
          position={toolbarPosition}
          mode={toolbarMode}
          stencilsOpen={stencilsOpen}
          onToggleStencils={() => setStencilsOpen((o) => !o)}
          styleOpen={styleOpen}
          onToggleStyle={() => setStyleOpen((o) => !o)}
        />
      )}

      {!readOnly && styleOpen && (
        <div
          className={
            toolbarPosition === "bottom"
              ? "gb-style-panel-wrap--bottom"
              : undefined
          }
        >
          <StylePanel
            controller={controller}
            position={toolbarPosition === "bottom" ? "bottom" : "top"}
          />
        </div>
      )}

      {!readOnly && stencils !== false && stencilsOpen && (
        <StencilPicker
          controller={controller}
          position={toolbarPosition === "bottom" ? "bottom" : "top"}
          stencils={Array.isArray(stencils) ? stencils : undefined}
          onPicked={() => setStencilsOpen(false)}
        />
      )}

      {textEdit && (
        <TextEditorOverlay
          controller={controller}
          request={textEdit}
          canvasWidthPx={canvasCssW}
          onClose={clearTextEdit}
        />
      )}

      <ZoomControls controller={controller} />
    </div>
  );
}
