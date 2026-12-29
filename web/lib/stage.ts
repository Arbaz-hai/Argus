import type { NodeStatus, ResearchRun } from "./types";
export function stageState(
  nodes: (NodeStatus | undefined)[],
  status: ResearchRun["state"],
) {
  return nodes.some((n) => n?.state === "failed")
    ? "Failed"
    : ["running", "queued"].includes(status) &&
        nodes.some((n) => n?.state === "running")
      ? "Processing"
      : nodes.every((n) => n?.state === "skipped")
        ? "Skipped"
        : nodes.every((n) => n?.state === "done" || n?.state === "skipped")
          ? "Completed"
          : ["failed", "completed", "completed_with_limits"].includes(status)
            ? "Incomplete"
            : "Pending";
}
