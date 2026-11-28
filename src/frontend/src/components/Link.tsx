import { useCallback, useLayoutEffect, useRef, type AnchorHTMLAttributes, type MouseEvent } from "react";
import { navigate } from "@/lib/router";

/**
 * An `<a>` that navigates in place; modified clicks still open a new tab as the browser intends.
 *
 * A link that sits among the words of a sentence is marked `data-in-text`: the token layer then draws it inline, with
 * its tap area grown by an invisible `::after` rather than by its own height — so a link styled to stand alone (a
 * thumb's height on a touch screen) never tears apart the line spacing of the sentence it was put into.
 */
export function Link({ href, onClick, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  const ref = useRef<HTMLAnchorElement>(null);
  const handle = useCallback(
    (event: MouseEvent<HTMLAnchorElement>) => {
      onClick?.(event);
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate(href);
    },
    [href, onClick],
  );
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (inText(el)) el.setAttribute("data-in-text", "");
    else el.removeAttribute("data-in-text");
  });
  return <a ref={ref} href={href} onClick={handle} {...props} />;
}

/** Whether `el` is a word in running text: words of its own beside it, in the element that holds it. */
function inText(el: HTMLElement): boolean {
  const parent = el.parentElement;
  if (!parent) return false;
  for (const node of parent.childNodes) if (node !== el && node.nodeType === 3 && /\S/.test(node.textContent ?? "")) return true;
  return false;
}
