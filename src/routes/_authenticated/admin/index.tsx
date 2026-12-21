import { createFileRoute, redirect } from "@tanstack/react-router";

/** Budgets are the only admin topic so far: the admin home is their overview. */
export const Route = createFileRoute("/_authenticated/admin/")({
	beforeLoad: () => {
		throw redirect({ to: "/admin/budgets", replace: true });
	},
});
