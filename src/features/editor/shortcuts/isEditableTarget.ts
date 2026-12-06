/** Elements where the browser's native keyboard behaviour must win (SPEC §7). */
const EDITABLE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';

/** AntD popups (select, picker, colour picker, popover, dropdown) own their keys (R4). */
const POPUPS =
  '.ant-select-dropdown, .ant-picker-dropdown, .ant-color-picker, .ant-popover, .ant-dropdown';

const asElement = (target: EventTarget | null): Element | null =>
  target instanceof Element ? target : null;

export function isEditableTarget(target: EventTarget | null): boolean {
  const element = asElement(target);
  return (
    element !== null &&
    (element.closest(EDITABLE) !== null || (element as HTMLElement).isContentEditable === true)
  );
}

export function isInsidePopup(target: EventTarget | null): boolean {
  return asElement(target)?.closest(POPUPS) !== null && asElement(target) !== null;
}

/** True while any AntD popup is visible (AntD marks closed popups with a "-hidden" class). */
export function isPopupOpen(): boolean {
  return Array.from(document.querySelectorAll(POPUPS)).some(
    (popup) => !/-hidden\b/.test(popup.className) && popup.closest('[class*="-hidden"]') === null,
  );
}
