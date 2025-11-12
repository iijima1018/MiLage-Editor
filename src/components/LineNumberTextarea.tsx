import React, { useRef, useMemo, useCallback } from 'react';

const LineNumberTextarea = ({ value, onChange, textareaRef, className, placeholder, highlightedLines = [], onContextMenu }: any) => {
  const lineNumbersRef = useRef(null);
  const containerRef = useRef(null);
  
  const lineCount = useMemo(() => value.split('\n').length, [value]);
  
  const handleScroll = useCallback((e: any) => {
    if (lineNumbersRef.current) {
      (lineNumbersRef.current as any).scrollTop = e.target.scrollTop;
    }
  }, []);
  
  const lineNumbers = useMemo(() => 
    Array.from({ length: lineCount }, (_: any, i: any) => {
      const isHighlighted = highlightedLines.includes(i);
      return (
        <div 
          key={i} 
          className={`text-right select-none leading-5 text-sm ${
            isHighlighted ? 'bg-yellow-300 text-gray-800' : 'text-gray-500'
          }`}
        >
          {i + 1}
        </div>
      );
    }), [lineCount, highlightedLines]);
  
  const highlightedBackground = useMemo(() => {
    if (highlightedLines.length === 0) return null;
    
    const lines = value.split('\n');
    return (
      <div 
        className="absolute top-0 left-0 pointer-events-none font-mono text-sm leading-5"
        style={{ 
          fontSize: '14px',
          lineHeight: '20px',
          padding: '16px 8px 16px 16px',
          zIndex: 1
        }}
      >
        {lines.map((line: any, index: any) => (
          <div 
            key={index}
            className={highlightedLines.includes(index) ? 'bg-yellow-300' : ''}
            style={{ minHeight: '20px' }}
          >
            {highlightedLines.includes(index) ? line : ''}
          </div>
        ))}
      </div>
    );
  }, [value, highlightedLines]);
  
  return (
    <div ref={containerRef} className="flex h-full rounded-lg overflow-hidden border border-gray-300 relative">
      <div 
        ref={lineNumbersRef}
        className="bg-gray-800 text-gray-400 p-4 pr-2 overflow-hidden min-w-12 relative z-10"
        style={{ 
          fontSize: '14px',
          fontFamily: 'monospace',
          lineHeight: '20px'
        }}
      >
        {lineNumbers}
      </div>
      
      {highlightedBackground}
      
      <textarea
        ref={textareaRef}
        value={value}
        onChange={onChange}
        onScroll={handleScroll}
        onContextMenu={onContextMenu}
        className={`flex-1 p-4 pl-2 text-sm font-mono resize-y bg-gray-900 text-green-400 overflow-auto leading-5 relative z-20 ${className}`}
        placeholder={placeholder}
        style={{ 
          fontSize: '14px',
          lineHeight: '20px',
          minHeight: '120px'
        }}
      />
    </div>
  );
};

export default LineNumberTextarea;
