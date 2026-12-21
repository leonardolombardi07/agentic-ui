import { cn } from "cn";
import { type ComponentProps, useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";

type MoneyInputProps = Omit<
	ComponentProps<"input">,
	"value" | "onChange" | "type"
> & {
	value: number;
	/** Called with whole dollars as the user types a valid amount. */
	onValueChange: (value: number) => void;
};

/**
 * A whole-dollar amount. It keeps its own text while focused: the value also changes from
 * outside (a divider being dragged), and an input fed only from the number would turn a
 * cleared field into "0" under the user's cursor.
 */
export function MoneyInput({
	value,
	onValueChange,
	className,
	...props
}: MoneyInputProps) {
	const ref = useRef<HTMLInputElement>(null);
	const [text, setText] = useState(String(Math.round(value)));

	useEffect(() => {
		if (document.activeElement !== ref.current)
			setText(String(Math.round(value)));
	}, [value]);

	return (
		<div className={cn("relative", className)}>
			<span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-sm text-muted-foreground">
				$
			</span>
			<Input
				ref={ref}
				type="text"
				inputMode="numeric"
				value={text}
				onChange={(event) => {
					const next = event.target.value.replace(/[^\d]/g, "");
					setText(next);
					if (next !== "") onValueChange(Number(next));
				}}
				onBlur={() => setText(String(Math.round(value)))}
				className="pl-6 text-right tabular-nums"
				{...props}
			/>
		</div>
	);
}
