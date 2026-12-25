export type FoldMode = "hidden" | "compact" | "off";

export interface FoldConfig {
	/**
	 * - "hidden": Hide intermediate tool calls during execution and after completion (0 lines).
	 *   Shows live 1-line progress while running and a compact folded summary card after completion.
	 * - "compact": Show each tool call as a single compact line (no streaming output or boxes).
	 * - "off": Native Pi tool rendering.
	 */
	mode: FoldMode;
	/** Fold assistant thinking blocks when mode !== "off". */
	foldThinking: boolean;
	/** Keep failed tool calls visible as a compact error line even in "hidden" mode. */
	showErrors: boolean;
	/** Append a compact folded summary card after each agent run in "hidden" mode. */
	showSummary: boolean;
}

export interface ToolRecord {
	toolCallId: string;
	toolName: string;
	target: string;
	isError: boolean;
	durationMs?: number;
	errorPreview?: string;
}

export interface FoldSummaryData {
	totalCount: number;
	errorCount: number;
	totalDurationMs: number;
	countsByTool: Record<string, number>;
	items: ToolRecord[];
	timestamp: number;
}

export const SUMMARY_ENTRY_TYPE = "pi-foldtool-summary";

export const DEFAULT_CONFIG: FoldConfig = {
	mode: "hidden",
	foldThinking: true,
	showErrors: false,
	showSummary: true,
};

export function isFoldMode(value: string): value is FoldMode {
	return value === "hidden" || value === "compact" || value === "off";
}

export function nextFoldMode(current: FoldMode): FoldMode {
	if (current === "hidden") return "compact";
	if (current === "compact") return "off";
	return "hidden";
}
