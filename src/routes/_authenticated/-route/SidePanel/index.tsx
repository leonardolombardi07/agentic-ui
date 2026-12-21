import { Suspense, useEffect, useRef } from "react";
import { ResizeHandle } from "@/components/ui/resize-handle";
import { resizeDrag } from "@/lib/resize-drag";
import {
	SIDEBAR_WIDTH,
	sidebar,
	useIsRevealedOnPage,
	useSidebar,
} from "../sidebar-store";
import { useIsFocusMode, useIsPanelHiddenByPage } from "../use-main-mode";
import { AgentsView } from "./AgentsView";
import { SessionsView } from "./SessionsView";

/**
 * Its content depends on client state only, never on the route; the route only says
 * whether it fits (full-width pages hide it). Has its own Suspense boundary.
 */
export function SidePanel() {
	const open = useSidebar((s) => s.open);
	const view = useSidebar((s) => s.view);
	const width = useSidebar((s) => s.width);
	const widthAtDragStart = useRef(width);
	// Hidden, not closed: leaving focus mode brings it back as it was.
	const isFocusMode = useIsFocusMode();

	const isHiddenByPage = useIsPanelHiddenByPage();
	const isRevealedOnPage = useIsRevealedOnPage();

	// Shown on a full-width page only while that page is open: leaving it hides it again.
	useEffect(() => {
		if (!isHiddenByPage) sidebar.unrevealOnPage();
	}, [isHiddenByPage]);

	if (isHiddenByPage ? !isRevealedOnPage : !open || isFocusMode) return null;

	return (
		<aside
			aria-label={view === "sessions" ? "Sessions" : "Agents"}
			className="relative flex shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground"
			style={{ width }}
			data-testid="side-panel"
		>
			<Suspense
				fallback={
					<p className="p-4 text-sm text-muted-foreground">Loading...</p>
				}
			>
				{view === "sessions" ? <SessionsView /> : <AgentsView />}
			</Suspense>
			<ResizeHandle
				aria-label="Resize side panel"
				className="-right-[3.5px]"
				value={width}
				min={SIDEBAR_WIDTH.min}
				max={SIDEBAR_WIDTH.max}
				onResizeStart={() => {
					widthAtDragStart.current = sidebar.getWidth();
					resizeDrag.start();
				}}
				onResizeEnd={resizeDrag.end}
				onResize={(deltaX) =>
					sidebar.setWidth(widthAtDragStart.current + deltaX)
				}
				onKeyboardResize={(step) => sidebar.setWidth(sidebar.getWidth() + step)}
				onReset={() => sidebar.setWidth(SIDEBAR_WIDTH.default)}
				data-testid="side-panel-resize"
			/>
		</aside>
	);
}
