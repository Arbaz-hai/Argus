import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { savedCompanies } from "./demo-data";
import { fallbackMonogram, findLogo } from "./logos";

const publicDir = join(__dirname, "..", "public");
const knowledgeCases = join(__dirname, "..", "..", "knowledge", "cases.json");

describe("company logos", () => {
  it("has a logo file for every researched company", () => {
    for (const company of savedCompanies) {
      const logo = findLogo(company.legal_name, company.cik);
      expect(logo, company.legal_name).toBeDefined();
      expect(existsSync(join(publicDir, logo!.src)), logo!.src).toBe(true);
    }
  });

  it("has a logo file for every comparable company in the knowledge base", () => {
    // The knowledge base sits beside web/ in the repository; skip if web/ is built on its own.
    if (!existsSync(knowledgeCases)) return;
    const cases = JSON.parse(readFileSync(knowledgeCases, "utf-8")).cases as Array<{ company: string }>;
    expect(cases.length).toBeGreaterThan(10);
    for (const item of cases) {
      const logo = findLogo(item.company);
      expect(logo, item.company).toBeDefined();
      expect(existsSync(join(publicDir, logo!.src)), logo!.src).toBe(true);
    }
  });

  it("falls back to a monogram for unknown companies", () => {
    expect(findLogo("Acme Widgets Inc.", "0000000")).toBeUndefined();
    expect(fallbackMonogram("Acme Widgets Inc.").monogram).toBe("AW");
  });
});
