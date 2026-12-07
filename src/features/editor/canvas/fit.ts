/**
 * Auto-fit for the canvas frame (SPEC §10.2, approved P7-D9). The frame keeps its logical
 * breakpoint width and is drawn at `scale` so that it fits the work area. Never above 100%,
 * no minimum.
 */

/**
 * The scale at which `logical` px fit into `available` px: at most 1, rounded down to a
 * thousandth so the scaled frame never exceeds the available width. 1 when nothing was
 * measured (no layout, e.g. jsdom or a hidden work area).
 */
export function fitScale(available: number, logical: number): number {
  if (!(available > 0) || available >= logical) return 1;
  const scale = Math.floor((available / logical) * 1000) / 1000;
  return scale > 0 ? scale : available / logical;
}

/** Whole percent, rounded down, so "100%" always means unscaled. */
export function scalePercent(scale: number): number {
  return Math.floor(scale * 100 + 1e-9);
}

/** The size inside an element's padding (and inside its scrollbars). */
export function contentBox(element: HTMLElement): { width: number; height: number } {
  const style = getComputedStyle(element);
  const px = (value: string) => Number.parseFloat(value) || 0;
  return {
    width: element.clientWidth - px(style.paddingLeft) - px(style.paddingRight),
    height: element.clientHeight - px(style.paddingTop) - px(style.paddingBottom),
  };
}
