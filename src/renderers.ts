import type {
	AgentToolResult,
	EntryRenderer,
	Theme,
	ToolRenderContext,
	ToolRendererResolver,
	ToolRenderers,
	ToolRenderResultOptions,
} from "@earendil-works/pi-coding-agent";
import { Box, type Component, Container, Spacer, Text } from "@earendil-works/pi-tui";
import {
	extractErrorPreview,
	extractToolTarget,
	formatDuration,
	formatSummaryHeadline,
	truncateSingleLine,
} from "./format.ts";
import type { FoldConfig, FoldSummaryData } from "./types.ts";

const EMPTY_CONTAINER = (): Container => new Container();

function getBgFn(theme: Theme, isPartial: boolean, isError: boolean): (text: string) => string {
	if (isPartial) return (text) => theme.bg("toolPendingBg", text);
	if (isError) return (text) => theme.bg("toolErrorBg", text);
	return (text) => theme.bg("toolSuccessBg", text);
}

function wrapInDefaultShell(
	inner: Component,
	theme: Theme,
	context: ToolRenderContext,
	position: "call" | "result",
): Component {
	const bgFn = getBgFn(theme, context.isPartial, context.isError);
	const box = new Box(context.outputPad, 0, bgFn);
	if (position === "call") {
		box.addChild(new Spacer(1));
		box.addChild(inner);
		if (context.isPartial) {
			box.addChild(new Spacer(1));
		}
	} else {
		box.addChild(inner);
		box.addChild(new Spacer(1));
	}
	return box;
}

function createFallbackCallComponent(toolName: string, args: unknown, theme: Theme): Component {
	const target = extractToolTarget(toolName, args);
	const label = target
		? `${theme.fg("toolTitle", theme.bold(toolName))} ${theme.fg("accent", target)}`
		: theme.fg("toolTitle", theme.bold(toolName));
	return new Text(label, 0, 0);
}

function createFallbackResultComponent(result: AgentToolResult<unknown>, theme: Theme): Component {
	const lines: string[] = [];
	for (const block of result.content) {
		if (block.type === "text" && block.text) {
			lines.push(block.text);
		}
	}
	const text = lines.join("\n").trim();
	if (!text) return EMPTY_CONTAINER();
	return new Text(
		text
			.split("\n")
			.map((line) => theme.fg("toolOutput", line))
			.join("\n"),
		0,
		0,
	);
}

function renderCompactCallLine(toolName: string, args: unknown, theme: Theme, context: ToolRenderContext): Component {
	const icon = context.isPartial
		? theme.fg("warning", "⠋")
		: context.isError
			? theme.fg("error", "✗")
			: theme.fg("success", "✓");

	const target = extractToolTarget(toolName, args);
	const dur = !context.isPartial ? formatDuration(context.durationMs) : "";

	let line = `${icon} ${theme.fg("toolTitle", toolName)}`;
	if (target) {
		line += ` ${theme.fg("muted", target)}`;
	}
	if (dur) {
		line += theme.fg("dim", ` · ${dur}`);
	}
	return new Text(line, context.outputPad, 0);
}

function renderCompactErrorLine(result: AgentToolResult<unknown>, theme: Theme, context: ToolRenderContext): Component {
	const preview = extractErrorPreview(result);
	if (!preview) return EMPTY_CONTAINER();
	return new Text(theme.fg("error", `  ↳ ${preview}`), context.outputPad, 0);
}

export function createFoldToolRendererResolver(
	getConfig: () => FoldConfig,
	registerInvalidator: (toolCallId: string, invalidate: () => void) => void,
): ToolRendererResolver {
	return (toolName: string, next: () => ToolRenderers | undefined): ToolRenderers => {
		const base = next();
		const baseIsSelfShell = base?.renderShell === "self";

		return {
			renderShell: "self",

			renderCall(args: unknown, theme: Theme, context: ToolRenderContext): Component {
				registerInvalidator(context.toolCallId, context.invalidate);
				const config = getConfig();

				if (config.mode === "off" || context.expanded) {
					const inner = base?.renderCall
						? base.renderCall(args, theme, context)
						: createFallbackCallComponent(toolName, args, theme);
					return baseIsSelfShell ? inner : wrapInDefaultShell(inner, theme, context, "call");
				}

				if (config.mode === "hidden") {
					if (context.isError && config.showErrors) {
						return renderCompactCallLine(toolName, args, theme, context);
					}
					return EMPTY_CONTAINER();
				}

				// compact mode
				return renderCompactCallLine(toolName, args, theme, context);
			},

			renderResult(
				result: AgentToolResult<unknown>,
				options: ToolRenderResultOptions,
				theme: Theme,
				context: ToolRenderContext,
			): Component {
				registerInvalidator(context.toolCallId, context.invalidate);
				const config = getConfig();

				if (config.mode === "off" || options.expanded || context.expanded) {
					const inner = base?.renderResult
						? base.renderResult(result, options, theme, context)
						: createFallbackResultComponent(result, theme);
					return baseIsSelfShell ? inner : wrapInDefaultShell(inner, theme, context, "result");
				}

				if (config.mode === "hidden") {
					if (context.isError && config.showErrors) {
						return renderCompactErrorLine(result, theme, context);
					}
					return EMPTY_CONTAINER();
				}

				// compact mode
				if (context.isError && config.showErrors) {
					return renderCompactErrorLine(result, theme, context);
				}
				return EMPTY_CONTAINER();
			},
		};
	};
}

export function createFoldSummaryEntryRenderer(getConfig: () => FoldConfig): EntryRenderer<FoldSummaryData> {
	return (entry, options, theme) => {
		const config = getConfig();
		if (config.mode !== "hidden" || !config.showSummary) {
			return undefined;
		}
		const data = entry.data;
		if (!data || data.totalCount <= 0) {
			return undefined;
		}

		const headline = formatSummaryHeadline(data);
		const container = new Container();

		if (!options.expanded) {
			const hint = options.keyHint("app.tools.expand", "to expand");
			const prefix = data.errorCount > 0 ? theme.fg("warning", "▸") : theme.fg("muted", "▸");
			const text = `${prefix} ${theme.fg("muted", headline)}${hint ? theme.fg("dim", `  (${hint})`) : ""}`;
			container.addChild(new Text(text, 1, 0));
			return container;
		}

		const headerPrefix = data.errorCount > 0 ? theme.fg("warning", "▾") : theme.fg("accent", "▾");
		const lines: string[] = [`${headerPrefix} ${theme.fg("muted", headline)}`];

		for (const item of data.items) {
			const icon = item.isError ? theme.fg("error", "✗") : theme.fg("success", "✓");
			const dur = formatDuration(item.durationMs);
			let row = `  ${icon} ${theme.fg("toolTitle", item.toolName)}`;
			if (item.target) {
				row += ` ${theme.fg("muted", item.target)}`;
			}
			if (dur) {
				row += theme.fg("dim", ` · ${dur}`);
			}
			if (item.isError && item.errorPreview) {
				row += theme.fg("error", ` — ${truncateSingleLine(item.errorPreview, 60)}`);
			}
			lines.push(row);
		}

		container.addChild(new Text(lines.join("\n"), 1, 0));
		return container;
	};
}
