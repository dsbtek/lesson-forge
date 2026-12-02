import React, { useState } from "react";
import { Whiteboard } from "inkroom/react";
import type { ThemeId } from "inkroom";

export default function App() {
  const [theme, setTheme] = useState<ThemeId>("light");

  return (
    <div style={{ width: "100vw", height: "100vh" }}>
      <Whiteboard
        theme={theme}
        background="dots"
        headerEnd={
          <select
            value={theme}
            onChange={(e) => setTheme(e.target.value as ThemeId)}
            aria-label="Theme"
            style={{
              padding: "4px 8px",
              borderRadius: 8,
              border: "1px solid #cbd5e1",
              fontSize: 12,
            }}
          >
            <option value="light">Light</option>
            <option value="dark">Dark</option>
            <option value="paper">Paper</option>
            <option value="glass">Glass</option>
          </select>
        }
      />
    </div>
  );
}
