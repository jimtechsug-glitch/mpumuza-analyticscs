import React, { useRef, useState, useLayoutEffect } from 'react';

/**
 * A4ViewportScaler
 * Wraps the fixed-size 794×1123 A4 shell and applies a CSS scale() transform
 * so the card always fits within the available viewport width.
 */
export default function A4ViewportScaler({ a4Width = 794, a4Height = 1123, children }) {
  const outerRef = useRef(null);
  const [vpScale, setVpScale] = useState(1);

  useLayoutEffect(() => {
    if (!outerRef.current) return;
    const calc = () => {
      const avail = outerRef.current.getBoundingClientRect().width || outerRef.current.offsetWidth;
      if (!avail) return;
      setVpScale(Math.min(1, avail / a4Width));
    };
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(outerRef.current);
    return () => ro.disconnect();
  }, [a4Width]);

  return (
    <div
      ref={outerRef}
      style={{
        width: '100%',
        height: `${Math.round(a4Height * vpScale)}px`,
        display: 'flex',
        justifyContent: 'center',
      }}
    >
      <div
        style={{
          transformOrigin: 'top center',
          transform: `scale(${vpScale})`,
          width: `${a4Width}px`,
          height: `${a4Height}px`,
          flexShrink: 0,
        }}
      >
        {children}
      </div>
    </div>
  );
}
