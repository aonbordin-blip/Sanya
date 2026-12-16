/**
 * Global GPU-composited press ripple overlay for buttons and interactive controls.
 * Uses a fixed pointer-events-none portal clipped to the control's exact border-radius
 * so overflowing badges/tooltips inside buttons are never clipped.
 */
export function setupGlobalButtonEffects(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => undefined;
  }

  const prefersReducedMotion = () =>
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  const handlePointerDown = (event: PointerEvent) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    if (prefersReducedMotion()) return;

    const target = event.target;
    if (!(target instanceof Element)) return;

    const control = target.closest<HTMLElement>(
      'button:not(:disabled), [role="button"]:not([aria-disabled="true"]), a[data-ripple="true"]'
    );
    if (!control) return;
    if (control.dataset.noRipple === 'true') return;

    const rect = control.getBoundingClientRect();
    if (rect.width < 12 || rect.height < 12) return;

    const computed = window.getComputedStyle(control);
    const radius = computed.borderRadius || '16px';

    // Determine light vs dark ripple tint from button classes / computed background
    const cls = typeof control.className === 'string' ? control.className : '';
    const isVibrantOrDark =
      cls.includes('royal-btn') ||
      cls.includes('glass-btn-primary') ||
      cls.includes('glass-btn-navy') ||
      cls.includes('bg-[#0866D8]') ||
      cls.includes('bg-[#062B59]') ||
      cls.includes('bg-red-600') ||
      cls.includes('bg-amber-600') ||
      cls.includes('bg-emerald-600') ||
      cls.includes('bg-white/15');

    const localX =
      event.clientX > 0 || event.clientY > 0
        ? event.clientX - rect.left
        : rect.width / 2;
    const localY =
      event.clientX > 0 || event.clientY > 0
        ? event.clientY - rect.top
        : rect.height / 2;

    const maxDistX = Math.max(localX, rect.width - localX);
    const maxDistY = Math.max(localY, rect.height - localY);
    const diameter = Math.ceil(Math.hypot(maxDistX, maxDistY) * 2.15);

    const portal = document.createElement('div');
    portal.className = 'sanya-ripple-portal';
    portal.style.left = `${rect.left}px`;
    portal.style.top = `${rect.top}px`;
    portal.style.width = `${rect.width}px`;
    portal.style.height = `${rect.height}px`;
    portal.style.borderRadius = radius;

    const wave = document.createElement('span');
    wave.className = isVibrantOrDark
      ? 'sanya-ripple-wave sanya-ripple-wave-light'
      : 'sanya-ripple-wave sanya-ripple-wave-brand';
    wave.style.width = `${diameter}px`;
    wave.style.height = `${diameter}px`;
    wave.style.left = `${localX - diameter / 2}px`;
    wave.style.top = `${localY - diameter / 2}px`;

    portal.appendChild(wave);
    document.body.appendChild(portal);

    window.setTimeout(() => {
      portal.remove();
    }, 520);
  };

  document.addEventListener('pointerdown', handlePointerDown, { passive: true });
  return () => {
    document.removeEventListener('pointerdown', handlePointerDown);
  };
}
