/**
 * iOS Safari ignores `user-scalable=no`, so pinch-zoom, double-tap zoom and rubber-band scrolling
 * have to be blocked with listeners. All are non-passive so `preventDefault` takes effect.
 * Text fields (the share-text fallback box) keep their touch behaviour so text can be selected.
 */
export function installGestureGuards(doc: Document = document): () => void {
  const block = (e: Event) => {
    if (e.cancelable) e.preventDefault();
  };
  const touchMove = (e: Event) => {
    const t = e.target as Element | null;
    if (t && typeof t.closest === 'function' && t.closest('textarea, input')) return;
    block(e);
  };
  const opts: AddEventListenerOptions = { passive: false };
  const pairs: [string, (e: Event) => void][] = [
    ['gesturestart', block],
    ['gesturechange', block],
    ['gestureend', block],
    ['dblclick', block],
    ['touchmove', touchMove],
  ];
  for (const [type, fn] of pairs) doc.addEventListener(type, fn, opts);
  return () => {
    for (const [type, fn] of pairs) doc.removeEventListener(type, fn, opts);
  };
}
