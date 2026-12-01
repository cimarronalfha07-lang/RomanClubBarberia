import { useLayoutEffect, useState, type RefObject } from 'react';

// Shared positioning for filters and calendars, including inside scrolling modals.
export function useDropdownPosition(open: boolean, anchor: RefObject<HTMLElement>, width = 0, height = 240, placement: 'auto' | 'below' = 'auto') {
  const [position, setPosition] = useState({ left: 8, top: 0, width: width || 200, maxHeight: height });
  useLayoutEffect(() => {
    if (!open) return;
    const reposition = () => {
      const box = anchor.current?.getBoundingClientRect();
      if (!box) return;
      const viewport = window.visualViewport;
      const top = viewport?.offsetTop || 0;
      const bottom = top + (viewport?.height || window.innerHeight);
      const screenWidth = document.documentElement.clientWidth;
      const panelWidth = Math.min(width || Math.max(box.width, 180), Math.max(0, screenWidth - 16));
      const below = Math.max(0, bottom - box.bottom - 12);
      const above = Math.max(0, box.top - top - 12);
      const up = placement === 'auto' && below < Math.min(height, 200) && above > below;
      const maxHeight = Math.min(height, up ? above : below);
      setPosition({
        left: Math.max(8, Math.min(box.left, screenWidth - panelWidth - 8)),
        top: up ? box.top - maxHeight - 6 : box.bottom + 6,
        width: panelWidth,
        maxHeight,
      });
    };
    reposition();
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    window.visualViewport?.addEventListener('resize', reposition);
    window.visualViewport?.addEventListener('scroll', reposition);
    return () => {
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
      window.visualViewport?.removeEventListener('resize', reposition);
      window.visualViewport?.removeEventListener('scroll', reposition);
    };
  }, [open, anchor, width, height, placement]);
  return position;
}
