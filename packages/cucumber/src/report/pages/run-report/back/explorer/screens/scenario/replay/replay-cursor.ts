import type { ReplayPoint } from './replay-animation';

export class ReplayCursor {
  constructor(
    private readonly element: SVGElement,
    private readonly stage: HTMLElement,
    private readonly scale: () => number,
    private readonly pathAt: (from: ReplayPoint, to: ReplayPoint, progress: number) => ReplayPoint,
  ) {}

  // None where nobody is known to point. An SVG element has no `hidden` property: the attribute itself is set.
  place(point: ReplayPoint | null, pressed?: boolean): void {
    if (!point) {
      this.element.setAttribute('hidden', '');
      return;
    }
    const scale = this.scale();
    this.element.removeAttribute('hidden');
    this.element.style.transform = `translate(${point.x * scale}px, ${point.y * scale}px)`;
    this.element.classList.toggle('rp-cursor-down', !!pressed);
  }

  ripple(point: ReplayPoint): void {
    const scale = this.scale();
    const ripple = document.createElement('div');
    ripple.className = 'rp-ripple';
    Object.assign(ripple.style, { left: `${point.x * scale}px`, top: `${point.y * scale}px` });
    this.stage.appendChild(ripple);
    setTimeout(() => ripple.remove(), 600);
  }

  move(from: ReplayPoint, to: ReplayPoint, duration: number, alive: () => boolean, onStep: (cursor: ReplayPoint) => void, pressed?: boolean): Promise<void> {
    const start = performance.now();
    return new Promise((resolve) => {
      const tick = (now: number) => {
        if (!alive()) {
          resolve();
          return;
        }
        const progress = (now - start) / duration;
        const cursor = this.pathAt(from, to, progress);
        this.place(cursor, pressed);
        onStep(cursor);
        if (progress < 1) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });
  }
}
