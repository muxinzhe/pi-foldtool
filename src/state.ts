import { extractErrorPreview, extractToolTarget, formatToolCounts } from "./format.ts";
import type { FoldSummaryData, ToolRecord } from "./types.ts";

interface ActiveTool {
	toolCallId: string;
	toolName: string;
	target: string;
	startedAt: number;
}

/**
 * Tracks tool execution across a single agent run so we can show
 * a compact 1-line live working message while running and build
 * a folded summary card when the agent finishes.
 */
export class RunTracker {
	private active = new Map<string, ActiveTool>();
	private completed: ToolRecord[] = [];
	private runStartedAt = 0;

	reset(): void {
		this.active.clear();
		this.completed = [];
		this.runStartedAt = Date.now();
	}

	onToolStart(toolCallId: string, toolName: string, args: unknown): void {
		this.active.set(toolCallId, {
			toolCallId,
			toolName,
			target: extractToolTarget(toolName, args),
			startedAt: Date.now(),
		});
	}

	onToolEnd(
		toolCallId: string,
		toolName: string,
		result: unknown,
		isError: boolean,
		durationMs?: number,
	): void {
		const active = this.active.get(toolCallId);
		this.active.delete(toolCallId);
		const computedDuration =
			durationMs !== undefined ? durationMs : active ? Math.max(0, Date.now() - active.startedAt) : undefined;

		this.completed.push({
			toolCallId,
			toolName,
			target: active?.target ?? "",
			isError,
			durationMs: computedDuration,
			errorPreview: isError ? extractErrorPreview(result) : undefined,
		});
	}

	getCompletedCount(): number {
		return this.completed.length;
	}

	getActiveCount(): number {
		return this.active.size;
	}

	formatWorkingMessage(): string | undefined {
		const activeList = [...this.active.values()];
		const doneCount = this.completed.length;

		if (activeList.length === 0 && doneCount === 0) {
			return undefined;
		}

		const parts: string[] = [];

		if (activeList.length === 1) {
			const current = activeList[0];
			const label = current.target ? `${current.toolName} ${current.target}` : current.toolName;
			parts.push(label);
		} else if (activeList.length > 1) {
			const names = activeList.map((a) => a.toolName).slice(0, 3).join(", ");
			const extra = activeList.length > 3 ? ` +${activeList.length - 3}` : "";
			parts.push(`${activeList.length} tools running (${names}${extra})`);
		} else {
			parts.push("Synthesizing…");
		}

		if (doneCount > 0) {
			const counts = this.buildCounts();
			parts.push(`${doneCount} done (${formatToolCounts(counts)})`);
		}

		return parts.join(" · ");
	}

	buildSummary(): FoldSummaryData | undefined {
		if (this.completed.length === 0) {
			return undefined;
		}
		const countsByTool = this.buildCounts();
		let errorCount = 0;
		let sumDurationMs = 0;
		for (const item of this.completed) {
			if (item.isError) errorCount++;
			if (item.durationMs !== undefined) sumDurationMs += item.durationMs;
		}
		const wallMs = this.runStartedAt > 0 ? Math.max(0, Date.now() - this.runStartedAt) : 0;

		return {
			totalCount: this.completed.length,
			errorCount,
			totalDurationMs: sumDurationMs > 0 ? sumDurationMs : wallMs,
			countsByTool,
			items: [...this.completed],
			timestamp: Date.now(),
		};
	}

	private buildCounts(): Record<string, number> {
		const counts: Record<string, number> = {};
		for (const item of this.completed) {
			counts[item.toolName] = (counts[item.toolName] ?? 0) + 1;
		}
		return counts;
	}
}
