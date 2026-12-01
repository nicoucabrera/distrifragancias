'use client';

/**
 * Window-level notification for cross-component refreshes.
 * Keeps sibling components decoupled: producers fire, consumers listen.
 */

/** Fired when daily discounts change (lottery draw, manual add, clear). */
export const DISCOUNTS_CHANGED_EVENT = 'distrifragancias:discounts-changed';

export function notifyDiscountsChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(DISCOUNTS_CHANGED_EVENT));
  }
}
