import React, { useEffect, useRef, useState } from 'react';

interface MarqueeTextProps {
  text: string;
  className?: string;
  gapClassName?: string;
  minDurationSec?: number;
  maxDurationSec?: number;
}

/**
 * Renders single-line text normally when it fits its container.
 * When text exceeds the container width (scrollWidth > clientWidth),
 * automatically activates a smooth right-to-left marquee loop.
 */
export const MarqueeText: React.FC<MarqueeTextProps> = ({
  text,
  className = '',
  gapClassName = 'pr-14',
  minDurationSec = 9,
  maxDurationSec = 24,
}) => {
  const containerRef = useRef<HTMLSpanElement | null>(null);
  const measureRef = useRef<HTMLSpanElement | null>(null);
  const [isOverflowing, setIsOverflowing] = useState(false);

  const safeText = (text ?? '').toString();

  useEffect(() => {
    const checkOverflow = () => {
      const container = containerRef.current;
      const measure = measureRef.current;
      if (!container || !measure) return;
      const containerWidth = container.clientWidth;
      const textWidth = measure.scrollWidth;
      setIsOverflowing(containerWidth > 0 && textWidth > containerWidth + 2);
    };

    checkOverflow();

    const container = containerRef.current;
    if (!container) return;

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => checkOverflow());
      ro.observe(container);
    }
    window.addEventListener('resize', checkOverflow);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', checkOverflow);
    };
  }, [safeText]);

  const durationSec = Math.max(
    minDurationSec,
    Math.min(maxDurationSec, Math.round(safeText.length * 0.25))
  );

  return (
    <span
      ref={containerRef}
      title={safeText}
      className={`sanya-marquee-wrap align-bottom ${
        isOverflowing ? 'sanya-marquee-active' : ''
      } ${className}`}
    >
      {/* Hidden measurement probe so detection works accurately in both states */}
      <span
        ref={measureRef}
        aria-hidden="true"
        className="pointer-events-none invisible absolute left-0 top-0 whitespace-nowrap"
      >
        {safeText}
      </span>

      {isOverflowing ? (
        <span
          className="sanya-marquee-track"
          style={{ '--marquee-duration': `${durationSec}s` } as React.CSSProperties}
        >
          <span className={gapClassName}>{safeText}</span>
          <span className={gapClassName} aria-hidden="true">
            {safeText}
          </span>
        </span>
      ) : (
        <span className="block truncate">{safeText}</span>
      )}
    </span>
  );
};
