import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { createFoldSummaryEntryRenderer, createFoldToolRendererResolver } from "../src/renderers.ts";
import { RunTracker } from "../src/state.ts";
import {
	DEFAULT_CONFIG,
	type FoldConfig,
	type FoldMode,
	type FoldSummaryData,
	isFoldMode,
	nextFoldMode,
	SUMMARY_ENTRY_TYPE,
} from "../src/types.ts";

const STATUS_KEY = "pi-foldtool";
const MAX_INVALIDATORS = 500;

export default function piFoldtool(pi: ExtensionAPI) {
	const config: FoldConfig = { ...DEFAULT_CONFIG };
	const tracker = new RunTracker();
	const invalidators = new Map<string, () => void>();
	let lastNonOffMode: Exclude<FoldMode, "off"> = "hidden";

	const registerInvalidator = (toolCallId: string, invalidate: () => void) => {
		if (!toolCallId) return;
		if (invalidators.has(toolCallId)) {
			invalidators.delete(toolCallId);
		}
		invalidators.set(toolCallId, invalidate);
		if (invalidators.size > MAX_INVALIDATORS) {
			const oldest = invalidators.keys().next().value;
			if (oldest !== undefined) invalidators.delete(oldest);
		}
	};

	const rerenderAllTools = () => {
		const snapshot = [...invalidators.values()];
		for (const invalidate of snapshot) {
			try {
				invalidate();
			} catch {
				// Ignore stale component invalidators
			}
		}
	};

	const applyUIState = (ctx: ExtensionContext) => {
		if (!ctx.hasUI) return;

		if (config.mode === "off") {
			ctx.ui.setStatus(STATUS_KEY, undefined);
			ctx.ui.setHiddenThinkingLabel();
		} else {
			const thinkingTag = config.foldThinking ? "" : " · thinking:on";
			ctx.ui.setStatus(STATUS_KEY, ctx.ui.theme.fg("dim", `fold:${config.mode}${thinkingTag}`));
			if (config.foldThinking) {
				ctx.ui.setHiddenThinkingLabel("");
			} else {
				ctx.ui.setHiddenThinkingLabel();
			}
		}
	};

	const setMode = (mode: FoldMode, ctx: ExtensionContext) => {
		config.mode = mode;
		if (mode !== "off") {
			lastNonOffMode = mode;
		}
		applyUIState(ctx);
		rerenderAllTools();
		if (ctx.hasUI) {
			const hint = mode === "off" ? "Native tool rendering" : "Press Ctrl+O to expand details anytime";
			ctx.ui.notify(`Fold mode: ${mode} (${hint})`, "info");
		}
	};

	// CLI flag: pi --fold hidden|compact|off
	pi.registerFlag("fold", {
		description: "Tool folding mode: hidden (default), compact, or off",
		type: "string",
		default: DEFAULT_CONFIG.mode,
	});

	// Wrap all tool renderers (built-in, MCP, custom extensions)
	pi.registerToolRenderer(createFoldToolRendererResolver(() => config, registerInvalidator));

	// Render durable folded summary cards after agent runs
	pi.registerEntryRenderer<FoldSummaryData>(SUMMARY_ENTRY_TYPE, createFoldSummaryEntryRenderer(() => config));

	// Fold thinking blocks during streaming and after completion
	pi.registerMarkdownTransformer(
		(markdown) => {
			if (config.mode !== "off" && config.foldThinking) {
				return "";
			}
			return markdown;
		},
		{ messageTypes: ["assistant-thinking"] },
	);

	// Lifecycle hooks
	pi.on("session_start", async (_event, ctx) => {
		invalidators.clear();
		tracker.reset();

		const flagValue = pi.getFlag("fold");
		if (typeof flagValue === "string" && isFoldMode(flagValue)) {
			config.mode = flagValue;
			if (flagValue !== "off") {
				lastNonOffMode = flagValue;
			}
		}

		applyUIState(ctx);
	});

	pi.on("agent_start", async (_event, _ctx) => {
		tracker.reset();
	});

	pi.on("tool_execution_start", async (event, ctx) => {
		if (event.parentToolCallId) return;
		tracker.onToolStart(event.toolCallId, event.toolName, event.args);
		if (ctx.hasUI && config.mode === "hidden") {
			ctx.ui.setWorkingMessage(tracker.formatWorkingMessage());
		}
	});

	pi.on("tool_execution_end", async (event, ctx) => {
		if (event.parentToolCallId) return;
		tracker.onToolEnd(event.toolCallId, event.toolName, event.result, event.isError, event.durationMs);
		if (ctx.hasUI && config.mode === "hidden") {
			ctx.ui.setWorkingMessage(tracker.formatWorkingMessage());
		}
	});

	pi.on("agent_end", async (_event, ctx) => {
		if (ctx.hasUI) {
			ctx.ui.setWorkingMessage();
		}

		if (config.mode === "hidden" && config.showSummary) {
			const summary = tracker.buildSummary();
			if (summary) {
				pi.appendEntry<FoldSummaryData>(SUMMARY_ENTRY_TYPE, summary);
			}
		}
		tracker.reset();
	});

	// Commands
	pi.registerCommand("fold", {
		description: "Set or cycle tool folding mode: /fold [hidden|compact|off]",
		handler: async (args, ctx) => {
			const raw = args.trim().toLowerCase();
			if (!raw) {
				setMode(nextFoldMode(config.mode), ctx);
				return;
			}
			if (isFoldMode(raw)) {
				setMode(raw, ctx);
				return;
			}
			if (ctx.hasUI) {
				ctx.ui.notify(`Unknown fold mode "${raw}". Use: hidden, compact, or off`, "warning");
			}
		},
	});

	pi.registerCommand("fold-thinking", {
		description: "Toggle folding of assistant thinking blocks",
		handler: async (_args, ctx) => {
			config.foldThinking = !config.foldThinking;
			applyUIState(ctx);
			if (ctx.hasUI) {
				ctx.ui.notify(`Fold thinking: ${config.foldThinking ? "on" : "off"}`, "info");
			}
		},
	});

	pi.registerCommand("fold-errors", {
		description: "Toggle keeping failed tool calls visible inline while folded",
		handler: async (_args, ctx) => {
			config.showErrors = !config.showErrors;
			rerenderAllTools();
			if (ctx.hasUI) {
				ctx.ui.notify(`Show folded tool errors inline: ${config.showErrors ? "on" : "off"}`, "info");
			}
		},
	});

	pi.registerCommand("fold-summary", {
		description: "Toggle folded tool summary card after each turn",
		handler: async (_args, ctx) => {
			config.showSummary = !config.showSummary;
			if (ctx.hasUI) {
				ctx.ui.notify(`Folded summary card: ${config.showSummary ? "on" : "off"}`, "info");
			}
		},
	});

	// Keyboard shortcut: quick toggle hidden <-> off
	pi.registerShortcut("ctrl+shift+f", {
		description: "Toggle pi-foldtool folding on/off",
		handler: async (ctx) => {
			if (config.mode === "off") {
				setMode(lastNonOffMode, ctx);
			} else {
				setMode("off", ctx);
			}
		},
	});
}
