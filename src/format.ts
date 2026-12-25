import { homedir } from "node:os";
import type { FoldSummaryData } from "./types.ts";

const MAX_TARGET_LEN = 64;
const MAX_ERROR_LEN = 96;
const EXIT_CODE_LINE_PATTERN = /^Command exited with code \d+/i;
const ERROR_LINE_PATTERN =
	/\b(error|failed|fail|exception|fatal|panic|cannot|enoent|eacces|not found|syntaxerror|typeerror|referenceerror|assertionerror)\b/i;

export function shortenPath(rawPath: string): string {
	const cleaned = rawPath.startsWith("@") ? rawPath.slice(1) : rawPath;
	const home = homedir();
	if (home && cleaned.startsWith(home)) {
		return `~${cleaned.slice(home.length)}`;
	}
	return cleaned;
}

export function truncateSingleLine(text: string, maxLen: number): string {
	const single = text.replace(/\s+/g, " ").trim();
	if (single.length <= maxLen) return single;
	return `${single.slice(0, Math.max(1, maxLen - 1))}…`;
}

export function formatDuration(durationMs?: number): string {
	if (durationMs === undefined || !Number.isFinite(durationMs) || durationMs < 0) {
		return "";
	}
	if (durationMs < 1000) {
		return `${Math.round(durationMs)}ms`;
	}
	const seconds = durationMs / 1000;
	if (seconds < 60) {
		return `${seconds.toFixed(1)}s`;
	}
	const mins = Math.floor(seconds / 60);
	const remSec = Math.round(seconds % 60);
	return `${mins}m ${remSec}s`;
}

export function extractToolTarget(toolName: string, args: unknown): string {
	if (!args || typeof args !== "object") return "";
	const a = args as Record<string, unknown>;

	if (toolName === "bash" || toolName === "powershell") {
		const cmd = typeof a.command === "string" ? a.command : "";
		return truncateSingleLine(cmd, MAX_TARGET_LEN);
	}

	if (toolName === "read" || toolName === "write" || toolName === "edit") {
		const path = typeof a.path === "string" ? shortenPath(a.path) : "";
		if (!path) return "";
		if (toolName === "read" && (a.offset !== undefined || a.limit !== undefined)) {
			const start = typeof a.offset === "number" ? a.offset : 1;
			const range = typeof a.limit === "number" ? `:${start}-${start + a.limit - 1}` : `:${start}+`;
			return truncateSingleLine(`${path}${range}`, MAX_TARGET_LEN);
		}
		return truncateSingleLine(path, MAX_TARGET_LEN);
	}

	if (toolName === "grep" || toolName === "find") {
		const pattern = typeof a.pattern === "string" ? a.pattern : "";
		const path = typeof a.path === "string" ? shortenPath(a.path) : "";
		if (pattern && path) return truncateSingleLine(`${pattern} in ${path}`, MAX_TARGET_LEN);
		return truncateSingleLine(pattern || path, MAX_TARGET_LEN);
	}

	if (toolName === "ls") {
		const path = typeof a.path === "string" ? shortenPath(a.path) : ".";
		return truncateSingleLine(path, MAX_TARGET_LEN);
	}

	if (toolName === "subagent") {
		if (typeof a.label === "string" && a.label.trim()) {
			return truncateSingleLine(a.label, MAX_TARGET_LEN);
		}
		if (typeof a.agent === "string" && a.agent.trim()) {
			return truncateSingleLine(a.agent, MAX_TARGET_LEN);
		}
		if (typeof a.workflow === "string" && a.workflow.trim()) {
			return truncateSingleLine(`workflow:${a.workflow}`, MAX_TARGET_LEN);
		}
	}

	// Generic fallback for custom / MCP tools: pick the first short string arg.
	for (const key of ["path", "file", "url", "query", "command", "action", "name", "id", "task"]) {
		if (typeof a[key] === "string" && a[key].trim()) {
			return truncateSingleLine(a[key], MAX_TARGET_LEN);
		}
	}

	return "";
}

export function extractErrorPreview(result: unknown): string {
	if (!result || typeof result !== "object") return "";
	const r = result as { content?: Array<{ type?: string; text?: string }> };
	if (!Array.isArray(r.content)) return "";
	for (const block of r.content) {
		if (block?.type === "text" && typeof block.text === "string" && block.text.trim()) {
			const lines = block.text
				.split("\n")
				.map((line) => line.trim())
				.filter(Boolean);
			if (lines.length === 0) continue;
			if (lines.length === 1) {
				return truncateSingleLine(lines[0], MAX_ERROR_LEN);
			}

			const lastLine = lines[lines.length - 1];
			if (EXIT_CODE_LINE_PATTERN.test(lastLine)) {
				// Bash tool appends "Command exited with code N" after stdout/stderr.
				// Prefer the last error-like line before it instead of line 1 of normal stdout.
				for (let i = lines.length - 2; i >= 0; i--) {
					if (ERROR_LINE_PATTERN.test(lines[i])) {
						return truncateSingleLine(lines[i], MAX_ERROR_LEN);
					}
				}
				return truncateSingleLine(lastLine, MAX_ERROR_LEN);
			}

			return truncateSingleLine(lines[0], MAX_ERROR_LEN);
		}
	}
	return "";
}

export function formatToolCounts(countsByTool: Record<string, number>): string {
	const entries = Object.entries(countsByTool).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
	return entries.map(([name, count]) => `${name} ×${count}`).join(", ");
}

export function formatSummaryHeadline(data: FoldSummaryData): string {
	const unit = data.totalCount === 1 ? "tool" : "tools";
	const breakdown = formatToolCounts(data.countsByTool);
	const parts = [`${data.totalCount} ${unit} folded`];
	if (breakdown) parts[0] += ` (${breakdown})`;
	const dur = formatDuration(data.totalDurationMs);
	if (dur) parts.push(dur);
	if (data.errorCount > 0) {
		parts.push(`${data.errorCount} ${data.errorCount === 1 ? "error" : "errors"}`);
	}
	return parts.join(" · ");
}
