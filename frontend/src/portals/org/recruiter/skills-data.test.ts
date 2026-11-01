import { describe, it, expect } from "vitest";
import { filterAndRankSkills } from "./skills-data";

describe("filterAndRankSkills", () => {
  it("prioritizes 'ai', 'AI Development', and 'ai engineer' when typing 'ai' matching Reference Image 1", () => {
    const results = filterAndRankSkills("ai");
    expect(results.length).toBeGreaterThan(0);

    // Matches Reference Image 1 exactly
    expect(results[0]).toBe("ai");
    expect(results[1]).toBe("AI Development");
    expect(results[2]).toBe("ai engineer");

    // Must NOT contain skills that only coincidentally contain 'ai' inside words
    expect(results).not.toContain("SAP Plant Maintenance");
    expect(results).not.toContain("LangChain");
    expect(results).not.toContain("Tailwind CSS");
  });

  it("prioritizes exact matches when typing 'SAP'", () => {
    const results = filterAndRankSkills("SAP");
    expect(results[0]).toBe("SAP");
    expect(results.slice(0, 5)).toEqual(
      expect.arrayContaining(["SAP", "SAP ABAP", "SAP HANA"]),
    );
  });

  it("excludes already selected skills", () => {
    const results = filterAndRankSkills("ai", ["ai", "AI Development"]);
    expect(results).not.toContain("ai");
    expect(results).not.toContain("AI Development");
    expect(results[0]).toBe("ai engineer");
  });
});
