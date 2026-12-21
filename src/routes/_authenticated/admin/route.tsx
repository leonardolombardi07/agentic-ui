import { createFileRoute, Outlet } from "@tanstack/react-router";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/_authenticated/admin")({
	// Room for tables and boards: only the activity bar stays, like a settings screen.
	staticData: { sidePanel: "hidden" },
	head: () => ({
		meta: seo({
			title: "Admin",
			description: "Manage the workspace: AI budgets and the Knowledge Base.",
		}),
	}),
	component: AdminLayout,
});

/**
 * The admin area's frame: its sections are picked in the activity bar (`admin-group.tsx`).
 * Each section is a layout route of its own with its own toolbar row, so this one knows
 * nothing about budgets or files.
 */
function AdminLayout() {
	return (
		<div className="flex h-full min-w-0 flex-col" data-testid="admin">
			<h1 className="sr-only">Admin</h1>
			<Outlet />
		</div>
	);
}
