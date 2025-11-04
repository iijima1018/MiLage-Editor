// ==================== SlideThumbnails（ダミー実装） ====================
const SlideThumbnails = ({ slides, currentSlideIndex, onSlideSelect, onDragStart, onDragOver, onDrop, onContextMenu, height }) => {
  return (
    <div className="w-full bg-gray-100 border-t border-gray-300 flex overflow-x-auto" style={{ height: height || 100 }}>
      {slides && slides.length > 0 ? (
        slides.map((slide, idx) => (
          <div
            key={idx}
            className={`flex flex-col items-center justify-center px-2 py-1 cursor-pointer ${currentSlideIndex === idx ? 'bg-blue-200 border-blue-500 border-b-4' : ''}`}
            onClick={() => onSlideSelect && onSlideSelect(idx)}
            draggable
            onDragStart={e => onDragStart && onDragStart(e, idx)}
            onDragOver={onDragOver}
            onDrop={e => onDrop && onDrop(e, idx)}
            onContextMenu={e => onContextMenu && onContextMenu(e, idx)}
            style={{ minWidth: 80, minHeight: 60, margin: 4, border: '1px solid #ccc', borderRadius: 4, background: '#fff' }}
          >
            <div className="text-xs text-gray-600">{`#${idx + 1}`}</div>
            <div className="w-16 h-8 bg-gray-200 rounded mt-1 flex items-center justify-center text-xs text-gray-400">サムネイル</div>
          </div>
        ))
      ) : (
        <div className="text-gray-400 p-4">スライドなし</div>
      )}
    </div>
  );
};
// ==================== UnifiedSemanticEditor（ダミー実装） ====================
const UnifiedSemanticEditor = ({ slides, currentSlideIndex, semanticData, onSemanticChange, markdown, selectedSemanticRow, setSelectedSemanticRow, onRowHover, setHighlightedMetaAreas, metaCognitionAreaCount }) => {
  return (
    <div className="w-full h-full flex flex-col items-center justify-center text-gray-500">
      <div>UnifiedSemanticEditor（ダミー）</div>
      <div>スライド数: {slides?.length ?? 0}</div>
      <div>現在のスライド: {currentSlideIndex + 1}</div>
      <div>セマンティックデータ件数: {Object.values(semanticData || {}).flat().length}</div>
    </div>
  );
};
import React, { useState, useEffect, useCallback, useRef } from 'react';
// ==================== 行番号付きテキストエリア（ダミー） ====================
const LineNumberTextarea = ({ value, onChange, textareaRef, placeholder, highlightedLines, onContextMenu }) => (
  <textarea
    ref={textareaRef}
    value={value}
    onChange={onChange}
    placeholder={placeholder}
    onContextMenu={onContextMenu}
    className="w-full h-40 border border-gray-300 rounded p-2 font-mono text-sm"
    style={{ resize: 'vertical', minHeight: 80 }}
  />
);
// ==================== Divider（ダミー） ====================
const Divider = ({ orientation, onResize, style }) => (
  <div
    className={
      orientation === 'vertical'
        ? 'w-2 cursor-col-resize bg-gray-200 hover:bg-blue-200 transition-colors'
        : 'h-2 cursor-row-resize bg-gray-200 hover:bg-blue-200 transition-colors'
    }
    style={style}
    onMouseDown={() => {}}
  />
);
// ==================== スライドプレビューコンポーネント（ダミー） ====================
const SlidePreview = ({ currentSlideIndex, slides, onPrevSlide, onNextSlide, onSlideMouseOver, onSlideMouseOut }) => (
  <div className="w-full flex flex-col items-center justify-center">
    <div className="flex items-center mb-2">
      <button onClick={onPrevSlide} className="px-2 py-1 bg-gray-200 rounded mr-2">前へ</button>
      <span className="text-sm">{currentSlideIndex + 1} / {slides.length}</span>
      <button onClick={onNextSlide} className="px-2 py-1 bg-gray-200 rounded ml-2">次へ</button>
    </div>
    <div className="w-full text-center text-gray-500 text-xs">スライドプレビュー（ダミー）</div>
	</div>
);
// ==================== ツールバーコンポーネント（ダミー） ====================
const Toolbar = ({ onInsert, onFormat, currentSlide, onSlideAction, onExportSlide }) => (
  <div className="w-full h-10 bg-gray-200 flex items-center px-2 gap-2 border-b border-gray-300">
    <button className="px-2 py-1 bg-blue-500 text-white rounded" onClick={() => onInsert && onInsert('サンプルテキスト')}>挿入</button>
    <button className="px-2 py-1 bg-green-500 text-white rounded" onClick={() => onFormat && onFormat()}>整形</button>
    <button className="px-2 py-1 bg-gray-500 text-white rounded" onClick={() => onExportSlide && onExportSlide()}>PNG出力</button>
    <span className="ml-4 text-sm">スライド: {currentSlide + 1}</span>
    <button className="ml-2 px-2 py-1 bg-gray-400 text-white rounded" onClick={() => onSlideAction && onSlideAction('add')}>スライド追加</button>
  </div>
);
// ==================== ヘッダーコンポーネント（ダミー） ====================
const Header = () => (
  <div className="w-full h-12 bg-blue-700 text-white flex items-center px-4 text-lg font-bold shadow">
    MeLAGE Editor
  </div>
);
// --- ダミー関数: Markdownパース・行番号計算・テキスト位置検索 ---
function parseMarkdown(markdown: string): any[] {
  // スライド区切り（---）で分割し、各スライドのcontentとhtmlを返す
  return markdown.split('---').map((content, i) => ({
    content,
    html: `<div>${content.replace(/\n/g, '<br/>')}</div>`
  }));
}

function calculateSlideStartLine(slideIndex: number, markdown: string): number {
  // 各スライドの開始行番号を返す（0始まり）
  const slides = markdown.split('---');
  let line = 0;
  for (let i = 0; i < slideIndex; i++) {
    line += slides[i].split('\n').length;
  }
  return line;
}

// 行選択時にメタ認知知識の領域をハイライトする処理
const handleSelectRow = (row: any, isSelected: boolean, setSelectedSemanticRow: any, setHighlightedMetaAreas: any) => {
  setSelectedSemanticRow(isSelected ? null : row.globalIndex);
  // メタ認知知識が不使用以外ならハイライト
  if (!isSelected && row.metacognition && row.metacognition.trim() !== '') {
    // 領域番号（カンマ区切り）を配列に変換し、1始まり→0始まりに
    const areaNums = row.metacognition.split(',').map((v: string) => parseInt(v)).filter((n: number) => !isNaN(n)).map((n: number) => n - 1);
    if (setHighlightedMetaAreas) setHighlightedMetaAreas(areaNums);
  } else if (!isSelected && setHighlightedMetaAreas) {
    setHighlightedMetaAreas([]);
  }
  // チェックを外したときはハイライト解除
  if (isSelected && setHighlightedMetaAreas) {
    setHighlightedMetaAreas([]);
  }
};

// 行の背景色を決定する関数
const getRowBgColor = (row: any, globalIndex: any, isSelected: any, isHovered: any, styles: any) => {
  if (isSelected) return styles.semantic.selected;
  if (isHovered) return styles.semantic.hovered;
  const visibility = row.visibility || 'explicit';
  return visibility === 'implicit' ? styles.semantic.implicit : styles.semantic.explicit;
};

function findTextPosition(lines: string[], text: string): number {
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes(text.substring(0, 10))) return i;
  }
  return -1;
}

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

// 不要なreturn(JSX)部分を削除し、関数のスコープを正しく閉じる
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
}

// ==================== オントロジーグラフビューアコンポーネント ====================
const OntologyGraphViewer = ({ data, filterConfig = { includeResearchCognitive: true } }) => {

  // ...existing logic above...

  // JSX部分（サイドバーとグラフエリア）をreturnで返す
  return (
  <div className="flex h-full">
    {isSidebarVisible && (
      <div className="w-64 bg-gray-100 border-r border-gray-300 p-4 overflow-y-auto">
        <button
          className="mb-4 px-2 py-1 bg-blue-500 text-white rounded hover:bg-blue-600"
          onClick={() => setIsSidebarVisible(false)}
        >
          サイドバーを隠す
        </button>
        <div className="mb-4">
          <input
            type="text"
            className="w-full p-2 border border-gray-300 rounded"
            placeholder="概念検索..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
          />
        </div>
        <div>
          <h4 className="font-semibold mb-2">概念一覧</h4>
          <ul>
            {filteredConcepts
              .filter(c => c.label.includes(searchTerm))
              .map(c => (
                <li
                  key={c.id}
                  className={`p-2 rounded cursor-pointer ${selectedConcept?.id === c.id ? 'bg-blue-200' : 'hover:bg-gray-200'}`}
                  onClick={() => setSelectedConcept(c)}
                >
                  {c.label}
                </li>
              ))}
          </ul>
        </div>
      </div>
    )}
    <div className="flex-1 relative">
      {!isSidebarVisible && (
        <button
          className="absolute top-2 left-2 px-2 py-1 bg-blue-500 text-white rounded hover:bg-blue-600 z-10"
          onClick={() => setIsSidebarVisible(true)}
        >
          サイドバーを表示
        </button>
      )}
      <canvas
        ref={canvasRef}
        width={1200}
        height={800}
      />
    </div>
  </div>
  );

};

// ==================== メタ認知知識パネル ====================
const MetaCognitionPanel = ({ highlightedIndices }: { highlightedIndices: number[] }) => {
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const areas = [
    '領域1', '領域2', '領域3', '領域4', '領域5', '領域6', '領域7'
  ];
  useEffect(() => {
    setSelectedIndices(highlightedIndices.filter(idx => idx >= 0 && idx < areas.length));
  }, [highlightedIndices]);
  return (
    <div className="meta-cognition-panel w-full h-full bg-white border border-gray-200 rounded-lg shadow p-4 flex flex-col">
      <h2 className="text-lg font-semibold mb-4 text-blue-800">メタ認知知識 (Meta-cognitive Knowledge)</h2>
      <div className="flex flex-col gap-4 flex-1 min-h-0 overflow-y-auto">
        {areas.map((label, idx) => (
          <div
            key={idx}
            className={`border rounded p-3 cursor-pointer transition-colors ${selectedIndices.includes(idx) ? 'bg-blue-200 border-blue-500' : 'bg-gray-50'}`}
            onClick={() => setSelectedIndices([idx])}
          >
            {label}
          </div>
        ))}
      </div>
      <div className="mt-4 text-xs text-gray-500">※ 各領域の内容はご要望に応じて編集できます</div>
	</div>
  );
}

// ==================== メインコンポーネント ====================
function MelageEditor() {
  // スライドプレビュー用: マウスオーバー/アウトのダミー関数
  const handleSlideMouseOver = useCallback(() => {}, []);
  // フォーマットボタン用のダミー関数
  const handleFormat = useCallback(() => {
    alert('フォーマット処理（ダミー）');
  }, []);
  // メタ認知知識パネル外クリックでハイライト解除
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      const panel = document.querySelector('.meta-cognition-panel');
      if (panel && !panel.contains(e.target as Node)) {
        setHighlightedMetaAreas([]);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);
  // メタ認知知識の複数ハイライト用
  const [highlightedMetaAreas, setHighlightedMetaAreas] = useState<number[]>([]);
  const [highlightedMetaArea, setHighlightedMetaArea] = useState<number | null>(null);
  // 初期マークダウン（空文字列で初期化）
  const initialMarkdown = '';
  const [markdown, setMarkdown] = useState(initialMarkdown);
  const [slides, setSlides] = useState([]);
  const [currentSlideIndex, setCurrentSlideIndex] = useState(0);
  const [contextMenu, setContextMenu] = useState(null);
  const [draggedSlide, setDraggedSlide] = useState(null);
  const [semanticData, setSemanticData] = useState({});
  const [selectedSemanticRow, setSelectedSemanticRow] = useState(null);
  const [highlightedLines, setHighlightedLines] = useState([]);
  const [semanticHighlightedLines, setSemanticHighlightedLines] = useState([]);
  const [markdownContextMenu, setMarkdownContextMenu] = useState(null);
  const [selectedRange, setSelectedRange] = useState(null);
  const textareaRef = useRef(null);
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

  const updateSemanticDataOnMarkdownChange = useCallback((newMarkdown) => {
    const newSlides = parseMarkdown(newMarkdown);
    
    const updatedSemanticData = Object.entries(semanticData).reduce((acc, [slideIndex, slideData]) => {
      if (!slideData || slideData.length === 0) return { ...acc, [slideIndex]: slideData };
      
      const slideContent = newSlides[slideIndex]?.content || '';
      const lines = slideContent.split('\n');
      const slideStartLine = calculateSlideStartLine(parseInt(slideIndex), newMarkdown);
      
      const updatedData = slideData.map(row => {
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
    
    useEffect(() => {
      if (!networkRef.current) return;
      let cleanup = () => {};
      const loadVisJs = async () => {
        try {
          // ...existing vis.js loading logic...
          // ここにネットワーク初期化処理を記述
          // クリーンアップ関数をセット
          cleanup = () => {
            window.removeEventListener('resize', handleResize);
            if (network) {
              network.destroy();
            }
          };
        } catch (error) {
          console.error('ネットワーク初期化エラー:', error);
          setNetworkError(true);
          setIsLoading(false);
        }
      };
      loadVisJs();
      return () => cleanup();
    }, [semanticData, currentSlideIndex, selectedSemanticRow]);
    const target = event.target;
    if (!target) return;
    
    target.style.backgroundColor = 'rgba(255, 255, 0, 0.2)';
    
    const slideContent = slides[currentSlideIndex]?.content || '';
    const lines = slideContent.split('\n');
    const elementText = target.textContent?.trim();
    
    if (elementText) {
      const matchingLines = lines.reduce((acc, line, index) => {
        if (line.includes(elementText.substring(0, 20))) {
          return [...acc, index];
        }
        return acc;
      }, []);
      
      if (matchingLines.length > 0) {
        setHighlightedLines(matchingLines);
      }
    }
  }, [slides, currentSlideIndex]);

  const handleSlideMouseOut = useCallback((event) => {
    const target = event.target;
    if (!target) return;
    
    target.style.backgroundColor = '';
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
        onFormat={handleFormat}
        currentSlide={currentSlideIndex}
        onSlideAction={handleSlideAction}
        onExportSlide={exportSlideAsPNG}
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
                  dangerouslySetInnerHTML={{ 
                    __html: slides[currentSlideIndex]?.html || '<div class="text-gray-500">スライドを読み込み中...</div>' 
                  }}
                />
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
            <div style={{ height: metaPanelHeight, minHeight: 0, overflow: 'auto', flex: 'none' }}>
              <MetaCognitionPanel highlightedIndices={highlightedMetaAreas} />
            </div>
            <Divider orientation="horizontal" onResize={handleVerticalResize} style={{height: DIVIDER_HEIGHT, minHeight: DIVIDER_HEIGHT, maxHeight: DIVIDER_HEIGHT}} />
            <div style={{ height: semanticEditorHeight, minHeight: 0, overflow: 'auto', flex: 'none' }}>
              {/* MetaCognitionPanelの領域数を取得して渡す */}
              <UnifiedSemanticEditor
                slides={slides}
                currentSlideIndex={currentSlideIndex}
                semanticData={semanticData}
                onSemanticChange={handleSemanticChange}
                markdown={markdown}
                selectedSemanticRow={selectedSemanticRow}
                setSelectedSemanticRow={setSelectedSemanticRow}
                onRowHover={() => {}}
                setHighlightedMetaAreas={setHighlightedMetaAreas}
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
}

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


