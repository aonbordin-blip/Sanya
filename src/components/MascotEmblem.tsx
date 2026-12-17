import React from 'react';

interface MascotEmblemProps {
  size?: 'header' | 'desktop-header';
  alt?: string;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<MascotEmblemProps['size']>, string> = {
  header: 'h-14 w-auto -my-2',
  'desktop-header': 'h-12 w-auto',
};

export const MascotEmblem: React.FC<MascotEmblemProps> = ({
  size = 'header',
  alt = 'อุ่นใจ ให้ยืม',
  className = '',
}) => {
  return (
    <span
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${className}`}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-[-18%] rounded-full bg-[radial-gradient(circle,rgba(246,200,95,0.28)_0%,rgba(56,189,248,0.14)_56%,transparent_78%)] blur-[5px]"
      />
      <img
        src="/mascot-full-thumbs-up.png?v=1"
        alt={alt}
        draggable={false}
        className={`relative z-10 object-contain drop-shadow-[0_4px_10px_rgba(2,18,52,0.48)] ${SIZE_CLASSES[size]}`}
      />
    </span>
  );
};
