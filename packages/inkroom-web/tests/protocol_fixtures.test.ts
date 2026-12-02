import { describe, expect, it } from "vitest";
import validMessages from "../../protocol-fixtures/valid_messages.json";
import { isServerMessage } from "../src/core/protocol";

describe("protocol fixtures", () => {
  it("validates shared valid_messages.json", () => {
    expect(validMessages.length).toBeGreaterThan(0);
    for (const item of validMessages) {
      expect(isServerMessage(item)).toBe(true);
    }
  });
});
