import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

// Stores last measured indicator rect per persistKey so even cross-mounted
// switchers (e.g. B2B SalesPipeline <-> B2C BookingHub) glide seamlessly.
const PERSISTED_INDICATOR_RECTS = new Map();

export function SlidingTabsTrack({
  activeKey,
  persistKey = "",
  className = "",
  indicatorClassName = "rounded-xl bg-brand shadow-xs",
  children,
  ...rest
}) {
  const containerRef = useRef(null);
  const hasMeasuredRef = useRef(false);
  const rafRef = useRef(null);
  const [indicator, setIndicator] = useState({
    left: 0,
    top: 0,
    width: 0,
    height: 0,
    ready: false,
    animate: false,
  });

  const measure = useCallback(
    (allowAnimate) => {
      const container = containerRef.current;
      if (!container) return null;
      const activeEl = container.querySelector('[data-sliding-active="true"]');
      if (!activeEl) {
        setIndicator((prev) => (prev.ready ? { ...prev, ready: false } : prev));
        return null;
      }

      const nextRect = {
        left: activeEl.offsetLeft,
        top: activeEl.offsetTop,
        width: activeEl.offsetWidth,
        height: activeEl.offsetHeight,
      };
      if (nextRect.width <= 0 || nextRect.height <= 0) return null;

      if (persistKey) {
        PERSISTED_INDICATOR_RECTS.set(persistKey, { ...nextRect, ts: Date.now() });
      }

      setIndicator((prev) => {
        if (
          prev.ready &&
          prev.left === nextRect.left &&
          prev.top === nextRect.top &&
          prev.width === nextRect.width &&
          prev.height === nextRect.height
        ) {
          return prev;
        }
        return {
          ...nextRect,
          ready: true,
          animate: Boolean(allowAnimate),
        };
      });
      return nextRect;
    },
    [persistKey]
  );

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    if (!hasMeasuredRef.current) {
      hasMeasuredRef.current = true;
      const persisted = persistKey ? PERSISTED_INDICATOR_RECTS.get(persistKey) : null;
      const isFreshPersisted = Boolean(persisted && Date.now() - persisted.ts < 1500);
      const activeEl = container.querySelector('[data-sliding-active="true"]');

      if (
        isFreshPersisted &&
        activeEl &&
        activeEl.offsetWidth > 0 &&
        (Math.abs(persisted.left - activeEl.offsetLeft) > 1 ||
          Math.abs(persisted.top - activeEl.offsetTop) > 1 ||
          Math.abs(persisted.width - activeEl.offsetWidth) > 1)
      ) {
        // Start from the previous switcher's exact pill geometry, then morph smoothly to the new tab
        setIndicator({
          left: persisted.left,
          top: persisted.top,
          width: persisted.width,
          height: persisted.height,
          ready: true,
          animate: false,
        });
        rafRef.current = requestAnimationFrame(() => {
          rafRef.current = requestAnimationFrame(() => {
            measure(true);
          });
        });
        return () => {
          if (rafRef.current) cancelAnimationFrame(rafRef.current);
        };
      }

      measure(false);
      return undefined;
    }

    measure(true);
    return undefined;
  }, [activeKey, persistKey, measure]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const handleResize = () => {
      measure(false);
    };

    let ro = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(handleResize);
      ro.observe(container);
      const activeEl = container.querySelector('[data-sliding-active="true"]');
      if (activeEl) ro.observe(activeEl);
    }

    window.addEventListener("resize", handleResize);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener("resize", handleResize);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [activeKey, measure]);

  return (
    <div ref={containerRef} className={`relative ${className}`} {...rest}>
      <span
        aria-hidden="true"
        className={`sliding-tab-indicator pointer-events-none absolute left-0 top-0 z-0 ${indicatorClassName} ${
          indicator.ready ? "opacity-100" : "opacity-0"
        }`}
        style={{
          width: `${indicator.width}px`,
          height: `${indicator.height}px`,
          transform: `translate3d(${indicator.left}px, ${indicator.top}px, 0)`,
          transition: indicator.animate
            ? "transform 320ms cubic-bezier(0.22, 1, 0.36, 1), width 320ms cubic-bezier(0.22, 1, 0.36, 1), height 320ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease"
            : "none",
        }}
      />
      {children}
    </div>
  );
}
