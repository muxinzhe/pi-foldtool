import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	extractErrorPreview,
	extractToolTarget,
	formatDuration,
	formatSummaryHeadline,
	formatToolCounts,
} from "../src/format.ts";

describe("format utilities", () => {
	it("formats durations cleanly", () => {
		assert.equal(formatDuration(undefined), "");
		assert.equal(formatDuration(42), "42ms");
		assert.equal(formatDuration(1250), "1.3s");
		assert.equal(formatDuration(74000), "1m 14s");
	});

	it("extracts tool targets across built-in and custom tools", () => {
		assert.equal(extractToolTarget("bash", { command: "npm   test\n--watch" }), "npm test --watch");
		assert.equal(extractToolTarget("read", { path: "src/app.ts", offset: 10, limit: 20 }), "src/app.ts:10-29");
		assert.equal(extractToolTarget("read", { path: "@src/app.ts" }), "src/app.ts");
		assert.equal(extractToolTarget("edit", { path: "src/index.ts" }), "src/index.ts");
		assert.equal(extractToolTarget("grep", { pattern: "TODO", path: "src" }), "TODO in src");
		assert.equal(extractToolTarget("subagent", { label: "Explore codebase" }), "Explore codebase");
		assert.equal(extractToolTarget("mcp__docs", { query: "extensions" }), "extensions");
	});

	it("extracts single-line error previews", () => {
		const preview = extractErrorPreview({
			content: [{ type: "text", text: "Error: ENOENT no such file\nstack trace line 2" }],
		});
		assert.equal(preview, "Error: ENOENT no such file");
	});

	it("extracts meaningful bash error previews instead of first-line stdout", () => {
		const npmTestFailure = extractErrorPreview({
			content: [
				{
					type: "text",
					text: "> poe2ai@0.1.0 test\n> vitest run\nFAIL src/foo.test.ts\nAssertionError: expected 1 to be 2\nCommand exited with code 1",
				},
			],
		});
		assert.equal(npmTestFailure, "AssertionError: expected 1 to be 2");

		const rgNonZero = extractErrorPreview({
			content: [
				{
					type: "text",
					text: "thirdparty/Gems_tag.csv:6:Projectile,投射物\nCommand exited with code 1",
				},
			],
		});
		assert.equal(rgNonZero, "Command exited with code 1");

		const notFound = extractErrorPreview({
			content: [
				{
					type: "text",
					text: "zsh: command not found: foo\nCommand exited with code 127",
				},
			],
		});
		assert.equal(notFound, "zsh: command not found: foo");
	});

	it("formats tool counts sorted by count desc then name asc", () => {
		assert.equal(formatToolCounts({ edit: 3, read: 5, bash: 3 }), "read ×5, bash ×3, edit ×3");
	});

	it("formats summary headline with and without errors", () => {
		const okHeadline = formatSummaryHeadline({
			totalCount: 4,
			errorCount: 0,
			totalDurationMs: 2400,
			countsByTool: { read: 3, edit: 1 },
			items: [],
			timestamp: 0,
		});
		assert.equal(okHeadline, "4 tools folded (read ×3, edit ×1) · 2.4s");

		const errHeadline = formatSummaryHeadline({
			totalCount: 1,
			errorCount: 1,
			totalDurationMs: 500,
			countsByTool: { bash: 1 },
			items: [],
			timestamp: 0,
		});
		assert.equal(errHeadline, "1 tool folded (bash ×1) · 500ms · 1 error");
	});
});
