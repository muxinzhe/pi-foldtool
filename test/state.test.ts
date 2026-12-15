import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { RunTracker } from "../src/state.ts";

describe("RunTracker", () => {
	it("tracks active and completed tools and builds working messages + summary", () => {
		const tracker = new RunTracker();
		tracker.reset();

		assert.equal(tracker.formatWorkingMessage(), undefined);

		tracker.onToolStart("t1", "read", { path: "src/app.ts" });
		assert.equal(tracker.formatWorkingMessage(), "read src/app.ts");

		tracker.onToolStart("t2", "bash", { command: "npm test" });
		assert.equal(tracker.formatWorkingMessage(), "2 tools running (read, bash)");

		tracker.onToolEnd("t1", "read", { content: [{ type: "text", text: "ok" }] }, false, 35);
		assert.equal(tracker.formatWorkingMessage(), "bash npm test · 1 done (read ×1)");

		tracker.onToolEnd("t2", "bash", { content: [{ type: "text", text: "exit code 1" }] }, true, 1200);
		assert.equal(tracker.formatWorkingMessage(), "Synthesizing… · 2 done (bash ×1, read ×1)");

		const summary = tracker.buildSummary();
		assert.ok(summary);
		assert.equal(summary.totalCount, 2);
		assert.equal(summary.errorCount, 1);
		assert.equal(summary.totalDurationMs, 1235);
		assert.deepEqual(summary.countsByTool, { read: 1, bash: 1 });
		assert.equal(summary.items[1].errorPreview, "exit code 1");
	});
});
