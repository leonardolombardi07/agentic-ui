import { type DragEvent, useRef, useState } from "react";

/** Marks a drag that carries a person from the palette; the data is their id. */
export const PERSON_DRAG_TYPE = "application/x-budget-person";

/** Makes a person chip draggable. Spread on the element. */
export function personDragProps(userId: string) {
	return {
		draggable: true,
		onDragStart(event: DragEvent) {
			event.dataTransfer.setData(PERSON_DRAG_TYPE, userId);
			event.dataTransfer.effectAllowed = "copy";
		},
	};
}

/**
 * Makes an element a drop target for people. Spread `dropProps` on it and style it with
 * `isOver`. A disabled target ignores the drag entirely, so the browser shows "not allowed".
 *
 * Enter and leave also fire for every child, so only the balance tells if the drag is
 * still inside (the same approach as the Knowledge Base's drop targets).
 */
export function usePersonDropTarget({
	disabled = false,
	onDrop,
}: {
	disabled?: boolean;
	onDrop: (userId: string) => void;
}) {
	const [isOver, setIsOver] = useState(false);
	const depth = useRef(0);

	function accepts(event: DragEvent): boolean {
		return !disabled && event.dataTransfer.types.includes(PERSON_DRAG_TYPE);
	}

	const dropProps = {
		onDragEnter(event: DragEvent) {
			if (!accepts(event)) return;
			event.preventDefault();
			event.stopPropagation();
			depth.current += 1;
			setIsOver(true);
		},
		onDragOver(event: DragEvent) {
			if (!accepts(event)) return;
			// Without this the browser refuses the drop.
			event.preventDefault();
			event.stopPropagation();
			event.dataTransfer.dropEffect = "copy";
		},
		onDragLeave(event: DragEvent) {
			if (!accepts(event)) return;
			event.stopPropagation();
			depth.current = Math.max(0, depth.current - 1);
			if (depth.current === 0) setIsOver(false);
		},
		onDrop(event: DragEvent) {
			if (!accepts(event)) return;
			event.preventDefault();
			event.stopPropagation();
			depth.current = 0;
			setIsOver(false);
			const userId = event.dataTransfer.getData(PERSON_DRAG_TYPE);
			if (userId) onDrop(userId);
		},
	};

	return { isOver, dropProps };
}
