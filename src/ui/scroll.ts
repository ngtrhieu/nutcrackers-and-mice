// Dragging what is taller than the screen: the title, the sheets and the shop. A browser does this by itself, but not reliably in a
// frame that is turned on its side, as the game is on a phone (sideways.ts). So the page does it, the same way everywhere.
const STILL = 9, // pixels a finger may slip and still be tapping
  FADE = 0.004; // how quickly it comes to rest, a millisecond

export function scrolling() {
  let box: Element | null = null,
    pointer = 0,
    from = 0,
    top = 0,
    y = 0,
    t = 0,
    speed = 0,
    moved = false;
  const glide = (el: Element, v: number) => {
    let last = performance.now(),
      at = el.scrollTop;
    const step = (now: number) => {
      if (box || Math.abs(v) < 0.03) return;
      const dt = now - last;
      last = now;
      at += v * dt;
      el.scrollTop = at;
      v *= Math.exp(-FADE * dt);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  addEventListener('pointerdown', (e) => {
    moved = false;
    if (e.pointerType === 'mouse' || !e.isPrimary || !(e.target instanceof Element)) return;
    if (e.target.closest('input[type=range]')) return; // the sliders are dragged themselves
    box = e.target.closest('#title, .sheet, #town');
    pointer = e.pointerId;
    from = y = e.clientY;
    top = box?.scrollTop ?? 0;
    t = e.timeStamp;
    speed = 0;
  });
  addEventListener('pointermove', (e) => {
    if (!box || e.pointerId !== pointer) return;
    if (!moved && Math.abs(e.clientY - from) < STILL) return;
    moved = true;
    box.scrollTop = top + from - e.clientY;
    const dt = e.timeStamp - t;
    if (dt > 0) speed = speed * 0.4 + ((y - e.clientY) / dt) * 0.6;
    y = e.clientY;
    t = e.timeStamp;
  });
  const end = (e: PointerEvent) => {
    if (!box || e.pointerId !== pointer) return;
    const el = box;
    box = null;
    if (moved && e.timeStamp - t < 60) glide(el, speed);
  };
  addEventListener('pointerup', end);
  addEventListener('pointercancel', end);
  // Letting go after a drag isn't a tap on whatever is under the finger.
  addEventListener(
    'click',
    (e) => {
      if (!moved || !(e.target instanceof Element) || !e.target.closest('#title, .sheet, #town'))
        return;
      moved = false;
      e.preventDefault();
      e.stopPropagation();
    },
    { capture: true },
  );
}
