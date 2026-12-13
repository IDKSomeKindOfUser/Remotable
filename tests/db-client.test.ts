import { describe, expect, it } from "vitest";
import { databaseTarget, isServerAddress } from "@/db/client";

describe("database target", () => {
  it("uses DATABASE_URL when it is set", () => {
    expect(databaseTarget({ DATABASE_URL: "postgresql://u:p@host/db" })).toBe(
      "postgresql://u:p@host/db",
    );
  });

  it("falls back to the local folder without DATABASE_URL or with an empty one", () => {
    expect(databaseTarget({})).toBe(".data/pglite");
    expect(databaseTarget({ DATABASE_URL: "  " })).toBe(".data/pglite");
  });

  it("treats only postgres addresses as a server", () => {
    expect(isServerAddress("postgres://u:p@host/db")).toBe(true);
    expect(isServerAddress("postgresql://u:p@host/db")).toBe(true);
    expect(isServerAddress(".data/pglite")).toBe(false);
    expect(isServerAddress("memory://")).toBe(false);
  });
});
