// Finding things on the page.
export const $ = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!,
  $$ = <T extends HTMLElement = HTMLElement>(q: string) => [...document.querySelectorAll<T>(q)];
