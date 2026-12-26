import { nextTick, onBeforeUnmount, toValue, watch } from "vue";

const FOCUSABLE = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
  "[contenteditable='true']",
].join(",");

const focusableIn = (container) =>
  [...container.querySelectorAll(FOCUSABLE)].filter(
    (el) => el.getClientRects().length > 0 && !el.closest("[inert]")
  );

// Open dialogs, oldest first: only the last one, on top, holds Tab.
const openDialogs = [];

// Keyboard focus for a hand-rolled dialog: moves focus in when it opens, keeps
// Tab / Shift+Tab inside it, and hands focus back to whatever opened it once it
// closes or unmounts. Escape stays with each dialog, since they close differently.
// `isOpen` may be a ref, getter or plain `true` for a dialog that only exists
// while open (v-if in the parent).
export function useDialogFocus(containerRef, isOpen = true) {
  let returnTo = null;
  let active = false;

  const onKeydown = (e) => {
    if (e.key !== "Tab" || openDialogs.at(-1) !== onKeydown) return;
    const container = toValue(containerRef);
    if (!container) return;
    const items = focusableIn(container);
    if (items.length === 0) {
      e.preventDefault();
      container.focus();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const current = document.activeElement;
    if (!container.contains(current)) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    } else if (e.shiftKey && current === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && current === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const activate = async () => {
    if (active || typeof document === "undefined") return;
    active = true;
    returnTo = document.activeElement;
    openDialogs.push(onKeydown);
    document.addEventListener("keydown", onKeydown);
    await nextTick();
    const container = toValue(containerRef);
    if (!container || container.contains(document.activeElement)) return;
    // Land on the first real control rather than the corner close button.
    const items = focusableIn(container);
    const target =
      container.querySelector("[autofocus], [data-autofocus]") ||
      items.find((el) => !el.matches("[data-dialog-close]")) ||
      items[0] ||
      container;
    if (target === container && !container.hasAttribute("tabindex")) {
      container.setAttribute("tabindex", "-1");
    }
    target.focus({ preventScroll: true });
  };

  const deactivate = () => {
    if (!active) return;
    active = false;
    openDialogs.splice(openDialogs.indexOf(onKeydown), 1);
    document.removeEventListener("keydown", onKeydown);
    if (returnTo?.isConnected && typeof returnTo.focus === "function") {
      returnTo.focus({ preventScroll: true });
    }
    returnTo = null;
  };

  watch(
    () => Boolean(toValue(isOpen)),
    (open) => (open ? activate() : deactivate()),
    { immediate: true, flush: "post" }
  );

  onBeforeUnmount(deactivate);

  return { activate, deactivate };
}
