/** Radix modal defaults require a DialogTrigger; controlled dialogs may use ordinary buttons. */
export function createDialogFocusHandlers() {
  let opener: HTMLElement | null = null;
  type Handler = (event: Event) => void;
  return {
    open(event: Event, custom?: Handler) {
      const content = event.target as HTMLElement;
      const document = content.ownerDocument;
      const active = document.activeElement;
      const HTMLElement = document.defaultView?.HTMLElement;
      if (!content.contains(active)) {
        opener = HTMLElement && active instanceof HTMLElement && active !== document.body ? active : null;
      }
      custom?.(event);
    },
    close(event: Event, custom: Handler | undefined, modal: boolean) {
      custom?.(event);
      if (event.defaultPrevented || !modal) return;
      const content = event.target as HTMLElement;
      const document = content.ownerDocument;
      const active = document.activeElement;
      // FocusScope defers cleanup; Strict Mode or a newly opened dialog must keep its focus.
      if ((content.isConnected && content.getAttribute('data-state') === 'open')
        || (active?.isConnected && active !== document.body && active !== opener && !content.contains(active))) {
        event.preventDefault();
        return;
      }
      if (!opener?.isConnected || opener.matches(':disabled') || opener.closest('[inert]')) return;
      opener.focus({ preventScroll: true });
      if (document.activeElement === opener) event.preventDefault();
    },
  };
}
