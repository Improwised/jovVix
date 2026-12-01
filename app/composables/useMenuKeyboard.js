import { toValue, watch } from "vue";

const ITEMS = '[role="option"], [role="menuitem"]';
const TRIGGER = "[aria-expanded]";

// Keyboard support for a hand-rolled dropdown: Escape closes it and returns
// focus to the trigger, and tabbing out of it closes it. Bind the returned
// handlers on the element that wraps both the trigger and the menu.
export function useMenuKeyboard(rootRef, openRef) {
  const trigger = () => toValue(rootRef)?.querySelector(TRIGGER);

  const onKeydown = (e) => {
    if (e.key !== "Escape" || !openRef.value) return;
    e.preventDefault();
    e.stopPropagation();
    openRef.value = false;
    trigger()?.focus();
  };

  // Choosing an item closes the menu and unmounts the focused element; park
  // focus on the trigger first (pre-flush, while the DOM still has it) so it
  // isn't dropped on <body> and a dialog opened by the item can return to it.
  watch(
    openRef,
    (open) => {
      if (open || !document.activeElement?.matches?.(ITEMS)) return;
      if (toValue(rootRef)?.contains(document.activeElement))
        trigger()?.focus();
    },
    { flush: "pre" }
  );

  const onFocusout = (e) => {
    if (!openRef.value) return;
    if (!toValue(rootRef)?.contains(e.relatedTarget)) openRef.value = false;
  };

  return { onKeydown, onFocusout };
}
