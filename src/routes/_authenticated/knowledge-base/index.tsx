import { createFileRoute, redirect } from "@tanstack/react-router";
import { KnowledgeBaseSearchSchema } from "../admin/knowledge-base/-index/search";

/**
 * The Knowledge Base moved into Admin. Links to its old address (bookmarks, citations in
 * old conversations) still land on the same space, folder or file.
 */
export const Route = createFileRoute("/_authenticated/knowledge-base/")({
	validateSearch: KnowledgeBaseSearchSchema,
	beforeLoad: ({ search }) => {
		throw redirect({ to: "/admin/knowledge-base", search, replace: true });
	},
});
