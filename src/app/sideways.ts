// A phone held upright, and still a wide table (the switch `wide` of the prototype). A page can't turn a phone's screen on every
// phone, so the page puts the game in a frame and turns the frame. Inside it everything is as on a phone held sideways:
// the size of the window, where fingers are, and the style sheet all agree, and no other file has to know.
import { forgetTry, fromTry, readSwitches } from './prototype.ts';

const NAME = 'sideways',
  touch = () => navigator.maxTouchPoints > 0 || matchMedia('(any-pointer: coarse)').matches,
  phone = () => touch() && Math.min(screen.width, screen.height) < 1100;

/** The game stands upright on a phone, and only opening the page again can turn it. */
export const upright = () => self.name !== NAME && phone() && innerHeight > innerWidth;

/** Puts the game in a frame if it should lie on its side. Then this page has nothing more to do. */
export function sideways() {
  const wanted = () => readSwitches().wide;
  if (self.name === NAME || !phone()) return false;
  if (!(fromTry(location.search)?.wide ?? wanted())) return false;
  const box = document.createElement('div'),
    frame = document.createElement('iframe');
  box.id = 'sideways';
  frame.name = NAME;
  frame.title = document.title;
  frame.allow = 'autoplay; clipboard-write; fullscreen';
  frame.src = location.href;
  let on = true;
  const fit = () => {
    const s = getComputedStyle(box),
      [t, r, b, l] = [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map(parseFloat),
      w = box.clientWidth - l - r,
      h = box.clientHeight - t - b,
      turn = on && h > w;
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
  // The game in the frame has changed the switches: turn it back, or round again.
  addEventListener('storage', () => {
    forgetTry();
    on = wanted();
    fit();
  });
  return true;
}
