'use client';

import { useEffect, useRef, type PointerEvent, type ReactNode } from 'react';

export interface Interactive3DCardProps {
  children: ReactNode;
  className?: string;
  maxTilt?: number;
}

/** Track an actual pointer only. A resting card has no animation loop. */
export default function Interactive3DCard({ children, className = '', maxTilt = 5 }: Interactive3DCardProps) {
  const card = useRef<HTMLDivElement>(null);
  const frame = useRef<number | null>(null);
  const pointer = useRef({ x: 0, y: 0 });

  const reset = () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    card.current?.style.removeProperty('--card-tilt-x');
    card.current?.style.removeProperty('--card-tilt-y');
  };

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const resetIfInactive = () => { if (document.hidden || (reduced.matches && !document.documentElement.classList.contains('motion-override'))) reset(); };
    document.addEventListener('visibilitychange', resetIfInactive);
    reduced.addEventListener('change', resetIfInactive);
    return () => {
      reset();
      document.removeEventListener('visibilitychange', resetIfInactive);
      reduced.removeEventListener('change', resetIfInactive);
    };
  }, []);

  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || document.hidden || document.documentElement.classList.contains('no-animations')
      || !window.matchMedia('(hover: hover) and (pointer: fine)').matches
      || (window.matchMedia('(prefers-reduced-motion: reduce)').matches && !document.documentElement.classList.contains('motion-override'))) return;
    pointer.current = { x: event.clientX, y: event.clientY };
    if (frame.current !== null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      const element = card.current;
      if (!element) return;
      const bounds = element.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const tilt = Math.min(Math.max(maxTilt, 0), 6);
      const x = Math.max(-.5, Math.min(.5, (pointer.current.x - bounds.left) / bounds.width - .5));
      const y = Math.max(-.5, Math.min(.5, (pointer.current.y - bounds.top) / bounds.height - .5));
      element.style.setProperty('--card-tilt-x', `${-y * tilt}deg`);
      element.style.setProperty('--card-tilt-y', `${x * tilt}deg`);
    });
  };

  return <div ref={card} className={`interactive-tilt-card ${className}`} onPointerMove={move} onPointerLeave={reset} onPointerCancel={reset}>{children}</div>;
}
