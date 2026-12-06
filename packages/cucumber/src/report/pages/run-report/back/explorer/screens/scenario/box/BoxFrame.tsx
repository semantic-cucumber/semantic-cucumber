import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { cardsBeyond, fitScale } from './box-fit';
import { usePageContext } from '../../../../../../../shell/start/page-context';

const FRAMED = 'usecaseBox';
const NOT_GRABBED = 'button, a, select, input, [data-pl], [data-zoom-idx], .uc-core, .gk-sys-cl, .xs-reveal';

interface Framing {
  readonly beyond: number;
  readonly scale: number;
  readonly fits: boolean;
}

/** How much of the drawing is out of sight, measured in the frame as it is laid out. */
function framingOf(frame: HTMLElement, scale: number): Framing {
  const frameLeft = frame.getBoundingClientRect().left;
  const spans = Array.from(frame.querySelectorAll('.uc-card, .uc-xcard, .uc-core'))
    .map((card) => {
      const bounds = card.getBoundingClientRect();
      return { left: bounds.left - frameLeft, right: bounds.right - frameLeft };
    })
    .filter((span) => span.right > span.left);
  return { beyond: cardsBeyond(spans, frame.clientWidth), scale, fits: !(frame.scrollWidth > frame.clientWidth + 1) };
}

/**
 * The frame of the explorer's drawing, Box, sequence or replay: what it hides to the right, its fit to the
 * width and back to real size, the hand that pans it when it overflows.
 */
export function BoxFrame() {
  const { translateKey, commands } = usePageContext();
  const [framing, setFraming] = useState<Framing>({ beyond: 0, scale: 1, fits: true });
  const scale = useRef(1);
  const refresh = useRef<() => void>(() => undefined);
  const more = useRef<HTMLButtonElement>(null);
  const frame = () => document.getElementById(FRAMED) as HTMLElement;
  // The sequence and the replay are still drawn by the page in the same container: the scale goes to whatever it holds.
  const applyScale = (element: HTMLElement) =>
    Array.from(element.children).forEach((child) => ((child as HTMLElement).style.zoom = scale.current === 1 ? '' : String(scale.current)));
  const rescaled = () => {
    refresh.current();
    commands['drawBoxWires']?.();
  };
  useLayoutEffect(() => {
    const element = frame();
    let refreshing = false;
    const hint = () => {
      const measured = framingOf(element, scale.current);
      element.classList.toggle('more-right', measured.beyond > 0);
      setFraming(measured);
    };
    // Toggling `pannable` would call the observers back, and freeze the tab: one refresh at a time.
    refresh.current = () => {
      if (refreshing) return;
      refreshing = true;
      applyScale(element);
      const over = element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1;
      element.classList.toggle('pannable', over);
      if (!over) element.classList.remove('panning');
      hint();
      refreshing = false;
    };
    let down = false;
    let startX = 0;
    let startY = 0;
    let startLeft = 0;
    let startTop = 0;
    const grab = (event: MouseEvent) => {
      if (event.button !== 0 || !element.classList.contains('pannable')) return;
      if ((event.target as Element).closest(NOT_GRABBED)) return;
      down = true;
      startX = event.clientX;
      startY = event.clientY;
      startLeft = element.scrollLeft;
      startTop = element.scrollTop;
      element.classList.add('panning');
      event.preventDefault();
    };
    const pan = (event: MouseEvent) => {
      if (!down) return;
      element.scrollLeft = startLeft - (event.clientX - startX);
      element.scrollTop = startTop - (event.clientY - startY);
    };
    const release = () => {
      if (!down) return;
      down = false;
      element.classList.remove('panning');
    };
    const onRefresh = () => refresh.current();
    element.addEventListener('scroll', hint);
    const resized = new ResizeObserver(onRefresh);
    resized.observe(element);
    // Not `class`: the refresh changes it, and would call itself back without end.
    const mutated = new MutationObserver(onRefresh);
    mutated.observe(element, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    window.addEventListener('resize', onRefresh);
    element.addEventListener('mousedown', grab);
    window.addEventListener('mousemove', pan);
    window.addEventListener('mouseup', release);
    refresh.current();
    return () => {
      element.removeEventListener('scroll', hint);
      resized.disconnect();
      mutated.disconnect();
      window.removeEventListener('resize', onRefresh);
      element.removeEventListener('mousedown', grab);
      window.removeEventListener('mousemove', pan);
      window.removeEventListener('mouseup', release);
    };
  }, []);
  const realSizeHidden = framing.scale === 1;
  const fitHidden = framing.scale !== 1 || framing.fits;
  useLayoutEffect(() => {
    more.current!.parentElement!.hidden = framing.beyond === 0 && realSizeHidden && fitHidden;
  });
  const fit = () => {
    const element = frame();
    scale.current = 1;
    applyScale(element);
    scale.current = fitScale(element.scrollWidth, element.clientWidth);
    element.scrollLeft = 0;
    rescaled();
  };
  const realSize = () => {
    scale.current = 1;
    rescaled();
  };
  return (
    <>
      <button
        ref={more}
        type="button"
        class="box-more"
        id="boxMore"
        hidden={framing.beyond === 0}
        onClick={() => frame().scrollTo({ left: frame().scrollWidth, behavior: 'smooth' })}
      >
        {translateKey('box.moreRight', { count: framing.beyond })}
      </button>
      <button type="button" id="boxFitBtn" data-i18n="box.fit" hidden={fitHidden} onClick={fit}>
        {translateKey('box.fit')}
      </button>
      <button type="button" id="boxRealSize" data-i18n="box.realSize" hidden={realSizeHidden} onClick={realSize}>
        {translateKey('box.realSize')}
      </button>
    </>
  );
}
