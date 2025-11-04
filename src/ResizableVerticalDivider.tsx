import React, { useRef } from 'react';

interface ResizableVerticalDividerProps {
  onResize: (deltaY: number) => void;
}

const ResizableVerticalDivider: React.FC<ResizableVerticalDividerProps> = ({ onResize }) => {
  const dragging = useRef(false);
  const lastY = useRef(0);

  const handleMouseDown = (e: React.MouseEvent) => {
    dragging.current = true;
    lastY.current = e.clientY;
    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';

    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (!dragging.current) return;
      const deltaY = moveEvent.clientY - lastY.current;
      lastY.current = moveEvent.clientY;
      onResize(deltaY);
    };

    const handleMouseUp = () => {
      dragging.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  return (
    <div
      className="h-2 w-full cursor-row-resize bg-gray-200 hover:bg-gray-300 flex items-center justify-center"
      onMouseDown={handleMouseDown}
    >
      <div className="w-12 h-1 bg-gray-400 rounded" />
    </div>
  );
};

export default ResizableVerticalDivider;
