import React, { useState, useRef, useLayoutEffect, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Bold, Italic, Underline, AlignLeft, AlignCenter, AlignRight, Type, Image, Save, Download, Upload, Plus, Copy, Trash2, Palette, Users, FileJson } from 'lucide-react';

const ToolbarButtonGroup = ({ buttons, className = "" }: any) => (
  <div className={`flex items-center space-x-1 ${className}`}>
    {buttons.map((btn: any, idx: any) => {
      const disabled = Boolean(btn.disabled);
      const handleMouseDown = (e: any) => {
        if (disabled) return;
        try { e.preventDefault(); } catch (er) {}
        try { e.stopPropagation(); } catch (er) {}
        document.dispatchEvent(new CustomEvent('melage-save-selection'));
      };
      const handleClick = () => {
        if (disabled) return;
        if (typeof btn.action === 'function') {
          btn.action();
        }
      };
      const stateClass = disabled ? 'opacity-50 cursor-not-allowed' : 'hover:bg-gray-100';
      return (
        <button
          key={idx}
          onMouseDown={handleMouseDown}
          onClick={handleClick}
          className={`p-2 rounded tooltip ${stateClass} ${btn.className || ''}`}
          title={btn.tooltip}
          disabled={disabled}
        >
          {btn.icon && <btn.icon size={16} />}
          {btn.label && (
            <span className="ml-1 text-xs font-semibold whitespace-nowrap">
              {btn.label}
            </span>
          )}
        </button>
      );
    })}
  </div>
);

const ShapePicker = ({ onSelect }: any) => {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const [rect, setRect] = useState<any>(null);
    const ignoreNextClickRef = useRef(false);

  useLayoutEffect(() => {
    if (open && btnRef.current) {
      const r = btnRef.current.getBoundingClientRect();
      setRect(r);
    }
  }, [open]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      // ignore first click when opening via mousedown to avoid immediate close
      if (ignoreNextClickRef.current) { ignoreNextClickRef.current = false; return; }
      setOpen(false);
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, []);

  const tryRestoreAndInsert = (shape: string) => {
    try { console.log('[ShapePicker] tryRestoreAndInsert shape=', shape); } catch (e) {}
    const doRestore = (window as any).__melage_do_restore;
    const insert = () => { onSelect && onSelect(shape); setOpen(false); };
    if (typeof doRestore === 'function') {
      if (doRestore()) {
        // wait a frame or two to ensure browser applied selection/focus
        requestAnimationFrame(() => requestAnimationFrame(insert));
        return;
      }
      // fallback: dispatch event and poll briefly
      document.dispatchEvent(new CustomEvent('melage-restore-selection'));
      let tries = 0;
      const tick = () => {
        try {
          const ok = doRestore();
          if (ok) { requestAnimationFrame(() => requestAnimationFrame(insert)); return; }
        } catch (e) {}
        if (++tries < 10) {
          setTimeout(tick, 12);
        } else {
          requestAnimationFrame(insert);
        }
      };
      setTimeout(tick, 12);
      return;
    }
    // no helper: dispatch restore and insert next frame
    document.dispatchEvent(new CustomEvent('melage-restore-selection'));
    requestAnimationFrame(insert);
  };

  const menu = (
    <div
      className="bg-white border border-gray-200 rounded-lg p-2 shadow-lg"
      role="menu"
      style={{ position: 'fixed', left: rect ? rect.left : 0, top: rect ? rect.bottom + 6 : 'auto', zIndex: 9999, minWidth: 140 }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex flex-col space-y-1">
  <button type="button" onClick={(e) => { e.stopPropagation(); try { console.log('[ShapePicker] choose rectangle'); } catch (er) {}; tryRestoreAndInsert('rectangle'); }} className="text-sm px-3 py-1 hover:bg-gray-100 text-left flex items-center" role="menuitem">
          <svg width="18" height="14" className="mr-2"><rect width="18" height="14" fill="#e5e7eb" stroke="#9ca3af"/></svg>
          <span>四角形</span>
        </button>
  <button type="button" onClick={(e) => { e.stopPropagation(); try { console.log('[ShapePicker] choose circle'); } catch (er) {}; tryRestoreAndInsert('circle'); }} className="text-sm px-3 py-1 hover:bg-gray-100 text-left flex items-center" role="menuitem">
          <svg width="18" height="14" className="mr-2"><circle cx="9" cy="7" r="6" fill="#e5e7eb" stroke="#9ca3af"/></svg>
          <span>円</span>
        </button>
  <button type="button" onClick={(e) => { e.stopPropagation(); try { console.log('[ShapePicker] choose triangle'); } catch (er) {}; tryRestoreAndInsert('triangle'); }} className="text-sm px-3 py-1 hover:bg-gray-100 text-left flex items-center" role="menuitem">
          <svg width="18" height="14" className="mr-2"><polygon points="9,2 16,12 2,12" fill="#e5e7eb" stroke="#9ca3af"/></svg>
          <span>三角形</span>
        </button>
  <button type="button" onClick={(e) => { e.stopPropagation(); try { console.log('[ShapePicker] choose line'); } catch (er) {}; tryRestoreAndInsert('line'); }} className="text-sm px-3 py-1 hover:bg-gray-100 text-left flex items-center" role="menuitem">
          <svg width="18" height="14" className="mr-2"><line x1="2" y1="7" x2="16" y2="7" stroke="#9ca3af" strokeWidth="2"/></svg>
          <span>線</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="relative">
      <button
        ref={btnRef}
        type="button"
        onMouseDown={(e) => { try { e.preventDefault(); } catch (er) {} ; e.stopPropagation(); /* save selection before toolbar opens */ document.dispatchEvent(new CustomEvent('melage-save-selection')); ignoreNextClickRef.current = true; setOpen(v => !v); }}
        className={'p-2 hover:bg-gray-100 rounded tooltip'}
        title="図形を挿入"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-shapes"><path d="M3 3h6v6H3z"></path><path d="M15 3h6v6h-6z"></path><path d="M9 15l3 6 3-6z"></path></svg>
      </button>
      {open && rect && createPortal(menu, document.body)}
    </div>
  );
};

const ColorPicker = ({ onSelect }: any) => {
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

const ListPicker = ({ onInsert }: any) => {
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState<{ left: number; top: number; bottom: number; right: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const ignoreNextClickRef = useRef(false);
  const toggle = () => setOpen(v => !v);
  const choose = (type: string) => {
    // Try synchronous restore first (if available). This will immediately
    // attempt to restore the caret/marker inside the slide and return true
    // if the caret is now inside the slide editable area.
    try {
      const doRestore = (window as any).__melage_do_restore;
      let restored = false;
      if (typeof doRestore === 'function') {
        try { restored = !!doRestore(); } catch (e) { restored = false; }
      } else {
        // fallback to dispatching the event (older behavior)
        try { document.dispatchEvent(new CustomEvent('melage-restore-selection')); } catch (e) {}
      }

      // If restore succeeded (caret is inside slide), defer one frame then insert.
      // Some browsers need a tick to apply restored Range/focus; waiting one
      // animation frame prevents insertion at slide-start.
      if (restored) {
        try {
          requestAnimationFrame(() => {
            try {
              if (onInsert) onInsert(type);
            } catch (e) { /* ignore insertion errors */ }
            try { setOpen(false); } catch (e) {}
          });
        } catch (e) {
          // fallback to immediate insert if RAF isn't available
          if (onInsert) onInsert(type);
          setOpen(false);
        }
        return;
      }

      // If sync restore not available or didn't find caret, dispatch a restore
      // event then poll briefly (small retries) for the restored caret. This
      // handles platforms where restore is applied asynchronously by the
      // browser. If polling times out, perform the insert anyway.
      try { document.dispatchEvent(new CustomEvent('melage-restore-selection')); } catch (e) {}
      const doRestoreFn = (window as any).__melage_do_restore;
      const maxAttempts = 10;
      const intervalMs = 8;
      let attempts = 0;
      const waitForRestore = () => new Promise<boolean>((resolve) => {
        const check = () => {
          let ok = false;
          if (typeof doRestoreFn === 'function') {
            try { ok = !!doRestoreFn(); } catch (e) { ok = false; }
          }
          attempts += 1;
          if (ok || attempts >= maxAttempts) return resolve(!!ok);
          setTimeout(check, intervalMs);
        };
        check();
      });

      waitForRestore().then((ok) => {
        // wait one animation frame after restore to allow the browser to
        // reflect the restored Range/focus, then insert.
        try {
          requestAnimationFrame(() => {
            try { if (onInsert) onInsert(type); } catch (e) {}
            try { setOpen(false); } catch (e) {}
          });
        } catch (e) {
          if (onInsert) onInsert(type);
          setOpen(false);
        }
      });
      return;
    } catch (e) {
      // last resort: insert immediately
      if (onInsert) onInsert(type);
      setOpen(false);
      return;
    }
  };

  useLayoutEffect(() => {
    if (open && btnRef.current) {
      const r = btnRef.current.getBoundingClientRect();
      setRect({ left: r.left, top: r.top, bottom: r.bottom, right: r.right });
    }
  }, [open]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      // when opening via mousedown, the following click event may arrive immediately
      // ignore that first click so the menu doesn't instantly close.
      if (ignoreNextClickRef.current) { ignoreNextClickRef.current = false; return; }
      if (open) setOpen(false);
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, [open]);

  const menu = (
    <div
      onClick={(e) => e.stopPropagation()}
      role="menu"
      className="bg-white border border-gray-200 p-2 rounded shadow-lg"
      style={{ position: 'fixed', left: rect ? rect.left : 0, top: rect ? rect.bottom + 6 : 0, zIndex: 9999, minWidth: 220 }}
    >
      <div className="flex flex-col">
        <button className="text-left px-3 py-1 hover:bg-gray-100" onClick={() => choose('unordered-dash')}>• Standard</button>
        <button className="text-left px-3 py-1 hover:bg-gray-100" onClick={() => choose('unordered-asterisk')}>* Asterisk</button>
        <button className="text-left px-3 py-1 hover:bg-gray-100" onClick={() => choose('unordered-plus')}>+ Plus</button>
        <button className="text-left px-3 py-1 hover:bg-gray-100" onClick={() => choose('ordered')}>1. Ordered</button>
        <button className="text-left px-3 py-1 hover:bg-gray-100" onClick={() => choose('ordered-paren')}>1) Ordered (paren)</button>
        <button className="text-left px-3 py-1 hover:bg-gray-100" onClick={() => choose('checkbox')}>[ ] Checkbox</button>
      </div>
    </div>
  );

  return (
    <div>
      <button
        ref={btnRef}
        onMouseDown={(e) => { try { e.preventDefault(); } catch (er) {} ; e.stopPropagation(); /* notify app to save current selection before focus changes */ document.dispatchEvent(new CustomEvent('melage-save-selection')); ignoreNextClickRef.current = true; toggle(); }}
        className="p-2 hover:bg-gray-100 rounded tooltip"
        title="リスト形式を選択"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8 6h13"></path><path d="M8 12h13"></path><path d="M8 18h13"></path><path d="M3 6h.01"></path><path d="M3 12h.01"></path><path d="M3 18h.01"></path></svg>
      </button>
      {open && rect && createPortal(menu, document.body)}
    </div>
  );
};

const Toolbar = ({
  onInsert,
  onInsertList,
  onFormat,
  currentSlide,
  onSlideAction,
  onExportSlide,
  isMetaPanelVisible,
  onToggleMetaPanel,
  onInsertImage,
  onSave,
  isSaving,
  onOpenPeerComparison,
  onExportJson,
  onImportJson,
  isPeerComparisonMode,
  onTogglePeerComparisonMode,
  isMetaCognitionActivityMode,
  onToggleMetaCognitionActivityMode,
  isComparisonActivityMode,
  onToggleComparisonActivityMode,
  onOpenComparisonUserSelector,
  comparisonActivityUser,
  isComparisonUserLoading,
  isPeerMetaKnowledgeDisplayMode,
  onTogglePeerMetaKnowledgeDisplayMode,
  onSavePeerMetaKnowledge,
  isPeerMetaKnowledgeSaving,
  isPeerInferenceResultDisplayMode,
  onTogglePeerInferenceResultDisplayMode,
  isPeerInferenceResultLoading,
  peerInferenceResultUser,
  onOpenPeerInferenceResultSelector
}: any) => {
  const [showColorPicker, setShowColorPicker] = useState(false);
  
  const formatButtons = [
    { icon: Bold, action: () => { document.dispatchEvent(new CustomEvent('melage-restore-selection')); onFormat('**', '**'); }, tooltip: '太字' },
    { icon: Italic, action: () => { document.dispatchEvent(new CustomEvent('melage-restore-selection')); onFormat('*', '*'); }, tooltip: '斜体' },
    { icon: Underline, action: () => { document.dispatchEvent(new CustomEvent('melage-restore-selection')); onFormat('<u>', '</u>'); }, tooltip: '下線' },
  ];

  const alignButtons = [
    { icon: AlignLeft, action: () => { document.dispatchEvent(new CustomEvent('melage-restore-selection')); onFormat('\n', '\n'); }, tooltip: '左揃え' },
    { icon: AlignCenter, action: () => { document.dispatchEvent(new CustomEvent('melage-restore-selection')); onFormat('\n<center>', '</center>\n'); }, tooltip: '中央揃え' },
    { icon: AlignRight, action: () => { document.dispatchEvent(new CustomEvent('melage-restore-selection')); onFormat('\n<div align="right">', '</div>\n'); }, tooltip: '右揃え' },
  ];

  const insertButtons = [
    {
      icon: Type,
      action: () => {
        document.dispatchEvent(new CustomEvent('melage-restore-selection'));
        let handled = false;
        try {
          const insertTitle = (window as any).__melage_insert_title;
          if (typeof insertTitle === 'function') {
            handled = !!insertTitle();
          }
        } catch (e) {
          handled = false;
        }
        if (!handled && onInsert) {
          onInsert('<h1 style="font-size: 2em; font-weight: bold; margin: 0.5em 0;">タイトル</h1>\n');
        }
      },
      tooltip: 'タイトル追加'
    },
    { icon: Image, action: () => { document.dispatchEvent(new CustomEvent('melage-restore-selection')); if (typeof onInsertImage === 'function') onInsertImage(); else onInsert && onInsert('![画像](url)\n'); }, tooltip: '画像追加' },
  ];

  const fileButtons = [
    { icon: Save, action: onSave, tooltip: isSaving ? '保存中...' : '保存', label: '保存', disabled: !onSave || isSaving },
    { icon: Download, action: onExportSlide, tooltip: 'スライドをPNG出力' },
    {
      icon: FileJson,
      action: typeof onExportJson === 'function' ? onExportJson : undefined,
      tooltip: 'JSON形式で保存',
      label: 'JSON出力',
      disabled: typeof onExportJson !== 'function'
    },
    {
      icon: FileJson,
      action: typeof onImportJson === 'function' ? onImportJson : undefined,
      tooltip: 'JSONファイルを読み込む',
      label: 'JSON読み込み',
      disabled: typeof onImportJson !== 'function'
    },
    { icon: Upload, action: () => {}, tooltip: 'アップロード' },
  ];

  const handleMetaCognitionActivityToggle = (newChecked: boolean) => {
    if (typeof onToggleMetaCognitionActivityMode === 'function') {
      onToggleMetaCognitionActivityMode(newChecked);
    }
    if (newChecked) {
      if (typeof onOpenPeerComparison === 'function') {
        onOpenPeerComparison();
      }
      return;
    }
    if (typeof onTogglePeerComparisonMode === 'function') {
      onTogglePeerComparisonMode(false);
    }
  };

  const handleComparisonActivityToggle = (checked: boolean) => {
    if (typeof onToggleComparisonActivityMode === 'function') {
      onToggleComparisonActivityMode(checked);
    }
    if (typeof onToggleMetaCognitionActivityMode === 'function') {
      onToggleMetaCognitionActivityMode(checked);
    }
    if (checked && typeof onOpenComparisonUserSelector === 'function') {
      onOpenComparisonUserSelector();
    }
  };

  const handlePeerMetaKnowledgeDisplayToggle = (checked: boolean) => {
    if (!isComparisonActivityMode) {
      return;
    }
    if (typeof onTogglePeerMetaKnowledgeDisplayMode === 'function') {
      onTogglePeerMetaKnowledgeDisplayMode(checked);
    }
  };

  const handlePeerInferenceResultToggle = (checked: boolean) => {
    if (typeof onTogglePeerInferenceResultDisplayMode === 'function') {
      onTogglePeerInferenceResultDisplayMode(checked);
    }
  };

  // NOTE: The explicit checkbox and database button for メタ認知的推察活動 were removed per request.

  // NOTE: '他者比較をする' checkbox removed per request.

  const comparisonActivityControls = (
    <div className="flex items-center space-x-1 ml-3 text-xs">
      <label className={`flex items-center space-x-1 ${isComparisonActivityMode ? 'text-blue-700' : 'text-gray-700'}`}>
        <input
          type="checkbox"
          name="comparison-activity-mode"
          checked={isComparisonActivityMode || false}
          onChange={(e) => handleComparisonActivityToggle(e.target.checked)}
          className="w-4 h-4 accent-blue-600"
        />
        <span className="whitespace-nowrap font-semibold">メタ認知的推察活動</span>
      </label>
      <button
        type="button"
        onClick={() => {
          if (!isComparisonActivityMode && typeof onToggleComparisonActivityMode === 'function') {
            onToggleComparisonActivityMode(true);
          }
          if (typeof onOpenComparisonUserSelector === 'function') {
            onOpenComparisonUserSelector();
          }
        }}
        className="px-2 py-1 rounded border border-gray-300 bg-white hover:bg-gray-100"
      >
        ユーザー選択
      </button>
      {comparisonActivityUser && (
        <span className="text-[11px] text-gray-500 truncate max-w-[120px]" title={`比較中: ${comparisonActivityUser}`}>
          比較中: {comparisonActivityUser}
        </span>
      )}
      {isComparisonUserLoading && (
        <span className="text-[11px] text-blue-600">読み込み中...</span>
      )}
      {isComparisonActivityMode && (
        <button
          type="button"
          className="text-[11px] text-gray-500 underline decoration-dotted"
          onClick={() => handleComparisonActivityToggle(false)}
        >
          解除
        </button>
      )}
    </div>
  );

  const canSavePeerMetaKnowledge = Boolean(
    isComparisonActivityMode &&
    typeof onSavePeerMetaKnowledge === 'function' &&
    !isPeerMetaKnowledgeSaving
  );

  const peerMetaKnowledgeControls = (
    <div className="flex items-center space-x-1 ml-3 text-xs">
      <label className={`flex items-center space-x-1 ${isComparisonActivityMode ? 'text-blue-700' : 'text-gray-400 opacity-60'}`}>
        <input
          type="checkbox"
          name="peer-metaknowledge-display"
          checked={Boolean(isPeerMetaKnowledgeDisplayMode && isComparisonActivityMode)}
          onChange={(e) => handlePeerMetaKnowledgeDisplayToggle(e.target.checked)}
          disabled={!isComparisonActivityMode}
          className="w-4 h-4 accent-blue-600"
        />
        <span className="whitespace-nowrap font-semibold">他者の発揮したメタ認知知識の表示</span>
      </label>
      {isPeerMetaKnowledgeDisplayMode && isComparisonActivityMode && (
        <button
          type="button"
          className="text-[11px] text-gray-500 underline decoration-dotted"
          onClick={() => handlePeerMetaKnowledgeDisplayToggle(false)}
        >
          解除
        </button>
      )}
      <button
        type="button"
        onClick={() => {
          if (canSavePeerMetaKnowledge && typeof onSavePeerMetaKnowledge === 'function') {
            onSavePeerMetaKnowledge();
          }
        }}
        disabled={!canSavePeerMetaKnowledge}
        className={`ml-2 px-3 py-1 rounded border text-xs font-semibold transition ${
          canSavePeerMetaKnowledge
            ? 'border-blue-500 text-blue-600 hover:bg-blue-50'
            : 'border-gray-200 text-gray-400 cursor-not-allowed opacity-60'
        }`}
      >
        {isPeerMetaKnowledgeSaving ? '保存中…' : '推察したメタ認知知識の保存'}
      </button>
    </div>
  );

  const peerInferenceResultControls = (
    <div className="flex items-center space-x-1 ml-3 text-xs">
      <label className={`flex items-center space-x-1 ${isPeerInferenceResultDisplayMode ? 'text-blue-700' : 'text-gray-700'}`}>
        <input
          type="checkbox"
          name="peer-inference-display"
          checked={Boolean(isPeerInferenceResultDisplayMode)}
          onChange={(e) => handlePeerInferenceResultToggle(e.target.checked)}
          className="w-4 h-4 accent-blue-600"
        />
        <span className="whitespace-nowrap font-semibold">他者のメタ認知的推察活動の結果を表示</span>
      </label>
      {isPeerInferenceResultDisplayMode && (
        <button
          type="button"
          className="text-[11px] text-gray-500 underline decoration-dotted"
          onClick={() => handlePeerInferenceResultToggle(false)}
        >
          解除
        </button>
      )}
      {isPeerInferenceResultDisplayMode && (
        <button
          type="button"
          className="px-2 py-1 rounded border border-gray-300 bg-white hover:bg-gray-100"
          onClick={() => {
            if (typeof onOpenPeerInferenceResultSelector === 'function') {
              onOpenPeerInferenceResultSelector();
            }
          }}
        >
          ユーザー選択
        </button>
      )}
      {peerInferenceResultUser && (
        <span className="text-[11px] text-gray-500 truncate max-w-[140px]" title={`表示対象: ${peerInferenceResultUser}`}>
          表示対象: {peerInferenceResultUser}
        </span>
      )}
      {isPeerInferenceResultDisplayMode && isPeerInferenceResultLoading && (
        <span className="text-[11px] text-blue-600">読み込み中...</span>
      )}
    </div>
  );

  

  const slideButtons = [
    { icon: Plus, action: () => onSlideAction('add'), tooltip: '新しいスライド', className: 'bg-green-50 hover:bg-green-100' },
    { icon: Copy, action: () => onSlideAction('copy'), tooltip: 'スライドをコピー' },
    { icon: Trash2, action: () => onSlideAction('delete'), tooltip: 'スライドを削除', className: 'text-red-600 hover:bg-red-50' },
  ];

  return (
    <div className="bg-white border-b border-gray-200 p-2 flex items-center space-x-1 overflow-x-auto">
      <ToolbarButtonGroup buttons={fileButtons} className={'border-r border-gray-200 pr-3'} />
      <div className="flex items-center border-r border-gray-200 pr-3 pl-2">
        {/* メタ認知的推察活動（データベース）ボタンは削除済み */}
        {comparisonActivityControls}
        {peerMetaKnowledgeControls}
        {peerInferenceResultControls}
      </div>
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
          case 'unordered-dash': onInsertList ? onInsertList('unordered-dash') : onInsert('- リスト項目\n'); break;
          case 'unordered-asterisk': onInsertList ? onInsertList('unordered-asterisk') : onInsert('* リスト項目\n'); break;
          case 'unordered-plus': onInsertList ? onInsertList('unordered-plus') : onInsert('+ リスト項目\n'); break;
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
            onMouseDown={(e) => { try { e.preventDefault(); } catch (er) {} ; /* save selection before opening color picker */ document.dispatchEvent(new CustomEvent('melage-save-selection')); setShowColorPicker(v => !v); }}
            className={'p-2 hover:bg-gray-100 rounded tooltip'}
            title="テーマ色"
          >
            <Palette size={16} />
          </button>
          {showColorPicker && (
            <ColorPicker onSelect={(hex: string) => {
              /* restore selection before applying color selection */
              document.dispatchEvent(new CustomEvent('melage-restore-selection'));
              // defer the color event slightly so restored selection is active
              setTimeout(() => {
                const ev = new CustomEvent('melage-color-selected', { detail: { color: hex } });
                document.dispatchEvent(ev as any);
                setShowColorPicker(false);
              }, 0);
            }} />
          )}
        </div>
      </div>
    </div>
  );
};

export default Toolbar;
