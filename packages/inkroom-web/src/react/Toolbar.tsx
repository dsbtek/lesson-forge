import React, { useState } from "react";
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
  group: "draw" | "shapes" | "present";
  icon: React.ReactNode;
}

const ALL_TOOLS: ToolItem[] = [
  { id: "select", label: "Select", shortcut: "V", group: "draw", icon: <SelectIcon /> },
  { id: "hand", label: "Pan", shortcut: "H", group: "draw", icon: <HandIcon /> },
  { id: "pen", label: "Pen", shortcut: "P", group: "draw", icon: <PenIcon /> },
  { id: "highlighter", label: "Highlight", shortcut: "I", group: "draw", icon: <HighlighterIcon /> },
  { id: "eraser", label: "Eraser", shortcut: "E", group: "draw", icon: <EraserIcon /> },
  { id: "line", label: "Line", shortcut: "L", group: "shapes", icon: <LineIcon /> },
  { id: "arrow", label: "Arrow", shortcut: "A", group: "shapes", icon: <ArrowIcon /> },
  { id: "rect", label: "Rect", shortcut: "R", group: "shapes", icon: <RectIcon /> },
  { id: "ellipse", label: "Ellipse", shortcut: "O", group: "shapes", icon: <EllipseIcon /> },
  { id: "diamond", label: "Diamond", shortcut: "D", group: "shapes", icon: <DiamondIcon /> },
  { id: "text", label: "Text", shortcut: "T", group: "shapes", icon: <TextIcon /> },
  { id: "sticky", label: "Sticky", shortcut: "N", group: "shapes", icon: <StickyIcon /> },
  { id: "stencil", label: "Stencils", shortcut: "S", group: "present", icon: <StencilIcon /> },
  { id: "laser", label: "Laser", shortcut: "K", group: "present", icon: <LaserIcon /> },
];

interface Props {
  controller: BoardController;
  tools?: "all" | ToolId[];
  position?: "top" | "bottom" | "left";
  mode?: "bar" | "drawer";
  stencilsOpen: boolean;
  onToggleStencils: () => void;
  styleOpen: boolean;
  onToggleStyle: () => void;
}

export function Toolbar({
  controller,
  tools = "all",
  position = "top",
  mode = "bar",
  stencilsOpen,
  onToggleStencils,
  styleOpen,
  onToggleStyle,
}: Props) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const visibleTools =
    tools === "all" ? ALL_TOOLS : ALL_TOOLS.filter((t) => tools.includes(t.id));

  const activeItem =
    visibleTools.find((t) => t.id === controller.tool) ?? visibleTools[0];

  const pickTool = (t: ToolItem) => {
    if (t.id === "stencil") {
      controller.setTool("stencil");
      setDrawerOpen(false);
      onToggleStencils();
    } else {
      controller.setTool(t.id);
      setDrawerOpen(false);
    }
  };

  if (mode === "drawer") {
    const drawGroup = visibleTools.filter((t) => t.group === "draw");
    const shapeGroup = visibleTools.filter((t) => t.group === "shapes");
    const presentGroup = visibleTools.filter((t) => t.group === "present");

    return (
      <>
        {drawerOpen && (
          <div className="gb-drawer" role="dialog" aria-label="Drawing tools drawer">
            <div className="gb-drawer-header">
              <span>Tools</span>
              <button
                type="button"
                className="gb-btn"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close tools drawer"
              >
                ✕
              </button>
            </div>

            {drawGroup.length > 0 && (
              <div>
                <div className="gb-section-label">Draw & Navigate</div>
                <div className="gb-drawer-grid">
                  {drawGroup.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className="gb-drawer-tool"
                      aria-pressed={controller.tool === t.id}
                      onClick={() => pickTool(t)}
                    >
                      {t.icon}
                      <span>{t.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {shapeGroup.length > 0 && (
              <div>
                <div className="gb-section-label">Shapes & Text</div>
                <div className="gb-drawer-grid">
                  {shapeGroup.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className="gb-drawer-tool"
                      aria-pressed={controller.tool === t.id}
                      onClick={() => pickTool(t)}
                    >
                      {t.icon}
                      <span>{t.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {presentGroup.length > 0 && (
              <div>
                <div className="gb-section-label">System Design & Present</div>
                <div className="gb-drawer-grid">
                  {presentGroup.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className="gb-drawer-tool"
                      aria-pressed={controller.tool === t.id}
                      onClick={() => pickTool(t)}
                    >
                      {t.icon}
                      <span>{t.label}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    className="gb-drawer-tool gb-btn--danger"
                    onClick={() => {
                      controller.clear();
                      setDrawerOpen(false);
                    }}
                  >
                    <TrashIcon />
                    <span>Clear</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <div
          className={`gb-toolbar gb-toolbar--${position}`}
          role="toolbar"
          aria-label="Pad quick toolbar"
        >
          <button
            type="button"
            className="gb-btn"
            aria-expanded={drawerOpen}
            aria-pressed={drawerOpen}
            onClick={() => setDrawerOpen((o) => !o)}
            title="Open tools drawer"
          >
            {activeItem?.icon}
            <span>{activeItem?.label ?? "Tools"}</span>
            <span style={{ fontSize: 10, opacity: 0.7 }}>{drawerOpen ? "▾" : "▴"}</span>
          </button>

          <button
            type="button"
            className="gb-btn"
            aria-pressed={controller.tool === "hand"}
            onClick={() =>
              controller.setTool(controller.tool === "hand" ? "pen" : "hand")
            }
            aria-label="Toggle pan mode"
            title="Pan / Draw"
          >
            <HandIcon />
          </button>

          <button
            type="button"
            className="gb-btn"
            aria-label="Style options"
            aria-pressed={styleOpen}
            onClick={() => {
              setDrawerOpen(false);
              onToggleStyle();
            }}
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

          <span className="gb-sep" />

          <button
            type="button"
            className="gb-btn"
            disabled={!controller.canUndo}
            onClick={() => controller.undo()}
            aria-label="Undo"
          >
            <UndoIcon />
          </button>
          <button
            type="button"
            className="gb-btn"
            disabled={!controller.canRedo}
            onClick={() => controller.redo()}
            aria-label="Redo"
          >
            <RedoIcon />
          </button>
        </div>
      </>
    );
  }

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
