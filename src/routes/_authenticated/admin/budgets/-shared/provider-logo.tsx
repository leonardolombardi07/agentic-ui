import { cn } from "cn";
import type { BudgetProvider } from "@/lib/api/types/budgets";

/**
 * Each provider's mark, drawn small, so a provider is recognized before its name is read:
 * in the switcher, the strip of totals and request rows. Simplified marks, not the
 * official artwork; swap in the brand files when the design system has them.
 */
export function ProviderLogo({
	provider,
	className,
}: {
	provider: BudgetProvider;
	className?: string;
}) {
	const size = cn("size-4 shrink-0", className);
	if (provider === "claude") return <ClaudeMark className={size} />;
	if (provider === "openai") return <OpenAiMark className={size} />;
	return <LiteLlmMark className={size} />;
}

/** Claude's spark: rays of uneven length around a point, in its clay orange. */
function ClaudeMark({ className }: { className: string }) {
	const rays = [11, 8.5, 10, 7.5, 10.5, 8, 11, 8.5, 9.5, 7.5, 10.5, 8];
	return (
		<svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
			<g stroke="#D97757" strokeWidth="2.2" strokeLinecap="round">
				{rays.map((length, index) => {
					const angle = (index * Math.PI * 2) / rays.length;
					return (
						<line
							// biome-ignore lint/suspicious/noArrayIndexKey: fixed list
							key={index}
							x1={12 + Math.cos(angle) * 2}
							y1={12 + Math.sin(angle) * 2}
							x2={12 + Math.cos(angle) * length}
							y2={12 + Math.sin(angle) * length}
						/>
					);
				})}
			</g>
		</svg>
	);
}

/** OpenAI's knot, approximated by six interlaced loops; follows the text color. */
function OpenAiMark({ className }: { className: string }) {
	return (
		<svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
			<g fill="none" stroke="currentColor" strokeWidth="1.6">
				{[0, 60, 120, 180, 240, 300].map((angle) => (
					<rect
						key={angle}
						x="9"
						y="2.5"
						width="6"
						height="11"
						rx="3"
						transform={`rotate(${angle} 12 12)`}
					/>
				))}
			</g>
		</svg>
	);
}

/** LiteLLM uses the bullet train as its mark. */
function LiteLlmMark({ className }: { className: string }) {
	return (
		<span
			aria-hidden
			className={cn(
				"inline-flex items-center justify-center text-[13px] leading-none",
				className,
			)}
		>
			🚅
		</span>
	);
}
