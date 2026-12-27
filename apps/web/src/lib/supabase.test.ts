import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("never takes a session from the address bar: a crafted link could swap the signed-in account", () => {
  expect(readFileSync(new URL("./supabase.ts", import.meta.url), "utf8")).toMatch(/detectSessionInUrl: false/);
});
