import { useState, useEffect, useRef, useCallback, useMemo, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { 
  ChevronLeft, 
  ChevronRight, 
  Plus, 
  Trash2, 
  Copy, 
  Move, 
  Type, 
  Image, 
  List, 
  Bold, 
  Italic, 
  Underline,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Palette,
  Settings,
  Play,
  Save,
  Download,
  Upload,
  Search,
  ZoomIn,
  ZoomOut,
  Pause
} from 'lucide-react';

// ==================== ユーティリティ関数 ====================

// マークダウンをパースしてスライドに変換する関数
const parseMarkdown = (markdown: any) => {
  return markdown.split('---').map((slideContent: any, index: any) => {
    // Do NOT trim here: preserve user's leading/trailing blank lines so
    // round-trip editing between markdown <-> slide-content doesn't change spacing.
    const raw = slideContent;
    let processed = raw
      .replace(/^# (.+)$/gm, '<h1 class="text-4xl font-bold mb-4 text-blue-800">$1</h1>')
      .replace(/^## (.+)$/gm, '<h2 class="text-3xl font-semibold mb-3 text-blue-700">$1</h2>')
      .replace(/^### (.+)$/gm, '<h3 class="text-2xl font-medium mb-2 text-blue-600">$1</h3>')
      .replace(/\*\*(.+?)\*\*/g, '<strong class="font-bold">$1</strong>')
      .replace(/\*(.+?)\*/g, '<em class="italic">$1</em>');

    // ordered list with parenthesis, e.g. `1) item`
    processed = processed.replace(/^(\d+)\)\s+(.+)$/gm, (_m: string, num: string, txt: string) => {
      return `<li class="mb-1 ordered-paren">${num}) ${txt}</li>`;
    });

    // ordered list with dot, e.g. `1. item` — keep text only, ol will provide numbering
    processed = processed.replace(/^(\d+)\.\s+(.+)$/gm, (_m: string, num: string, txt: string) => {
      return `<li class="mb-1 ordered-dot">${txt}</li>`;
    });

    // unordered list markers (-, *)
    processed = processed.replace(/^\* (.+)$/gm, '<li class="mb-1">$1</li>')
      .replace(/^- (.+)$/gm, '<li class="mb-1">$1</li>');

    // support image markdown: ![alt](url)
    processed = processed.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_m: string, alt: string, url: string) => {
      const safeUrl = url || '';
      const safeAlt = (alt || '').replace(/"/g, '&quot;');
      return `<img src="${safeUrl}" alt="${safeAlt}" style="max-width:100%;" />`;
    });

    // support shape placeholder: <!--shape id=... type=rectangle w=160 h=100 fill=%23e5e7eb stroke=%23374151-->
    processed = processed.replace(/<!--\s*shape\s+([^>]+?)\s*-->/g, (_m: string, attrStr: string) => {
      try {
        const attrs: Record<string,string> = {};
        attrStr.trim().split(/\s+/).forEach(pair => {
          const eq = pair.indexOf('=');
          if (eq === -1) return;
          const k = pair.substring(0, eq);
          let v = pair.substring(eq + 1);
          // remove surrounding quotes if present
          if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith('\'') && v.endsWith('\''))) {
            v = v.substring(1, v.length - 1);
          }
          // decode if encoded
          try { v = decodeURIComponent(v); } catch (e) {}
          attrs[k] = v;
        });

        const id = attrs.id || `shape_${Date.now()}`;
        const type = (attrs.type || 'rectangle').toLowerCase();
        const w = attrs.w || attrs.width || '160';
        const h = attrs.h || attrs.height || '100';
        const fill = attrs.fill || '#e5e7eb';
        const stroke = attrs.stroke || '#374151';

        let svg = '';
        if (type === 'circle') {
          svg = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg"><circle cx="${Number(w)/2}" cy="${Number(h)/2}" r="${Math.max(0, Math.min(Number(w),Number(h))/2 - 8)}" fill="${fill}" stroke="${stroke}"/></svg>`;
        } else if (type === 'triangle') {
          svg = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg"><polygon points="${Number(w)/2},12 ${Number(w)-12},${Number(h)-12} 12,${Number(h)-12}" fill="${fill}" stroke="${stroke}"/></svg>`;
        } else {
          svg = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg"><rect width="${w}" height="${h}" fill="${fill}" stroke="${stroke}"/></svg>`;
        }

        return `<div class="shape" data-shape-id="${id}">${svg}</div>`;
      } catch (e) {
        return '';
      }
    });

    // Preserve paragraphs and explicit blank lines: convert double newlines to a visible gap
    // while keeping single newlines as line breaks within a paragraph.
    processed = processed.split(/\n{2,}/g).map(block => block.replace(/\n/g, '<br/>')).join('<br/><br/>');

    // remove accidental <br/> that were inserted between list items so they remain adjacent
    // e.g. turn '</li><br/><li...' back into '</li><li...'
    processed = processed.replace(/<\/li>\s*<br\s*\/?>(\s*)<li/g, '</li><li');

    // 連続する <li> 要素を適切に <ul> または <ol> でラップしてリスト表示を整える
    processed = processed.replace(/((?:<li class="mb-1"[\s\S]*?<\/li>\s*)+)/g, (match: string) => {
      // if any li in the group is marked ordered-dot, wrap as <ol> (numeric dot style)
      if (match.indexOf('ordered-dot') !== -1) {
        return `<ol style="list-style-type:decimal;margin:0;padding-left:1.25rem" class="ml-6 list-decimal space-y-1">${match}</ol>`;
      }
      // if any li in the group is marked ordered-paren, wrap as <ol> but disable default markers
      if (match.indexOf('ordered-paren') !== -1) {
        return `<ol style="list-style-type:none;margin:0;padding-left:1.25rem" class="ml-6 space-y-1">${match}</ol>`;
      }
      return `<ul class="ml-6 list-disc space-y-1">${match}</ul>`;
    });

    return {
      id: index,
      content: raw,
      html: `<div class="slide-content h-full">${processed}</div>`
    };
  });
};
// スライドの開始行を計算
const calculateSlideStartLine = (slideIndex: any, markdown: any) => {
  const slideMarkdowns = markdown.split('---');
  return slideMarkdowns
    .slice(0, slideIndex)
  .reduce((acc: any, slide: any) => acc + slide.split('\n').length + 1, 0);
};

// テキスト内容の新しい位置を検索
const findTextPosition = (lines: any, textContent: any) => {
  const searchLines = textContent.split('\n');
  const firstLine = searchLines[0]?.trim();
  
  if (!firstLine) return -1;
  
  // 完全一致を最初に試す
  const exactMatchIndex = lines.findIndex((_: any, i: any) => {
    if (i > lines.length - searchLines.length) return false;
    return searchLines.every((searchLine: any, j: any) => 
      lines[i + j]?.trim() === searchLine?.trim()
    );
  });
  
  if (exactMatchIndex !== -1) return exactMatchIndex;
  
  // 部分一致で検索
  return lines.findIndex((line: any) => 
    line.includes(firstLine) || firstLine.includes(line.trim())
  );
};

// ==================== スタイル定数 ====================

const styles = {
  button: {
    base: "p-2 hover:bg-gray-100 rounded tooltip",
    primary: "bg-green-50 hover:bg-green-100",
    danger: "text-red-600 hover:bg-red-50"
  },
  panel: {
    divider: "border-r border-gray-200 pr-3"
  },
  slide: {
    thumbnail: "relative flex-shrink-0 border rounded-lg bg-white shadow p-2 w-32 h-24 cursor-pointer overflow-hidden transition-all hover:shadow-md",
    selected: "border-blue-500 ring-2 ring-blue-300",
    notSelected: "border-gray-300"
  },
  semantic: {
    rowBase: "transition-colors",
    selected: "bg-yellow-200 hover:bg-yellow-300 border-2 border-yellow-600",
    hovered: "bg-pink-100 bg-opacity-50",
    implicit: "bg-cyan-100 hover:bg-cyan-200",
    explicit: "bg-green-100 hover:bg-green-200",
    currentSlide: "bg-blue-50 hover:bg-blue-100"
  }
};

// ==================== 初期データ ====================
const initialMarkdown = `# メタ認知知識の3つの構成要素
- (a) いつ考えるのが有効か: 何を考えるときに
- (b) 何を考えるのが有効か: 具体的な思考内容
- (c) なぜそれを考えるのが有効か: 思考の有効性・合目的性

これらをメタ認知知識を表すオントロジーの構成素として定義`;

// ==================== コンポーネント ====================

// ==================== ヘッダーコンポーネント ====================

const Header = () => (
  <div className="flex flex-row h-12 bg-gray-800 text-white p-3">
    <h1 className="text-xl font-bold">セマンティクスアウェア教材エディタ</h1>
  </div>
);

// ==================== リサイザーコンポーネント（汎用 Divider） ====================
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

// ==================== 行番号付きテキストエリアコンポーネント ====================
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

// ==================== ツールバーボタングループコンポーネント ====================
const ToolbarButtonGroup = ({ buttons, className = "" }: any) => (
  <div className={`flex items-center space-x-1 ${className}`}>
    {buttons.map((btn: any, idx: any) => (
      <button
        key={idx}
        onClick={btn.action}
        className={`${'p-2 hover:bg-gray-100 rounded tooltip'} ${btn.className || ''}`}
        title={btn.tooltip}
      >
        <btn.icon size={16} />
      </button>
    ))}
  </div>
);

// ==================== 図形ピッカーボタン（ツールバー内） ====================
const ShapePicker = ({ onSelect }: any) => {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const [rect, setRect] = useState<any>(null);

  useLayoutEffect(() => {
    if (open && btnRef.current) {
      const r = btnRef.current.getBoundingClientRect();
      setRect(r);
    }
  }, [open]);

  useEffect(() => {
    const onDocClick = () => setOpen(false);
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, []);

  const menu = (
    <div
      className="bg-white border border-gray-200 rounded-lg p-2 shadow-lg"
      role="menu"
      style={{ position: 'fixed', left: rect ? rect.left : 0, top: rect ? rect.bottom + 6 : 'auto', zIndex: 9999, minWidth: 140 }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex flex-col space-y-1">
        <button type="button" onClick={(e) => { e.stopPropagation(); onSelect && onSelect('rectangle'); setOpen(false); }} className="text-sm px-3 py-1 hover:bg-gray-100 text-left flex items-center" role="menuitem">
          <svg width="18" height="14" className="mr-2"><rect width="18" height="14" fill="#e5e7eb" stroke="#9ca3af"/></svg>
          <span>四角形</span>
        </button>
        <button type="button" onClick={(e) => { e.stopPropagation(); onSelect && onSelect('circle'); setOpen(false); }} className="text-sm px-3 py-1 hover:bg-gray-100 text-left flex items-center" role="menuitem">
          <svg width="18" height="14" className="mr-2"><circle cx="9" cy="7" r="6" fill="#e5e7eb" stroke="#9ca3af"/></svg>
          <span>円</span>
        </button>
        <button type="button" onClick={(e) => { e.stopPropagation(); onSelect && onSelect('triangle'); setOpen(false); }} className="text-sm px-3 py-1 hover:bg-gray-100 text-left flex items-center" role="menuitem">
          <svg width="18" height="14" className="mr-2"><polygon points="9,2 16,12 2,12" fill="#e5e7eb" stroke="#9ca3af"/></svg>
          <span>三角形</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="relative">
      <button ref={btnRef} type="button" onClick={(e) => { e.stopPropagation(); setOpen(v => !v); }} className={'p-2 hover:bg-gray-100 rounded tooltip'} title="図形を挿入" aria-haspopup="menu" aria-expanded={open}>
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-shapes"><path d="M3 3h6v6H3z"></path><path d="M15 3h6v6h-6z"></path><path d="M9 15l3 6 3-6z"></path></svg>
      </button>
      {open && rect && createPortal(menu, document.body)}
    </div>
  );
};

// ==================== ツールバーコンポーネント ====================
const Toolbar = ({ onInsert, onInsertList, onFormat, currentSlide, onSlideAction, onExportSlide, isMetaPanelVisible, onToggleMetaPanel, onInsertImage }: any) => {
  const [showColorPicker, setShowColorPicker] = useState(false);
  
  const formatButtons = [
    { icon: Bold, action: () => onFormat('**', '**'), tooltip: '太字' },
    { icon: Italic, action: () => onFormat('*', '*'), tooltip: '斜体' },
    { icon: Underline, action: () => onFormat('<u>', '</u>'), tooltip: '下線' },
  ];

  const alignButtons = [
    { icon: AlignLeft, action: () => onFormat('\n', '\n'), tooltip: '左揃え' },
    { icon: AlignCenter, action: () => onFormat('\n<center>', '</center>\n'), tooltip: '中央揃え' },
    { icon: AlignRight, action: () => onFormat('\n<div align="right">', '</div>\n'), tooltip: '右揃え' },
  ];

    const insertButtons = [
      { icon: Type, action: () => onInsert('# タイトル\n'), tooltip: 'タイトル追加' },
  { icon: Image, action: () => { if (typeof onInsertImage === 'function') onInsertImage(); else onInsert('![画像](url)\n'); }, tooltip: '画像追加' },
  // shape picker component (inserted into toolbar)
        
        
        
        
    ];

  const fileButtons = [
    { icon: Save, action: () => {}, tooltip: '保存' },
    { icon: Download, action: onExportSlide, tooltip: 'スライドをPNG出力' },
    { icon: Upload, action: () => {}, tooltip: 'アップロード' },
  ];

  const slideButtons = [
    { icon: Plus, action: () => onSlideAction('add'), tooltip: '新しいスライド', className: 'bg-green-50 hover:bg-green-100' },
    { icon: Copy, action: () => onSlideAction('copy'), tooltip: 'スライドをコピー' },
    { icon: Trash2, action: () => onSlideAction('delete'), tooltip: 'スライドを削除', className: 'text-red-600 hover:bg-red-50' },
  ];

  return (
    <div className="bg-white border-b border-gray-200 p-2 flex items-center space-x-1 overflow-x-auto">
      <ToolbarButtonGroup buttons={fileButtons} className={'border-r border-gray-200 pr-3'} />
      <ToolbarButtonGroup buttons={slideButtons} className={'border-r border-gray-200 pr-3'} />
      <ToolbarButtonGroup buttons={insertButtons} className={'border-r border-gray-200 pr-3'} />
      {/* Shape picker inserted here */}
      <div className="border-r border-gray-200 pr-3">
        <ShapePicker onSelect={(type: string) => {
          if (typeof (window as any).__melage_insert_shape === 'function') {
            (window as any).__melage_insert_shape(type);
          }
        }} />
      </div>
      <ListPicker onInsert={(type: string) => {
        switch (type) {
          case 'unordered-dash': onInsert('- リスト項目\n'); break;
          case 'unordered-asterisk': onInsert('* リスト項目\n'); break;
          case 'unordered-plus': onInsert('+ リスト項目\n'); break;
        case 'ordered': onInsertList ? onInsertList('ordered') : onInsert('1. リスト項目\n'); break;
          case 'ordered-paren': onInsertList ? onInsertList('ordered-paren') : onInsert('1) リスト項目\n'); break;
          case 'checkbox': onInsertList ? onInsertList('checkbox') : onInsert('- [ ] リスト項目\n'); break;
          default: onInsertList ? onInsertList('unordered-dash') : onInsert('- リスト項目\n');
        }
      }} />
      <ToolbarButtonGroup buttons={formatButtons} className={'border-r border-gray-200 pr-3'} />
      <ToolbarButtonGroup buttons={alignButtons} className={'border-r border-gray-200 pr-3'} />
      
      <div className="flex items-center space-x-1">
        <div className="relative">
          <button
            onClick={() => setShowColorPicker(!showColorPicker)}
            className={'p-2 hover:bg-gray-100 rounded tooltip'}
            title="テーマ色"
          >
            <Palette size={16} />
          </button>
          {showColorPicker && (
            <ColorPicker onSelect={(hex: string) => {
              // bubble event: attach handler to document so parent can apply color
              const ev = new CustomEvent('melage-color-selected', { detail: { color: hex } });
              document.dispatchEvent(ev as any);
              setShowColorPicker(false);
            }} />
          )}
        </div>
        <button className={'p-2 hover:bg-gray-100 rounded tooltip'} title="プレゼンテーション開始">
          <Play size={16} />
        </button>
        <button className={'p-2 hover:bg-gray-100 rounded tooltip'} title="設定">
          <Settings size={16} />
        </button>
        {/* MetaCognitionPanel トグル（ツールバー右側） */}
        <button
          onClick={onToggleMetaPanel}
          className="px-2 py-1 ml-2 text-sm bg-gray-100 hover:bg-gray-200 rounded"
          title={isMetaPanelVisible ? 'メタ認知パネルを非表示' : 'メタ認知パネルを表示'}
        >
          {isMetaPanelVisible ? 'メタ認知非表示' : 'メタ認知表示'}
        </button>
      </div>
    </div>
  );
};

// ==================== カラーピッカーコンポーネント ====================
const ColorPicker = ({ onSelect }: any) => {
  // provide a set of usable hex colors
  const colors = [
    { id: 'blue', hex: '#2563eb' },
    { id: 'green', hex: '#16a34a' },
    { id: 'purple', hex: '#7c3aed' },
    { id: 'red', hex: '#ef4444' },
    { id: 'yellow', hex: '#f59e0b' },
    { id: 'pink', hex: '#ec4899' },
    { id: 'cyan', hex: '#06b6d4' },
    { id: 'gray', hex: '#6b7280' }
  ];

  return (
    <div className="absolute top-10 left-0 bg-white border border-gray-200 rounded-lg p-2 shadow-lg z-10">
      <div className="grid grid-cols-4 gap-2">
        {colors.map(c => (
          <button
            key={c.id}
            onClick={() => onSelect && onSelect(c.hex)}
            aria-label={`色: ${c.id}`}
            className="w-6 h-6 rounded focus:outline-none"
            style={{ background: c.hex }}
          />
        ))}
      </div>
    </div>
  );
};

// (shape picker defined above)

// ==================== リストピッカーボタン（ツールバー内） ====================
const ListPicker = ({ onInsert }: any) => {
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState<{ left: number; top: number; bottom: number; right: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const toggle = () => setOpen(v => !v);
  const choose = (type: string) => {
    if (onInsert) onInsert(type);
    setOpen(false);
  };


  // compute button rect when opening so we can portal the menu to body and position it
  useLayoutEffect(() => {
    if (open && btnRef.current) {
      const r = btnRef.current.getBoundingClientRect();
      setRect({ left: r.left, top: r.top, bottom: r.bottom, right: r.right });
    }
  }, [open]);

  useEffect(() => {
    const onDocClick = () => {
      if (open) setOpen(false);
    };
    // close on escape
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const menu = (
    <div
      className="bg-white border border-gray-200 rounded-lg p-2 shadow-lg"
      role="menu"
      style={{
        position: 'fixed',
        left: rect ? rect.left : 0,
        top: rect ? rect.bottom + 6 : 'auto',
        zIndex: 9999,
        minWidth: 160
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex flex-col space-y-1">
        <button type="button" onClick={(e) => { e.stopPropagation(); choose('unordered-dash'); }} className="text-sm px-3 py-1 hover:bg-gray-100 text-left flex items-center" role="menuitem" aria-label="箇条書き ダッシュ">
          <span className="inline-block w-6 text-center text-lg mr-2">-</span>
          <span className="truncate">リスト項目</span>
        </button>
        <button type="button" onClick={(e) => { e.stopPropagation(); choose('ordered-paren'); }} className="text-sm px-3 py-1 hover:bg-gray-100 text-left flex items-center" role="menuitem" aria-label="番号付きリスト（括弧）">
          <span className="inline-block w-6 text-center font-medium mr-2">1)</span>
          <span className="truncate">リスト項目</span>
        </button>
        <button type="button" onClick={(e) => { e.stopPropagation(); choose('unordered-asterisk'); }} className="text-sm px-3 py-1 hover:bg-gray-100 text-left flex items-center" role="menuitem" aria-label="箇条書き アスタリスク">
          <span className="inline-block w-6 text-center text-lg mr-2">*</span>
          <span className="truncate">リスト項目</span>
        </button>
        <button type="button" onClick={(e) => { e.stopPropagation(); choose('unordered-plus'); }} className="text-sm px-3 py-1 hover:bg-gray-100 text-left flex items-center" role="menuitem" aria-label="箇条書き プラス">
          <span className="inline-block w-6 text-center text-lg mr-2">+</span>
          <span className="truncate">リスト項目</span>
        </button>
        <button type="button" onClick={(e) => { e.stopPropagation(); choose('ordered'); }} className="text-sm px-3 py-1 hover:bg-gray-100 text-left flex items-center" role="menuitem" aria-label="番号付きリスト">
          <span className="inline-block w-6 text-center font-medium mr-2">1.</span>
          <span className="truncate">リスト項目</span>
        </button>
        <button type="button" onClick={(e) => { e.stopPropagation(); choose('checkbox'); }} className="text-sm px-3 py-1 hover:bg-gray-100 text-left flex items-center" role="menuitem" aria-label="チェックリスト">
          <input type="checkbox" className="mr-2" disabled />
          <span className="truncate">リスト項目</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="relative">
      <button ref={btnRef} type="button" onClick={(e) => { e.stopPropagation(); toggle(); }} className={'p-2 hover:bg-gray-100 rounded tooltip'} title="リスト種類" aria-haspopup="menu" aria-expanded={open}>
        <List size={16} />
      </button>
      {open && rect && createPortal(menu, document.body)}
    </div>
  );
};

// ==================== コンテキストメニューコンポーネント ====================
const ContextMenu = ({ x, y, onClose, onAction, slideIndex }: any) => {
  const menuItems = [
    { label: '新しいスライドを挿入', action: () => onAction('insert', slideIndex) },
    { label: 'スライドをコピー', action: () => onAction('copy', slideIndex) },
    { label: 'スライドを削除', action: () => onAction('delete', slideIndex) },
    { label: '---', divider: true },
    { label: '上に移動', action: () => onAction('moveUp', slideIndex) },
    { label: '下に移動', action: () => onAction('moveDown', slideIndex) },
  ];

  return (
    <div 
      className="fixed bg-white border border-gray-200 rounded-lg shadow-lg py-1 z-50"
      style={{ left: x, top: y }}
      onMouseLeave={onClose}
    >
  {menuItems.map((item: any, idx: any) => (
        item.divider ? (
          <div key={idx} className="border-t border-gray-200 my-1" />
        ) : (
          <button
            key={idx}
            onClick={item.action}
            className="w-full text-left px-4 py-2 hover:bg-gray-100 text-sm"
          >
            {item.label}
          </button>
        )
      ))}
    </div>
  );
};

// ==================== マークダウンコンテキストメニューコンポーネント ====================
const MarkdownContextMenu = ({ x, y, onClose, onCreateNew, onAttachExisting, selectedRange, hasSelectedSemantic }: any) => (
  <div 
    className="fixed bg-white border border-gray-200 rounded-lg shadow-lg py-1 z-50"
    style={{ left: x, top: y }}
    onMouseLeave={onClose}
  >
    <div className="px-3 py-1 text-xs text-gray-500 border-b border-gray-200">
      選択範囲: {selectedRange?.startLine}行目 〜 {selectedRange?.endLine}行目
    </div>
    <button
      onClick={onCreateNew}
      className="w-full text-left px-4 py-2 hover:bg-gray-100 text-sm flex items-center"
    >
      <Plus size={14} className="mr-2" />
      新規セマンティクスを作る
    </button>
    <button
      onClick={hasSelectedSemantic ? onAttachExisting : undefined}
      className={`w-full text-left px-4 py-2 text-sm flex items-center ${
        hasSelectedSemantic 
          ? 'hover:bg-gray-100 cursor-pointer' 
          : 'text-gray-400 cursor-not-allowed'
      }`}
      disabled={!hasSelectedSemantic}
    >
      <Copy size={14} className="mr-2" />
      既存セマンティスに付与する
    </button>
  </div>
);

// ==================== ドラッグ可能なスライドサムネイル ====================
const DraggableSlide = ({ slide, index, isSelected, onSelect, onDragStart, onDragOver, onDrop, onContextMenu }: any) => {
  const thumbnailClass = `${styles.slide.thumbnail} ${
    isSelected ? styles.slide.selected : styles.slide.notSelected
  }`;

  return (
    <div
      className={thumbnailClass}
      draggable
      onDragStart={(e) => onDragStart(e, index)}
      onDragOver={onDragOver}
      onDrop={(e) => onDrop(e, index)}
      onClick={() => onSelect(index)}
      onContextMenu={(e) => onContextMenu(e, index)}
    >
      <div 
        className="absolute inset-0 overflow-hidden"
        style={{ 
          transform: 'scale(0.15)', 
          transformOrigin: 'top left',
          width: '640px',
          height: '480px'
        }}
      >
        <div 
          className="bg-white p-8"
          dangerouslySetInnerHTML={{ __html: slide.html }} 
        />
      </div>
      <div className="absolute bottom-1 right-2 text-xs bg-gray-100 px-1 rounded z-10">
        {index + 1}
      </div>
      <div className="absolute top-1 left-1 opacity-0 hover:opacity-100 transition-opacity z-10">
        <Move size={12} className="text-gray-400" />
      </div>
    </div>
  );
};

// ==================== スライドプレビューコンポーネント ====================
const SlidePreview = ({ currentSlideIndex, slides, onPrevSlide, onNextSlide, onSlideMouseOver, onSlideMouseOut }: any) => (
  <div className="flex justify-between mb-2">
    <div className="flex items-center">
      <button 
        onClick={onPrevSlide}
        className="p-1 mr-2 bg-gray-200 rounded hover:bg-gray-300 disabled:opacity-50"
        disabled={currentSlideIndex === 0}
      >
        <ChevronLeft size={16} />
      </button>
      <span className="mx-2 text-sm bg-gray-100 px-2 py-1 rounded">
        {currentSlideIndex + 1} / {slides.length}
      </span>
      <button 
        onClick={onNextSlide}
        className="p-1 ml-2 bg-gray-200 rounded hover:bg-gray-300 disabled:opacity-50"
        disabled={currentSlideIndex === slides.length - 1}
      >
        <ChevronRight size={16} />
      </button>
    </div>
  </div>
);

// ==================== カラムリサイザーコンポーネント ====================
const ColumnResizer = ({ columnKey, columnWidths, onResize }: any) => {
  const resizerRef = useRef(null);
  const isDragging = useRef(false);
  const startX = useRef(0);
  const startWidth = useRef(0);

  const handleMouseDown = useCallback((e: any) => {
    isDragging.current = true;
    startX.current = e.clientX;
    startWidth.current = columnWidths[columnKey];
    document.body.style.cursor = 'col-resize';
    
  const handleMouseMove = (e: any) => {
      if (!isDragging.current) return;
      const deltaX = e.clientX - startX.current;
      const newWidth = startWidth.current + deltaX;
      onResize(columnKey, newWidth);
    };

    const handleMouseUp = () => {
      isDragging.current = false;
      document.body.style.cursor = 'default';
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    e.preventDefault();
  }, [columnKey, columnWidths, onResize]);

  return (
    <div
      ref={resizerRef}
      className="absolute top-0 right-0 w-1 h-full cursor-col-resize bg-transparent hover:bg-blue-300 transition-colors"
      onMouseDown={handleMouseDown}
      style={{ zIndex: 10 }}
    />
  );
};

// ==================== 統合セマンティクスエディタコンポーネント ====================
const UnifiedSemanticEditor = ({ 
  slides, 
  currentSlideIndex, 
  semanticData, 
  onSemanticChange, 
  markdown, 
  selectedSemanticRow, 
  setSelectedSemanticRow, 
  selectedSemanticRows,
  setSelectedSemanticRows,
  onRowHover,
  setHighlightedMetaAreas,
  setSemanticHighlightedLines,
  metaCognitionAreaCount
}: any) => {

  // 行削除関数
  const deleteRow = (globalIndex) => {
    const row = allSemanticData[globalIndex];
    if (!row) return;
    const { originalSlideIndex, localIndex } = row;
    const currentSlideData = semanticData[originalSlideIndex] || [];
    const newSlideData = currentSlideData.filter((_: any, idx: any) => idx !== localIndex);
    // 更新コールバックを親に渡してデータを反映
    if (typeof onSemanticChange === 'function') {
      onSemanticChange(originalSlideIndex, newSlideData);
    }
    // 選択状態が削除された行を指していたら解除
    if (selectedSemanticRow === globalIndex) {
      setSelectedSemanticRow(null);
    }
    // 複数選択配列にも含まれていれば削除
    if (selectedSemanticRows && selectedSemanticRows.length > 0) {
      setSelectedSemanticRows(selectedSemanticRows.filter(i => i !== globalIndex));
    }
    // もし setSemanticHighlightedLines が渡されていれば、この行に対応するハイライト行を削除する
    try {
      if (typeof setSemanticHighlightedLines === 'function') {
        const startLineNum = row.startLine ? parseInt(row.startLine) : null;
        const endLineNum = row.endLine ? parseInt(row.endLine) : startLineNum;
        if (startLineNum !== null && !isNaN(startLineNum) && endLineNum !== null && !isNaN(endLineNum)) {
          const indicesToRemove: number[] = [];
          for (let ln = Math.min(startLineNum, endLineNum); ln <= Math.max(startLineNum, endLineNum); ln++) {
            indicesToRemove.push(ln - 1);
          }
          setSemanticHighlightedLines((prev: number[]) => (prev || []).filter(i => !indicesToRemove.includes(i)));
        }
      }
    } catch (e) {
      // ignore
    }
  };
  const [editingCell, setEditingCell] = useState(null);
  const [tempValue, setTempValue] = useState('');
  const [hoveredRow, setHoveredRow] = useState(null);
  const tableRef = useRef(null);
  
  const [columnWidths, setColumnWidths] = useState({
    select: 40,
    slide: 60,
    startLine: 80,
    endLine: 80,
    subject: 120,
    predicate: 120,
    object: 120,
    metacognition: 140,
    visibility: 100,
    delete: 60
  });

  // 行番号からスライド番号を計算する関数
  const getSlideIndexFromLineNumber = useCallback((lineNumber: any, markdown: any) => {
    const lines = markdown.split('\n');
    let currentLine = 0;
    let slideIndex = 0;
    
    for (let i = 0; i < lines.length && currentLine < lineNumber - 1; i++) {
      currentLine++;
      if (lines[i].trim() === '---') {
        slideIndex++;
      }
    }
    
    return slideIndex;
  }, []);

  // 全スライドのセマンティクスデータを統合
  const allSemanticData = useMemo(() => {
    const combinedData: any[] = [];
    (slides as any[]).forEach((slide: any, slideIndex: any) => {
      const slideData = semanticData[slideIndex] || [];
      (slideData as any[]).forEach((row: any, rowIndex: any) => {
        // 開始行からスライド番号を自動計算
        const calculatedSlideIndex = getSlideIndexFromLineNumber(row.startLine, markdown);
        combinedData.push({
          ...row,
          slideIndex: calculatedSlideIndex,
          globalIndex: combinedData.length,
          localIndex: rowIndex,
          originalSlideIndex: slideIndex
        });
      });
    });
    return combinedData;
  }, [slides, semanticData, markdown, getSlideIndexFromLineNumber]);

  // 現在のスライドのセマンティクス行を自動スクロール
  useEffect(() => {
    if (tableRef.current) {
      const currentSlideRows = allSemanticData.filter(row => row.slideIndex === currentSlideIndex);
      if (currentSlideRows.length > 0) {
        const firstRowIndex = currentSlideRows[0].globalIndex;
  const rowElements = (tableRef.current as any).querySelectorAll('tbody tr');
        if (rowElements[firstRowIndex]) {
          rowElements[firstRowIndex].scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
    }
  }, [currentSlideIndex, allSemanticData]);

  const handleColumnResize = useCallback((columnKey: any, newWidth: any) => {
    setColumnWidths(prev => ({
      ...prev,
      [columnKey]: Math.max(60, newWidth)
    }));
  }, []);

  const updateTextContentForRow = useCallback((row: any, slideIndex: any) => {
    const slideContent = slides[slideIndex]?.content || '';
    const lines = slideContent.split('\n');
    const slideStartLine = calculateSlideStartLine(slideIndex, markdown);
    const relativeStartLine = row.startLine - slideStartLine - 1;
    const relativeEndLine = row.endLine - slideStartLine - 1;
    
    if (relativeStartLine >= 0 && relativeEndLine < lines.length) {
      const textContent = lines.slice(relativeStartLine, relativeEndLine + 1).join('\n');
      return { ...row, textContent, lastKnownPosition: row.startLine };
    }
    return row;
  }, [slides, markdown]);

  // selectedSemanticRows が変化したら、対応する markdown の行インデックス集合を再計算して渡す
  useEffect(() => {
    if (typeof setSemanticHighlightedLines !== 'function') return;
    try {
      if (!selectedSemanticRows || selectedSemanticRows.length === 0) {
        setSemanticHighlightedLines([]);
        return;
      }
      const indicesSet = new Set<number>();
      selectedSemanticRows.forEach((globalIdx: number) => {
        const r = allSemanticData[globalIdx];
        if (!r) return;
        const s = r.startLine ? parseInt(r.startLine) : null;
        const e = r.endLine ? parseInt(r.endLine) : s;
        if (s === null || isNaN(s) || e === null || isNaN(e)) return;
        for (let ln = Math.min(s, e); ln <= Math.max(s, e); ln++) {
          indicesSet.add(ln - 1);
        }
      });
      setSemanticHighlightedLines(Array.from(indicesSet));
    } catch (err) {
      // ignore
    }
  }, [selectedSemanticRows, allSemanticData, setSemanticHighlightedLines]);

  const startEditing = useCallback((globalIndex: any, field: any) => {
    const row = allSemanticData[globalIndex];
    if (!row) return;
    
    setEditingCell({ 
      globalIndex, 
      field, 
      slideIndex: row.slideIndex, 
      localIndex: row.localIndex,
      originalSlideIndex: row.originalSlideIndex 
    });
    setTempValue(row[field] || '');
  }, [allSemanticData]);

  const finishEditing = useCallback(() => {
    if (!editingCell) return;
    
    const { slideIndex, localIndex, field, originalSlideIndex } = editingCell;
    const currentSlideData = semanticData[originalSlideIndex] || [];
    
    const updatedRow = {
      ...currentSlideData[localIndex],
      [field]: tempValue
    };

    if (field === 'startLine' || field === 'endLine') {
      updatedRow[field] = parseInt(tempValue) || updatedRow[field];
    }

    const newSlideData = [...currentSlideData];
    newSlideData[localIndex] = updateTextContentForRow(updatedRow, originalSlideIndex);
    // DEBUG: log the updated row before sending to parent
    try {
      console.debug('[UnifiedSemanticEditor.finishEditing] originalSlideIndex=', originalSlideIndex, 'localIndex=', localIndex, 'updatedRow=', JSON.parse(JSON.stringify(updatedRow)));
      console.debug('[UnifiedSemanticEditor.finishEditing] newSlideData=', JSON.parse(JSON.stringify(newSlideData)));
    } catch (e) {
      console.debug('[UnifiedSemanticEditor.finishEditing] updatedRow=', updatedRow);
      console.debug('[UnifiedSemanticEditor.finishEditing] newSlideData=', newSlideData);
    }

    onSemanticChange(originalSlideIndex, newSlideData);
    setEditingCell(null);
    setTempValue('');
  }, [editingCell, tempValue, semanticData, onSemanticChange, updateTextContentForRow]);

  const addRow = useCallback((slideIndex: any) => {
    try {
      console.log('addRow called with slideIndex:', slideIndex);
      const slideStartLine = calculateSlideStartLine(slideIndex, markdown);
      const newRow = {
        id: Date.now() + Math.random(),
        subject: '',
        predicate: '',
        object: '',
        metacognition: '',
        visibility: 'explicit',
        startLine: slideStartLine + 1,
        endLine: slideStartLine + 1,
        textContent: '',
        lastKnownPosition: slideStartLine + 1
      };
      const currentSlideData = semanticData[slideIndex] || [];
      console.log('currentSlideData:', currentSlideData);
      onSemanticChange(slideIndex, [...currentSlideData, newRow]);
    } catch (e) {
      const err = e as any;
      console.error('addRow error:', err);
      alert('addRow error: ' + (err && err.message ? err.message : String(err)));
    }
  }, [markdown, semanticData, onSemanticChange]);

  // --- renderCell: セル描画 ---
  const renderCell = useCallback((globalIndex: any, field: any, value: any, row: any) => {
    const isEditing = editingCell?.globalIndex === globalIndex && editingCell?.field === field;
    if (isEditing) {
      // 全ての編集セルで高さ・line-heightを完全統一
      const unifiedHeight = '24px';
      const unifiedLineHeight = '16px';
      if (field === 'metacognition') {
        const areaCount = metaCognitionAreaCount;
        const handleBlur = () => {
          if (setHighlightedMetaAreas) setHighlightedMetaAreas([]);
          finishEditing();
        };
        const handleChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
          setTempValue(e.target.value);
          if (setHighlightedMetaAreas) {
            const idx = parseInt(e.target.value);
            setHighlightedMetaAreas(isNaN(idx) ? [] : [idx - 1]);
          }
        };
        return (
          <select
            value={tempValue}
            onChange={handleChange}
            onBlur={handleBlur}
            onKeyDown={(e: any) => { if (e.key === 'Enter') { e.preventDefault(); handleBlur(); } }}
            autoFocus
            className="border border-gray-300 rounded px-1 py-0.5 bg-white text-sm"
            style={{ fontSize: '12px', minWidth: 0, height: unifiedHeight, lineHeight: unifiedLineHeight, width: '100%', boxSizing: 'border-box' }}
          >
            <option value="">不使用</option>
            {Array.from({ length: areaCount }, (_, idx) => (
              <option key={idx + 1} value={String(idx + 1)}>
                領域{idx + 1}
              </option>
            ))}
          </select>
        );
      }
      if (field === 'visibility') {
        const handleBlur = () => finishEditing();
        const handleChange = (e) => {
          setTempValue(e.target.value);
        };
        return (
          <select
            value={tempValue}
            onChange={handleChange}
            onBlur={handleBlur}
              onKeyDown={(e: any) => { if (e.key === 'Enter') { e.preventDefault(); handleBlur(); } }}
            autoFocus
            className="border border-gray-300 rounded px-1 py-0.5 bg-white text-sm"
            style={{ fontSize: '12px', minWidth: 0, height: unifiedHeight, lineHeight: unifiedLineHeight, width: '100%', boxSizing: 'border-box' }}
          >
            <option value="explicit">明示的</option>
            <option value="implicit">暗黙的</option>
          </select>
        );
      }
      // スライド番号もinputで編集できるように
      if (field === 'slide') {
        const handleBlur = () => finishEditing();
        const handleKeyDown = (e) => {
          if (e.key === 'Enter') finishEditing();
        };
        return (
          <input
            type="number"
            value={tempValue}
            onChange={(e) => setTempValue(e.target.value)}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            autoFocus
            className="border border-gray-300 rounded px-1 py-0.5 bg-white text-sm"
            style={{ fontSize: '12px', minWidth: 0, height: unifiedHeight, lineHeight: unifiedLineHeight, width: '100%', boxSizing: 'border-box' }}
          />
        );
      }
      // どのフィールドでもinputは同じ高さ
      const handleBlur = () => finishEditing();
      const handleKeyDown = (e) => {
        if (e.key === 'Enter') finishEditing();
      };
      return (
        <input
          type="text"
          value={tempValue}
          onChange={(e) => setTempValue(e.target.value)}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          autoFocus
          className="border border-gray-300 rounded px-1 py-0.5 bg-white text-sm"
          style={{ fontSize: '12px', minWidth: 0, height: unifiedHeight, lineHeight: unifiedLineHeight, width: '100%', boxSizing: 'border-box' }}
        />
      );
    }
    
  // 統一高さ
  const unifiedHeight = '24px';
  const unifiedLineHeight = '16px';
  const commonClasses = "whitespace-pre-wrap break-words px-1 py-0.5 text-sm cursor-pointer text-gray-900 border border-gray-300 rounded bg-white min-w-0";
  const commonStyle = { height: unifiedHeight, lineHeight: unifiedLineHeight, minHeight: 0, width: '100%', boxSizing: 'border-box' } as React.CSSProperties;
    switch (field) {
      case 'startLine':
      case 'endLine':
        return (
          <div className={commonClasses} style={commonStyle} onClick={() => startEditing(globalIndex, field)}>{value}</div>
        );
      case 'subject':
      case 'predicate':
      case 'object':
        return (
          <div className={commonClasses} style={commonStyle} onClick={() => startEditing(globalIndex, field)}>{value}</div>
        );
      case 'slide':
        return (
          <div className={commonClasses} style={commonStyle} onClick={() => startEditing(globalIndex, field)}>{value}</div>
        );
      case 'metacognition': {
        // クリックで編集モードに入る（領域番号選択UIに切り替わる）
        // 保存されている値は 1-based ("1" = 領域1) のため、表示側でクリックスタート時に
        // MetaCognitionPanel に渡すインデックスは 0-based に変換する。
        const areaNums = (String(value || '').split(',')
          .map((v: any) => parseInt(v))
          .filter((n: any) => !isNaN(n))
          .map((n: number) => n - 1)
          .filter((n: number) => n >= 0)
        );
        const handleClick = () => {
          if (setHighlightedMetaAreas) setHighlightedMetaAreas(areaNums);
          startEditing(globalIndex, field);
        };
        return (
          <div
            className={commonClasses}
            style={commonStyle}
            tabIndex={0}
            onClick={handleClick}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') handleClick(); }}
            role="button"
            aria-label="メタ認知領域を編集"
          >
            {value && value.trim() !== ''
              ? value.split(',').map((v: any, i: any) => (
                  <span key={i} style={{ display: 'inline-block', marginRight: 2, padding: '1px 6px', borderRadius: 4, background: '#e5e7eb', color: '#222', fontSize: '12px', lineHeight: unifiedLineHeight }}>領域{v}</span>
                ))
              : '不使用'}
          </div>
        );
      }
      case 'visibility':
        // クリックで編集モードに入る（selectに切り替わる）
        return (
          <div
            className={commonClasses}
            style={commonStyle}
            tabIndex={0}
            onClick={() => startEditing(globalIndex, field)}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') startEditing(globalIndex, field); }}
            role="button"
            aria-label="顕在性を編集"
          >
            {value === 'explicit' ? '明示的' : '暗黙的'}
          </div>
        );
      default:
        return (
          <div className={commonClasses} style={commonStyle} onClick={() => startEditing(globalIndex, field)}>{value}</div>
        );
    }
  }, [editingCell, tempValue, allSemanticData, selectedSemanticRow, semanticData]);

  const getRowBgColor = useCallback((row: any, globalIndex: any, isSelected: any, isHovered: any) => {
    if (isSelected) return styles.semantic.selected;
    if (isHovered) return styles.semantic.hovered;
    const visibility = row.visibility || 'explicit';
    return visibility === 'implicit' ? styles.semantic.implicit : styles.semantic.explicit;
  }, []);

  return (
    <div className="h-full flex flex-col">
      <div className="flex justify-between items-center mb-4">
        <h3 className="text-lg font-semibold">セマンティクス一覧</h3>
      </div>

      <div className="flex-1 overflow-auto border border-gray-300 rounded" ref={tableRef} style={{ height: '45%' }}>
        <table className="w-full text-sm" style={{ tableLayout: 'fixed' }}>
          <thead className="bg-gray-100 sticky top-0">
            <tr>
              <th className="border border-gray-300 p-2 text-center" style={{ width: `${columnWidths.select}px` }}>
                選択
              </th>
              <th className="border border-gray-300 p-2 text-center" style={{ width: `${columnWidths.slide}px` }}>
                スライド
              </th>
              {['startLine', 'endLine', 'subject', 'predicate', 'object', 'metacognition', 'visibility'].map(key => (
                <th key={key} className="border border-gray-300 p-2 text-center relative" style={{ width: `${columnWidths[key]}px` }}>
                  {key === 'startLine' ? '開始行' :
                   key === 'endLine' ? '終了行' :
                   key === 'subject' ? '主語' :
                   key === 'predicate' ? '述語' :
                   key === 'object' ? '目的語' :
                   key === 'metacognition' ? 'メタ認知知識' :
                   '顕在性'}
                  <ColumnResizer columnKey={key} columnWidths={columnWidths} onResize={handleColumnResize} />
                </th>
              ))}
              <th className="border border-gray-300 p-2 text-center" style={{ width: `${columnWidths.delete}px` }}>
                削除
              </th>
            </tr>
          </thead>
          <tbody>
            {allSemanticData.map((row) => {
              // isSelected は単一選択(selectedSemanticRow) か、複数選択(selectedSemanticRows) のいずれかに含まれる場合に true
              const isSelected = selectedSemanticRow === row.globalIndex || selectedSemanticRows.includes(row.globalIndex);
              const isHovered = hoveredRow === row.globalIndex;
              const rowBgColor = getRowBgColor(row, row.globalIndex, isSelected, isHovered);

              return (
                <tr 
                  key={row.globalIndex} 
                  className={`${styles.semantic.rowBase} ${rowBgColor}`}
                  onMouseEnter={() => setHoveredRow(row.globalIndex)}
                  onMouseLeave={() => setHoveredRow(null)}
                >
                  <td className="border border-gray-300 p-2 text-center">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onClick={(e) => { e.stopPropagation(); }}
                      onChange={() => {
                        // compute absolute line indices (zero-based) for this row if possible
                        const startLineNum = row.startLine ? parseInt(row.startLine) : null;
                        const endLineNum = row.endLine ? parseInt(row.endLine) : startLineNum;
                        const indices: number[] = [];
                        if (startLineNum !== null && !isNaN(startLineNum) && endLineNum !== null && !isNaN(endLineNum)) {
                          for (let ln = Math.min(startLineNum, endLineNum); ln <= Math.max(startLineNum, endLineNum); ln++) {
                            indices.push(ln - 1); // convert 1-based -> 0-based
                          }
                        }

                        if (isSelected) {
                          // currently selected -> unselect
                          setSelectedSemanticRows((prev: number[] = []) => prev.filter(i => i !== row.globalIndex));
                          setSelectedSemanticRow((prev) => (prev === row.globalIndex ? null : prev));
                          setHighlightedMetaAreas([]);
                          if (typeof setSemanticHighlightedLines === 'function' && indices.length > 0) {
                            setSemanticHighlightedLines((prev: number[] = []) => prev.filter(i => !indices.includes(i)));
                          }
                        } else {
                          // currently not selected -> add
                          setSelectedSemanticRows((prev: number[] = []) => Array.from(new Set([...(prev || []), row.globalIndex])));
                          setSelectedSemanticRow(row.globalIndex);
                          if (row?.metacognition && String(row.metacognition).trim() !== '') {
                            const first = String(row.metacognition).split(',')[0];
                            const idx = parseInt(first);
                            if (!isNaN(idx)) {
                              setHighlightedMetaAreas([idx - 1]);
                            } else {
                              setHighlightedMetaAreas([]);
                            }
                          } else {
                            setHighlightedMetaAreas([]);
                          }
                          if (typeof setSemanticHighlightedLines === 'function' && indices.length > 0) {
                            setSemanticHighlightedLines((prev: number[] = []) => Array.from(new Set([...(prev || []), ...indices])));
                          }
                        }
                      }}
                      className="cursor-pointer"
                    />
                  </td>
                  <td className="border border-gray-300 p-0">
                    {renderCell(row.globalIndex, 'slide', row.slideIndex + 1, row)}
                  </td>
                  {['startLine', 'endLine', 'subject', 'predicate', 'object', 'metacognition', 'visibility'].map(field => (
                    <td key={field} className="border border-gray-300 p-0">
                      {renderCell(row.globalIndex, field, row[field], row)}
                    </td>
                  ))}
                  <td className="border border-gray-300 p-2 text-center">
                    <button
                      type="button"
                      onClick={() => deleteRow(row.globalIndex)}
                      className="text-red-500 hover:text-red-700 text-xs"
                      title="削除"
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              );
            })}
            
            <tr className="bg-gray-50 hover:bg-gray-100">
              <td colSpan={10} className="border border-gray-300 p-2 text-center">
                <button
                  type="button"
                  onClick={() => addRow(currentSlideIndex)}
                  className="flex items-center justify-center w-full py-1 text-blue-600 hover:text-blue-800 font-medium"
                  title="新しい行を追加"
                >
                  <Plus size={16} className="mr-1" />
                  行を追加
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="flex-1 overflow-auto" style={{ height: '50%' }}>
        <NetworkVisualization 
          semanticData={semanticData}
          currentSlideIndex={currentSlideIndex}
          selectedSemanticRow={selectedSemanticRow}
        />
      </div>
    </div>
  );
};

// ==================== ネットワークビジュアライゼーションコンポーネント ====================
const NetworkVisualization = ({ semanticData, currentSlideIndex, selectedSemanticRow }) => {
  const networkRef = useRef(null);
  const networkInstanceRef = useRef<any>(null);
  const nodesDSRef = useRef<any>(null);
  const edgesDSRef = useRef<any>(null);
  const [networkError, setNetworkError] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  
  useEffect(() => {
    if (!networkRef.current) return;
    // vis.jsのスクリプトを動的に読み込む
    const loadVisJs = async () => {
      // 既にロード済みなら初期化だけ行う
      try {
        if ((window as any).vis) {
          return initializeNetwork();
        }

        return await new Promise<any>((resolve, reject) => {
          // 試行するスクリプト候補（public に置いた場合、src にある場合、CDN の順）
          const candidates = ['/vis-network.min.js', '/src/vis-network.min.js', 'https://unpkg.com/vis-network@9.1.2/dist/vis-network.min.js'];

          let tried = 0;
          const tryLoad = (index: number) => {
            if (index >= candidates.length) {
              reject(new Error('Failed to load vis-network script from all candidates'));
              return;
            }
            const src = candidates[index];
            const script = document.createElement('script');
            script.src = src;
            script.async = true;
            script.onload = () => {
              try {
                const cleanup = initializeNetwork();
                resolve(cleanup);
              } catch (err) {
                reject(err);
              }
            };
            script.onerror = () => {
              // 次の候補を試す
              script.remove();
              tried++;
              tryLoad(index + 1);
            };
            document.body.appendChild(script);
          };

          tryLoad(0);
        });
      } catch (err) {
        throw err;
      }
    };
    

    const initializeNetwork = () => {
      try {
        // DEBUG: show incoming semanticData for troubleshooting
        try {
          console.debug('[NetworkVisualization] initializing network with semanticData=', JSON.parse(JSON.stringify(semanticData)));
        } catch (e) {
          console.debug('[NetworkVisualization] initializing network (raw semanticData)=', semanticData);
        }
  // ネットワークデータの準備
  const nodes = [];
  const edges = [];
  const nodeMap = new Map();
  let edgeId = 0;
        
        // Determine which semantic row (global index) is selected and collect its subject/object ids
        const selectedNodeIds = new Set();
        try {
          if (typeof selectedSemanticRow === 'number' && selectedSemanticRow !== null) {
            // Walk rows in the same global order as the editor
            let global = 0;
            for (const [sIdx, sData] of Object.entries(semanticData as any)) {
              const arr = Array.isArray(sData) ? (sData as any[]) : [];
              for (let r = 0; r < arr.length; r++) {
                if (global === selectedSemanticRow) {
                  const row = arr[r];
                  if (row && row.subject) selectedNodeIds.add(row.subject);
                  if (row && row.object) selectedNodeIds.add(row.object);
                  break;
                }
                global++;
              }
              if (selectedNodeIds.size > 0) break;
            }
          }
        } catch (e) {
          // ignore
        }

        // 全スライドのセマンティクスデータからノードとエッジを生成
        Object.entries(semanticData as any).forEach(([slideIndex, slideData]: any) => {
          slideData?.forEach((row: any) => {
            // 主語と目的語が存在する場合はエッジを作る（述語が空でも許容）
            if (!row.subject || !row.object) return;
            const predicateLabel = row.predicate || '';
            
            // 主語ノード（重複チェック）
            if (!nodeMap.has(row.subject)) {
              const node = {
                id: row.subject,
                label: row.subject,
                shape: 'ellipse',
                color: (selectedNodeIds.has(row.subject) ? {
                  background: '#fde68a', // soft yellow
                  border: '#92400e',
                  highlight: { background: '#f59e0b', border: '#92400e' }
                } : {
                  background: '#86efac', // デフォルトは明示的（緑）
                  border: '#1f2937',
                  highlight: { background: '#22c55e', border: '#111827' }
                }),
                font: { 
                  color: '#1f2937',
                  size: 14,
                  face: 'sans-serif'
                },
                widthConstraint: {
                  minimum: 60,
                  maximum: 200
                }
              };
              nodes.push(node);
              nodeMap.set(row.subject, node);
            }
            
            // 目的語ノード（重複チェック）
            if (!nodeMap.has(row.object)) {
              const node = {
                id: row.object,
                label: row.object,
                shape: 'ellipse',
                color: (selectedNodeIds.has(row.object) ? {
                  background: '#fde68a', // soft yellow
                  border: '#92400e',
                  highlight: { background: '#f59e0b', border: '#92400e' }
                } : {
                  background: '#86efac', // デフォルトは明示的（緑）
                  border: '#1f2937',
                  highlight: { background: '#22c55e', border: '#111827' }
                }),
                font: { 
                  color: '#1f2937',
                  size: 14,
                  face: 'sans-serif'
                },
                widthConstraint: {
                  minimum: 60,
                  maximum: 200
                }
              };
              nodes.push(node);
              nodeMap.set(row.object, node);
            }
            
            // 顕在性に基づいてノードの色を更新
            // 要件変更: 暗黙的 (implicit) は青色で表示し、エッジは実線にする
            const isImplicitNode = row.visibility === 'implicit';
            if (isImplicitNode) {
              const subjectNode = nodeMap.get(row.subject);
              const objectNode = nodeMap.get(row.object);
              if (subjectNode) {
                // 水色にして文字は濃い色にする（可読性向上）
                subjectNode.color.background = '#67e8f9'; // light-cyan
                subjectNode.color.highlight.background = '#06b6d4'; // cyan-500
                subjectNode.font.color = '#1f2937'; // dark text for contrast
              }
              if (objectNode) {
                objectNode.color.background = '#67e8f9';
                objectNode.color.highlight.background = '#06b6d4';
                objectNode.font.color = '#1f2937';
              }
            }
            
            // エッジ（述語）- 主語から目的語への有向エッジ
            const isImplicit = row.visibility === 'implicit';
            const isMetaUnused = !row.metacognition || String(row.metacognition).trim() === '';
            const edgeConfig = {
              id: edgeId++,
              from: row.subject,
              to: row.object,
              label: predicateLabel,
              arrows: {
                to: {
                  enabled: true,
                  type: 'arrow',
                  scaleFactor: 1
                }
              },
              color: {
                // エッジの色は常に黒にする（ユーザー指定）
                color: '#000000',
                highlight: '#374151'
              },
              // metacognition が「不使用」なら点線にする
              dashes: isMetaUnused ? [5, 5] : false,
              font: { 
                color: '#374151', 
                strokeWidth: 3, 
                strokeColor: '#ffffff',
                size: 12,
                background: 'rgba(255, 255, 255, 0.8)'
              },
              smooth: {
                enabled: true,
                type: 'dynamic'
              }
            };
            
            // 自己ループの場合の特別な設定
            if (row.subject === row.object) {
              (edgeConfig as any).selfReferenceSize = 50;
              (edgeConfig as any).smooth = {
                enabled: true,
                type: 'curvedCW',
                roundness: 0.6
              };
            }
            
            // No dashPattern handling needed because implicit edges should be solid.
            edges.push(edgeConfig);
          });
        });
        // DEBUG: report counts
        console.debug('[NetworkVisualization] built nodes=', nodes.length, 'edges=', edges.length);

        // vis.jsのデータセット
        const nodesDataSet = new window.vis.DataSet(nodes);
        const edgesDataSet = new window.vis.DataSet(edges);
        nodesDSRef.current = nodesDataSet;
        edgesDSRef.current = edgesDataSet;
        const data = {
          nodes: nodesDataSet,
          edges: edgesDataSet
        };

        // ネットワークオプション
        const options = {
          nodes: {
            shape: 'ellipse',
            size: 30,
            borderWidth: 2,
            borderWidthSelected: 3,
            font: {
              size: 14,
              face: 'sans-serif',
              multi: true,
              align: 'center'
            },
            scaling: {
              min: 30,
              max: 60,
              label: {
                enabled: true,
                min: 12,
                max: 16
              }
            }
          },
          edges: {
            width: 2,
            font: {
              size: 12,
              align: 'middle',
              face: 'sans-serif'
            },
            smooth: {
              type: 'dynamic',
              roundness: 0.5
            }
          },
          physics: {
            enabled: true,
            barnesHut: {
              gravitationalConstant: -3000,
              centralGravity: 0.1,
              springLength: 150,
              springConstant: 0.04,
              damping: 0.09,
              avoidOverlap: 0.5
            },
            stabilization: {
              enabled: true,
              iterations: 1000,
              updateInterval: 50,
              onlyDynamicEdges: false,
              fit: true
            }
          },
          layout: {
            improvedLayout: true,
            hierarchical: false
          },
          interaction: {
            hover: true,
            tooltipDelay: 200,
            hideEdgesOnDrag: true,
            navigationButtons: false,
            keyboard: false,
            zoomView: true,
            dragView: true
          }
        };
        
  // ネットワークを作成
  const network = new window.vis.Network(networkRef.current, data, options);
  networkInstanceRef.current = network;
        
        // イベントハンドラ
        network.on('stabilizationProgress', function(params) {
          const maxWidth = 496;
          const minWidth = 20;
          const widthFactor = params.iterations / params.total;
          const width = Math.max(minWidth, maxWidth * widthFactor);
          
          // プログレスバーを表示する場合はここに追加
        });
        
        network.once('stabilizationIterationsDone', function() {
          network.setOptions({ physics: { enabled: false } });
          setIsLoading(false);
        });
        
        // ウィンドウリサイズ時の再描画
        const handleResize = () => {
          network.fit();
        };
        window.addEventListener('resize', handleResize);
        
        // クリーンアップ
        return () => {
          window.removeEventListener('resize', handleResize);
          if (network) {
            try { network.destroy(); } catch (e) {}
            networkInstanceRef.current = null;
            nodesDSRef.current = null;
            edgesDSRef.current = null;
          }
        };
        
      } catch (error) {
        console.error('ネットワーク初期化エラー:', error);
        setNetworkError(true);
        setIsLoading(false);
      }
    };
    
    // loadVisJs は初期化処理を行い、クリーンアップ関数を返す
    let cleanupFn: any = null;
    loadVisJs().then((cleanup) => {
      cleanupFn = cleanup;
    }).catch((err) => {
      console.error('vis.js load/init error:', err);
      setNetworkError(true);
      setIsLoading(false);
    });

    // effect のクリーンアップで Network のクリーンアップも行う
    return () => {
      if (typeof cleanupFn === 'function') {
        try { cleanupFn(); } catch (e) {}
      }
    };
    
  }, [semanticData, currentSlideIndex]);

  // When selectedSemanticRow changes, update node colors in-place instead of recreating the network
  useEffect(() => {
    try {
      const nodesDS = nodesDSRef.current;
      if (!nodesDS) return;

      // compute selected node ids from selectedSemanticRow
      const selectedNodeIds = new Set<string>();
      if (typeof selectedSemanticRow === 'number' && selectedSemanticRow !== null) {
        let global = 0;
        for (const [sIdx, sData] of Object.entries(semanticData as any)) {
          const arr = Array.isArray(sData) ? (sData as any[]) : [];
          for (let r = 0; r < arr.length; r++) {
            if (global === selectedSemanticRow) {
              const row = arr[r];
              if (row && row.subject) selectedNodeIds.add(row.subject);
              if (row && row.object) selectedNodeIds.add(row.object);
              break;
            }
            global++;
          }
          if (selectedNodeIds.size > 0) break;
        }
      }

      // compute default color for each node based on semanticData (implicit vs explicit)
      const defaultColorById: Record<string, { background: string; border: string; highlight: any }> = {};
      Object.values(semanticData as any).forEach((slideArr: any) => {
        (Array.isArray(slideArr) ? slideArr : []).forEach((row: any) => {
          if (!row) return;
          const idCandidates = [row.subject, row.object].filter(Boolean);
          idCandidates.forEach((id: string) => {
            if (!id) return;
            const isImplicit = row.visibility === 'implicit';
            if (!defaultColorById[id]) {
              defaultColorById[id] = isImplicit ? {
                background: '#67e8f9', border: '#1f2937', highlight: { background: '#06b6d4', border: '#111827' }
              } : {
                background: '#86efac', border: '#1f2937', highlight: { background: '#22c55e', border: '#111827' }
              };
            }
            // if any row marks it implicit, keep implicit
            if (isImplicit) {
              defaultColorById[id] = { background: '#67e8f9', border: '#1f2937', highlight: { background: '#06b6d4', border: '#111827' } };
            }
          });
        });
      });

      // prepare updates for all nodes
      const allNodes = nodesDS.get();
      const updates = allNodes.map((n: any) => {
        const id = n.id;
        if (selectedNodeIds.has(id)) {
          return { id, color: { background: '#fde68a', border: '#92400e', highlight: { background: '#f59e0b', border: '#92400e' } } };
        }
        const def = defaultColorById[id];
        if (def) return { id, color: def };
        return { id, color: { background: '#86efac', border: '#1f2937', highlight: { background: '#22c55e', border: '#111827' } } };
      });
      nodesDS.update(updates);
    } catch (e) {
      // ignore
    }
  }, [selectedSemanticRow, semanticData]);
  
  if (networkError) {
    return (
      <div className="h-full p-3 bg-gray-50 rounded">
        <div className="w-full h-full bg-white border border-gray-300 rounded flex items-center justify-center text-gray-500">
          ネットワークの読み込みに失敗しました
        </div>
      </div>
    );
  }
  
  return (
    <div className="h-full p-3 bg-gray-50 rounded network-visualization" onPointerDown={(e) => { e.stopPropagation(); }} onMouseDown={(e) => { e.stopPropagation(); }} onClick={(e) => { e.stopPropagation(); }}>
      <div className="w-full h-full bg-white border border-gray-300 rounded relative">
        <div ref={networkRef} className="w-full h-full" />
        {isLoading && (
          <div className="absolute inset-0 bg-white bg-opacity-75 flex items-center justify-center">
            <div className="text-gray-600">ネットワークを読み込み中...</div>
          </div>
        )}
        <div className="absolute top-2 right-2 text-xs text-gray-500 bg-white px-2 py-1 rounded shadow">
          マウスホイール: ズーム | ドラッグ: ノード移動
        </div>
      </div>
    </div>
  );
};

// ==================== スライドサムネイル一覧コンポーネント ====================
const SlideThumbnails = ({ slides, currentSlideIndex, onSlideSelect, onDragStart, onDragOver, onDrop, onContextMenu, height }) => (
  <div
    className="border-t border-gray-300 bg-gray-50 p-4 overflow-x-auto"
    style={{ height: `${height}px` }}
  >
    <div className="flex space-x-4">
      {slides.map((slide, index) => (
        <DraggableSlide
          key={index}
          slide={slide}
          index={index}
          isSelected={currentSlideIndex === index}
          onSelect={onSlideSelect}
          onDragStart={onDragStart}
          onDragOver={onDragOver}
          onDrop={onDrop}
          onContextMenu={onContextMenu}
        />
      ))}
    </div>
  </div>
);

// ==================== オントロジーXMLローダーコンポーネント ====================
const OntologyXMLLoader = ({ onDataLoaded, onError }) => {
  const [isLoading, setIsLoading] = useState(false);
  const [fileName, setFileName] = useState('');
  const fileInputRef = useRef(null);

  const parseXML = (xmlText, fileName) => {
    try {
      const parser = new DOMParser();
      const xmlDoc = parser.parseFromString(xmlText, 'text/xml');
      
      // パースエラーチェック
      const parseError = xmlDoc.querySelector('parsererror');
      if (parseError) {
        throw new Error('XMLパースエラー: ' + parseError.textContent);
      }
      
      // 基本概念の解析
      const conceptNodes = xmlDoc.querySelectorAll('W_CONCEPTS > CONCEPT');
      const parsedConcepts = Array.from(conceptNodes).map(node => ({
        id: node.getAttribute('id'),
        label: node.querySelector('LABEL')?.textContent || '',
        x: parseInt(node.querySelector('POS')?.getAttribute('x') || '0'),
        y: parseInt(node.querySelector('POS')?.getAttribute('y') || '0'),
        def: node.querySelector('DEF')?.textContent || '',
        slots: Array.from(node.querySelectorAll('SLOT')).map(slot => ({
          id: slot.getAttribute('id'),
          role: slot.getAttribute('role'),
          classConstraint: slot.getAttribute('class_constraint')
        }))
      }));

      // ISA関係の解析
      const isaNodes = xmlDoc.querySelectorAll('ISA');
      const parsedRelations = Array.from(isaNodes).map(node => ({
        id: node.getAttribute('id'),
        parent: node.getAttribute('parent'),
        child: node.getAttribute('child'),
        type: 'isa'
      }));

      // データ検証
      if (parsedConcepts.length === 0) {
        throw new Error('概念が見つかりませんでした');
      }

      return {
        concepts: parsedConcepts,
        relations: parsedRelations,
        metadata: {
          fileName,
          conceptCount: parsedConcepts.length,
          relationCount: parsedRelations.length,
          loadedAt: new Date().toISOString()
        }
      };
    } catch (error) {
      throw new Error(`XMLパース中にエラーが発生しました: ${error.message}`);
    }
  };

  const handleFileUpload = async (event) => {
    const file = event.target.files[0];
    if (!file) return;

    setIsLoading(true);
    setFileName(file.name);

    try {
      const text = await file.text();
      const parsedData = parseXML(text, file.name);
      
      if (onDataLoaded) {
        onDataLoaded(parsedData);
      }
    } catch (error) {
      console.error('ファイル読み込みエラー:', error);
      if (onError) {
        onError(error);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();

    const files = e.dataTransfer.files;
    if (files.length > 0 && files[0].name.endsWith('.xml')) {
      // ファイル入力要素に直接ファイルを設定できないため、
      // 手動でファイルを読み込む
      const file = files[0];
      setIsLoading(true);
      setFileName(file.name);

      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const parsedData = parseXML(e.target.result, file.name);
          if (onDataLoaded) {
            onDataLoaded(parsedData);
          }
        } catch (error) {
          console.error('ファイル読み込みエラー:', error);
          if (onError) {
            onError(error);
          }
        } finally {
          setIsLoading(false);
        }
      };
      reader.readAsText(file);
    }
  };

  return (
    <div className="w-full h-full flex items-center justify-center">
      <div className="w-full max-w-2xl">
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileUpload}
          accept=".xml"
          className="hidden"
        />
        
        <div
          className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center hover:border-blue-400 transition-colors cursor-pointer"
          onClick={() => fileInputRef.current?.click()}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
        >
          {isLoading ? (
            <div className="flex flex-col items-center gap-4">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500"></div>
              <p className="text-gray-600">ファイルを読み込み中...</p>
            </div>
          ) : fileName ? (
            <div className="flex flex-col items-center gap-4">
              <Type className="w-12 h-12 text-green-500" />
              <p className="text-gray-700 font-medium">{fileName}</p>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }}
                className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600 transition"
              >
                別のファイルを選択
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-4">
              <Upload className="w-12 h-12 text-gray-400" />
              <div>
                <p className="text-gray-600 mb-2">XMLファイルをドロップまたはクリックして選択</p>
                <p className="text-sm text-gray-400">対応形式: .xml</p>
              </div>
              <button className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600 transition">
                ファイルを選択
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ==================== オントロジーグラフビューアコンポーネント ====================
const OntologyGraphViewer = ({ data, filterConfig = { includeResearchCognitive: true } }) => {
  const [filteredConcepts, setFilteredConcepts] = useState([]);
  const [filteredRelations, setFilteredRelations] = useState([]);
  const [selectedConcept, setSelectedConcept] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [isSimulating, setIsSimulating] = useState(true);
  const [nodePositions, setNodePositions] = useState({});
  const [nodeVelocities, setNodeVelocities] = useState({});
  const [isSidebarVisible, setIsSidebarVisible] = useState(true);
  
  const canvasRef = useRef(null);
  const animationFrameRef = useRef(null);

  // 物理シミュレーションのパラメータ
  const REPULSION_FORCE = 10000;
  const ATTRACTION_FORCE = 0.01;
  const DAMPING = 0.9;
  const MIN_DISTANCE = 200;
  const MAX_VELOCITY = 10;

  // データのフィルタリング
  useEffect(() => {
    if (!data) return;

    const { concepts, relations } = data;

    if (filterConfig.includeResearchCognitive) {
      // 「研究活動における」を含む認知活動の概念を見つける
      const researchCognitiveConcepts = concepts.filter(c => 
        c.label.includes('研究活動における') && c.label.includes('認知活動')
      );

      // 子孫を再帰的に収集する関数
      const collectDescendants = (conceptLabels, visited = new Set()) => {
        const descendants = new Set(conceptLabels);
        
        conceptLabels.forEach(label => {
          if (visited.has(label)) return;
          visited.add(label);
          
          const children = relations
            .filter(r => r.parent === label)
            .map(r => r.child);
          
          const childDescendants = collectDescendants(children, visited);
          childDescendants.forEach(d => descendants.add(d));
        });
        
        return descendants;
      };

      const targetLabels = collectDescendants(researchCognitiveConcepts.map(c => c.label));
      
      const filtered = concepts.filter(c => targetLabels.has(c.label));
      const filteredRels = relations.filter(r => 
        targetLabels.has(r.parent) && targetLabels.has(r.child)
      );

      setFilteredConcepts(filtered);
      setFilteredRelations(filteredRels);

      // 初期位置設定
      const childLabels = new Set(filteredRels.map(r => r.child));
      const rootConcepts = filtered.filter(c => !childLabels.has(c.label));

      const initialPositions = {};
      const initialVelocities = {};
      filtered.forEach((concept, index) => {
        if (rootConcepts.some(r => r.id === concept.id)) {
          initialPositions[concept.id] = {
            x: -400 + (rootConcepts.findIndex(r => r.id === concept.id) * 200),
            y: -250
          };
        } else {
          initialPositions[concept.id] = {
            x: concept.x / 20,
            y: concept.y / 20
          };
        }
        initialVelocities[concept.id] = { x: 0, y: 0 };
      });
      setNodePositions(initialPositions);
      setNodeVelocities(initialVelocities);
    } else {
      setFilteredConcepts(concepts);
      setFilteredRelations(relations);

      const initialPositions = {};
      const initialVelocities = {};
      concepts.forEach((concept) => {
        initialPositions[concept.id] = {
          x: concept.x / 20,
          y: concept.y / 20
        };
        initialVelocities[concept.id] = { x: 0, y: 0 };
      });
      setNodePositions(initialPositions);
      setNodeVelocities(initialVelocities);
    }
  }, [data, filterConfig]);

  // Force-Directed Layout の計算
  const calculateForces = () => {
    const forces = {};
    const positions = { ...nodePositions };
    const velocities = { ...nodeVelocities };

    const childLabels = new Set(filteredRelations.map(r => r.child));
    const rootConcepts = filteredConcepts.filter(c => !childLabels.has(c.label));
    const rootIds = new Set(rootConcepts.map(c => c.id));

    filteredConcepts.forEach(concept => {
      forces[concept.id] = { x: 0, y: 0 };
    });

    // 反発力の計算
    for (let i = 0; i < filteredConcepts.length; i++) {
      for (let j = i + 1; j < filteredConcepts.length; j++) {
        const node1 = filteredConcepts[i];
        const node2 = filteredConcepts[j];
        const pos1 = positions[node1.id];
        const pos2 = positions[node2.id];

        if (!pos1 || !pos2) continue;

        const dx = pos2.x - pos1.x;
        const dy = pos2.y - pos1.y;
        const distance = Math.sqrt(dx * dx + dy * dy);

        if (distance > 0 && distance < MIN_DISTANCE * 3) {
          const force = REPULSION_FORCE / (distance * distance);
          const fx = (dx / distance) * force;
          const fy = (dy / distance) * force;

          forces[node1.id].x -= fx;
          forces[node1.id].y -= fy;
          forces[node2.id].x += fx;
          forces[node2.id].y += fy;
        }
      }
    }

    // 引力の計算
    filteredRelations.forEach(relation => {
      const parentConcept = filteredConcepts.find(c => c.label === relation.parent);
      const childConcept = filteredConcepts.find(c => c.label === relation.child);

      if (parentConcept && childConcept) {
        const pos1 = positions[parentConcept.id];
        const pos2 = positions[childConcept.id];

        if (!pos1 || !pos2) return;

        const dx = pos2.x - pos1.x;
        const dy = pos2.y - pos1.y;
        const distance = Math.sqrt(dx * dx + dy * dy);

        if (distance > MIN_DISTANCE) {
          const force = ATTRACTION_FORCE * (distance - MIN_DISTANCE);
          const fx = (dx / distance) * force;
          const fy = (dy / distance) * force;

          forces[parentConcept.id].x += fx;
          forces[parentConcept.id].y += fy;
          forces[childConcept.id].x -= fx;
          forces[childConcept.id].y -= fy;
        }
      }
    });

    // 速度と位置の更新
    filteredConcepts.forEach(concept => {
      if (rootIds.has(concept.id) || selectedConcept?.id === concept.id) {
        return;
      }

      velocities[concept.id].x += forces[concept.id].x;
      velocities[concept.id].y += forces[concept.id].y;

      velocities[concept.id].x *= DAMPING;
      velocities[concept.id].y *= DAMPING;

      const speed = Math.sqrt(
        velocities[concept.id].x * velocities[concept.id].x +
        velocities[concept.id].y * velocities[concept.id].y
      );
      if (speed > MAX_VELOCITY) {
        velocities[concept.id].x = (velocities[concept.id].x / speed) * MAX_VELOCITY;
        velocities[concept.id].y = (velocities[concept.id].y / speed) * MAX_VELOCITY;
      }

      positions[concept.id].x += velocities[concept.id].x;
      positions[concept.id].y += velocities[concept.id].y;
    });

    setNodePositions(positions);
    setNodeVelocities(velocities);
  };

  // シミュレーションループ
  useEffect(() => {
    if (isSimulating && filteredConcepts.length > 0) {
      const animate = () => {
        calculateForces();
        animationFrameRef.current = requestAnimationFrame(animate);
      };
      animationFrameRef.current = requestAnimationFrame(animate);
    } else if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
    }

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [isSimulating, filteredConcepts.length]);

  // Canvas描画処理
  useEffect(() => {
    if (!canvasRef.current || filteredConcepts.length === 0) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    
    canvas.width = canvas.offsetWidth;
    canvas.height = canvas.offsetHeight;

    ctx.fillStyle = '#f8f9fa';
    ctx.fillRect(0, 0, 1920, 1080);

    ctx.save();
    ctx.translate(pan.x + canvas.width / 2, pan.y + canvas.height / 2);
    ctx.scale(zoom, zoom);

    // グリッド描画
    ctx.strokeStyle = '#e0e0e0';
    ctx.lineWidth = 0.5;
    const gridSize = 50;
    const gridRange = 2000;
    for (let x = -gridRange; x < gridRange; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, -gridRange);
      ctx.lineTo(x, gridRange);
      ctx.stroke();
    }
    for (let y = -gridRange; y < gridRange; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(-gridRange, y);
      ctx.lineTo(gridRange, y);
      ctx.stroke();
    }

    // 関係線の描画
    filteredRelations.forEach(relation => {
      const parentConcept = filteredConcepts.find(c => c.label === relation.parent);
      const childConcept = filteredConcepts.find(c => c.label === relation.child);
      
      if (parentConcept && childConcept) {
        const parentPos = nodePositions[parentConcept.id] || { x: 0, y: 0 };
        const childPos = nodePositions[childConcept.id] || { x: 0, y: 0 };

        ctx.beginPath();
        ctx.strokeStyle = '#666';
        ctx.lineWidth = 2;
        ctx.moveTo(parentPos.x, parentPos.y);
        ctx.lineTo(childPos.x, childPos.y);
        ctx.stroke();

        const angle = Math.atan2(
          childPos.y - parentPos.y,
          childPos.x - parentPos.x
        );
        const arrowLength = 10;
        ctx.beginPath();
        ctx.moveTo(childPos.x, childPos.y);
        ctx.lineTo(
          childPos.x - arrowLength * Math.cos(angle - Math.PI / 6),
          childPos.y - arrowLength * Math.sin(angle - Math.PI / 6)
        );
        ctx.moveTo(childPos.x, childPos.y);
        ctx.lineTo(
          childPos.x - arrowLength * Math.cos(angle + Math.PI / 6),
          childPos.y - arrowLength * Math.sin(angle + Math.PI / 6)
        );
        ctx.stroke();
      }
    });

    // 概念ノードの描画
    const childLabels = new Set(filteredRelations.map(r => r.child));
    
    filteredConcepts.forEach(concept => {
      const pos = nodePositions[concept.id] || { x: 0, y: 0 };
      
      ctx.font = '14px monospace';
      const textMetrics = ctx.measureText(concept.label);
      const padding = 20;
      const width = textMetrics.width + padding * 2;
      const height = 40;

      const isRoot = !childLabels.has(concept.label);
      const isHighlighted = searchTerm && concept.label.toLowerCase().includes(searchTerm.toLowerCase());
      
      ctx.fillStyle = isRoot 
        ? 'rgba(200, 100, 100, 0.8)'
        : selectedConcept?.id === concept.id 
        ? 'rgba(255, 127, 80, 0.8)' 
        : isHighlighted 
        ? 'rgba(100, 200, 100, 0.8)'
        : 'rgba(240, 230, 140, 1.0)';
      ctx.strokeStyle = isRoot ? '#800' : '#333';
      ctx.lineWidth = isRoot ? 3 : 2;
      
      ctx.shadowColor = 'rgba(0, 0, 0, 0.2)';
      ctx.shadowBlur = 5;
      ctx.shadowOffsetX = 2;
      ctx.shadowOffsetY = 2;
      
      ctx.fillRect(pos.x - width/2, pos.y - height/2, width, height);
      ctx.strokeRect(pos.x - width/2, pos.y - height/2, width, height);
      
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;

      ctx.fillStyle = '#000';
      ctx.font = '14px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(concept.label, pos.x, pos.y);
    });

    ctx.restore();
  }, [filteredConcepts, filteredRelations, selectedConcept, searchTerm, zoom, pan, nodePositions]);

  // マウスイベントハンドラ
  const handleCanvasClick = (event) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left - pan.x - canvas.width / 2) / zoom;
    const y = (event.clientY - rect.top - pan.y - canvas.height / 2) / zoom;

    const clickedConcept = filteredConcepts.find(concept => {
      const pos = nodePositions[concept.id] || { x: 0, y: 0 };
      
      const ctx = canvas.getContext('2d');
      ctx.font = '14px monospace';
      const textMetrics = ctx.measureText(concept.label);
      const padding = 20;
      const width = textMetrics.width + padding * 2;
      const height = 40;
      
      return x >= pos.x - width/2 && x <= pos.x + width/2 &&
             y >= pos.y - height/2 && y <= pos.y + height/2;
    });

    setSelectedConcept(clickedConcept || null);
  };

  const handleMouseDown = (e) => {
    if (e.shiftKey) {
      setIsDragging(true);
      setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
    }
  };

  const handleMouseMove = (e) => {
    if (isDragging) {
      setPan({
        x: e.clientX - dragStart.x,
        y: e.clientY - dragStart.y
      });
    }
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleWheel = (e) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? 0.9 : 1.1;
    setZoom(prev => Math.max(0.3, Math.min(3, prev * delta)));
  };

  const handleZoomIn = () => setZoom(prev => Math.min(prev * 1.2, 3));
  const handleZoomOut = () => setZoom(prev => Math.max(prev / 1.2, 0.3));
  const handleResetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  if (!data) {
    return (
      <div className="flex items-center justify-center h-full">
        <p className="text-gray-500">データがロードされていません</p>
      </div>
    );
  }

  return (
    <div className="flex h-full">
      {/* サイドパネル */}
      <div className={`bg-white border-r overflow-y-auto transition-all duration-300 ${
        isSidebarVisible ? 'w-80' : 'w-0'
      }`}>
        <div className={`${isSidebarVisible ? 'p-4' : 'overflow-hidden'}`}>
          {/* 検索ボックス */}
          <div className="mb-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={20} />
              <input
                type="text"
                placeholder="概念を検索..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* メタデータ表示 */}
          {data.metadata && (
            <div className="mb-4 p-3 bg-gray-50 rounded-lg text-sm">
              <p className="text-gray-600">ファイル: {data.metadata.fileName}</p>
              <p className="text-gray-600">概念数: {filteredConcepts.length} / {data.metadata.conceptCount}</p>
              <p className="text-gray-600">関係数: {filteredRelations.length} / {data.metadata.relationCount}</p>
            </div>
          )}

          {/* シミュレーション制御 */}
          <div className="mb-4">
            <button
              onClick={() => setIsSimulating(!isSimulating)}
              className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-gray-100 hover:bg-gray-200 rounded transition"
            >
              {isSimulating ? <Pause size={16} /> : <Play size={16} />}
              {isSimulating ? 'シミュレーション停止' : 'シミュレーション開始'}
            </button>
          </div>

          {/* 選択された概念の詳細 */}
          {selectedConcept && (
            <div className="p-4 bg-blue-50 rounded-lg">
              <h3 className="font-bold text-lg mb-2">{selectedConcept.label}</h3>
              {selectedConcept.def && (
                <p className="text-sm text-gray-600 mb-2">{selectedConcept.def}</p>
              )}
              {selectedConcept.slots.length > 0 && (
                <div className="mt-2">
                  <p className="text-sm font-semibold">スロット:</p>
                  <ul className="text-sm text-gray-600">
                    {selectedConcept.slots.map(slot => (
                      <li key={slot.id}>• {slot.role} ({slot.classConstraint})</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* グラフ表示エリア */}
      <div className="flex-1 relative">
        {/* サイドバートグルボタン */}
        <button
          onClick={() => setIsSidebarVisible(!isSidebarVisible)}
          className="absolute top-4 left-4 z-10 p-2 bg-white rounded-lg shadow-md hover:bg-gray-100"
          title={isSidebarVisible ? 'サイドバーを隠す' : 'サイドバーを表示'}
        >
          {isSidebarVisible ? (
            <ChevronLeft size={20} />
          ) : (
            <ChevronRight size={20} />
          )}
        </button>

        {/* ズームコントロール */}
        <div className="absolute top-4 right-4 flex flex-col gap-2 bg-white rounded-lg shadow-md p-2">
          <button
            onClick={handleZoomIn}
            className="p-2 hover:bg-gray-100 rounded"
            title="ズームイン"
          >
            <ZoomIn size={20} />
          </button>
          <button
            onClick={handleZoomOut}
            className="p-2 hover:bg-gray-100 rounded"
            title="ズームアウト"
          >
            <ZoomOut size={20} />
          </button>
          <button
            onClick={handleResetView}
            className="p-2 hover:bg-gray-100 rounded"
            title="リセット"
          >
            <Move size={20} />
          </button>
        </div>

        {/* 操作説明 */}
        <div className="absolute bottom-4 left-4 bg-white rounded-lg shadow-md p-3 text-sm text-gray-600">
          <p>Shift + ドラッグ: 画面移動</p>
          <p>マウスホイール: ズーム</p>
          <p>クリック: 概念選択</p>
          <p className="text-xs mt-1">ルートノード（赤）と選択中のノードは固定</p>
        </div>

        {/* ズームレベル表示 */}
        <div className={`absolute top-4 ${isSidebarVisible ? 'left-16' : 'left-16'} bg-white rounded-lg shadow-md px-3 py-2 text-sm text-gray-700`}>
          ズーム: {Math.round(zoom * 100)}%
        </div>

        {/* Canvas */}
        <canvas
          ref={canvasRef}
          className="w-full h-full cursor-crosshair"
          onClick={handleCanvasClick}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onWheel={handleWheel}
        />
      </div>
    </div>
  );
};

{/* <div className="flex-1 p-4 bg-white overflow-hidden flex flex-col" style={{ minWidth: 0 }}></div>の中にMetaCognitionPanelやUnfiedSemanticEditorが配置されている */}

// ==================== メタ認知知識パネル ====================
const MetaCognitionPanel = ({ highlightedIndices, onAreaClick }: { highlightedIndices: number[], onAreaClick?: (index: number) => void }) => {
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const areas = [
    '領域1', '領域2', '領域3', '領域4', '領域5', '領域6', '領域7'
  ];
  useEffect(() => {
    setSelectedIndices(highlightedIndices.filter(idx => idx >= 0 && idx < areas.length));
  }, [highlightedIndices]);
  const handleClick = (idx: number) => {
    setSelectedIndices([idx]);
    if (onAreaClick) onAreaClick(idx);
  };
  return (
    <div className="meta-cognition-panel w-full h-full bg-white border border-gray-200 rounded-lg shadow p-4 flex flex-col">
      <h2 className="text-lg font-semibold mb-4 text-blue-800">メタ認知知識 (Meta-cognitive Knowledge)</h2>
      <div className="flex flex-col gap-4 flex-1 min-h-0 overflow-y-auto">
        {areas.map((label, idx) => (
          <div
            key={idx}
            className={`border rounded p-3 cursor-pointer transition-colors ${selectedIndices.includes(idx) ? 'bg-blue-200 border-blue-500' : 'bg-gray-50'}`}
            onClick={() => handleClick(idx)}
          >
            {label}
          </div>
        ))}
      </div>
      
    </div>
  );
};

// ==================== メインコンポーネント ====================
function MelageEditor() {
  // メタ認知知識パネル外クリックでハイライト解除
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      const panel = document.querySelector('.meta-cognition-panel');
      const network = document.querySelector('.network-visualization');
      // If MetaCognitionPanel exists and the click is outside it,
      // clear highlights/selection — BUT do not clear when the click is inside the network visualization.
      if (panel && !panel.contains(e.target as Node) && !(network && network.contains(e.target as Node))) {
        setHighlightedMetaAreas([]);
        setSelectedSemanticRows([]);
        setSelectedSemanticRow(null);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);
  // メタ認知知識の複数ハイライト用
  const [highlightedMetaAreas, setHighlightedMetaAreas] = useState<number[]>([]);
  const [highlightedMetaArea, setHighlightedMetaArea] = useState<number | null>(null);
  const [markdown, setMarkdown] = useState(initialMarkdown);
  const [slides, setSlides] = useState([]);
  // 編集中のスライドHTMLを保持
  const [editingSlideHTML, setEditingSlideHTML] = useState('');
  const editingDebounceRef = useRef<number | null>(null);
  const [currentSlideIndex, setCurrentSlideIndex] = useState(0);
  const [contextMenu, setContextMenu] = useState(null);
  const [draggedSlide, setDraggedSlide] = useState(null);
  const [semanticData, setSemanticData] = useState({});
  const [selectedSemanticRow, setSelectedSemanticRow] = useState<number | null>(null);
  // 複数選択対応: MetaCognitionPanel の領域クリック時に複数行を選択するための配列
  const [selectedSemanticRows, setSelectedSemanticRows] = useState<number[]>([]);
  const [highlightedLines, setHighlightedLines] = useState([]);
  const [semanticHighlightedLines, setSemanticHighlightedLines] = useState([]);
  const [markdownContextMenu, setMarkdownContextMenu] = useState(null);
  const [selectedRange, setSelectedRange] = useState(null);
  const textareaRef = useRef(null);
  const lastHoveredEl = useRef<HTMLElement | null>(null);
  const slideEditableRef = useRef<HTMLDivElement | null>(null);
  const orderedCounterRef = useRef<number>(1);
  const prevHighlightedNodesRef = useRef<HTMLElement[]>([]);
  const selectedImageRef = useRef<HTMLElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const isResizingRef = useRef(false);
  const [leftPanelWidth, setLeftPanelWidth] = useState(40);
  const [previewHeight, setPreviewHeight] = useState(40);
  const [thumbnailHeight, setThumbnailHeight] = useState(150);
  const [activeTab, setActiveTab] = useState('markdown');
  const [ontologyData, setOntologyData] = useState(null);
  const [ontologyError, setOntologyError] = useState(null);
  // --- 追加: メタ認知/セマンティックエディタの高さ管理 ---
  const DIVIDER_HEIGHT = 8; // px
  const INIT_META_HEIGHT = 180; // px (初期値)
  const INIT_SEMANTIC_HEIGHT = 420; // px (初期値)
  const [metaPanelHeight, setMetaPanelHeight] = useState(INIT_META_HEIGHT);
  const [semanticEditorHeight, setSemanticEditorHeight] = useState(INIT_SEMANTIC_HEIGHT);
  // メタ認知パネルの表示・非表示フラグ
  const [isMetaPanelVisible, setIsMetaPanelVisible] = useState(true);
  const handleVerticalResize = useCallback((delta: number) => {
    setMetaPanelHeight(prevMeta => {
      const container = document.querySelector('.meta-semantic-container') as HTMLElement | null;
      if (!container) return prevMeta;
      const totalHeight = container.clientHeight;
      let newMeta = prevMeta + delta;
      if (newMeta < DIVIDER_HEIGHT) newMeta = DIVIDER_HEIGHT;
      if (newMeta > totalHeight - DIVIDER_HEIGHT) newMeta = totalHeight - DIVIDER_HEIGHT;
      setSemanticEditorHeight(totalHeight - newMeta - DIVIDER_HEIGHT);
      return newMeta;
    });
  }, []);

  useEffect(() => {
    const parsedSlides = parseMarkdown(markdown);
    setSlides(parsedSlides);
  }, [markdown]);

  // reset ordered list counter when switching slides or tabs
  useEffect(() => {
    orderedCounterRef.current = 1;
  }, [currentSlideIndex, activeTab]);

  // HTML -> Markdown の簡易変換 (h1/h2/h3, ul/li, strong/em, br, p/div)
  const htmlToMarkdown = (html: string) => {
    const doc = document.createElement('div');
    doc.innerHTML = html || '';

    const convertNode = (node: ChildNode): string => {
      if (node.nodeType === Node.TEXT_NODE) {
        // preserve user's explicit newlines/spaces within text nodes
        return (node.textContent || '').replace(/\u00A0/g, ' ');
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return '';
      const el = node as HTMLElement;
      const tag = el.tagName.toLowerCase();
      // detect shape wrapper inserted by parseMarkdown
      if (tag === 'div' && (el as any).dataset && (el as any).dataset.shapeId) {
        try {
          const id = (el as any).dataset.shapeId;
          const svg = el.querySelector('svg');
          let type = 'rectangle';
          let w = svg?.getAttribute('width') || svg?.getAttribute('viewBox')?.split(' ')[2] || '';
          let h = svg?.getAttribute('height') || svg?.getAttribute('viewBox')?.split(' ')[3] || '';
          let fill = '';
          let stroke = '';
          if (svg) {
            const rect = svg.querySelector('rect');
            const circle = svg.querySelector('circle');
            const poly = svg.querySelector('polygon');
            const shapeEl = rect || circle || poly;
            if (rect) type = 'rectangle';
            else if (circle) type = 'circle';
            else if (poly) type = 'triangle';
            if (shapeEl) {
              fill = (shapeEl.getAttribute('fill') || '').trim();
              stroke = (shapeEl.getAttribute('stroke') || '').trim();
            }
          }
          // encode attributes to avoid spaces
          const esc = (v: any) => encodeURIComponent(String(v || ''));
          return `<!--shape id=${id} type=${type} w=${esc(w)} h=${esc(h)} fill=${esc(fill)} stroke=${esc(stroke)}-->`;
        } catch (e) {
          // fall through
        }
      }
      if (tag === 'h1') return '# ' + Array.from(el.childNodes).map(convertNode).join('').trim();
      if (tag === 'h2') return '## ' + Array.from(el.childNodes).map(convertNode).join('').trim();
      if (tag === 'h3') return '### ' + Array.from(el.childNodes).map(convertNode).join('').trim();
      if (tag === 'br') return '\n';
      if (tag === 'ul') {
        return Array.from(el.children as any).map((li: any) => {
          // detect checkbox input
          const firstEl = (li.firstElementChild) as HTMLElement | null;
          if (firstEl && firstEl.tagName.toLowerCase() === 'input' && (firstEl as HTMLInputElement).type === 'checkbox') {
            const checked = (firstEl as HTMLInputElement).checked;
            // clone and remove input for text extraction
            const clone = li.cloneNode(true) as HTMLElement;
            const inp = clone.querySelector('input[type="checkbox"]');
            if (inp) inp.remove();
            const text = Array.from(clone.childNodes).map(convertNode).join('').trim();
            return (checked ? '- [x] ' : '- [ ] ') + text;
          }

          // detect list-style-type from inline style
          const styleAttr = el.getAttribute('style') || '';
          const m = styleAttr.match(/list-style-type\s*:\s*([^;\s]+)/i);
          let prefix = '- ';
          if (m && m[1]) {
            const t = m[1].toLowerCase();
            if (t === 'circle') prefix = '* ';
            else if (t === 'square') prefix = '+ ';
            else prefix = '- ';
          }

          const text = Array.from(li.childNodes).map(convertNode).join('').trim();
          return prefix + text;
        }).join('\n');
      }
      if (tag === 'ol') {
        const styleAttr = el.getAttribute('style') || '';
        const useParen = /list-style-type\s*:\s*none/i.test(styleAttr);
        return Array.from(el.children as any).map((li: any, idx: number) => {
          let text = Array.from(li.childNodes).map(convertNode).join('').trim();
          if (useParen) {
            // strip any literal leading number+paren to avoid duplication, then format as `1) `
            text = text.replace(/^\s*\d+\)\s*/, '');
            return `${idx + 1}) ${text}`;
          }
          // normal ordered list (dot)
          text = text.replace(/^\s*\d+\.\s*/, '');
          return `${idx + 1}. ${text}`;
        }).join('\n');
      }
      if (tag === 'strong' || tag === 'b') return '**' + Array.from(el.childNodes).map(convertNode).join('') + '**';
      if (tag === 'em' || tag === 'i') return '*' + Array.from(el.childNodes).map(convertNode).join('') + '*';
      if (tag === 'img') {
        const src = (el.getAttribute('src') || '').trim();
        const alt = (el.getAttribute('alt') || '').trim();
        if (!src) return '';
        return `![${alt}](${src})`;
      }
      if (tag === 'p' || tag === 'div') {
        // preserve block-level separation created by user Enter
        // Trim leading/trailing whitespace for each child block so typing
        // on the next line doesn't carry over an accidental leading space.
        const childParts = Array.from(el.childNodes).map(convertNode).map(s => s || '').map(s => s.replace(/^\s+/, '').replace(/\s+$/, '')).filter(Boolean);
        return childParts.join('\n');
      }
      // default: inline container (no extra separators)
      return Array.from(el.childNodes).map(convertNode).join('');
    };

    const parts = Array.from(doc.childNodes).map(convertNode).map(s => s);
    // join top-level blocks with a single newline; preserve user explicit newlines
    let md = parts.join('\n');
    // Collapse accidental multiple newlines to a single newline so a single Enter
    // in the editor maps to one line break in Markdown (avoid multi-line gaps).
    md = md.replace(/\n{2,}/g, '\n');
    return md;
  };

  // Sync editable slide content into the editable div when slide changes,
  // but do not overwrite while the user is actively editing (focused).
  useEffect(() => {
    const el = slideEditableRef.current;
    if (!el) return;
    if (document.activeElement === el) return; // don't clobber while editing
    let desiredHtml = slides[currentSlideIndex]?.html || slides[currentSlideIndex]?.content || '';
    // If the slide HTML contains only an empty slide-content wrapper with a single <br>,
    // treat it as empty to avoid an accidental visual gap in the editable area.
    try {
      const onlyEmptySlideDiv = /^\s*<div[^>]*class=["'][^"']*slide-content[^"']*["'][^>]*>\s*(?:<br\s*\/?>)?\s*<\/div>\s*$/i;
      if (onlyEmptySlideDiv.test(desiredHtml)) {
        desiredHtml = '';
      }
    } catch (err) {}

    if (el.innerHTML !== desiredHtml) el.innerHTML = desiredHtml;
    setEditingSlideHTML(desiredHtml);
  }, [currentSlideIndex, slides]);

  // cleanup debounce on unmount
  useEffect(() => {
    return () => {
      try {
        if (editingDebounceRef.current) {
          clearTimeout(editingDebounceRef.current);
          editingDebounceRef.current = null;
        }
      } catch (err) {}
    };
  }, []);

  // Apply selected color to current selection inside slideEditable
  const applyColorToSelection = useCallback((color: string) => {
    const el = slideEditableRef.current;
    if (!el) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (!el.contains(range.commonAncestorContainer)) return; // only apply when selection inside editable

    try {
      // Wrap selection into a span with color style
      const span = document.createElement('span');
      span.style.color = color;
      // preserve existing inline styles by moving nodes
      const frag = range.extractContents();
      span.appendChild(frag);
      range.insertNode(span);
      // move caret after inserted span
      sel.removeAllRanges();
      const newRange = document.createRange();
      newRange.setStartAfter(span);
      newRange.collapse(true);
      sel.addRange(newRange);
      // update editing state and debounce sync
      setEditingSlideHTML(el.innerHTML);
      try { if (editingDebounceRef.current) clearTimeout(editingDebounceRef.current); } catch(e){}
      editingDebounceRef.current = window.setTimeout(() => {
        try {
          const html = el.innerHTML;
          const converted = htmlToMarkdown(html);
          const newSlidesRaw = (slides || []).map((s: any, idx: number) => idx === currentSlideIndex ? converted : (s.content || ''));
          const newMarkdown = newSlidesRaw.join('\n\n---\n\n');
          setMarkdown(newMarkdown);
          const parsed = parseMarkdown(newMarkdown);
          setSlides(parsed);
        } catch (err) {
          console.error('color apply sync failed', err);
        }
        editingDebounceRef.current = null;
      }, 200);
    } catch (err) {
      // fallback to execCommand for broader compatibility
      try {
        document.execCommand('styleWithCSS', false, 'true');
        document.execCommand('foreColor', false, color);
      } catch (e) {
        console.error('apply color failed', e);
      }
    }
  }, [slideEditableRef, slides, currentSlideIndex, htmlToMarkdown, setMarkdown, setSlides]);

  // listen to ColorPicker selection event
  useEffect(() => {
    const handler = (ev: any) => {
      const color = ev?.detail?.color;
      if (color) applyColorToSelection(color);
    };
    document.addEventListener('melage-color-selected', handler as EventListener);
    return () => document.removeEventListener('melage-color-selected', handler as EventListener);
  }, [applyColorToSelection]);

  // --- Image resize overlay / handlers ---
  const removeOverlay = () => {
    try {
      const ov = overlayRef.current;
      if (ov && ov.parentNode) ov.parentNode.removeChild(ov);
    } catch (e) {}
    // detach drag handler from image if present
    try {
      const img = selectedImageRef.current as any;
      if (img && img.__dragHandler) {
        try { img.removeEventListener('pointerdown', img.__dragHandler); } catch (e) {}
        try { delete img.__dragHandler; } catch (e) {}
      }
    } catch (e) {}
    overlayRef.current = null;
    selectedImageRef.current = null;
  };

  const updateOverlayPosition = (el: HTMLElement) => {
    if (!el) return;
    let ov = overlayRef.current;
    const rect = el.getBoundingClientRect();
    const scrollX = window.scrollX || window.pageXOffset || 0;
    const scrollY = window.scrollY || window.pageYOffset || 0;
    if (!ov) return;
    ov.style.left = `${rect.left + scrollX - 4}px`;
    ov.style.top = `${rect.top + scrollY - 4}px`;
    ov.style.width = `${rect.width + 8}px`;
    ov.style.height = `${rect.height + 8}px`;
  };

  const createOverlayForImage = (imgEl: HTMLElement) => {
    if (!imgEl) return;
    // reuse if exists
    let ov = overlayRef.current;
    if (!ov) {
      ov = document.createElement('div');
      ov.style.position = 'absolute';
      ov.style.border = '1px dashed rgba(0,0,0,0.4)';
      ov.style.pointerEvents = 'none';
      ov.style.zIndex = '9999';
      // create handles
      const handles = ['tl','tr','bl','br'];
      handles.forEach(h => {
        const hd = document.createElement('div');
        hd.dataset.handle = h;
        hd.style.width = '10px';
        hd.style.height = '10px';
        hd.style.background = 'white';
        hd.style.border = '1px solid rgba(0,0,0,0.6)';
        hd.style.position = 'absolute';
        hd.style.pointerEvents = 'auto';
        hd.style.boxSizing = 'border-box';
        hd.style.borderRadius = '2px';
        // position
        if (h === 'tl') { hd.style.left='-5px'; hd.style.top='-5px'; }
        if (h === 'tr') { hd.style.right='-5px'; hd.style.top='-5px'; }
        if (h === 'bl') { hd.style.left='-5px'; hd.style.bottom='-5px'; }
        if (h === 'br') { hd.style.right='-5px'; hd.style.bottom='-5px'; }
        // pointerdown handler
        hd.addEventListener('pointerdown', (ev: PointerEvent) => {
          ev.preventDefault();
          ev.stopPropagation();
          const handleName = (ev.target as HTMLElement).dataset.handle || 'br';
          const el = selectedImageRef.current as HTMLElement | null;
          if (!el) return;
          isResizingRef.current = true;
          const startRect = el.getBoundingClientRect();
          const startW = startRect.width;
          const startH = startRect.height;
          const startX = ev.clientX;
          const startY = ev.clientY;

          const onMove = (mev: PointerEvent) => {
            try {
              let dx = mev.clientX - startX;
              let dy = mev.clientY - startY;
              let newW = startW;
              let newH = startH;
              const isCorner = handleName === 'tl' || handleName === 'tr' || handleName === 'bl' || handleName === 'br';
              if (!isCorner) {
                // side handles (not used here) - default to width change
              }
              // determine horizontal change
              if (handleName.indexOf('r') !== -1) newW = Math.max(20, startW + dx);
              if (handleName.indexOf('l') !== -1) newW = Math.max(20, startW - dx);
              if (handleName.indexOf('b') !== -1) newH = Math.max(20, startH + dy);
              if (handleName.indexOf('t') !== -1) newH = Math.max(20, startH - dy);

              // if corner, preserve aspect ratio based on dominant movement
              if (isCorner) {
                const scale = Math.max(newW / startW, newH / startH);
                newW = Math.max(20, Math.round(startW * scale));
                newH = Math.max(20, Math.round(startH * scale));
              }

              // apply sizing for images or generic elements (shapes)
              try {
                if ((el as any).tagName === 'IMG') {
                  (el as HTMLElement).style.width = `${newW}px`;
                  (el as HTMLElement).style.height = `${newH}px`;
                } else {
                  // if element contains an svg, update svg attributes
                  const svg = (el.tagName.toLowerCase() === 'svg')
                    ? (el as unknown as SVGElement)
                    : ((el as HTMLElement).querySelector('svg') as SVGElement | null);
                  if (svg && typeof (svg as SVGElement).setAttribute === 'function') {
                    try {
                      (svg as SVGElement).setAttribute('width', String(Math.round(newW)));
                      (svg as SVGElement).setAttribute('height', String(Math.round(newH)));
                    } catch (e) {}
                  }
                  // also set wrapper size
                  try { (el as HTMLElement).style.width = `${newW}px`; (el as HTMLElement).style.height = `${newH}px`; } catch (e) {}
                }
              } catch (e) {}
              updateOverlayPosition(el as HTMLElement);

              // live debounce sync
              try {
                if (editingDebounceRef.current) clearTimeout(editingDebounceRef.current);
              } catch (e) {}
              editingDebounceRef.current = window.setTimeout(() => {
                try {
                  const html = slideEditableRef.current?.innerHTML || '';
                  const converted = htmlToMarkdown(html);
                  const newSlidesRaw = (slides || []).map((s: any, idx: number) => idx === currentSlideIndex ? converted : (s.content || ''));
                  const newMarkdown = newSlidesRaw.join('\n\n---\n\n');
                  setMarkdown(newMarkdown);
                  const parsed = parseMarkdown(newMarkdown);
                  setSlides(parsed);
                } catch (err) {
                  console.error('resize sync failed', err);
                }
                editingDebounceRef.current = null;
              }, 200);
            } catch (e) {}
          };

          const onUp = () => {
            isResizingRef.current = false;
            window.removeEventListener('pointermove', onMove as any);
            window.removeEventListener('pointerup', onUp as any);
            // final sync
            try {
              const html = slideEditableRef.current?.innerHTML || '';
              const converted = htmlToMarkdown(html);
              const newSlidesRaw = (slides || []).map((s: any, idx: number) => idx === currentSlideIndex ? converted : (s.content || ''));
              const newMarkdown = newSlidesRaw.join('\n\n---\n\n');
              setMarkdown(newMarkdown);
              const parsed = parseMarkdown(newMarkdown);
              setSlides(parsed);
            } catch (err) { console.error('final resize sync failed', err); }
          };

          window.addEventListener('pointermove', onMove as any);
          window.addEventListener('pointerup', onUp as any);
        });

        ov!.appendChild(hd);
      });
      document.body.appendChild(ov);
      overlayRef.current = ov;
    }

    selectedImageRef.current = imgEl;
    updateOverlayPosition(imgEl);
    // make overlay visible (pointer events handled by handles)
    overlayRef.current!.style.display = 'block';
  };

  // attach click handler to contentEditable area to show overlay when an image is clicked
  useEffect(() => {
    const el = slideEditableRef.current;
    if (!el) return;
    const onClick = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      if (!target) return;

      // prefer exact image targets
      if (target.tagName === 'IMG') {
        createOverlayForImage(target as HTMLElement);
        return;
      }

      // support shape wrappers (.shape) or direct svg elements
      const shapeWrapper = (target.closest && (target.closest('.shape') as HTMLElement)) || null;
      if (shapeWrapper) {
        createOverlayForImage(shapeWrapper as HTMLElement);
        return;
      }

      if (target.tagName === 'svg') {
        createOverlayForImage(target as HTMLElement);
        return;
      }

      // hide overlay when clicking outside an image/shape
      if (overlayRef.current) overlayRef.current.style.display = 'none';
      selectedImageRef.current = null;
    };
    el.addEventListener('click', onClick);
    const onScrollOrResize = () => {
      if (selectedImageRef.current) updateOverlayPosition(selectedImageRef.current);
    };
    const onDocumentClick = (ev: MouseEvent) => {
      const t = ev.target as Node | null;
      if (!t) return;
      // if click is inside editable area or overlay, ignore
      if (slideEditableRef.current && slideEditableRef.current.contains(t)) return;
      if (overlayRef.current && overlayRef.current.contains(t)) return;
      // otherwise hide overlay
      if (overlayRef.current) overlayRef.current.style.display = 'none';
      try { removeOverlay(); } catch (e) {}
    };

    window.addEventListener('scroll', onScrollOrResize);
    window.addEventListener('resize', onScrollOrResize);
    document.addEventListener('click', onDocumentClick);
    return () => {
      el.removeEventListener('click', onClick);
      window.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
      document.removeEventListener('click', onDocumentClick);
      removeOverlay();
    };
  }, [slideEditableRef.current, slides, currentSlideIndex]);

  // メタ認知パネルで領域をクリックしたときに、該当するセマンティクス行を選択する
  const handleMetaAreaClick = useCallback((areaIndex0: number) => {
    // areaIndex0 は 0-based。データ中の metacognition は 1-based の数字で保存されているはず。
    // 全スライドを走査して、該当領域を持つ行のグローバルインデックスを全て集める
    const matches: number[] = [];
    let global = 0;
    for (let s = 0; s < slides.length; s++) {
      const slideData = semanticData[s] || [];
      for (let r = 0; r < slideData.length; r++) {
        const row = slideData[r];
        const areas = String(row.metacognition || '').split(',').map((v: any) => parseInt(v)).filter((n: any) => !isNaN(n));
        if (areas.includes(areaIndex0 + 1)) {
          matches.push(global);
        }
        global++;
      }
    }

    if (matches.length > 0) {
      // 見つかった行を全て選択状態にする
      setSelectedSemanticRows(matches);
      setSelectedSemanticRow(matches[0]);
      setHighlightedMetaAreas([areaIndex0]);
    } else {
      // 見つからなければ選択解除して領域だけハイライト
      setSelectedSemanticRows([]);
      setSelectedSemanticRow(null);
      setHighlightedMetaAreas([areaIndex0]);
    }
  }, [slides, semanticData]);

  // マークダウンのハイライト行に合わせてスライドプレビュー内の対応要素をハイライトする
  useEffect(() => {
    try {
      // combined highlighted lines for current slide: highlightedLines (relative) + semanticHighlightedLines filtered to current slide
      const el = slideEditableRef.current;
      if (!el) return;

      // clear previous highlights
      (prevHighlightedNodesRef.current || []).forEach(n => {
        try { n.style.backgroundColor = ''; } catch (e) {}
      });
      prevHighlightedNodesRef.current = [];

      const slide = slides[currentSlideIndex];
      const slideContent = slide?.content || '';
      const lines = slideContent.split('\n');
      if (lines.length === 0) return;

      const slideStart = calculateSlideStartLine(currentSlideIndex, markdown); // 1-based

      // start with relative highlightedLines (already relative to current slide)
      const relativeSet = new Set<number>((highlightedLines || []).map((n: number) => Number(n)).filter((n: any) => !isNaN(n)));

      // add semanticHighlightedLines that fall into this slide
      (semanticHighlightedLines || []).forEach((absIdx: number) => {
        const idx = Number(absIdx);
        if (isNaN(idx)) return;
        const zeroBasedSlideStart = slideStart; // calculateSlideStartLine already returns zero-based start
        if (idx >= zeroBasedSlideStart && idx < zeroBasedSlideStart + lines.length) {
          relativeSet.add(idx - zeroBasedSlideStart);
        }
      });

      if (relativeSet.size === 0) return;

      // helper: normalize markdown line -> plain snippet (remove leading markers like '# ', '- ', list numbers, bold/italic)
      const normalize = (s: string) => {
        if (!s) return '';
        let t = String(s).trim();
        // remove heading markers and block markers
        t = t.replace(/^\s*#{1,6}\s*/, '');
        t = t.replace(/^\s*>\s*/, '');
        t = t.replace(/^\s*[-*+]\s*/, '');
        t = t.replace(/^\s*\d+\.\s*/, '');
        // remove emphasis markers
        t = t.replace(/\*\*(.+?)\*\*/g, '$1');
        t = t.replace(/\*(.+?)\*/g, '$1');
        t = t.replace(/`(.+?)`/g, '$1');
        // collapse whitespace
        t = t.replace(/\s+/g, ' ').trim();
        return t;
      };

      // For each relative index, find a node in editable that contains that line text and highlight its block ancestor
      relativeSet.forEach((relIdx) => {
        const rawLine = (lines[relIdx] || '');
        const text = normalize(rawLine);
        if (!text) return;

        // search for a text node containing a snippet of the normalized line (first 20 chars)
        const snippet = text.substring(0, 20);
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null as any);
        let node: Node | null = walker.nextNode();
        while (node) {
          const nvRaw = node.nodeValue || '';
          const nv = normalize(nvRaw);
          if (nv && (nv.includes(snippet) || snippet.includes(nv))) {
            const parentEl = (node.parentElement || node.parentNode) as HTMLElement | null;
            if (parentEl) {
              // find a block-level ancestor to highlight
              const block = (parentEl.closest && parentEl.closest('li,h1,h2,h3,p,div')) as HTMLElement || parentEl as HTMLElement;
              try {
                block.style.backgroundColor = 'rgba(255,241,118,0.35)'; // soft yellow
                prevHighlightedNodesRef.current.push(block);
              } catch (e) {}
              break;
            }
          }
          node = walker.nextNode();
        }
      });
    } catch (err) {
      // ignore
    }
    // cleanup on unmount: clear highlights
    return () => {
      try {
        (prevHighlightedNodesRef.current || []).forEach(n => { try { n.style.backgroundColor = ''; } catch (e) {} });
        prevHighlightedNodesRef.current = [];
      } catch (e) {}
    };
  }, [highlightedLines, semanticHighlightedLines, currentSlideIndex, slides, markdown]);

  const updateSemanticDataOnMarkdownChange = useCallback((newMarkdown) => {
    const newSlides = parseMarkdown(newMarkdown);
    
    const updatedSemanticData = Object.entries(semanticData as any).reduce((acc: any, [slideIndex, slideData]: any) => {
      if (!slideData || (slideData as any[]).length === 0) return { ...acc, [slideIndex]: slideData };
      
      const slideContent = newSlides[slideIndex]?.content || '';
      const lines = slideContent.split('\n');
      const slideStartLine = calculateSlideStartLine(parseInt(slideIndex), newMarkdown);
      
      const updatedData = (slideData as any[]).map((row: any) => {
        if (row.textContent) {
          const newPosition = findTextPosition(lines, row.textContent);
          if (newPosition !== -1) {
            const lineSpan = row.endLine - row.startLine;
            return {
              ...row,
              startLine: slideStartLine + newPosition + 1,
              endLine: slideStartLine + newPosition + 1 + lineSpan,
              lastKnownPosition: slideStartLine + newPosition + 1
            };
          }
        }
        
        return {
          ...row,
          startLine: Math.max(slideStartLine + 1, row.lastKnownPosition),
          endLine: Math.max(slideStartLine + 1, row.lastKnownPosition + (row.endLine - row.startLine))
        };
      });
      
      return { ...acc, [slideIndex]: updatedData };
    }, {});
    
    setSemanticData(updatedSemanticData);
  }, [semanticData]);

  const handleMarkdownChange = useCallback((e) => {
    const newMarkdown = e.target.value;
    setMarkdown(newMarkdown);
    // セマンティクスデータの更新を遅延実行
    requestAnimationFrame(() => {
      updateSemanticDataOnMarkdownChange(newMarkdown);
    });
  }, [updateSemanticDataOnMarkdownChange]);

  const handleSlideSelect = useCallback((index) => {
    setCurrentSlideIndex(index);
    const slideMarkdowns = markdown.split('---');
    const beforeSlides = slideMarkdowns.slice(0, index).join('---');
    if (textareaRef.current) {
      textareaRef.current.setSelectionRange(beforeSlides.length, beforeSlides.length);
      textareaRef.current.focus();
    }
  }, [markdown]);

  const handleNextSlide = useCallback(() => {
    setCurrentSlideIndex(prev => 
      prev < slides.length - 1 ? prev + 1 : prev
    );
  }, [slides.length]);

  const handlePrevSlide = useCallback(() => {
    setCurrentSlideIndex(prev => prev > 0 ? prev - 1 : prev);
  }, []);

  const handleInsert = useCallback((text) => {
    if (!textareaRef.current) return;
    
    const start = textareaRef.current.selectionStart;
    const end = textareaRef.current.selectionEnd;
    const newMarkdown = markdown.substring(0, start) + text + markdown.substring(end);
    setMarkdown(newMarkdown);
    
    setTimeout(() => {
      textareaRef.current.setSelectionRange(start + text.length, start + text.length);
      textareaRef.current.focus();
    }, 0);
  }, [markdown]);

  // Insert or transform selection into a list depending on the active tab
  const handleInsertList = useCallback((type: string) => {
    // If markdown tab is active, transform textarea selection into a list
    if (activeTab === 'markdown' && textareaRef.current) {
      const ta = textareaRef.current;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const selected = markdown.substring(start, end) || '';

      if (!selected) {
        // no selection: insert a placeholder list item. For ordered lists, use a running counter.
        if (type === 'ordered') {
          const num = orderedCounterRef.current || 1;
          const placeholder = `${num}. リスト項目\n`;
          handleInsert(placeholder);
          orderedCounterRef.current = (orderedCounterRef.current || 1) + 1;
        } else if (type === 'ordered-paren') {
          const num = orderedCounterRef.current || 1;
          const placeholder = `${num}) リスト項目\n`;
          handleInsert(placeholder);
          orderedCounterRef.current = (orderedCounterRef.current || 1) + 1;
        } else {
          const placeholder = type === 'checkbox' ? '- [ ] リスト項目\n' : '- リスト項目\n';
          handleInsert(placeholder);
          // reset ordering when inserting a non-ordered list
          orderedCounterRef.current = 1;
        }
        return;
      }

      const lines = selected.split('\n');
      let outLines: string[] = [];
      if (type === 'unordered-asterisk') outLines = lines.map(l => (l.trim() === '' ? '' : '* ' + l));
      else if (type === 'unordered-plus') outLines = lines.map(l => (l.trim() === '' ? '' : '+ ' + l));
      else if (type === 'checkbox') outLines = lines.map(l => (l.trim() === '' ? '' : '- [ ] ' + l));
      else if (type === 'ordered') {
        outLines = lines.map((l, idx) => (l.trim() === '' ? '' : `${idx + 1}. ${l}`));
      } else if (type === 'ordered-paren') {
        outLines = lines.map((l, idx) => (l.trim() === '' ? '' : `${idx + 1}) ${l}`));
      } else outLines = lines.map(l => (l.trim() === '' ? '' : '- ' + l));

      const replaced = outLines.join('\n');
      const newMarkdown = markdown.substring(0, start) + replaced + markdown.substring(end);
      setMarkdown(newMarkdown);

      setTimeout(() => {
        const pos = start + replaced.length;
        ta.setSelectionRange(pos, pos);
        ta.focus();
      }, 0);
      return;
    }

    // Otherwise, try to insert HTML list into the contentEditable slide
    const container = slideEditableRef.current;
    if (!container) {
      // fallback to simple insert into markdown
      handleInsert(type === 'ordered' ? '1. リスト項目\n' : type === 'checkbox' ? '- [ ] リスト項目\n' : '- リスト項目\n');
      return;
    }

    const sel = window.getSelection();
    let range: Range | null = null;
    if (sel && sel.rangeCount > 0) range = sel.getRangeAt(0).cloneRange();

    let html = '';
    if (type === 'ordered-paren') {
      // insert an ol but show literal "1)" markers inside each li when caret-collapsed
      if (!range || (range && range.collapsed)) {
        const num = orderedCounterRef.current || 1;
        html = `<ol style=\"list-style-type:none; margin:0; padding-left:1.25rem\"><li>${num}) リスト項目</li></ol>`;
        orderedCounterRef.current = (orderedCounterRef.current || 1) + 1;
      } else {
        html = `<ol style=\"list-style-type:none; margin:0; padding-left:1.25rem\"><li>リスト項目</li></ol>`;
      }
    } else if (type === 'ordered') {
      // If selection is collapsed (caret-only) we want to continue numbering from orderedCounterRef
      // by emitting an <ol start="N"> attribute. Otherwise insert a normal <ol>.
      let startAttr = '';
      if (!range || (range && range.collapsed)) {
        const num = orderedCounterRef.current || 1;
        startAttr = ` start=\"${num}\"`;
        orderedCounterRef.current = (orderedCounterRef.current || 1) + 1;
      }
  html = `<ol style="list-style-type:decimal;margin:0;padding-left:1.25rem"${startAttr}><li>リスト項目</li></ol>`;
    } else if (type === 'checkbox') {
      html = '<ul style="list-style-type: none; margin:0; padding-left:1.25rem"><li><input type="checkbox" disabled /> <span>リスト項目</span></li></ul>';
    } else if (type === 'unordered-asterisk') {
      html = '<ul style="list-style-type: circle; margin:0; padding-left:1.25rem"><li>リスト項目</li></ul>';
    } else if (type === 'unordered-plus') {
      html = '<ul style="list-style-type: square; margin:0; padding-left:1.25rem"><li>リスト項目</li></ul>';
    } else if (type === 'unordered-dash') {
      html = '<ul style="list-style-type: disc; margin:0; padding-left:1.25rem"><li>リスト項目</li></ul>';
    } else {
      html = '<ul><li>リスト項目</li></ul>';
    }

    if (!range) {
      container.insertAdjacentHTML('beforeend', html);
      return;
    }

    try {
      range.deleteContents();
      const frag = range.createContextualFragment(html);
      range.insertNode(frag);
      // move caret after inserted node
      sel.removeAllRanges();
      const newRange = document.createRange();
      const last = container.lastChild;
      if (last) newRange.setStartAfter(last);
      else newRange.setStart(container, container.childNodes.length);
      newRange.collapse(true);
      sel.addRange(newRange);
      container.focus();
    } catch (e) {
      container.insertAdjacentHTML('beforeend', html);
    }
  }, [activeTab, markdown, setMarkdown, handleInsert]);

  // Insert local image into the contentEditable slide at the current caret position.
  const handleInsertImage = useCallback(() => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.style.display = 'none';
    input.onchange = async () => {
      const file = (input.files && input.files[0]) || null;
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = reader.result as string;
        // If markdown tab is active, insert markdown image syntax into textarea instead
        if (activeTab === 'markdown' && textareaRef.current) {
          const mdImage = `![${file.name}](${dataUrl})\n`;
          // use handleInsert so cursor/selection is respected
          handleInsert(mdImage);
          return;
        }
        const el = slideEditableRef.current;
        if (!el) return;
        el.focus();
        const sel = window.getSelection();
        let range: Range | null = null;
        if (sel && sel.rangeCount > 0) {
          range = sel.getRangeAt(0);
        }
        if (!range) {
          // append at end
          el.insertAdjacentHTML('beforeend', `<img src="${dataUrl}" alt="${file.name}" style="max-width:100%;" />`);
        } else {
          try {
            range.deleteContents();
            const frag = range.createContextualFragment(`<img src="${dataUrl}" alt="${file.name}" style="max-width:100%;" />`);
            range.insertNode(frag);
            // move caret after inserted node
            sel.removeAllRanges();
            const newRange = document.createRange();
            const lastChild = el.lastChild;
            if (lastChild) {
              newRange.setStartAfter(lastChild);
            } else {
              newRange.setStart(el, el.childNodes.length);
            }
            newRange.collapse(true);
            sel.addRange(newRange);
          } catch (err) {
            // fallback: append
            el.insertAdjacentHTML('beforeend', `<img src="${dataUrl}" alt="${file.name}" style="max-width:100%;" />`);
          }
        }

        // update editing state and sync to markdown immediately
        const html = el.innerHTML;
        setEditingSlideHTML(html);
        try {
          const converted = htmlToMarkdown(html);
          const newSlidesRaw = (slides || []).map((s: any, idx: number) => {
            if (idx === currentSlideIndex) return converted;
            return s.content || '';
          });
          const newMarkdown = newSlidesRaw.join('\n\n---\n\n');
          setMarkdown(newMarkdown);
          const parsed = parseMarkdown(newMarkdown);
          setSlides(parsed);
        } catch (err) {
          console.error('image insert sync failed', err);
        }
      };
      reader.readAsDataURL(file);
    };
    document.body.appendChild(input);
    input.click();
    // cleanup input after selection (onchange will handle)
    setTimeout(() => { try { input.remove(); } catch (e) {} }, 1000);
  }, [slideEditableRef, htmlToMarkdown, slides, currentSlideIndex, setMarkdown, setSlides, activeTab, handleInsert]);

  // Global insertion hook for ShapePicker → inserts a simple SVG shape at caret in the slide preview
  useEffect(() => {
    (window as any).__melage_insert_shape = (type: string) => {
      const w = 160;
      const h = 100;
      let svg = '';
      if (type === 'rectangle') {
        svg = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg"><rect width="${w}" height="${h}" fill="#e5e7eb" stroke="#374151"/></svg>`;
      } else if (type === 'circle') {
        svg = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg"><circle cx="${w/2}" cy="${h/2}" r="${Math.min(w,h)/2 - 8}" fill="#e5e7eb" stroke="#374151"/></svg>`;
      } else if (type === 'triangle') {
        svg = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg"><polygon points="${w/2},12 ${w-12},${h-12} 12,${h-12}" fill="#e5e7eb" stroke="#374151"/></svg>`;
      } else {
        svg = `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg"><rect width="${w}" height="${h}" fill="#e5e7eb" stroke="#374151"/></svg>`;
      }

      // If the markdown editor is active, insert a placeholder comment instead of raw SVG
      if (activeTab === 'markdown' && textareaRef && textareaRef.current && typeof handleInsert === 'function') {
        const id = `shape_${Date.now().toString(36)}_${Math.floor(Math.random() * 10000)}`;
        const wAttr = String(w);
        const hAttr = String(h);
        const fillAttr = encodeURIComponent('#e5e7eb');
        const strokeAttr = encodeURIComponent('#374151');
        const placeholder = `\n<!--shape id=${id} type=${type} w=${wAttr} h=${hAttr} fill=${fillAttr} stroke=${strokeAttr}-->\n`;
        handleInsert(placeholder);
        return;
      }

      // Otherwise insert into the contentEditable slide preview
      const el = slideEditableRef.current;
      if (!el) return;
      el.focus();
      const sel = window.getSelection();
      let range: Range | null = null;
      if (sel && sel.rangeCount > 0) range = sel.getRangeAt(0);

      if (!range) {
        el.insertAdjacentHTML('beforeend', svg);
      } else {
        try {
          range.deleteContents();
          const frag = range.createContextualFragment(svg);
          range.insertNode(frag);
          // move caret after inserted node
          sel.removeAllRanges();
          const newRange = document.createRange();
          const last = el.lastChild;
          if (last) newRange.setStartAfter(last);
          else newRange.setStart(el, el.childNodes.length);
          newRange.collapse(true);
          sel.addRange(newRange);
        } catch (err) {
          el.insertAdjacentHTML('beforeend', svg);
        }
      }

      // Sync immediately for slide-preview insertion
      const html = el.innerHTML;
      setEditingSlideHTML(html);
      try {
        const converted = htmlToMarkdown(html);
        const newSlidesRaw = (slides || []).map((s: any, idx: number) => {
          if (idx === currentSlideIndex) return converted;
          return s.content || '';
        });
        const newMarkdown = newSlidesRaw.join('\n\n---\n\n');
        setMarkdown(newMarkdown);
        const parsed = parseMarkdown(newMarkdown);
        setSlides(parsed);
      } catch (err) {
        console.error('shape insert sync failed', err);
      }
    };

    return () => { try { delete (window as any).__melage_insert_shape; } catch (e) {} };
  }, [slideEditableRef, htmlToMarkdown, slides, currentSlideIndex, setMarkdown, setSlides, activeTab, textareaRef, handleInsert]);

  const handleFormat = useCallback((prefix, suffix) => {
    if (!textareaRef.current) return;
    
    const start = textareaRef.current.selectionStart;
    const end = textareaRef.current.selectionEnd;
    const selectedText = markdown.substring(start, end);
    const formattedText = prefix + selectedText + suffix;
    const newMarkdown = markdown.substring(0, start) + formattedText + markdown.substring(end);
    setMarkdown(newMarkdown);
    
    setTimeout(() => {
      textareaRef.current.setSelectionRange(start + prefix.length, start + prefix.length + selectedText.length);
      textareaRef.current.focus();
    }, 0);
  }, [markdown]);

  const handleSlideMouseOver = useCallback((event) => {
    const rawTarget = event.target as HTMLElement | null;
    if (!rawTarget) return;

    // 近傍の意味ある要素を探す（li, h1-3, p 等）
    const el = (rawTarget.closest && (rawTarget.closest('li, h1, h2, h3, p') as HTMLElement)) || rawTarget;
    if (!el) return;

    // 以前ハイライトした要素があればクリア
    if (lastHoveredEl.current && lastHoveredEl.current !== el) {
      try { lastHoveredEl.current.style.backgroundColor = ''; } catch (e) {}
    }

    try { el.style.backgroundColor = 'rgba(255, 255, 0, 0.08)'; } catch (e) {}
    lastHoveredEl.current = el;

    const slideContent = slides[currentSlideIndex]?.content || '';
    const lines = slideContent.split('\n');
    const elementText = (el.textContent || '').trim();

    if (elementText) {
      // まず厳密位置を探す
      const pos = findTextPosition(lines, elementText);
      if (pos !== -1) {
        setHighlightedLines([pos]);
        return;
      }

      // フォールバック: 部分一致で複数行をハイライト
      const snippet = elementText.substring(0, 20);
      const matchingLines = lines.reduce((acc: number[], line: string, index: number) => {
        if (line.includes(snippet)) return [...acc, index];
        return acc;
      }, []);
      if (matchingLines.length > 0) setHighlightedLines(matchingLines);
    }
  }, [slides, currentSlideIndex]);

  const handleSlideMouseOut = useCallback((event) => {
    // クリアは lastHoveredEl を使って確実に行う
    if (lastHoveredEl.current) {
      try { lastHoveredEl.current.style.backgroundColor = ''; } catch (e) {}
      lastHoveredEl.current = null;
    }
    setHighlightedLines([]);
  }, []);

  const getCurrentSlideStartLine = useCallback(() => {
    return calculateSlideStartLine(currentSlideIndex, markdown);
  }, [currentSlideIndex, markdown]);

  const exportSlideAsPNG = useCallback(async () => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1920;
      canvas.height = 1080;
      const ctx = canvas.getContext('2d');
      
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, 1920, 1080);
      ctx.fillStyle = 'black';
      ctx.font = '48px Arial';
      
      const content = slides[currentSlideIndex]?.content || '';
      const lines = content.split('\n').filter(line => line.trim());
      let y = 150;
      
      lines.forEach(line => {
        let text = line.replace(/^#+\s*/, '').replace(/\*\*/g, '').replace(/\*/g, '');
        if (line.startsWith('#')) {
          ctx.font = line.startsWith('###') ? '36px Arial' : 
                   line.startsWith('##') ? '42px Arial' : '48px Arial';
          ctx.fillStyle = line.startsWith('###') ? '#2563eb' :
                         line.startsWith('##') ? '#1d4ed8' : '#1e40af';
        } else if (line.startsWith('-') || line.startsWith('*')) {
          ctx.font = '32px Arial';
          ctx.fillStyle = 'black';
          text = '• ' + text.replace(/^[-*]\s*/, '');
        } else {
          ctx.font = '32px Arial';
          ctx.fillStyle = 'black';
        }
        
        if (text.trim()) {
          ctx.fillText(text, 100, y);
          y += parseInt(ctx.font) + 20;
        }
      });

      canvas.toBlob((blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `slide-${currentSlideIndex + 1}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 'image/png');
      
    } catch (error) {
      console.error('PNG出力エラー:', error);
      alert('PNG出力中にエラーが発生しました。');
    }
  }, [slides, currentSlideIndex]);

  const handleSemanticChange = useCallback((slideIndex, newData) => {
    const migratedData = newData.map(row => ({
      ...row,
      id: row.id || Date.now() + Math.random(),
      textContent: row.textContent || '',
      lastKnownPosition: row.lastKnownPosition || row.startLine || getCurrentSlideStartLine() + 1
    }));

    // DEBUG: log migrated data so we can verify subject/predicate/object are present
    try {
      console.debug('[handleSemanticChange] slideIndex=', slideIndex, 'migratedData=', JSON.parse(JSON.stringify(migratedData)));
    } catch (e) {
      console.debug('[handleSemanticChange] slideIndex=', slideIndex, 'migratedData=', migratedData);
    }

    setSemanticData(prev => ({
      ...prev,
      [slideIndex]: migratedData
    }));
  }, [getCurrentSlideStartLine]);

  const handleSlideAction = useCallback((action) => {
    const slideMarkdowns = markdown.split('---');
    let newMarkdown;
    let newIndex = currentSlideIndex;
    
    switch (action) {
      case 'add':
        newMarkdown = [...slideMarkdowns, "\n\n# 新しいスライド\n\n内容を入力してください\n\n"].join('---');
        newIndex = slideMarkdowns.length;
        break;
        
      case 'copy':
        if (slideMarkdowns[currentSlideIndex]) {
          const newSlides = [...slideMarkdowns];
          newSlides.splice(currentSlideIndex + 1, 0, slideMarkdowns[currentSlideIndex]);
          newMarkdown = newSlides.join('---');
          newIndex = currentSlideIndex + 1;
        }
        break;
        
      case 'delete':
        if (slideMarkdowns.length > 1) {
          const newSlides = slideMarkdowns.filter((_, index) => index !== currentSlideIndex);
          newMarkdown = newSlides.join('---');
          newIndex = Math.max(0, currentSlideIndex - 1);
        }
        break;
    }
    
    if (newMarkdown) {
      setMarkdown(newMarkdown);
      setCurrentSlideIndex(newIndex);
    }
  }, [markdown, currentSlideIndex]);

  const handleDragStart = useCallback((e, index) => {
    setDraggedSlide(index);
    e.dataTransfer.effectAllowed = 'move';
  }, []);

  const handleDragOver = useCallback((e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  }, []);

  const handleDrop = useCallback((e, dropIndex) => {
    e.preventDefault();
    if (draggedSlide === null || draggedSlide === dropIndex) {
      setDraggedSlide(null);
      return;
    }
    
    const slideMarkdowns = markdown.split('---');
    const draggedContent = slideMarkdowns[draggedSlide];
    
    const newSlides = slideMarkdowns.filter((_, index) => index !== draggedSlide);
    const insertIndex = draggedSlide < dropIndex ? dropIndex - 1 : dropIndex;
    newSlides.splice(insertIndex, 0, draggedContent);
    
    setMarkdown(newSlides.join('---'));
    setCurrentSlideIndex(insertIndex);
    setDraggedSlide(null);
  }, [draggedSlide, markdown]);

  const handleContextMenu = useCallback((e, index) => {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY, slideIndex: index });
  }, []);

  const handleContextAction = useCallback((action, slideIndex) => {
    const slideMarkdowns = markdown.split('---');
    let newSlides = [...slideMarkdowns];
    
    switch (action) {
      case 'insert':
        newSlides.splice(slideIndex + 1, 0, "\n\n# 新しいスライド\n\n");
        break;
      case 'copy':
        newSlides.splice(slideIndex + 1, 0, slideMarkdowns[slideIndex]);
        break;
      case 'delete':
        if (slideMarkdowns.length > 1) {
          newSlides = newSlides.filter((_, index) => index !== slideIndex);
        }
        break;
      case 'moveUp':
        if (slideIndex > 0) {
          [newSlides[slideIndex - 1], newSlides[slideIndex]] = 
          [newSlides[slideIndex], newSlides[slideIndex - 1]];
        }
        break;
      case 'moveDown':
        if (slideIndex < newSlides.length - 1) {
          [newSlides[slideIndex], newSlides[slideIndex + 1]] = 
          [newSlides[slideIndex + 1], newSlides[slideIndex]];
        }
        break;
    }
    
    setMarkdown(newSlides.join('---'));
    setContextMenu(null);
  }, [markdown]);

  const handleHorizontalResize = useCallback((delta) => {
    setLeftPanelWidth(prev => {
      const newWidth = prev + (delta / window.innerWidth) * 100;
      // 制限なし - ユーザーが自由にリサイズできる
      return newWidth;
    });
  }, []);

  const handlePreviewResize = useCallback((delta) => {
    const container = document.querySelector('.left-panel');
    if (!container) return;
    const containerHeight = container.clientHeight;
    setPreviewHeight(prev => 
      Math.min(Math.max(prev + (delta / containerHeight) * 100, 20), 80)
    );
  }, []);

  const handleMarkdownContextMenu = useCallback((e) => {
    e.preventDefault();
    
    if (!textareaRef.current) return;
    
    const textarea = textareaRef.current;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    
    if (start === end) {
      setMarkdownContextMenu(null);
      return;
    }
    
    const selectedText = markdown.substring(start, end);
    const beforeText = markdown.substring(0, start);
    
    const startLine = beforeText.split('\n').length;
    const endLine = startLine + selectedText.split('\n').length - 1;
    
    setSelectedRange({
      text: selectedText,
      startLine,
      endLine,
      startPos: start,
      endPos: end
    });
    
    setMarkdownContextMenu({
      x: e.clientX,
      y: e.clientY
    });
  }, [markdown]);

  const closeMarkdownContextMenu = useCallback(() => {
    setMarkdownContextMenu(null);
    setSelectedRange(null);
  }, []);

  const createNewSemantic = useCallback(() => {
    if (!selectedRange) return;
    
    const currentSemanticData = semanticData[currentSlideIndex] || [];
    
    const newSemanticRow = {
      id: Date.now() + Math.random(),
      subject: '',
      predicate: '',
      object: '',
      visibility: 'explicit',
      startLine: selectedRange.startLine,
      endLine: selectedRange.endLine,
      textContent: selectedRange.text,
      lastKnownPosition: selectedRange.startLine
    };
    
    handleSemanticChange(currentSlideIndex, [...currentSemanticData, newSemanticRow]);
    closeMarkdownContextMenu();
  }, [selectedRange, semanticData, currentSlideIndex, handleSemanticChange, closeMarkdownContextMenu]);

  const attachToExistingSemantic = useCallback(() => {
    if (!selectedRange || selectedSemanticRow === null) return;
    
    // selectedSemanticRowはグローバルインデックスなので、実際のスライドとローカルインデックスを見つける
    const allSemanticData = [];
    slides.forEach((slide, slideIndex) => {
      const slideData = semanticData[slideIndex] || [];
      slideData.forEach((row, rowIndex) => {
        allSemanticData.push({
          ...row,
          slideIndex,
          globalIndex: allSemanticData.length,
          localIndex: rowIndex
        });
      });
    });
    
    const targetRow = allSemanticData[selectedSemanticRow];
    if (!targetRow) return;
    
    const { slideIndex, localIndex } = targetRow;
    const currentSlideData = semanticData[slideIndex] || [];
    
    if (localIndex < currentSlideData.length) {
      const updatedData = currentSlideData.map((row, index) => 
        index === localIndex 
          ? {
              ...row,
              startLine: selectedRange.startLine,
              endLine: selectedRange.endLine,
              textContent: selectedRange.text,
              lastKnownPosition: selectedRange.startLine
            }
          : row
      );
      
      handleSemanticChange(slideIndex, updatedData);
    }
    
    closeMarkdownContextMenu();
  }, [selectedRange, selectedSemanticRow, semanticData, slides, handleSemanticChange, closeMarkdownContextMenu]);

  return (
    <div className="flex flex-col h-screen bg-gray-100">
      <Header />
      
      <Toolbar 
        onInsert={handleInsert}
        onInsertList={handleInsertList}
        onFormat={handleFormat}
        currentSlide={currentSlideIndex}
        onSlideAction={handleSlideAction}
        onExportSlide={exportSlideAsPNG}
        isMetaPanelVisible={isMetaPanelVisible}
        onToggleMetaPanel={() => setIsMetaPanelVisible(v => !v)}
        onInsertImage={handleInsertImage}
      />
      
      <div className="flex flex-1 overflow-hidden">
        <div 
          className="left-panel border-r border-gray-300 flex flex-col overflow-hidden" 
          style={{ width: `${leftPanelWidth}%`, minWidth: 0 }}
        >
          <div 
            className="border-b border-gray-300 bg-white p-4 overflow-auto"
            style={{ height: `${previewHeight}%` }}
          >
            <SlidePreview 
              currentSlideIndex={currentSlideIndex}
              slides={slides}
              onPrevSlide={handlePrevSlide}
              onNextSlide={handleNextSlide}
              onSlideMouseOver={handleSlideMouseOver}
              onSlideMouseOut={handleSlideMouseOut}
            />
            <div className="flex justify-center items-start pt-2 h-full">
              <div 
                className="border border-gray-200 rounded-lg bg-white shadow-inner overflow-hidden"
                style={{ aspectRatio: '16 / 9', width: '85%' }}
              >
                <div 
                  className="w-full h-full p-4 overflow-auto"
                  onMouseOver={handleSlideMouseOver}
                  onMouseOut={handleSlideMouseOut}
                >
                  {/* ここをcontentEditableにしてスライドの内容を直接編集できるようにします。
                      編集後は markdown を更新してスライドを再生成します。 */}
                  <div
                    className="w-full h-full text-sm leading-6 outline-none"
                    contentEditable
                    suppressContentEditableWarning
                    onInput={(e: any) => {
                      const html = e.target.innerHTML || '';
                      setEditingSlideHTML(html);
                      // Debounced live update to markdown and slides
                      try {
                        if (editingDebounceRef.current) {
                          clearTimeout(editingDebounceRef.current);
                        }
                      } catch (err) {}
                      editingDebounceRef.current = window.setTimeout(() => {
                        try {
                          const converted = htmlToMarkdown(html);
                          const newSlidesRaw = (slides || []).map((s: any, idx: number) => {
                            if (idx === currentSlideIndex) return converted;
                            return s.content || '';
                          });
                          const newMarkdown = newSlidesRaw.join('\n\n---\n\n');
                          setMarkdown(newMarkdown);
                          const parsed = parseMarkdown(newMarkdown);
                          setSlides(parsed);
                        } catch (err) {
                          console.error('live sync failed', err);
                        }
                        editingDebounceRef.current = null;
                      }, 300);
                    }}
                    onBlur={(e: any) => {
                      // clear any pending debounce and perform final sync
                      try {
                        if (editingDebounceRef.current) {
                          clearTimeout(editingDebounceRef.current);
                          editingDebounceRef.current = null;
                        }
                      } catch (err) {}
                      const html = editingSlideHTML || e.target.innerHTML || '';
                      try {
                        const converted = htmlToMarkdown(html);
                        const newSlidesRaw = (slides || []).map((s: any, idx: number) => {
                          if (idx === currentSlideIndex) return converted;
                          return s.content || '';
                        });
                        const newMarkdown = newSlidesRaw.join('\n\n---\n\n');
                        // Update markdown and slides synchronously so the markdown editor
                        // reflects the change immediately and the slide state matches.
                        setMarkdown(newMarkdown);
                        const parsed = parseMarkdown(newMarkdown);
                        setSlides(parsed);
                        setEditingSlideHTML('');
                      } catch (err) {
                        console.error('failed to apply slide edit', err);
                      }
                    }}
                    onKeyDown={(e: any) => {
                      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                        (e.target as HTMLElement).blur();
                      }
                    }}
                    // 初期表示はスライドのプレーンテキスト（content）を innerText として入れる
                    ref={slideEditableRef}
                  />
                </div>
              </div>
            </div>
          </div>
          
          <Divider orientation="horizontal" onResize={handlePreviewResize} />
          
          <div className="flex-1 p-4 flex flex-col">
            <div className="flex border-b border-gray-300 mb-2">
              <button
                className={`px-4 py-2 text-sm font-medium transition-colors ${
                  activeTab === 'markdown'
                    ? 'bg-white border-t border-l border-r border-gray-300 -mb-px'
                    : 'bg-gray-100 border-b border-gray-300 hover:bg-gray-200'
                }`}
                onClick={() => setActiveTab('markdown')}
              >
                マークダウンエディタ
              </button>
              <button
                className={`px-4 py-2 text-sm font-medium transition-colors ${
                  activeTab === 'ontology'
                    ? 'bg-white border-t border-l border-r border-gray-300 -mb-px'
                    : 'bg-gray-100 border-b border-gray-300 hover:bg-gray-200'
                }`}
                onClick={() => setActiveTab('ontology')}
              >
                オントロジービューワー
              </button>
              <div className="flex-1 border-b border-gray-300"></div>
            </div>
            
            <div className="flex-1">
              {activeTab === 'markdown' ? (
                <LineNumberTextarea
                  value={markdown}
                  onChange={handleMarkdownChange}
                  textareaRef={textareaRef}
                  placeholder="マークダウンを入力してください..."
                  highlightedLines={[
                    ...highlightedLines.map(line => getCurrentSlideStartLine() + line), 
                    ...semanticHighlightedLines
                  ]}
                  onContextMenu={handleMarkdownContextMenu}
                />
              ) : (
                <div className="h-full">
                  {!ontologyData ? (
                    <OntologyXMLLoader 
                      onDataLoaded={(data) => {
                        setOntologyData(data);
                        setOntologyError(null);
                      }}
                      onError={(error) => {
                        setOntologyError(error.message);
                        setOntologyData(null);
                      }}
                    />
                  ) : (
                    <OntologyGraphViewer 
                      data={ontologyData}
                      filterConfig={{ includeResearchCognitive: true }}
                    />
                  )}
                  {ontologyError && (
                    <div className="absolute bottom-4 right-4 p-4 bg-red-50 border border-red-200 rounded-lg max-w-md">
                      <p className="text-red-700">{ontologyError}</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
        
        <Divider orientation="vertical" onResize={handleHorizontalResize} />
        <div className="flex-1 flex flex-col min-w-0 bg-white p-0" style={{overflow: 'hidden'}}>
          <div className="meta-semantic-container flex flex-col" style={{ height: '100%', width: '100%' }}>
            <div style={{ height: isMetaPanelVisible ? metaPanelHeight : 0, minHeight: 0, overflow: 'auto', flex: 'none' }}>
              {isMetaPanelVisible && (
                <MetaCognitionPanel highlightedIndices={highlightedMetaAreas} onAreaClick={handleMetaAreaClick} />
              )}
            </div>
            {isMetaPanelVisible && (
              <Divider orientation="horizontal" onResize={handleVerticalResize} style={{height: DIVIDER_HEIGHT, minHeight: DIVIDER_HEIGHT, maxHeight: DIVIDER_HEIGHT}} />
            )}

            <div style={{ height: isMetaPanelVisible ? semanticEditorHeight : (metaPanelHeight + semanticEditorHeight), minHeight: 0, overflow: 'auto', flex: 'none' }}>
              {/* MetaCognitionPanelの領域数を取得して渡す */}
              <UnifiedSemanticEditor
                slides={slides}
                currentSlideIndex={currentSlideIndex}
                semanticData={semanticData}
                onSemanticChange={handleSemanticChange}
                markdown={markdown}
                selectedSemanticRow={selectedSemanticRow}
                setSelectedSemanticRow={setSelectedSemanticRow}
                selectedSemanticRows={selectedSemanticRows}
                setSelectedSemanticRows={setSelectedSemanticRows}
                onRowHover={() => {}}
                setHighlightedMetaAreas={setHighlightedMetaAreas}
                setSemanticHighlightedLines={setSemanticHighlightedLines}
                metaCognitionAreaCount={7} // MetaCognitionPanelのareas配列長と合わせる
              />
            </div>
          </div>
        </div>
      </div>
      
      <SlideThumbnails 
        slides={slides}
        currentSlideIndex={currentSlideIndex}
        onSlideSelect={handleSlideSelect}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        onContextMenu={handleContextMenu}
        height={thumbnailHeight}
      />
      
      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          slideIndex={contextMenu.slideIndex}
          onClose={() => setContextMenu(null)}
          onAction={handleContextAction}
        />
      )}
      
      {markdownContextMenu && selectedRange && (
        <MarkdownContextMenu
          x={markdownContextMenu.x}
          y={markdownContextMenu.y}
          onClose={closeMarkdownContextMenu}
          onCreateNew={createNewSemantic}
          onAttachExisting={attachToExistingSemantic}
          selectedRange={selectedRange}
          hasSelectedSemantic={selectedSemanticRow !== null}
        />
      )}
      
      <StatusBar 
        slideCount={slides.length}
        currentSlide={currentSlideIndex + 1}
        characterCount={markdown.length}
      />
    </div>
  );
};

// ==================== ステータスバーコンポーネント ====================
const StatusBar = ({ slideCount, currentSlide, characterCount }) => (
  <div className="h-6 bg-gray-800 text-gray-300 px-3 flex items-center justify-between text-xs">
    <div className="flex space-x-4">
      <span>スライド: {slideCount}枚</span>
      <span>現在: {currentSlide}</span>
      <span>文字数: {characterCount}</span>
    </div>
    <div className="flex space-x-2">
      <span className="text-green-400">● 自動保存</span>
    </div>
  </div>
);

export default MelageEditor;