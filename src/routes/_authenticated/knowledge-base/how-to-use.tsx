import { createFileRoute, redirect } from "@tanstack/react-router";

/** The guide moved into Admin with the Knowledge Base. */
export const Route = createFileRoute(
	"/_authenticated/knowledge-base/how-to-use",
)({
	beforeLoad: () => {
		throw redirect({ to: "/admin/knowledge-base/how-to-use", replace: true });
	},
});
