import { it, expect } from "vitest";
import { stageState } from "./stage";
import type { NodeState } from "./types";
const node = (state: NodeState) => ({
  key: "collect",
  label: "Collect",
  state,
});
it("requires an actual trace for completion", () => {
  expect(stageState([undefined], "running")).toBe("Pending");
  expect(stageState([node("done"), undefined], "completed")).toBe("Incomplete");
  expect(stageState([node("done"), node("skipped")], "completed")).toBe(
    "Completed",
  );
  expect(stageState([node("skipped")], "completed")).toBe("Skipped");
});
it("reports failures and stops indicating activity on terminal runs", () => {
  expect(stageState([node("running")], "running")).toBe("Processing");
  expect(stageState([node("running")], "failed")).toBe("Incomplete");
  expect(stageState([node("running"), node("failed")], "failed")).toBe(
    "Failed",
  );
});
