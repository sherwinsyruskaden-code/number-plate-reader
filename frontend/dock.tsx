/** The floating dock. Its marker is a drop of light that stretches, thins and lands. */
import { useLayoutEffect, useRef } from "react";
import { calm } from "./scene";
import { Icon } from "./ui";

type Item = { name: string; href: string; icon: string };

/** Outline of a drop between two centres on one axis, thinner the further it is stretched. */
function drop(a: number, b: number, long: number, wide: number) {
  const [lo, hi] = a < b ? [a, b] : [b, a];
  const reach = hi - lo;
  const half = wide / 2,
    end = long / 2;
  const pinch = half * Math.min(0.62, reach / 190);
  const r = Math.min(18, half);
  const top = lo - end,
    low = hi + end,
    mid = (top + low) / 2;
  const waist = half - pinch;
  return (
    `M${half - r} ${top}Q${half} ${top} ${half} ${top + r}` +
    `C${half} ${top + long * 0.7} ${waist} ${mid - reach * 0.2} ${waist} ${mid}` +
    `C${waist} ${mid + reach * 0.2} ${half} ${low - long * 0.7} ${half} ${low - r}` +
    `Q${half} ${low} ${half - r} ${low}H${r - half}Q${-half} ${low} ${-half} ${low - r}` +
    `C${-half} ${low - long * 0.7} ${-waist} ${mid + reach * 0.2} ${-waist} ${mid}` +
    `C${-waist} ${mid - reach * 0.2} ${-half} ${top + long * 0.7} ${-half} ${top + r}` +
    `Q${-half} ${top} ${r - half} ${top}Z`
  );
}

export function Dock({ items, current }: { items: Item[]; current: string }) {
  const nav = useRef<HTMLElement>(null);
  const path = useRef<SVGPathElement>(null);
  const spring = useRef<{ a: number; b: number; va: number; vb: number }>(null);

  useLayoutEffect(() => {
    let request = 0,
      last = 0;
    const settle = (animate: boolean) => {
      cancelAnimationFrame(request);
      const link = nav.current?.querySelector<HTMLElement>("[aria-current]");
      if (!link || !nav.current || !path.current) return;
      const flat = nav.current.offsetWidth > nav.current.offsetHeight;
      const goal = flat
        ? link.offsetLeft + link.offsetWidth / 2
        : link.offsetTop + link.offsetHeight / 2;
      const across = flat
        ? link.offsetTop + link.offsetHeight / 2
        : link.offsetLeft + link.offsetWidth / 2;
      const long = flat ? link.offsetWidth : link.offsetHeight;
      const wide = flat ? link.offsetHeight : link.offsetWidth;
      const paint = (a: number, b: number) => {
        path.current!.setAttribute("d", drop(a, b, long, wide));
        path.current!.setAttribute(
          "transform",
          flat
            ? `translate(0 ${across}) rotate(-90) scale(-1 1)`
            : `translate(${across} 0)`,
        );
      };
      const s = (spring.current ||= { a: goal, b: goal, va: 0, vb: 0 });
      if (!animate || calm()) {
        Object.assign(s, { a: goal, b: goal, va: 0, vb: 0 });
        return paint(goal, goal);
      }
      last = performance.now();
      const step = (time: number) => {
        const dt = Math.min(0.03, Math.max(0.001, (time - last) / 1000));
        last = time;
        // The front runs ahead; the tail is heavier and catches up.
        s.va += ((goal - s.a) * 420 - s.va * 34) * dt;
        s.a += s.va * dt;
        s.vb += ((goal - s.b) * 170 - s.vb * 23) * dt;
        s.b += s.vb * dt;
        const left =
          Math.abs(goal - s.a) + Math.abs(goal - s.b) + Math.abs(s.vb) / 60;
        if (left < 0.4) {
          Object.assign(s, { a: goal, b: goal, va: 0, vb: 0 });
          return paint(goal, goal);
        }
        paint(s.a, s.b);
        request = requestAnimationFrame(step);
      };
      request = requestAnimationFrame(step);
    };
    settle(!!spring.current);
    let first = true;
    const watch = new ResizeObserver(() => {
      if (!first) settle(false);
      first = false;
    });
    watch.observe(nav.current!);
    return () => {
      cancelAnimationFrame(request);
      watch.disconnect();
    };
  }, [current]);

  return (
    <nav ref={nav} className="dock glass" aria-label="Main">
      <svg className="drop" aria-hidden>
        <path ref={path} />
      </svg>
      {items.map((i) => (
        <a
          key={i.name}
          href={i.href}
          aria-current={current === i.name ? "page" : undefined}
        >
          <Icon name={i.icon} size={21} />
          <span>{i.name}</span>
        </a>
      ))}
    </nav>
  );
}
