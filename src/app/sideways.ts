// A phone held upright, and still a wide table. A page can't turn a phone's screen on every
// phone, so the page puts the game in a frame and turns the frame. Inside it everything is as on a phone held sideways:
// the size of the window, where fingers are, and the style sheet all agree, and no other file has to know.
const NAME = 'sideways',
  /** Fingers, and no mouse. Some phones say that they have one, but not that it is what they are used with. */
  phone = () =>
    matchMedia('(pointer: coarse)').matches ||
    (navigator.maxTouchPoints > 0 && !matchMedia('(any-hover: hover)').matches);

/** Puts the game in a frame, on a phone. Then this page has nothing more to do. */
export function sideways() {
  if (self.name === NAME || !phone()) return false;
  const box = document.createElement('div'),
    frame = document.createElement('iframe');
  box.id = 'sideways';
  frame.name = NAME;
  frame.title = document.title;
  frame.allow = 'autoplay; clipboard-write; fullscreen';
  frame.src = location.href;
  frame.addEventListener('load', () => frame.focus()); // or the keys of a keyboard would stay out here
  const fit = () => {
    const s = getComputedStyle(box),
      [t, r, b, l] = [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map(parseFloat),
      w = box.clientWidth - l - r,
      h = box.clientHeight - t - b,
      turn = h > w;
    Object.assign(frame.style, {
      left: `${l}px`,
      top: `${t}px`,
      width: `${turn ? h : w}px`,
      height: `${turn ? w : h}px`,
      transform: turn ? `translateX(${w}px) rotate(90deg)` : 'none',
    });
  };
  box.append(frame);
  document.body.append(box);
  fit();
  addEventListener('resize', fit);
  return true;
}
