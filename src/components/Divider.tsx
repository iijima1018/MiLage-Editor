import React, { useRef, useCallback } from 'react';

const Divider = ({ orientation = 'horizontal', onResize, style }: any) => {
  const dividerRef = useRef(null);
  const isHorizontal = orientation === 'horizontal';
  const dragging = useRef(false);
  const startPos = useRef(0);
  const lastDelta = useRef(0);

  const handleMouseDown = useCallback((e: any) => {
    dragging.current = true;
    startPos.current = isHorizontal ? e.clientY : e.clientX;
    lastDelta.current = 0;
    document.body.style.cursor = isHorizontal ? 'row-resize' : 'col-resize';
    document.body.style.userSelect = 'none';

    const handleMouseMove = (ev: MouseEvent) => {
      if (!dragging.current) return;
      const current = isHorizontal ? (ev as any).clientY : (ev as any).clientX;
      const delta = current - startPos.current;
      const incremental = delta - lastDelta.current;
      lastDelta.current = delta;
      if (typeof onResize === 'function') onResize(incremental);
    };

    const handleMouseUp = () => {
      dragging.current = false;
      document.body.style.cursor = 'default';
      document.body.style.userSelect = 'auto';
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    e.preventDefault();
  }, [isHorizontal, onResize]);

  const dividerClass = isHorizontal
    ? 'cursor-row-resize h-3 w-full bg-gray-200 hover:bg-gray-300 transition-colors'
    : 'cursor-col-resize w-3 h-full bg-gray-200 hover:bg-gray-300 transition-colors';

  const indicatorClass = isHorizontal ? 'w-12 h-1' : 'h-12 w-1';

  return (
    <div
      ref={dividerRef}
      className={`${dividerClass}`}
      onMouseDown={handleMouseDown}
      style={style}
    >
      <div className={`${indicatorClass} bg-gray-400`} />
    </div>
  );
};

export default Divider;
