import React from "react";
import type { BoardController, ToolId } from "../core/controller";
import {
  ArrowIcon,
  DiamondIcon,
  EllipseIcon,
  EraserIcon,
  HandIcon,
  HighlighterIcon,
  LaserIcon,
  LineIcon,
  PenIcon,
  RectIcon,
  RedoIcon,
  SelectIcon,
  StencilIcon,
  StickyIcon,
  TextIcon,
  TrashIcon,
  UndoIcon,
} from "./icons";

export interface ToolItem {
  id: ToolId;
  label: string;
  shortcut: string;
  icon: React.ReactNode;
}

const ALL_TOOLS: ToolItem[] = [
  { id: "select", label: "Select", shortcut: "V", icon: <SelectIcon /> },
  { id: "hand", label: "Pan", shortcut: "H", icon: <HandIcon /> },
  { id: "pen", label: "Pen", shortcut: "P", icon: <PenIcon /> },
  { id: "highlighter", label: "Highlighter", shortcut: "I", icon: <HighlighterIcon /> },
  { id: "eraser", label: "Eraser", shortcut: "E", icon: <EraserIcon /> },
  { id: "line", label: "Line", shortcut: "L", icon: <LineIcon /> },
  { id: "arrow", label: "Arrow", shortcut: "A", icon: <ArrowIcon /> },
  { id: "rect", label: "Rectangle", shortcut: "R", icon: <RectIcon /> },
  { id: "ellipse", label: "Ellipse", shortcut: "O", icon: <EllipseIcon /> },
  { id: "diamond", label: "Diamond", shortcut: "D", icon: <DiamondIcon /> },
  { id: "text", label: "Text", shortcut: "T", icon: <TextIcon /> },
  { id: "sticky", label: "Sticky Note", shortcut: "N", icon: <StickyIcon /> },
  { id: "stencil", label: "System Stencils", shortcut: "S", icon: <StencilIcon /> },
  { id: "laser", label: "Laser Pointer", shortcut: "K", icon: <LaserIcon /> },
];

interface Props {
  controller: BoardController;
  tools?: "all" | ToolId[];
  position?: "top" | "bottom" | "left";
  stencilsOpen: boolean;
  onToggleStencils: () => void;
  styleOpen: boolean;
  onToggleStyle: () => void;
}

export function Toolbar({
  controller,
  tools = "all",
  position = "top",
  stencilsOpen,
  onToggleStencils,
  styleOpen,
  onToggleStyle,
}: Props) {
  const visibleTools =
    tools === "all" ? ALL_TOOLS : ALL_TOOLS.filter((t) => tools.includes(t.id));

  return (
    <div
      className={`gb-toolbar gb-toolbar--${position}`}
      role="toolbar"
      aria-label="Drawing tools"
    >
      {visibleTools.map((t) => {
        const active = controller.tool === t.id;
        return (
          <button
            key={t.id}
            type="button"
            className="gb-btn"
            aria-label={`${t.label} (${t.shortcut})`}
            aria-pressed={active}
            title={`${t.label} (${t.shortcut})`}
            onClick={() => {
              if (t.id === "stencil") {
                controller.setTool("stencil");
                onToggleStencils();
              } else {
                controller.setTool(t.id);
              }
            }}
          >
            {t.icon}
          </button>
        );
      })}

      <span className="gb-sep" />

      <button
        type="button"
        className="gb-btn"
        aria-label="Style options"
        aria-pressed={styleOpen}
        title="Style & Colors"
        onClick={onToggleStyle}
      >
        <span
          style={{
            width: 14,
            height: 14,
            borderRadius: 999,
            background: controller.style.color,
            border: "1px solid var(--gb-border)",
          }}
        />
      </button>

      {stencilsOpen && <span className="sr-only" />}

      <button
        type="button"
        className="gb-btn"
        disabled={!controller.canUndo}
        onClick={() => controller.undo()}
        aria-label="Undo"
        title="Undo (Ctrl+Z)"
      >
        <UndoIcon />
      </button>
      <button
        type="button"
        className="gb-btn"
        disabled={!controller.canRedo}
        onClick={() => controller.redo()}
        aria-label="Redo"
        title="Redo (Ctrl+Shift+Z)"
      >
        <RedoIcon />
      </button>
      <button
        type="button"
        className="gb-btn gb-btn--danger"
        onClick={() => controller.clear()}
        aria-label="Clear board"
        title="Clear board"
      >
        <TrashIcon />
      </button>
    </div>
  );
}
