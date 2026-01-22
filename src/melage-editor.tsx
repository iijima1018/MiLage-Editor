import { useState, useEffect, useRef, useCallback, useMemo, useLayoutEffect, type ChangeEvent } from 'react';
import { createPortal } from 'react-dom';
import { 
  ChevronLeft, 
  ChevronRight, 
  Plus, 
  Trash2, 
  Copy, 
  Move, 
  Image, 
  Bold, 
  Italic, 
  Underline,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Settings,
  Save,
  Download,
  Upload,
  Search,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { htmlToMarkdown, parseMarkdown, calculateSlideStartLine, findTextPosition } from './utils/markdown';
import { exportEditorStateJson } from './utils/exportEditorState';
import { saveEditorStateApi, loadEditorStateApi, savePeerTripleRecordsApi, loadPeerTripleRecordsApi, loadPeerInferenceAuthorsApi } from './db/apiClient';
import { savePeerTripleRecord, loadPeerTripleRecords, loadPeerTripleRecordsTargetingUser, loadPeerInferenceAuthorsForUser, type PeerTripleRecord } from './db/tripleStorage';
import Header from './components/Header';
import Toolbar from './components/Toolbar';
import SlidePreview from './components/SlidePreview';
import Divider from './components/Divider';
import LineNumberTextarea from './components/LineNumberTextarea';
import StatusBar from './components/StatusBar';
import ComparisonUserModal from './components/ComparisonUserModal';
import NetworkVisualization from './components/NetworkVisualization';

let currentUserIdForIds: string | null = null;

const generateTripleId = () => {
  const timestamp = Date.now();
  const random = Math.random().toString(36).slice(2, 8);
  const prefix = currentUserIdForIds ? `${currentUserIdForIds}-` : '';
  return `${prefix}tri-${timestamp}-${random}`;
};

const generateNodeId = () => {
  const timestamp = Date.now();
  const random = Math.random().toString(36).slice(2, 8);
  const prefix = currentUserIdForIds ? `${currentUserIdForIds}-` : '';
  return `${prefix}node-${timestamp}-${random}`;
};

const deriveRowMetaNotes = (row: any) => {
  const metaText = normalizeSingleMetaAreaValue(row?.metacognition || '');
  const idx = metaText ? parseInt(metaText, 10) - 1 : NaN;
  let entry = Number.isInteger(idx) && idx >= 0 ? row?.metaNotes?.[idx] : null;

  if (!entry && row?.metaNotes && typeof row.metaNotes === 'object') {
    const keys = Object.keys(row.metaNotes)
      .map((key) => parseInt(key, 10))
      .filter((key) => Number.isInteger(key) && key >= 0)
      .sort((a, b) => a - b);
    if (keys.length > 0) {
      entry = row?.metaNotes?.[keys[0]] || null;
    }
  }

  const finalEntry = entry && (entry.goal || entry.means || entry.reason) ? entry : null;
  return {
    meta_text: metaText,
    meta1: finalEntry?.goal || '',
    meta2: finalEntry?.means || '',
    meta3: finalEntry?.reason || ''
  };
};

const extractEditorStatePayload = (raw: any) => {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  if (raw.markdown || raw.slides || raw.semanticData) {
    return raw;
  }
  if (raw.data && typeof raw.data === 'object') {
    return raw.data;
  }
  if (raw.payload && typeof raw.payload === 'object') {
    return raw.payload;
  }
  if (raw.editorState && typeof raw.editorState === 'object') {
    return raw.editorState;
  }
  return null;
};

const buildMarkdownLinesPayload = (source: string, phase: number = 0) => (
  source
    .split(/\r?\n/)
    .map((line, index) => ({
      line_number: index + 1,
      content: line,
      phase
    }))
);

const getSlideSeparator = (_source: string) => '\n---\n';

const joinSlidesMarkdown = (slidesRaw: string[], baseMarkdown: string) => {
  const separator = getSlideSeparator(baseMarkdown);
  return slidesRaw.join(separator);
};

const splitMarkdownSlidesForEditing = (source: string) => {
  const markdown = typeof source === 'string' ? source : '';
  if (!markdown) return [''];
  const lines = markdown.split(/\r?\n/);
  const slides: string[] = [];
  let current: string[] = [];
  lines.forEach((line) => {
    if (line.trim() === '---') {
      slides.push(current.join('\n'));
      current = [];
      return;
    }
    current.push(line);
  });
  slides.push(current.join('\n'));
  return slides;
};

const getRowHighlightRanges = (row: any) => {
  if (!row || typeof row !== 'object') return [];
  if (Array.isArray(row.highlightLines) && row.highlightLines.length > 0) {
    return buildLineRangesFromLines(row.highlightLines);
  }
  if (Array.isArray(row.lineRanges)) {
    return row.lineRanges.filter((range: any) =>
      range && typeof range.start === 'number' && typeof range.end === 'number'
    );
  }
  const startLine = typeof row.startLine === 'number' && row.startLine > 0 ? row.startLine : null;
  const endLine = typeof row.endLine === 'number' && row.endLine > 0 ? row.endLine : null;
  if (startLine != null) {
    return [{ start: startLine, end: endLine != null ? endLine : startLine }];
  }
  return [];
};

const buildLineRangesFromLines = (lines: number[]) => {
  const sorted = Array.from(new Set(lines)).filter((ln) => typeof ln === 'number' && ln > 0).sort((a, b) => a - b);
  if (sorted.length === 0) return [];
  const ranges: Array<{ start: number; end: number }> = [];
  let rangeStart = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    const current = sorted[i];
    if (current === prev + 1) {
      prev = current;
      continue;
    }
    ranges.push({ start: rangeStart, end: prev });
    rangeStart = current;
    prev = current;
  }
  ranges.push({ start: rangeStart, end: prev });
  return ranges;
};

const buildHighlightLinesFromRanges = (ranges: Array<{ start: number; end: number }>) => {
  const lines: number[] = [];
  ranges.forEach((range) => {
    if (!range || typeof range.start !== 'number' || typeof range.end !== 'number') return;
    const start = Math.min(range.start, range.end);
    const end = Math.max(range.start, range.end);
    for (let ln = start; ln <= end; ln += 1) {
      lines.push(ln);
    }
  });
  return Array.from(new Set(lines)).filter((ln) => typeof ln === 'number' && ln > 0).sort((a, b) => a - b);
};

const buildSemanticDataFromNormalizedTables = (
  nodes: Array<{ node_id: string; label: string; x?: number; y?: number }>,
  edges: Array<{ edge_id: string; label: string; source_node_id: string; target_node_id: string; visibility?: string }>,
  edgePositions: Array<{ edge_id: string; slide_id: number; highlight_line: number }>,
  edgeMetacognition: Array<{ edge_id: string; meta_text: string; meta1: string; meta2: string; meta3: string }>
) => {
  if (!Array.isArray(edges) || edges.length === 0) return {};
  const nodeLabelById = new Map<string, string>();
  (nodes || []).forEach((node) => {
    if (node?.node_id) {
      nodeLabelById.set(String(node.node_id), String(node.label || node.node_id));
    }
  });

  const metaByEdge = new Map<string, { meta_text: string; meta1: string; meta2: string; meta3: string }>();
  (edgeMetacognition || []).forEach((meta) => {
    if (!meta?.edge_id) return;
    metaByEdge.set(String(meta.edge_id), {
      meta_text: String(meta.meta_text || ''),
      meta1: String(meta.meta1 || ''),
      meta2: String(meta.meta2 || ''),
      meta3: String(meta.meta3 || '')
    });
  });

  const positionsByEdge = new Map<string, Map<number, number[]>>();
  (edgePositions || []).forEach((pos) => {
    const edgeId = String(pos?.edge_id || '');
    if (!edgeId) return;
    const slideId = Number(pos?.slide_id);
    const line = Number(pos?.highlight_line);
    if (!Number.isFinite(slideId) || !Number.isFinite(line)) return;
    const slideMap = positionsByEdge.get(edgeId) || new Map<number, number[]>();
    const lines = slideMap.get(slideId) || [];
    lines.push(line);
    slideMap.set(slideId, lines);
    positionsByEdge.set(edgeId, slideMap);
  });

  const semanticData: Record<number, any[]> = {};
  edges.forEach((edge) => {
    if (!edge?.edge_id) return;
    const edgeId = String(edge.edge_id);
    const sourceLabel = nodeLabelById.get(String(edge.source_node_id)) || String(edge.source_node_id || '');
    const targetLabel = nodeLabelById.get(String(edge.target_node_id)) || String(edge.target_node_id || '');
    const meta = metaByEdge.get(edgeId);
    const slideMap = positionsByEdge.get(edgeId);
    const slideIds = slideMap ? Array.from(slideMap.keys()) : [0];

    slideIds.forEach((slideId) => {
      const lines = slideMap?.get(slideId) || [];
      const highlightLines = buildHighlightLinesFromRanges(
        buildLineRangesFromLines(lines)
      );
      const lineRanges = buildLineRangesFromLines(highlightLines);
      const row: any = {
        id: edgeId,
        tripleId: edgeId,
        subjectId: String(edge.source_node_id || ''),
        subject: sourceLabel,
        subjectPosition: 0,
        predicate: String(edge.label || ''),
        objectId: String(edge.target_node_id || ''),
        object: targetLabel,
        objectPosition: 0,
        visibility: String(edge.visibility || ''),
        metacognition: meta?.meta_text || '',
        highlightLines,
        lineRanges
      };
      if (highlightLines.length > 0) {
        row.lastKnownPosition = highlightLines[0];
      }
      if (meta && (meta.meta1 || meta.meta2 || meta.meta3)) {
        const metaIndex = parseInt(normalizeSingleMetaAreaValue(meta.meta_text || ''), 10);
        const targetIndex = (!Number.isNaN(metaIndex) && metaIndex > 0) ? (metaIndex - 1) : 0;
        row.metaNotes = {
          [targetIndex]: {
            goal: meta.meta1 || '',
            means: meta.meta2 || '',
            reason: meta.meta3 || ''
          }
        };
      }
      if (!semanticData[slideId]) {
        semanticData[slideId] = [];
      }
      semanticData[slideId].push(row);
    });
  });

  return semanticData;
};

const buildLineToBlockMapForHighlight = (markdownLines: string[], blocks: HTMLElement[]) => {
  const lineToBlockMap = new Map<number, number>();
  let blockCursor = 0;
  for (let lineIdx = 0; lineIdx < markdownLines.length; lineIdx++) {
    const rawLine = markdownLines[lineIdx];
    const line = rawLine.trim();
    if (!line || /^<!--\s*indent:\d+px\s*-->$/.test(line) || line.startsWith('<!--') || line.startsWith('<div class="shape')) {
      continue;
    }
    if (blockCursor >= blocks.length) {
      break;
    }
    lineToBlockMap.set(lineIdx, blockCursor);
    blockCursor += 1;
  }
  return lineToBlockMap;
};

const getMarkdownLineIndexForBlock = (markdownLines: string[], blockIdx: number) => {
  if (blockIdx < 0) return -1;
  let cursor = 0;
  for (let lineIdx = 0; lineIdx < markdownLines.length; lineIdx++) {
    const rawLine = markdownLines[lineIdx];
    const line = rawLine.trim();
    if (!line || /^<!--\s*indent:\d+px\s*-->$/.test(line) || line.startsWith('<!--') || line.startsWith('<div class="shape')) {
      continue;
    }
    if (cursor === blockIdx) {
      return lineIdx;
    }
    cursor += 1;
  }
  return -1;
};

const applyThumbnailHighlights = (
  slideHtml: string,
  slideMarkdown: string,
  slideStartGlobal: number,
  semanticSet: Set<number>,
  inferenceSet: Set<number>
) => {
  if (!slideHtml) return slideHtml;
  if (typeof DOMParser === 'undefined') return slideHtml;

  const markdownLines = slideMarkdown.split('\n');
  const slideLineCount = markdownLines.length;
  if (slideLineCount === 0) return slideHtml;

  const relevantLines = new Set<number>();
  semanticSet.forEach((globalLineIdx) => {
    if (globalLineIdx >= slideStartGlobal && globalLineIdx < slideStartGlobal + slideLineCount) {
      relevantLines.add(globalLineIdx);
    }
  });
  inferenceSet.forEach((globalLineIdx) => {
    if (globalLineIdx >= slideStartGlobal && globalLineIdx < slideStartGlobal + slideLineCount) {
      relevantLines.add(globalLineIdx);
    }
  });
  if (relevantLines.size === 0) return slideHtml;

  const doc = new DOMParser().parseFromString(`<div id="__thumb-root">${slideHtml}</div>`, 'text/html');
  const root = doc.querySelector('#__thumb-root') as HTMLElement | null;
  if (!root) return slideHtml;

  const slideContent = root.querySelector('.slide-content') as HTMLElement | null;
  const searchRoot = slideContent || root;
                        const candidateBlocks = Array.from(searchRoot.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6, div')) as HTMLElement[];
                        const blocks = candidateBlocks.filter((el) => {
                          if (el === searchRoot) return false;
                          if (el.classList.contains('slide-content')) return false;
                          if (el.classList.contains('slide-blank')) return false;
                          if (el.classList.contains('shape')) return false;
                          if (el.tagName === 'DIV') {
                            const text = (el.textContent || '').trim();
                            if (!text) return false;
                          }
                          return true;
                        });
  if (blocks.length === 0) return slideHtml;

  const lineToBlockMap = buildLineToBlockMapForHighlight(markdownLines, blocks);
  relevantLines.forEach((globalLineIdx) => {
    const relativeLineIdx = globalLineIdx - slideStartGlobal;
    const blockIdx = lineToBlockMap.get(relativeLineIdx) ?? -1;
    if (blockIdx < 0 || blockIdx >= blocks.length) return;
    const hasSemantic = semanticSet.has(globalLineIdx);
    const hasInference = inferenceSet.has(globalLineIdx);
    const color = hasSemantic && hasInference
      ? '#fed7aa'
      : hasInference
        ? '#e9d5ff'
        : '#fef08a';
    const block = blocks[blockIdx];
    block.style.setProperty('background-color', color, 'important');
    if (hasSemantic) block.setAttribute('data-semantic-highlight', 'true');
    if (hasInference) block.setAttribute('data-inference-highlight', 'true');
  });

  return root.innerHTML;
};

const initialMarkdown = '';

const normalizeRowWithTripleId = (row: any = {}) => {
  if (!row || typeof row !== 'object') {
    return { tripleId: generateTripleId() };
  }
  const existing = row.tripleId || row.triple_id || row.id || row.uuid;
  const tripleId = existing ? String(existing) : generateTripleId();
  if (row.tripleId === tripleId) {
    return row;
  }
  return { ...row, tripleId };
};

const normalizeSemanticData = (source: any): Record<number, any[]> => {
  if (!source || typeof source !== 'object') {
    return {};
  }
  const normalized: Record<number, any[]> = {};
  Object.entries(source).forEach(([key, value]) => {
    const index = Number(key);
    const rows = Array.isArray(value) ? value : [];
    normalized[index] = rows.map((row) => normalizeRowWithTripleId(row));
  });
  return normalized;
};

const clampSlideIndex = (index: number | null | undefined, slideCount: number) => {
  if (!slideCount) return 0;
  if (typeof index !== 'number' || Number.isNaN(index)) {
    return 0;
  }
  return Math.min(Math.max(index, 0), Math.max(slideCount - 1, 0));
};

const slidesToMarkdown = (slides: any[]) => {
  if (!Array.isArray(slides) || slides.length === 0) {
    return '';
  }
  return slides
    .map((slide) => (slide && typeof slide.content === 'string' ? slide.content : ''))
    .join('\n---\n');
};

const normalizeStandaloneNodes = (source: any): string[] => {
  if (!Array.isArray(source)) {
    return [];
  }
  const seen = new Set<string>();
  const normalized: string[] = [];
  source.forEach((value) => {
    if (typeof value !== 'string') return;
    const trimmed = value.trim();
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    normalized.push(trimmed);
  });
  return normalized;
};

const getRowTripleId = (row: any, slideIndex: number, rowIndex: number) => {
  if (!row) {
    return `${slideIndex}-${rowIndex}`;
  }
  return String(
    row.tripleId ??
    row.triple_id ??
    row.id ??
    `${slideIndex}-${rowIndex}`
  );
};

const parseMetaAreaIndices = (source?: string | null): number[] => {
  if (!source) return [];
  const first = String(source)
    .split(',')
    .map((token) => token.trim())
    .find((token) => token !== '');
  if (!first) return [];
  const idx = parseInt(first, 10) - 1;
  return Number.isInteger(idx) && idx >= 0 ? [idx] : [];
};

const normalizeSingleMetaAreaValue = (value?: string | null) => {
  if (!value) return '';
  const first = String(value)
    .split(',')
    .map((token) => token.trim())
    .find((token) => token !== '');
  return first || '';
};

const areStringArraysEqual = (a: string[], b: string[]) => {
  if (a === b) return true;
  if (!Array.isArray(a) || !Array.isArray(b)) return false;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
};

const styles = {
  button: {
    base: 'p-2 hover:bg-gray-100 rounded tooltip',
    primary: 'bg-green-50 hover:bg-green-100',
    danger: 'text-red-600 hover:bg-red-50'
  },
  panel: {
    divider: 'border-r border-gray-200 pr-3'
  },
  slide: {
    thumbnail: 'relative flex-shrink-0 border rounded-lg bg-white shadow p-2 w-32 h-24 cursor-pointer overflow-hidden transition-all hover:shadow-md',
    selected: 'border-blue-500 ring-2 ring-blue-300',
    notSelected: 'border-gray-300'
  },
  semantic: {
    rowBase: 'transition-colors',
    selected: 'bg-yellow-200 hover:bg-yellow-300 border-2 border-yellow-600',
    hovered: 'bg-pink-100 bg-opacity-50',
    implicit: 'bg-cyan-100 hover:bg-cyan-200',
    explicit: 'bg-green-100 hover:bg-green-200',
    currentSlide: 'bg-blue-50 hover:bg-blue-100'
  }
};

// ==================== コンポーネント ====================

// Header moved to src/components/Header.tsx

// Divider moved to src/components/Divider.tsx

// LineNumberTextarea, ToolbarButtonGroup, Header and Divider are now
// imported from `src/components/*` above. The toolbar subcomponents
// (ShapePicker, ColorPicker, ListPicker) and Toolbar are also provided
// by `src/components/Toolbar.tsx` and should be used from there.

// Toolbar and its small subcomponents are defined in `src/components/Toolbar.tsx`.
// We use the imported `Toolbar` instead of local definitions.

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
// ==================== slide-content右クリックメニュー（対応付け用） ====================
const SlideContentContextMenu = ({ x, y, onClose, onAssociate }: any) => (
  <div 
    className="fixed bg-white border border-gray-200 rounded-lg shadow-lg py-1 z-50"
    style={{ left: x, top: y }}
    onClick={(e) => e.stopPropagation()}
  >
    <button
      onClick={() => {
        onAssociate();
        onClose();
      }}
      className="w-full text-left px-4 py-2 hover:bg-gray-100 text-sm flex items-center"
    >
      意味行と対応付け
    </button>
    <button
      onClick={onClose}
      className="w-full text-left px-4 py-2 hover:bg-gray-100 text-sm text-gray-600"
    >
      キャンセル
    </button>
  </div>
);

// NodeContextMenu / EdgeContextMenu are defined alongside NetworkVisualization in src/components/NetworkVisualization.tsx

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
const DraggableSlide = ({ slide, index, isSelected, onSelect, onDragStart, onDragOver, onDrop, onContextMenu, highlightedHtml }: any) => {
  const thumbnailClass = `${styles.slide.thumbnail} ${
    isSelected ? styles.slide.selected : styles.slide.notSelected
  }`;
  const html = highlightedHtml ?? slide?.html ?? slide?.content ?? '';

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
          dangerouslySetInnerHTML={{ __html: html }} 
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

// SlidePreview component is now imported from src/components/SlidePreview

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

// ==================== 型定義 ====================
interface LineRange { start: number; end: number }
interface SemanticRow {
  lineRanges: LineRange[];
  [key: string]: any;
}

type SemanticTableViewMode = 'curriculum' | 'meta' | 'nodes' | 'edges' | 'edge_positions' | 'edge_metacognition' | 'peer_edge_links' | 'peer_edge_metacognition' | 'markdown';

const META_COGNITION_AREA_COUNT = 7;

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
  setInferenceHighlightedLines,
  metaCognitionAreaCount = META_COGNITION_AREA_COUNT,
  metaCognitionNotes,
  highlightedSemanticRows, // 右クリック時の強調表示用
  slideContentContextMenu, // 右クリック時のコンテキスト情報
  setSlideContentContextMenu, // 右クリック状態をクリアするため
  setHighlightedSemanticRows, // 強調表示をクリアするため
  metaCognitionContextMenu, // MetaCognitionPanelの右クリック情報
  setMetaCognitionContextMenu, // MetaCognitionPanelの右クリック状態をクリア
  metaCognitionLinkArea, // MetaCognitionPanelで右クリック中の領域
  setMetaCognitionLinkArea, // MetaCognitionPanelのリンク状態を更新
  clearSavedSelection, // saved-selection（青色選択範囲）をクリアするため
  showTable = true,
  onNodePositionsChange,
  standaloneNodes,
  onStandaloneNodesChange,
  isMetaCognitionActivityMode,
  nodePositions, // ノードの位置情報
  isPeerMetaCognitionMode,
  peerSemanticData,
  peerSlides,
  peerMarkdown,
  peerNetworkNodePositions,
  peerStandaloneNodes,
  peerMetaCognitionUser,
  peerTableEdges = [],
  ownTableEdges = [],
  hidePeerMetaColumns,
  tableView = 'curriculum' as SemanticTableViewMode,
  onTableViewToggle,
  metaInferenceRows = [],
  comparisonActivityUser,
  isComparisonActivityMode,
  metaInferenceAttributesByTriple,
  incomingPeerInferenceAttributesByTriple,
  incomingPeerInferenceMetaByTriple,
  isPeerInferenceResultDisplayMode,
  peerInferenceAuthorFilter,
  onPersistMetaInferenceVisibility,
  metaInferenceMetaByTriple,
  onPersistMetaInferenceMetacognition,
  isViewingPeerMetaKnowledge = false,
  pendingMetaInferenceNotes = new Map(),
  normalizedDbPayload = { markdownLines: [] },
  nodeIdByLabel = {},
  hoveredSlideContentSelection = null,
  clearHoveredSlideContentSelection,
  userId,
  isPeerComparisonJsonMode = false,
  isPeerComparisonJsonImportMode = false,
  readOnly = false,
  onNodeLabelChange,
  onEdgeLabelChange,
  onNodeDeleted
}: any) => {
  void 0 && console.debug('[UnifiedSemanticEditor] Component rendered');

  // 行削除関数
  const deleteRow = (globalIndex) => {
    if (readOnly) return;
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
      if (typeof setSemanticHighlightedLines === 'function' && Array.isArray(row.lineRanges)) {
        let indicesToRemove: number[] = [];
        row.lineRanges.forEach(rg => {
          if (typeof rg.start === 'number' && typeof rg.end === 'number') {
            for (let ln = Math.min(rg.start, rg.end); ln <= Math.max(rg.start, rg.end); ln++) {
              indicesToRemove.push(ln - 1);
            }
          }
        });
        setSemanticHighlightedLines((prev: number[]) => (prev || []).filter(i => !indicesToRemove.includes(i)));
      }
    } catch (e) {
      // ignore
    }
  };
  const [editingCell, setEditingCell] = useState(null);
  const [tempValue, setTempValue] = useState('');
  const [hoveredRow, setHoveredRow] = useState(null);
  const tableRef = useRef(null);
  const [draggingRow, setDraggingRow] = useState<{ globalIndex: number; originalSlideIndex: number; localIndex: number } | null>(null);
  const [dragOverRow, setDragOverRow] = useState<number | null>(null);
  
  const semanticColumns = [
    'highlightLines',
    'tripleId',
    'subject',
    'subjectPos',
    'predicate',
    'object',
    'objectPos',
    'visibility',
    'metacognition',
    'metaGoal',
    'metaMeans',
    'metaReason'
  ] as const;

  const isPeerInferenceContext = Boolean(
    (isComparisonActivityMode && isMetaCognitionActivityMode && comparisonActivityUser) ||
    (isPeerMetaCognitionMode && peerMetaCognitionUser)
  );

  const getDisplayVisibility = useCallback((row: any) => {
    const tripleId = getRowTripleId(row, row?.originalSlideIndex ?? 0, row?.localIndex ?? 0);
    if (isPeerInferenceContext && metaInferenceAttributesByTriple instanceof Map) {
      const inferenceAttrs = metaInferenceAttributesByTriple.get(tripleId);
      if (inferenceAttrs && inferenceAttrs.visibility) {
        return inferenceAttrs.visibility;
      }
    }
    if (isPeerMetaCognitionMode && !isViewingPeerMetaKnowledge) {
      return '';
    }
    return row?.visibility;
  }, [isPeerInferenceContext, metaInferenceAttributesByTriple, isPeerMetaCognitionMode, isViewingPeerMetaKnowledge]);

  const [columnWidths, setColumnWidths] = useState({
    select: 40,
    slide: 60,
    highlightLines: 120,
    tripleId: 200,
    subject: 120,
    subjectPos: 100,
    predicate: 120,
    object: 120,
    objectPos: 100,
    visibility: 80,
    metacognition: 140,
    metaGoal: 180,
    metaMeans: 180,
    metaReason: 180,
    delete: 60
  });

  const beginRowDrag = useCallback((row: any) => (e: React.DragEvent) => {
    try { e.stopPropagation(); } catch {}
    setDraggingRow({ globalIndex: row.globalIndex, originalSlideIndex: row.originalSlideIndex, localIndex: row.localIndex });
    try {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(row.globalIndex));
      e.dataTransfer.setData('application/x-melage-semantic-row', JSON.stringify({
        globalIndex: row.globalIndex,
        originalSlideIndex: row.originalSlideIndex,
        localIndex: row.localIndex
      }));
    } catch {}
  }, []);

  const endRowDrag = useCallback(() => {
    setDraggingRow(null);
    setDragOverRow(null);
  }, []);

  const handleRowDragOver = useCallback((targetRow: any) => (e: React.DragEvent) => {
    if (!draggingRow) return;
    if (draggingRow.originalSlideIndex !== targetRow.originalSlideIndex) return; // 同一スライド内のみ
    e.preventDefault(); // drop許可
    setDragOverRow(targetRow.globalIndex);
  }, [draggingRow]);

  const handleRowDrop = useCallback((targetRow: any) => (e: React.DragEvent) => {
    if (!draggingRow) return;
    e.preventDefault();
    setDragOverRow(null);

    if (draggingRow.originalSlideIndex !== targetRow.originalSlideIndex) {
      setDraggingRow(null);
      return;
    }

    const slideIdx = targetRow.originalSlideIndex;
    const arr = Array.isArray(semanticData[slideIdx]) ? [...semanticData[slideIdx]] : [];
    const from = draggingRow.localIndex;
    const to = targetRow.localIndex;
    if (from === to) { setDraggingRow(null); return; }

    // 要素をスライド内で並び替え
    const item = arr.splice(from, 1)[0];
    const adjustedTo = from < to ? to - 1 : to; // 取り出し後のインデックス補正
    arr.splice(adjustedTo, 0, item);
    onSemanticChange(slideIdx, arr);
    setDraggingRow(null);
  }, [draggingRow, semanticData, onSemanticChange]);

  const getRowMetaAreaIndices = useCallback((row: any) => {
    if (!row) return [] as number[];
    return parseMetaAreaIndices(row.metacognition);
  }, []);

  const getRowMetaAreaIndicesForNotes = useCallback((row: any) => {
    const explicit = getRowMetaAreaIndices(row);
    if (explicit.length > 0) {
      return explicit;
    }
    if (!row || !row.metaNotes) {
      return [];
    }
    return Object.keys(row.metaNotes)
      .map((key) => parseInt(key, 10))
      .filter((idx) => !Number.isNaN(idx) && idx >= 0)
      .sort((a, b) => a - b);
  }, [getRowMetaAreaIndices]);

  // 他者のデータ（peerMetaNotes）を取得するヘルパー関数
  const getPeerMetaNotesText = useCallback((row: any, field: 'goal' | 'means' | 'reason') => {
    const indices = getRowMetaAreaIndicesForNotes(row);
    if (!indices.length) return '';
    const values = indices
      .map((idx) => {
        const peerSpecific = row?.peerMetaNotes && row.peerMetaNotes[idx] && row.peerMetaNotes[idx][field];
        if (peerSpecific && typeof peerSpecific === 'string' && peerSpecific.trim()) {
          return peerSpecific.trim();
        }
        return null;
      })
      .filter((text): text is string => Boolean(text && text.trim()))
      .map((text) => text.trim());
    return values.join(' / ');
  }, [getRowMetaAreaIndicesForNotes]);

  // 自分のデータ（metaNotes）を取得するヘルパー関数
  const getMetaNotesText = useCallback((row: any, field: 'goal' | 'means' | 'reason') => {
    const indices = getRowMetaAreaIndicesForNotes(row);
    if (!indices.length) return '';
    const values = indices
      .map((idx) => {
        const rowSpecific = row?.metaNotes && row.metaNotes[idx] && row.metaNotes[idx][field];
        if (rowSpecific && typeof rowSpecific === 'string' && rowSpecific.trim()) {
          return rowSpecific.trim();
        }
        return null;
      })
      .filter((text): text is string => Boolean(text && text.trim()))
      .map((text) => text.trim());
    return values.join(' / ');
  }, [getRowMetaAreaIndicesForNotes]);

  // 両方のデータをリスト形式で取得（メタ認知的推察活動モード用）
  const getCombinedMetaNotesText = useCallback((row: any, field: 'goal' | 'means' | 'reason') => {
    const peerText = getPeerMetaNotesText(row, field);
    const myText = getMetaNotesText(row, field);
    
    const items: string[] = [];
    if (peerText) items.push(`他者: ${peerText}`);
    if (myText) items.push(`自分: ${myText}`);
    
    return items.join('\n');
  }, [getPeerMetaNotesText, getMetaNotesText]);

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
  const effectiveSemanticData = useMemo(() => {
    // isPeerMetaCognitionModeがfalseの場合は必ず自分のデータを返す
    if (!isPeerMetaCognitionMode) {
      return semanticData;
    }
    if (peerSemanticData && Object.keys(peerSemanticData).length > 0) {
      return peerSemanticData;
    }
    return semanticData;
  }, [isPeerMetaCognitionMode, peerSemanticData, semanticData]);

  const effectiveSlides = useMemo(() => {
    // isPeerMetaCognitionModeがfalseの場合は必ず自分のデータを返す
    if (!isPeerMetaCognitionMode) {
      return slides;
    }
    if (Array.isArray(peerSlides) && peerSlides.length > 0) {
      return peerSlides;
    }
    return slides;
  }, [isPeerMetaCognitionMode, peerSlides, slides]);

  const effectiveMarkdown = useMemo(() => {
    // isPeerMetaCognitionModeがfalseの場合は必ず自分のデータを返す
    if (!isPeerMetaCognitionMode) {
      return markdown;
    }
    if (typeof peerMarkdown === 'string' && peerMarkdown.trim() !== '') {
      return peerMarkdown;
    }
    return markdown;
  }, [isPeerMetaCognitionMode, peerMarkdown, markdown]);

  const effectiveStandaloneNodes = useMemo(() => {
    // isPeerMetaCognitionModeがfalseの場合は必ず自分のデータを返す
    if (!isPeerMetaCognitionMode) {
      return standaloneNodes;
    }
    if (Array.isArray(peerStandaloneNodes)) {
      return peerStandaloneNodes;
    }
    return standaloneNodes;
  }, [isPeerMetaCognitionMode, peerStandaloneNodes, standaloneNodes]);

  const effectiveNodePositions = useMemo(() => {
    // isPeerMetaCognitionModeがfalseの場合は必ず自分のデータを返す
    if (!isPeerMetaCognitionMode) {
      return nodePositions;
    }
    if (peerNetworkNodePositions && typeof peerNetworkNodePositions === 'object') {
      return peerNetworkNodePositions;
    }
    return nodePositions;
  }, [isPeerMetaCognitionMode, peerNetworkNodePositions, nodePositions]);

  const allSemanticData = useMemo(() => {
    const combinedData: any[] = [];
    (effectiveSlides as any[]).forEach((slide: any, slideIndex: any) => {
      const slideData = effectiveSemanticData[slideIndex] || [];
      (slideData as any[]).forEach((row: any, rowIndex: any) => {
        // 開始行は lineRanges[0] の start を優先して利用
        const startLineForCalc = Array.isArray(row.lineRanges) && row.lineRanges.length > 0
          ? row.lineRanges[0].start
          : row.startLine;
        const calculatedSlideIndex = getSlideIndexFromLineNumber(startLineForCalc, effectiveMarkdown);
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
  }, [effectiveSlides, effectiveSemanticData, effectiveMarkdown, getSlideIndexFromLineNumber]);

  const normalizedNodes = useMemo(() => {
    const map = new Map<string, { node_id: string; label: string; x?: number; y?: number }>();
    const addNode = (label?: string | null) => {
      const key = (label || '').trim();
      if (!key) return;
      if (map.has(key)) return;
      const pos = effectiveNodePositions && typeof effectiveNodePositions === 'object' ? (effectiveNodePositions as any)[key] : null;
      map.set(key, {
        node_id: nodeIdByLabel[key] || key,
        label: key,
        x: pos && typeof pos.x === 'number' ? pos.x : undefined,
        y: pos && typeof pos.y === 'number' ? pos.y : undefined
      });
    };
    allSemanticData.forEach((row: any) => {
      addNode(row?.subject);
      addNode(row?.object);
    });
    (effectiveStandaloneNodes || []).forEach((label: string) => addNode(label));
    return Array.from(map.values());
  }, [allSemanticData, effectiveStandaloneNodes, effectiveNodePositions, nodeIdByLabel]);

  const normalizedEdges = useMemo(() => {
    return allSemanticData.map((row: any) => {
      const edge_id = getRowTripleId(row, row?.originalSlideIndex ?? row?.slideIndex ?? 0, row?.localIndex ?? 0);
      return {
        edge_id,
        label: row?.predicate || '',
        source_node_id: nodeIdByLabel[(row?.subject || '').trim()] || row?.subject || '',
        target_node_id: nodeIdByLabel[(row?.object || '').trim()] || row?.object || '',
        visibility: getDisplayVisibility(row) || ''
      };
    });
  }, [allSemanticData, getDisplayVisibility, nodeIdByLabel]);

  const normalizedEdgePositions = useMemo(() => {
    const rows: Array<{ edge_id: string; slide_id: number; highlight_line: number }> = [];
    const seen = new Set<string>();
    if (isPeerMetaCognitionMode && metaInferenceAttributesByTriple instanceof Map) {
      metaInferenceAttributesByTriple.forEach((attrs, tripleId) => {
        const slide_id = typeof attrs.slideIndex === 'number' ? attrs.slideIndex : 0;
        const start = typeof attrs.startLine === 'number' ? attrs.startLine : null;
        const end = typeof attrs.endLine === 'number' ? attrs.endLine : start;
        if (start == null || end == null) return;
        const minLine = Math.min(start, end);
        const maxLine = Math.max(start, end);
        for (let ln = minLine; ln <= maxLine; ln++) {
          const key = `${tripleId}-${slide_id}-${ln}`;
          if (seen.has(key)) continue;
          seen.add(key);
          rows.push({ edge_id: tripleId, slide_id, highlight_line: ln });
        }
      });
      return rows;
    }
    allSemanticData.forEach((row: any) => {
      const edge_id = getRowTripleId(row, row?.originalSlideIndex ?? row?.slideIndex ?? 0, row?.localIndex ?? 0);
      const slide_id = typeof row?.originalSlideIndex === 'number'
        ? row.originalSlideIndex
        : (typeof row?.slideIndex === 'number' ? row.slideIndex : 0);
      const ranges = getRowHighlightRanges(row);
      ranges.forEach((rg: any) => {
        const start = Math.min(rg.start, rg.end);
        const end = Math.max(rg.start, rg.end);
        for (let ln = start; ln <= end; ln++) {
          const key = `${edge_id}-${slide_id}-${ln}`;
          if (seen.has(key)) continue;
          seen.add(key);
          rows.push({ edge_id, slide_id, highlight_line: ln });
        }
      });
    });
    return rows;
  }, [allSemanticData, isPeerMetaCognitionMode, metaInferenceAttributesByTriple]);

  const metaInferenceNotesByTriple = useMemo(() => {
    const map = new Map<string, { goal: string; means: string; reason: string }>();
    metaInferenceRows.forEach((record: PeerTripleRecord) => {
      map.set(record.tripleId, {
        goal: record.metaCognition1 || '',
        means: record.metaCognition2 || '',
        reason: record.metaCognition3 || ''
      });
    });
    pendingMetaInferenceNotes.forEach((note, tripleId) => {
      map.set(tripleId, { ...note });
    });
    return map;
  }, [metaInferenceRows, pendingMetaInferenceNotes]);

  const normalizedEdgeMetacognition = useMemo(() => {
    if (isPeerMetaCognitionMode) {
      const rows: Array<{ edge_id: string; meta_text: string; meta1: string; meta2: string; meta3: string }> = [];
      const seen = new Set<string>();
      metaInferenceRows.forEach((record: PeerTripleRecord) => {
        if (!record?.tripleId || seen.has(record.tripleId)) return;
        seen.add(record.tripleId);
        const metaText = metaInferenceMetaByTriple?.get
          ? (metaInferenceMetaByTriple.get(record.tripleId) ?? record.metaCognition ?? '')
          : (record.metaCognition || '');
        const resolvedNote = metaInferenceNotesByTriple.get(record.tripleId) || { goal: '', means: '', reason: '' };
        rows.push({
          edge_id: record.tripleId,
          meta_text: normalizeSingleMetaAreaValue(metaText),
          meta1: resolvedNote.goal || '',
          meta2: resolvedNote.means || '',
          meta3: resolvedNote.reason || ''
        });
      });
      return rows;
    }
    return allSemanticData.map((row: any) => {
      const edge_id = getRowTripleId(row, row?.originalSlideIndex ?? row?.slideIndex ?? 0, row?.localIndex ?? 0);
      return {
        edge_id,
        meta_text: normalizeSingleMetaAreaValue(row?.metacognition || ''),
        meta1: getMetaNotesText(row, 'goal'),
        meta2: getMetaNotesText(row, 'means'),
        meta3: getMetaNotesText(row, 'reason')
      };
    });
  }, [allSemanticData, getMetaNotesText, isPeerMetaCognitionMode, metaInferenceRows, metaInferenceMetaByTriple, metaInferenceNotesByTriple]);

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

  const updateTextContentForRow = useCallback((row: any, slideIndex: any) => (
    updateRowTextContent(row, slideIndex, slides, markdown)
  ), [slides, markdown]);

  // selectedSemanticRows が変化したら、対応する markdown の行インデックス集合を再計算して渡す
  useEffect(() => {
    if (typeof setSemanticHighlightedLines !== 'function') return;
    try {
      if (!selectedSemanticRows || selectedSemanticRows.length === 0) {
        setSemanticHighlightedLines([]);
        if (typeof setInferenceHighlightedLines === 'function') {
          setInferenceHighlightedLines([]);
        }
        return;
      }
      const baseIndicesSet = new Set<number>();
      const inferenceIndicesSet = new Set<number>();
      const useIncomingInference = Boolean(
        isPeerInferenceResultDisplayMode && incomingPeerInferenceAttributesByTriple instanceof Map
      );
      selectedSemanticRows.forEach((globalIdx: number) => {
        const r = allSemanticData[globalIdx];
        if (!r) return;
        const useInference = isPeerInferenceContext && metaInferenceAttributesByTriple instanceof Map;
        const showDualHighlights = Boolean(useInference && isViewingPeerMetaKnowledge);
        if (useIncomingInference) {
          const tripleId = getRowTripleId(r, r.originalSlideIndex ?? r.slideIndex ?? 0, r.localIndex ?? 0);
          const attrs = incomingPeerInferenceAttributesByTriple.get(tripleId);
          if (attrs && typeof attrs.startLine === 'number' && typeof attrs.endLine === 'number') {
            const startLine = Math.min(attrs.startLine, attrs.endLine);
            const endLine = Math.max(attrs.startLine, attrs.endLine);
            for (let ln = startLine; ln <= endLine; ln++) {
              inferenceIndicesSet.add(ln - 1);
            }
          }
          const ranges = getRowHighlightRanges(r);
          ranges.forEach((rg: any) => {
            for (let ln = Math.min(rg.start, rg.end); ln <= Math.max(rg.start, rg.end); ln++) {
              baseIndicesSet.add(ln - 1);
            }
          });
          return;
        }
        if (useInference) {
          const tripleId = getRowTripleId(r, r.originalSlideIndex ?? r.slideIndex ?? 0, r.localIndex ?? 0);
          const attrs = metaInferenceAttributesByTriple.get(tripleId);
          if (attrs && typeof attrs.startLine === 'number' && typeof attrs.endLine === 'number') {
            const startLine = Math.min(attrs.startLine, attrs.endLine);
            const endLine = Math.max(attrs.startLine, attrs.endLine);
            for (let ln = startLine; ln <= endLine; ln++) {
              inferenceIndicesSet.add(ln - 1);
            }
          }
          if (showDualHighlights) {
            const ranges = getRowHighlightRanges(r);
            ranges.forEach((rg: any) => {
              for (let ln = Math.min(rg.start, rg.end); ln <= Math.max(rg.start, rg.end); ln++) {
                baseIndicesSet.add(ln - 1);
              }
            });
          }
          return;
        }
        const ranges = getRowHighlightRanges(r);
        ranges.forEach((rg: any) => {
          for (let ln = Math.min(rg.start, rg.end); ln <= Math.max(rg.start, rg.end); ln++) {
            baseIndicesSet.add(ln - 1);
          }
        });
      });
      setSemanticHighlightedLines(Array.from(baseIndicesSet));
      if (typeof setInferenceHighlightedLines === 'function') {
        setInferenceHighlightedLines(Array.from(inferenceIndicesSet));
      }
    } catch (err) {
      // ignore
    }
  }, [
    selectedSemanticRows,
    allSemanticData,
    setSemanticHighlightedLines,
    setInferenceHighlightedLines,
    isPeerInferenceContext,
    metaInferenceAttributesByTriple,
    isViewingPeerMetaKnowledge,
    incomingPeerInferenceAttributesByTriple,
    isPeerInferenceResultDisplayMode
  ]);

  const startEditing = useCallback((globalIndex: any, field: any) => {
    if (readOnly) return;
    const row = allSemanticData[globalIndex];
    if (!row) return;
    
    // void 0 && console.log('[UnifiedSemanticEditor] startEditing called, field:', field, 'globalIndex:', globalIndex);
    setEditingCell({ 
      globalIndex, 
      field, 
      slideIndex: row.slideIndex, 
      localIndex: row.localIndex,
      originalSlideIndex: row.originalSlideIndex 
    });
    
    let initialValue = '';
    if (field === 'highlightLines') {
      const lines = Array.isArray(row.highlightLines)
        ? row.highlightLines
        : buildHighlightLinesFromRanges(Array.isArray(row.lineRanges) ? row.lineRanges : []);
      initialValue = lines.join(', ');
    } else {
      initialValue = row[field] || '';
    }
    setTempValue(initialValue);
  }, [allSemanticData, readOnly]);

  const finishEditing = useCallback(() => {
    if (readOnly) return;
    // void 0 && console.log('[UnifiedSemanticEditor] finishEditing called, editingCell:', editingCell);
    if (!editingCell) return;
    
    const { slideIndex, localIndex, field, originalSlideIndex } = editingCell;
    const currentSlideData = semanticData[originalSlideIndex] || [];
    
    const updatedRow = {
      ...currentSlideData[localIndex],
      [field]: tempValue
    };
    if (field === 'highlightLines') {
      const normalizedLines = tempValue
        .split(',')
        .map((value) => parseInt(value.trim(), 10))
        .filter((value) => Number.isFinite(value) && value > 0);
      const deduped = Array.from(new Set(normalizedLines)).sort((a, b) => a - b);
      updatedRow.highlightLines = deduped;
      updatedRow.lineRanges = buildLineRangesFromLines(deduped);
      updatedRow.lastKnownPosition = deduped.length > 0 ? deduped[0] : updatedRow.lastKnownPosition;
    }

    const newSlideData = [...currentSlideData];
    newSlideData[localIndex] = updateTextContentForRow(updatedRow, originalSlideIndex);
    // DEBUG: log the updated row before sending to parent
    try {
      void 0 && console.debug('[UnifiedSemanticEditor.finishEditing] originalSlideIndex=', originalSlideIndex, 'localIndex=', localIndex, 'updatedRow=', JSON.parse(JSON.stringify(updatedRow)));
      void 0 && console.debug('[UnifiedSemanticEditor.finishEditing] newSlideData=', JSON.parse(JSON.stringify(newSlideData)));
    } catch (e) {
      void 0 && console.debug('[UnifiedSemanticEditor.finishEditing] updatedRow=', updatedRow);
      void 0 && console.debug('[UnifiedSemanticEditor.finishEditing] newSlideData=', newSlideData);
    }

    onSemanticChange(originalSlideIndex, newSlideData);
    setEditingCell(null);
    setTempValue('');
  }, [editingCell, tempValue, semanticData, onSemanticChange, updateTextContentForRow, readOnly]);

  const addRow = useCallback((slideIndex: any) => {
    if (readOnly) return;
    try {
      void 0 && console.log('addRow called with slideIndex:', slideIndex);
      const slideStartLine = calculateSlideStartLine(slideIndex, markdown);
      const highlightLines = [slideStartLine + 1];
        const newRow = {
          id: Date.now() + Math.random(),
          tripleId: generateTripleId(),
          subject: '',
          predicate: '',
          object: '',
          metacognition: '',
          visibility: '',
          highlightLines,
          lineRanges: buildLineRangesFromLines(highlightLines),
          textContent: '',
          lastKnownPosition: slideStartLine + 1
      };
      const currentSlideData = semanticData[slideIndex] || [];
      // void 0 && console.log('currentSlideData:', currentSlideData);
      onSemanticChange(slideIndex, [...currentSlideData, newRow]);
    } catch (e) {
      const err = e as any;
      console.error('addRow error:', err);
      alert('addRow error: ' + (err && err.message ? err.message : String(err)));
    }
  }, [markdown, semanticData, onSemanticChange, readOnly]);

  // --- renderCell: セル描画 ---
  const renderCell = useCallback((globalIndex: any, field: any, value: any, row: any) => {
    if (readOnly) {
      return (
        <div className="p-1 text-xs break-words">
          {value != null ? String(value) : ''}
        </div>
      );
    }
    const isEditing = editingCell?.globalIndex === globalIndex && editingCell?.field === field;
    if (isEditing) {
      const unifiedHeight = '24px';
      const unifiedLineHeight = '16px';
      if (field === 'highlightLines') {
        const handleBlur = () => finishEditing();
        const handleKeyDown = (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            finishEditing();
          }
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
            placeholder="例: 1, 3, 5"
          />
        );
      }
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
                例{idx + 1}
              </option>
            ))}
          </select>
        );
      }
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
      const handleBlur = (e: React.FocusEvent) => {
        const relatedTarget = e.relatedTarget as HTMLElement;
        if (relatedTarget && (
          relatedTarget.classList.contains('vis-network') ||
          relatedTarget.closest('.vis-network') ||
          relatedTarget.closest('.network-visualization')
        )) {
          const currentTarget = e.currentTarget as HTMLElement;
          setTimeout(() => {
            currentTarget?.focus();
          }, 0);
          return;
        }
        finishEditing();
      };
      const handleKeyDown = (e) => {
        if (e.key === 'Enter' && field !== 'subject' && field !== 'predicate' && field !== 'object') {
          e.preventDefault();
          finishEditing();
        }
      };

      if (field === 'subject' || field === 'predicate' || field === 'object') {
        return (
          <textarea
            value={tempValue}
            onChange={(e) => setTempValue(e.target.value)}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            autoFocus
            className="border border-gray-300 rounded px-1 py-0.5 bg-white text-sm whitespace-pre-wrap break-words"
            style={{ fontSize: '12px', minWidth: 0, width: '100%', boxSizing: 'border-box', resize: 'none', overflow: 'hidden' }}
            rows={1}
            ref={(el) => {
              if (!el) return;
              el.style.height = 'auto';
              el.style.height = `${el.scrollHeight}px`;
            }}
            onInput={(e: any) => {
              const el = e.currentTarget as HTMLTextAreaElement;
              el.style.height = 'auto';
              el.style.height = `${el.scrollHeight}px`;
            }}
          />
        );
      }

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
      case 'highlightLines': {
        const lines = Array.isArray(row.highlightLines)
          ? row.highlightLines
          : buildHighlightLinesFromRanges(Array.isArray(row.lineRanges) ? row.lineRanges : []);
        const displayValue = lines.join(', ');
        return (
          <div
            className={commonClasses}
            style={commonStyle}
            onClick={() => startEditing(globalIndex, field)}
            title={displayValue}
          >
            {displayValue}
          </div>
        );
      }
      case 'tripleId': {
        const tripleValue = typeof value === 'string' ? value : '';
        const handleCopy = async (e: React.MouseEvent) => {
          e.stopPropagation();
          if (typeof navigator !== 'undefined' && navigator.clipboard && tripleValue) {
            try {
              await navigator.clipboard.writeText(tripleValue);
            } catch (err) {
              console.warn('Failed to copy tripleId', err);
            }
          }
        };
        return (
          <div
            className={`${commonClasses} flex items-center gap-1`}
            style={{ ...commonStyle, justifyContent: 'space-between' }}
            title={tripleValue || 'トリプルID未割当'}
          >
            <span className="truncate">{tripleValue || '未割当'}</span>
            {tripleValue && (
              <button
                type="button"
                className="text-xs text-blue-600 hover:text-blue-800"
                onClick={handleCopy}
                title="コピー"
              >
                コピー
              </button>
            )}
          </div>
        );
      }
      case 'subject':
      case 'predicate':
      case 'object':
        return (
          <div
            className={commonClasses}
            style={{
              ...commonStyle,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap'
            }}
            title={value || ''}
            onClick={() => startEditing(globalIndex, field)}
          >
            {value}
          </div>
        );
      case 'slide':
        return (
          <div className={commonClasses} style={commonStyle} onClick={() => startEditing(globalIndex, field)}>{value}</div>
        );
      case 'metacognition': {
        // クリックで編集モードに入る（領域番号選択UIに切り替わる）
        const areaNums = getRowMetaAreaIndices(row);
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
                  <span key={i} style={{ display: 'inline-block', marginRight: 2, padding: '1px 6px', borderRadius: 4, background: '#e5e7eb', color: '#222', fontSize: '12px', lineHeight: unifiedLineHeight }}>例{v}</span>
                ))
              : '不使用'}
          </div>
        );
      }
      case 'metaGoal':
      case 'metaMeans':
      case 'metaReason': {
        const fieldKey = field === 'metaGoal' ? 'goal' : field === 'metaMeans' ? 'means' : 'reason';
        const shouldShowCombinedList = isMetaCognitionActivityMode && !hidePeerMetaColumns;
        // メタ認知的推察活動モードの場合は両方のデータをリスト表示
        const text = shouldShowCombinedList
          ? getCombinedMetaNotesText(row, fieldKey)
          : getMetaNotesText(row, fieldKey);
        
        // リスト表示用のレンダリング
        if (shouldShowCombinedList && text) {
          const lines = text.split('\n');
          return (
            <div
              className={commonClasses}
              style={{
                ...commonStyle,
                whiteSpace: 'pre-wrap',
                overflow: 'hidden',
                fontSize: '11px'
              }}
              title={text || ''}
            >
              {lines.map((line, i) => (
                <div key={i} style={{ 
                  marginBottom: i < lines.length - 1 ? '2px' : 0,
                  color: line.startsWith('他者:') ? '#6366f1' : line.startsWith('自分:') ? '#059669' : '#374151'
                }}>
                  {line}
                </div>
              ))}
              {!text && '—'}
            </div>
          );
        }
        
        return (
          <div
            className={commonClasses}
            style={{
              ...commonStyle,
              whiteSpace: 'pre-wrap',
              overflow: 'hidden'
            }}
            title={text || ''}
          >
            {text || '—'}
          </div>
        );
      }
      case 'subjectPos': {
        const pos = nodePositions?.[row.subject];
        const posText = pos ? `(${Math.round(pos.x)}, ${Math.round(pos.y)})` : '—';
        return (
          <div
            className={commonClasses}
            style={{
              ...commonStyle,
              fontSize: '10px',
              color: '#6b7280'
            }}
            title={pos ? `X: ${pos.x.toFixed(1)}, Y: ${pos.y.toFixed(1)}` : '位置未設定'}
          >
            {posText}
          </div>
        );
      }
      case 'objectPos': {
        const pos = nodePositions?.[row.object];
        const posText = pos ? `(${Math.round(pos.x)}, ${Math.round(pos.y)})` : '—';
        return (
          <div
            className={commonClasses}
            style={{
              ...commonStyle,
              fontSize: '10px',
              color: '#6b7280'
            }}
            title={pos ? `X: ${pos.x.toFixed(1)}, Y: ${pos.y.toFixed(1)}` : '位置未設定'}
          >
            {posText}
          </div>
        );
      }
      case 'visibility': {
        if (hidePeerMetaColumns) {
          return (
            <div
              className={commonClasses}
              style={{
                ...commonStyle,
                textAlign: 'center'
              }}
            >
              —
            </div>
          );
        }
        const visibility = getDisplayVisibility(row);
        let displayText = '—';
        let bgColor = '';
        let textColor = '#374151';
        if (visibility === 'explicit' || visibility === '明示') {
          displayText = '明示';
          bgColor = '#86efac'; // green
          textColor = '#166534';
        } else if (visibility === 'implicit' || visibility === '暗黙') {
          displayText = '暗黙';
          bgColor = '#7dd3fc'; // cyan
          textColor = '#0c4a6e';
        }
        return (
          <div
            className={commonClasses}
            style={{
              ...commonStyle,
              backgroundColor: bgColor,
              color: textColor,
              fontWeight: visibility ? 500 : 400,
              textAlign: 'center'
            }}
            title={visibility === 'explicit' ? '明示的（緑色エッジ）' : visibility === 'implicit' ? '暗黙的（水色エッジ）' : '未設定'}
          >
            {displayText}
          </div>
        );
      }
      default:
        return (
          <div className={commonClasses} style={commonStyle} onClick={() => startEditing(globalIndex, field)}>{value}</div>
        );
    }
  }, [
    editingCell,
    tempValue,
    allSemanticData,
    metaCognitionAreaCount,
    setHighlightedMetaAreas,
    finishEditing,
    onSemanticChange,
    updateTextContentForRow,
    getRowMetaAreaIndices,
    getMetaNotesText,
    isMetaCognitionActivityMode,
    getCombinedMetaNotesText,
    nodePositions,
    hidePeerMetaColumns,
    getDisplayVisibility,
    readOnly
  ]);

  const getRowBgColor = useCallback((row: any, globalIndex: any, isSelected: any, isHovered: any) => {
    // 右クリック時の強調表示が最優先
    if (highlightedSemanticRows && highlightedSemanticRows.includes(globalIndex)) {
      return 'bg-yellow-200';
    }
    if (isSelected) return styles.semantic.selected;
    if (isHovered) return styles.semantic.hovered;
    const visibility = getDisplayVisibility(row);
    if (visibility === 'implicit') return styles.semantic.implicit;
    if (visibility === 'explicit') return styles.semantic.explicit;
    return '';
  }, [highlightedSemanticRows, getDisplayVisibility]);

  const isTableVisible = showTable ?? true;
  const tableViewLabels: Record<SemanticTableViewMode, string> = {
    curriculum: 'セマンティクス一覧',
    meta: 'メタ認知的推察一覧',
    nodes: 'nodes',
    edges: 'edges',
    edge_positions: 'edge_positions',
    edge_metacognition: 'edge_metacognition',
    peer_edge_links: 'peer_edge_links',
    peer_edge_metacognition: 'peer_edge_metacognition',
    markdown: 'markdown'
  };
  const tableViewLabel = tableViewLabels[tableView] || 'セマンティクス一覧';
  const tableViewOptions: Array<{ key: SemanticTableViewMode; label: string }> = [
    { key: 'curriculum', label: 'セマンティクス' },
    { key: 'meta', label: 'メタ認知推察' },
    { key: 'nodes', label: 'nodes' },
    { key: 'edges', label: 'edges' },
    { key: 'edge_positions', label: 'edge_positions' },
    { key: 'edge_metacognition', label: 'edge_metacognition' },
    { key: 'peer_edge_links', label: 'peer_edge_links' },
    { key: 'peer_edge_metacognition', label: 'peer_edge_metacognition' },
    { key: 'markdown', label: 'markdown' }
  ];

  const peerEdgeLinks = useMemo(() => {
    const rows: Array<{ own_username: string; peer_username: string; edge_id: string; highlight_line: number | null; visibility: string }> = [];
    
    // 他者のエッジテーブルから直接レコードを生成（エッジ単位）
    if (isPeerMetaCognitionMode && peerMetaCognitionUser && Array.isArray(peerTableEdges)) {
      const seen = new Set<string>();
      peerTableEdges.forEach((edge) => {
        if (!edge?.edge_id) return;
        const key = `${userId}-${peerMetaCognitionUser}-${edge.edge_id}`;
        if (seen.has(key)) return;
        seen.add(key);

        // metaInferenceRowsから対応するレコードを探す
        const matchingRecord = metaInferenceRows.find((r) => r.tripleId === edge.edge_id);
        const attrs = metaInferenceAttributesByTriple?.get
          ? metaInferenceAttributesByTriple.get(edge.edge_id) || {}
          : {};
        const hasUserEdit = Boolean(
          matchingRecord?.createdAt ||
          matchingRecord?.updatedAt ||
          matchingRecord?.visibility ||
          pendingMetaInferenceNotes.has(edge.edge_id) ||
          (typeof attrs.startLine === 'number' && attrs.startLine > 0) ||
          (typeof attrs.visibility === 'string' && attrs.visibility.trim() !== '')
        );

        const startLine = hasUserEdit && typeof attrs.startLine === 'number' && attrs.startLine > 0 
          ? attrs.startLine 
          : (hasUserEdit && matchingRecord && typeof matchingRecord.startLine === 'number' && matchingRecord.startLine > 0 
            ? matchingRecord.startLine 
            : null);
        const visibility = hasUserEdit && typeof attrs.visibility === 'string' && attrs.visibility.trim() !== ''
          ? attrs.visibility
          : (hasUserEdit && matchingRecord?.visibility ? matchingRecord.visibility : '');

        rows.push({
          own_username: userId || '',
          peer_username: peerMetaCognitionUser,
          edge_id: edge.edge_id,
          highlight_line: startLine,
          visibility
        });
      });
      return rows;
    }

    // フォールバック: metaInferenceRowsから生成
    const seen = new Set<string>();
    metaInferenceRows.forEach((record: PeerTripleRecord) => {
      if (!record?.tripleId) return;
      const key = `${record.ownUsername}-${record.peerUsername}-${record.tripleId}`;
      if (seen.has(key)) return;
      seen.add(key);

      const attrs = metaInferenceAttributesByTriple?.get
        ? metaInferenceAttributesByTriple.get(record.tripleId) || {}
        : {};
      const hasUserEdit = Boolean(
        record.createdAt ||
        record.updatedAt ||
        record.visibility ||
        pendingMetaInferenceNotes.has(record.tripleId) ||
        (typeof attrs.startLine === 'number' && attrs.startLine > 0) ||
        (typeof attrs.visibility === 'string' && attrs.visibility.trim() !== '')
      );

      const startLine = hasUserEdit && typeof attrs.startLine === 'number' && attrs.startLine > 0 ? attrs.startLine : (hasUserEdit && typeof record.startLine === 'number' && record.startLine > 0 ? record.startLine : null);
      const visibility = hasUserEdit && typeof attrs.visibility === 'string' && attrs.visibility.trim() !== ''
        ? attrs.visibility
        : (hasUserEdit && record.visibility ? record.visibility : '');

      rows.push({
        own_username: record.ownUsername,
        peer_username: record.peerUsername,
        edge_id: record.tripleId,
        highlight_line: startLine,
        visibility
      });
    });
    return rows;
  }, [isPeerMetaCognitionMode, peerMetaCognitionUser, peerTableEdges, userId, metaInferenceRows, metaInferenceAttributesByTriple, pendingMetaInferenceNotes]);

  const peerEdgeMetacognition = useMemo(() => {
    const rows: Array<{ own_username: string; peer_username: string; edge_id: string; meta_text: string; meta1: string; meta2: string; meta3: string }> = [];
    const seen = new Set<string>();
    metaInferenceRows.forEach((record: PeerTripleRecord) => {
      if (!record?.tripleId) return;
      const key = `${record.ownUsername}-${record.peerUsername}-${record.tripleId}`;
      if (seen.has(key)) return;
      seen.add(key);

      // ユーザーが編集したメタ認知情報を取得（編集がなければ空）
      const metaText = metaInferenceMetaByTriple?.get
        ? (metaInferenceMetaByTriple.get(record.tripleId) ?? '')
        : '';
      const resolvedNote = isPeerInferenceResultDisplayMode
        ? { goal: record.metaCognition1 || '', means: record.metaCognition2 || '', reason: record.metaCognition3 || '' }
        : (metaInferenceNotesByTriple.get(record.tripleId) || { goal: '', means: '', reason: '' });

      // すべてのエッジに対してレコードを生成（メタ認知情報は編集されるまで空）
      rows.push({
        own_username: record.ownUsername,
        peer_username: record.peerUsername,
        edge_id: record.tripleId,
        meta_text: metaText,
        meta1: resolvedNote.goal,
        meta2: resolvedNote.means,
        meta3: resolvedNote.reason
      });
    });
    return rows;
  }, [metaInferenceRows, metaInferenceMetaByTriple, metaInferenceNotesByTriple, isPeerInferenceResultDisplayMode]);

  const tableViewButtons = typeof onTableViewToggle === 'function' ? (
    <div className="flex flex-wrap gap-2">
      {tableViewOptions.map(({ key, label }) => {
        const isActiveView = tableView === key;
        const isPressed = isActiveView && isTableVisible;
        return (
          <button
            type="button"
            key={key}
            onClick={() => onTableViewToggle(key)}
            className={`text-sm px-3 py-1 border rounded transition-colors ${isPressed ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-100'}`}
            aria-pressed={isPressed}
          >
            {label}
          </button>
        );
      })}
    </div>
  ) : null;

  const metaInferenceNotice = (() => {
    if (isPeerInferenceResultDisplayMode) {
      if (!peerInferenceAuthorFilter) {
        return '推察結果を表示するユーザーを選択してください。';
      }
      if (!metaInferenceRows || metaInferenceRows.length === 0) {
        return '表示できるメタ認知的推察データがありません。';
      }
      return null;
    }
    if (!isMetaCognitionActivityMode) {
      return 'メタ認知的推察活動をオンにすると推察結果が表示されます。';
    }
    if (!comparisonActivityUser) {
      return '比較対象のユーザーを選択してください。';
    }
    if (!metaInferenceRows || metaInferenceRows.length === 0) {
      return '表示できるメタ認知的推察データがありません。';
    }
    return null;
  })();

  const addRowColSpan = 2 + semanticColumns.length + 1;


  return (
    <div 
      className="h-full flex flex-col"
      onContextMenu={(e) => e.preventDefault()}
    >
      {isTableVisible ? (
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <h3 className="text-lg font-semibold mr-auto">{tableViewLabel}</h3>
          <div className="flex items-center gap-2">
            {tableViewButtons}
          </div>
        </div>
      ) : (
        tableViewButtons && (
          <div className="flex justify-end mb-4">
            {tableViewButtons}
          </div>
        )
      )}

      {isTableVisible && tableView === 'curriculum' && (
        <div className="overflow-auto border border-gray-300 rounded" ref={tableRef} style={{ flex: '0 0 45%', minHeight: 0 }}>
        <table className="w-full text-sm" style={{ tableLayout: 'fixed' }}>
          <thead className="bg-gray-100 sticky top-0">
            <tr>
              <th className="border border-gray-300 p-2 text-center" style={{ width: `${columnWidths.select}px` }}>
                選択
              </th>
              <th className="border border-gray-300 p-2 text-center" style={{ width: `${columnWidths.slide}px` }}>
                スライド
              </th>
              {semanticColumns.map(key => (
                <th key={key} className="border border-gray-300 p-2 text-center relative" style={{ width: `${columnWidths[key]}px` }}>
                  {key === 'highlightLines' ? 'ハイライト行' :
                   key === 'tripleId' ? 'トリプルID' :
                   key === 'subject' ? '主語' :
                   key === 'subjectPos' ? '主語位置' :
                   key === 'predicate' ? '述語' :
                   key === 'object' ? '目的語' :
                   key === 'objectPos' ? '目的語位置' :
                   key === 'visibility' ? '顕在性' :
                   key === 'metacognition' ? 'メタ認知知識' :
                   key === 'metaGoal' ? 'メタ認知知識①' :
                   key === 'metaMeans' ? 'メタ認知知識②' :
                   key === 'metaReason' ? 'メタ認知知識③' :
                   key}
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
                  onDragOver={handleRowDragOver(row)}
                  onDrop={handleRowDrop(row)}
                  style={{ outline: dragOverRow === row.globalIndex ? '2px dashed #93c5fd' : undefined }}
                >
                  <td className="border border-gray-300 p-2 text-center">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onClick={(e) => { e.stopPropagation(); }}
                      onChange={() => {
                        if (isSelected) {
                          // currently selected -> unselect
                          setSelectedSemanticRows((prev: number[] = []) => prev.filter(i => i !== row.globalIndex));
                          setSelectedSemanticRow((prev) => (prev === row.globalIndex ? null : prev));
                          setHighlightedMetaAreas([]);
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
                          
                          // 右クリックメニューが存在する場合、この行と右クリック位置を対応付け
                          if (slideContentContextMenu) {
                            const { originalSlideIndex, localIndex } = row;
                            const currentSlideData = effectiveSemanticData[originalSlideIndex] || [];
                            const targetRow = currentSlideData[localIndex];
                            if (targetRow) {
                              const lineRangesToApply: Array<{ start: number; end: number }> = [];
                              const highlightLinesToApply: number[] = [];
                              if (Array.isArray(slideContentContextMenu.globalLineIndices) && slideContentContextMenu.globalLineIndices.length > 0) {
                                slideContentContextMenu.globalLineIndices.forEach((ln: number) => {
                                  if (typeof ln !== 'number') return;
                                  lineRangesToApply.push({ start: ln, end: ln });
                                  highlightLinesToApply.push(ln);
                                });
                              } else if (slideContentContextMenu.globalLineIdx !== undefined) {
                                lineRangesToApply.push({ start: slideContentContextMenu.globalLineIdx, end: slideContentContextMenu.globalLineIdx });
                                highlightLinesToApply.push(slideContentContextMenu.globalLineIdx);
                              }

                              if (isPeerInferenceContext && typeof onPersistMetaInferenceVisibility === 'function') {
                                const tripleId = getRowTripleId(targetRow, originalSlideIndex, localIndex);
                                try {
                                  onPersistMetaInferenceVisibility('explicit', {
                                    slideIndex: originalSlideIndex,
                                    rowIndex: localIndex,
                                    lineRanges: lineRangesToApply,
                                    tripleId,
                                    lineSelectionSlideIndex: typeof slideContentContextMenu.lineSelectionSlideIndex === 'number'
                                      ? slideContentContextMenu.lineSelectionSlideIndex
                                      : undefined
                                  });
                                } catch (error) {
                                  console.warn('[UnifiedSemanticEditor] Failed to persist inference visibility from slide context', error);
                                }
                              } else {
                                if (lineRangesToApply.length > 0) {
                                  const normalizedLines = Array.from(new Set(highlightLinesToApply))
                                    .filter((ln) => typeof ln === 'number' && ln > 0)
                                    .sort((a, b) => a - b);
                                  targetRow.highlightLines = normalizedLines;
                                  targetRow.lineRanges = normalizedLines.map((ln) => ({ start: ln, end: ln }));
                                  targetRow.lastKnownPosition = normalizedLines.length > 0 ? normalizedLines[0] : targetRow.lastKnownPosition;
                                }
                                targetRow.visibility = 'explicit';
                                const newSlideData = [...currentSlideData];
                                newSlideData[localIndex] = targetRow;
                                if (typeof onSemanticChange === 'function') {
                                  onSemanticChange(originalSlideIndex, newSlideData);
                                }
                              }
                            }

                            if (typeof setSlideContentContextMenu === 'function') {
                              setSlideContentContextMenu(null);
                            }
                            if (typeof setHighlightedSemanticRows === 'function') {
                              setHighlightedSemanticRows([]);
                            }
                            if (typeof clearSavedSelection === 'function') {
                              clearSavedSelection();
                            }
                          }
                        }
                      }}
                      className="cursor-pointer"
                    />
                  </td>
                  <td className="border border-gray-300 p-0">
                    {renderCell(row.globalIndex, 'slide', row.slideIndex + 1, row)}
                  </td>
                  {semanticColumns.map(field => (
                    <td key={field} className="border border-gray-300 p-0">
                      {renderCell(row.globalIndex, field, row[field], row)}
                    </td>
                  ))}
                  <td className="border border-gray-300 p-2 text-center">
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => deleteRow(row.globalIndex)}
                        className="text-red-500 hover:text-red-700 text-xs"
                        title="削除"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            
            {!readOnly && (
              <tr className="bg-gray-50 hover:bg-gray-100">
                <td colSpan={addRowColSpan} className="border border-gray-300 p-2 text-center">
                  <button
                    type="button"
                    onClick={(e) => {
                      // void 0 && console.log('[UnifiedSemanticEditor] 行を追加 button clicked', e.target);
                      addRow(currentSlideIndex);
                    }}
                    className="flex items-center justify-center w-full py-1 text-blue-600 hover:text-blue-800 font-medium"
                    title="新しい行を追加"
                  >
                    <Plus size={16} className="mr-1" />
                    行を追加
                  </button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
        </div>
      )}

      {isTableVisible && tableView === 'meta' && (
        <div className="overflow-auto border border-gray-300 rounded" style={{ flex: '0 0 45%', minHeight: 0 }}>
          <table className="w-full text-sm" style={{ tableLayout: 'fixed' }}>
            <thead className="bg-gray-100 sticky top-0">
              <tr>
                <th className="border border-gray-300 p-2 text-center">自身のユーザ名</th>
                <th className="border border-gray-300 p-2 text-center">他者のユーザ名</th>
                <th className="border border-gray-300 p-2 text-center">edge_id</th>
                <th className="border border-gray-300 p-2 text-center">スライド</th>
                <th className="border border-gray-300 p-2 text-center">開始行</th>
                <th className="border border-gray-300 p-2 text-center">終了行</th>
                <th className="border border-gray-300 p-2 text-center">ハイライト行</th>
                <th className="border border-gray-300 p-2 text-center">顕在性</th>
                <th className="border border-gray-300 p-2 text-center">メタ認知知識</th>
                <th className="border border-gray-300 p-2 text-center">メタ認知知識①</th>
                <th className="border border-gray-300 p-2 text-center">メタ認知知識②</th>
                <th className="border border-gray-300 p-2 text-center">メタ認知知識③</th>
              </tr>
            </thead>
            <tbody>
              {metaInferenceNotice ? (
                <tr>
                  <td colSpan={12} className="border border-gray-300 p-4 text-center text-gray-600">
                    {metaInferenceNotice}
                  </td>
                </tr>
              ) : (
                metaInferenceRows.map((record: PeerTripleRecord, index: number) => {
                  const pendingNote = isPeerInferenceResultDisplayMode ? undefined : pendingMetaInferenceNotes.get(record.tripleId);
                  const displayGoal = pendingNote?.goal ?? record.metaCognition1 ?? '';
                  const displayMeans = pendingNote?.means ?? record.metaCognition2 ?? '';
                  const displayReason = pendingNote?.reason ?? record.metaCognition3 ?? '';
                  const formattedMetaKnowledge = (() => {
                    if (!record.metaCognition) {
                      return '';
                    }
                    const labels = String(record.metaCognition)
                      .split(',')
                      .map((value) => parseInt(value.trim(), 10))
                      .filter((num) => !Number.isNaN(num) && num > 0)
                      .map((num) => `例${num}`);
                    return labels.join(',');
                  })();
                  const attributeOverride = metaInferenceAttributesByTriple.get(record.tripleId);
                  const displaySlideIndex = typeof attributeOverride?.slideIndex === 'number'
                    ? attributeOverride.slideIndex
                    : (typeof record.slideIndex === 'number' ? record.slideIndex : undefined);
                  const displayStartLine = typeof attributeOverride?.startLine === 'number'
                    ? attributeOverride.startLine
                    : (typeof record.startLine === 'number' ? record.startLine : undefined);
                  const displayEndLine = typeof attributeOverride?.endLine === 'number'
                    ? attributeOverride.endLine
                    : (typeof record.endLine === 'number' ? record.endLine : undefined);
                  const displayVisibility = typeof attributeOverride?.visibility === 'string' && attributeOverride.visibility.trim() !== ''
                    ? attributeOverride.visibility
                    : (record.visibility || '');
                  const displayHighlightLines = (() => {
                    const lines = Array.isArray(attributeOverride?.highlightLines)
                      ? attributeOverride.highlightLines
                      : (Array.isArray((record as any)?.highlightLines) ? (record as any).highlightLines : []);
                    if (lines.length > 0) {
                      return lines
                        .filter((ln) => typeof ln === 'number' && ln > 0)
                        .sort((a, b) => a - b)
                        .join(',');
                    }
                    if (typeof displayStartLine === 'number' && typeof displayEndLine === 'number') {
                      if (displayStartLine === displayEndLine) return String(displayStartLine);
                      return `${displayStartLine}-${displayEndLine}`;
                    }
                    return '';
                  })();
                  const hasInferenceContext = Boolean(
                    displayVisibility ||
                    displayGoal ||
                    displayMeans ||
                    displayReason
                  );
                  return (
                    <tr key={`${record.tripleId}-${index}`} className="hover:bg-blue-50">
                      <td className="border border-gray-300 p-2 break-words" title={record.ownUsername}>
                        {record.ownUsername}
                      </td>
                      <td className="border border-gray-300 p-2 break-words" title={record.peerUsername}>
                        {record.peerUsername}
                      </td>
                      <td className="border border-gray-300 p-2 break-words" title={record.tripleId}>
                        {record.tripleId}
                      </td>
                      <td className="border border-gray-300 p-2 text-center">
                        {hasInferenceContext && typeof displaySlideIndex === 'number' ? displaySlideIndex + 1 : ''}
                      </td>
                      <td className="border border-gray-300 p-2 text-center">
                        {hasInferenceContext && (displayStartLine || displayStartLine === 0) ? displayStartLine : ''}
                      </td>
                      <td className="border border-gray-300 p-2 text-center">
                        {hasInferenceContext && (displayEndLine || displayEndLine === 0) ? displayEndLine : ''}
                      </td>
                      <td className="border border-gray-300 p-2 text-center">
                        {hasInferenceContext ? displayHighlightLines : ''}
                      </td>
                      <td className="border border-gray-300 p-2 text-center">
                        {displayVisibility === 'explicit' ? '明示' : displayVisibility === 'implicit' ? '暗黙' : ''}
                      </td>
                      <td className="border border-gray-300 p-2 break-words" title={formattedMetaKnowledge}>
                        {formattedMetaKnowledge}
                      </td>
                      <td className="border border-gray-300 p-2 break-words" title={displayGoal}>
                        {displayGoal}
                      </td>
                      <td className="border border-gray-300 p-2 break-words" title={displayMeans}>
                        {displayMeans}
                      </td>
                      <td className="border border-gray-300 p-2 break-words" title={displayReason}>
                        {displayReason}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {isTableVisible && tableView === 'nodes' && (
        <div className="overflow-auto border border-gray-300 rounded" style={{ flex: '0 0 45%', minHeight: 0 }}>
          <table className="w-full text-sm">
            <thead className="bg-gray-100 sticky top-0">
              <tr>
                <th className="border border-gray-300 p-2 text-center">node_id</th>
                <th className="border border-gray-300 p-2 text-center">label</th>
                <th className="border border-gray-300 p-2 text-center">x</th>
                <th className="border border-gray-300 p-2 text-center">y</th>
              </tr>
            </thead>
            <tbody>
              {normalizedNodes.map((node) => (
                <tr key={node.node_id} className="hover:bg-gray-50">
                  <td className="border border-gray-300 p-2">{node.node_id}</td>
                  <td className="border border-gray-300 p-2">{node.label}</td>
                  <td className="border border-gray-300 p-2 text-center">{typeof node.x === 'number' ? Math.round(node.x) : ''}</td>
                  <td className="border border-gray-300 p-2 text-center">{typeof node.y === 'number' ? Math.round(node.y) : ''}</td>
                </tr>
              ))}
              {normalizedNodes.length === 0 && (
                <tr>
                  <td className="border border-gray-300 p-4 text-center text-gray-500" colSpan={4}>
                    データがありません
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {isTableVisible && tableView === 'edges' && (
        <div className="overflow-auto border border-gray-300 rounded" style={{ flex: '0 0 45%', minHeight: 0 }}>
          <table className="w-full text-sm">
            <thead className="bg-gray-100 sticky top-0">
              <tr>
                <th className="border border-gray-300 p-2 text-center">edge_id</th>
                <th className="border border-gray-300 p-2 text-center">label</th>
                <th className="border border-gray-300 p-2 text-center">source_node_id</th>
                <th className="border border-gray-300 p-2 text-center">target_node_id</th>
                <th className="border border-gray-300 p-2 text-center">visibility</th>
              </tr>
            </thead>
            <tbody>
              {normalizedEdges.map((edge) => (
                <tr key={edge.edge_id} className="hover:bg-gray-50">
                  <td className="border border-gray-300 p-2">{edge.edge_id}</td>
                  <td className="border border-gray-300 p-2">{edge.label}</td>
                  <td className="border border-gray-300 p-2">{edge.source_node_id}</td>
                  <td className="border border-gray-300 p-2">{edge.target_node_id}</td>
                  <td className="border border-gray-300 p-2 text-center">{edge.visibility}</td>
                </tr>
              ))}
              {normalizedEdges.length === 0 && (
                <tr>
                  <td className="border border-gray-300 p-4 text-center text-gray-500" colSpan={5}>
                    データがありません
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {isTableVisible && tableView === 'edge_positions' && (
        <div className="overflow-auto border border-gray-300 rounded" style={{ flex: '0 0 45%', minHeight: 0 }}>
          <table className="w-full text-sm">
            <thead className="bg-gray-100 sticky top-0">
              <tr>
                <th className="border border-gray-300 p-2 text-center">edge_id</th>
                <th className="border border-gray-300 p-2 text-center">slide_id</th>
                <th className="border border-gray-300 p-2 text-center">highlight_line</th>
              </tr>
            </thead>
            <tbody>
              {normalizedEdgePositions.map((row) => (
                <tr key={`${row.edge_id}-${row.slide_id}-${row.highlight_line}`} className="hover:bg-gray-50">
                  <td className="border border-gray-300 p-2">{row.edge_id}</td>
                  <td className="border border-gray-300 p-2 text-center">{row.slide_id}</td>
                  <td className="border border-gray-300 p-2 text-center">{row.highlight_line}</td>
                </tr>
              ))}
              {normalizedEdgePositions.length === 0 && (
                <tr>
                  <td className="border border-gray-300 p-4 text-center text-gray-500" colSpan={3}>
                    データがありません
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {isTableVisible && tableView === 'edge_metacognition' && (
        <div className="flex gap-4" style={{ flex: '0 0 45%', minHeight: 0 }}>
          <div className="overflow-auto border border-gray-300 rounded flex-1">
            <table className="w-full text-sm">
              <thead className="bg-gray-100 sticky top-0">
                <tr>
                  <th className="border border-gray-300 p-2 text-center">edge_id</th>
                  <th className="border border-gray-300 p-2 text-center">meta_text</th>
                  <th className="border border-gray-300 p-2 text-center">meta1</th>
                  <th className="border border-gray-300 p-2 text-center">meta2</th>
                  <th className="border border-gray-300 p-2 text-center">meta3</th>
                </tr>
              </thead>
              <tbody>
                {normalizedEdgeMetacognition.map((row) => (
                  <tr key={row.edge_id} className="hover:bg-gray-50">
                    <td className="border border-gray-300 p-2">{row.edge_id}</td>
                    <td className="border border-gray-300 p-2">{row.meta_text}</td>
                    <td className="border border-gray-300 p-2">{row.meta1}</td>
                    <td className="border border-gray-300 p-2">{row.meta2}</td>
                    <td className="border border-gray-300 p-2">{row.meta3}</td>
                  </tr>
                ))}
                {normalizedEdgeMetacognition.length === 0 && (
                  <tr>
                    <td className="border border-gray-300 p-4 text-center text-gray-500" colSpan={5}>
                      データがありません
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {isTableVisible && tableView === 'peer_edge_links' && (
        <div className="overflow-auto border border-gray-300 rounded" style={{ flex: '0 0 45%', minHeight: 0 }}>
          <table className="w-full text-sm">
            <thead className="bg-gray-100 sticky top-0">
              <tr>
                <th className="border border-gray-300 p-2 text-center">own_username</th>
                <th className="border border-gray-300 p-2 text-center">peer_username</th>
                <th className="border border-gray-300 p-2 text-center">edge_id</th>
                <th className="border border-gray-300 p-2 text-center">highlight_line</th>
                <th className="border border-gray-300 p-2 text-center">visibility</th>
              </tr>
            </thead>
            <tbody>
              {peerEdgeLinks.length === 0 ? (
                <tr>
                  <td className="border border-gray-300 p-4 text-center text-gray-500" colSpan={5}>
                    データがありません
                  </td>
                </tr>
              ) : (
                peerEdgeLinks.map((row) => (
                  <tr key={`${row.own_username}-${row.peer_username}-${row.edge_id}`} className="hover:bg-gray-50">
                    <td className="border border-gray-300 p-2">{row.own_username}</td>
                    <td className="border border-gray-300 p-2">{row.peer_username}</td>
                    <td className="border border-gray-300 p-2">{row.edge_id}</td>
                    <td className="border border-gray-300 p-2 text-center">{row.highlight_line !== null ? row.highlight_line : ''}</td>
                    <td className="border border-gray-300 p-2 text-center">
                      {row.visibility === 'explicit' ? '明示' : row.visibility === 'implicit' ? '暗黙' : ''}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {isTableVisible && tableView === 'peer_edge_metacognition' && (
        <div className="overflow-auto border border-gray-300 rounded" style={{ flex: '0 0 45%', minHeight: 0 }}>
          <table className="w-full text-sm">
            <thead className="bg-gray-100 sticky top-0">
              <tr>
                <th className="border border-gray-300 p-2 text-center">own_username</th>
                <th className="border border-gray-300 p-2 text-center">peer_username</th>
                <th className="border border-gray-300 p-2 text-center">edge_id</th>
                <th className="border border-gray-300 p-2 text-center">meta_text</th>
                <th className="border border-gray-300 p-2 text-center">meta1</th>
                <th className="border border-gray-300 p-2 text-center">meta2</th>
                <th className="border border-gray-300 p-2 text-center">meta3</th>
              </tr>
            </thead>
            <tbody>
              {peerEdgeMetacognition.length === 0 ? (
                <tr>
                  <td className="border border-gray-300 p-4 text-center text-gray-500" colSpan={7}>
                    データがありません
                  </td>
                </tr>
              ) : (
                peerEdgeMetacognition.map((row) => (
                  <tr key={`${row.own_username}-${row.peer_username}-${row.edge_id}`} className="hover:bg-gray-50">
                    <td className="border border-gray-300 p-2">{row.own_username}</td>
                    <td className="border border-gray-300 p-2">{row.peer_username}</td>
                    <td className="border border-gray-300 p-2">{row.edge_id}</td>
                    <td className="border border-gray-300 p-2">{row.meta_text}</td>
                    <td className="border border-gray-300 p-2">{row.meta1}</td>
                    <td className="border border-gray-300 p-2">{row.meta2}</td>
                    <td className="border border-gray-300 p-2">{row.meta3}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {isTableVisible && tableView === 'markdown' && (
        <div className="overflow-auto border border-gray-300 rounded" style={{ flex: '0 0 45%', minHeight: 0 }}>
          <table className="w-full text-sm">
            <thead className="bg-gray-100 sticky top-0">
              <tr>
                <th className="border border-gray-300 p-2 text-center">line_number</th>
                <th className="border border-gray-300 p-2 text-center">content</th>
              </tr>
            </thead>
            <tbody>
              {normalizedDbPayload.markdownLines.map((row) => (
                <tr key={row.line_number} className="hover:bg-gray-50">
                  <td className="border border-gray-300 p-2 text-center">{row.line_number}</td>
                  <td className="border border-gray-300 p-2 break-words">{row.content}</td>
                </tr>
              ))}
              {normalizedDbPayload.markdownLines.length === 0 && (
                <tr>
                  <td className="border border-gray-300 p-4 text-center text-gray-500" colSpan={2}>
                    データがありません
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <div className="overflow-auto" style={{ flex: isTableVisible ? '1 1 0%' : '1 1 100%', minHeight: 0 }}>
        <NetworkVisualization 
          semanticData={effectiveSemanticData}
          currentSlideIndex={currentSlideIndex}
          selectedSemanticRow={selectedSemanticRow}
          editingCell={editingCell}
          setTempValue={setTempValue}
          onSemanticChange={onSemanticChange}
          slideContentContextMenu={slideContentContextMenu}
          setSlideContentContextMenu={setSlideContentContextMenu}
          setHighlightedSemanticRows={setHighlightedSemanticRows}
          setSemanticHighlightedLines={setSemanticHighlightedLines}
          setSelectedSemanticRows={setSelectedSemanticRows}
          metaCognitionContextMenu={metaCognitionContextMenu}
          metaCognitionLinkArea={metaCognitionLinkArea}
          setMetaCognitionContextMenu={setMetaCognitionContextMenu}
          setMetaCognitionLinkArea={setMetaCognitionLinkArea}
          setHighlightedMetaAreas={setHighlightedMetaAreas}
          clearSavedSelection={clearSavedSelection}
          hoveredSlideContentSelection={hoveredSlideContentSelection}
          clearHoveredSlideContentSelection={clearHoveredSlideContentSelection}
          onNodePositionsChange={onNodePositionsChange}
          standaloneNodes={effectiveStandaloneNodes}
          onStandaloneNodesChange={onStandaloneNodesChange}
          isPeerMetaCognitionMode={isPeerMetaCognitionMode}
          peerSemanticData={peerSemanticData}
          peerNetworkNodePositions={effectiveNodePositions}
          peerMetaCognitionUser={peerMetaCognitionUser}
          onNodeLabelChange={onNodeLabelChange}
          onEdgeLabelChange={onEdgeLabelChange}
          onNodeDeleted={onNodeDeleted}
          isComparisonActivityMode={isComparisonActivityMode}
          isMetaCognitionActivityMode={isMetaCognitionActivityMode}
          isViewingPeerMetaKnowledge={isViewingPeerMetaKnowledge}
          metaInferenceAttributesByTriple={metaInferenceAttributesByTriple}
          peerInferenceAttributesByTriple={incomingPeerInferenceAttributesByTriple}
          isPeerInferenceResultDisplayMode={isPeerInferenceResultDisplayMode}
          onPersistMetaInferenceVisibility={onPersistMetaInferenceVisibility}
          metaInferenceMetaByTriple={metaInferenceMetaByTriple}
          peerInferenceMetaByTriple={incomingPeerInferenceMetaByTriple}
          onPersistMetaInferenceMetacognition={onPersistMetaInferenceMetacognition}
          userId={userId}
          nodePositionsByLabel={nodePositions}
          forceNeutralEdges={isPeerComparisonJsonImportMode}
          allowEdgeLinkingInReadOnly={isPeerComparisonJsonImportMode}
          ownTableEdges={ownTableEdges}
          peerTableEdges={peerTableEdges}
          readOnly={isPeerInferenceResultDisplayMode || isViewingPeerMetaKnowledge}
        />
      </div>
    </div>
  );
};

// NetworkVisualization moved to src/components/NetworkVisualization.tsx

// ==================== スライドサムネイル一覧コンポーネント ====================
const SlideThumbnails = ({ slides, currentSlideIndex, onSlideSelect, onDragStart, onDragOver, onDrop, onContextMenu, height, highlightedHtmlByIndex }: any) => (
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
          highlightedHtml={highlightedHtmlByIndex?.[index]}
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
    if (filteredConcepts.length === 0) {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
      return;
    }

    const animate = () => {
      calculateForces();
      animationFrameRef.current = requestAnimationFrame(animate);
    };
    animationFrameRef.current = requestAnimationFrame(animate);

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
    };
  }, [filteredConcepts.length]);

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
const MetaCognitionPanel = ({ highlightedIndices, onAreaClick, onAreaContextMenu, onShowGeneralStructure, menuRequest, metaCognitionNotes, setMetaCognitionNotes, onPersistAreaNote, rowContextNotes, peerRowContextNotes, peerInferenceContext, showPeerNotes, isMetaCognitionActivityMode, activeRowContext, showPanel = true }: { highlightedIndices: number[], onAreaClick?: (index: number) => void, onAreaContextMenu?: (index: number) => void, onShowGeneralStructure?: () => void, menuRequest?: { areaIndex: number; anchor?: { x: number; y: number }; suppressHighlight?: boolean; rowContext?: { slideIndex: number; rowIndex: number }; tripleId?: string | null } | null, metaCognitionNotes: Record<number, { goal: string; means: string; reason: string }>, setMetaCognitionNotes: (updater: any) => void, onPersistAreaNote?: (areaIndex: number, field: 'goal' | 'means' | 'reason', value: string, rowContext?: { slideIndex: number; rowIndex: number }) => void, rowContextNotes?: Record<number, { goal: string; means: string; reason: string }>, peerRowContextNotes?: Record<number, { goal: string; means: string; reason: string }>, peerInferenceContext?: { notes: Record<number, { goal: string; means: string; reason: string }>; author: string | null; areaIndices: number[] }, showPeerNotes?: boolean, isMetaCognitionActivityMode?: boolean, activeRowContext?: { slideIndex: number; rowIndex: number } | null, showPanel?: boolean }) => {
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [areaMenu, setAreaMenu] = useState<{ index: number; x: number; y: number } | null>(null);
  const areas = [
    {
      title: '例1',
      content: (
        <div className="text-sm">
          <div className="mb-2 flex">
            <span className="font-semibold flex-shrink-0">①</span>
            <span className="ml-1">テキストに書かれていなくても「問題の解決方法」を読みとれるようにする</span>
          </div>
          <div className="mb-2 flex">
            <span className="font-semibold flex-shrink-0">②</span>
            <div className="ml-1">
              <div>そのために有効な手段は以下の通り</div>
              <div className="ml-2 mt-1 space-y-1">
                <div className="flex">
                  <span className="flex-shrink-0">1.</span>
                  <span className="ml-1">教材に出てきたものとは異なる「代案となる解決策」を自分で想定</span>
                </div>
                <div className="flex">
                  <span className="flex-shrink-0">2.</span>
                  <span className="ml-1">代案を含めた「メリット・デメリット」を比較</span>
                </div>
                <div className="flex">
                  <span className="flex-shrink-0">3.</span>
                  <span className="ml-1">1，2で考えたことも参考にしつつ「採用基準」を自分で考える</span>
                </div>
              </div>
            </div>
          </div>
          <div className="flex">
            <span className="font-semibold flex-shrink-0">③</span>
            <span className="ml-1">「技術開発者の視点でどの方法を採用するか決めること」を追体験して理解を深めることに繋がるため</span>
          </div>
        </div>
      )
    },
    {
      title: '例2',
      content: (
        <div className="text-sm">
          <div className="mb-2 flex">
            <span className="font-semibold flex-shrink-0">①</span>
            <span className="ml-1">テキストに書かれていなくても「問題の解決方法」を読みとれるようにする</span>
          </div>
          <div className="mb-2 flex">
            <span className="font-semibold flex-shrink-0">②</span>
            <div className="ml-1">
              <div>そのために有効な手段は以下の通り</div>
              <div className="ml-2 mt-1 space-y-1">
                <div className="flex">
                  <span className="flex-shrink-0">1.</span>
                  <span className="ml-1">「関連するステークホルダー」の観点から，その「問題の解決方法」が「満たすべき制約」を自分で想定</span>
                </div>
                <div className="flex">
                  <span className="flex-shrink-0">2.</span>
                  <span className="ml-1">「考えられる解決方法」を自分でいくつか想定</span>
                </div>
                <div className="flex">
                  <span className="flex-shrink-0">3.</span>
                  <span className="ml-1">1，2で考えたことを参考にしつつ「解決すべき問題の難しさ」を自分で考える</span>
                </div>
              </div>
            </div>
          </div>
          <div className="flex">
            <span className="font-semibold flex-shrink-0">③</span>
            <span className="ml-1">「どの方法を採用するかを意思決定する」ことを追体験して理解を深めることにつながるため</span>
          </div>
        </div>
      )
    },
    {
      title: '例3',
      content: (
        <div className="text-sm">
          <div className="mb-2 flex">
            <span className="font-semibold flex-shrink-0">①</span>
            <span className="ml-1">テキストに書かれていなくても「問題の解決方法」を読みとれるようにする</span>
          </div>
          <div className="mb-2 flex">
            <span className="font-semibold flex-shrink-0">②</span>
            <div className="ml-1">
              <div>そのために有効な手段は以下の通り</div>
              <div className="ml-2 mt-1 space-y-1">
                <div className="flex">
                  <span className="flex-shrink-0">1.</span>
                  <span className="ml-1">「自分なりの解決策」を想定</span>
                </div>
                <div className="flex">
                  <span className="flex-shrink-0">2.</span>
                  <span className="ml-1">1で考えたことを参考にしつつ「採用理由」を自分で考える</span>
                </div>
              </div>
            </div>
          </div>
          <div className="flex">
            <span className="font-semibold flex-shrink-0">③</span>
            <span className="ml-1">「どの方法を採用するかを意思決定する」ことを追体験して理解を深めることにつながるため</span>
          </div>
        </div>
      )
    },
    {
      title: '例4',
      content: (
        <div className="text-sm">
          <div className="mb-2 flex">
            <span className="font-semibold flex-shrink-0">①</span>
            <span className="ml-1">テキストに書かれていなくても「問題の解決方法」を読みとれるようにする</span>
          </div>
          <div className="mb-2 flex">
            <span className="font-semibold flex-shrink-0">②</span>
            <div className="ml-1">
              <div>そのために有効な手段は以下の通り</div>
              <div className="ml-2 mt-1 space-y-1">
                <div className="flex">
                  <span className="flex-shrink-0">1.</span>
                  <span className="ml-1">「関連するステークホルダー」の観点から，その「問題の解決方法」が「満たすべき制約」を自分で想定</span>
                </div>
                <div className="flex">
                  <span className="flex-shrink-0">2.</span>
                  <span className="ml-1">「考えうる解決方法」を自分でいくつか想定</span>
                </div>
                <div className="flex">
                  <span className="flex-shrink-0">3.</span>
                  <span className="ml-1">1，2で考えたことを参考にしつつ「解決方針」を自分で考える</span>
                </div>
              </div>
            </div>
          </div>
          <div className="flex">
            <span className="font-semibold flex-shrink-0">③</span>
            <span className="ml-1">「どの方法を採用するかを意思決定する」ことを追体験して理解を深めることにつながるため</span>
          </div>
        </div>
      )
    },
    {
      title: '例5',
      content: (
        <div className="text-sm">
          <div className="mb-2 flex">
            <span className="font-semibold flex-shrink-0">①</span>
            <span className="ml-1">テキストに書かれていなくても「新しい技術的仕組み」を読みとれるようにする</span>
          </div>
          <div className="mb-2 flex">
            <span className="font-semibold flex-shrink-0">②</span>
            <div className="ml-1">
              <div>そのために有効な手段は以下の通り</div>
              <div className="ml-2 mt-1 space-y-1">
                <div className="flex">
                  <span className="flex-shrink-0">1.</span>
                  <span className="ml-1">それが「必要になる具体的場面」を想像</span>
                </div>
                <div className="flex">
                  <span className="flex-shrink-0">2.</span>
                  <span className="ml-1">1で考えたことを参考にしつつ「必要性」を自分で想定</span>
                </div>
              </div>
            </div>
          </div>
          <div className="flex">
            <span className="font-semibold flex-shrink-0">③</span>
            <span className="ml-1">「実現すべき新しい技術的仕組みの要求仕様を考える」ことを追体験して理解を深めることにつながるため</span>
          </div>
        </div>
      )
    },
    {
      title: '例6',
      content: (
        <div className="text-sm">
          <div className="mb-2 flex">
            <span className="font-semibold flex-shrink-0">①</span>
            <span className="ml-1">テキストに書かれていなくても「技術仕様の詳細」を読みとれるようにする</span>
          </div>
          <div className="mb-2 flex">
            <span className="font-semibold flex-shrink-0">②</span>
            <div className="ml-1">
              <div>そのために有効な手段は以下の通り</div>
              <div className="ml-2 mt-1 space-y-1">
                <div className="flex">
                  <span className="flex-shrink-0">1.</span>
                  <span className="ml-1">「最終目標を達成するための副目標」を想像</span>
                </div>
                <div className="flex">
                  <span className="flex-shrink-0">2.</span>
                  <span className="ml-1">1で考えたことを参考にしつつ「役割と必要性」を自分で想定</span>
                </div>
              </div>
            </div>
          </div>
          <div className="flex">
            <span className="font-semibold flex-shrink-0">③</span>
            <span className="ml-1">「どんな要素技術を実現すべきかを整理する」ことを追体験して理解を深めることにつながるため</span>
          </div>
        </div>
      )
    },
    {
      title: '例7',
      content: (
        <div className="text-sm">
          <div className="mb-2 flex">
            <span className="font-semibold flex-shrink-0">①</span>
            <span className="ml-1">テキストに書かれていなくても「解決すべき問題」を読み取れるようにする</span>
          </div>
          <div className="mb-2 flex">
            <span className="font-semibold flex-shrink-0">②</span>
            <div className="ml-1">
              <div>そのために有効な手段は以下の通り</div>
              <div className="ml-2 mt-1 space-y-1">
                <div className="flex">
                  <span className="flex-shrink-0">1.</span>
                  <span className="ml-1">「難しさに直面する具体的場面」を自分で想定</span>
                </div>
                <div className="flex">
                  <span className="flex-shrink-0">2.</span>
                  <span className="ml-1">1で考えたことを参考にしつつ「解くべき問題そのものの理解とその問題解決の難しさ」を自分で想定</span>
                </div>
              </div>
            </div>
          </div>
          <div className="flex">
            <span className="font-semibold flex-shrink-0">③</span>
            <span className="ml-1">「問題が生じる状況における技術の運用方針を考える」ことを追体験して理解を深めることにつながるため</span>
          </div>
        </div>
      )
    }
  ];
  const [draftNotes, setDraftNotes] = useState<Record<string, Partial<{ goal: string; means: string; reason: string }>>>({});
  const activeDraftKeyPrefix = activeRowContext
    ? `${activeRowContext.slideIndex}-${activeRowContext.rowIndex}`
    : 'global';
  const getDraftKey = useCallback((idx: number) => `${activeDraftKeyPrefix}:${idx}`, [activeDraftKeyPrefix]);

  useEffect(() => {
    setDraftNotes({});
  }, [activeDraftKeyPrefix]);
  useEffect(() => {
    setSelectedIndices(highlightedIndices.filter(idx => idx >= 0 && idx < areas.length));
    if (!highlightedIndices || highlightedIndices.length === 0) {
      setAreaMenu(null);
    }
  }, [highlightedIndices]);

  // Track the current row context and tripleId to detect edge changes
  const [currentRowContext, setCurrentRowContext] = useState<{ slideIndex: number; rowIndex: number } | null>(null);
  const [currentTripleId, setCurrentTripleId] = useState<string | null>(null);

  useEffect(() => {
    if (!menuRequest || typeof menuRequest.areaIndex !== 'number') {
      return;
    }
    const idx = menuRequest.areaIndex;
    if (idx < 0 || idx >= areas.length) {
      return;
    }
    
    // Check if the row context or tripleId has changed (different edge selected)
    const newRowContext = menuRequest.rowContext || null;
    const newTripleId = menuRequest.tripleId || null;
    const contextChanged = 
      (currentRowContext?.slideIndex !== newRowContext?.slideIndex) ||
      (currentRowContext?.rowIndex !== newRowContext?.rowIndex) ||
      (currentTripleId !== newTripleId);
    
    if (contextChanged) {
      setCurrentRowContext(newRowContext);
      setCurrentTripleId(newTripleId);
      // Clear draft notes when switching to a different edge
      setDraftNotes({});
    }
    
    if (!menuRequest.suppressHighlight) {
      setSelectedIndices([idx]);
      if (onAreaClick) onAreaClick(idx);
    } else {
      setSelectedIndices([]);
    }
    if (menuRequest.anchor) {
      openAreaMenu(idx, { clientX: menuRequest.anchor.x, clientY: menuRequest.anchor.y });
    }
  }, [menuRequest]); // rowContextNotesを依存配列から削除し、入力時に位置がリセットされないようにする

  const getMenuPosition = (clientX: number, clientY: number) => {
    if (typeof window === 'undefined') {
      return { x: clientX, y: clientY };
    }
    const MENU_WIDTH = 280;
    const MENU_HEIGHT = 220;
    const MARGIN = 12;
    const maxX = Math.max(MARGIN, window.innerWidth - MENU_WIDTH - MARGIN);
    const maxY = Math.max(MARGIN, window.innerHeight - MENU_HEIGHT - MARGIN);
    const clampedX = Math.min(Math.max(clientX, MARGIN), maxX);
    const clampedY = Math.min(Math.max(clientY, MARGIN), maxY);
    return { x: clampedX, y: clampedY };
  };

  const getAreaNotes = (idx: number) => {
    const empty = { goal: '', means: '', reason: '' };
    const sourceNotes = rowContextNotes ?? metaCognitionNotes;
    const notesForArea = sourceNotes && sourceNotes[idx] ? sourceNotes[idx] : null;
    const baseNotes = notesForArea ? { ...empty, ...notesForArea } : empty;
    const draftKey = getDraftKey(idx);
    const draft = draftNotes[draftKey];
    return draft ? { ...baseNotes, ...draft } : baseNotes;
  };

  const getPeerAreaNotes = (idx: number) => {
    const empty = { goal: '', means: '', reason: '' };
    const notesForArea = peerRowContextNotes && peerRowContextNotes[idx] ? peerRowContextNotes[idx] : null;
    return notesForArea ? { ...empty, ...notesForArea } : empty;
  };

  const getPeerInferenceAreaNotes = (idx: number) => {
    if (!peerInferenceContext) {
      return null;
    }
    const notesForArea = peerInferenceContext.notes && peerInferenceContext.notes[idx]
      ? peerInferenceContext.notes[idx]
      : null;
    if (!notesForArea) {
      return null;
    }
    const empty = { goal: '', means: '', reason: '' };
    return { ...empty, ...notesForArea };
  };

  const shouldShowPeerNotes = Boolean(showPeerNotes && peerRowContextNotes);
  
  // 「比較活動」または「メタ認知的推察活動」モードで「他者のメタ認知知識の表示」がオン時に
  // 左右二分割（左=自分の緑、右=他者の青）表示にするかどうか
  const shouldShowDualPanel = shouldShowPeerNotes;

  const buildFieldLayoutClass = (includePeerNotes: boolean, includePeerInference: boolean) => {
    const base = ['space-y-1'];
    if (includePeerNotes || includePeerInference) {
      base.push('md:space-y-0', 'md:grid', includePeerNotes && includePeerInference ? 'md:grid-cols-3' : 'md:grid-cols-2', 'md:gap-3');
    }
    return base.join(' ');
  };

  const inferenceLabelBase = peerInferenceContext?.author
    ? `${peerInferenceContext.author}の推察`
    : '他者の推察';

  const commitNoteChange = useCallback((idx: number, field: 'goal' | 'means' | 'reason', value: string) => {
    const targetRowContext = menuRequest?.rowContext || activeRowContext;
    if (typeof onPersistAreaNote === 'function' && targetRowContext) {
      onPersistAreaNote(idx, field, value, targetRowContext);
      return;
    }
    setMetaCognitionNotes((prev: Record<number, { goal: string; means: string; reason: string }>) => {
      const existing = prev?.[idx] || { goal: '', means: '', reason: '' };
      if (existing[field] === value) {
        return prev;
      }
      return {
        ...prev,
        [idx]: {
          ...existing,
          [field]: value
        }
      };
    });
  }, [menuRequest, activeRowContext, onPersistAreaNote, setMetaCognitionNotes]);

  const clearDraftField = useCallback((idx: number, field: 'goal' | 'means' | 'reason') => {
    const draftKey = getDraftKey(idx);
    setDraftNotes((prev) => {
      const existing = prev[draftKey];
      if (!existing || !(field in existing)) {
        return prev;
      }
      const updatedEntry = { ...existing };
      delete updatedEntry[field];
      const nextDrafts = { ...prev };
      if (Object.keys(updatedEntry).length === 0) {
        delete nextDrafts[draftKey];
      } else {
        nextDrafts[draftKey] = updatedEntry;
      }
      return nextDrafts;
    });
  }, [getDraftKey]);

  const handleDraftNoteChange = useCallback((idx: number, field: 'goal' | 'means' | 'reason', event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const nextValue = event.target.value;
    const draftKey = getDraftKey(idx);
    const nativeEvent = event.nativeEvent as InputEvent;
    const isComposing = Boolean(nativeEvent && nativeEvent.isComposing);
    if (isComposing) {
      setDraftNotes((prev) => {
        const existing = prev[draftKey] || {};
        if (existing[field] === nextValue) {
          return prev;
        }
        return {
          ...prev,
          [draftKey]: {
            ...existing,
            [field]: nextValue
          }
        };
      });
      return;
    }
    commitNoteChange(idx, field, nextValue);
    clearDraftField(idx, field);
  }, [getDraftKey, commitNoteChange, clearDraftField]);

  const handleNoteBlur = useCallback((idx: number, field: 'goal' | 'means' | 'reason') => {
    const draftKey = getDraftKey(idx);
    const pendingValue = draftNotes[draftKey]?.[field];
    if (typeof pendingValue === 'string') {
      commitNoteChange(idx, field, pendingValue);
      clearDraftField(idx, field);
    }
  }, [draftNotes, getDraftKey, commitNoteChange, clearDraftField]);

  const openAreaMenu = (idx: number, position?: { clientX: number; clientY: number }) => {
    if (idx < 0 || idx >= areas.length) {
      setAreaMenu(null);
      return;
    }
    if (position && typeof position.clientX === 'number' && typeof position.clientY === 'number') {
      const { clientX, clientY } = position;
      setAreaMenu({ index: idx, ...getMenuPosition(clientX, clientY) });
    } else {
      setAreaMenu({ index: idx, x: 24, y: 24 });
    }
  };

  const clearSelection = () => {
    setSelectedIndices([]);
    if (onAreaClick) onAreaClick(-1);
    if (onAreaContextMenu) onAreaContextMenu(-1);
    setAreaMenu(null);
  };
  
  const handleClick = (idx: number) => {
    // 既に選択されている領域を再度クリックした場合はハイライトを解除
    if (selectedIndices.length === 1 && selectedIndices[0] === idx) {
      clearSelection();
    } else {
      setSelectedIndices([idx]);
      if (onAreaClick) onAreaClick(idx);
    }
  };
  
  const handleContextMenu = (idx: number, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation(); // 親要素への伝播を防ぐ
    
    // 既に選択されている領域を再度右クリックした場合はハイライトと記憶を解除
    if (selectedIndices.length === 1 && selectedIndices[0] === idx) {
      clearSelection();
    } else {
      setSelectedIndices([idx]); // 右クリックでもハイライト
      if (onAreaContextMenu) onAreaContextMenu(idx);
    }
  };
  
  const handlePanelClick = (e: React.MouseEvent) => {
    // パネルの背景部分（領域ボックス以外）をクリックした場合、ハイライトを解除
    if (e.target === e.currentTarget) {
      clearSelection();
    }
  };
  
  const handlePanelContextMenu = (e: React.MouseEvent) => {
    // パネルの背景部分を右クリックした場合、ハイライトと記憶を解除
    if (e.target === e.currentTarget) {
      e.preventDefault();
      clearSelection();
    }
  };
  
  const popoverDragOffset = useRef({ x: 0, y: 0 });
  const isDraggingPopover = useRef(false);

  useEffect(() => {
    const handleMouseMove = (event: MouseEvent) => {
      if (!isDraggingPopover.current) return;
      setAreaMenu(prev => {
        if (!prev) return prev;
        const { x, y } = getMenuPosition(
          event.clientX - popoverDragOffset.current.x,
          event.clientY - popoverDragOffset.current.y
        );
        return { ...prev, x, y };
      });
    };

    const handleMouseUp = () => {
      isDraggingPopover.current = false;
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, []);

  const beginPopoverDrag = (event: React.MouseEvent) => {
    if (!areaMenu) return;
    const target = event.target as HTMLElement | null;
    if (target && target.closest('button')) {
      return; // respect header buttons such as "閉じる"
    }
    event.preventDefault();
    event.stopPropagation();
    isDraggingPopover.current = true;
    popoverDragOffset.current = {
      x: event.clientX - areaMenu.x,
      y: event.clientY - areaMenu.y
    };
  };

  const popover = areaMenu && areas[areaMenu.index] ? (
    <div
      className="meta-cognition-popover fixed z-50 bg-white border border-gray-200 rounded-lg shadow-xl min-w-[280px] max-w-[360px]"
      style={{ left: areaMenu.x, top: areaMenu.y }}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div
        className="px-4 py-2 text-xs font-semibold text-gray-500 border-b border-gray-100 flex items-center justify-between"
        onMouseDown={beginPopoverDrag}
        style={{ cursor: 'move' }}
      >
        <span>メタ認知知識</span>
        <span className="text-[11px] text-gray-400">{areas[areaMenu.index].title}</span>
      </div>
      <div className="px-4 py-3 space-y-3">
        {(() => {
          const notes = getAreaNotes(areaMenu.index);
          const peerNotes = shouldShowPeerNotes ? getPeerAreaNotes(areaMenu.index) : null;
          const inferenceNotes = getPeerInferenceAreaNotes(areaMenu.index);
          const showPeerInferenceNotes = Boolean(inferenceNotes);
          
          // 左右二分割表示の場合
          if (shouldShowDualPanel && (peerNotes || inferenceNotes)) {
            return (
              <>
                {/* 左右二分割ヘッダー */}
                <div className="grid grid-cols-2 gap-3 mb-2">
                  <div className="text-center py-1 bg-green-50 border border-green-200 rounded text-xs font-semibold text-green-700">
                    自分の記録
                  </div>
                  <div className="text-center py-1 bg-blue-50 border border-blue-200 rounded text-xs font-semibold text-blue-700">
                    他者の記録（閲覧のみ）
                  </div>
                </div>
                
                {/* Goal field - 左右二分割 */}
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-gray-600 flex items-center gap-1 flex-wrap">
                    <span className="text-blue-600 text-sm font-bold">①</span>
                    <span>テキストに書かれていなくても</span>
                    <span className="text-blue-600 font-semibold">「　　　」</span>
                    <span>を読み取れるようにする</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {/* 左：自分（緑） */}
                    <div className="bg-green-50 border border-green-200 rounded-md p-2">
                      <input
                        type="text"
                        value={notes.goal}
                        onChange={(e) => handleDraftNoteChange(areaMenu.index, 'goal', e)}
                        onBlur={() => handleNoteBlur(areaMenu.index, 'goal')}
                        placeholder="例：問題の解決方法"
                        className="w-full border border-green-300 rounded px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-green-400 bg-white"
                      />
                    </div>
                    {/* 右：他者（青） */}
                    <div className="bg-blue-50 border border-blue-200 rounded-md p-2">
                      <div className="text-[12px] text-blue-800 whitespace-pre-wrap min-h-[28px]">
                        {(peerNotes?.goal || inferenceNotes?.goal)?.trim() || '未入力'}
                      </div>
                    </div>
                  </div>
                </div>
                
                {/* Means field - 左右二分割 */}
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-gray-600 flex items-center gap-2">
                    <span className="text-blue-600 text-sm font-bold">②</span>
                    <span>何を考えることで①を達成することにつながるか</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {/* 左：自分（緑） */}
                    <div className="bg-green-50 border border-green-200 rounded-md p-2">
                      <textarea
                        value={notes.means}
                        onChange={(e) => handleDraftNoteChange(areaMenu.index, 'means', e)}
                        onBlur={() => handleNoteBlur(areaMenu.index, 'means')}
                        placeholder="例：代案の比較や条件の整理"
                        className="w-full border border-green-300 rounded text-sm p-2 focus:outline-none focus:ring-2 focus:ring-green-400 bg-white"
                        rows={3}
                      />
                    </div>
                    {/* 右：他者（青） */}
                    <div className="bg-blue-50 border border-blue-200 rounded-md p-2">
                      <div className="text-[12px] text-blue-800 whitespace-pre-wrap min-h-[72px]">
                        {(peerNotes?.means || inferenceNotes?.means)?.trim() || '未入力'}
                      </div>
                    </div>
                  </div>
                </div>
                
                {/* Reason field - 左右二分割 */}
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-gray-600 flex items-center gap-2">
                    <span className="text-blue-600 text-sm font-bold">③</span>
                    <span>①を読み取るために②を考えることが有効な理由</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {/* 左：自分（緑） */}
                    <div className="bg-green-50 border border-green-200 rounded-md p-2">
                      <textarea
                        value={notes.reason}
                        onChange={(e) => handleDraftNoteChange(areaMenu.index, 'reason', e)}
                        onBlur={() => handleNoteBlur(areaMenu.index, 'reason')}
                        placeholder="例：意思決定を追体験できるため"
                        className="w-full border border-green-300 rounded text-sm p-2 focus:outline-none focus:ring-2 focus:ring-green-400 bg-white"
                        rows={2}
                      />
                    </div>
                    {/* 右：他者（青） */}
                    <div className="bg-blue-50 border border-blue-200 rounded-md p-2">
                      <div className="text-[12px] text-blue-800 whitespace-pre-wrap min-h-[48px]">
                        {(peerNotes?.reason || inferenceNotes?.reason)?.trim() || '未入力'}
                      </div>
                    </div>
                  </div>
                </div>
              </>
            );
          }
          
          // 通常表示（他者のノートがない場合）
          const fieldLayoutClass = buildFieldLayoutClass(shouldShowPeerNotes, showPeerInferenceNotes);
          return (
            <>
              {/* Goal field with inline form */}
              <div className={fieldLayoutClass}>
                <div className="text-xs font-semibold text-gray-600 flex items-center gap-1 flex-wrap">
                  <span className="text-blue-600 text-sm font-bold">①</span>
                  <span>テキストに書かれていなくても</span>
                  <input
                    type="text"
                    value={notes.goal}
                    onChange={(e) => handleDraftNoteChange(areaMenu.index, 'goal', e)}
                    onBlur={() => handleNoteBlur(areaMenu.index, 'goal')}
                    placeholder="例：問題の解決方法"
                    className="inline-flex border border-gray-300 rounded px-2 py-1 text-xs font-normal focus:outline-none focus:ring-2 focus:ring-blue-400 flex-1 min-w-[150px]"
                  />
                  <span>を読み取れるようにする</span>
                </div>
                {shouldShowPeerNotes && peerNotes && (
                  <div className="text-xs text-purple-800 bg-purple-50 border border-purple-100 rounded-md px-2 py-2">
                    <div className="flex items-center gap-1 font-semibold">
                      <span>他者の記録</span>
                      <span className="text-[10px] text-purple-500 font-normal">閲覧のみ</span>
                    </div>
                    <div className="mt-1 text-[12px] whitespace-pre-wrap min-h-[28px]">
                      {peerNotes.goal && peerNotes.goal.trim() ? peerNotes.goal : '未入力'}
                    </div>
                  </div>
                )}
                {showPeerInferenceNotes && inferenceNotes && (
                  <div className="text-xs text-indigo-900 bg-indigo-50 border border-indigo-100 rounded-md px-2 py-2">
                    <div className="flex items-center gap-1 font-semibold">
                      <span>{inferenceLabelBase}①</span>
                      <span className="text-[10px] text-indigo-500 font-normal">閲覧のみ</span>
                    </div>
                    <div className="mt-1 text-[12px] whitespace-pre-wrap min-h-[28px]">
                      {inferenceNotes.goal && inferenceNotes.goal.trim() ? inferenceNotes.goal : '未入力'}
                    </div>
                  </div>
                )}
              </div>
              
              {/* Means field */}
              <div className={fieldLayoutClass}>
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-gray-600 flex items-center gap-2">
                    <span className="text-blue-600 text-sm font-bold">②</span>
                    <span>何を考えることで①を達成することにつながるか</span>
                  </div>
                  <textarea
                    value={notes.means}
                    onChange={(e) => handleDraftNoteChange(areaMenu.index, 'means', e)}
                    onBlur={() => handleNoteBlur(areaMenu.index, 'means')}
                    placeholder="例：代案の比較や条件の整理"
                    className="w-full border border-gray-200 rounded-md text-sm p-2 focus:outline-none focus:ring-2 focus:ring-blue-400"
                    rows={3}
                  />
                </div>
                {shouldShowPeerNotes && peerNotes && (
                  <div className="text-xs text-purple-800 bg-purple-50 border border-purple-100 rounded-md px-2 py-2">
                    <div className="flex items-center gap-1 font-semibold">
                      <span>他者の手段</span>
                      <span className="text-[10px] text-purple-500 font-normal">閲覧のみ</span>
                    </div>
                    <div className="mt-1 text-[12px] whitespace-pre-wrap min-h-[48px]">
                      {peerNotes.means && peerNotes.means.trim() ? peerNotes.means : '未入力'}
                    </div>
                  </div>
                )}
                {showPeerInferenceNotes && inferenceNotes && (
                  <div className="text-xs text-indigo-900 bg-indigo-50 border border-indigo-100 rounded-md px-2 py-2">
                    <div className="flex items-center gap-1 font-semibold">
                      <span>{inferenceLabelBase}②</span>
                      <span className="text-[10px] text-indigo-500 font-normal">閲覧のみ</span>
                    </div>
                    <div className="mt-1 text-[12px] whitespace-pre-wrap min-h-[48px]">
                      {inferenceNotes.means && inferenceNotes.means.trim() ? inferenceNotes.means : '未入力'}
                    </div>
                  </div>
                )}
              </div>
              
              {/* Reason field */}
              <div className={fieldLayoutClass}>
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-gray-600 flex items-center gap-2">
                    <span className="text-blue-600 text-sm font-bold">③</span>
                    <span>①を読み取るために②を考えることが有効な理由</span>
                  </div>
                  <textarea
                    value={notes.reason}
                    onChange={(e) => handleDraftNoteChange(areaMenu.index, 'reason', e)}
                    onBlur={() => handleNoteBlur(areaMenu.index, 'reason')}
                    placeholder="例：意思決定を追体験できるため"
                    className="w-full border border-gray-200 rounded-md text-sm p-2 focus:outline-none focus:ring-2 focus:ring-blue-400"
                    rows={2}
                  />
                </div>
                {shouldShowPeerNotes && peerNotes && (
                  <div className="text-xs text-purple-800 bg-purple-50 border border-purple-100 rounded-md px-2 py-2">
                    <div className="flex items-center gap-1 font-semibold">
                      <span>他者の理由</span>
                      <span className="text-[10px] text-purple-500 font-normal">閲覧のみ</span>
                    </div>
                    <div className="mt-1 text-[12px] whitespace-pre-wrap min-h-[40px]">
                      {peerNotes.reason && peerNotes.reason.trim() ? peerNotes.reason : '未入力'}
                    </div>
                  </div>
                )}
                {showPeerInferenceNotes && inferenceNotes && (
                  <div className="text-xs text-indigo-900 bg-indigo-50 border border-indigo-100 rounded-md px-2 py-2">
                    <div className="flex items-center gap-1 font-semibold">
                      <span>{inferenceLabelBase}③</span>
                      <span className="text-[10px] text-indigo-500 font-normal">閲覧のみ</span>
                    </div>
                    <div className="mt-1 text-[12px] whitespace-pre-wrap min-h-[40px]">
                      {inferenceNotes.reason && inferenceNotes.reason.trim() ? inferenceNotes.reason : '未入力'}
                    </div>
                  </div>
                )}
              </div>
            </>
          );
        })()}
      </div>
      <div className="border-t border-gray-100 flex justify-end px-3 py-2">
        <button
          className="text-sm text-blue-600 hover:text-blue-800"
          onClick={() => setAreaMenu(null)}
        >
          閉じる
        </button>
      </div>
    </div>
  ) : null;

  return (
    <>
      {showPanel && (
        <div 
          className="meta-cognition-panel w-full h-full bg-white border border-gray-200 rounded-lg shadow p-4 flex flex-col"
          onClick={handlePanelClick}
          onContextMenu={handlePanelContextMenu}
        >
          <div
            className="flex items-center justify-between mb-4"
            onClick={(e) => {
              e.stopPropagation();
              clearSelection();
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              clearSelection();
            }}
          >
            <h2 className="text-lg font-semibold text-blue-800">メタ認知知識 (Meta-cognitive Knowledge)</h2>
            {onShowGeneralStructure && (
              <button
                className="px-3 py-1 text-sm font-medium bg-blue-500 text-white hover:bg-blue-600 transition-colors rounded"
                onClick={onShowGeneralStructure}
              >
                一般構造を表示
              </button>
            )}
          </div>
          <div className="flex flex-col gap-4 flex-1 min-h-0 overflow-y-auto">
            {areas.map((area, idx) => (
              <div
                key={idx}
                className={`border rounded p-3 cursor-pointer transition-colors ${selectedIndices.includes(idx) ? 'bg-blue-200 border-blue-500' : 'bg-gray-50'}`}
                  onClick={(e) => { e.stopPropagation(); handleClick(idx); }}
                onContextMenu={(e) => handleContextMenu(idx, e)}
              >
                <div className="font-semibold mb-2">{area.title}</div>
                {area.content && <div className="mt-2">{area.content}</div>}
              </div>
            ))}
          </div>
        </div>
      )}
      {popover && (typeof document !== 'undefined' ? createPortal(popover, document.body) : popover)}
    </>
  );
};

// ==================== メインコンポーネント ====================
type MelageEditorProps = {
  username?: string;
  userId?: string | null;
};

function MelageEditor({ username = 'default_user', userId = null }: MelageEditorProps) {
  currentUserIdForIds = userId || null;
  // メタ認知知識パネル外クリックでハイライト解除
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      const target = e.target as Node | null;
      const panel = document.querySelector('.meta-cognition-panel');
      const popover = document.querySelector('.meta-cognition-popover');
      const network = document.querySelector('.network-visualization');
      const isInsidePanel = !!(panel && target && panel.contains(target));
      const isInsidePopover = !!(popover && target && popover.contains(target));
      const isInsideNetwork = !!(network && target && network.contains(target));
      const isInsideAny = (() => {
        if (target instanceof Element) {
          if (target.closest('.meta-cognition-panel')) return true;
          if (target.closest('.meta-cognition-popover')) return true;
          if (target.closest('.network-visualization')) return true;
        }
        return isInsidePanel || isInsidePopover || isInsideNetwork;
      })();
      // Treat clicks inside the popover as inside the panel so typing does not close it.
      if (!isInsideAny) {
        setHighlightedMetaAreas([]);
        setSelectedSemanticRows([]);
        setSelectedSemanticRow(null);
        setMetaCognitionLinkArea(null);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);
  
  // メタ認知知識パネル外を右クリックでハイライトと記憶を解除
  useEffect(() => {
    const handleContextMenu = (e: MouseEvent) => {
      const target = e.target as Node | null;
      const panel = document.querySelector('.meta-cognition-panel');
      const popover = document.querySelector('.meta-cognition-popover');
      const network = document.querySelector('.network-visualization');
      const isInsidePanel = !!(panel && target && panel.contains(target));
      const isInsidePopover = !!(popover && target && popover.contains(target));
      const isInsideNetwork = !!(network && target && network.contains(target));
      const isInsideAny = (() => {
        if (target instanceof Element) {
          if (target.closest('.meta-cognition-panel')) return true;
          if (target.closest('.meta-cognition-popover')) return true;
          if (target.closest('.network-visualization')) return true;
        }
        return isInsidePanel || isInsidePopover || isInsideNetwork;
      })();
      // Treat popover interactions as inside the panel so context-menu text entry stays open.
      if (!isInsideAny) {
        e.preventDefault(); // デフォルトのコンテキストメニューを抑制
        setMetaCognitionContextMenu(null);
        setHighlightedMetaAreas([]);
        setMetaCognitionLinkArea(null);
      }
    };
    document.addEventListener('contextmenu', handleContextMenu);
    return () => document.removeEventListener('contextmenu', handleContextMenu);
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
  const [semanticData, setSemanticData] = useState<Record<number, any[]>>({});
  const [tableNodes, setTableNodes] = useState<Array<{ node_id: string; label: string; x?: number; y?: number; phase?: number }>>([]);
  const [tableEdges, setTableEdges] = useState<Array<{ edge_id: string; label: string; source_node_id: string; target_node_id: string; visibility?: string; phase?: number }>>([]);
  const [tableEdgePositions, setTableEdgePositions] = useState<Array<{ edge_id: string; slide_id: number; highlight_line: number; phase?: number }>>([]);
  const [tableEdgeMetacognition, setTableEdgeMetacognition] = useState<Array<{ edge_id: string; meta_text: string; meta1: string; meta2: string; meta3: string; phase?: number }>>([]);
  const [standaloneNodes, setStandaloneNodes] = useState<string[]>([]);
  const nodeLabelByIdRef = useRef<Map<string, string>>(new Map());
  const pendingLabelRenamesRef = useRef<Record<string, { newLabel: string; expiresAt: number }>>({});
  const [selectedSemanticRow, setSelectedSemanticRow] = useState<number | null>(null);
  // 複数選択対応: MetaCognitionPanel の領域クリック時に複数行を選択するための配列
  const [selectedSemanticRows, setSelectedSemanticRows] = useState<number[]>([]);
  // refs and layout / UI state required by various handlers
  const slideEditableRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const selectedImageRef = useRef<HTMLElement | null>(null);
  const isResizingRef = useRef<boolean>(false);
  const prevHighlightedNodesRef = useRef<HTMLElement[]>([]);
  const lastHoveredEl = useRef<HTMLElement | null>(null);
  const orderedCounterRef = useRef<number>(1);
  const [isSaving, setIsSaving] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);

  // UI state
  const [highlightedLines, setHighlightedLines] = useState<number[]>([]);
  const [hoveredSlideContentSelection, setHoveredSlideContentSelection] = useState<{ slideIndex: number; lineIndices: number[] } | null>(null);
  const [semanticHighlightedLines, setSemanticHighlightedLines] = useState<number[]>([]);
  const [inferenceHighlightedLines, setInferenceHighlightedLines] = useState<number[]>([]);
  const thumbnailHighlightHtmlByIndex = useMemo(() => {
    const result: Record<number, string> = {};
    const semanticSet = new Set(semanticHighlightedLines || []);
    const inferenceSet = new Set(inferenceHighlightedLines || []);
    if (semanticSet.size === 0 && inferenceSet.size === 0) {
      return result;
    }
    const slideMarkdowns = splitMarkdownSlidesForEditing(markdown);
    slides.forEach((slide: any, index: number) => {
      const slideHtml = slide && typeof slide.html === 'string'
        ? slide.html
        : (slide?.content || '');
      const slideMarkdown = slideMarkdowns[index] || '';
      const slideStartGlobal = calculateSlideStartLine(index, markdown);
      result[index] = applyThumbnailHighlights(
        slideHtml,
        slideMarkdown,
        slideStartGlobal,
        semanticSet,
        inferenceSet
      );
    });
    return result;
  }, [slides, markdown, semanticHighlightedLines, inferenceHighlightedLines]);
  // left panel width percentage (controls slide preview + markdown area)
  // Increased default from 30 -> 42 to make slide-content and markdown editor wider
  const [leftPanelWidth, setLeftPanelWidth] = useState<number>(36);
  const [previewHeight, setPreviewHeight] = useState<number>(40);
  const [thumbnailHeight, setThumbnailHeight] = useState<number>(120);
  const [isMetaPanelVisible, setIsMetaPanelVisible] = useState<boolean>(false);
  // make meta panel a bit taller by default
  const [metaPanelHeight, setMetaPanelHeight] = useState<number>(380);
  const [metaPanelWidth, setMetaPanelWidth] = useState<number>(620);
  const [metaPanelPosition, setMetaPanelPosition] = useState<{ x: number; y: number } | null>(null);
  const [isMarkdownVisible, setIsMarkdownVisible] = useState<boolean>(false);
  const metaPanelRef = useRef<HTMLDivElement | null>(null);
  const prevMetaPanelVisibleRef = useRef(false);
  const [semanticEditorHeight, setSemanticEditorHeight] = useState<number>(360);
  const [isSemanticTableVisible, setIsSemanticTableVisible] = useState<boolean>(false);
  const [semanticTableView, setSemanticTableView] = useState<SemanticTableViewMode>('curriculum');
  const [currentPhase, setCurrentPhase] = useState<number>(0);
  // 他者のメタ認知的推察活動用の状態
  const [isPeerMetaCognitionMode, setIsPeerMetaCognitionMode] = useState(false);
  const isPeerMetaCognitionModeRef = useRef(false); // 自動保存で最新の値を参照するためのref
  // isPeerMetaCognitionModeの変更をrefに同期
  useEffect(() => {
    isPeerMetaCognitionModeRef.current = isPeerMetaCognitionMode;
  }, [isPeerMetaCognitionMode]);
  const [peerMetaCognitionUser, setPeerMetaCognitionUser] = useState<string | null>(null);
  const [isPeerMetaCognitionModalOpen, setIsPeerMetaCognitionModalOpen] = useState(false);
  const [isPeerMetaCognitionLoading, setIsPeerMetaCognitionLoading] = useState(false);
  const [peerSlides, setPeerSlides] = useState<any[]>([]);
  const [peerMarkdown, setPeerMarkdown] = useState('');
  const [peerSemanticData, setPeerSemanticData] = useState<Record<number, any[]>>({});
  const [peerNetworkNodePositions, setPeerNetworkNodePositions] = useState<Record<string, { x: number; y: number }>>({});
  const [peerStandaloneNodes, setPeerStandaloneNodes] = useState<string[]>([]);
  const [peerTableNodes, setPeerTableNodes] = useState<Array<{ node_id: string; label: string; x?: number; y?: number; phase?: number }>>([]);
  const [peerTableEdges, setPeerTableEdges] = useState<Array<{ edge_id: string; label: string; source_node_id: string; target_node_id: string; visibility?: string; phase?: number }>>([]);
  const [peerTableEdgePositions, setPeerTableEdgePositions] = useState<Array<{ edge_id: string; slide_id: number; highlight_line: number; phase?: number }>>([]);
  const [peerTableEdgeMetacognition, setPeerTableEdgeMetacognition] = useState<Array<{ edge_id: string; meta_text: string; meta1: string; meta2: string; meta3: string; phase?: number }>>([]);
  const [metaInferenceRows, setMetaInferenceRows] = useState<PeerTripleRecord[]>([]);
  const [incomingPeerInferenceRows, setIncomingPeerInferenceRows] = useState<PeerTripleRecord[]>([]);
  const [isPeerInferenceResultLoading, setIsPeerInferenceResultLoading] = useState(false);
  const [isPeerInferenceResultDisplayMode, setIsPeerInferenceResultDisplayMode] = useState(false);
  const [peerInferenceCandidates, setPeerInferenceCandidates] = useState<Array<{ username: string; createdAt: string }>>([]);
  const [pendingMetaInferenceNotes, setPendingMetaInferenceNotes] = useState<Map<string, { goal: string; means: string; reason: string }>>(new Map());
  const [pendingMetaInferenceAttributes, setPendingMetaInferenceAttributes] = useState<Map<string, { visibility?: 'explicit' | 'implicit'; slideIndex?: number; startLine?: number; endLine?: number; selectedLines?: string }>>(new Map());
  const metaInferenceRowsRef = useRef<PeerTripleRecord[]>([]);
  const pendingMetaInferenceAttributesRef = useRef<Map<string, { visibility?: 'explicit' | 'implicit'; slideIndex?: number; startLine?: number; endLine?: number; selectedLines?: string }>>(new Map());
  const latestMetaInferenceRefreshIdRef = useRef(0);
  
  // 「他者のメタ認知知識の表示」用: 自分のphase=0のデータを保持
  const [ownPhase0Markdown, setOwnPhase0Markdown] = useState<string>('');
  const [ownPhase0Slides, setOwnPhase0Slides] = useState<any[]>([]);
  const [ownPhase0TableNodes, setOwnPhase0TableNodes] = useState<Array<{ node_id: string; label: string; x?: number; y?: number; phase?: number }>>([]);
  const [ownPhase0TableEdges, setOwnPhase0TableEdges] = useState<Array<{ edge_id: string; label: string; source_node_id: string; target_node_id: string; visibility?: string; phase?: number }>>([]);
  const [ownPhase0TableEdgePositions, setOwnPhase0TableEdgePositions] = useState<Array<{ edge_id: string; slide_id: number; highlight_line: number; phase?: number }>>([]);
  const [ownPhase0TableEdgeMetacognition, setOwnPhase0TableEdgeMetacognition] = useState<Array<{ edge_id: string; meta_text: string; meta1: string; meta2: string; meta3: string; phase?: number }>>([]);
  const [ownPhase0NetworkNodePositions, setOwnPhase0NetworkNodePositions] = useState<Record<string, { x: number; y: number }>>({});
  
  const semanticDataFromTables = useMemo(() => {
    return buildSemanticDataFromNormalizedTables(
      tableNodes || [],
      tableEdges || [],
      tableEdgePositions || [],
      tableEdgeMetacognition || []
    );
  }, [tableNodes, tableEdges, tableEdgePositions, tableEdgeMetacognition]);
  
  // 自分のphase=0のsemanticData（「他者のメタ認知知識の表示」用）
  const ownPhase0SemanticData = useMemo(() => {
    if (ownPhase0TableNodes.length === 0 && ownPhase0TableEdges.length === 0) {
      return {};
    }
    return buildSemanticDataFromNormalizedTables(
      ownPhase0TableNodes || [],
      ownPhase0TableEdges || [],
      ownPhase0TableEdgePositions || [],
      ownPhase0TableEdgeMetacognition || []
    );
  }, [ownPhase0TableNodes, ownPhase0TableEdges, ownPhase0TableEdgePositions, ownPhase0TableEdgeMetacognition]);
  
  const editorSemanticData = useMemo(() => {
    return Object.keys(semanticDataFromTables || {}).length > 0
      ? semanticDataFromTables
      : semanticData;
  }, [semanticDataFromTables, semanticData]);
  const metaNotesByTriple = useMemo(() => {
    const map = new Map<string, Record<number, { goal: string; means: string; reason: string }>>();
    Object.entries(editorSemanticData || {}).forEach(([slideKey, slideRows]) => {
      const slideIndex = Number(slideKey);
      if (!Array.isArray(slideRows)) {
        return;
      }
      slideRows.forEach((row, rowIndex) => {
        if (!row || !row.metaNotes) {
          return;
        }
        const tripleId = getRowTripleId(row, Number.isNaN(slideIndex) ? 0 : slideIndex, rowIndex);
        if (tripleId) {
          map.set(String(tripleId), row.metaNotes);
        }
      });
    });
    return map;
  }, [editorSemanticData, getRowTripleId]);
  const metaInferenceNoteByTriple = useMemo(() => {
    const map = new Map<string, { goal: string; means: string; reason: string }>();
    metaInferenceRows.forEach((record) => {
      map.set(record.tripleId, {
        goal: record.metaCognition1 || '',
        means: record.metaCognition2 || '',
        reason: record.metaCognition3 || ''
      });
    });
    pendingMetaInferenceNotes.forEach((note, tripleId) => {
      map.set(tripleId, { ...note });
    });
    return map;
  }, [metaInferenceRows, pendingMetaInferenceNotes]);
  const metaInferenceAttributesByTriple = useMemo(() => {
    const map = new Map<string, { visibility?: string; slideIndex?: number; startLine?: number; endLine?: number; selectedLines?: string }>();
    metaInferenceRows.forEach((record) => {
      if (!record.visibility && !record.createdAt && typeof record.startLine !== 'number' && typeof record.endLine !== 'number' && !record.selectedLines) {
        return;
      }
      const existing = map.get(record.tripleId) || {};
      const hasStoredStart = typeof record.startLine === 'number' && record.startLine > 0;
      const hasStoredEnd = typeof record.endLine === 'number' && record.endLine > 0;
      map.set(record.tripleId, {
        visibility: record.visibility || existing.visibility || '',
        slideIndex: typeof record.slideIndex === 'number' ? record.slideIndex : existing.slideIndex,
        startLine: hasStoredStart ? record.startLine : existing.startLine,
        endLine: hasStoredEnd ? record.endLine : existing.endLine,
        selectedLines: record.selectedLines || existing.selectedLines
      });
    });
    pendingMetaInferenceAttributes.forEach((attrs, tripleId) => {
      const existing = map.get(tripleId) || {};
      map.set(tripleId, {
        visibility: attrs.visibility ?? existing.visibility,
        slideIndex: attrs.slideIndex ?? existing.slideIndex,
        startLine: attrs.startLine ?? existing.startLine,
        endLine: attrs.endLine ?? existing.endLine,
        selectedLines: attrs.selectedLines ?? existing.selectedLines
      });
    });
    // デバッグ用ログ
    console.log('[metaInferenceAttributesByTriple] Recalculated, map size:', map.size);
    map.forEach((v, k) => {
      if (v.startLine != null || v.endLine != null || v.selectedLines) {
        console.log('[metaInferenceAttributesByTriple] tripleId:', k, 'startLine:', v.startLine, 'endLine:', v.endLine, 'selectedLines:', v.selectedLines);
      }
    });
    return map;
  }, [metaInferenceRows, pendingMetaInferenceAttributes, isPeerMetaCognitionMode]);
  const incomingPeerInferenceAttributesByTriple = useMemo(() => {
    const map = new Map<string, { visibility?: string; slideIndex?: number; startLine?: number; endLine?: number }>();
    incomingPeerInferenceRows.forEach((record) => {
      if (!record.visibility && !record.createdAt && typeof record.startLine !== 'number' && typeof record.endLine !== 'number') {
        return;
      }
      const hasStoredStart = typeof record.startLine === 'number' && record.startLine > 0;
      const hasStoredEnd = typeof record.endLine === 'number' && record.endLine > 0;
      map.set(record.tripleId, {
        visibility: record.visibility || '',
        slideIndex: typeof record.slideIndex === 'number' ? record.slideIndex : undefined,
        startLine: hasStoredStart ? record.startLine : undefined,
        endLine: hasStoredEnd ? record.endLine : undefined
      });
    });
    return map;
  }, [incomingPeerInferenceRows]);
  const metaInferenceMetaByTriple = useMemo(() => {
    const map = new Map<string, string>();
    metaInferenceRows.forEach((record) => {
      if (!record.metaCognition) {
        return;
      }
      const trimmed = record.metaCognition.trim();
      if (trimmed === '') {
        return;
      }
      map.set(record.tripleId, trimmed);
    });
    return map;
  }, [metaInferenceRows]);
  const incomingPeerInferenceMetaByTriple = useMemo(() => {
    const map = new Map<string, string>();
    incomingPeerInferenceRows.forEach((record) => {
      if (!record.metaCognition) {
        return;
      }
      const trimmed = record.metaCognition.trim();
      if (trimmed === '') {
        return;
      }
      map.set(record.tripleId, trimmed);
    });
    return map;
  }, [incomingPeerInferenceRows]);
  const displayInferenceAttributesByTriple = isPeerInferenceResultDisplayMode
    ? incomingPeerInferenceAttributesByTriple
    : metaInferenceAttributesByTriple;
  const displayInferenceMetaByTriple = isPeerInferenceResultDisplayMode
    ? incomingPeerInferenceMetaByTriple
    : metaInferenceMetaByTriple;
  const displayMetaInferenceRows = isPeerInferenceResultDisplayMode
    ? incomingPeerInferenceRows
    : metaInferenceRows;
  const incomingPeerInferenceNotesByTriple = useMemo(() => {
    const map = new Map<string, { note: { goal: string; means: string; reason: string }; areaIndices: number[]; author?: string }>();
    incomingPeerInferenceRows.forEach((record) => {
      if (map.has(record.tripleId)) {
        return;
      }
      map.set(record.tripleId, {
        note: {
          goal: record.metaCognition1 || '',
          means: record.metaCognition2 || '',
          reason: record.metaCognition3 || ''
        },
        areaIndices: parseMetaAreaIndices(record.metaCognition),
        author: record.ownUsername
      });
    });
    return map;
  }, [incomingPeerInferenceRows]);

  useEffect(() => {
    metaInferenceRowsRef.current = metaInferenceRows;
  }, [metaInferenceRows]);

  useEffect(() => {
    pendingMetaInferenceAttributesRef.current = pendingMetaInferenceAttributes;
  }, [pendingMetaInferenceAttributes]);

  useEffect(() => {
    if (!pendingMetaInferenceAttributes.size) {
      return;
    }
    setPendingMetaInferenceAttributes((prev) => {
      let changed = false;
      const next = new Map(prev);
      metaInferenceRows.forEach((record) => {
        const pending = next.get(record.tripleId);
        if (!pending) {
          return;
        }
        const matchesVisibility = pending.visibility == null || pending.visibility === record.visibility;
        const matchesSlide = pending.slideIndex == null || pending.slideIndex === record.slideIndex;
        const matchesStart = pending.startLine == null || pending.startLine === record.startLine;
        const matchesEnd = pending.endLine == null || pending.endLine === record.endLine;
        if (matchesVisibility && matchesSlide && matchesStart && matchesEnd) {
          next.delete(record.tripleId);
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [metaInferenceRows, pendingMetaInferenceAttributes]);

  // 一般構造表示用
  const [showGeneralStructure, setShowGeneralStructure] = useState<boolean>(false);
  const [generalStructurePos, setGeneralStructurePos] = useState<{x: number, y: number}>({x: 0, y: 0});
  const [isDraggingGeneral, setIsDraggingGeneral] = useState<boolean>(false);
  const [dragOffset, setDragOffset] = useState<{x: number, y: number}>({x: 0, y: 0});
  // Slide scale state to track container size for responsive scaling
  const [slideScale, setSlideScale] = useState<number>(1);
  // テキスト開始位置(px)とルーラーのドラッグ状態
  const [textStartPx, setTextStartPx] = useState<number>(0);
  const [isDraggingRuler, setIsDraggingRuler] = useState<boolean>(false);
  const rulerRef = useRef<HTMLDivElement | null>(null);
  const indentTargetRef = useRef<HTMLElement | null>(null);
  const [rulerLeftOffset, setRulerLeftOffset] = useState<number>(0);
  const slideContainerRef = useRef<HTMLDivElement | null>(null);
  const autoSaveTimerRef = useRef<number | null>(null);
  const hasRestoredEditorRef = useRef<boolean>(false);
  const hasUserEditedRef = useRef<boolean>(false);
  const lastLoadedTablesRef = useRef<{ nodes: number; edges: number; edgePositions: number; edgeMetacognition: number } | null>(null);
  const [isPeerComparisonJsonMode, setIsPeerComparisonJsonMode] = useState(false);
  const [isPeerComparisonJsonImportMode, setIsPeerComparisonJsonImportMode] = useState(false);
  
  // slide-content上の選択範囲を保存（semantic rowのドラッグ時に使用）
  const savedSelectionRangeRef = useRef<{ startBlockIdx: number; endBlockIdx: number } | null>(null);
  const savedSelectionLineIndicesRef = useRef<number[] | null>(null);

  // ログイン時に保存されたエディター状態を復元
  useEffect(() => {
    let isMounted = true;
    const loadSavedState = async () => {
      if (!username || isPeerComparisonJsonMode) return;
      hasUserEditedRef.current = false;
      try {
        void 0 && console.log('[MelageEditor] Loading saved state for user:', username);
        const restored = await loadEditorStateApi(username);
        if (!isMounted) return;
        if (restored) {
          void 0 && console.log('[MelageEditor] Restored editor state:', {
            markdownLength: restored.markdown?.length || 0,
            semanticDataKeys: Object.keys(restored.semanticData || {}),
            currentSlideIndex: restored.currentSlideIndex
          });
          const restoredNodes = Array.isArray((restored as any).nodes) ? (restored as any).nodes : [];
          const restoredEdges = Array.isArray((restored as any).edges) ? (restored as any).edges : [];
          const restoredEdgePositions = Array.isArray((restored as any).edgePositions) ? (restored as any).edgePositions : [];
          const restoredEdgeMetacognition = Array.isArray((restored as any).edgeMetacognition) ? (restored as any).edgeMetacognition : [];
          const normalizedSemanticData = buildSemanticDataFromNormalizedTables(
            restoredNodes,
            restoredEdges,
            restoredEdgePositions,
            restoredEdgeMetacognition
          );
          const shouldUseNormalized = Object.keys(normalizedSemanticData).length > 0;
          const derivedNodeIdMap: Record<string, string> = {};
          const derivedPositions: Record<string, { x: number; y: number }> = {};
          restoredNodes.forEach((node: any) => {
            const label = (node?.label || '').trim();
            if (!label) return;
            const nodeId = (node?.node_id || label).toString();
            derivedNodeIdMap[label] = nodeId;
            if (typeof node.x === 'number' && typeof node.y === 'number') {
              derivedPositions[label] = { x: node.x, y: node.y };
            }
          });
          const derivedStandaloneLabels = (() => {
            if (restoredNodes.length === 0) return [];
            const usedIds = new Set<string>();
            restoredEdges.forEach((edge: any) => {
              if (edge?.source_node_id) usedIds.add(String(edge.source_node_id));
              if (edge?.target_node_id) usedIds.add(String(edge.target_node_id));
            });
            return restoredNodes
              .filter((node: any) => {
                const nodeId = node?.node_id || node?.label;
                return nodeId && !usedIds.has(String(nodeId));
              })
              .map((node: any) => node?.label)
              .filter((label: any) => typeof label === 'string' && label.trim() !== '');
          })();

          const restoredLines = Array.isArray((restored as any).markdownLines) ? (restored as any).markdownLines : [];
          const derivedMarkdown = restoredLines.length > 0
            ? restoredLines
                .slice()
                .sort((a: any, b: any) => (a?.line_number ?? 0) - (b?.line_number ?? 0))
                .map((row: any) => String(row?.content ?? ''))
                .join('\n')
            : '';
          const nextMarkdown = (restored.markdown && String(restored.markdown).length > 0) ? restored.markdown : derivedMarkdown;
          setMarkdown(nextMarkdown || '');
          setSemanticData(shouldUseNormalized ? normalizedSemanticData : (restored.semanticData || {}));
          setTableNodes(restoredNodes);
          setTableEdges(restoredEdges);
          setTableEdgePositions(restoredEdgePositions);
          setTableEdgeMetacognition(restoredEdgeMetacognition);
          const phaseCandidates = [
            ...restoredNodes,
            ...restoredEdges,
            ...restoredEdgePositions,
            ...restoredEdgeMetacognition,
            ...restoredLines
          ]
            .map((row: any) => Number(row?.phase))
            .filter((value) => Number.isFinite(value));
          if (phaseCandidates.length > 0) {
            setCurrentPhase(Math.max(0, ...phaseCandidates));
          }
          lastLoadedTablesRef.current = {
            nodes: restoredNodes.length,
            edges: restoredEdges.length,
            edgePositions: restoredEdgePositions.length,
            edgeMetacognition: restoredEdgeMetacognition.length
          };
          const restoredStandalone = normalizeStandaloneNodes(restored.standaloneNodes);
          const finalStandalone = restoredStandalone.length > 0 ? restoredStandalone : derivedStandaloneLabels;
          setStandaloneNodes(finalStandalone);
          const restoredPositions = restored.networkNodePositions || {};
          const finalPositions = Object.keys(restoredPositions).length > 0 ? restoredPositions : derivedPositions;
          setNetworkNodePositions(finalPositions);
          if (Object.keys(derivedNodeIdMap).length > 0) {
            setNodeIdByLabel((prev) => ({ ...derivedNodeIdMap, ...prev }));
          }
          setCurrentSlideIndex(Math.max(0, restored.currentSlideIndex || 0));
          if (restored.updatedAt) {
            const parsed = new Date(restored.updatedAt);
            if (!Number.isNaN(parsed.getTime())) {
              setLastSavedAt(parsed);
            }
          }
          hasUserEditedRef.current = false;
        } else {
          void 0 && console.log('[MelageEditor] No saved state found for user:', username);
        }
      } catch (error) {
        console.warn('[MelageEditor] Failed to load saved editor state', error);
      } finally {
        hasRestoredEditorRef.current = true;
      }
    };
    loadSavedState();
    return () => {
      isMounted = false;
    };
  }, [username, isPeerComparisonJsonMode]);

  // Initialize / keep slides in sync with markdown. Avoid clobbering while user edits the slide
  // directly because the editable div effect below checks document.activeElement.
  useEffect(() => {
    try {
      const parsed = parseMarkdown(markdown);
      setSlides(parsed);
    } catch (e) {
      // ignore parse errors
    }
  }, [markdown]);


  // Clean up any stale highlight attributes on mount and slide changes
  useEffect(() => {
    const wrapper = slideEditableRef.current as HTMLElement | null;
    if (!wrapper) return;
    
    const slideContent = wrapper.querySelector('.slide-content') as HTMLElement | null;
    const searchRoot = slideContent || wrapper;
    const candidateBlocks = Array.from(searchRoot.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6, div')) as HTMLElement[];
    const blocks = candidateBlocks.filter((el) => {
      if (el === searchRoot) return false;
      if (el.classList.contains('slide-content')) return false;
      if (el.classList.contains('slide-blank')) return false;
      if (el.classList.contains('shape')) return false;
      if (el.tagName === 'DIV') {
        const text = (el.textContent || '').trim();
        if (!text) return false;
      }
      return true;
    });
    
    void 0 && console.log(`[cleanup] Found ${blocks.length} blocks on slide ${currentSlideIndex}`);
    
    // Clear any stale attributes/styles that shouldn't persist
    blocks.forEach((block, idx) => {
      // Don't clear if this block has active semantic/inference or saved-selection highlights
      const hasSemantic = block.hasAttribute('data-semantic-highlight');
      const hasInference = block.hasAttribute('data-inference-highlight');
      const hasSaved = block.hasAttribute('data-saved-selection');
      const currentBg = block.style.backgroundColor;
      const computedBg = window.getComputedStyle(block).backgroundColor;
      
      if (idx === 0) {
        void 0 && console.log(`[cleanup] Block[0] DETAILED: semantic=${hasSemantic}, inference=${hasInference}, saved=${hasSaved}, inline-bg="${currentBg}", computed-bg="${computedBg}", classes="${block.className}"`);
        void 0 && console.log(`[cleanup] Block[0] element:`, block);
        void 0 && console.log(`[cleanup] Block[0] all inline styles:`, block.getAttribute('style'));
        
        // Check all CSS properties
        const computed = window.getComputedStyle(block);
        void 0 && console.log(`[cleanup] Block[0] computed background:`, computed.background);
        void 0 && console.log(`[cleanup] Block[0] computed backgroundColor:`, computed.backgroundColor);
      }
      
      if (!hasSemantic && !hasInference && !hasSaved) {
        block.removeAttribute('data-semantic-highlight');
        block.removeAttribute('data-inference-highlight');
        block.removeAttribute('data-saved-selection');
        if (currentBg && currentBg !== '') {
          void 0 && console.log(`[cleanup] Clearing background from block[${idx}]`);
          block.style.removeProperty('background-color');
          block.style.backgroundColor = '';
        }
      }
    });
  }, [currentSlideIndex]);

  // Update slide scale based on container size
  useEffect(() => {
    const updateScale = () => {
      if (slideContainerRef.current) {
        const containerWidth = slideContainerRef.current.offsetWidth;
        // Base width is assumed to be around 800px at 100% left panel width
        // Scale proportionally to maintain visual consistency
        const baseWidth = 600; // Reference width for scale = 1
        const scale = containerWidth / baseWidth;
        setSlideScale(Math.max(0.3, Math.min(scale, 2))); // Clamp between 0.3 and 2
      }
    };
    
    updateScale();
    window.addEventListener('resize', updateScale);
    
    // Also update on leftPanelWidth change
    const timer = setTimeout(updateScale, 100);
    
    return () => {
      window.removeEventListener('resize', updateScale);
      clearTimeout(timer);
    };
  }, [leftPanelWidth]);

  // ルーラードラッグ処理: マウス移動でtextStartPxを更新
  useEffect(() => {
    if (!isDraggingRuler) return;
    const onMove = (e: MouseEvent) => {
      const ref = rulerRef.current;
      const editable = slideEditableRef.current as HTMLElement | null;
      if (!ref || !editable) return;
      const editRect = editable.getBoundingClientRect();
      // テキスト領域左端基準のマウス位置
      const rawX = e.clientX - editRect.left;
      const maxWidth = editRect.width;
      // スケールを逆変換
      const contentX = Math.max(0, Math.min(rawX, maxWidth)) / (slideScale || 1);
      setTextStartPx(contentX);
      // 対象ブロックにインライン適用
      if (indentTargetRef.current) {
        const target = indentTargetRef.current;
        // 全てのブロック要素にmargin-leftを適用（リスト項目も個別に）
        target.style.marginLeft = `${Math.round(contentX)}px`;
        target.setAttribute('data-melage-indent', String(Math.round(contentX)));
      }
    };
    const onUp = () => {
      setIsDraggingRuler(false);
      // ドラッグ終了時にinputイベントを発火してマークダウン同期をトリガー
      const editable = slideEditableRef.current as HTMLElement | null;
      if (editable) {
        const inputEvent = new InputEvent('input', { bubbles: true });
        editable.dispatchEvent(inputEvent);
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isDraggingRuler, slideScale]);

  // ルーラーとテキスト領域の左オフセットを計測して、ハンドルの描画位置を補正
  useEffect(() => {
    const updateOffset = () => {
      const ref = rulerRef.current;
      const editable = slideEditableRef.current as HTMLElement | null;
      if (!ref || !editable) return;
      const r = ref.getBoundingClientRect();
      const e = editable.getBoundingClientRect();
      setRulerLeftOffset(e.left - r.left);
    };
    updateOffset();
    window.addEventListener('resize', updateOffset);
    const t = setTimeout(updateOffset, 0);
    return () => {
      window.removeEventListener('resize', updateOffset);
      clearTimeout(t);
    };
  }, [slideScale]);

  // markdown context menu state
  const [markdownContextMenu, setMarkdownContextMenu] = useState<any>(null);
  // slide-content右クリックメニュー（対応付け用）
  const [slideContentContextMenu, setSlideContentContextMenu] = useState<any>(null);
  const [metaCognitionContextMenu, setMetaCognitionContextMenu] = useState<{ areaIndex: number; anchor?: { x: number; y: number }; suppressHighlight?: boolean; rowContext?: { slideIndex: number; rowIndex: number }; tripleId?: string | null; uid?: number } | null>(null);
  const [metaCognitionLinkArea, setMetaCognitionLinkArea] = useState<number | null>(null);
  const [metaCognitionNotes, setMetaCognitionNotes] = useState<Record<number, { goal: string; means: string; reason: string }>>({});
  const activeRowContext = useMemo(() => {
    if (metaCognitionContextMenu?.rowContext) {
      return metaCognitionContextMenu.rowContext;
    }

    const tripleFromMenu = metaCognitionContextMenu?.tripleId;
    if (tripleFromMenu) {
      const normalizedTriple = String(tripleFromMenu);
      for (let slideIndex = 0; slideIndex < slides.length; slideIndex++) {
        const slideRows = editorSemanticData[slideIndex] || [];
        for (let rowIndex = 0; rowIndex < slideRows.length; rowIndex++) {
          const row = slideRows[rowIndex];
          if (!row) {
            continue;
          }
          const candidateTripleId = getRowTripleId(row, slideIndex, rowIndex);
          if (candidateTripleId === normalizedTriple) {
            return { slideIndex, rowIndex };
          }
        }
      }
    }

    if (selectedSemanticRow == null) {
      return null;
    }
    let globalIndex = 0;
    for (let slideIndex = 0; slideIndex < slides.length; slideIndex++) {
      const slideRows = editorSemanticData[slideIndex] || [];
      for (let rowIndex = 0; rowIndex < slideRows.length; rowIndex++) {
        if (globalIndex === selectedSemanticRow) {
          return { slideIndex, rowIndex };
        }
        globalIndex++;
      }
    }
    return null;
  }, [metaCognitionContextMenu, selectedSemanticRow, editorSemanticData, slides, getRowTripleId]);
  
  // 右クリック時に強調表示する対応行（UnifiedSemanticEditorで使用）
  const [highlightedSemanticRows, setHighlightedSemanticRows] = useState<number[]>([]);
  const [selectedRange, setSelectedRange] = useState<any>(null);
  const [networkNodePositions, setNetworkNodePositions] = useState<Record<string, { x: number; y: number }>>({});
  const [isPeerComparisonMode, setIsPeerComparisonMode] = useState(false);
  const [isMetaCognitionActivityMode, setIsMetaCognitionActivityMode] = useState(false);
  const [isComparisonActivityMode, setIsComparisonActivityMode] = useState(false);
  const [comparisonActivityUser, setComparisonActivityUser] = useState<string | null>(null);
  const [isPeerMetaKnowledgeDisplayMode, setIsPeerMetaKnowledgeDisplayMode] = useState(false);
  const [isSavingPeerMetaKnowledge, setIsSavingPeerMetaKnowledge] = useState(false);
  const [isComparisonUserModalOpen, setIsComparisonUserModalOpen] = useState(false);
  const [isComparisonUserLoading, setIsComparisonUserLoading] = useState(false);
  const [peerInferenceAuthorFilter, setPeerInferenceAuthorFilter] = useState<string | null>(null);
  const [nodeIdByLabel, setNodeIdByLabel] = useState<Record<string, string>>({});

  const applySemanticDataUpdate = useCallback((nextSemanticData: Record<number, any[]>) => {
    setSemanticData(nextSemanticData);
  }, []);

  useEffect(() => {
    const labels = new Set<string>();
    Object.values(semanticData || {}).forEach((rows: any) => {
      if (!Array.isArray(rows)) return;
      rows.forEach((row: any) => {
        const subject = (row?.subject || '').trim();
        const object = (row?.object || '').trim();
        if (subject) labels.add(subject);
        if (object) labels.add(object);
      });
    });
    (standaloneNodes || []).forEach((label) => {
      const key = (label || '').trim();
      if (key) labels.add(key);
    });
    setNodeIdByLabel((prev) => {
      const next = { ...prev };
      let changed = false;
      labels.forEach((label) => {
        if (!next[label]) {
          next[label] = generateNodeId();
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [semanticData, standaloneNodes]);

  useEffect(() => {
    if (!tableNodes.length) return;
    const nextNodes = tableNodes.map((node) => {
      const label = String(node?.label || '').trim();
      const pos = label && networkNodePositions ? (networkNodePositions as any)[label] : null;
      if (!pos || typeof pos.x !== 'number' || typeof pos.y !== 'number') return node;
      if (node.x === pos.x && node.y === pos.y) return node;
      return { ...node, x: pos.x, y: pos.y };
    });
    const changed = nextNodes.some((node, idx) => {
      const prev = tableNodes[idx];
      return prev?.x !== node.x || prev?.y !== node.y;
    });
    if (changed) {
      setTableNodes(nextNodes);
    }
  }, [networkNodePositions, tableNodes]);

  useEffect(() => {
    const nextMap = new Map<string, string>();
    (tableNodes || []).forEach((node) => {
      if (node?.node_id) {
        nextMap.set(String(node.node_id), String(node.label || node.node_id));
      }
    });
    nodeLabelByIdRef.current = nextMap;
  }, [tableNodes]);

  const buildTablesFromSemanticData = useCallback((sourceSemanticData: Record<number, any[]>) => {
    const nodesMap = new Map<string, { node_id: string; label: string; x?: number; y?: number }>();
    const edges: Array<{ edge_id: string; label: string; source_node_id: string; target_node_id: string; visibility?: string }> = [];
    const edgePositions: Array<{ edge_id: string; slide_id: number; highlight_line: number }> = [];
    const edgeMetacognition: Array<{ edge_id: string; meta_text: string; meta1: string; meta2: string; meta3: string }> = [];
    const edgePositionSeen = new Set<string>();

    const addNode = (label?: string | null) => {
      const key = (label || '').trim();
      if (!key) return;
      if (nodesMap.has(key)) return;
      const pos = networkNodePositions && typeof networkNodePositions === 'object' ? (networkNodePositions as any)[key] : null;
      nodesMap.set(key, {
        node_id: nodeIdByLabel[key] || key,
        label: key,
        x: pos && typeof pos.x === 'number' ? pos.x : undefined,
        y: pos && typeof pos.y === 'number' ? pos.y : undefined
      });
    };

    Object.entries(sourceSemanticData || {}).forEach(([slideKey, rows]) => {
      const slideIndex = Number(slideKey);
      if (!Array.isArray(rows)) return;
      rows.forEach((row: any, rowIndex: number) => {
        const edge_id = getRowTripleId(row, Number.isNaN(slideIndex) ? 0 : slideIndex, rowIndex);
        const subject = (row?.subject || '').trim();
        const object = (row?.object || '').trim();
        addNode(subject);
        addNode(object);
        edges.push({
          edge_id,
          label: row?.predicate || '',
          source_node_id: nodeIdByLabel[subject] || subject,
          target_node_id: nodeIdByLabel[object] || object,
          visibility: row?.visibility || ''
        });
        const ranges = getRowHighlightRanges(row);
        ranges.forEach((rg: any) => {
          const start = Math.min(rg.start, rg.end);
          const end = Math.max(rg.start, rg.end);
          for (let ln = start; ln <= end; ln++) {
            const key = `${edge_id}-${slideIndex}-${ln}`;
            if (edgePositionSeen.has(key)) continue;
            edgePositionSeen.add(key);
            edgePositions.push({ edge_id, slide_id: Number.isNaN(slideIndex) ? 0 : slideIndex, highlight_line: ln });
          }
        });
        const meta = deriveRowMetaNotes(row);
        edgeMetacognition.push({
          edge_id,
          meta_text: meta.meta_text,
          meta1: meta.meta1,
          meta2: meta.meta2,
          meta3: meta.meta3
        });
      });
    });

    (standaloneNodes || []).forEach((label) => addNode(label));

    return {
      nodes: Array.from(nodesMap.values()),
      edges,
      edgePositions,
      edgeMetacognition
    };
  }, [networkNodePositions, nodeIdByLabel, standaloneNodes, getRowTripleId]);

  const handleNodeLabelChange = useCallback((oldLabel: string, newLabel: string) => {
    // 「メタ認知的推察活動」モード時は自分のデータを変更しない
    if (isPeerMetaCognitionMode || isPeerMetaCognitionModeRef.current) {
      console.warn('[handleNodeLabelChange] Blocked: isPeerMetaCognitionMode is on');
      return;
    }
    try {
      if (!oldLabel || !newLabel || oldLabel === newLabel) return;
      hasUserEditedRef.current = true;
      const matchedNode = tableNodes.find((node) => node?.label === oldLabel || node?.node_id === oldLabel);
      const resolvedOldLabel = matchedNode?.label || oldLabel;
      const resolvedNodeId = matchedNode?.node_id || (nodeIdByLabel[resolvedOldLabel] ?? null);
      const pendingKey = resolvedNodeId || resolvedOldLabel;
      pendingLabelRenamesRef.current = {
        ...pendingLabelRenamesRef.current,
        [pendingKey]: { newLabel, expiresAt: Date.now() + 2000 }
      };
      const positionSource = networkNodePositions && typeof networkNodePositions === 'object'
        ? (networkNodePositions as any)[resolvedOldLabel]
        : null;
      const resolvedX = typeof positionSource?.x === 'number' ? positionSource.x : matchedNode?.x;
      const resolvedY = typeof positionSource?.y === 'number' ? positionSource.y : matchedNode?.y;
      setTableNodes((prev) => prev.map((node) => (
        node && (node.label === resolvedOldLabel || node.node_id === oldLabel || node.node_id === resolvedNodeId)
          ? {
              ...node,
              label: newLabel,
              x: typeof resolvedX === 'number' ? resolvedX : node?.x,
              y: typeof resolvedY === 'number' ? resolvedY : node?.y
            }
          : node
      )));
      setNodeIdByLabel((prev) => {
        const next = { ...prev };
        const nodeId = resolvedNodeId || next[resolvedOldLabel];
        if (nodeId) {
          if (resolvedOldLabel in next) {
            delete next[resolvedOldLabel];
          }
          next[newLabel] = nodeId;
        }
        return next;
      });
      setStandaloneNodes((prev) => (
        Array.isArray(prev) ? prev.map((label) => (label === resolvedOldLabel ? newLabel : label)) : prev
      ));
      setNetworkNodePositions((prev) => {
        if (!prev || typeof prev !== 'object') return prev;
        if (!(resolvedOldLabel in prev)) return prev;
        const next = { ...prev };
        next[newLabel] = next[resolvedOldLabel];
        delete next[resolvedOldLabel];
        return next;
      });
    } catch (e) {
      console.error('[MelageEditor] handleNodeLabelChange error:', e);
    }
  }, [isPeerMetaCognitionMode, tableNodes, nodeIdByLabel, setTableNodes, setNodeIdByLabel, setStandaloneNodes, setNetworkNodePositions]);

  const handleEdgeLabelChange = useCallback((edgeId: string, newLabel: string) => {
    // 「メタ認知的推察活動」モード時は自分のデータを変更しない
    if (isPeerMetaCognitionMode || isPeerMetaCognitionModeRef.current) {
      console.warn('[handleEdgeLabelChange] Blocked: isPeerMetaCognitionMode is on');
      return;
    }
    try {
      if (edgeId == null) return;
      hasUserEditedRef.current = true;
      setTableEdges((prev) => prev.map((edge) => (
        edge?.edge_id === edgeId ? { ...edge, label: newLabel } : edge
      )));
    } catch (e) {
      console.error('[MelageEditor] handleEdgeLabelChange error:', e);
    }
  }, [isPeerMetaCognitionMode, setTableEdges]);

  // ノード削除時のコールバック - tableNodesから直接削除
  const handleNodeDeleted = useCallback((nodeId: string) => {
    // 「メタ認知的推察活動」モード時は自分のデータを変更しない
    if (isPeerMetaCognitionMode || isPeerMetaCognitionModeRef.current) {
      console.warn('[handleNodeDeleted] Blocked: isPeerMetaCognitionMode is on');
      return;
    }
    if (!nodeId) return;
    hasUserEditedRef.current = true;
    
    // tableNodesから削除
    setTableNodes((prev) => prev.filter((node) => 
      node.node_id !== nodeId && node.label !== nodeId
    ));
    
    // tableEdgesから関連するエッジを削除
    setTableEdges((prev) => prev.filter((edge) => 
      edge.source_node_id !== nodeId && edge.target_node_id !== nodeId
    ));
    
    // tableEdgePositionsから関連するエッジ位置を削除
    setTableEdgePositions((prev) => {
      const remainingEdgeIds = new Set<string>();
      tableEdges.forEach((edge) => {
        if (edge.source_node_id !== nodeId && edge.target_node_id !== nodeId) {
          remainingEdgeIds.add(edge.edge_id);
        }
      });
      return prev.filter((pos) => remainingEdgeIds.has(pos.edge_id));
    });
    
    // tableEdgeMetacognitionから関連するメタ認知情報を削除
    setTableEdgeMetacognition((prev) => {
      const remainingEdgeIds = new Set<string>();
      tableEdges.forEach((edge) => {
        if (edge.source_node_id !== nodeId && edge.target_node_id !== nodeId) {
          remainingEdgeIds.add(edge.edge_id);
        }
      });
      return prev.filter((meta) => remainingEdgeIds.has(meta.edge_id));
    });
    
    // networkNodePositionsから削除
    setNetworkNodePositions((prev) => {
      if (!prev || typeof prev !== 'object') return prev;
      const next = { ...prev };
      // nodeIdとラベルの両方でチェック
      Object.keys(next).forEach((key) => {
        if (key === nodeId) delete next[key];
      });
      return next;
    });
    
    // standaloneNodesから削除
    setStandaloneNodes((prev) => prev.filter((label) => label !== nodeId));
    
    // nodeIdByLabelから削除
    setNodeIdByLabel((prev) => {
      const next = { ...prev };
      Object.entries(next).forEach(([label, id]) => {
        if (id === nodeId || label === nodeId) {
          delete next[label];
        }
      });
      return next;
    });
  }, [isPeerMetaCognitionMode, tableEdges, setTableNodes, setTableEdges, setTableEdgePositions, setTableEdgeMetacognition, setNetworkNodePositions, setStandaloneNodes, setNodeIdByLabel]);

  const handleNodePositionsChange = useCallback((positions: Record<string, { x: number; y: number }>) => {
    // 「メタ認知的推察活動」モード時は自分のデータを変更しない
    // refを使って最新の値を参照（キャプチャ問題を回避）
    if (isPeerMetaCognitionModeRef.current) {
      console.log('[handleNodePositionsChange] Blocked: isPeerMetaCognitionMode is on');
      return;
    }
    if (!positions || typeof positions !== 'object') return;
    hasUserEditedRef.current = true;
    const labelById = nodeLabelByIdRef.current;
    const pendingRenames = pendingLabelRenamesRef.current;
    const now = Date.now();
    const next: Record<string, { x: number; y: number }> = {};
    Object.entries(positions).forEach(([key, pos]) => {
      if (!pos || typeof pos.x !== 'number' || typeof pos.y !== 'number') return;
      const pending = pendingRenames[key];
      const resolvedLabel = (pending && pending.expiresAt > now)
        ? pending.newLabel
        : (labelById.get(key) || key);
      next[resolvedLabel] = { x: pos.x, y: pos.y };
    });
    Object.entries(pendingRenames).forEach(([oldLabel, entry]) => {
      if (!entry || entry.expiresAt <= now) {
        delete pendingRenames[oldLabel];
        return;
      }
      if (next[entry.newLabel]) {
        delete pendingRenames[oldLabel];
      }
    });
    setNetworkNodePositions(next);
  }, [setNetworkNodePositions]);

  const syncTablesFromSemanticData = useCallback((sourceSemanticData: Record<number, any[]>, force = false) => {
    const nextTables = buildTablesFromSemanticData(sourceSemanticData);
    const hasExistingTables = tableNodes.length > 0 || tableEdges.length > 0 || tableEdgePositions.length > 0 || tableEdgeMetacognition.length > 0;
    const nextEmpty = nextTables.nodes.length === 0 && nextTables.edges.length === 0;
    if (!force && !hasUserEditedRef.current && hasExistingTables && nextEmpty) {
      return;
    }
    
    // 実際にデータが変わった場合のみsetStateを呼ぶ（不要な再レンダリングを防ぐ）
    const nodesChanged = JSON.stringify(nextTables.nodes) !== JSON.stringify(tableNodes);
    const edgesChanged = JSON.stringify(nextTables.edges) !== JSON.stringify(tableEdges);
    const positionsChanged = JSON.stringify(nextTables.edgePositions) !== JSON.stringify(tableEdgePositions);
    const metacognitionChanged = JSON.stringify(nextTables.edgeMetacognition) !== JSON.stringify(tableEdgeMetacognition);
    
    if (nodesChanged) {
      setTableNodes(nextTables.nodes);
    }
    if (edgesChanged) {
      setTableEdges(nextTables.edges);
    }
    if (positionsChanged) {
      setTableEdgePositions(nextTables.edgePositions);
    }
    if (metacognitionChanged) {
      setTableEdgeMetacognition(nextTables.edgeMetacognition);
    }
  }, [buildTablesFromSemanticData, tableNodes, tableEdges, tableEdgePositions, tableEdgeMetacognition]);

  // semanticDataが変更されたときにtable系のステートを同期
  // 以前は hasSemanticRows && !hasTables の条件でのみ同期していたが、
  // これだと新しいエッジがsemanticDataに追加されてもtableEdgesに反映されず、DBに保存されなかった
  useEffect(() => {
    const hasSemanticRows = Object.values(semanticData || {}).some((rows: any) => Array.isArray(rows) && rows.length > 0);
    if (hasSemanticRows) {
      // semanticDataからテーブルを再構築（強制同期）
      syncTablesFromSemanticData(semanticData, true);
    }
  }, [semanticData, syncTablesFromSemanticData]);

  useEffect(() => {
    if (!Array.isArray(standaloneNodes) || standaloneNodes.length === 0) return;
    const nextIdOverrides: Record<string, string> = {};
    standaloneNodes.forEach((label) => {
      const key = String(label || '').trim();
      if (!key) return;
      if (!nodeIdByLabel[key]) {
        nextIdOverrides[key] = generateNodeId();
      }
    });
    if (Object.keys(nextIdOverrides).length > 0) {
      setNodeIdByLabel((prev) => ({ ...prev, ...nextIdOverrides }));
    }
    setTableNodes((prev) => {
      const next = [...prev];
      const existingLabels = new Set(prev.map((node) => String(node?.label || '').trim()));
      standaloneNodes.forEach((label) => {
        const key = String(label || '').trim();
        if (!key || existingLabels.has(key)) return;
        const pos = networkNodePositions && typeof networkNodePositions === 'object' ? (networkNodePositions as any)[key] : null;
        const nodeId = nodeIdByLabel[key] || nextIdOverrides[key] || generateNodeId();
        next.push({
          node_id: nodeId,
          label: key,
          x: pos && typeof pos.x === 'number' ? pos.x : undefined,
          y: pos && typeof pos.y === 'number' ? pos.y : undefined
        });
        existingLabels.add(key);
      });
      return next;
    });
  }, [standaloneNodes, nodeIdByLabel, networkNodePositions]);


  const normalizedDbPayload = useMemo(() => {
    const baseMarkdown = markdown && String(markdown).trim() !== ''
      ? markdown
      : slidesToMarkdown(slides || []);
    const phase = Number.isFinite(currentPhase) ? currentPhase : 0;
    return {
      nodes: tableNodes.map((node) => ({ ...node, phase })),
      edges: tableEdges.map((edge) => ({ ...edge, phase })),
      edgePositions: tableEdgePositions.map((pos) => ({ ...pos, phase })),
      edgeMetacognition: tableEdgeMetacognition.map((meta) => ({ ...meta, phase })),
      markdownLines: baseMarkdown
        .split(/\r?\n/)
        .map((line, index) => ({
          line_number: index + 1,
          content: line,
          phase
        }))
    };
  }, [tableNodes, tableEdges, tableEdgePositions, tableEdgeMetacognition, markdown, slides, currentPhase]);
  const nodePositionsFromTables = useMemo(() => {
    const map: Record<string, { x: number; y: number }> = {};
    if (networkNodePositions && typeof networkNodePositions === 'object') {
      Object.entries(networkNodePositions).forEach(([label, pos]) => {
        if (!label) return;
        if (pos && typeof pos.x === 'number' && typeof pos.y === 'number') {
          map[label] = { x: pos.x, y: pos.y };
        }
      });
    }
    (tableNodes || []).forEach((node) => {
      const label = String(node?.label || '').trim();
      if (!label) return;
      if (typeof node.x === 'number' && typeof node.y === 'number') {
        map[label] = { x: node.x, y: node.y };
      }
    });
    return map;
  }, [tableNodes, networkNodePositions]);
  const peerSemanticDataFromTables = useMemo(() => {
    return buildSemanticDataFromNormalizedTables(
      peerTableNodes || [],
      peerTableEdges || [],
      peerTableEdgePositions || [],
      peerTableEdgeMetacognition || []
    );
  }, [peerTableNodes, peerTableEdges, peerTableEdgePositions, peerTableEdgeMetacognition]);

  const [isPeerInferenceUserModalOpen, setIsPeerInferenceUserModalOpen] = useState(false);
  const peerInferenceUserPendingRef = useRef(false);
  const previousComparisonActivityModeRef = useRef(isComparisonActivityMode);
  const getInferenceSourceData = useCallback(() => {
    // 「メタ認知的推察活動」モードの場合は、他者のデータのみを返す（自分のデータは混ぜない）
    if (isPeerMetaCognitionMode) {
      if (peerSemanticDataFromTables && Object.keys(peerSemanticDataFromTables).length > 0) {
        return peerSemanticDataFromTables;
      }
      if (peerSemanticData && Object.keys(peerSemanticData).length > 0) {
        return peerSemanticData;
      }
      // 他者のデータがない場合は空を返す（自分のデータを返さない）
      return {};
    }
    // 比較活動モードの場合も他者のデータを優先
    if (isComparisonActivityMode) {
      if (peerSemanticDataFromTables && Object.keys(peerSemanticDataFromTables).length > 0) {
        return peerSemanticDataFromTables;
      }
      if (peerSemanticData && Object.keys(peerSemanticData).length > 0) {
        return peerSemanticData;
      }
    }
    return editorSemanticData;
  }, [isPeerMetaCognitionMode, isComparisonActivityMode, peerSemanticDataFromTables, peerSemanticData, editorSemanticData]);

  useEffect(() => {
    let isCancelled = false;
    const loadIncomingPeerInferences = async () => {
      if (!isPeerInferenceResultDisplayMode || !username || !peerInferenceAuthorFilter) {
        if (!isCancelled) {
          setIncomingPeerInferenceRows([]);
          setIsPeerInferenceResultLoading(false);
        }
        return;
      }
      setIsPeerInferenceResultLoading(true);
      try {
        const response = await loadPeerTripleRecordsApi(peerInferenceAuthorFilter, username);
        if (response?.success && Array.isArray(response.records)) {
          const normalized = response.records.map((record) => ({
            ownUsername: record.ownUsername,
            peerUsername: record.peerUsername,
            tripleId: record.tripleId,
            slideIndex: typeof record.slideIndex === 'number' ? record.slideIndex : undefined,
            startLine: typeof record.startLine === 'number' ? record.startLine : undefined,
            endLine: typeof record.endLine === 'number' ? record.endLine : undefined,
            subject: record.subject || '',
            subjectPosition: typeof record.subjectPosition === 'number' ? record.subjectPosition : undefined,
            predicate: record.predicate || '',
            object: record.object || '',
            objectPosition: typeof record.objectPosition === 'number' ? record.objectPosition : undefined,
            visibility: record.visibility || '',
            metaCognition: record.metaCognition || '',
            metaCognition1: record.metaCognition1 || '',
            metaCognition2: record.metaCognition2 || '',
            metaCognition3: record.metaCognition3 || '',
            isInference: true,
            createdAt: record.createdAt,
            updatedAt: record.updatedAt
          }));
          if (!isCancelled) {
            setIncomingPeerInferenceRows(normalized);
          }
          return;
        }
        const rows = await loadPeerTripleRecordsTargetingUser(
          username,
          peerInferenceAuthorFilter || undefined
        );
        if (!isCancelled) {
          setIncomingPeerInferenceRows(rows);
        }
      } catch (error) {
        console.warn('[MelageEditor] Failed to load incoming peer inference rows', error);
        if (!isCancelled) {
          setIncomingPeerInferenceRows([]);
        }
      } finally {
        if (!isCancelled) {
          setIsPeerInferenceResultLoading(false);
        }
      }
    };
    loadIncomingPeerInferences();
    return () => {
      isCancelled = true;
    };
  }, [
    isPeerInferenceResultDisplayMode,
    username,
    peerInferenceAuthorFilter
  ]);

  useEffect(() => {
    let isCancelled = false;
    const loadPeerInferenceCandidates = async () => {
      if (!isPeerInferenceUserModalOpen || !username) {
        return;
      }
      try {
        const merged = new Map<string, { username: string; createdAt: string }>();
        const response = await loadPeerInferenceAuthorsApi(username);
        if (response?.success && Array.isArray(response.users)) {
          response.users.forEach((user) => {
            if (!user?.username) {
              return;
            }
            merged.set(user.username, {
              username: user.username,
              createdAt: user.createdAt || ''
            });
          });
        }
        const localCandidates = await loadPeerInferenceAuthorsForUser(username);
        localCandidates.forEach((user) => {
          if (!user?.username) {
            return;
          }
          if (!merged.has(user.username)) {
            merged.set(user.username, user);
          }
        });
        if (!isCancelled) {
          setPeerInferenceCandidates(Array.from(merged.values()));
        }
      } catch (error) {
        console.warn('[MelageEditor] Failed to load peer inference candidates', error);
        if (!isCancelled) {
          setPeerInferenceCandidates([]);
        }
      }
    };
    loadPeerInferenceCandidates();
    return () => {
      isCancelled = true;
    };
  }, [isPeerInferenceUserModalOpen, username]);

  useEffect(() => {
    if (isMetaCognitionActivityMode !== isComparisonActivityMode) {
      setIsMetaCognitionActivityMode(isComparisonActivityMode);
    }
  }, [isComparisonActivityMode, isMetaCognitionActivityMode]);
  useEffect(() => {
    if (isComparisonActivityMode && isPeerComparisonJsonMode) {
      setIsComparisonActivityMode(false);
    }
  }, [isComparisonActivityMode, isPeerComparisonJsonMode]);
  useEffect(() => {
    if (!isPeerComparisonJsonMode && isPeerComparisonJsonImportMode) {
      setIsPeerComparisonJsonImportMode(false);
    }
  }, [isPeerComparisonJsonMode, isPeerComparisonJsonImportMode]);

  const isViewingPeerMetaKnowledge = Boolean(
    isPeerMetaKnowledgeDisplayMode &&
    ((isComparisonActivityMode && comparisonActivityUser) ||
      (isPeerMetaCognitionMode && peerMetaCognitionUser))
  );
  const shouldHidePeerMetaNotes = Boolean(isPeerMetaCognitionMode);
  const activeRowMetaNotes = useMemo(() => {
    const normalizeAreaNotes = (source?: Record<number, { goal: string; means: string; reason: string }>) => {
      if (!source) {
        return undefined;
      }
      const normalized: Record<number, { goal: string; means: string; reason: string }> = {};
      for (let idx = 0; idx < META_COGNITION_AREA_COUNT; idx += 1) {
        const entry = source[idx] || { goal: '', means: '', reason: '' };
        normalized[idx] = {
          goal: entry.goal || '',
          means: entry.means || '',
          reason: entry.reason || ''
        };
      }
      return normalized;
    };

    const buildRepeatedNotes = (note: { goal: string; means: string; reason: string }) => {
      const repeated: Record<number, { goal: string; means: string; reason: string }> = {};
      for (let idx = 0; idx < META_COGNITION_AREA_COUNT; idx += 1) {
        repeated[idx] = {
          goal: note.goal || '',
          means: note.means || '',
          reason: note.reason || ''
        };
      }
      return repeated;
    };

    const isPeerInferenceContext = Boolean(
      isComparisonActivityMode &&
      isMetaCognitionActivityMode &&
      comparisonActivityUser
    );

    // 「メタ認知的推察活動」モードの場合も自分の推論結果を使用
    const isPeerMetaCognitionContext = Boolean(
      isPeerMetaCognitionMode &&
      peerMetaCognitionUser
    );

    // First try to use tripleId from context menu to look up notes directly
    const tripleFromMenu = metaCognitionContextMenu?.tripleId;
    void 0 && console.debug('[activeRowMetaNotes] tripleFromMenu=', tripleFromMenu, 'activeRowContext=', activeRowContext, 'metaNotesByTriple size=', metaNotesByTriple.size);

    const resolvedRow = (() => {
      if (!activeRowContext) {
        return undefined;
      }
      const sourceData = (isPeerInferenceContext || isPeerMetaCognitionContext) ? getInferenceSourceData() : editorSemanticData;
      const slideRows = sourceData[activeRowContext.slideIndex];
      if (!slideRows) {
        return undefined;
      }
      return slideRows[activeRowContext.rowIndex];
    })();

    const derivedTripleId = (() => {
      if (tripleFromMenu) {
        return String(tripleFromMenu);
      }
      if (resolvedRow && activeRowContext) {
        return String(
          resolvedRow.tripleId ??
          resolvedRow.triple_id ??
          resolvedRow.id ??
          `${activeRowContext.slideIndex}-${activeRowContext.rowIndex}`
        );
      }
      return null;
    })();

    // 「メタ認知的推察活動」モードの場合は自分の推論結果を返す
    if (isPeerMetaCognitionContext && derivedTripleId) {
      const inferenceNote = metaInferenceNoteByTriple.get(derivedTripleId) || { goal: '', means: '', reason: '' };
      return buildRepeatedNotes(inferenceNote);
    }

    if (isPeerMetaCognitionContext) {
      return buildRepeatedNotes({ goal: '', means: '', reason: '' });
    }

    if (isPeerInferenceContext && derivedTripleId) {
      const inferenceNote = metaInferenceNoteByTriple.get(derivedTripleId) || { goal: '', means: '', reason: '' };
      return buildRepeatedNotes(inferenceNote);
    }

    if (isPeerInferenceContext) {
      return buildRepeatedNotes({ goal: '', means: '', reason: '' });
    }

    if (tripleFromMenu) {
      const notesFromMap = metaNotesByTriple.get(String(tripleFromMenu));
      void 0 && console.debug('[activeRowMetaNotes] notesFromMap=', notesFromMap);
      if (notesFromMap) {
        return normalizeAreaNotes(notesFromMap);
      }
    }

    // Direct notes from resolved row
    void 0 && console.debug('[activeRowMetaNotes] resolvedRow=', resolvedRow, 'derivedTripleId=', derivedTripleId);
    if (resolvedRow?.metaNotes) {
      return normalizeAreaNotes(resolvedRow.metaNotes);
    }

    // Fallback: look up by derived triple ID
    if (derivedTripleId) {
      const notesFromMap = metaNotesByTriple.get(derivedTripleId);
      if (notesFromMap) {
        return normalizeAreaNotes(notesFromMap);
      }
    }

    return undefined;
  }, [
    activeRowContext,
    editorSemanticData,
    isComparisonActivityMode,
    isMetaCognitionActivityMode,
    comparisonActivityUser,
    isPeerMetaCognitionMode,
    peerMetaCognitionUser,
    getInferenceSourceData,
    metaInferenceNoteByTriple,
    metaCognitionContextMenu,
    metaNotesByTriple
  ]);

  const activeRowPeerMetaNotes = useMemo(() => {
    console.log('[activeRowPeerMetaNotes] isViewingPeerMetaKnowledge=', isViewingPeerMetaKnowledge, 'isPeerMetaCognitionMode=', isPeerMetaCognitionMode, 'isComparisonActivityMode=', isComparisonActivityMode, 'peerTableEdgeMetacognition.length=', peerTableEdgeMetacognition?.length);
    if (!isViewingPeerMetaKnowledge) {
      return undefined;
    }
    
    // tripleIdを解決する
    const tripleFromMenu = metaCognitionContextMenu?.tripleId;
    let resolvedTripleId = tripleFromMenu;
    let resolvedRow: any = undefined;
    
    // metaCognitionContextMenuにtripleIdがない場合、activeRowContextから取得
    if (activeRowContext) {
      const slideRows = editorSemanticData[activeRowContext.slideIndex];
      if (Array.isArray(slideRows)) {
        const targetRow = slideRows[activeRowContext.rowIndex];
        if (targetRow) {
          resolvedRow = targetRow;
          if (!resolvedTripleId) {
            resolvedTripleId = getRowTripleId(targetRow, activeRowContext.slideIndex, activeRowContext.rowIndex);
          }
        }
      }
    }
    console.log('[activeRowPeerMetaNotes] resolvedTripleId=', resolvedTripleId, 'resolvedRow=', resolvedRow);
    
    // 「メタ認知的推察活動」モードの場合、peerTableEdgeMetacognitionから取得
    if (isPeerMetaCognitionMode && peerTableEdgeMetacognition && peerTableEdgeMetacognition.length > 0 && resolvedTripleId) {
      const peerMeta = peerTableEdgeMetacognition.find((m) => m.edge_id === resolvedTripleId);
      console.log('[activeRowPeerMetaNotes] peerMeta from peerTableEdgeMetacognition=', peerMeta);
      if (peerMeta && (peerMeta.meta1 || peerMeta.meta2 || peerMeta.meta3)) {
        // meta_textに基づいてareaIndexを取得（カンマ区切りの数値）
        const areaIndices = peerMeta.meta_text
          ? String(peerMeta.meta_text).split(',').map((v) => parseInt(v.trim(), 10) - 1).filter((n) => !Number.isNaN(n) && n >= 0)
          : [];
        // 各areaIndexに対してメタ認知ノートを設定
        const notes: Record<number, { goal: string; means: string; reason: string }> = {};
        if (areaIndices.length > 0) {
          areaIndices.forEach((idx) => {
            notes[idx] = {
              goal: peerMeta.meta1 || '',
              means: peerMeta.meta2 || '',
              reason: peerMeta.meta3 || ''
            };
          });
        } else {
          // meta_textがない場合は全エリアに同じ内容を設定
          for (let i = 0; i < META_COGNITION_AREA_COUNT; i++) {
            notes[i] = {
              goal: peerMeta.meta1 || '',
              means: peerMeta.meta2 || '',
              reason: peerMeta.meta3 || ''
            };
          }
        }
        return notes;
      }
    }
    
    // 「比較活動」モードまたは通常モードの場合、editorSemanticDataのmetaNotesを他者の情報として使用
    // （比較活動モードでは editorSemanticData が他者のデータになっている場合がある）
    if (resolvedRow && resolvedRow.metaNotes) {
      console.log('[activeRowPeerMetaNotes] Using resolvedRow.metaNotes=', resolvedRow.metaNotes);
      const normalizedNotes: Record<number, { goal: string; means: string; reason: string }> = {};
      for (let idx = 0; idx < META_COGNITION_AREA_COUNT; idx++) {
        const entry = resolvedRow.metaNotes[idx];
        if (entry && (entry.goal || entry.means || entry.reason)) {
          normalizedNotes[idx] = {
            goal: entry.goal || '',
            means: entry.means || '',
            reason: entry.reason || ''
          };
        }
      }
      if (Object.keys(normalizedNotes).length > 0) {
        return normalizedNotes;
      }
    }
    
    // peerMetaNotesから取得（フォールバック）
    if (resolvedRow && resolvedRow.peerMetaNotes) {
      console.log('[activeRowPeerMetaNotes] Using resolvedRow.peerMetaNotes=', resolvedRow.peerMetaNotes);
      return resolvedRow.peerMetaNotes as Record<number, { goal: string; means: string; reason: string }>;
    }
    
    return undefined;
  }, [isViewingPeerMetaKnowledge, activeRowContext, editorSemanticData, isPeerMetaCognitionMode, isComparisonActivityMode, peerTableEdgeMetacognition, metaCognitionContextMenu, getRowTripleId]);
  const activePeerInferenceContext = useMemo(() => {
    if (!isPeerInferenceResultDisplayMode) {
      return undefined;
    }
    if (!activeRowContext) {
      return undefined;
    }
    const slideRows = editorSemanticData[activeRowContext.slideIndex];
    if (!Array.isArray(slideRows)) {
      return undefined;
    }
    const targetRow = slideRows[activeRowContext.rowIndex];
    if (!targetRow) {
      return undefined;
    }
    const tripleId = getRowTripleId(targetRow, activeRowContext.slideIndex, activeRowContext.rowIndex);
    const info = incomingPeerInferenceNotesByTriple.get(tripleId);
    if (!info) {
      return undefined;
    }
    const indices = info.areaIndices.length > 0
      ? info.areaIndices
      : Array.from({ length: META_COGNITION_AREA_COUNT }, (_, idx) => idx);
    const areaNotes: Record<number, { goal: string; means: string; reason: string }> = {};
    indices.forEach((idx) => {
      areaNotes[idx] = { ...info.note };
    });
    return {
      notes: areaNotes,
      author: info.author || null,
      areaIndices: indices
    };
  }, [
    isPeerInferenceResultDisplayMode,
    activeRowContext,
    editorSemanticData,
    incomingPeerInferenceNotesByTriple
  ]);
  const jsonImportInputRef = useRef<HTMLInputElement | null>(null);
  const peerComparisonInputRef = useRef<HTMLInputElement | null>(null);
  const DIVIDER_HEIGHT = 8;
  const handleVerticalResize = useCallback((delta: number) => {
    // delta is px change; adjust metaPanelHeight and semanticEditorHeight accordingly
    setMetaPanelHeight(prev => Math.max(0, prev + delta));
    setSemanticEditorHeight(prev => Math.max(0, prev - delta));
  }, []);

  useLayoutEffect(() => {
    const wasVisible = prevMetaPanelVisibleRef.current;
    prevMetaPanelVisibleRef.current = isMetaPanelVisible;
    if (!isMetaPanelVisible || wasVisible) return;
    const fallbackWidth = Math.min(metaPanelWidth, window.innerWidth * 0.9);
    const fallbackHeight = Math.min(Math.max(metaPanelHeight, 240), window.innerHeight * 0.7);
    const width = metaPanelRef.current?.offsetWidth || fallbackWidth;
    const height = metaPanelRef.current?.offsetHeight || fallbackHeight;
    const x = Math.max(8, Math.round((window.innerWidth - width) / 2));
    const y = Math.max(8, Math.round((window.innerHeight - height) / 2));
    setMetaPanelPosition({ x, y });
  }, [isMetaPanelVisible, metaPanelHeight, metaPanelWidth]);

  const syncMetaPanelSize = useCallback(() => {
    const el = metaPanelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nextWidth = Math.round(rect.width);
    const nextHeight = Math.round(rect.height);
    if (nextWidth > 0) setMetaPanelWidth(nextWidth);
    if (nextHeight > 0) setMetaPanelHeight(nextHeight);
  }, []);

  const startMetaPanelDrag = useCallback((event: React.MouseEvent) => {
    if (!metaPanelRef.current) return;
    event.preventDefault();
    const rect = metaPanelRef.current.getBoundingClientRect();
    const offsetX = event.clientX - rect.left;
    const offsetY = event.clientY - rect.top;

    const handleMove = (moveEvent: MouseEvent) => {
      if (!metaPanelRef.current) return;
      const panelRect = metaPanelRef.current.getBoundingClientRect();
      const panelWidth = panelRect.width;
      const panelHeight = panelRect.height;
      let nextX = moveEvent.clientX - offsetX;
      let nextY = moveEvent.clientY - offsetY;
      const maxX = window.innerWidth - panelWidth - 8;
      const maxY = window.innerHeight - panelHeight - 8;
      nextX = Math.min(Math.max(8, nextX), Math.max(8, maxX));
      nextY = Math.min(Math.max(8, nextY), Math.max(8, maxY));
      setMetaPanelPosition({ x: nextX, y: nextY });
    };

    const handleUp = () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
  }, []);

  const startMetaPanelResize = useCallback((event: React.MouseEvent, mode: 'right' | 'bottom' | 'corner') => {
    if (!metaPanelRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = metaPanelRef.current.getBoundingClientRect();
    const startX = event.clientX;
    const startY = event.clientY;
    const startWidth = rect.width;
    const startHeight = rect.height;

    const handleMove = (moveEvent: MouseEvent) => {
      let nextWidth = startWidth;
      let nextHeight = startHeight;
      if (mode === 'right' || mode === 'corner') {
        nextWidth = startWidth + (moveEvent.clientX - startX);
      }
      if (mode === 'bottom' || mode === 'corner') {
        nextHeight = startHeight + (moveEvent.clientY - startY);
      }
      const minW = 280;
      const minH = 220;
      const maxW = window.innerWidth * 0.9;
      const maxH = window.innerHeight * 0.7;
      nextWidth = Math.min(Math.max(minW, nextWidth), Math.max(minW, maxW));
      nextHeight = Math.min(Math.max(minH, nextHeight), Math.max(minH, maxH));
      setMetaPanelWidth(Math.round(nextWidth));
      setMetaPanelHeight(Math.round(nextHeight));
    };

    const handleUp = () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
  }, []);

  const handleSemanticTableViewToggle = useCallback((view: SemanticTableViewMode) => {
    setIsSemanticTableVisible((prevVisible) => {
      const isSameView = semanticTableView === view;
      return isSameView ? !prevVisible : true;
    });
    setSemanticTableView((prevView) => (prevView === view ? prevView : view));
  }, [semanticTableView]);

  const syncPeerInferenceRecordsFromServer = useCallback(async (
    ownUser?: string | null,
    peerUser?: string | null,
    localRecordsByTriple?: Map<string, PeerTripleRecord>
  ): Promise<PeerTripleRecord[]> => {
    if (!ownUser || !peerUser) {
      return [];
    }
    try {
      const response = await loadPeerTripleRecordsApi(ownUser, peerUser);
      if (!response?.success || !Array.isArray(response.records)) {
        if (response?.error) {
          console.warn('[MelageEditor] Failed to load peer inference records from server:', response.error);
        }
        return [];
      }
      const normalized = response.records.map((record) => ({
        ownUsername: record.ownUsername,
        peerUsername: record.peerUsername,
        tripleId: record.tripleId,
        slideIndex: typeof record.slideIndex === 'number' ? record.slideIndex : undefined,
        startLine: typeof record.startLine === 'number' ? record.startLine : undefined,
        endLine: typeof record.endLine === 'number' ? record.endLine : undefined,
        subject: record.subject || '',
        subjectPosition: typeof record.subjectPosition === 'number' ? record.subjectPosition : undefined,
        predicate: record.predicate || '',
        object: record.object || '',
        objectPosition: typeof record.objectPosition === 'number' ? record.objectPosition : undefined,
        visibility: record.visibility === 'explicit' || record.visibility === 'implicit'
          ? record.visibility
          : undefined,
        metaCognition: record.metaCognition || '',
        metaCognition1: record.metaCognition1 || '',
        metaCognition2: record.metaCognition2 || '',
        metaCognition3: record.metaCognition3 || '',
        createdAt: record.createdAt,
        updatedAt: record.updatedAt
      } as PeerTripleRecord));

      for (const record of normalized) {
        const localRecord = localRecordsByTriple?.get(record.tripleId);
        if (localRecord) {
          const localUpdatedAt = localRecord.updatedAt ? new Date(localRecord.updatedAt).getTime() : NaN;
          const serverUpdatedAt = record.updatedAt ? new Date(record.updatedAt).getTime() : NaN;
          if (Number.isFinite(localUpdatedAt) && Number.isFinite(serverUpdatedAt)) {
            if (localUpdatedAt >= serverUpdatedAt) {
              continue;
            }
          } else {
            // Prefer local edits when timestamps are missing.
            continue;
          }
        }
        await savePeerTripleRecord({
          ...record,
          isInference: true
        });
      }
      return normalized;
    } catch (error) {
      console.warn('[MelageEditor] Failed to sync peer inference records from server', error);
      return [];
    }
  }, []);

  const buildBaseMetaInferenceRows = useCallback((ownUser?: string | null, peerUser?: string | null): PeerTripleRecord[] => {
    const canBuild = (isComparisonActivityMode || isPeerMetaCognitionMode) && peerUser;
    if (!canBuild) {
      return [];
    }

    const sourceData = getInferenceSourceData();

    const rows: PeerTripleRecord[] = [];
    Object.entries(sourceData || {}).forEach(([slideIdx, slideRows]) => {
      const slideIndex = Number(slideIdx);
      if (!Array.isArray(slideRows)) {
        return;
      }
      slideRows.forEach((row, rowIndex) => {
        if (!row) return;
        const tripleId = getRowTripleId(row, slideIndex, rowIndex);
        // 注意: 他者のlineRanges（primaryRange）は初期値として使用しない
        // ユーザー自身が対応付けを行うまでは0のまま
        rows.push({
          ownUsername: ownUser || '',
          peerUsername: peerUser,
          tripleId,
          slideIndex,
          startLine: 0,
          endLine: 0,
          subject: String(row.subject ?? row.subject_text ?? ''),
          subjectPosition: Number(row.subjectPosition ?? row.subject_position ?? 0) || 0,
          predicate: String(row.predicate ?? row.relation ?? ''),
          object: String(row.object ?? row.object_text ?? ''),
          objectPosition: Number(row.objectPosition ?? row.object_position ?? 0) || 0,
          visibility: '',
          metaCognition: '',
          metaCognition1: '',
          metaCognition2: '',
          metaCognition3: ''
        });
      });
    });
    return rows;
  }, [isComparisonActivityMode, isPeerMetaCognitionMode, getInferenceSourceData]);

  const refreshMetaInferenceRows = useCallback(async (ownUser?: string | null, peerUser?: string | null) => {
    const requestId = latestMetaInferenceRefreshIdRef.current + 1;
    latestMetaInferenceRefreshIdRef.current = requestId;

    const applyRows = (rows: PeerTripleRecord[]) => {
      if (latestMetaInferenceRefreshIdRef.current === requestId) {
        setMetaInferenceRows(rows);
      }
    };

    const baseRows = buildBaseMetaInferenceRows(ownUser, peerUser);
    const localRecordMap = new Map<string, PeerTripleRecord>();
    metaInferenceRowsRef.current.forEach((record) => {
      if (record?.tripleId) {
        localRecordMap.set(record.tripleId, record);
      }
    });
    if (!ownUser || !peerUser) {
      applyRows(baseRows);
      return;
    }
    try {
      const serverRecords = await syncPeerInferenceRecordsFromServer(ownUser, peerUser, localRecordMap);
      if (!serverRecords.length) {
        if (localRecordMap.size > 0) {
          applyRows([...baseRows, ...Array.from(localRecordMap.values())]);
        } else {
          applyRows(baseRows);
        }
        return;
      }
      const recordMap = new Map(serverRecords.map(record => [record.tripleId, record]));
      const localOnlyMap = new Map(localRecordMap);
      const merged: PeerTripleRecord[] = baseRows.map((row) => {
        const stored = recordMap.get(row.tripleId) || localOnlyMap.get(row.tripleId);
        const localRecord = localRecordMap.get(row.tripleId);
        // pendingMetaInferenceAttributesの値を優先（最新のローカル変更を保持）
        const pendingAttrs = pendingMetaInferenceAttributesRef.current.get(row.tripleId);
        if (!stored && !pendingAttrs) {
          return row;
        }
        recordMap.delete(row.tripleId);
        localOnlyMap.delete(row.tripleId);
        const hasStoredStart = typeof stored?.startLine === 'number' && stored.startLine > 0;
        const hasStoredEnd = typeof stored?.endLine === 'number' && stored.endLine > 0;
        const hasLocalStart = typeof localRecord?.startLine === 'number' && localRecord.startLine > 0;
        const hasLocalEnd = typeof localRecord?.endLine === 'number' && localRecord.endLine > 0;
        const hasPendingStart = typeof pendingAttrs?.startLine === 'number' && pendingAttrs.startLine > 0;
        const hasPendingEnd = typeof pendingAttrs?.endLine === 'number' && pendingAttrs.endLine > 0;
        const resolvedVisibility = pendingAttrs?.visibility 
          || (typeof stored?.visibility === 'string' && stored.visibility.trim() !== '' ? stored.visibility : '')
          || localRecord?.visibility 
          || row.visibility 
          || '';
        // pendingAttrsを最優先、次にstored、最後にlocalRecordの順で値を解決
        const resolvedStartLine = hasPendingStart
          ? pendingAttrs.startLine
          : (hasStoredStart ? stored!.startLine : (hasLocalStart ? localRecord!.startLine : row.startLine));
        const resolvedEndLine = hasPendingEnd
          ? pendingAttrs.endLine
          : (hasStoredEnd ? stored!.endLine : (hasLocalEnd ? localRecord!.endLine : row.endLine));
        // selectedLinesもpendingAttrsを最優先
        const resolvedSelectedLines = pendingAttrs?.selectedLines 
          || stored?.selectedLines 
          || localRecord?.selectedLines 
          || row.selectedLines 
          || '';
        return {
          ...row,
          slideIndex: pendingAttrs?.slideIndex ?? (typeof stored?.slideIndex === 'number' ? stored.slideIndex : row.slideIndex),
          startLine: resolvedStartLine,
          endLine: resolvedEndLine,
          selectedLines: resolvedSelectedLines,
          visibility: resolvedVisibility,
          metaCognition: stored?.metaCognition || row.metaCognition || '',
          metaCognition1: stored?.metaCognition1 || '',
          metaCognition2: stored?.metaCognition2 || '',
          metaCognition3: stored?.metaCognition3 || '',
          createdAt: stored?.createdAt,
          updatedAt: stored?.updatedAt
        };
      });

      const orphanStoredRecords: PeerTripleRecord[] = Array.from(recordMap.values()).map((record) => ({
        ownUsername: record.ownUsername,
        peerUsername: record.peerUsername,
        tripleId: record.tripleId,
        slideIndex: typeof record.slideIndex === 'number' ? record.slideIndex : undefined,
        startLine: typeof record.startLine === 'number' && record.startLine > 0 ? record.startLine : undefined,
        endLine: typeof record.endLine === 'number' && record.endLine > 0 ? record.endLine : undefined,
        selectedLines: record.selectedLines || '',
        subject: record.subject || '',
        subjectPosition: typeof record.subjectPosition === 'number' ? record.subjectPosition : undefined,
        predicate: record.predicate || '',
        object: record.object || '',
        objectPosition: typeof record.objectPosition === 'number' ? record.objectPosition : undefined,
        visibility: typeof record.visibility === 'string' ? record.visibility : '',
        metaCognition: record.metaCognition || '',
        metaCognition1: record.metaCognition1 || '',
        metaCognition2: record.metaCognition2 || '',
        metaCognition3: record.metaCognition3 || '',
        createdAt: record.createdAt,
        updatedAt: record.updatedAt
      }));
      const orphanLocalRecords: PeerTripleRecord[] = Array.from(localOnlyMap.values()).map((record) => ({
        ...record
      }));

      applyRows([...merged, ...orphanStoredRecords, ...orphanLocalRecords]);
    } catch (error) {
      console.warn('[MelageEditor] Failed to load peer inference rows', error);
      applyRows(baseRows);
    }
  }, [buildBaseMetaInferenceRows, syncPeerInferenceRecordsFromServer, setMetaInferenceRows]);

  useEffect(() => {
    const targetUser = isPeerMetaCognitionMode ? peerMetaCognitionUser : comparisonActivityUser;
    refreshMetaInferenceRows(username, targetUser);
  }, [username, comparisonActivityUser, peerMetaCognitionUser, isPeerMetaCognitionMode, refreshMetaInferenceRows]);

  const persistMetaInferenceVisibility = useCallback(async (
    mode: 'explicit' | 'implicit',
    context: {
      slideIndex: number;
      rowIndex: number;
      lineRanges?: Array<{ start: number; end: number }>;
      tripleId?: string | null;
      lineSelectionSlideIndex?: number | null;
    }
  ) => {
    const targetPeerUser = isComparisonActivityMode
      ? comparisonActivityUser
      : (isPeerMetaCognitionMode ? peerMetaCognitionUser : null);
    if (!targetPeerUser) {
      return false;
    }
    if (!isMetaCognitionActivityMode && !isPeerMetaCognitionMode) {
      return false;
    }
    if (!username) {
      console.warn('[MelageEditor] Cannot persist inference visibility without username');
      return false;
    }
    if (!context || context.slideIndex == null || context.rowIndex == null) {
      return false;
    }
    const sourceData = getInferenceSourceData();
    const rowSlideIndex = context.slideIndex;
    const rowIndex = context.rowIndex;
    const selectionSlideIndex = typeof context.lineSelectionSlideIndex === 'number'
      ? context.lineSelectionSlideIndex
      : rowSlideIndex;
    const slideRows = sourceData[rowSlideIndex];
    if (!Array.isArray(slideRows) || !slideRows[rowIndex]) {
      return false;
    }
    const targetRow = slideRows[rowIndex];
    const tripleId = context.tripleId || getRowTripleId(targetRow, rowSlideIndex, rowIndex);

    const inferenceNote = metaInferenceNoteByTriple.get(tripleId) || { goal: '', means: '', reason: '' };

    // 既存の選択行を取得（refを使用して最新の値を参照）
    const existingAttrs = pendingMetaInferenceAttributesRef.current.get(tripleId);
    const existingRow = metaInferenceRowsRef.current.find(row => row.tripleId === tripleId);
    const existingSelectedLines = existingAttrs?.selectedLines ?? existingRow?.selectedLines ?? '';
    
    // 既存のstartLine/endLineを取得（selectedLinesがない場合の後方互換性用）
    const existingStartLine = existingAttrs?.startLine ?? existingRow?.startLine ?? 0;
    const existingEndLine = existingAttrs?.endLine ?? existingRow?.endLine ?? 0;
    
    // 既存の選択行をSetに変換
    const selectedLinesSet = new Set<number>();
    if (existingSelectedLines) {
      // selectedLinesがある場合はそれを使用
      existingSelectedLines.split(',').forEach(s => {
        const n = parseInt(s, 10);
        if (!isNaN(n) && n > 0) selectedLinesSet.add(n);
      });
    } else if (existingStartLine > 0) {
      // selectedLinesがない場合は、既存のstartLineのみを追加
      // （後方互換性: 範囲全体ではなく開始行のみを追加して、古いデータを単一行として扱う）
      selectedLinesSet.add(existingStartLine);
    }
    
    console.log('[persistMetaInferenceVisibility] Existing data:', {
      tripleId,
      existingAttrs,
      existingRow: existingRow ? { selectedLines: existingRow.selectedLines, startLine: existingRow.startLine, endLine: existingRow.endLine } : null,
      existingSelectedLines,
      existingStartLine,
      existingEndLine,
      initialSelectedLinesSet: Array.from(selectedLinesSet),
      pendingMapSize: pendingMetaInferenceAttributesRef.current.size,
      rowsRefLength: metaInferenceRowsRef.current.length
    });
    
    // 新しい選択行を取得してSetに追加
    if (Array.isArray(context.lineRanges) && context.lineRanges.length > 0) {
      context.lineRanges.forEach((range) => {
        if (typeof range.start === 'number' && typeof range.end === 'number') {
          const startLine = Math.min(range.start, range.end);
          const endLine = Math.max(range.start, range.end);
          for (let i = startLine; i <= endLine; i++) {
            selectedLinesSet.add(i);
          }
        }
      });
    }
    
    // Setをソートしてカンマ区切り文字列に変換
    const selectedLinesArray = Array.from(selectedLinesSet).sort((a, b) => a - b);
    const selectedLines = selectedLinesArray.join(',');
    
    // startLine/endLineは後方互換性のため、最小値と最大値を設定
    const startLine = selectedLinesArray.length > 0 ? Math.min(...selectedLinesArray) : 0;
    const endLine = selectedLinesArray.length > 0 ? Math.max(...selectedLinesArray) : 0;
    
    console.log('[persistMetaInferenceVisibility] New selected lines:', {
      contextLineRanges: context.lineRanges,
      selectedLines,
      startLine,
      endLine
    });

    try {
      await savePeerTripleRecord({
        ownUsername: username,
        peerUsername: targetPeerUser,
        tripleId,
        slideIndex: selectionSlideIndex,
        startLine,
        endLine,
        selectedLines,
        subject: String(targetRow?.subject ?? targetRow?.subject_text ?? ''),
        subjectPosition: Number(targetRow?.subjectPosition ?? targetRow?.subject_position ?? 0) || 0,
        predicate: String(targetRow?.predicate ?? targetRow?.relation ?? ''),
        object: String(targetRow?.object ?? targetRow?.object_text ?? ''),
        objectPosition: Number(targetRow?.objectPosition ?? targetRow?.object_position ?? 0) || 0,
        visibility: mode,
        metaCognition1: inferenceNote.goal || '',
        metaCognition2: inferenceNote.means || '',
        metaCognition3: inferenceNote.reason || '',
        isInference: true
      });
      await savePeerTripleRecordsApi({
        records: [{
          ownUsername: username,
          peerUsername: targetPeerUser,
          tripleId,
          slideIndex: selectionSlideIndex,
          startLine,
          endLine,
          selectedLines,
          subject: String(targetRow?.subject ?? targetRow?.subject_text ?? ''),
          subjectPosition: Number(targetRow?.subjectPosition ?? targetRow?.subject_position ?? 0) || 0,
          predicate: String(targetRow?.predicate ?? targetRow?.relation ?? ''),
          object: String(targetRow?.object ?? targetRow?.object_text ?? ''),
          objectPosition: Number(targetRow?.objectPosition ?? targetRow?.object_position ?? 0) || 0,
          visibility: mode,
          metaCognition: metaInferenceMetaByTriple.get(tripleId) || '',
          metaCognition1: inferenceNote.goal || '',
          metaCognition2: inferenceNote.means || '',
          metaCognition3: inferenceNote.reason || ''
        }]
      });
      console.log('[persistMetaInferenceVisibility] Saving values:', { tripleId, selectedLines, startLine, endLine });
      setPendingMetaInferenceAttributes((prev) => {
        const next = new Map(prev);
        next.set(tripleId, {
          visibility: mode,
          slideIndex: selectionSlideIndex,
          startLine,
          endLine,
          selectedLines
        });
        console.log('[persistMetaInferenceVisibility] setPendingMetaInferenceAttributes:', { tripleId, selectedLines, startLine, endLine, mapSize: next.size });
        // refも即座に更新（次の呼び出しで最新の値を参照できるように）
        pendingMetaInferenceAttributesRef.current = next;
        return next;
      });
      setMetaInferenceRows((prevRows) => {
        let found = false;
        const updated = prevRows.map((row) => {
          if (row.tripleId !== tripleId) {
            return row;
          }
          found = true;
          return {
            ...row,
            slideIndex: selectionSlideIndex,
            startLine,
            endLine,
            selectedLines,
            subject: String(targetRow?.subject ?? targetRow?.subject_text ?? row.subject ?? ''),
            subjectPosition: Number(targetRow?.subjectPosition ?? targetRow?.subject_position ?? row.subjectPosition ?? 0) || 0,
            predicate: String(targetRow?.predicate ?? targetRow?.relation ?? row.predicate ?? ''),
            object: String(targetRow?.object ?? targetRow?.object_text ?? row.object ?? ''),
            objectPosition: Number(targetRow?.objectPosition ?? targetRow?.object_position ?? row.objectPosition ?? 0) || 0,
            visibility: mode,
            metaCognition1: inferenceNote.goal || row.metaCognition1 || '',
            metaCognition2: inferenceNote.means || row.metaCognition2 || '',
            metaCognition3: inferenceNote.reason || row.metaCognition3 || ''
          } as PeerTripleRecord;
        });
        let result: PeerTripleRecord[];
        if (found) {
          result = updated;
        } else {
          const newRecord: PeerTripleRecord = {
            ownUsername: username,
            peerUsername: targetPeerUser,
            tripleId,
            slideIndex: selectionSlideIndex,
            startLine,
            endLine,
            selectedLines,
            subject: String(targetRow?.subject ?? targetRow?.subject_text ?? ''),
            subjectPosition: Number(targetRow?.subjectPosition ?? targetRow?.subject_position ?? 0) || 0,
            predicate: String(targetRow?.predicate ?? targetRow?.relation ?? ''),
            object: String(targetRow?.object ?? targetRow?.object_text ?? ''),
            objectPosition: Number(targetRow?.objectPosition ?? targetRow?.object_position ?? 0) || 0,
            visibility: mode,
            metaCognition: metaInferenceMetaByTriple.get(tripleId) || '',
            metaCognition1: inferenceNote.goal || '',
            metaCognition2: inferenceNote.means || '',
            metaCognition3: inferenceNote.reason || '',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          };
          result = [...prevRows, newRecord];
        }
        // refも即座に更新（次の呼び出しで最新の値を参照できるように）
        metaInferenceRowsRef.current = result;
        return result;
      });
      if (!isPeerMetaCognitionMode) {
        refreshMetaInferenceRows(username, targetPeerUser);
      }
      return true;
    } catch (error) {
      console.error('[MelageEditor] Failed to persist inference visibility', error);
      return false;
    }
  }, [
    isMetaCognitionActivityMode,
    isComparisonActivityMode,
    isPeerMetaCognitionMode,
    peerMetaCognitionUser,
    comparisonActivityUser,
    username,
    getInferenceSourceData,
    metaInferenceNoteByTriple,
    refreshMetaInferenceRows,
    metaInferenceMetaByTriple,
    setMetaInferenceRows,
    setPendingMetaInferenceAttributes
  ]);

  const persistMetaInferenceMetacognition = useCallback(async (
    context: { slideIndex: number; rowIndex: number; areaIndex: number; tripleId?: string | null }
  ) => {
    const targetPeerUser = isComparisonActivityMode
      ? comparisonActivityUser
      : (isPeerMetaCognitionMode ? peerMetaCognitionUser : null);
    if (!targetPeerUser) {
      return false;
    }
    if (!isMetaCognitionActivityMode && !isPeerMetaCognitionMode) {
      return false;
    }
    if (context.areaIndex == null || context.areaIndex < 0) {
      return false;
    }
    if (!username) {
      console.warn('[MelageEditor] Cannot persist meta cognition without username');
      return false;
    }
    const sourceData = getInferenceSourceData();
    const slideRows = sourceData[context.slideIndex];
    if (!Array.isArray(slideRows) || !slideRows[context.rowIndex]) {
      return false;
    }
    const targetRow = slideRows[context.rowIndex];
    const tripleId = context.tripleId || getRowTripleId(targetRow, context.slideIndex, context.rowIndex);
    const inferenceNote = metaInferenceNoteByTriple.get(tripleId) || { goal: '', means: '', reason: '' };
    // meta-textは各エッジに一つしかつけられないため、上書きする
    const targetArea = context.areaIndex + 1;
    const metaValue = String(targetArea);
    const primaryRange = Array.isArray(targetRow.lineRanges) && targetRow.lineRanges.length > 0 ? targetRow.lineRanges[0] : null;
    const startLine = Number(targetRow?.startLine ?? targetRow?.start_line ?? primaryRange?.start ?? 0) || 0;
    const endLine = Number(targetRow?.endLine ?? targetRow?.end_line ?? primaryRange?.end ?? primaryRange?.start ?? startLine) || startLine;
    try {
      await savePeerTripleRecord({
        ownUsername: username,
        peerUsername: targetPeerUser,
        tripleId,
        slideIndex: context.slideIndex,
        startLine,
        endLine,
        subject: String(targetRow?.subject ?? targetRow?.subject_text ?? ''),
        subjectPosition: Number(targetRow?.subjectPosition ?? targetRow?.subject_position ?? 0) || 0,
        predicate: String(targetRow?.predicate ?? targetRow?.relation ?? ''),
        object: String(targetRow?.object ?? targetRow?.object_text ?? ''),
        objectPosition: Number(targetRow?.objectPosition ?? targetRow?.object_position ?? 0) || 0,
        metaCognition: metaValue,
        metaCognition1: inferenceNote.goal || '',
        metaCognition2: inferenceNote.means || '',
        metaCognition3: inferenceNote.reason || '',
        isInference: true
      });
      await savePeerTripleRecordsApi({
        records: [{
          ownUsername: username,
          peerUsername: targetPeerUser,
          tripleId,
          slideIndex: context.slideIndex,
          startLine,
          endLine,
          subject: String(targetRow?.subject ?? targetRow?.subject_text ?? ''),
          subjectPosition: Number(targetRow?.subjectPosition ?? targetRow?.subject_position ?? 0) || 0,
          predicate: String(targetRow?.predicate ?? targetRow?.relation ?? ''),
          object: String(targetRow?.object ?? targetRow?.object_text ?? ''),
          objectPosition: Number(targetRow?.objectPosition ?? targetRow?.object_position ?? 0) || 0,
          visibility: '',
          metaCognition: metaValue,
          metaCognition1: inferenceNote.goal || '',
          metaCognition2: inferenceNote.means || '',
          metaCognition3: inferenceNote.reason || ''
        }]
      });
      // UIの状態を即座に更新する（metaInferenceMetaByTripleが更新されるようにする）
      setMetaInferenceRows((prevRows) => {
        const existingIndex = prevRows.findIndex((r) => r.tripleId === tripleId);
        const newRecord: PeerTripleRecord = {
          ownUsername: username,
          peerUsername: targetPeerUser,
          tripleId,
          slideIndex: context.slideIndex,
          startLine,
          endLine,
          subject: String(targetRow?.subject ?? targetRow?.subject_text ?? ''),
          subjectPosition: Number(targetRow?.subjectPosition ?? targetRow?.subject_position ?? 0) || 0,
          predicate: String(targetRow?.predicate ?? targetRow?.relation ?? ''),
          object: String(targetRow?.object ?? targetRow?.object_text ?? ''),
          objectPosition: Number(targetRow?.objectPosition ?? targetRow?.object_position ?? 0) || 0,
          visibility: '',
          metaCognition: metaValue,
          metaCognition1: inferenceNote.goal || '',
          metaCognition2: inferenceNote.means || '',
          metaCognition3: inferenceNote.reason || '',
          updatedAt: new Date().toISOString()
        };
        if (existingIndex >= 0) {
          const updated = [...prevRows];
          updated[existingIndex] = { ...updated[existingIndex], ...newRecord };
          return updated;
        } else {
          return [...prevRows, newRecord];
        }
      });
      if (!isPeerMetaCognitionMode) {
        refreshMetaInferenceRows(username, targetPeerUser);
      }
    return true;
    } catch (error) {
      console.warn('[MelageEditor] Failed to persist meta cognition association', error);
      return false;
    }
  }, [
    isMetaCognitionActivityMode,
    isComparisonActivityMode,
    isPeerMetaCognitionMode,
    peerMetaCognitionUser,
    comparisonActivityUser,
    username,
    getInferenceSourceData,
    metaInferenceNoteByTriple,
    refreshMetaInferenceRows,
    setMetaInferenceRows
  ]);

  const openComparisonUserModal = useCallback(() => {
    setIsComparisonUserModalOpen(true);
  }, []);

  const closeComparisonUserModal = useCallback(() => {
    setIsComparisonUserModalOpen(false);
    if (!comparisonActivityUser) {
      setIsComparisonActivityMode(false);
    }
  }, [comparisonActivityUser]);

  const handleComparisonActivityToggle = useCallback(async (checked: boolean) => {
    setIsComparisonActivityMode(checked);
    if (checked) {
      setIsComparisonUserModalOpen(true);
    } else {
      setComparisonActivityUser(null);
      setIsComparisonUserModalOpen(false);
      setIsPeerMetaKnowledgeDisplayMode(false);
      setIsPeerInferenceResultDisplayMode(false);
      setIncomingPeerInferenceRows([]);
      
      // isPeerMetaCognitionModeをオフにする
      const wasPeerMode = isPeerMetaCognitionMode || isPeerMetaCognitionModeRef.current;
      setIsPeerMetaCognitionMode(false);
      isPeerMetaCognitionModeRef.current = false;
      
      // 他者のデータをクリア
      setPeerMetaCognitionUser(null);
      setPeerSlides([]);
      setPeerMarkdown('');
      setPeerSemanticData({});
      setPeerNetworkNodePositions({});
      setPeerStandaloneNodes([]);
      setPeerTableNodes([]);
      setPeerTableEdges([]);
      setPeerTableEdgePositions([]);
      setPeerTableEdgeMetacognition([]);
      
      // 自身のデータをデータベースから再読み込み（phase=0）
      // 他者のデータを見ていた場合、または念のため常にリロード
      if (username) {
        try {
          console.log('[handleComparisonActivityToggle] Reloading own data for user:', username, 'wasPeerMode:', wasPeerMode);
          const restored = await loadEditorStateApi(username, 0);
          console.log('[handleComparisonActivityToggle] API response:', restored);
          if (restored) {
            const restoredNodes = (Array.isArray((restored as any).nodes) ? (restored as any).nodes : [])
              .filter((node: any) => Number(node?.phase ?? 0) === 0);
            const restoredEdges = (Array.isArray((restored as any).edges) ? (restored as any).edges : [])
              .filter((edge: any) => Number(edge?.phase ?? 0) === 0);
            const restoredEdgePositions = (Array.isArray((restored as any).edgePositions) ? (restored as any).edgePositions : [])
              .filter((pos: any) => Number(pos?.phase ?? 0) === 0);
            const restoredEdgeMetacognition = (Array.isArray((restored as any).edgeMetacognition) ? (restored as any).edgeMetacognition : [])
              .filter((meta: any) => Number(meta?.phase ?? 0) === 0);
            
            console.log('[handleComparisonActivityToggle] Restored data:', {
              nodes: restoredNodes.length,
              edges: restoredEdges.length,
              edgePositions: restoredEdgePositions.length,
              edgeMetacognition: restoredEdgeMetacognition.length,
              nodesData: restoredNodes,
              edgesData: restoredEdges
            });
            
            const normalizedSemanticData = buildSemanticDataFromNormalizedTables(
              restoredNodes,
              restoredEdges,
              restoredEdgePositions,
              restoredEdgeMetacognition
            );
            
            const derivedNodeIdMap: Record<string, string> = {};
            const derivedPositions: Record<string, { x: number; y: number }> = {};
            restoredNodes.forEach((node: any) => {
              const label = (node?.label || '').trim();
              if (!label) return;
              const nodeId = (node?.node_id || label).toString();
              derivedNodeIdMap[label] = nodeId;
              if (typeof node.x === 'number' && typeof node.y === 'number') {
                derivedPositions[label] = { x: node.x, y: node.y };
              }
            });
            
            const derivedStandaloneLabels = (() => {
              if (restoredNodes.length === 0) return [];
              const usedIds = new Set<string>();
              restoredEdges.forEach((edge: any) => {
                if (edge?.source_node_id) usedIds.add(String(edge.source_node_id));
                if (edge?.target_node_id) usedIds.add(String(edge.target_node_id));
              });
              return restoredNodes
                .filter((node: any) => {
                  const nodeId = node?.node_id || node?.label;
                  return nodeId && !usedIds.has(String(nodeId));
                })
                .map((node: any) => node?.label)
                .filter((label: any) => typeof label === 'string' && label.trim() !== '');
            })();

            const restoredLines = Array.isArray((restored as any).markdownLines) ? (restored as any).markdownLines : [];
            const derivedMarkdown = restoredLines.length > 0
              ? restoredLines
                  .slice()
                  .sort((a: any, b: any) => (a?.line_number ?? 0) - (b?.line_number ?? 0))
                  .map((row: any) => String(row?.content ?? ''))
                  .join('\n')
              : '';
            const nextMarkdown = (restored.markdown && String(restored.markdown).length > 0) ? restored.markdown : derivedMarkdown;
            
            // 状態を更新
            // 重要: hasUserEditedRef.currentを先にtrueに設定して、syncTablesFromSemanticDataでの上書きを防ぐ
            console.log('[handleComparisonActivityToggle] Setting states...');
            
            // まずテーブルデータを設定（これが正規のデータ）
            setTableNodes(restoredNodes);
            setTableEdges(restoredEdges);
            setTableEdgePositions(restoredEdgePositions);
            setTableEdgeMetacognition(restoredEdgeMetacognition);
            
            // semanticDataはテーブルから再計算されるので、空にしておく
            // semanticDataFromTablesが自動的に生成される
            setSemanticData({});
            
            setMarkdown(nextMarkdown || '');
            setSlides(parseMarkdown(nextMarkdown || ''));
            
            const restoredStandalone = normalizeStandaloneNodes(restored.standaloneNodes);
            const finalStandalone = restoredStandalone.length > 0 ? restoredStandalone : derivedStandaloneLabels;
            setStandaloneNodes(finalStandalone);
            
            const restoredPositions = restored.networkNodePositions || {};
            const finalPositions = Object.keys(restoredPositions).length > 0 ? restoredPositions : derivedPositions;
            setNetworkNodePositions(finalPositions);
            
            if (Object.keys(derivedNodeIdMap).length > 0) {
              setNodeIdByLabel((prev) => ({ ...derivedNodeIdMap, ...prev }));
            }
            
            hasUserEditedRef.current = false;
            console.log('[handleComparisonActivityToggle] Own data reloaded successfully');
          } else {
            console.warn('[handleComparisonActivityToggle] No data returned from API');
          }
        } catch (error) {
          console.warn('[handleComparisonActivityToggle] Failed to reload own state', error);
        }
      } else {
        console.warn('[handleComparisonActivityToggle] No username available');
      }
    }
  }, [isPeerMetaCognitionMode, username]);

  useEffect(() => {
    if (comparisonActivityUser && !isComparisonActivityMode) {
      setIsComparisonActivityMode(true);
    }
  }, [comparisonActivityUser, isComparisonActivityMode]);

  useEffect(() => {
    if (!isComparisonActivityMode && isPeerMetaKnowledgeDisplayMode) {
      setIsPeerMetaKnowledgeDisplayMode(false);
    }
  }, [isComparisonActivityMode, isPeerMetaKnowledgeDisplayMode]);

  useEffect(() => {
    const wasComparisonMode = previousComparisonActivityModeRef.current;
    if (!isComparisonActivityMode && wasComparisonMode) {
      setIsPeerInferenceResultDisplayMode(false);
      setIncomingPeerInferenceRows([]);
    }
    previousComparisonActivityModeRef.current = isComparisonActivityMode;
  }, [isComparisonActivityMode]);

  const openPeerInferenceUserModal = useCallback((requireSelection: boolean = false) => {
    peerInferenceUserPendingRef.current = requireSelection;
    setIsPeerInferenceUserModalOpen(true);
  }, []);

  const closePeerInferenceUserModal = useCallback(() => {
    setIsPeerInferenceUserModalOpen(false);
    if (peerInferenceUserPendingRef.current) {
      peerInferenceUserPendingRef.current = false;
      setIsPeerInferenceResultDisplayMode(false);
      setPeerInferenceAuthorFilter(null);
      setIncomingPeerInferenceRows([]);
    }
  }, []);

  const handlePeerInferenceResultUserSelect = useCallback(async (authorUsername: string) => {
    setPeerInferenceAuthorFilter(authorUsername);
    peerInferenceUserPendingRef.current = false;
    
    // 自分のphase=0のデータを読み込んで表示
    if (username) {
      try {
        const ownPhase0State = await loadEditorStateApi(username, 0);
        if (ownPhase0State) {
          // phase=0のmarkdownとslidesを保存
          const phase0Markdown = ownPhase0State.markdown || '';
          const phase0Slides = parseMarkdown(phase0Markdown);
          setOwnPhase0Markdown(phase0Markdown);
          setOwnPhase0Slides(phase0Slides);
          
          // phase=0のネットワークデータを保存
          const phase0Nodes = (ownPhase0State.nodes || []).filter((node: any) => Number(node?.phase ?? 0) === 0);
          const phase0Edges = (ownPhase0State.edges || []).filter((edge: any) => Number(edge?.phase ?? 0) === 0);
          const phase0EdgePositions = (ownPhase0State.edgePositions || []).filter((pos: any) => Number(pos?.phase ?? 0) === 0);
          const phase0EdgeMetacognition = (ownPhase0State.edgeMetacognition || []).filter((meta: any) => Number(meta?.phase ?? 0) === 0);
          setOwnPhase0TableNodes(phase0Nodes);
          setOwnPhase0TableEdges(phase0Edges);
          setOwnPhase0TableEdgePositions(phase0EdgePositions);
          setOwnPhase0TableEdgeMetacognition(phase0EdgeMetacognition);
          setOwnPhase0NetworkNodePositions(ownPhase0State.networkNodePositions || {});
          
          // 表示をphase=0に切り替え（編集はできない）
          setSlides(phase0Slides);
          setMarkdown(phase0Markdown);
          setTableNodes(phase0Nodes);
          setTableEdges(phase0Edges);
          setTableEdgePositions(phase0EdgePositions);
          setTableEdgeMetacognition(phase0EdgeMetacognition);
          setNetworkNodePositions(ownPhase0State.networkNodePositions || {});
          
          console.log('[handlePeerInferenceResultUserSelect] Loaded own phase=0 data:', {
            markdown: phase0Markdown.length,
            slides: phase0Slides.length,
            nodes: phase0Nodes.length,
            edges: phase0Edges.length,
            positions: phase0EdgePositions.length,
            metacognition: phase0EdgeMetacognition.length
          });
        }
      } catch (error) {
        console.error('[handlePeerInferenceResultUserSelect] Failed to load own phase=0 data:', error);
      }
    }
    
    setIsPeerInferenceResultDisplayMode(true);
  }, [username, currentPhase]);

  const handlePeerMetaKnowledgeDisplayToggle = useCallback(async (checked: boolean) => {
    if (!isComparisonActivityMode) {
      return;
    }
    
    if (checked && username) {
      // オンにした時、自分のphase=0のデータを読み込んで表示
      try {
        const ownPhase0State = await loadEditorStateApi(username, 0);
        if (ownPhase0State) {
          // phase=0のmarkdownとslidesを保存
          const phase0Markdown = ownPhase0State.markdown || '';
          const phase0Slides = parseMarkdown(phase0Markdown);
          setOwnPhase0Markdown(phase0Markdown);
          setOwnPhase0Slides(phase0Slides);
          
          // phase=0のネットワークデータを保存
          const phase0Nodes = (ownPhase0State.nodes || []).filter((node: any) => Number(node?.phase ?? 0) === 0);
          const phase0Edges = (ownPhase0State.edges || []).filter((edge: any) => Number(edge?.phase ?? 0) === 0);
          const phase0EdgePositions = (ownPhase0State.edgePositions || []).filter((pos: any) => Number(pos?.phase ?? 0) === 0);
          const phase0EdgeMetacognition = (ownPhase0State.edgeMetacognition || []).filter((meta: any) => Number(meta?.phase ?? 0) === 0);
          setOwnPhase0TableNodes(phase0Nodes);
          setOwnPhase0TableEdges(phase0Edges);
          setOwnPhase0TableEdgePositions(phase0EdgePositions);
          setOwnPhase0TableEdgeMetacognition(phase0EdgeMetacognition);
          setOwnPhase0NetworkNodePositions(ownPhase0State.networkNodePositions || {});
          
          // 表示をphase=0に切り替え（編集はできない）
          setSlides(phase0Slides);
          setMarkdown(phase0Markdown);
          setTableNodes(phase0Nodes);
          setTableEdges(phase0Edges);
          setTableEdgePositions(phase0EdgePositions);
          setTableEdgeMetacognition(phase0EdgeMetacognition);
          setNetworkNodePositions(ownPhase0State.networkNodePositions || {});
          
          console.log('[handlePeerMetaKnowledgeDisplayToggle] Loaded own phase=0 data:', {
            markdown: phase0Markdown.length,
            slides: phase0Slides.length,
            nodes: phase0Nodes.length,
            edges: phase0Edges.length,
            positions: phase0EdgePositions.length,
            metacognition: phase0EdgeMetacognition.length
          });
        }
      } catch (error) {
        console.error('[handlePeerMetaKnowledgeDisplayToggle] Failed to load own phase=0 data:', error);
      }
      
      // 比較対象ユーザーのphase=0エッジメタ認知データもロード
      if (comparisonActivityUser) {
        try {
          const peerState = await loadEditorStateApi(comparisonActivityUser, 0);
          if (peerState) {
            const peerEdgeMetacognition = (peerState.edgeMetacognition || []).filter((meta: any) => Number(meta?.phase ?? 0) === 0);
            setPeerTableEdgeMetacognition(peerEdgeMetacognition);
            console.log('[handlePeerMetaKnowledgeDisplayToggle] Loaded peer phase=0 edgeMetacognition:', {
              user: comparisonActivityUser,
              count: peerEdgeMetacognition.length,
              data: peerEdgeMetacognition
            });
          }
        } catch (error) {
          console.error('[handlePeerMetaKnowledgeDisplayToggle] Failed to load peer phase=0 edgeMetacognition:', error);
        }
      }
    } else if (!checked && username) {
      // オフにした時、phase=1（最新）のデータをDBから再読み込みして編集可能にする
      try {
        const currentPhaseState = await loadEditorStateApi(username, currentPhase);
        if (currentPhaseState) {
          const latestMarkdown = currentPhaseState.markdown || '';
          const latestSlides = parseMarkdown(latestMarkdown);
          const latestNodes = (currentPhaseState.nodes || []).filter((node: any) => Number(node?.phase ?? 0) === currentPhase);
          const latestEdges = (currentPhaseState.edges || []).filter((edge: any) => Number(edge?.phase ?? 0) === currentPhase);
          const latestEdgePositions = (currentPhaseState.edgePositions || []).filter((pos: any) => Number(pos?.phase ?? 0) === currentPhase);
          const latestEdgeMetacognition = (currentPhaseState.edgeMetacognition || []).filter((meta: any) => Number(meta?.phase ?? 0) === currentPhase);
          
          // 最新の状態に戻す
          setSlides(latestSlides);
          setMarkdown(latestMarkdown);
          setTableNodes(latestNodes);
          setTableEdges(latestEdges);
          setTableEdgePositions(latestEdgePositions);
          setTableEdgeMetacognition(latestEdgeMetacognition);
          setNetworkNodePositions(currentPhaseState.networkNodePositions || {});
          
          console.log('[handlePeerMetaKnowledgeDisplayToggle] Restored phase=' + currentPhase + ' data:', {
            markdown: latestMarkdown.length,
            slides: latestSlides.length,
            nodes: latestNodes.length,
            edges: latestEdges.length
          });
        }
      } catch (error) {
        console.error('[handlePeerMetaKnowledgeDisplayToggle] Failed to reload current phase data:', error);
      }
      
      // phase=0データをクリア
      setOwnPhase0Markdown('');
      setOwnPhase0Slides([]);
      setOwnPhase0TableNodes([]);
      setOwnPhase0TableEdges([]);
      setOwnPhase0TableEdgePositions([]);
      setOwnPhase0TableEdgeMetacognition([]);
      setOwnPhase0NetworkNodePositions({});
      // 比較対象ユーザーのエッジメタ認知データもクリア
      setPeerTableEdgeMetacognition([]);
    }
    
    setIsPeerMetaKnowledgeDisplayMode(checked);
  }, [isComparisonActivityMode, username, currentPhase, comparisonActivityUser]);

  const handlePeerInferenceResultDisplayToggle = useCallback(async (checked: boolean) => {
    if (checked) {
      setIsPeerInferenceResultDisplayMode(true);
      openPeerInferenceUserModal(true);
    } else {
      peerInferenceUserPendingRef.current = false;
      setIsPeerInferenceResultDisplayMode(false);
      setPeerInferenceAuthorFilter(null);
      setIncomingPeerInferenceRows([]);
      
      // オフにした時、phase=1（最新）のデータをDBから再読み込みして編集可能にする
      if (username) {
        try {
          const currentPhaseState = await loadEditorStateApi(username, currentPhase);
          if (currentPhaseState) {
            const latestMarkdown = currentPhaseState.markdown || '';
            const latestSlides = parseMarkdown(latestMarkdown);
            const latestNodes = (currentPhaseState.nodes || []).filter((node: any) => Number(node?.phase ?? 0) === currentPhase);
            const latestEdges = (currentPhaseState.edges || []).filter((edge: any) => Number(edge?.phase ?? 0) === currentPhase);
            const latestEdgePositions = (currentPhaseState.edgePositions || []).filter((pos: any) => Number(pos?.phase ?? 0) === currentPhase);
            const latestEdgeMetacognition = (currentPhaseState.edgeMetacognition || []).filter((meta: any) => Number(meta?.phase ?? 0) === currentPhase);
            
            // 最新の状態に戻す
            setSlides(latestSlides);
            setMarkdown(latestMarkdown);
            setTableNodes(latestNodes);
            setTableEdges(latestEdges);
            setTableEdgePositions(latestEdgePositions);
            setTableEdgeMetacognition(latestEdgeMetacognition);
            setNetworkNodePositions(currentPhaseState.networkNodePositions || {});
            
            console.log('[handlePeerInferenceResultDisplayToggle] Restored phase=' + currentPhase + ' data:', {
              markdown: latestMarkdown.length,
              slides: latestSlides.length,
              nodes: latestNodes.length,
              edges: latestEdges.length
            });
          }
        } catch (error) {
          console.error('[handlePeerInferenceResultDisplayToggle] Failed to reload current phase data:', error);
        }
        
        // phase=0データをクリア
        setOwnPhase0Markdown('');
        setOwnPhase0Slides([]);
        setOwnPhase0TableNodes([]);
        setOwnPhase0TableEdges([]);
        setOwnPhase0TableEdgePositions([]);
        setOwnPhase0TableEdgeMetacognition([]);
        setOwnPhase0NetworkNodePositions({});
      }
    }
  }, [openPeerInferenceUserModal, username, currentPhase]);

const applyImportedEditorState = useCallback((payload: any) => {
    if (!payload || typeof payload !== 'object') {
      throw new Error('Invalid editor state payload');
    }

    const importedMarkdown = typeof payload.markdown === 'string' ? payload.markdown : '';
    const importedSlides = Array.isArray(payload.slides) ? payload.slides : [];
    const resolvedMarkdown = importedMarkdown && importedMarkdown.length > 0
      ? importedMarkdown
      : slidesToMarkdown(importedSlides);

    let parsedSlides: any[] = [];
    try {
      parsedSlides = parseMarkdown(resolvedMarkdown || '');
    } catch (e) {
      parsedSlides = [];
    }

    const normalizedSemantic = normalizeSemanticData(payload.semanticData);
    const importedNodes = Array.isArray(payload.nodes) ? payload.nodes : [];
    const importedEdges = Array.isArray(payload.edges) ? payload.edges : [];
    const importedEdgePositions = Array.isArray(payload.edgePositions) ? payload.edgePositions : [];
    const importedEdgeMetacognition = Array.isArray(payload.edgeMetacognition) ? payload.edgeMetacognition : [];
    const normalizedStandaloneNodes = normalizeStandaloneNodes(payload.standaloneNodes);
    const normalizedNodePositions = payload.networkNodePositions && typeof payload.networkNodePositions === 'object'
      ? payload.networkNodePositions
      : {};
    const hydratedNodes = (() => {
      if (!Array.isArray(importedNodes) || importedNodes.length === 0) return importedNodes;
      const labelById = new Map<string, string>();
      // まず normalizedSemantic からラベルを収集
      Object.values(normalizedSemantic || {}).forEach((rows: any) => {
        if (!Array.isArray(rows)) return;
        rows.forEach((row: any) => {
          const subjectId = String(row?.subjectId || '').trim();
          const subjectLabel = String(row?.subject || '').trim();
          const objectId = String(row?.objectId || '').trim();
          const objectLabel = String(row?.object || '').trim();
          if (subjectId && subjectLabel && subjectId !== subjectLabel) labelById.set(subjectId, subjectLabel);
          if (objectId && objectLabel && objectId !== objectLabel) labelById.set(objectId, objectLabel);
        });
      });
      // ノードテーブル自体からもラベルを収集（labelがnode_idと異なる場合）
      importedNodes.forEach((node: any) => {
        const nodeId = String(node?.node_id || '').trim();
        const nodeLabel = String(node?.label || '').trim();
        if (nodeId && nodeLabel && nodeId !== nodeLabel && !labelById.has(nodeId)) {
          labelById.set(nodeId, nodeLabel);
        }
      });
      // ノードテーブルを更新（ラベルがIDと同じ場合は推測したラベルで置き換え）
      return importedNodes.map((node: any) => {
        const nodeId = String(node?.node_id || '').trim();
        if (!nodeId) return node;
        const existingLabel = String(node?.label || '').trim();
        const inferredLabel = labelById.get(nodeId);
        if (!inferredLabel) return node;
        if (!existingLabel || existingLabel === nodeId) {
          return { ...node, label: inferredLabel };
        }
        return node;
      });
    })();

    if (editingDebounceRef.current) {
      clearTimeout(editingDebounceRef.current);
      editingDebounceRef.current = null;
    }

    const editable = slideEditableRef.current;
    if (editable) {
      try {
        if (document.activeElement === editable) {
          editable.blur();
        }
        const markers = editable.querySelectorAll('[data-melage-selection-marker]');
        markers.forEach((marker) => {
          if (marker.parentNode) {
            marker.parentNode.removeChild(marker);
          }
        });
        const savedBlocks = editable.querySelectorAll('[data-saved-selection]');
        savedBlocks.forEach((block) => {
          block.removeAttribute('data-saved-selection');
          if ((block as HTMLElement).getAttribute('data-inference-highlight') === 'true') {
            (block as HTMLElement).style.setProperty('background-color', '#d8b4fe', 'important');
          } else if ((block as HTMLElement).getAttribute('data-semantic-highlight') === 'true') {
            (block as HTMLElement).style.setProperty('background-color', '#fef08a', 'important');
          } else {
            (block as HTMLElement).style.removeProperty('background-color');
          }
        });
      } catch (error) {
        console.warn('[MelageEditor] Failed to reset editable state before importing JSON', error);
      }
    }
    savedSelectionRangeRef.current = null;
    try { delete (document as any).__melage_lastRange; } catch (e) {}
    try { delete (document as any).__melage_saved_markerId; } catch (e) {}

    setSlides(parsedSlides);
    setMarkdown(resolvedMarkdown);
    
    // nodeIdByLabel を更新（ノードテーブルからIDとラベルの対応を構築）
    const derivedNodeIdMap: Record<string, string> = {};
    hydratedNodes.forEach((node: any) => {
      const label = String(node?.label || '').trim();
      const nodeId = String(node?.node_id || '').trim();
      if (label && nodeId) {
        derivedNodeIdMap[label] = nodeId;
      }
    });
    if (Object.keys(derivedNodeIdMap).length > 0) {
      setNodeIdByLabel((prev) => ({ ...derivedNodeIdMap, ...prev }));
    }
    
    if (importedNodes.length > 0 || importedEdges.length > 0 || importedEdgePositions.length > 0 || importedEdgeMetacognition.length > 0) {
      const builtSemanticData = buildSemanticDataFromNormalizedTables(
        hydratedNodes,
        importedEdges,
        importedEdgePositions,
        importedEdgeMetacognition
      );
      // テーブルからセマンティックデータを構築できた場合はそれを使用、そうでなければ normalizedSemantic を使用
      if (Object.keys(builtSemanticData).length > 0) {
        setSemanticData(builtSemanticData);
      } else if (Object.keys(normalizedSemantic).length > 0) {
        setSemanticData(normalizedSemantic);
      }
      setTableNodes(hydratedNodes);
      setTableEdges(importedEdges);
      setTableEdgePositions(importedEdgePositions);
      setTableEdgeMetacognition(importedEdgeMetacognition);
    } else if (Object.keys(normalizedSemantic).length > 0) {
      applySemanticDataUpdate(normalizedSemantic);
    }
    setStandaloneNodes(normalizedStandaloneNodes);
    setCurrentSlideIndex(clampSlideIndex(payload.currentSlideIndex, parsedSlides.length));
    setNetworkNodePositions(normalizedNodePositions);

    setSelectedSemanticRow(null);
    setSelectedSemanticRows([]);
    setHighlightedSemanticRows([]);
    setSemanticHighlightedLines([]);
    setInferenceHighlightedLines([]);
    setHighlightedMetaAreas([]);
    setSlideContentContextMenu(null);
    setMetaCognitionContextMenu(null);
    setMetaCognitionLinkArea(null);
    setSelectedRange(null);
  }, [setSlides, setMarkdown, applySemanticDataUpdate, setCurrentSlideIndex, setNetworkNodePositions, setNodeIdByLabel, setSelectedSemanticRow, setSelectedSemanticRows, setHighlightedSemanticRows, setSemanticHighlightedLines, setInferenceHighlightedLines, setHighlightedMetaAreas, setSlideContentContextMenu, setMetaCognitionContextMenu, setMetaCognitionLinkArea, setSelectedRange]);

  const handlePeerDatasetImport = useCallback((payload: any, options?: { source?: 'json' | 'user' }) => {
    if (!payload || typeof payload !== 'object') {
      throw new Error('無効なデータです');
    }

    let processedPayload = payload;
    if (payload.semanticData && typeof payload.semanticData === 'object') {
      const processedSemanticData: Record<string, any[]> = {};
      Object.entries(payload.semanticData).forEach(([slideIdx, rows]) => {
        if (Array.isArray(rows)) {
          processedSemanticData[slideIdx] = rows.map((row: any) => {
            if (!row || typeof row !== 'object') {
              return row;
            }
            const { metaNotes, peerMetaNotes, ...rest } = row;
            const normalizedMetaNotes = (metaNotes && typeof metaNotes === 'object') ? metaNotes : {};
            const normalizedPeerMetaNotes = (peerMetaNotes && typeof peerMetaNotes === 'object')
              ? peerMetaNotes
              : normalizedMetaNotes;
            return {
              ...rest,
              metaNotes: normalizedMetaNotes,
              peerMetaNotes: normalizedPeerMetaNotes
            };
          });
        } else {
          processedSemanticData[slideIdx] = rows as any[];
        }
      });
      processedPayload = { ...payload, semanticData: processedSemanticData };
    }

    applyImportedEditorState(processedPayload);
    if (options?.source === 'json') {
      setIsComparisonActivityMode(true);
      setIsPeerComparisonJsonMode(true);
      setIsPeerComparisonJsonImportMode(true);
      setComparisonActivityUser(null);
      setIsPeerMetaKnowledgeDisplayMode(false);
    } else {
      setIsPeerComparisonJsonMode(false);
      setIsPeerComparisonJsonImportMode(false);
    }
  }, [applyImportedEditorState, setIsComparisonActivityMode, setComparisonActivityUser, setIsPeerMetaKnowledgeDisplayMode]);

  const handleComparisonUserSelect = useCallback(async (targetUsername: string) => {
    setIsComparisonUserLoading(true);
    try {
      const peerState = await loadEditorStateApi(targetUsername, 0);
      if (!peerState) {
        throw new Error('ユーザーデータが見つかりません');
      }

      handlePeerDatasetImport({
        markdown: peerState.markdown || '',
        semanticData: peerState.semanticData || {},
        nodes: peerState.nodes || [],
        edges: peerState.edges || [],
        edgePositions: peerState.edgePositions || [],
        edgeMetacognition: peerState.edgeMetacognition || [],
        standaloneNodes: peerState.standaloneNodes || [],
        networkNodePositions: peerState.networkNodePositions || {},
        currentSlideIndex: typeof peerState.currentSlideIndex === 'number' ? peerState.currentSlideIndex : 0
      }, { source: 'user' });

      setComparisonActivityUser(targetUsername);
      setIsComparisonActivityMode(true);
      setIsComparisonUserModalOpen(false);
    } catch (error: any) {
      console.error('[MelageEditor] Failed to load comparison user', error);
      throw new Error(error?.message || 'ユーザーの読み込みに失敗しました');
    } finally {
      setIsComparisonUserLoading(false);
    }
  }, [handlePeerDatasetImport]);

  // 他者のメタ認知的推察活動モード用のハンドラ
  const openPeerMetaCognitionModal = useCallback(() => {
    setIsPeerMetaCognitionModalOpen(true);
  }, []);

  const closePeerMetaCognitionModal = useCallback(() => {
    setIsPeerMetaCognitionModalOpen(false);
    if (!peerMetaCognitionUser) {
      setIsPeerMetaCognitionMode(false);
    }
  }, [peerMetaCognitionUser]);

  const handlePeerMetaCognitionToggle = useCallback(async (checked: boolean) => {
    setIsPeerMetaCognitionMode(checked);
    if (checked) {
      setIsPeerMetaCognitionModalOpen(true);
    } else {
      // 他者のデータをクリア
      setPeerMetaCognitionUser(null);
      setPeerSlides([]);
      setPeerMarkdown('');
      setPeerSemanticData({});
      setPeerNetworkNodePositions({});
      setPeerStandaloneNodes([]);
      setPeerTableNodes([]);
      setPeerTableEdges([]);
      setPeerTableEdgePositions([]);
      setPeerTableEdgeMetacognition([]);
      
      // 自身のデータを再読み込み（現在のphaseのデータを取得）
      if (username) {
        try {
          const restored = await loadEditorStateApi(username, currentPhase);
          if (restored) {
            // 現在phaseのデータのみをフィルタリング
            const restoredNodes = (Array.isArray((restored as any).nodes) ? (restored as any).nodes : [])
              .filter((node: any) => Number(node?.phase ?? 0) === currentPhase);
            const restoredEdges = (Array.isArray((restored as any).edges) ? (restored as any).edges : [])
              .filter((edge: any) => Number(edge?.phase ?? 0) === currentPhase);
            const restoredEdgePositions = (Array.isArray((restored as any).edgePositions) ? (restored as any).edgePositions : [])
              .filter((pos: any) => Number(pos?.phase ?? 0) === currentPhase);
            const restoredEdgeMetacognition = (Array.isArray((restored as any).edgeMetacognition) ? (restored as any).edgeMetacognition : [])
              .filter((meta: any) => Number(meta?.phase ?? 0) === currentPhase);
            const normalizedSemanticData = buildSemanticDataFromNormalizedTables(
              restoredNodes,
              restoredEdges,
              restoredEdgePositions,
              restoredEdgeMetacognition
            );
            const shouldUseNormalized = Object.keys(normalizedSemanticData).length > 0;
            const derivedNodeIdMap: Record<string, string> = {};
            const derivedPositions: Record<string, { x: number; y: number }> = {};
            restoredNodes.forEach((node: any) => {
              const label = (node?.label || '').trim();
              if (!label) return;
              const nodeId = (node?.node_id || label).toString();
              derivedNodeIdMap[label] = nodeId;
              if (typeof node.x === 'number' && typeof node.y === 'number') {
                derivedPositions[label] = { x: node.x, y: node.y };
              }
            });
            const derivedStandaloneLabels = (() => {
              if (restoredNodes.length === 0) return [];
              const usedIds = new Set<string>();
              restoredEdges.forEach((edge: any) => {
                if (edge?.source_node_id) usedIds.add(String(edge.source_node_id));
                if (edge?.target_node_id) usedIds.add(String(edge.target_node_id));
              });
              return restoredNodes
                .filter((node: any) => {
                  const nodeId = node?.node_id || node?.label;
                  return nodeId && !usedIds.has(String(nodeId));
                })
                .map((node: any) => node?.label)
                .filter((label: any) => typeof label === 'string' && label.trim() !== '');
            })();

            const restoredLines = Array.isArray((restored as any).markdownLines) ? (restored as any).markdownLines : [];
            const derivedMarkdown = restoredLines.length > 0
              ? restoredLines
                  .slice()
                  .sort((a: any, b: any) => (a?.line_number ?? 0) - (b?.line_number ?? 0))
                  .map((row: any) => String(row?.content ?? ''))
                  .join('\n')
              : '';
            const nextMarkdown = (restored.markdown && String(restored.markdown).length > 0) ? restored.markdown : derivedMarkdown;
            setMarkdown(nextMarkdown || '');
            setSlides(parseMarkdown(nextMarkdown || ''));
            setSemanticData(shouldUseNormalized ? normalizedSemanticData : (restored.semanticData || {}));
            setTableNodes(restoredNodes);
            setTableEdges(restoredEdges);
            setTableEdgePositions(restoredEdgePositions);
            setTableEdgeMetacognition(restoredEdgeMetacognition);
            const restoredStandalone = normalizeStandaloneNodes(restored.standaloneNodes);
            const finalStandalone = restoredStandalone.length > 0 ? restoredStandalone : derivedStandaloneLabels;
            setStandaloneNodes(finalStandalone);
            const restoredPositions = restored.networkNodePositions || {};
            const finalPositions = Object.keys(restoredPositions).length > 0 ? restoredPositions : derivedPositions;
            setNetworkNodePositions(finalPositions);
            if (Object.keys(derivedNodeIdMap).length > 0) {
              setNodeIdByLabel((prev) => ({ ...derivedNodeIdMap, ...prev }));
            }
            setCurrentSlideIndex(Math.max(0, restored.currentSlideIndex || 0));
            hasUserEditedRef.current = false;
          }
        } catch (error) {
          console.warn('[MelageEditor] Failed to reload own state after peer mode off', error);
        }
      }
    }
  }, [username]);

  const handlePeerMetaCognitionUserSelect = useCallback(async (targetUsername: string) => {
    setIsPeerMetaCognitionLoading(true);
    try {
      const peerState = await loadEditorStateApi(targetUsername, 0);
      if (!peerState) {
        throw new Error('ユーザーデータが見つかりません');
      }

      // 他者のデータを別の状態として保存（自分のデータは変更しない）
      const peerMarkdown = peerState.markdown || '';
      const parsedPeerSlides = parseMarkdown(peerMarkdown);
      const peerNodes = (peerState.nodes || []).filter((node: any) => Number(node?.phase ?? 0) === 0);
      const peerEdges = (peerState.edges || []).filter((edge: any) => Number(edge?.phase ?? 0) === 0);
      const peerEdgePositions = (peerState.edgePositions || []).filter((pos: any) => Number(pos?.phase ?? 0) === 0);
      const peerEdgeMetacognition = (peerState.edgeMetacognition || []).filter((meta: any) => Number(meta?.phase ?? 0) === 0);
      const peerSemantic = (peerNodes.length > 0 || peerEdges.length > 0 || peerEdgePositions.length > 0 || peerEdgeMetacognition.length > 0)
        ? buildSemanticDataFromNormalizedTables(peerNodes, peerEdges, peerEdgePositions, peerEdgeMetacognition)
        : (peerState.semanticData || {});
      setPeerSlides(parsedPeerSlides);
      setPeerMarkdown(peerMarkdown);
      setPeerSemanticData(peerSemantic || {});
      setPeerTableNodes(peerNodes);
      setPeerTableEdges(peerEdges);
      setPeerTableEdgePositions(peerEdgePositions);
      setPeerTableEdgeMetacognition(peerEdgeMetacognition);
      setPeerNetworkNodePositions(peerState.networkNodePositions || {});
      setPeerStandaloneNodes(peerState.standaloneNodes || []);
      setPeerMetaCognitionUser(targetUsername);
      setIsPeerMetaCognitionMode(true);
      setIsPeerMetaCognitionModalOpen(false);
    } catch (error: any) {
      console.error('[MelageEditor] Failed to load peer metacognition user', error);
      throw new Error(error?.message || 'ユーザーの読み込みに失敗しました');
    } finally {
      setIsPeerMetaCognitionLoading(false);
    }
  }, []);

  useEffect(() => {
    // isMetaCognitionActivityModeまたはisComparisonActivityModeがオフになったら、isPeerMetaCognitionModeもオフにする
    if ((!isMetaCognitionActivityMode || !isComparisonActivityMode) && isPeerMetaCognitionMode) {
      handlePeerMetaCognitionToggle(false);
    }
  }, [isMetaCognitionActivityMode, isComparisonActivityMode, isPeerMetaCognitionMode, handlePeerMetaCognitionToggle]);

  const prevSlideIndexRef = useRef(currentSlideIndex);

  // Sync editable slide content into the editable div when slide changes,
  // but do not overwrite while the user is actively editing (focused).
  useEffect(() => {
    const el = slideEditableRef.current;
    if (!el) return;
    const slideChanged = prevSlideIndexRef.current !== currentSlideIndex;
    if (!slideChanged && document.activeElement === el) return; // don't clobber while editing
    
    // CRITICAL: if a selection marker exists in the DOM, do NOT overwrite innerHTML
    // because toolbar interactions (save-selection -> menu -> restore-selection -> insert)
    // rely on the marker being present in the DOM. Overwriting innerHTML would destroy
    // the marker and cause insertions to fall back to append-at-end behavior.
    try {
      const markerExists = el.querySelector('[data-melage-selection-marker]');
      if (markerExists) {
        if (!slideChanged) {
          try { void 0 && console.log('[slide sync] skipping innerHTML update because selection marker exists'); } catch (e) {}
          return;
        }
        markerExists.parentNode?.removeChild(markerExists);
      }
    } catch (e) {}
    
    // Clean up any orphaned markers that may have been left behind (should not happen but safety measure)
    try {
      const orphanedMarkers = el.querySelectorAll('[data-melage-selection-marker]');
      if (orphanedMarkers.length > 1) {
        // Keep only the most recent marker; remove all others to prevent visual artifacts
        Array.from(orphanedMarkers).slice(0, -1).forEach(m => {
          try { if (m.parentNode) m.parentNode.removeChild(m); } catch (e) {}
        });
      }
    } catch (e) {}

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
    prevSlideIndexRef.current = currentSlideIndex;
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

  // Apply semantic highlighting to slide-content blocks
  useEffect(() => {
    const wrapper = slideEditableRef.current as HTMLElement | null;
    if (!wrapper) return;
    
    const slideContent = wrapper.querySelector('.slide-content') as HTMLElement | null;
    const searchRoot = slideContent || wrapper;
    const blocks = Array.from(searchRoot.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6')) as HTMLElement[];
    
    // CRITICAL: Always clear ALL semantic highlights first, then reapply based on semanticHighlightedLines
    // This ensures removed selections properly clear their highlights
    let clearedCount = 0;
    blocks.forEach((block, idx) => {
      const hadHighlight = block.hasAttribute('data-semantic-highlight');
      const hadInference = block.hasAttribute('data-inference-highlight');
      const hasSavedSelection = block.hasAttribute('data-saved-selection');

      // Remove semantic/inference highlight attributes and classes
      block.classList.remove('bg-yellow-200', 'semantic-highlight');
      block.removeAttribute('data-semantic-highlight');
      block.removeAttribute('data-inference-highlight');

      // Only clear background if it's not a saved selection
      if (!hasSavedSelection) {
        block.style.removeProperty('background-color');
        if (block.style.backgroundColor) {
          block.style.backgroundColor = '';
        }
      }

      if (hadHighlight || hadInference) {
        clearedCount++;
        try {
          void 0 && console.log(`[slide-content highlight] Cleared block[${idx}]: ${block.tagName} "${block.textContent?.substring(0, 20)}"`);
        } catch {}
      }
    });
    
    try {
      void 0 && console.log(`[slide-content highlight] Cleared ${clearedCount} blocks, total blocks=${blocks.length}`);
    } catch {}
    
    if (
      (!semanticHighlightedLines || semanticHighlightedLines.length === 0) &&
      (!inferenceHighlightedLines || inferenceHighlightedLines.length === 0)
    ) return;
    
    // Calculate which blocks to highlight based on global line numbers
    const slideStartGlobal = calculateSlideStartLine(currentSlideIndex, markdown);
    
    try {
      void 0 && console.log('[slide-content highlight] slideStartGlobal=', slideStartGlobal, 'semanticHighlightedLines=', semanticHighlightedLines, 'blocks.length=', blocks.length);
      void 0 && console.log('[slide-content highlight] All blocks:', blocks.map((b, i) => `[${i}]="${b.textContent?.substring(0, 15)}"`).join(', '));
      
      // マークダウンの対応する行を表示
      const slideMarkdowns = splitMarkdownSlidesForEditing(markdown);
      const currentSlideMarkdown = slideMarkdowns[currentSlideIndex] || '';
      const markdownLines = currentSlideMarkdown.split('\n');
      void 0 && console.log('[slide-content highlight] Markdown lines:', markdownLines.map((line, i) => `[${i}]="${line.substring(0, 15)}"`).join(', '));
    } catch {}
    
    const slideMarkdowns = splitMarkdownSlidesForEditing(markdown);
    const currentSlideMarkdown = slideMarkdowns[currentSlideIndex] || '';
    const markdownLines = currentSlideMarkdown.split('\n');
    
    // Build a map of markdown line -> block index by matching text content
    // テキスト内容ベースでマッチングを行う
    const lineToBlockMap = new Map<number, number>();
    
    // Extract text content from each block for matching
    const blockTexts = blocks.map(b => {
      // Get text content, removing zero-width spaces and normalizing
      return (b.textContent || '').replace(/\u200b/g, '').replace(/\u00a0/g, ' ').trim();
    });
    
    // Track which blocks have been matched (for duplicate text handling)
    const usedBlocks = new Set<number>();
    
    // For each markdown line, find the matching block by text content
    for (let lineIdx = 0; lineIdx < markdownLines.length; lineIdx++) {
      const rawLine = markdownLines[lineIdx];
      const line = rawLine.trim();
      
      // インデントコメント行、空行、HTMLコメント、shape要素はスキップ
      if (!line || /^<!--\s*indent:\d+px\s*-->$/.test(line) || line.startsWith('<!--') || line.startsWith('<div class="shape')) {
        continue;
      }
      
      // Extract text content from markdown line (remove list markers, heading markers, etc.)
      let textContent = line;
      // Remove ordered list marker (e.g., "1. ", "2. ")
      textContent = textContent.replace(/^\d+\.\s+/, '');
      // Remove unordered list marker (e.g., "- ", "* ", "・")
      textContent = textContent.replace(/^[-*・]\s*/, '');
      // Remove heading markers (e.g., "# ", "## ")
      textContent = textContent.replace(/^#{1,6}\s+/, '');
      textContent = textContent.trim();
      
      // Find matching block by text content (skip already used blocks)
      const matchingBlockIdx = blockTexts.findIndex((bt, idx) => !usedBlocks.has(idx) && bt === textContent);
      if (matchingBlockIdx >= 0) {
        lineToBlockMap.set(lineIdx, matchingBlockIdx);
        usedBlocks.add(matchingBlockIdx);
      }
    }
    
    try {
      void 0 && console.log('[slide-content highlight] lineToBlockMap:', Array.from(lineToBlockMap.entries()));
      void 0 && console.log('[slide-content highlight] blockTexts:', blockTexts.map((t, i) => `[${i}]="${t.substring(0, 15)}"`).join(', '));
    } catch {}
    
    const applyBlockHighlight = (globalLineIdx: number, options: { color: string; semantic: boolean; inference: boolean }) => {
      // globalLineIdx is 0-based global line number in the entire markdown
      // slideStartGlobal is also 0-based (the line number where this slide begins)
      const relativeLineIdx = globalLineIdx - slideStartGlobal;
      
      try {
        void 0 && console.log(`[slide-content highlight] globalLineIdx=${globalLineIdx}, slideStartGlobal=${slideStartGlobal} -> relativeLineIdx=${relativeLineIdx}`);
      } catch {}
      
      // Look up the block index from the map
      const blockIdx = lineToBlockMap.get(relativeLineIdx) ?? -1;
      
      try {
        void 0 && console.log(`  -> relativeLineIdx=${relativeLineIdx} maps to blockIdx=${blockIdx} (blocks.length=${blocks.length})`);
      } catch {}
      
      if (blockIdx >= 0 && blockIdx < blocks.length) {
        if (options.semantic) {
          blocks[blockIdx].classList.add('semantic-highlight');
          blocks[blockIdx].setAttribute('data-semantic-highlight', 'true');
        }
        if (options.inference) {
          blocks[blockIdx].setAttribute('data-inference-highlight', 'true');
        }
        // より強力にスタイルを適用（!importantでも上書きされる場合の対策）
        blocks[blockIdx].style.setProperty('background-color', options.color, 'important');
        try {
          void 0 && console.log(`  -> Highlighted block[${blockIdx}]: ${blocks[blockIdx].tagName} "${blocks[blockIdx].textContent?.substring(0, 30)}"`);
        } catch {}
      } else {
        try {
          console.warn(`  -> Block index out of range: blockIdx=${blockIdx}, blocks.length=${blocks.length}`);
        } catch {}
      }
    };

    const semanticSet = new Set(semanticHighlightedLines || []);
    const inferenceSet = new Set(inferenceHighlightedLines || []);
    const combinedLines = new Set<number>([...semanticSet, ...inferenceSet]);
    combinedLines.forEach((globalLineIdx) => {
      const hasSemantic = semanticSet.has(globalLineIdx);
      const hasInference = inferenceSet.has(globalLineIdx);
      const color = hasSemantic && hasInference
        ? '#fed7aa'
        : hasInference
          ? '#e9d5ff'
          : '#fef08a';
      applyBlockHighlight(globalLineIdx, {
        color,
        semantic: hasSemantic,
        inference: hasInference
      });
    });
  }, [semanticHighlightedLines, inferenceHighlightedLines, currentSlideIndex, markdown, slideEditableRef]);

  // Re-apply saved-selection visuals when slide changes (so they persist across rerenders)
  useEffect(() => {
    try {
      const sel = savedSelectionRangeRef.current;
      const wrapper = slideEditableRef.current as HTMLElement | null;
      if (!wrapper) return;
      
      const slideContent = wrapper.querySelector('.slide-content') as HTMLElement | null;
      const searchRoot = slideContent || wrapper;
      const blocks = Array.from(searchRoot.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6')) as HTMLElement[];
      
      if (!sel) {
        // Clear all saved-selection attributes if there's no saved selection
        blocks.forEach((b, idx) => {
          if (b.hasAttribute('data-saved-selection')) {
            void 0 && console.log(`[saved-selection cleanup] Removing from block[${idx}]`);
            b.removeAttribute('data-saved-selection');
            // Restore inference/semantic highlight if present, otherwise clear
            if (b.getAttribute('data-inference-highlight') === 'true') {
              b.style.setProperty('background-color', '#d8b4fe', 'important');
            } else if (b.getAttribute('data-semantic-highlight') === 'true') {
              b.style.setProperty('background-color', '#fef08a', 'important');
            } else {
              b.style.removeProperty('background-color');
            }
          }
        });

        // ネットワーク上での右クリック（コンテキスト）処理：
        // (Moved to NetworkVisualization; remove from this slide-content saved-selection effect)
        /* const handleNetworkContext = function(params: any) {
          try {
            const scc = (slideContentContextMenuRef && slideContentContextMenuRef.current) ? slideContentContextMenuRef.current : null;
            if (!scc) return; // slide-content 側で対応付け操作がアクティブでない

            // params may include edges similar to click/doubleClick events
            const edgesDS = edgesDSRef.current;
            if (!edgesDS) return;

            let edgeId: any = null;
            if (params && params.edges && params.edges.length > 0) edgeId = params.edges[0];
            if (!edgeId && params && (params.edge || params.edgeId)) edgeId = params.edge || params.edgeId;
            if (!edgeId) return;

            const edge = edgesDS.get(edgeId);
            if (!edge) return;

            // Find matching semantic row: prefer row.id === edgeId, otherwise match by from/to
            let foundSlideIdx: number | null = null;
            let foundLocalIdx: number | null = null;
            Object.keys(semanticData || {}).forEach((sKey) => {
              const slideIdx = parseInt(sKey, 10);
              const arr = Array.isArray(semanticData[slideIdx]) ? semanticData[slideIdx] : [];
              arr.forEach((row: any, idx: number) => {
                if (foundSlideIdx !== null) return;
                if (!row) return;
                if (row.id != null && row.id === edgeId) {
                  foundSlideIdx = slideIdx;
                  foundLocalIdx = idx;
                } else if (row.subject === edge.from && row.object === edge.to) {
                  foundSlideIdx = slideIdx;
                  foundLocalIdx = idx;
                }
              });
            });

            if (foundSlideIdx == null || foundLocalIdx == null) {
              // No matching semantic row found; nothing to attach to
              return;
            }

            const currentSlideData = Array.isArray(semanticData[foundSlideIdx]) ? [...semanticData[foundSlideIdx]] : [];
            const targetRow = { ...(currentSlideData[foundLocalIdx] || {}) };
            if (!Array.isArray(targetRow.lineRanges)) targetRow.lineRanges = [];

            // Add the highlighted global line range(s)
            if (Array.isArray(scc.globalLineIndices) && scc.globalLineIndices.length > 0) {
              const minLine = Math.min(...scc.globalLineIndices);
              const maxLine = Math.max(...scc.globalLineIndices);
              targetRow.lineRanges.push({ start: minLine, end: maxLine });
            } else if (scc.globalLineIdx !== undefined) {
              targetRow.lineRanges.push({ start: scc.globalLineIdx, end: scc.globalLineIdx });
            }

            targetRow.visibility = 'explicit';
            currentSlideData[foundLocalIdx] = targetRow;
            if (typeof onSemanticChange === 'function') {
              onSemanticChange(foundSlideIdx, currentSlideData);
            }

            // cleanup slide-content context UI and saved selection
            try { if (typeof setSlideContentContextMenu === 'function') setSlideContentContextMenu(null); } catch (e) {}
            try { if (typeof setHighlightedSemanticRows === 'function') setHighlightedSemanticRows([]); } catch (e) {}
            try { if (typeof clearSavedSelection === 'function') clearSavedSelection(); } catch (e) {}

          } catch (err) {
            console.error('[NetworkVisualization] handleNetworkContext error:', err);
          }
        };

        // Register context handlers (cover possible event names)
        try { network.on('oncontext', handleNetworkContext); } catch (e) {}
        try { network.on('contextmenu', handleNetworkContext); } catch (e) {} */
        return;
      }
      
      // 青いハイライトの視覚的表示は無効化
      // void 0 && console.log(`[saved-selection] Applying to blocks ${sel.startBlockIdx}-${sel.endBlockIdx}`);
    } catch (e) {}
  }, [currentSlideIndex, slides]);

  // Apply selected color to current selection inside slideEditable
  const applyColorToSelection = useCallback((color: string) => {
    // 「メタ認知的推察活動」モード時は編集しない
    if (isPeerMetaCognitionMode || isPeerMetaCognitionModeRef.current) {
      return;
    }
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
        // タイマー実行時に再度モードをチェック
        if (isPeerMetaCognitionModeRef.current) {
          return;
        }
        try {
          const html = el.innerHTML;
          const converted = htmlToMarkdown(html);
          const newSlidesRaw = (slides || []).map((s: any, idx: number) => idx === currentSlideIndex ? converted : (s.content || ''));
          const newMarkdown = joinSlidesMarkdown(newSlidesRaw, markdown);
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
  }, [isPeerMetaCognitionMode, slideEditableRef, slides, currentSlideIndex, htmlToMarkdown, setMarkdown, setSlides, markdown, parseMarkdown]);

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
                  const newMarkdown = joinSlidesMarkdown(newSlidesRaw, markdown);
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
              const newMarkdown = joinSlidesMarkdown(newSlidesRaw, markdown);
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

  // メタ認知パネル領域クリック時に該当行を選択・ハイライトする
  const handleMetaAreaClick = useCallback((areaIndex0: number) => {
    if (areaIndex0 === -1) {
      setHighlightedMetaAreas([]);
      setSelectedSemanticRows([]);
      setSelectedSemanticRow(null);
      setSemanticHighlightedLines([]);
      setInferenceHighlightedLines([]);
      setMetaCognitionContextMenu(null);
      return;
    }

    const matches: number[] = [];
    let globalIndex = 0;
    for (let s = 0; s < slides.length; s++) {
      const slideData = semanticData[s] || [];
      for (let r = 0; r < slideData.length; r++) {
        const row = slideData[r];
        const areas = String(row.metacognition || '')
          .split(',')
          .map((value) => parseInt(value, 10))
          .filter((n) => !isNaN(n));
        if (areas.includes(areaIndex0 + 1)) {
          matches.push(globalIndex);
        }
        globalIndex++;
      }
    }

    if (matches.length > 0) {
      setSelectedSemanticRows(matches);
      setSelectedSemanticRow(matches[0]);
      setHighlightedMetaAreas([areaIndex0]);
    } else {
      setSelectedSemanticRows([]);
      setSelectedSemanticRow(null);
      setHighlightedMetaAreas([areaIndex0]);
    }
  }, [slides, semanticData, setSelectedSemanticRows, setSelectedSemanticRow, setSemanticHighlightedLines, setInferenceHighlightedLines, setMetaCognitionContextMenu]);

  // マークダウンのハイライト行に合わせてスライドプレビュー内の対応要素をハイライトする
  useEffect(() => {
    try {
      const el = slideEditableRef.current;
      if (!el) return;

      (prevHighlightedNodesRef.current || []).forEach((n) => {
        try { n.style.removeProperty('background-color'); } catch (e) {}
      });
      prevHighlightedNodesRef.current = [];

      const slide = slides[currentSlideIndex];
      const slideContent = slide?.content || '';
      const lines = slideContent.split('\n');
      if (lines.length === 0) return;

      const relativeSet = new Set<number>((highlightedLines || [])
        .map((n: number) => Number(n))
        .filter((n) => !isNaN(n)));

      if (relativeSet.size === 0) return;

      const normalize = (s: string) => {
        if (!s) return '';
        let t = String(s).trim();
        t = t.replace(/^\s*#{1,6}\s*/, '');
        t = t.replace(/^\s*>\s*/, '');
        t = t.replace(/^\s*[-*+]\s*/, '');
        t = t.replace(/^\s*\d+\.\s*/, '');
        t = t.replace(/\*\*(.+?)\*\*/g, '$1');
        t = t.replace(/\*(.+?)\*/g, '$1');
        t = t.replace(/`(.+?)`/g, '$1');
        t = t.replace(/\s+/g, ' ').trim();
        return t;
      };

      relativeSet.forEach((relIdx) => {
        const rawLine = lines[relIdx] || '';
        const text = normalize(rawLine);
        if (!text) return;

        const snippet = text.substring(0, 20);
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null as any);
        let node: Node | null = walker.nextNode();
        while (node) {
          const nvRaw = node.nodeValue || '';
          const nv = normalize(nvRaw);
          if (nv && (nv.includes(snippet) || snippet.includes(nv))) {
            const parentEl = (node.parentElement || node.parentNode) as HTMLElement | null;
            if (parentEl) {
              const block = (parentEl.closest && parentEl.closest('li,h1,h2,h3,p')) as HTMLElement | null;
              if (block && slideEditableRef.current && slideEditableRef.current.contains(block)) {
                try {
                  block.style.setProperty('background-color', '#fef08a', 'important');
                  prevHighlightedNodesRef.current.push(block);
                } catch (e) {}
              }
              break;
            }
          }
          node = walker.nextNode();
        }
      });
    } catch (err) {
      // ignore
    }
    return () => {
      try {
        (prevHighlightedNodesRef.current || []).forEach(n => { try { n.style.removeProperty('background-color'); } catch (e) {} });
        prevHighlightedNodesRef.current = [];
      } catch (e) {}
    };
  }, [highlightedLines, currentSlideIndex, slides, markdown]);
  // Note: semanticHighlightedLines removed from dependencies - handled by separate useEffect

  const updateSemanticDataOnMarkdownChange = useCallback((newMarkdown) => {
    const newSlides = parseMarkdown(newMarkdown);
    
    const updatedSemanticData = Object.entries(semanticData as any).reduce((acc: any, [slideIndex, slideData]: any) => {
      if (!slideData || (slideData as any[]).length === 0) return { ...acc, [slideIndex]: slideData };
      
      const slideContent = newSlides[slideIndex]?.content || '';
      const lines = slideContent.split('\n');
      const slideStartLine = calculateSlideStartLine(parseInt(slideIndex), newMarkdown);
      
      const updatedData = (slideData as any[]).map((row: any) => {
        // Use first lineRange as canonical mapping when available
        const lr = Array.isArray(row.lineRanges) && row.lineRanges.length > 0
          ? { ...row.lineRanges[0] }
          : { start: row.startLine || slideStartLine + 1, end: row.endLine || slideStartLine + 1 };

        if (row.textContent) {
          const newPosition = findTextPosition(lines, row.textContent);
          if (newPosition !== -1) {
            const newStart = slideStartLine + newPosition + 1;
            const span = Math.max(0, lr.end - lr.start);
            return {
              ...row,
              lineRanges: [{ start: newStart, end: newStart + span }],
              lastKnownPosition: newStart
            };
          }
        }

        const fallbackStart = Math.max(slideStartLine + 1, row.lastKnownPosition || lr.start);
        const fallbackEnd = Math.max(slideStartLine + 1, (row.lastKnownPosition ? (row.lastKnownPosition + (lr.end - lr.start)) : lr.end));
        return {
          ...row,
          lineRanges: [{ start: fallbackStart, end: fallbackEnd }]
        };
      });
      
      return { ...acc, [slideIndex]: updatedData };
    }, {});
    
    applySemanticDataUpdate(updatedSemanticData);
  }, [semanticData, applySemanticDataUpdate]);


  const handleMarkdownChange = useCallback((e) => {
    // 「メタ認知的推察活動」モード時は編集しない
    if (isPeerMetaCognitionMode || isPeerMetaCognitionModeRef.current) {
      return;
    }
    const newMarkdown = e.target.value;
    setMarkdown(newMarkdown);
    hasUserEditedRef.current = true;
    // セマンティクスデータの更新を遅延実行
    requestAnimationFrame(() => {
      // タイマー実行時に再度モードをチェック
      if (isPeerMetaCognitionModeRef.current) {
        return;
      }
      updateSemanticDataOnMarkdownChange(newMarkdown);
    });
  }, [isPeerMetaCognitionMode, updateSemanticDataOnMarkdownChange]);

  const handleSlideSelect = useCallback((index) => {
    setCurrentSlideIndex(index);
    const slideMarkdowns = splitMarkdownSlidesForEditing(markdown);
    const separator = getSlideSeparator(markdown);
    const beforeSlides = slideMarkdowns.slice(0, index).join(separator);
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

  const handleManualSave = useCallback(async () => {
    // 「メタ認知的推察活動」モード時は保存しない（refで最新の値を参照）
    if (isPeerComparisonJsonMode || isPeerMetaCognitionMode || isPeerMetaCognitionModeRef.current) {
      console.warn('[handleManualSave] Blocked: peer mode is on');
      return;
    }
    if (isSaving) return;
    
    // 安全チェック: peerのデータが混入していないか確認
    // peerTableNodesとtableNodesが同じオブジェクトを参照していないことを確認
    if (peerTableNodes.length > 0 && tableNodes.length > 0) {
      const firstPeerNode = peerTableNodes[0];
      const firstOwnNode = tableNodes[0];
      if (firstPeerNode === firstOwnNode || 
          (firstPeerNode?.node_id && firstOwnNode?.node_id && firstPeerNode.node_id === firstOwnNode.node_id && 
           firstPeerNode?.label === firstOwnNode?.label)) {
        console.error('[handleManualSave] BLOCKED: tableNodes appears to contain peer data!');
        return;
      }
    }
    
    if (!hasUserEditedRef.current) {
      const loaded = lastLoadedTablesRef.current;
      const hasLoadedTables = loaded && (loaded.nodes > 0 || loaded.edges > 0 || loaded.edgePositions > 0 || loaded.edgeMetacognition > 0);
      const hasCurrentTables = tableNodes.length > 0 || tableEdges.length > 0 || tableEdgePositions.length > 0 || tableEdgeMetacognition.length > 0;
      if (hasLoadedTables && !hasCurrentTables) {
        return;
      }
    }
    setIsSaving(true);
    const markdownSource = (() => {
      const taValue = textareaRef.current?.value;
      if (taValue && taValue.trim() !== '') return taValue;
      if (markdown && String(markdown).trim() !== '') return markdown;
      return slidesToMarkdown(slides || []);
    })();
    const markdownLinesPayload = buildMarkdownLinesPayload(markdownSource || '', currentPhase);
    try {
      const result = await saveEditorStateApi({
        username: username,
        markdown: markdownSource,
        semanticData,
        currentSlideIndex,
        nodes: normalizedDbPayload.nodes,
        edges: normalizedDbPayload.edges,
        edgePositions: normalizedDbPayload.edgePositions,
        edgeMetacognition: normalizedDbPayload.edgeMetacognition,
        markdownLines: markdownLinesPayload
      });
      if (result.success) {
        setLastSavedAt(new Date());
        void 0 && console.log('[MelageEditor] Saved editor state successfully');
      } else {
        console.error('[MelageEditor] Failed to save editor state:', result.error);
        alert('保存に失敗しました: ' + (result.error || ''));
      }
    } catch (error) {
      console.error('[MelageEditor] Failed to save editor state', error);
      alert('保存に失敗しました');
    } finally {
      setIsSaving(false);
    }
  }, [isPeerComparisonJsonMode, isPeerMetaCognitionMode, isSaving, username, markdown, semanticData, currentSlideIndex, normalizedDbPayload, slides, textareaRef, tableNodes, tableEdges, tableEdgePositions, tableEdgeMetacognition, currentPhase, peerTableNodes]);

  useEffect(() => {
    if (!username || isSaving || isPeerComparisonJsonMode) return;
    if (!hasRestoredEditorRef.current) return;
    if (!hasUserEditedRef.current) return;
    // 「メタ認知的推察活動」モード時は通常のデータ（nodes, edges等）を保存しない
    if (isPeerMetaCognitionMode) return;
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    autoSaveTimerRef.current = window.setTimeout(() => {
      // タイマー実行時に再度モードをチェック（refで最新の値を参照）
      if (isPeerMetaCognitionModeRef.current) {
        return;
      }
      void handleManualSave();
    }, 800);
    return () => {
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [username, markdown, semanticData, normalizedDbPayload, currentSlideIndex, networkNodePositions, standaloneNodes, isSaving, isPeerComparisonJsonMode, isPeerMetaCognitionMode, handleManualSave]);


  const handleExportEditorStateJson = useCallback(() => {
    if (isPeerComparisonJsonMode) {
      const baseSemantic = Object.keys(semanticDataFromTables || {}).length > 0
        ? semanticDataFromTables
        : semanticData;
      const jsonTables = buildTablesFromSemanticData(baseSemantic);
      exportEditorStateJson({
        editorVersion: 'v1',
        markdown,
        slides,
        semanticData: baseSemantic,
        currentSlideIndex,
        networkNodePositions,
        standaloneNodes,
        nodes: jsonTables.nodes,
        edges: jsonTables.edges,
        edgePositions: jsonTables.edgePositions,
        edgeMetacognition: jsonTables.edgeMetacognition
      });
      return;
    }
    exportEditorStateJson({
      editorVersion: 'v1',
      markdown,
      slides,
      semanticData,
      currentSlideIndex,
      networkNodePositions,
      standaloneNodes,
      nodes: tableNodes,
      edges: tableEdges,
      edgePositions: tableEdgePositions,
      edgeMetacognition: tableEdgeMetacognition
    });
  }, [isPeerComparisonJsonMode, markdown, slides, semanticData, semanticDataFromTables, currentSlideIndex, networkNodePositions, standaloneNodes, tableNodes, tableEdges, tableEdgePositions, tableEdgeMetacognition, buildTablesFromSemanticData]);

  const handleOpenJsonImportDialog = useCallback(() => {
    if (jsonImportInputRef.current) {
      jsonImportInputRef.current.value = '';
      jsonImportInputRef.current.click();
    }
  }, []);

  const handleImportJsonFromFile = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result || '');
        const parsed = JSON.parse(text);
        const payload = extractEditorStatePayload(parsed);
        if (!payload) {
          throw new Error('Missing editor state payload');
        }
        applyImportedEditorState(payload);
      } catch (error) {
        console.error('[MelageEditor] Failed to import editor state JSON', error);
        alert('JSONファイルの読み込みに失敗しました');
      } finally {
        if (jsonImportInputRef.current) {
          jsonImportInputRef.current.value = '';
        }
      }
    };
    reader.onerror = () => {
      console.error('[MelageEditor] Unable to read selected JSON file');
      alert('JSONファイルの読み込みに失敗しました');
      if (jsonImportInputRef.current) {
        jsonImportInputRef.current.value = '';
      }
    };
    reader.readAsText(file, 'utf-8');
  }, [applyImportedEditorState]);

  const handleOpenPeerComparisonDialog = useCallback(() => {
    if (peerComparisonInputRef.current) {
      peerComparisonInputRef.current.value = '';
      peerComparisonInputRef.current.click();
    }
  }, []);

  const handlePeerComparisonFileChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const rawText = String(reader.result || '');
        if (!rawText.trim()) {
          throw new Error('Empty file');
        }
        const parsed = JSON.parse(rawText);
        const payload = extractEditorStatePayload(parsed);
        if (!payload) {
          throw new Error('Missing editor state payload');
        }
        
        handlePeerDatasetImport(payload, { source: 'json' });
        // 「他者比較をする」はユーザーが手動でオンにするまでオフのまま
      } catch (error) {
        console.error('[MelageEditor] Failed to import peer comparison JSON', error);
        alert('JSONファイルの読み込みに失敗しました。正しい形式のファイルをご利用ください。');
      } finally {
        if (peerComparisonInputRef.current) {
          peerComparisonInputRef.current.value = '';
        }
      }
    };
    reader.onerror = () => {
      console.error('[MelageEditor] Unable to read peer comparison JSON file');
      alert('JSONファイルの読み込みに失敗しました');
      if (peerComparisonInputRef.current) {
        peerComparisonInputRef.current.value = '';
      }
    };
    reader.readAsText(file, 'utf-8');
  }, [applyImportedEditorState]);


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

  const insertIntoMarkdownAtSlideEnd = useCallback((text: string) => {
    if (!text) return;
    const slideMarkdowns = splitMarkdownSlidesForEditing(markdown);
    const separator = getSlideSeparator(markdown);
    const slideIndex = Math.max(0, Math.min(currentSlideIndex, slideMarkdowns.length - 1));
    const current = slideMarkdowns[slideIndex] ?? '';
    const needsNewline = current === '' || current.endsWith('\n') ? '' : '\n';
    slideMarkdowns[slideIndex] = `${current}${needsNewline}${text}`;
    const nextMarkdown = slideMarkdowns.join(separator);
    setMarkdown(nextMarkdown);
    try {
      const parsed = parseMarkdown(nextMarkdown);
      setSlides(parsed);
    } catch (e) {}
  }, [markdown, currentSlideIndex, parseMarkdown, setSlides]);

  const triggerSlideInputSync = useCallback((container: HTMLElement) => {
    try {
      const evt = typeof InputEvent === 'function'
        ? new InputEvent('input', { bubbles: true })
        : new Event('input', { bubbles: true });
      container.dispatchEvent(evt);
    } catch (e) {}
  }, []);

  const focusPlaceholderById = useCallback((placeholderId?: string | null) => {
    if (!placeholderId) return;
    requestAnimationFrame(() => {
      const wrapper = slideEditableRef.current as HTMLElement | null;
      if (!wrapper) return;
      const placeholder = wrapper.querySelector(`[data-melage-placeholder-id="${placeholderId}"]`) as HTMLElement | null;
      if (!placeholder) return;
      const target = (placeholder.querySelector('[data-melage-placeholder-text]') as HTMLElement | null) || placeholder;
      const sel = window.getSelection();
      if (!sel) return;
      try {
        const range = document.createRange();
        if (target.childNodes.length > 0) {
          range.selectNodeContents(target);
        } else {
          range.selectNode(target);
        }
        sel.removeAllRanges();
        sel.addRange(range);
      } catch (e) {
        return;
      }
      try {
        placeholder.removeAttribute('data-melage-placeholder-id');
        placeholder.removeAttribute('data-melage-placeholder');
      } catch (e) {}
    });
  }, []);

  // Insert or transform selection into a list depending on the active tab or current focus
  const handleInsertList = useCallback((type: string) => {
    // If the user has the caret/selection inside the slide preview, prefer inserting into the slide.
    const selCheck = window.getSelection();
    let selectionInSlide = false;
    try {
      if (selCheck && selCheck.rangeCount > 0 && slideEditableRef.current) {
        const r = selCheck.getRangeAt(0);
        const common = r.commonAncestorContainer as Node;
        if (common && slideEditableRef.current.contains(common)) {
          selectionInSlide = true;
        }
      }
    } catch (e) {}

  try { void 0 && console.log('[handleInsertList] selectionInSlide=', selectionInSlide); } catch (e) {}

    // Fallback: if the current window.getSelection() didn't point inside the slide,
    // try the saved range stored by the melage-save-selection handler (document.__melage_lastRange).
    // This handles timing cases where the browser selection is lost between menu open/choice.
    if (!selectionInSlide) {
      try {
        const saved: any = (document as any).__melage_lastRange;
        if (saved && slideEditableRef.current) {
          const common = (saved.commonAncestorContainer || saved.startContainer || null) as Node | null;
          if (common && slideEditableRef.current.contains(common)) {
            try {
              const sel2 = window.getSelection();
              sel2.removeAllRanges();
              // use a clone if available to avoid reusing the same Range object
              const r2 = typeof saved.cloneRange === 'function' ? saved.cloneRange() : saved;
              sel2.addRange(r2);
              selectionInSlide = true;
            } catch (err) {
              // ignore and continue
            }
          }
        }
      } catch (e) {}
    }

    const activeElementInSlide = (() => {
      const active = document.activeElement as HTMLElement | null;
      const container = slideEditableRef.current as HTMLElement | null;
      return Boolean(active && container && container.contains(active));
    })();
    const isMarkdownFocused = Boolean(textareaRef.current && document.activeElement === textareaRef.current);
    if (!activeElementInSlide && !isMarkdownFocused) {
      selectionInSlide = false;
    }

    const listFallbackText = (() => {
      switch (type) {
        case 'unordered-asterisk':
          return '* リスト項目\n';
        case 'unordered-plus':
          return '+ リスト項目\n';
        case 'ordered':
          return '1. リスト項目\n';
        case 'ordered-paren':
          return '1) リスト項目\n';
        case 'checkbox':
          return '- [ ] リスト項目\n';
        case 'unordered-dash':
        default:
          return '- リスト項目\n';
      }
    })();

    if (!selectionInSlide && !isMarkdownFocused) {
      insertIntoMarkdownAtSlideEnd(listFallbackText);
      return;
    }

    // If markdown editor has focus and selection is NOT inside slide, transform textarea selection into a list
    if (!selectionInSlide && isMarkdownFocused && textareaRef.current) {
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
          handleInsert(listFallbackText);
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

    const placeholderId = `melage-placeholder-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
    const placeholderTextSpan = '<span data-melage-placeholder-text="true">リスト項目</span>';
    const buildPlaceholderLi = (inner: string, extraAttrs: string[] = []) => {
      const attrs = [...extraAttrs];
      if (placeholderId) {
        attrs.push('data-melage-placeholder="true"');
        attrs.push(`data-melage-placeholder-id="${placeholderId}"`);
      }
      const attrString = attrs.length ? ' ' + attrs.join(' ') : '';
      return `<li${attrString}>${inner}</li>`;
    };
    const requestPlaceholderFocus = () => focusPlaceholderById(placeholderId);

    // Ensure the slide editable has focus before performing DOM insertion so
    // that Range/Selection operations behave predictably.
    try { if (typeof container.focus === 'function') container.focus(); } catch (e) {}

    const sel = window.getSelection();
    let range: Range | null = null;
    if (sel && sel.rangeCount > 0) {
      range = sel.getRangeAt(0).cloneRange();
    } else if ((document as any).__melage_lastRange) {
      // fallback to saved range if selection isn't available on window.getSelection()
      try {
        const saved = (document as any).__melage_lastRange;
        range = saved && typeof saved.cloneRange === 'function' ? saved.cloneRange() : saved;
      } catch (e) {
        range = (document as any).__melage_lastRange || null;
      }
    }

    let html = '';
    if (type === 'ordered-paren') {
      if (!range || (range && range.collapsed)) {
        const num = orderedCounterRef.current || 1;
        const liAttrs = ['class="mb-1 ordered-paren"', `data-melage-order="${num}"`, `value="${num}"`];
        html = `<ol style="list-style-type:none; margin:0; padding-left:0.5rem">${buildPlaceholderLi(`${num}) ${placeholderTextSpan}`, liAttrs)}</ol>`;
        orderedCounterRef.current = (orderedCounterRef.current || 1) + 1;
      } else {
        const liAttrs = ['class="mb-1 ordered-paren"'];
        html = `<ol style="list-style-type:none; margin:0; padding-left:0.5rem">${buildPlaceholderLi(placeholderTextSpan, liAttrs)}</ol>`;
      }
    } else if (type === 'ordered') {
      let startAttr = '';
      const liAttrs = ['class="mb-1 ordered-dot"'];
      if (!range || (range && range.collapsed)) {
        const num = orderedCounterRef.current || 1;
        startAttr = ` start="${num}"`;
        liAttrs.push(`data-melage-order="${num}"`);
        liAttrs.push(`value="${num}"`);
        orderedCounterRef.current = (orderedCounterRef.current || 1) + 1;
      }
      html = `<ol style="list-style-type:decimal;margin:0;padding-left:0.5rem"${startAttr}>${buildPlaceholderLi(placeholderTextSpan, liAttrs)}</ol>`;
    } else if (type === 'checkbox') {
      const checkboxContent = '<input type="checkbox" disabled style="margin-left:-0.5rem;margin-right:0.25rem" /> <span data-melage-placeholder-text="true">リスト項目</span>';
      html = `<ul class="list-checkbox" style="list-style-type: none; margin:0; padding-left:0.5rem">${buildPlaceholderLi(checkboxContent, ['class="checkbox-item"'])}</ul>`;
    } else if (type === 'unordered-asterisk') {
      html = `<ul class="list-asterisk" style="list-style-type: circle; margin:0; padding-left:0.5rem">${buildPlaceholderLi(placeholderTextSpan, ['class="asterisk-item"', 'style="list-style-type:circle"'])}</ul>`;
    } else if (type === 'unordered-plus') {
      html = `<ul class="list-plus" style="list-style-type: square; margin:0; padding-left:0.5rem">${buildPlaceholderLi(placeholderTextSpan, ['class="plus-item"', 'style="list-style-type:square"'])}</ul>`;
    } else if (type === 'unordered-dash') {
      html = `<ul class="list-disc" style="list-style-type: disc; margin:0; padding-left:0.5rem">${buildPlaceholderLi(placeholderTextSpan)}</ul>`;
    } else {
      html = `<ul class="list-disc">${buildPlaceholderLi(placeholderTextSpan)}</ul>`;
    }

    if (!range) {
      // Try to restore saved selection (from melage-save-selection) and retry insertion in next tick.
      try {
        document.dispatchEvent(new CustomEvent('melage-restore-selection'));
      } catch (e) {}

      setTimeout(() => {
  try { void 0 && console.log('[handleInsertList] retry after restore: checking selection'); } catch (e) {}
        try {
          const selRetry = window.getSelection();
          let rangeRetry: Range | null = null;
          if (selRetry && selRetry.rangeCount > 0) rangeRetry = selRetry.getRangeAt(0).cloneRange();

          if (!rangeRetry) {
            // still no range -> append at end
            // Try to honor a saved marker by inserting before it if present
            try {
              const markerId = (document as any).__melage_saved_markerId;
              const markerEl = markerId ? document.querySelector(`[data-melage-selection-marker="${markerId}"]`) : null;
              try {
                if (markerEl && markerEl.parentNode) {
                  const frag = (document.createRange()).createContextualFragment(html);
                  markerEl.parentNode.insertBefore(frag, markerEl);
                  try { markerEl.parentNode.removeChild(markerEl); } catch (e) {}
                  try { delete (document as any).__melage_saved_markerId; } catch (e) {}
                } else {
                  // fallback: if a saved range exists, insert at that range
                  const saved: any = (document as any).__melage_lastRange;
                  if (saved && typeof saved.cloneRange === 'function') {
                    const sr = saved.cloneRange();
                    sr.collapse(false);
                    const frag2 = (document.createRange()).createContextualFragment(html);
                    sr.insertNode(frag2);
                  } else {
                    container.insertAdjacentHTML('beforeend', html);
                  }
                }
              } catch (err) {
                try { container.insertAdjacentHTML('beforeend', html); } catch (e) {}
              }
            } catch (err) {
              try { container.insertAdjacentHTML('beforeend', html); } catch (e) {}
            }
            try { console.warn('[handleInsertList] appended at end (no range)'); } catch (e) {}
            try {
              const wrapper = container.querySelector && container.querySelector('.slide-content') as HTMLElement | null;
              const cleanupTarget = (wrapper ?? container) as HTMLElement | null;
              if (cleanupTarget) {
                removeEmptyBlocksAdjacentToLists(cleanupTarget);
                wrapBareTextNodes(cleanupTarget);
              }
              const htmlContent = wrapper ? wrapper.innerHTML : container.innerHTML;
              setEditingSlideHTML(htmlContent);
              const converted = htmlToMarkdown(htmlContent);
              const newSlidesRaw = (slides || []).map((s: any, idx: number) => idx === currentSlideIndex ? converted : (s.content || ''));
              const newMarkdown = joinSlidesMarkdown(newSlidesRaw, markdown);
              setMarkdown(newMarkdown);
              const parsed = parseMarkdown(newMarkdown);
              setSlides(parsed);
              try { void 0 && console.log('[handleInsertList] sync after append done'); } catch (e) {}
            } catch (err) {}
            triggerSlideInputSync(container);
            requestPlaceholderFocus();
            return;
          }

          try {
            rangeRetry.deleteContents();
            const frag = rangeRetry.createContextualFragment(html);
            // If a saved marker exists, insert before the marker (precise caret spot)
            const markerId = (document as any).__melage_saved_markerId;
            const markerEl = markerId ? document.querySelector(`[data-melage-selection-marker="${markerId}"]`) : null;
            if (markerEl && markerEl.parentNode) {
              try {
                markerEl.parentNode.insertBefore(frag, markerEl);
                // last inserted node will be the previous sibling of markerEl
                const lastInsertedNode = markerEl.previousSibling;
                selRetry.removeAllRanges();
                const nr = document.createRange();
                if (lastInsertedNode) {
                  try { nr.setStartAfter(lastInsertedNode); } catch (e) { nr.setStart(container, container.childNodes.length); }
                } else {
                  try { nr.setStartBefore(markerEl); } catch (e) { nr.setStart(container, container.childNodes.length); }
                }
                nr.collapse(true);
                selRetry.addRange(nr);
                // remove marker now that we've used it
                try { if (markerEl.parentNode) markerEl.parentNode.removeChild(markerEl); } catch (e) {}
                try { delete (document as any).__melage_saved_markerId; } catch (e) {}
              } catch (e) {
                // fallback to inserting via saved range if available
                try {
                  const saved: any = (document as any).__melage_lastRange;
                  if (saved && typeof saved.cloneRange === 'function') {
                    const sr = saved.cloneRange();
                    sr.collapse(false);
                    sr.insertNode(frag);
                    // move caret after inserted fragment
                    const lastNode = sr.endContainer && sr.endContainer.nodeType === 1 ? sr.endContainer.childNodes[sr.endOffset - 1] : null;
                    try {
                      selRetry.removeAllRanges();
                      const nr2 = document.createRange();
                      if (lastNode) {
                        try { nr2.setStartAfter(lastNode); } catch (e) { nr2.setStart(container, container.childNodes.length); }
                      } else {
                        nr2.setStart(container, container.childNodes.length);
                      }
                      nr2.collapse(true);
                      selRetry.addRange(nr2);
                    } catch (e) {}
                  } else {
                    rangeRetry.insertNode(frag);
                  }
                } catch (err) {
                  rangeRetry.insertNode(frag);
                }
              }
            } else {
              // no marker available: default to inserting at range
              rangeRetry.insertNode(frag);
            }
            // ensure focus
            container.focus();

            try {
              const wrapper = container.querySelector && container.querySelector('.slide-content') as HTMLElement | null;
              const cleanupTarget = (wrapper ?? container) as HTMLElement | null;
              if (cleanupTarget) {
                removeEmptyBlocksAdjacentToLists(cleanupTarget);
                wrapBareTextNodes(cleanupTarget);
              }
              const htmlContent = wrapper ? wrapper.innerHTML : container.innerHTML;
              setEditingSlideHTML(htmlContent);
              const converted = htmlToMarkdown(htmlContent);
              const newSlidesRaw = (slides || []).map((s: any, idx: number) => idx === currentSlideIndex ? converted : (s.content || ''));
              const newMarkdown = joinSlidesMarkdown(newSlidesRaw, markdown);
              setMarkdown(newMarkdown);
              const parsed = parseMarkdown(newMarkdown);
              setSlides(parsed);
              try { void 0 && console.log('[handleInsertList] inserted via restored range'); } catch (e) {}
            } catch (err) {}
            triggerSlideInputSync(container);
            requestPlaceholderFocus();
          } catch (err) {
            // fallback append
            container.insertAdjacentHTML('beforeend', html);
            try { console.warn('[handleInsertList] fallback appended after error'); } catch (e) {}
              try {
                // If the editable container includes a nested `.slide-content` wrapper
                // use that region for conversion. Try to find the element we just
                // appended and move it into the wrapper if it landed outside.
                const wrapper = container.querySelector && container.querySelector('.slide-content') as HTMLElement | null;
                try {
                  const lastChild = container.lastChild as Node | null;
                  if (lastChild && wrapper && !wrapper.contains(lastChild)) {
                    try { wrapper.appendChild(lastChild); } catch (e) { /* ignore */ }
                  }
                } catch (e) {}

                const cleanupTarget = (wrapper ?? container) as HTMLElement | null;
                if (cleanupTarget) {
                  removeEmptyBlocksAdjacentToLists(cleanupTarget);
                  wrapBareTextNodes(cleanupTarget);
                }
                const htmlContent = wrapper ? wrapper.innerHTML : container.innerHTML;
                void 0 && console.log('[handleInsertList] currentSlideIndex=', currentSlideIndex);
                void 0 && console.log('[handleInsertList] htmlContent after insert=', htmlContent.substring(0, 400));
                setEditingSlideHTML(htmlContent);
                const converted = htmlToMarkdown(htmlContent);
                const newSlidesRaw = (slides || []).map((s: any, idx: number) => idx === currentSlideIndex ? converted : (s.content || ''));
                const newMarkdown = joinSlidesMarkdown(newSlidesRaw, markdown);
                void 0 && console.log('[handleInsertList] newMarkdown fragment=', newMarkdown.split('\n').slice(0,10).join('\n'));
                setMarkdown(newMarkdown);
                const parsed = parseMarkdown(newMarkdown);
                setSlides(parsed);
              } catch (err) { console.warn('[handleInsertList] error syncing after insert', err); }
              triggerSlideInputSync(container);
          }
        } catch (e) {
          try { container.insertAdjacentHTML('beforeend', html); } catch (err) {}
        }
      }, 0);

      return;
    }

    try {
      range.deleteContents();
      const frag = range.createContextualFragment(html);
      const lastInserted = frag.lastChild;
      // Prefer inserting at saved marker position if available
      const markerIdNow = (document as any).__melage_saved_markerId;
      const markerElNow = markerIdNow ? document.querySelector(`[data-melage-selection-marker="${markerIdNow}"]`) : null;
      if (markerElNow && markerElNow.parentNode) {
        try {
          markerElNow.parentNode.insertBefore(frag, markerElNow);
          // caret after inserted node -> previousSibling of marker
          const lastNode = markerElNow.previousSibling;
          sel.removeAllRanges();
          const newRange = document.createRange();
          if (lastNode) {
            try { newRange.setStartAfter(lastNode); } catch (e) { newRange.setStart(container, container.childNodes.length); }
          } else {
            try { newRange.setStartBefore(markerElNow); } catch (e) { newRange.setStart(container, container.childNodes.length); }
          }
          newRange.collapse(true);
          sel.addRange(newRange);
          // remove marker after using it
          try { if (markerElNow.parentNode) markerElNow.parentNode.removeChild(markerElNow); } catch (e) {}
          try { delete (document as any).__melage_saved_markerId; } catch (e) {}
        } catch (e) {
          // fallback: try saved range insertion
          try {
            const saved: any = (document as any).__melage_lastRange;
            if (saved && typeof saved.cloneRange === 'function') {
              const sr = saved.cloneRange();
              sr.collapse(false);
              sr.insertNode(frag);
              // attempt to position caret after inserted fragment
              try {
                const nr = document.createRange();
                // best-effort: place at end of container
                nr.setStart(container, container.childNodes.length);
                nr.collapse(true);
                sel.removeAllRanges();
                sel.addRange(nr);
              } catch (er) {}
            } else {
              range.insertNode(frag);
            }
          } catch (err) {
            range.insertNode(frag);
          }
        }
      } else {
        // marker not present: try saved range first, then fallback to range.insertNode
        try {
          const saved: any = (document as any).__melage_lastRange;
          if (saved && typeof saved.cloneRange === 'function') {
            const sr = saved.cloneRange();
            sr.collapse(false);
            sr.insertNode(frag);
            try {
              const nr = document.createRange();
              nr.setStart(container, container.childNodes.length);
              nr.collapse(true);
              sel.removeAllRanges();
              sel.addRange(nr);
            } catch (er) {}
          } else {
            range.insertNode(frag);
            // move caret after the inserted fragment's last node
            sel.removeAllRanges();
            const newRange = document.createRange();
            if (lastInserted) {
              try { newRange.setStartAfter(lastInserted); } catch (e) { newRange.setStart(container, container.childNodes.length); }
            } else {
              newRange.setStart(container, container.childNodes.length);
            }
            newRange.collapse(true);
            sel.addRange(newRange);
          }
        } catch (err) {
          range.insertNode(frag);
        }
      }
      container.focus();
  try { void 0 && console.log('[handleInsertList] inserted via current range'); } catch (e) {}
      // sync slide HTML -> markdown immediately so external clicks don't lose the change
            try {
              // Prefer `.slide-content` and ensure the inserted node is inside it.
              const wrapper = container.querySelector && container.querySelector('.slide-content') as HTMLElement | null;
              try {
                if (lastInserted && wrapper && !wrapper.contains(lastInserted)) {
                  try { wrapper.appendChild(lastInserted); } catch (e) { /* ignore */ }
                  try {
                    const s2 = window.getSelection();
                    s2.removeAllRanges();
                    const nr2 = document.createRange();
                    nr2.setStartAfter(lastInserted);
                    nr2.collapse(true);
                    s2.addRange(nr2);
                  } catch (e) {}
                }
              } catch (e) {}

              const cleanupTarget = (wrapper ?? container) as HTMLElement | null;
              if (cleanupTarget) {
                removeEmptyBlocksAdjacentToLists(cleanupTarget);
                wrapBareTextNodes(cleanupTarget);
              }
              const htmlContent = wrapper ? wrapper.innerHTML : container.innerHTML;
              void 0 && console.log('[handleInsertList] currentSlideIndex=', currentSlideIndex);
              void 0 && console.log('[handleInsertList] htmlContent after restored insert=', htmlContent.substring(0, 400));
              setEditingSlideHTML(htmlContent);
              const converted = htmlToMarkdown(htmlContent);
              const newSlidesRaw = (slides || []).map((s: any, idx: number) => idx === currentSlideIndex ? converted : (s.content || ''));
            const newMarkdown = joinSlidesMarkdown(newSlidesRaw, markdown);
            void 0 && console.log('[handleInsertList] newMarkdown fragment=', newMarkdown.split('\n').slice(0,10).join('\n'));
            setMarkdown(newMarkdown);
            const parsed = parseMarkdown(newMarkdown);
            setSlides(parsed);
          } catch (err) { console.warn('[handleInsertList] error syncing after restored insert', err); }
          triggerSlideInputSync(container);
          requestPlaceholderFocus();
    } catch (e) {
      container.insertAdjacentHTML('beforeend', html);
      // best-effort sync after fallback insertion
      try {
        removeEmptyBlocksAdjacentToLists(container as HTMLElement);
        wrapBareTextNodes(container as HTMLElement);
        const htmlContent = container.innerHTML;
        setEditingSlideHTML(htmlContent);
        const converted = htmlToMarkdown(htmlContent);
        const newSlidesRaw = (slides || []).map((s: any, idx: number) => idx === currentSlideIndex ? converted : (s.content || ''));
        const newMarkdown = joinSlidesMarkdown(newSlidesRaw, markdown);
        setMarkdown(newMarkdown);
        const parsed = parseMarkdown(newMarkdown);
        setSlides(parsed);
      } catch (err) {}
      triggerSlideInputSync(container);
      requestPlaceholderFocus();
    }
  }, [
    markdown,
    setMarkdown,
    handleInsert,
    slides,
    currentSlideIndex,
    setEditingSlideHTML,
    setSlides,
    htmlToMarkdown,
    parseMarkdown,
    focusPlaceholderById,
    triggerSlideInputSync,
    insertIntoMarkdownAtSlideEnd
  ]);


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
    reader.onload = async () => {
        const dataUrl = reader.result as string;
        // If markdown editor has focus, insert markdown image syntax into textarea instead
        if (textareaRef.current && document.activeElement === textareaRef.current) {
          const mdImage = `![${file.name}](${dataUrl})\n`;
          // use handleInsert so cursor/selection is respected
          handleInsert(mdImage);
          return;
        }
  const el = slideEditableRef.current;
  if (!el) return;
  // Attempt to restore the saved selection (marker/range/textarea) before focusing
  // and performing the insert. Toolbar actions save the selection on mousedown,
  // but the file picker round-trip can clear the live window.getSelection(), so
  // restore now to ensure insertion happens at the original caret.
  try { document.dispatchEvent(new CustomEvent('melage-restore-selection')); } catch (e) {}
  // give the browser a tick to apply the restored range
  await new Promise(res => setTimeout(res, 0));
  el.focus();
  const sel = window.getSelection();
  let range: Range | null = null;
        if (sel && sel.rangeCount > 0) {
          range = sel.getRangeAt(0);
        }
        if (!range) {
          // append at end
          el.insertAdjacentHTML('beforeend', `<img src="${dataUrl}" alt="${file.name}" style="width:40%; max-width:40%; height:auto; max-height:40vh;" />`);
        } else {
          try {
            range.deleteContents();
            const frag = range.createContextualFragment(`<img src="${dataUrl}" alt="${file.name}" style="width:40%; max-width:40%; height:auto; max-height:40vh;" />`);
            const lastInserted = frag.lastChild;
            range.insertNode(frag);
            // move caret after the inserted node (use lastInserted reference)
            sel.removeAllRanges();
            const newRange = document.createRange();
            if (lastInserted) {
              try { newRange.setStartAfter(lastInserted); } catch (e) { newRange.setStart(el, el.childNodes.length); }
            } else {
              newRange.setStart(el, el.childNodes.length);
            }
            newRange.collapse(true);
            sel.addRange(newRange);
          } catch (err) {
            // fallback: append
            el.insertAdjacentHTML('beforeend', `<img src="${dataUrl}" alt="${file.name}" style="width:40%; max-width:40%; height:auto; max-height:40vh;" />`);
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
          const newMarkdown = joinSlidesMarkdown(newSlidesRaw, markdown);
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
  }, [slideEditableRef, htmlToMarkdown, slides, currentSlideIndex, setMarkdown, setSlides, handleInsert, markdown, parseMarkdown]);

  // セマンティクス行をスライド上にドロップして開始行/終了行を設定する
  const handleSemanticRowDropOnSlide = useCallback((e: React.DragEvent) => {
    try { e.preventDefault(); } catch {}
    const raw = e.dataTransfer.getData('application/x-melage-semantic-row') || e.dataTransfer.getData('text/plain');
    if (!raw) return;
    let info: any = null;
    try { info = JSON.parse(raw); } catch { /* text/plain fallback may be just an index */ info = { globalIndex: parseInt(raw) }; }
    if (!info || typeof info.globalIndex !== 'number' || isNaN(info.globalIndex)) return;

    const wrapper = slideEditableRef.current as HTMLElement | null;
    if (!wrapper) return;
    
    // .slide-content 内のブロックのみを対象にする
    const slideContent = wrapper.querySelector('.slide-content') as HTMLElement | null;
    const searchRoot = slideContent || wrapper;
    
    // 改行ブロックとして扱う要素を広げる
    const blocks = Array.from(searchRoot.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6')) as HTMLElement[];
    
    // try {
    //   void 0 && console.debug('[semantic-drop] slideScale=', slideScale, 'blocks.length=', blocks.length, 'clientY=', e.clientY);
    //   blocks.forEach((b, i) => {
    //     const r = b.getBoundingClientRect();
    //     void 0 && console.debug(`  block[${i}]: tag=${b.tagName} top=${r.top} bottom=${r.bottom} text="${b.textContent?.substring(0, 20)}"`);
    //   });
    // } catch {}
    
    if (blocks.length === 0) {
      // ブロックが無ければ先頭行として扱う
      const slideStartGlobalEmpty = calculateSlideStartLine(currentSlideIndex, markdown);
      const globalLineEmpty = slideStartGlobalEmpty + 1;
      const rowsEmpty = Array.isArray(semanticData[currentSlideIndex]) ? [...semanticData[currentSlideIndex]] : [];
      const rEmpty = rowsEmpty.find(r => r.globalIndex === info.globalIndex);
      if (!rEmpty) return;
      rEmpty.lineRanges = [{ start: globalLineEmpty, end: globalLineEmpty }];
      rEmpty.slideIndex = currentSlideIndex;
      applySemanticDataUpdate({ ...semanticData, [currentSlideIndex]: rowsEmpty });
      // try { void 0 && console.debug('[semantic-drop] empty slide assigned globalLine=', globalLineEmpty); } catch {}
      return;
    }

    // slide-content上で複数行選択されているかチェック（保存された選択範囲を優先）
    let startBlockIdx = -1;
    let endBlockIdx = -1;
    
    // まず保存された選択範囲を確認
    if (savedSelectionRangeRef.current) {
      startBlockIdx = savedSelectionRangeRef.current.startBlockIdx;
      endBlockIdx = savedSelectionRangeRef.current.endBlockIdx;
      // try {
      //   void 0 && console.debug('[semantic-drop] Using saved selection: startBlockIdx=', startBlockIdx, 'endBlockIdx=', endBlockIdx);
      // } catch {}
    } else {
      // 保存された選択範囲がない場合は現在の選択範囲を確認
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        const startNode = range.startContainer;
        const endNode = range.endContainer;
        
        // 開始・終了ノードが含まれるブロック要素を探す
        const findBlockIndex = (node: Node): number => {
          let current: Node | null = node;
          while (current && current !== searchRoot) {
            if (current instanceof HTMLElement) {
              const idx = blocks.indexOf(current);
              if (idx !== -1) return idx;
            }
            current = current.parentNode;
          }
          return -1;
        };
        
        startBlockIdx = findBlockIndex(startNode);
        endBlockIdx = findBlockIndex(endNode);
        
        if (startBlockIdx !== -1 && endBlockIdx !== -1) {
          // 範囲が逆の場合は入れ替え
          if (startBlockIdx > endBlockIdx) {
            [startBlockIdx, endBlockIdx] = [endBlockIdx, startBlockIdx];
          }
          // try {
          //   void 0 && console.debug('[semantic-drop] Current selection detected: startBlockIdx=', startBlockIdx, 'endBlockIdx=', endBlockIdx);
          // } catch {}
        } else {
          // 選択範囲が見つからない場合はドロップ位置のみ使用
          startBlockIdx = -1;
          endBlockIdx = -1;
        }
      }
    }
    
    // 選択範囲がない場合はドロップ位置の1行のみ
    if (startBlockIdx === -1 || endBlockIdx === -1) {
      const y = e.clientY;
      let targetIdx = blocks.findIndex(b => {
        const r = b.getBoundingClientRect();
        return y >= r.top && y <= r.bottom;
      });
      if (targetIdx === -1) {
        let best = 0; let bestDist = Infinity;
        blocks.forEach((b,i) => { const r = b.getBoundingClientRect(); const mid = (r.top + r.bottom)/2; const d = Math.abs(y - mid); if (d < bestDist) { bestDist = d; best = i; } });
        targetIdx = best;
      }
      startBlockIdx = targetIdx;
      endBlockIdx = targetIdx;
    }
    
    // try {
    //   void 0 && console.debug('[semantic-drop] final range: startBlockIdx=', startBlockIdx, 'endBlockIdx=', endBlockIdx);
    // } catch {}
    
    const slideStartGlobal = calculateSlideStartLine(currentSlideIndex, markdown);
    const globalStartLine = slideStartGlobal + startBlockIdx + 1;
    const globalEndLine = slideStartGlobal + endBlockIdx + 1;
    
    try {
      void 0 && console.log('[semantic-drop] slideStartGlobal=', slideStartGlobal, 'startBlockIdx=', startBlockIdx, 'endBlockIdx=', endBlockIdx, '=> globalStartLine=', globalStartLine, 'globalEndLine=', globalEndLine);
    } catch {}
    // グローバルインデックスから元データ行を特定（全スライド走査）
    let foundSlideIdx: number | null = null;
    let foundLocalIdx: number | null = null;
    for (const [sIdxStr, rows] of Object.entries(semanticData as any)) {
      const sIdx = parseInt(sIdxStr);
      if (!Array.isArray(rows)) continue;
      for (let i = 0; i < rows.length; i++) {
        if (rows[i].globalIndex === info.globalIndex || rows[i].globalIndex == null) {
          // globalIndex が未設定の場合は推定: 全体再構築後に付与されるため local fallback
          if (rows[i].globalIndex === info.globalIndex) {
            foundSlideIdx = sIdx; foundLocalIdx = i; break;
          }
        }
      }
      if (foundSlideIdx !== null) break;
    }
    // fallback: originalSlideIndex があれば使用
    if (foundSlideIdx === null && typeof info.originalSlideIndex === 'number') {
      const rows = semanticData[info.originalSlideIndex] || [];
      foundSlideIdx = info.originalSlideIndex;
      if (rows[info.localIndex]) foundLocalIdx = info.localIndex;
    }
    if (foundSlideIdx === null || foundLocalIdx === null) return;

    const targetRows = Array.isArray(semanticData[foundSlideIdx]) ? [...semanticData[foundSlideIdx]] : [];
    const row = targetRows[foundLocalIdx];
    if (!row) return;

    // 行番号範囲は上書き（新しい対応付けを優先）
    const highlightLines = buildHighlightLinesFromRanges([{ start: globalStartLine, end: globalEndLine }]);
    row.highlightLines = highlightLines;
    row.lineRanges = buildLineRangesFromLines(highlightLines);
    row.lastKnownPosition = highlightLines.length > 0 ? highlightLines[0] : row.lastKnownPosition;
    // When a row is associated to slide content via drag-drop, mark visibility as explicit
    try { row.visibility = 'explicit'; } catch (e) {}
    row.slideIndex = currentSlideIndex;
    // 新しいスライドへ移動する場合: 配列から削除して移動
    if (foundSlideIdx !== currentSlideIndex) {
      const newSource = targetRows.filter((_, idx) => idx !== foundLocalIdx);
      const destRows = Array.isArray(semanticData[currentSlideIndex]) ? [...semanticData[currentSlideIndex]] : [];
      destRows.push(row);
      applySemanticDataUpdate({ ...semanticData, [foundSlideIdx]: newSource, [currentSlideIndex]: destRows });
    } else {
      targetRows[foundLocalIdx] = row;
      applySemanticDataUpdate({ ...semanticData, [currentSlideIndex]: targetRows });
    }

    // textContent 更新（スライド内の該当行抽出）
    try {
      const slideContent = slides[currentSlideIndex]?.content || '';
      const lines = slideContent.split('\n');
      const slideStartLine = calculateSlideStartLine(currentSlideIndex, markdown);
      const relStartIdx = globalStartLine - slideStartLine - 1;
      const relEndIdx = globalEndLine - slideStartLine - 1;
      if (relStartIdx >= 0 && relEndIdx < lines.length) {
        row.textContent = lines.slice(relStartIdx, relEndIdx + 1).join('\n');
        row.lastKnownPosition = globalStartLine;
      }
    } catch {}
    try { void 0 && console.log('[semantic-drop] globalIndex=', info.globalIndex, '-> globalStartLine=', globalStartLine, 'globalEndLine=', globalEndLine, 'slideIndex=', currentSlideIndex); } catch {}
    if (selectedSemanticRow === info.globalIndex && typeof setSemanticHighlightedLines === 'function') {
      try {
        const highlightLines = [];
        for (let i = globalStartLine; i <= globalEndLine; i++) {
          highlightLines.push(i - 1);
        }
        setSemanticHighlightedLines(highlightLines);
      } catch {}
    }
    
    // ドロップ完了後、保存された選択範囲をクリア（視覚表示も消す）
    try {
      const wrapper = slideEditableRef.current as HTMLElement | null;
      if (wrapper) {
        const slideContent = wrapper.querySelector('.slide-content') as HTMLElement | null;
        const searchRoot = slideContent || wrapper;
        const blocks = Array.from(searchRoot.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6')) as HTMLElement[];
            blocks.forEach(b => {
              if (b.hasAttribute('data-saved-selection')) {
                b.removeAttribute('data-saved-selection');
                if (b.getAttribute('data-inference-highlight') === 'true') {
                  b.style.setProperty('background-color', '#d8b4fe', 'important');
                } else if (b.getAttribute('data-semantic-highlight') === 'true') {
                  b.style.setProperty('background-color', '#fef08a', 'important');
                } else {
                  b.style.removeProperty('background-color');
                }
              }
            });
      }
    } catch (e) {}
    savedSelectionRangeRef.current = null;
    // try {
    //   void 0 && console.debug('[semantic-drop] Cleared saved selection');
    // } catch {}
  }, [markdown, currentSlideIndex, semanticData, selectedSemanticRow, setSemanticHighlightedLines, slides, applySemanticDataUpdate]);

  const handleSemanticRowDragOverOnSlide = useCallback((e: React.DragEvent) => {
    try { e.preventDefault(); } catch {}
  }, []);

  // Global insertion hook for ShapePicker → inserts a simple SVG shape at caret in the slide preview
  useEffect(() => {
    // Track last inserted shape position for consecutive inserts without caret/marker
    let lastInsertedShapeId: string | null = null;

    (window as any).__melage_insert_shape = (type: string) => {
      try { void 0 && console.log('[__melage_insert_shape] type=', type); } catch (e) {}
      const w = 160;
      const h = 100;
      let svg = '';
      if (type === 'rectangle') {
        svg = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg"><rect width="${w}" height="${h}" fill="#e5e7eb" stroke="#374151"/><text x="${w/2}" y="${h/2}" text-anchor="middle" dominant-baseline="middle" fill="#374151" font-size="16" font-family="sans-serif" class="shape-text"></text></svg>`;
      } else if (type === 'circle') {
        svg = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg"><circle cx="${w/2}" cy="${h/2}" r="${Math.min(w,h)/2 - 8}" fill="#e5e7eb" stroke="#374151"/><text x="${w/2}" y="${h/2}" text-anchor="middle" dominant-baseline="middle" fill="#374151" font-size="16" font-family="sans-serif" class="shape-text"></text></svg>`;
      } else if (type === 'triangle') {
        svg = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg"><polygon points="${w/2},12 ${w-12},${h-12} 12,${h-12}" fill="#e5e7eb" stroke="#374151"/><text x="${w/2}" y="${h/2 + 10}" text-anchor="middle" dominant-baseline="middle" fill="#374151" font-size="16" font-family="sans-serif" class="shape-text"></text></svg>`;
      } else if (type === 'line') {
        const stroke = '#374151';
        const sw = 3;
        svg = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg"><line x1="8" y1="${h-8}" x2="${w-8}" y2="8" stroke="${stroke}" stroke-width="${sw}"/><text x="${w/2}" y="${h/2}" text-anchor="middle" dominant-baseline="middle" fill="#374151" font-size="16" font-family="sans-serif" class="shape-text"></text></svg>`;
      } else {
        svg = `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg"><rect width="${w}" height="${h}" fill="#e5e7eb" stroke="#374151"/><text x="${w/2}" y="${h/2}" text-anchor="middle" dominant-baseline="middle" fill="#374151" font-size="16" font-family="sans-serif" class="shape-text"></text></svg>`;
      }

      // Wrap svg in a shape container so DOM structure remains stable and we can relocate precisely.
      // Add inline styles for positioning and resizing capability.
      const shapeId = `shape_${Date.now().toString(36)}_${Math.floor(Math.random()*10000)}`;
  const shapeHtml = `<div class="shape" data-shape-id="${shapeId}" style="position:absolute;left:0;top:0;cursor:move;z-index:1;">${svg}</div>`;

      // Always insert into the slide preview (contentEditable) even if markdown tab is active.
      // This ensures consistent placement (using markers/ranges) and avoids the markdown→HTML
      // conversion from reordering shapes. The slide→markdown sync will reflect the change
      // immediately in the markdown editor.
      // (Removed the activeTab==='markdown' early-return path that was causing position drift.)

      // Insert into the contentEditable slide preview
      const el = slideEditableRef.current;
      if (!el) return;
      
      // Ensure focus and try to use saved marker/range for precise insertion
      try { if (typeof el.focus === 'function') el.focus(); } catch (e) {}
      
      const sel = window.getSelection();
      let range: Range | null = null;
      if (sel && sel.rangeCount > 0) {
        const r = sel.getRangeAt(0).cloneRange();
        // Use the range only if it's inside the slide editable; otherwise ignore
        if (el.contains(r.commonAncestorContainer)) {
          range = r;
        }
      }
      
      // Try to use saved marker for precise insertion at original caret
      const markerIdNow = (document as any).__melage_saved_markerId;
      const markerElNow = markerIdNow ? document.querySelector(`[data-melage-selection-marker="${markerIdNow}"]`) : null;
      try { void 0 && console.log('[__melage_insert_shape] markerId=', markerIdNow, 'markerEl exists=', !!markerElNow, 'hasRange=', !!range); } catch (e) {}
      
      if (markerElNow && markerElNow.parentNode) {
        try {
          const frag = (document.createRange()).createContextualFragment(shapeHtml);
          markerElNow.parentNode.insertBefore(frag, markerElNow);
          // After insertion, ensure the shape is inside .slide-content
          try {
            const wrapper = el.querySelector && el.querySelector('.slide-content') as HTMLElement | null;
            const shapeEl = document.querySelector(`[data-shape-id="${shapeId}"]`) as HTMLElement | null;
            if (wrapper && shapeEl && !wrapper.contains(shapeEl)) {
              // Shape was inserted outside wrapper, move it to just before the marker
              const markerInWrapper = wrapper.contains(markerElNow);
              if (markerInWrapper) {
                try { wrapper.insertBefore(shapeEl, markerElNow); } catch (e) {}
              } else {
                try { wrapper.appendChild(shapeEl); } catch (e) {}
              }
            }
          } catch (e) {}

          // Place caret after the inserted shape
          const shapeEl = document.querySelector(`[data-shape-id="${shapeId}"]`) as HTMLElement | null;
          sel.removeAllRanges();
          const newRange = document.createRange();
          if (shapeEl) {
            try { newRange.setStartAfter(shapeEl); } catch (e) { newRange.setStart(el, el.childNodes.length); }
          } else {
            try { newRange.setStartBefore(markerElNow); } catch (e) { newRange.setStart(el, el.childNodes.length); }
          }
          newRange.collapse(true);
          sel.addRange(newRange);
          lastInsertedShapeId = shapeId;
          try { void 0 && console.log('[__melage_insert_shape] inserted via marker'); } catch (e) {}
        } catch (e) {
          // fallback to range or append
          if (range) {
            try {
              range.deleteContents();
              const frag = range.createContextualFragment(shapeHtml);
              range.insertNode(frag);
              // ensure inserted shape resides inside .slide-content even if the range was outside
              try {
                const wrapper = el.querySelector && el.querySelector('.slide-content') as HTMLElement | null;
                const shapeEl = document.querySelector(`[data-shape-id="${shapeId}"]`) as HTMLElement | null;
                if (wrapper && shapeEl && !wrapper.contains(shapeEl)) {
                  try { wrapper.appendChild(shapeEl); } catch (e) {}
                }
              } catch (e) {}
              try { void 0 && console.log('[__melage_insert_shape] inserted via current range'); } catch (er) {}
            } catch (err) { el.insertAdjacentHTML('beforeend', shapeHtml); }
          } else {
            el.insertAdjacentHTML('beforeend', shapeHtml);
          }
        }
      } else if (range) {
        // no marker: try saved range
        try {
          const saved: any = (document as any).__melage_lastRange;
          if (saved && typeof saved.cloneRange === 'function') {
            const sr = saved.cloneRange();
            sr.collapse(false);
            const frag2 = (document.createRange()).createContextualFragment(shapeHtml);
            sr.insertNode(frag2);
            try { void 0 && console.log('[__melage_insert_shape] inserted via saved range'); } catch (e) {}
            // ensure inserted shape resides inside .slide-content
            try {
              const wrapper = el.querySelector && el.querySelector('.slide-content') as HTMLElement | null;
              const shapeEl = document.querySelector(`[data-shape-id="${shapeId}"]`) as HTMLElement | null;
              if (wrapper && shapeEl && !wrapper.contains(shapeEl)) {
                try { wrapper.appendChild(shapeEl); } catch (e) {}
              }
            } catch (e) {}
          } else {
            range.deleteContents();
            const frag = range.createContextualFragment(shapeHtml);
            const lastInserted = frag.lastChild;
            range.insertNode(frag);
            sel.removeAllRanges();
            const newRange = document.createRange();
            if (lastInserted) {
              try { newRange.setStartAfter(lastInserted); } catch (e) { newRange.setStart(el, el.childNodes.length); }
            } else {
              newRange.setStart(el, el.childNodes.length);
            }
            newRange.collapse(true);
            sel.addRange(newRange);
            lastInsertedShapeId = shapeId; // remember for consecutive inserts
            try { void 0 && console.log('[__melage_insert_shape] inserted via range fallback'); } catch (e) {}
            // ensure inserted shape resides inside .slide-content
            try {
              const wrapper = el.querySelector && el.querySelector('.slide-content') as HTMLElement | null;
              const shapeEl = document.querySelector(`[data-shape-id="${shapeId}"]`) as HTMLElement | null;
              if (wrapper && shapeEl && !wrapper.contains(shapeEl)) {
                try { wrapper.appendChild(shapeEl); } catch (e) {}
              }
            } catch (e) {}
          }
        } catch (err) {
          el.insertAdjacentHTML('beforeend', shapeHtml);
        }
      } else {
        // no marker and no range: insert after the last inserted shape, or at start if this is the first
        try {
          const wrapper = el.querySelector && el.querySelector('.slide-content') as HTMLElement | null;
          if (wrapper) {
            const frag = (document.createRange()).createContextualFragment(shapeHtml);
            // Try to insert after the last shape we inserted
            const lastShape = lastInsertedShapeId ? document.querySelector(`[data-shape-id="${lastInsertedShapeId}"]`) : null;
            if (lastShape && wrapper.contains(lastShape) && lastShape.nextSibling) {
              wrapper.insertBefore(frag, lastShape.nextSibling);
              try { void 0 && console.log('[__melage_insert_shape] inserted after last shape id=', lastInsertedShapeId); } catch (e) {}
            } else if (lastShape && wrapper.contains(lastShape)) {
              wrapper.appendChild(frag);
              try { void 0 && console.log('[__melage_insert_shape] appended after last shape id=', lastInsertedShapeId); } catch (e) {}
            } else {
              // first insert or last shape not found: append at end for more natural placement
              wrapper.appendChild(frag);
              try { void 0 && console.log('[__melage_insert_shape] appended at slide-content end (first insert)'); } catch (e) {}
            }
            lastInsertedShapeId = shapeId;
          } else {
            el.insertAdjacentHTML('beforeend', shapeHtml);
            lastInsertedShapeId = shapeId;
            try { void 0 && console.log('[__melage_insert_shape] appended at end (no wrapper)'); } catch (e) {}
          }
        } catch (err) {
          el.insertAdjacentHTML('beforeend', shapeHtml);
          lastInsertedShapeId = shapeId;
          try { void 0 && console.log('[__melage_insert_shape] appended after error'); } catch (e) {}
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
        const newMarkdown = joinSlidesMarkdown(newSlidesRaw, markdown);
        setMarkdown(newMarkdown);
        const parsed = parseMarkdown(newMarkdown);
        setSlides(parsed);
      } catch (err) {
        console.error('shape insert sync failed', err);
      }
      // auto-select the newly inserted shape to make it visible (brings z-index up and shows handles)
      try {
        const attemptReselect = (delays: number[]) => {
          delays.forEach(d => {
            setTimeout(() => {
              const inserted = document.querySelector(`[data-shape-id="${shapeId}"]`) as HTMLElement | null;
              if (inserted) inserted.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            }, d);
          });
        };
        attemptReselect([0, 60, 120, 240]);
      } catch (e) {}
    };

    return () => { try { delete (window as any).__melage_insert_shape; } catch (e) {} };
  }, [slideEditableRef, htmlToMarkdown, slides, currentSlideIndex, setMarkdown, setSlides, textareaRef, handleInsert, markdown, parseMarkdown]);

  // Expose a global helper so the toolbar can insert a large title directly into the slide when it has focus.
  useEffect(() => {
    (window as any).__melage_insert_title = () => {
      const el = slideEditableRef.current;
      if (!el) return false;

      try { if (typeof el.focus === 'function') el.focus(); } catch (e) {}

      const titleId = `melage_title_${Date.now().toString(36)}_${Math.floor(Math.random() * 10000)}`;
      const titleHtml = `<h1 data-melage-title-id="${titleId}" style="font-size:2em;font-weight:bold;margin:0.5em 0;">タイトル</h1>`;

      const resolveRangeInsideSlide = (): Range | null => {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          const r = sel.getRangeAt(0);
          if (el.contains(r.commonAncestorContainer)) {
            return r.cloneRange();
          }
        }
        try {
          const saved: any = (document as any).__melage_lastRange;
          if (saved) {
            const candidate = typeof saved.cloneRange === 'function' ? saved.cloneRange() : saved;
            const common = candidate?.commonAncestorContainer || candidate?.startContainer || null;
            if (common && el.contains(common)) return candidate;
          }
        } catch (err) {}
        return null;
      };

      let inserted = false;
      const markerId = (document as any).__melage_saved_markerId;
      const markerEl = markerId ? document.querySelector(`[data-melage-selection-marker="${markerId}"]`) : null;

      try {
        if (markerEl && markerEl.parentNode) {
          const frag = (document.createRange()).createContextualFragment(titleHtml);
          markerEl.parentNode.insertBefore(frag, markerEl);
          inserted = true;
          try { markerEl.parentNode.removeChild(markerEl); } catch (e) {}
          try { delete (document as any).__melage_saved_markerId; } catch (e) {}
        } else {
          const range = resolveRangeInsideSlide();
          if (range) {
            const frag = range.createContextualFragment(titleHtml);
            range.deleteContents();
            range.insertNode(frag);
            inserted = true;
          } else {
            const wrapper = el.querySelector && el.querySelector('.slide-content') as HTMLElement | null;
            if (wrapper) {
              wrapper.insertAdjacentHTML('beforeend', titleHtml);
            } else {
              el.insertAdjacentHTML('beforeend', titleHtml);
            }
            inserted = true;
          }
        }
      } catch (error) {
        try { el.insertAdjacentHTML('beforeend', titleHtml); inserted = true; } catch (e) {}
      }

      if (!inserted) return false;

      const wrapper = el.querySelector && el.querySelector('.slide-content') as HTMLElement | null;
      const insertedEl = document.querySelector(`[data-melage-title-id="${titleId}"]`) as HTMLElement | null;
      if (wrapper && insertedEl && !wrapper.contains(insertedEl)) {
        try { wrapper.appendChild(insertedEl); } catch (e) {}
      }

      try {
        const sel = window.getSelection();
        if (sel && insertedEl) {
          const newRange = document.createRange();
          newRange.setStartAfter(insertedEl);
          newRange.collapse(true);
          sel.removeAllRanges();
          sel.addRange(newRange);
        }
      } catch (e) {}

      const html = el.innerHTML;
      setEditingSlideHTML(html);
      try {
        const converted = htmlToMarkdown(html);
        const newSlidesRaw = (slides || []).map((s: any, idx: number) => (idx === currentSlideIndex ? converted : (s?.content || '')));
        const newMarkdown = joinSlidesMarkdown(newSlidesRaw, markdown);
        setMarkdown(newMarkdown);
        const parsed = parseMarkdown(newMarkdown);
        setSlides(parsed);
      } catch (err) {
        console.error('title insert sync failed', err);
      }

      return true;
    };

    return () => { try { delete (window as any).__melage_insert_title; } catch (e) {} };
  }, [slideEditableRef, htmlToMarkdown, slides, currentSlideIndex, setMarkdown, setSlides, parseMarkdown, markdown]);

  // Shape resizing functionality: add resize handles to shapes and enable drag-to-resize
  useEffect(() => {
    const el = slideEditableRef.current;
    if (!el) return;

    let selectedShape: HTMLElement | null = null;
    let resizeHandles: HTMLElement[] = [];
    let isResizing = false;
    let isDragging = false;
    let resizeDirection = '';
  let dragStartX = 0;
    let dragStartY = 0;
    let shapeStartX = 0;
    let shapeStartY = 0;
    let startX = 0;
    let startY = 0;
    let startWidth = 0;
    let startHeight = 0;
    let startTranslateX = 0;
    let startTranslateY = 0;
  // line-specific drag state
  let isLineDragging = false;
  let lineDragTarget: '1' | '2' | '' = '';
  let lineDragStartX = 0;
  let lineDragStartY = 0;
  let startLineX1 = 0, startLineY1 = 0, startLineX2 = 0, startLineY2 = 0;

    const createResizeHandles = (shape: HTMLElement) => {
      // Remove any existing handles first
      removeResizeHandles();
      selectedShape = shape;

      // Check if this is a line shape
      const svg = shape.querySelector('svg');
      const ln = svg ? (svg.querySelector('line') as SVGLineElement | null) : null;
      const isLine = !!ln;

      // For line shapes, skip the 8-direction resize handles (only use endpoint handles)
      if (!isLine) {
        const positions = [
          { name: 'nw', cursor: 'nw-resize', top: '-4px', left: '-4px' },
          { name: 'n', cursor: 'n-resize', top: '-4px', left: '50%', transform: 'translateX(-50%)' },
          { name: 'ne', cursor: 'ne-resize', top: '-4px', right: '-4px' },
          { name: 'e', cursor: 'e-resize', top: '50%', right: '-4px', transform: 'translateY(-50%)' },
          { name: 'se', cursor: 'se-resize', bottom: '-4px', right: '-4px' },
          { name: 's', cursor: 's-resize', bottom: '-4px', left: '50%', transform: 'translateX(-50%)' },
          { name: 'sw', cursor: 'sw-resize', bottom: '-4px', left: '-4px' },
          { name: 'w', cursor: 'w-resize', top: '50%', left: '-4px', transform: 'translateY(-50%)' }
        ];

        positions.forEach(pos => {
          const handle = document.createElement('div');
          handle.className = 'resize-handle';
          handle.dataset.direction = pos.name;
          handle.style.position = 'absolute';
          handle.style.width = '8px';
          handle.style.height = '8px';
          handle.style.background = '#3b82f6';
          handle.style.border = '1px solid #fff';
          handle.style.borderRadius = '50%';
          handle.style.cursor = pos.cursor;
          handle.style.zIndex = '1000';
          if (pos.top) handle.style.top = pos.top;
          if (pos.bottom) handle.style.bottom = pos.bottom;
          if (pos.left) handle.style.left = pos.left;
          if (pos.right) handle.style.right = pos.right;
          if (pos.transform) handle.style.transform = pos.transform;

          handle.addEventListener('mousedown', startResize);
          shape.appendChild(handle);
          resizeHandles.push(handle);
        });
      }

      // If line shape, add endpoint handles for free orientation
      const addEndpointHandle = (x: number, y: number, endpoint: '1' | '2') => {
        const h = document.createElement('div');
        h.className = 'line-endpoint-handle';
        (h as any).dataset.endpoint = endpoint;
        h.style.position = 'absolute';
        h.style.width = '10px';
        h.style.height = '10px';
        h.style.background = '#10b981';
        h.style.border = '2px solid #fff';
        h.style.borderRadius = '50%';
        h.style.cursor = 'move';
        h.style.left = `${Math.max(0, x - 5)}px`;
        h.style.top = `${Math.max(0, y - 5)}px`;
        h.style.zIndex = '1001';
        h.addEventListener('mousedown', startLineEndpointDrag);
        shape.appendChild(h);
        resizeHandles.push(h);
      };
      if (ln) {
        const x1 = parseFloat(ln.getAttribute('x1') || '0');
        const y1 = parseFloat(ln.getAttribute('y1') || '0');
        const x2 = parseFloat(ln.getAttribute('x2') || '0');
        const y2 = parseFloat(ln.getAttribute('y2') || '0');
        addEndpointHandle(x1, y1, '1');
        addEndpointHandle(x2, y2, '2');
      }

      // Add visual feedback: border around selected shape (skip outline for line shapes to keep line visible)
      if (!isLine) {
        shape.style.outline = '2px solid #3b82f6';
        shape.style.outlineOffset = '2px';
      }
      // Bring shape above text while selected so handles remain clickable
      shape.style.zIndex = '100';
      
      // Enable dragging on the shape itself (but not on resize handles)
      shape.addEventListener('mousedown', startDrag);
    };

    const removeResizeHandles = () => {
      resizeHandles.forEach(h => {
        try {
          h.removeEventListener('mousedown', startResize);
          if (h.parentNode) h.parentNode.removeChild(h);
        } catch (e) {}
      });
      resizeHandles = [];
      if (selectedShape) {
        selectedShape.style.outline = '';
        selectedShape.style.outlineOffset = '';
        // Return shape to default layer when deselected (z-index:1 keeps it visible above text)
        selectedShape.style.zIndex = '1';
        selectedShape.removeEventListener('mousedown', startDrag);
        selectedShape = null;
      }

      // Remove endpoint dragging listeners if any
      document.removeEventListener('mousemove', handleLineEndpointDrag);
      document.removeEventListener('mouseup', stopLineEndpointDrag);
    };

    const updateLineEndpointHandles = (shape: HTMLElement) => {
      const svg = shape.querySelector('svg');
      const ln = svg ? (svg.querySelector('line') as SVGLineElement | null) : null;
      if (!ln) return;
      const x1 = parseFloat(ln.getAttribute('x1') || '0');
      const y1 = parseFloat(ln.getAttribute('y1') || '0');
      const x2 = parseFloat(ln.getAttribute('x2') || '0');
      const y2 = parseFloat(ln.getAttribute('y2') || '0');
      const handles = shape.querySelectorAll('.line-endpoint-handle') as NodeListOf<HTMLElement>;
      handles.forEach(h => {
        const ep = (h as any).dataset.endpoint;
        if (ep === '1') {
          h.style.left = `${Math.max(0, x1 - 5)}px`;
          h.style.top = `${Math.max(0, y1 - 5)}px`;
        } else if (ep === '2') {
          h.style.left = `${Math.max(0, x2 - 5)}px`;
          h.style.top = `${Math.max(0, y2 - 5)}px`;
        }
      });
    };

    const startLineEndpointDrag = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!selectedShape || !target.classList.contains('line-endpoint-handle')) return;
      e.preventDefault();
      e.stopPropagation();
      isLineDragging = true;
      lineDragTarget = ((target as any).dataset.endpoint as any) || '';
      lineDragStartX = e.clientX;
      lineDragStartY = e.clientY;
      const svg = selectedShape.querySelector('svg');
      const ln = svg ? (svg.querySelector('line') as SVGLineElement | null) : null;
      if (ln) {
        startLineX1 = parseFloat(ln.getAttribute('x1') || '0');
        startLineY1 = parseFloat(ln.getAttribute('y1') || '0');
        startLineX2 = parseFloat(ln.getAttribute('x2') || '0');
        startLineY2 = parseFloat(ln.getAttribute('y2') || '0');
      }
      document.addEventListener('mousemove', handleLineEndpointDrag);
      document.addEventListener('mouseup', stopLineEndpointDrag);
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'move';
    };

    const handleLineEndpointDrag = (e: MouseEvent) => {
      if (!isLineDragging || !selectedShape) return;
      e.preventDefault();
      const svg = selectedShape.querySelector('svg') as SVGSVGElement | null;
      const ln = svg ? (svg.querySelector('line') as SVGLineElement | null) : null;
      if (!svg || !ln || !lineDragTarget) return;
      
      // Get shape's bounding rectangle to convert screen coordinates to SVG coordinates
      const shapeRect = selectedShape.getBoundingClientRect();
      const svgX = e.clientX - shapeRect.left;
      const svgY = e.clientY - shapeRect.top;
      
      // Update the appropriate endpoint based on which handle is being dragged
      let x1 = startLineX1, y1 = startLineY1, x2 = startLineX2, y2 = startLineY2;
      if (lineDragTarget === '1') {
        x1 = Math.max(0, svgX);
        y1 = Math.max(0, svgY);
      } else if (lineDragTarget === '2') {
        x2 = Math.max(0, svgX);
        y2 = Math.max(0, svgY);
      }
      
      // Calculate required SVG size to contain both endpoints with padding
      const padding = 10;
      const newWidth = Math.max(160, Math.ceil(Math.max(x1, x2) + padding));
      const newHeight = Math.max(100, Math.ceil(Math.max(y1, y2) + padding));
      
      // Update SVG dimensions if needed
      svg.setAttribute('width', String(newWidth));
      svg.setAttribute('height', String(newHeight));
      svg.setAttribute('viewBox', `0 0 ${newWidth} ${newHeight}`);
      
      // Update line endpoints
      ln.setAttribute('x1', String(x1));
      ln.setAttribute('y1', String(y1));
      ln.setAttribute('x2', String(x2));
      ln.setAttribute('y2', String(y2));
      
      // center text at mid-point
      const textEl = svg.querySelector('.shape-text') as SVGTextElement | null;
      if (textEl) {
        textEl.setAttribute('x', String((x1 + x2) / 2));
        textEl.setAttribute('y', String((y1 + y2) / 2));
      }
      updateLineEndpointHandles(selectedShape);
    };

    const stopLineEndpointDrag = () => {
      if (!isLineDragging) return;
      isLineDragging = false;
      lineDragTarget = '';
      const reselectId = selectedShape?.getAttribute('data-shape-id') || '';
      document.removeEventListener('mousemove', handleLineEndpointDrag);
      document.removeEventListener('mouseup', stopLineEndpointDrag);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      // sync to markdown
      if (el) {
        try {
          const html = el.innerHTML;
          setEditingSlideHTML(html);
          const converted = htmlToMarkdown(html);
          const newSlidesRaw = (slides || []).map((s: any, idx: number) => {
            if (idx === currentSlideIndex) return converted;
            return s.content || '';
          });
          const newMarkdown = joinSlidesMarkdown(newSlidesRaw, markdown);
          setMarkdown(newMarkdown);
          const parsed = parseMarkdown(newMarkdown);
          setSlides(parsed);
        } catch (err) {
          console.error('line endpoint drag sync failed', err);
        }
      }
      if (reselectId) {
        try {
          [0,60,120,240].forEach(d => setTimeout(() => {
            const again = document.querySelector(`[data-shape-id="${reselectId}"]`) as HTMLElement | null;
            if (again) {
              again.dispatchEvent(new MouseEvent('click', { bubbles: true }));
              // After reselection, ensure endpoint handles are positioned correctly
              setTimeout(() => {
                if (selectedShape) updateLineEndpointHandles(selectedShape);
              }, 10);
            }
          }, d));
        } catch {}
      }
    };

    const startDrag = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
  // Don't start drag if clicking on a resize handle or line endpoint handle
  if (target.classList.contains('resize-handle') || target.classList.contains('line-endpoint-handle')) return;
      
      e.preventDefault();
      e.stopPropagation();
      
      if (!selectedShape) return;
      
      isDragging = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      
      // Get current position (from transform or default to 0)
      const transform = selectedShape.style.transform || '';
      const translateMatch = transform.match(/translate\(([^,]+)px,\s*([^)]+)px\)/);
      shapeStartX = translateMatch ? parseFloat(translateMatch[1]) : 0;
      shapeStartY = translateMatch ? parseFloat(translateMatch[2]) : 0;
      
      document.addEventListener('mousemove', handleDrag);
      document.addEventListener('mouseup', stopDrag);
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'move';
    };

    const handleDrag = (e: MouseEvent) => {
      if (!isDragging || !selectedShape) return;
      e.preventDefault();
      
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;
      
      const newX = shapeStartX + dx;
      const newY = shapeStartY + dy;
      
      selectedShape.style.transform = `translate(${newX}px, ${newY}px)`;
    };

    const stopDrag = () => {
      if (!isDragging) return;
      isDragging = false;
      const reselectId = selectedShape?.getAttribute('data-shape-id') || '';
      document.removeEventListener('mousemove', handleDrag);
      document.removeEventListener('mouseup', stopDrag);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      
      // Sync to markdown after drag (position is stored in inline transform style)
      if (el) {
        try {
          const html = el.innerHTML;
          setEditingSlideHTML(html);
          const converted = htmlToMarkdown(html);
          const newSlidesRaw = (slides || []).map((s: any, idx: number) => {
            if (idx === currentSlideIndex) return converted;
            return s.content || '';
          });
          const newMarkdown = joinSlidesMarkdown(newSlidesRaw, markdown);
          setMarkdown(newMarkdown);
          const parsed = parseMarkdown(newMarkdown);
          setSlides(parsed);
        } catch (err) {
          console.error('drag sync failed', err);
        }
      }
      // Reselect the same shape so it remains visible above text after re-render
      if (reselectId) {
        try {
          [0,60,120,240].forEach(d => setTimeout(() => {
            const again = document.querySelector(`[data-shape-id="${reselectId}"]`) as HTMLElement | null;
            if (again) {
              again.dispatchEvent(new MouseEvent('click', { bubbles: true }));
              // After reselection, ensure endpoint handles are positioned correctly
              setTimeout(() => {
                if (selectedShape) updateLineEndpointHandles(selectedShape);
              }, 10);
            }
          }, d));
        } catch {}
      }
    };

    const startResize = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const handle = e.target as HTMLElement;
      resizeDirection = handle.dataset.direction || '';
      isResizing = true;
      startX = e.clientX;
      startY = e.clientY;

      if (selectedShape) {
        const svg = selectedShape.querySelector('svg');
        if (svg) {
          startWidth = parseInt(svg.getAttribute('width') || '160', 10);
          startHeight = parseInt(svg.getAttribute('height') || '100', 10);
          const ln = svg.querySelector('line') as SVGLineElement | null;
          if (ln) {
            startLineX1 = parseFloat(ln.getAttribute('x1') || '8');
            startLineY1 = parseFloat(ln.getAttribute('y1') || String(Math.max(0, startHeight - 8)));
            startLineX2 = parseFloat(ln.getAttribute('x2') || String(Math.max(0, startWidth - 8)));
            startLineY2 = parseFloat(ln.getAttribute('y2') || '8');
          }
        }
        
        // Get current transform values
        const transform = selectedShape.style.transform || '';
        const translateMatch = transform.match(/translate\(([^,]+)px,\s*([^)]+)px\)/);
        if (translateMatch) {
          startTranslateX = parseFloat(translateMatch[1]);
          startTranslateY = parseFloat(translateMatch[2]);
        } else {
          startTranslateX = 0;
          startTranslateY = 0;
        }
      }

      document.addEventListener('mousemove', handleResize);
      document.addEventListener('mouseup', stopResize);
      document.body.style.userSelect = 'none';
      document.body.style.cursor = handle.style.cursor;
    };

    const handleResize = (e: MouseEvent) => {
      if (!isResizing || !selectedShape) return;
      e.preventDefault();

      const svg = selectedShape.querySelector('svg');
      if (!svg) return;

      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      let newWidth = startWidth;
      let newHeight = startHeight;
      let newTranslateX = startTranslateX;
      let newTranslateY = startTranslateY;

      // Calculate new dimensions and position based on resize direction
      if (resizeDirection.includes('e')) {
        newWidth = Math.max(20, startWidth + dx);
      }
      if (resizeDirection.includes('w')) {
        newWidth = Math.max(20, startWidth - dx);
        // When resizing from the left, move the shape to the right
        newTranslateX = startTranslateX + (startWidth - newWidth);
      }
      if (resizeDirection.includes('s')) {
        newHeight = Math.max(20, startHeight + dy);
      }
      if (resizeDirection.includes('n')) {
        newHeight = Math.max(20, startHeight - dy);
        // When resizing from the top, move the shape down
        newTranslateY = startTranslateY + (startHeight - newHeight);
      }

      // Update shape position
      selectedShape.style.transform = `translate(${newTranslateX}px, ${newTranslateY}px)`;

      // Update SVG dimensions
      svg.setAttribute('width', String(newWidth));
      svg.setAttribute('height', String(newHeight));
      svg.setAttribute('viewBox', `0 0 ${newWidth} ${newHeight}`);

      // Update shape geometry based on type
  const rect = svg.querySelector('rect');
  const circle = svg.querySelector('circle');
  const polygon = svg.querySelector('polygon');
  const line = svg.querySelector('line');
      const textEl = svg.querySelector('.shape-text');

      if (rect) {
        rect.setAttribute('width', String(newWidth));
        rect.setAttribute('height', String(newHeight));
        // Update text position for rectangle
        if (textEl) {
          textEl.setAttribute('x', String(newWidth / 2));
          textEl.setAttribute('y', String(newHeight / 2));
        }
      } else if (circle) {
        const cx = newWidth / 2;
        const cy = newHeight / 2;
        const r = Math.min(newWidth, newHeight) / 2 - 8;
        circle.setAttribute('cx', String(cx));
        circle.setAttribute('cy', String(cy));
        circle.setAttribute('r', String(Math.max(0, r)));
        // Update text position for circle
        if (textEl) {
          textEl.setAttribute('x', String(cx));
          textEl.setAttribute('y', String(cy));
        }
      } else if (polygon) {
        const points = `${newWidth/2},12 ${newWidth-12},${newHeight-12} 12,${newHeight-12}`;
        polygon.setAttribute('points', points);
        // Update text position for triangle (slightly lower than center)
        if (textEl) {
          textEl.setAttribute('x', String(newWidth / 2));
          textEl.setAttribute('y', String(newHeight / 2 + 10));
        }
      } else if (line) {
        // Scale endpoints proportionally to preserve orientation
        const scaleX = newWidth / Math.max(1, startWidth);
        const scaleY = newHeight / Math.max(1, startHeight);
        const nx1 = Math.min(Math.max(0, startLineX1 * scaleX), newWidth);
        const ny1 = Math.min(Math.max(0, startLineY1 * scaleY), newHeight);
        const nx2 = Math.min(Math.max(0, startLineX2 * scaleX), newWidth);
        const ny2 = Math.min(Math.max(0, startLineY2 * scaleY), newHeight);
        line.setAttribute('x1', String(nx1));
        line.setAttribute('y1', String(ny1));
        line.setAttribute('x2', String(nx2));
        line.setAttribute('y2', String(ny2));
        if (textEl) {
          textEl.setAttribute('x', String((nx1 + nx2) / 2));
          textEl.setAttribute('y', String((ny1 + ny2) / 2));
        }
        updateLineEndpointHandles(selectedShape);
      }
    };

    const stopResize = () => {
      if (!isResizing) return;
      isResizing = false;
      resizeDirection = '';
      const reselectId = selectedShape?.getAttribute('data-shape-id') || '';
      document.removeEventListener('mousemove', handleResize);
      document.removeEventListener('mouseup', stopResize);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';

      // Sync to markdown after resize
      if (el) {
        try {
          const html = el.innerHTML;
          setEditingSlideHTML(html);
          const converted = htmlToMarkdown(html);
          const newSlidesRaw = (slides || []).map((s: any, idx: number) => {
            if (idx === currentSlideIndex) return converted;
            return s.content || '';
          });
          const newMarkdown = joinSlidesMarkdown(newSlidesRaw, markdown);
          setMarkdown(newMarkdown);
          const parsed = parseMarkdown(newMarkdown);
          setSlides(parsed);
        } catch (err) {
          console.error('resize sync failed', err);
        }
      }
      if (reselectId) {
        try {
          [0,60,120,240].forEach(d => setTimeout(() => {
            const again = document.querySelector(`[data-shape-id="${reselectId}"]`) as HTMLElement | null;
            if (again) {
              again.dispatchEvent(new MouseEvent('click', { bubbles: true }));
              // After reselection, ensure endpoint handles are positioned correctly
              setTimeout(() => {
                if (selectedShape) updateLineEndpointHandles(selectedShape);
              }, 10);
            }
          }, d));
        } catch {}
      }
    };

    const handleShapeClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const shape = target.closest('.shape') as HTMLElement | null;

      if (shape && !target.classList.contains('resize-handle') && !target.classList.contains('line-endpoint-handle')) {
        e.preventDefault();
        e.stopPropagation();
        createResizeHandles(shape);
      } else if (!shape && selectedShape) {
        // Clicked outside: remove handles
        removeResizeHandles();
      }
    };

    const handleShapeDblClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const shape = target.closest('.shape') as HTMLElement | null;
      
      if (shape) {
        e.preventDefault();
        e.stopPropagation();
        
        // Find the text element inside the SVG
        const textEl = shape.querySelector('.shape-text') as SVGTextElement | null;
        if (textEl) {
          // Make text editable by creating a foreignObject with contentEditable div
          const svg = shape.querySelector('svg');
          if (!svg) return;
          
          const svgWidth = parseFloat(svg.getAttribute('width') || '160');
          const svgHeight = parseFloat(svg.getAttribute('height') || '100');
          
          // Create a foreignObject to hold editable HTML content
          const foreignObj = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject');
          foreignObj.setAttribute('x', '0');
          foreignObj.setAttribute('y', '0');
          foreignObj.setAttribute('width', svgWidth.toString());
          foreignObj.setAttribute('height', svgHeight.toString());
          
          const editDiv = document.createElement('div');
          editDiv.contentEditable = 'true';
          editDiv.style.width = '100%';
          editDiv.style.height = '100%';
          editDiv.style.display = 'flex';
          editDiv.style.alignItems = 'center';
          editDiv.style.justifyContent = 'center';
          editDiv.style.textAlign = 'center';
          editDiv.style.fontSize = '16px';
          editDiv.style.fontFamily = 'sans-serif';
          editDiv.style.color = '#374151';
          editDiv.style.outline = 'none';
          editDiv.style.padding = '8px';
          editDiv.style.wordWrap = 'break-word';
          editDiv.textContent = textEl.textContent || '';
          
          foreignObj.appendChild(editDiv);
          
          // Hide the original text element and add foreignObject
          textEl.style.display = 'none';
          svg.appendChild(foreignObj);
          
          // Focus and select all text
          editDiv.focus();
          const selection = window.getSelection();
          const range = document.createRange();
          range.selectNodeContents(editDiv);
          selection?.removeAllRanges();
          selection?.addRange(range);
          
          // Handle blur to save text and remove foreignObject
          const handleBlur = () => {
            const newText = editDiv.textContent || '';
            textEl.textContent = newText;
            textEl.style.display = '';
            foreignObj.remove();
            
            // Sync to markdown
            try {
              const newHtml = el.innerHTML;
              const newMarkdown = htmlToMarkdown(newHtml);
              setMarkdown(newMarkdown);
              const parsed = parseMarkdown(newMarkdown);
              setSlides(parsed);
            } catch (err) {
              console.error('text edit sync failed', err);
            }
          };
          
          editDiv.addEventListener('blur', handleBlur);
          
          // Handle Enter key to finish editing
          const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              editDiv.blur();
            }
          };
          
          editDiv.addEventListener('keydown', handleKeyDown);
        }
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedShape) {
        e.preventDefault();
        selectedShape.remove();
        removeResizeHandles();
        
        // Sync to markdown
        try {
          const newHtml = el.innerHTML;
          const newMarkdown = htmlToMarkdown(newHtml);
          setMarkdown(newMarkdown);
          const parsed = parseMarkdown(newMarkdown);
          setSlides(parsed);
        } catch (err) {
          console.error('delete shape sync failed', err);
        }
      }
    };

    el.addEventListener('click', handleShapeClick);
    el.addEventListener('dblclick', handleShapeDblClick);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      el.removeEventListener('click', handleShapeClick);
      el.removeEventListener('dblclick', handleShapeDblClick);
      document.removeEventListener('keydown', handleKeyDown);
      removeResizeHandles();
      document.removeEventListener('mousemove', handleResize);
      document.removeEventListener('mouseup', stopResize);
      document.removeEventListener('mousemove', handleDrag);
      document.removeEventListener('mouseup', stopDrag);
    };
  }, [slideEditableRef, htmlToMarkdown, slides, currentSlideIndex, setMarkdown, setSlides, markdown, parseMarkdown]);

  // Save/restore selection so toolbar actions don't lose caret position when they open menus
  // Improved: insert a zero-width marker element inside the slide DOM at the caret position
  // and use that marker to deterministically restore the caret. This avoids relying on
  // Range objects surviving across focus/menu interactions which were causing insertions
  // to sometimes fall back to the slide start.
  useEffect(() => {
  let lastRange: Range | null = null;
  let lastMarkerId: string | null = null;
  let lastTextareaSel: { start: number; end: number } | null = null;
  // remember where the selection lived when saved: 'slide' | 'textarea' | null
  let lastSelectionTarget: 'slide' | 'textarea' | null = null;

    // lightweight on-screen debug/messages (visible even when console is hidden)
    let debugContainer: HTMLElement | null = null;
    const ensureDebugContainer = () => {
      if (debugContainer) return debugContainer;
      try {
        debugContainer = document.createElement('div');
        debugContainer.style.position = 'fixed';
        debugContainer.style.right = '12px';
        debugContainer.style.top = '12px';
        debugContainer.style.zIndex = '99999';
        debugContainer.style.display = 'flex';
        debugContainer.style.flexDirection = 'column';
        debugContainer.style.gap = '6px';
        document.body.appendChild(debugContainer);
      } catch (e) { debugContainer = null; }
      return debugContainer;
    };

    const showDebugMessage = (text: string, level: 'info'|'warn' = 'info') => {
      try {
        const c = ensureDebugContainer();
        if (!c) return;
        const el = document.createElement('div');
        el.textContent = text;
        el.style.background = level === 'warn' ? 'rgba(250, 224, 210, 0.95)' : 'rgba(220, 234, 255, 0.95)';
        el.style.color = '#111827';
        el.style.padding = '6px 10px';
        el.style.borderRadius = '6px';
        el.style.boxShadow = '0 2px 6px rgba(0,0,0,0.12)';
        el.style.fontSize = '12px';
        el.style.maxWidth = '320px';
        el.style.overflow = 'hidden';
        el.style.whiteSpace = 'nowrap';
        el.style.textOverflow = 'ellipsis';
        c.appendChild(el);
        setTimeout(() => {
          try { el.style.transition = 'opacity 300ms'; el.style.opacity = '0'; } catch (e) {}
          setTimeout(() => { try { if (el && el.parentNode) el.parentNode.removeChild(el); } catch (e) {} }, 320);
        }, 1600);
      } catch (e) {}
    };

    const removeMarkerById = (id: string | null) => {
      if (!id) return;
      try {
        const el = document.querySelector(`[data-melage-selection-marker="${id}"]`);
        if (el && el.parentNode) el.parentNode.removeChild(el);
      } catch (e) {}
    };

    const saveHandler = () => {
      try {
  try { void 0 && console.log('[melage-save-selection] invoked'); } catch (e) {}
  try { showDebugMessage('[melage-save-selection] invoked', 'info'); } catch (e) {}
        // save DOM Range if present
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          lastRange = sel.getRangeAt(0).cloneRange();

          // If caret is inside our slide editable area, create a zero-width marker element
          try {
            const r = sel.getRangeAt(0).cloneRange();
            const common = r.commonAncestorContainer as Node | null;
            const insideSlide = !!(common && slideEditableRef.current && slideEditableRef.current.contains(common));
            try { void 0 && console.log('[melage-save-selection] range present, insideSlide=', insideSlide); } catch (e) {}
            if (insideSlide) {
              // remove previous marker if any
              try { removeMarkerById(lastMarkerId); } catch (e) {}

              const markerId = `melage_marker_${Date.now()}_${Math.floor(Math.random()*100000)}`;
              const marker = document.createElement('span');
              marker.setAttribute('data-melage-selection-marker', markerId);
              // Make marker visually inert and zero-width
              marker.style.display = 'inline-block';
              marker.style.width = '0px';
              marker.style.height = '0px';
              marker.style.overflow = 'hidden';
              marker.style.lineHeight = '0';
              marker.setAttribute('aria-hidden', 'true');

              // Collapse the range to the caret position and insert marker
                try {
                r.collapse(false);
                r.insertNode(marker);
                lastMarkerId = markerId;
                lastSelectionTarget = 'slide';
                try { void 0 && console.log('[melage-save-selection] marker inserted id=', markerId); } catch (e) {}
                try { showDebugMessage(`[melage-save-selection] marker inserted id=${markerId}`, 'info'); } catch (e) {}
              } catch (e) {
                // insert may fail in some contexts; ignore and keep lastRange as fallback
                try { console.warn('[melage-save-selection] marker insert failed', e); } catch (e) {}
              }
            }
          } catch (e) {
            // ignore marker attempt failures
            try { console.warn('[melage-save-selection] marker attempt error', e); } catch (e) {}
          }
        }
      } catch (e) { lastRange = null; }

      // save textarea selection only if the textarea currently has focus
      try {
        const ta = textareaRef.current;
        if (ta && document.activeElement === ta) {
          try {
            lastTextareaSel = { start: ta.selectionStart, end: ta.selectionEnd };
            lastSelectionTarget = 'textarea';
          } catch (e) { lastTextareaSel = null; }
        } else {
          // do not overwrite previously saved textarea selection if textarea was not the active target
        }
      } catch (e) { lastTextareaSel = null; }
    };

    const restoreSelection = () => {
      try {
    try { void 0 && console.log('[melage-restore-selection] invoked'); } catch (e) {}
    try { showDebugMessage('[melage-restore-selection] invoked', 'info'); } catch (e) {}
        // Decide restore order based on where the selection was saved from.
        const savedTarget: 'slide' | 'textarea' | null = (document as any).__melage_selection_target || lastSelectionTarget || null;
        const sel = window.getSelection();
  try { void 0 && console.log('[melage-restore-selection] savedTarget=', savedTarget, 'lastMarkerId=', lastMarkerId, 'hasLastRange=', !!lastRange); } catch (e) {}
  try { showDebugMessage('[melage-restore-selection] savedTarget=' + String(savedTarget), 'info'); } catch (e) {}
        // If the saved target was textarea, try textarea first
        if (savedTarget === 'textarea') {
          try {
            const savedTA: any = (document as any).__melage_textarea_selection || lastTextareaSel;
            const ta = textareaRef.current;
            if (ta && savedTA && typeof savedTA.start === 'number') {
              try {
                ta.focus();
                ta.setSelectionRange(savedTA.start, savedTA.end);
                return;
              } catch (e) {
                // continue to other fallbacks
              }
            }
          } catch (e) {}
        }

        // Then try to find and use the marker for slide restore
        const markerId = (document as any).__melage_saved_markerId || lastMarkerId;
        if (markerId) {
            try {
            const el = document.querySelector(`[data-melage-selection-marker="${markerId}"]`);
              if (el) {
              const r = document.createRange();
              try {
                // place caret after the marker
                r.setStartAfter(el);
              } catch (e) {
                // fallback: place at end of slide
                if (slideEditableRef.current) r.setStart(slideEditableRef.current, slideEditableRef.current.childNodes.length);
              }
              r.collapse(true);
              sel.removeAllRanges();
              sel.addRange(r);
              // ensure the editable slide has focus so further DOM operations insert at caret
              try { if (slideEditableRef.current && typeof slideEditableRef.current.focus === 'function') slideEditableRef.current.focus(); } catch (e) {}
              try { void 0 && console.log('[melage-restore-selection] restored via marker id=', markerId); } catch (e) {}
              try { showDebugMessage('[melage-restore-selection] restored via marker id=' + markerId, 'info'); } catch (e) {}
              // NOTE: do NOT remove the marker here. Leave it in the DOM so
              // insertion code can locate the exact caret spot and insert
              // the fragment right before the marker. The marker will be
              // removed by the insertion path after successful insertion.
              return;
            }
          } catch (e) {
            try { console.warn('[melage-restore-selection] marker-based restore failed', e); } catch (e) {}
            // continue to fallback
          }
        }

        // Fallback: restore lastRange if available
        if (lastRange) {
          sel.removeAllRanges();
          sel.addRange(lastRange);
          try { if (slideEditableRef.current && typeof slideEditableRef.current.focus === 'function') slideEditableRef.current.focus(); } catch (e) {}
          try { void 0 && console.log('[melage-restore-selection] restored via lastRange'); } catch (e) {}
          try { showDebugMessage('[melage-restore-selection] restored via lastRange', 'info'); } catch (e) {}
          return;
        }

        // Final fallback: if document.__melage_lastRange exists use it
        try {
          const saved: any = (document as any).__melage_lastRange;
          if (saved && typeof saved.cloneRange === 'function') {
            const r2 = saved.cloneRange();
            sel.removeAllRanges();
            sel.addRange(r2);
            try { if (slideEditableRef.current && typeof slideEditableRef.current.focus === 'function') slideEditableRef.current.focus(); } catch (e) {}
            try { void 0 && console.log('[melage-restore-selection] restored via document.__melage_lastRange'); } catch (e) {}
          }
        } catch (e) {}
      } catch (e) {}
    };

    // Exposed handlers used by toolbar components
    const saveHandlerExposed = () => {
      saveHandler();
      try { (document as any).__melage_lastRange = lastRange; } catch (e) {}
      try { (document as any).__melage_saved_markerId = lastMarkerId; } catch (e) {}
      try { (document as any).__melage_textarea_selection = lastTextareaSel; } catch (e) {}
      try { (document as any).__melage_selection_target = lastSelectionTarget; } catch (e) {}
  try { void 0 && console.log('[melage-save-selection] exposed saved', { lastSelectionTarget, lastMarkerId, hasLastRange: !!lastRange, lastTextareaSel }); } catch (e) {}
  try { showDebugMessage('[melage-save-selection] exposed saved target=' + String(lastSelectionTarget), 'info'); } catch (e) {}
    };

    const restoreSelectionExposed = () => {
      try {
        try { void 0 && console.log('[melage-restore-selection] exposed called'); } catch (e) {}
        try { showDebugMessage('[melage-restore-selection] exposed called', 'info'); } catch (e) {}
        // attempt immediate restore via textarea / marker / range
        restoreSelection();
      } catch (e) { try { console.warn('[melage-restore-selection] exposed error', e); } catch (e) {} }
    };

    document.addEventListener('melage-save-selection', saveHandlerExposed as EventListener);
    document.addEventListener('melage-restore-selection', restoreSelectionExposed as EventListener);

    // Expose a synchronous restore function so toolbar/menu code can request
    // immediate restoration and receive a boolean indicating whether the
    // caret/selection is now inside the slide editable area.
    try {
      (window as any).__melage_do_restore = () => {
        try {
          restoreSelection();
        } catch (e) {
          try { console.warn('__melage_do_restore: restoreSelection threw', e); } catch (er) {}
        }
        try {
          const sel = window.getSelection();
          if (sel && sel.rangeCount > 0 && slideEditableRef.current) {
            try {
              const r = sel.getRangeAt(0);
              const common = r.commonAncestorContainer as Node | null;
              const inside = !!(common && slideEditableRef.current && slideEditableRef.current.contains(common));
              try { showDebugMessage('__melage_do_restore -> ' + String(inside), inside ? 'info' : 'warn'); } catch (e) {}
              return inside;
            } catch (e) { try { showDebugMessage('__melage_do_restore -> false (error)', 'warn'); } catch (er) {} return false; }
          }
        } catch (e) {}
        try { showDebugMessage('__melage_do_restore -> false', 'warn'); } catch (e) {}
        return false;
      };
    } catch (e) {}

    return () => {
      try { removeMarkerById(lastMarkerId); } catch (e) {}
      try { delete (document as any).__melage_lastRange; } catch (e) {}
      try { delete (document as any).__melage_saved_markerId; } catch (e) {}
      try { delete (document as any).__melage_textarea_selection; } catch (e) {}
      try { delete (window as any).__melage_do_restore; } catch (e) {}
      document.removeEventListener('melage-save-selection', saveHandlerExposed as EventListener);
      document.removeEventListener('melage-restore-selection', restoreSelectionExposed as EventListener);
    };
  }, []);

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

  // saved-selectionをクリアする関数
  const clearSavedSelection = useCallback(() => {
    savedSelectionRangeRef.current = null;
    savedSelectionLineIndicesRef.current = null;
    try {
      const wrapper = slideEditableRef.current as HTMLElement | null;
      if (wrapper) {
        const slideContent = wrapper.querySelector('.slide-content') as HTMLElement | null;
        const searchRoot = slideContent || wrapper;
        const blocks = Array.from(searchRoot.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6')) as HTMLElement[];
        blocks.forEach(b => {
          if (b.hasAttribute('data-saved-selection')) {
            b.removeAttribute('data-saved-selection');
            // restore inference/semantic highlight if present, otherwise clear
            if (b.getAttribute('data-inference-highlight') === 'true') {
              b.style.setProperty('background-color', '#d8b4fe', 'important');
            } else if (b.getAttribute('data-semantic-highlight') === 'true') {
              b.style.setProperty('background-color', '#fef08a', 'important');
            } else {
              b.style.removeProperty('background-color');
            }
          }
        });
      }
    } catch (e) {
      console.error('[clearSavedSelection] Error:', e);
    }
  }, []);

  // slide-content右クリックハンドラー（複数行選択対応）
  const handleSlideContentContextMenu = (event) => {
    event.preventDefault();
    event.stopPropagation();

    const wrapper = slideEditableRef.current as HTMLElement | null;
    if (!wrapper) return;

    const slideContent = wrapper.querySelector('.slide-content') as HTMLElement | null;
    const searchRoot = slideContent || wrapper;
    const blocks = Array.from(searchRoot.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6')) as HTMLElement[];

    let startBlockIdx = -1;
    let endBlockIdx = -1;
    const globalLineIndexSet = new Set<number>();
    const savedLineIndices = savedSelectionLineIndicesRef.current;

    // Right-click時点の選択範囲があれば優先して使う
    try {
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        const selectedBlocks: number[] = [];
        blocks.forEach((block, idx) => {
          try {
            if (range.intersectsNode(block)) {
              selectedBlocks.push(idx);
            }
          } catch (e) {}
        });
        if (selectedBlocks.length > 0) {
          const selStartIdx = Math.min(...selectedBlocks);
          const selEndIdx = Math.max(...selectedBlocks);
          startBlockIdx = selStartIdx;
          endBlockIdx = selEndIdx;
          savedSelectionRangeRef.current = { startBlockIdx, endBlockIdx };
          const slideContentText = slides[currentSlideIndex]?.content || '';
          const lines = slideContentText.split('\n');
          const slideStartLine = calculateSlideStartLine(currentSlideIndex, markdown);
          const lineSet = new Set<number>();
          selectedBlocks.forEach((blockIdx) => {
            const lineIdx = getMarkdownLineIndexForBlock(lines, blockIdx);
            if (lineIdx !== -1) {
              lineSet.add(slideStartLine + lineIdx + 1);
            }
          });
          const newLineIndices = Array.from(lineSet).sort((a, b) => a - b);
          savedSelectionLineIndicesRef.current = newLineIndices;
          newLineIndices.forEach((lineIdx) => {
            if (typeof lineIdx === 'number' && lineIdx > 0) {
              globalLineIndexSet.add(lineIdx);
            }
          });
        }
      }
    } catch (e) {}

    // 保存された選択範囲があればそれを使用
    if (savedSelectionRangeRef.current && startBlockIdx === -1 && endBlockIdx === -1) {
      startBlockIdx = savedSelectionRangeRef.current.startBlockIdx;
      endBlockIdx = savedSelectionRangeRef.current.endBlockIdx;
    } else if (lastHoveredEl.current) {
      // 単一行（ホバー中の要素）
      const blockIdx = blocks.indexOf(lastHoveredEl.current);
      if (blockIdx === -1) return;
      startBlockIdx = blockIdx;
      endBlockIdx = blockIdx;
    } else {
      return;
    }

    if (Array.isArray(savedLineIndices) && savedLineIndices.length > 0) {
      savedLineIndices.forEach((lineIdx) => {
        if (typeof lineIdx === 'number' && lineIdx > 0) {
          globalLineIndexSet.add(lineIdx);
        }
      });
    } else {
      // 各ブロックに対応するMarkdown行を取得
      const slideContentText = slides[currentSlideIndex]?.content || '';
      const lines = slideContentText.split('\n');
      const slideStartLine = calculateSlideStartLine(currentSlideIndex, markdown);

      for (let blockIdx = startBlockIdx; blockIdx <= endBlockIdx; blockIdx++) {
        const block = blocks[blockIdx];
        if (!block) continue;

        const targetLineInSlide = getMarkdownLineIndexForBlock(lines, blockIdx);
        if (targetLineInSlide !== -1) {
          // globalLineIdxは1-basedにする（semantic rowsのlineRangesは1-based）
          const globalLineIdx = slideStartLine + targetLineInSlide + 1;
          globalLineIndexSet.add(globalLineIdx);
        }
      }
    }

    const globalLineIndices = Array.from(globalLineIndexSet).sort((a, b) => a - b);
    if (globalLineIndices.length === 0) return;

    // これらの行を含むsemantic rowsを検索（globalIndexベース）
    const matchingRows: number[] = [];
    let globalRowCounter = 0;
    Object.keys(semanticData).forEach((key) => {
      const slideIdx = parseInt(key, 10);
      const slideData = semanticData[slideIdx] || [];
      slideData.forEach((row: any) => {
        if (row && row.lineRanges) {
          for (const range of row.lineRanges) {
            // いずれかの選択行が範囲内に含まれているか
            if (globalLineIndices.some(lineIdx => lineIdx >= range.start && lineIdx <= range.end)) {
              matchingRows.push(globalRowCounter);
              break;
            }
          }
        }
        globalRowCounter++;
      });
    });

    // 対応行を強調（メニューは表示しない）
    setSlideContentContextMenu({
      x: event.clientX,
      y: event.clientY,
      startBlockIdx,
      endBlockIdx,
      globalLineIndices,
      lineSelectionSlideIndex: currentSlideIndex
    });
    setHoveredSlideContentSelection({
      slideIndex: currentSlideIndex,
      lineIndices: globalLineIndices
    });
    setHighlightedSemanticRows(matchingRows);
  };

  const clearHoveredSlideContentSelection = useCallback(() => {
    setHoveredSlideContentSelection(null);
  }, []);

  const handleSlideMouseOver = (event) => {
    const rawTarget = event.target as HTMLElement | null;
    if (!rawTarget) return;

    // 1) 図形(.shape)上のホバーを優先
    const shapeEl = (rawTarget.closest && (rawTarget.closest('.shape') as HTMLElement)) || null;
    if (shapeEl) {
      // 以前ハイライトした要素があればクリア
      if (lastHoveredEl.current && lastHoveredEl.current !== shapeEl) {
        try {
          if (!lastHoveredEl.current.hasAttribute('data-saved-selection') && 
              !lastHoveredEl.current.hasAttribute('data-semantic-highlight') &&
              !lastHoveredEl.current.hasAttribute('data-inference-highlight')) {
            lastHoveredEl.current.style.backgroundColor = '';
          }
          (lastHoveredEl.current.style as any).outline = '';
          lastHoveredEl.current.style.boxShadow = '';
        } catch (e) {}
      }
      // 図形をハイライト（アウトライン + わずかな背景）
      try {
        (shapeEl.style as any).outline = '2px solid rgba(255, 215, 0, 0.7)';
        shapeEl.style.backgroundColor = 'rgba(255, 255, 0, 0.06)';
        shapeEl.style.boxShadow = '0 0 0 2px rgba(255, 215, 0, 0.2) inset';
      } catch (e) {}
      lastHoveredEl.current = shapeEl;
      // 図形の場合はMarkdown側の行ハイライトは行わない
      setHighlightedLines([]);
      setHoveredSlideContentSelection(null);
      return;
    }

    // 2) テキストブロック(li, h1-3, p)のハイライト
    const el = (rawTarget.closest && (rawTarget.closest('li,h1,h2,h3,p') as HTMLElement)) || null;
    
    // DEBUG: ホバー時のブロック検出ログ
    try {
      void 0 && console.log('[hover] rawTarget:', rawTarget?.tagName, rawTarget?.textContent?.substring(0, 20));
      void 0 && console.log('[hover] el:', el?.tagName, el?.textContent?.substring(0, 20));
      void 0 && console.log('[hover] el === rawTarget:', el === rawTarget, 'el.contains(rawTarget):', el?.contains(rawTarget));
    } catch {}
    
    // CRITICAL FIX: Only highlight if the rawTarget itself is the block element or a direct child
    // This prevents highlighting block[0] when hovering over slide-content container margins/padding
    if (!el || (el !== rawTarget && !el.contains(rawTarget))) {
      // ブロック要素がない、またはマウスが実際にブロック内にない場合はハイライトしない
      if (lastHoveredEl.current) {
        try {
          if (!lastHoveredEl.current.hasAttribute('data-saved-selection') && 
              !lastHoveredEl.current.hasAttribute('data-semantic-highlight') &&
              !lastHoveredEl.current.hasAttribute('data-inference-highlight')) {
            lastHoveredEl.current.style.backgroundColor = '';
          }
          (lastHoveredEl.current.style as any).outline = '';
          lastHoveredEl.current.style.boxShadow = '';
        } catch (e) {}
        lastHoveredEl.current = null;
      }
      setHighlightedLines([]);
      setHoveredSlideContentSelection(null);
      return;
    }

    // Clear previous highlight if switching to a different element
    if (lastHoveredEl.current && lastHoveredEl.current !== el) {
      try {
        // 以前のハイライトをクリア（保存選択やsemantic highlightは残す）
        if (!lastHoveredEl.current.hasAttribute('data-saved-selection') && 
            !lastHoveredEl.current.hasAttribute('data-semantic-highlight') &&
            !lastHoveredEl.current.hasAttribute('data-inference-highlight')) {
          lastHoveredEl.current.style.backgroundColor = '';
        }
        (lastHoveredEl.current.style as any).outline = '';
        lastHoveredEl.current.style.boxShadow = '';
      } catch (e) {}
    }

    // Find block index for debugging
    const wrapper = slideEditableRef.current as HTMLElement | null;
    let blockIdx = -1;
    if (wrapper) {
      const slideContent = wrapper.querySelector('.slide-content') as HTMLElement | null;
      const searchRoot = slideContent || wrapper;
      const blocks = Array.from(searchRoot.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6')) as HTMLElement[];
      blockIdx = blocks.indexOf(el);
    }

    // 保存選択やsemantic highlightがある場合はマウスオーバーハイライトをスキップ
    if (
      el.hasAttribute('data-saved-selection') ||
      el.hasAttribute('data-semantic-highlight') ||
      el.hasAttribute('data-inference-highlight')
    ) {
      lastHoveredEl.current = el;
      // Markdown側のハイライトも行わない
      setHighlightedLines([]);
      setHoveredSlideContentSelection(null);
      return;
    }

    try { el.style.backgroundColor = 'rgba(255, 255, 0, 0.08)'; } catch (e) {}
    lastHoveredEl.current = el;

    const slideContent = slides[currentSlideIndex]?.content || '';
    const lines = slideContent.split('\n');
    const pos = getMarkdownLineIndexForBlock(lines, blockIdx);
    if (pos !== -1) {
      setHighlightedLines([pos]);
      const slideStartLine = calculateSlideStartLine(currentSlideIndex, markdown);
      const globalLineIdx = slideStartLine + pos + 1;
      setHoveredSlideContentSelection({
        slideIndex: currentSlideIndex,
        lineIndices: [globalLineIdx]
      });
      return;
    }
    setHighlightedLines([]);
    setHoveredSlideContentSelection(null);
  };

  const handleSlideMouseOut = (event) => {
    // クリアは lastHoveredEl を使って確実に行う
    if (lastHoveredEl.current) {
      try {
        // 保存選択やsemantic highlightは残す
        if (!lastHoveredEl.current.hasAttribute('data-saved-selection') && 
            !lastHoveredEl.current.hasAttribute('data-semantic-highlight') &&
            !lastHoveredEl.current.hasAttribute('data-inference-highlight')) {
          lastHoveredEl.current.style.backgroundColor = '';
        }
        (lastHoveredEl.current.style as any).outline = '';
        lastHoveredEl.current.style.boxShadow = '';
      } catch (e) {}
      lastHoveredEl.current = null;
    }
    setHighlightedLines([]);
    setHoveredSlideContentSelection(null);
  };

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
    // 「メタ認知的推察活動」モード時は自分のデータを変更しない
    if (isPeerMetaCognitionMode || isPeerMetaCognitionModeRef.current) {
      console.warn('[handleSemanticChange] Blocked: isPeerMetaCognitionMode is on');
      return;
    }
    
    const migratedData = newData.map(row => normalizeRowWithTripleId({
      ...row,
      id: row.id || Date.now() + Math.random(),
      textContent: row.textContent || '',
      lastKnownPosition: row.lastKnownPosition || (Array.isArray(row.lineRanges) && row.lineRanges.length > 0 ? row.lineRanges[0].start : row.startLine) || getCurrentSlideStartLine() + 1
    }));

    // DEBUG: log migrated data so we can verify subject/predicate/object are present
    try {
      void 0 && console.debug('[handleSemanticChange] slideIndex=', slideIndex, 'migratedData=', JSON.parse(JSON.stringify(migratedData)));
    } catch (e) {
      void 0 && console.debug('[handleSemanticChange] slideIndex=', slideIndex, 'migratedData=', migratedData);
    }

    const baseSemanticData = Object.keys(semanticDataFromTables || {}).length > 0
      ? semanticDataFromTables
      : semanticData;
    const nextSemanticData = {
      ...baseSemanticData,
      [slideIndex]: migratedData
    };
    hasUserEditedRef.current = true;
    applySemanticDataUpdate(nextSemanticData);
    const nextTables = buildTablesFromSemanticData(nextSemanticData);
    // ノードの更新: 新しいテーブルのノードのみを保持し、削除されたノードは除外
    const nextNodeIds = new Set(nextTables.nodes.map((n) => n.node_id));
    setTableNodes((prev) => {
      // 既存のノード位置情報を保持しつつ、削除されたノードは除外
      const merged = nextTables.nodes.map((newNode) => {
        const existing = prev.find((p) => p.node_id === newNode.node_id);
        if (existing) {
          return { ...newNode, label: existing.label, x: existing.x, y: existing.y };
        }
        return newNode;
      });
      return merged;
    });
    setTableEdges(nextTables.edges);
    setTableEdgePositions(nextTables.edgePositions);
    setTableEdgeMetacognition(nextTables.edgeMetacognition);
  }, [
    isPeerMetaCognitionMode,
    getCurrentSlideStartLine,
    editorSemanticData,
    semanticDataFromTables,
    applySemanticDataUpdate,
    buildTablesFromSemanticData
  ]);

  const persistMetaNoteForRow = useCallback(async (areaIndex: number, field: 'goal' | 'means' | 'reason', value: string, rowContext?: { slideIndex: number; rowIndex: number }) => {
    if (!rowContext || typeof areaIndex !== 'number' || areaIndex < 0) {
      return;
    }
    const { slideIndex, rowIndex } = rowContext;
    const slideRows = Array.isArray(editorSemanticData[slideIndex]) ? [...editorSemanticData[slideIndex]] : [];
    const currentRow = slideRows[rowIndex];
    if (!currentRow) {
      return;
    }

    const updatedRow = { ...currentRow };
    const metaNotes = { ...(updatedRow.metaNotes || {}) };
    const fallbackRowIdentifier = updatedRow.id ?? rowIndex;
    const tripleId = String(
      updatedRow.tripleId ??
      updatedRow.triple_id ??
      `${slideIndex}-${fallbackRowIdentifier}`
    );

    const isPeerInferenceContext = Boolean(
      isComparisonActivityMode &&
      isMetaCognitionActivityMode &&
      comparisonActivityUser
    );

    const rowSpecificNote = metaNotes[areaIndex] || { goal: '', means: '', reason: '' };
    const inferenceNote = metaInferenceNoteByTriple.get(tripleId) || { goal: '', means: '', reason: '' };
    const baseNote = isPeerInferenceContext ? inferenceNote : rowSpecificNote;
    const nextNote = {
      ...baseNote,
      [field]: value
    };
    const existingInferenceAttributes = metaInferenceAttributesByTriple.get(tripleId);

    if (!isPeerInferenceContext) {
      metaNotes[areaIndex] = nextNote;
      updatedRow.metaNotes = metaNotes;
      slideRows[rowIndex] = updatedRow;
      handleSemanticChange(slideIndex, slideRows);
    } else {
      setMetaInferenceRows((prevRows: PeerTripleRecord[]) => {
        let found = false;
        const patched = prevRows.map((record) => {
          if (record.tripleId !== tripleId) {
            return record;
          }
          found = true;
          return {
            ...record,
            metaCognition1: nextNote.goal || '',
            metaCognition2: nextNote.means || '',
            metaCognition3: nextNote.reason || ''
          };
        });
        if (found) {
          return patched;
        }
        if (!username || !comparisonActivityUser) {
          return prevRows;
        }
        const primaryRange = Array.isArray(updatedRow.lineRanges) && updatedRow.lineRanges.length > 0
          ? updatedRow.lineRanges[0]
          : null;
        const fallbackRecord: PeerTripleRecord = {
          ownUsername: username,
          peerUsername: comparisonActivityUser,
          tripleId,
          slideIndex,
          startLine: Number(updatedRow.startLine ?? updatedRow.start_line ?? primaryRange?.start ?? 0) || 0,
          endLine: Number(updatedRow.endLine ?? updatedRow.end_line ?? primaryRange?.end ?? primaryRange?.start ?? 0) || 0,
          subject: String(updatedRow.subject ?? updatedRow.subject_text ?? ''),
          subjectPosition: Number(updatedRow.subjectPosition ?? updatedRow.subject_position ?? 0) || 0,
          predicate: String(updatedRow.predicate ?? updatedRow.relation ?? ''),
          object: String(updatedRow.object ?? updatedRow.object_text ?? ''),
          objectPosition: Number(updatedRow.objectPosition ?? updatedRow.object_position ?? 0) || 0,
          visibility: (existingInferenceAttributes?.visibility || '') as '' | 'explicit' | 'implicit',
          metaCognition1: nextNote.goal || '',
          metaCognition2: nextNote.means || '',
          metaCognition3: nextNote.reason || ''
        };
        return [...prevRows, fallbackRecord];
      });
    }

    if (isPeerInferenceContext) {
      setPendingMetaInferenceNotes((prev) => {
        const next = new Map(prev);
        next.set(tripleId, { ...nextNote });
        return next;
      });
    }

    // 比較活動モードで他者のデータを直接編集する場合のみ、サーバー側の比較ユーザーにも反映
    if (!isPeerInferenceContext && isComparisonActivityMode && comparisonActivityUser) {
      try {
        const peerState = await loadEditorStateApi(comparisonActivityUser);
        if (peerState && peerState.semanticData) {
          const peerSemanticData = { ...peerState.semanticData };
          const peerSlideRows = Array.isArray(peerSemanticData[slideIndex])
            ? [...peerSemanticData[slideIndex]]
            : [];

          if (peerSlideRows[rowIndex]) {
            const peerUpdatedRow = { ...peerSlideRows[rowIndex] };
            const peerMetaNotes = { ...(peerUpdatedRow.metaNotes || {}) };
            const peerExisting = peerMetaNotes[areaIndex] || { goal: '', means: '', reason: '' };
            peerMetaNotes[areaIndex] = {
              ...peerExisting,
              [field]: value
            };
            peerUpdatedRow.metaNotes = peerMetaNotes;
            peerSlideRows[rowIndex] = peerUpdatedRow;
            peerSemanticData[slideIndex] = peerSlideRows;

            await saveEditorStateApi({
              username: comparisonActivityUser,
              semanticData: peerSemanticData,
              standaloneNodes: peerState.standaloneNodes || [],
              networkNodePositions: peerState.networkNodePositions || {},
              currentSlideIndex: peerState.currentSlideIndex || 0
            });
            void 0 && console.log('[MelageEditor] Saved meta note to comparison user:', comparisonActivityUser);
          }
        }
      } catch (error) {
        console.error('[MelageEditor] Failed to save to comparison user:', error);
      }
    }

    const peerAnnotationTarget = (() => {
      if (isComparisonActivityMode && comparisonActivityUser) {
        return comparisonActivityUser;
      }
      if (isViewingPeerMetaKnowledge && comparisonActivityUser) {
        return comparisonActivityUser;
      }
      if (isPeerMetaCognitionMode && peerMetaCognitionUser) {
        return peerMetaCognitionUser;
      }
      return null;
    })();

    if (username && peerAnnotationTarget) {
      try {
        // メタ認知プレートからの編集時は、既存の属性がある場合のみそれを使用し、
        // なければ空/未設定のままにする（スライド・開始行・終了行・顕在性は変更しない）
        const hasExistingRecord = Boolean(existingInferenceAttributes);
        const resolvedSlideIndex = hasExistingRecord && typeof existingInferenceAttributes?.slideIndex === 'number'
          ? existingInferenceAttributes.slideIndex
          : undefined;
        const resolvedStartLine = hasExistingRecord && typeof existingInferenceAttributes?.startLine === 'number'
          ? existingInferenceAttributes.startLine
          : undefined;
        const resolvedEndLine = hasExistingRecord && typeof existingInferenceAttributes?.endLine === 'number'
          ? existingInferenceAttributes.endLine
          : undefined;
        const resolvedVisibility = hasExistingRecord && existingInferenceAttributes?.visibility
          ? existingInferenceAttributes.visibility as 'explicit' | 'implicit' | ''
          : undefined;
        // ローカルDBに保存
        await savePeerTripleRecord({
          ownUsername: username,
          peerUsername: peerAnnotationTarget,
          tripleId,
          slideIndex: resolvedSlideIndex,
          startLine: resolvedStartLine,
          endLine: resolvedEndLine,
          subject: String(updatedRow.subject ?? updatedRow.subject_text ?? ''),
          subjectPosition: Number(updatedRow.subjectPosition ?? updatedRow.subject_position ?? 0) || 0,
          predicate: String(updatedRow.predicate ?? updatedRow.relation ?? ''),
          object: String(updatedRow.object ?? updatedRow.object_text ?? ''),
          objectPosition: Number(updatedRow.objectPosition ?? updatedRow.object_position ?? 0) || 0,
          visibility: resolvedVisibility,
          metaCognition1: nextNote.goal || '',
          metaCognition2: nextNote.means || '',
          metaCognition3: nextNote.reason || ''
        });
        // サーバーAPIにも保存（ログアウト後も残るようにする）
        await savePeerTripleRecordsApi({
          records: [{
            ownUsername: username,
            peerUsername: peerAnnotationTarget,
            tripleId,
            slideIndex: resolvedSlideIndex ?? slideIndex,
            startLine: resolvedStartLine ?? 0,
            endLine: resolvedEndLine ?? 0,
            subject: String(updatedRow.subject ?? updatedRow.subject_text ?? ''),
            subjectPosition: Number(updatedRow.subjectPosition ?? updatedRow.subject_position ?? 0) || 0,
            predicate: String(updatedRow.predicate ?? updatedRow.relation ?? ''),
            object: String(updatedRow.object ?? updatedRow.object_text ?? ''),
            objectPosition: Number(updatedRow.objectPosition ?? updatedRow.object_position ?? 0) || 0,
            visibility: resolvedVisibility ?? '',
            metaCognition: '',
            metaCognition1: nextNote.goal || '',
            metaCognition2: nextNote.means || '',
            metaCognition3: nextNote.reason || ''
          }]
        });
        void 0 && console.log('[MelageEditor] Saved peer annotation to local peer triple DB and server API', tripleId);
        // Note: Don't call refreshMetaInferenceRows here - pending notes keep the UI updated
        // and will be synced on next natural refresh (comparison user change, etc.)
      } catch (e) {
        console.error('[MelageEditor] Failed to save peer triple record', e);
      }
    }
  }, [
    editorSemanticData,
    handleSemanticChange,
    isComparisonActivityMode,
    isMetaCognitionActivityMode,
    comparisonActivityUser,
    isViewingPeerMetaKnowledge,
    isPeerMetaCognitionMode,
    peerMetaCognitionUser,
    username,
    refreshMetaInferenceRows,
    metaInferenceNoteByTriple,
    metaInferenceAttributesByTriple,
    setMetaInferenceRows,
    setPendingMetaInferenceNotes
  ]);

  const handleSlideAction = useCallback((action) => {
    const slideMarkdowns = splitMarkdownSlidesForEditing(markdown);
    const separator = getSlideSeparator(markdown);
    let newMarkdown;
    let newIndex = currentSlideIndex;
    
    switch (action) {
      case 'add':
        newMarkdown = [...slideMarkdowns, "# 新しいスライド\n\n内容を入力してください\n"].join(separator);
        newIndex = slideMarkdowns.length;
        break;
        
      case 'copy':
        if (slideMarkdowns[currentSlideIndex]) {
          const newSlides = [...slideMarkdowns];
          newSlides.splice(currentSlideIndex + 1, 0, slideMarkdowns[currentSlideIndex]);
          newMarkdown = newSlides.join(separator);
          newIndex = currentSlideIndex + 1;
        }
        break;
        
      case 'delete':
        if (slideMarkdowns.length > 1) {
          const newSlides = slideMarkdowns.filter((_, index) => index !== currentSlideIndex);
          newMarkdown = newSlides.join(separator);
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
    
    const slideMarkdowns = splitMarkdownSlidesForEditing(markdown);
    const draggedContent = slideMarkdowns[draggedSlide];
    
    const newSlides = slideMarkdowns.filter((_, index) => index !== draggedSlide);
    const insertIndex = draggedSlide < dropIndex ? dropIndex - 1 : dropIndex;
    newSlides.splice(insertIndex, 0, draggedContent);
    
    setMarkdown(newSlides.join(getSlideSeparator(markdown)));
    setCurrentSlideIndex(insertIndex);
    setDraggedSlide(null);
  }, [draggedSlide, markdown]);

  

  const handleSavePeerMetaKnowledge = useCallback(async () => {
    if (isPeerComparisonJsonMode) {
      alert('JSONモードではデータベースに保存できません。');
      return;
    }
    if (!username) {
      alert('推察したメタ認知知識を保存するにはログインが必要です。');
      return;
    }
    if (!isComparisonActivityMode || !comparisonActivityUser) {
      alert('メタ認知的推察活動を有効にし、比較対象のユーザーを選択してください。');
      return;
    }
    setIsSavingPeerMetaKnowledge(true);
    try {
      const recordsToPersist = await loadPeerTripleRecords(username, comparisonActivityUser);
      if (!recordsToPersist.length) {
        alert('保存可能な推察データがありません。');
        return;
      }
      const payload = recordsToPersist.map((record) => ({
        ownUsername: record.ownUsername,
        peerUsername: record.peerUsername,
        tripleId: record.tripleId,
        slideIndex: record.slideIndex || 0,
        startLine: record.startLine || 0,
        endLine: record.endLine || 0,
        subject: record.subject || '',
        subjectPosition: record.subjectPosition || 0,
        predicate: record.predicate || '',
        object: record.object || '',
        objectPosition: record.objectPosition || 0,
        visibility: record.visibility || '',
        metaCognition: record.metaCognition ? String(record.metaCognition) : '',
        metaCognition1: record.metaCognition1 || '',
        metaCognition2: record.metaCognition2 || '',
        metaCognition3: record.metaCognition3 || ''
      }));

      const response = await savePeerTripleRecordsApi({ records: payload });
      if (!response?.success) {
        throw new Error(response?.error || 'サーバーへの保存に失敗しました');
      }
      await refreshMetaInferenceRows(username, comparisonActivityUser);
      alert('推察したメタ認知知識をサーバーに保存しました。');
    } catch (error: any) {
      console.error('[MelageEditor] Failed to save peer meta knowledge', error);
      alert(error?.message ? `保存に失敗しました: ${error.message}` : '保存に失敗しました');
    } finally {
      setIsSavingPeerMetaKnowledge(false);
    }
  }, [isPeerComparisonJsonMode, username, isComparisonActivityMode, comparisonActivityUser, refreshMetaInferenceRows]);

  const handleUnifiedSave = useCallback(async () => {
    if (isPeerComparisonJsonMode) {
      return;
    }
    await handleManualSave();
    if (isComparisonActivityMode && comparisonActivityUser) {
      await handleSavePeerMetaKnowledge();
    }
  }, [isPeerComparisonJsonMode, handleManualSave, isComparisonActivityMode, comparisonActivityUser, handleSavePeerMetaKnowledge]);

  const handleEndActivity = useCallback(async () => {
    if (currentPhase === 0) {
      try {
        // phase=1でデータを保存する
        // 現在のテーブルデータをphase=1に更新
        const nodesWithPhase1 = tableNodes.map(node => ({ ...node, phase: 1 }));
        const edgesWithPhase1 = tableEdges.map(edge => ({ ...edge, phase: 1 }));
        const edgePositionsWithPhase1 = tableEdgePositions.map(pos => ({ ...pos, phase: 1 }));
        const edgeMetacognitionWithPhase1 = tableEdgeMetacognition.map(meta => ({ ...meta, phase: 1 }));

        // 状態を更新
        setTableNodes(nodesWithPhase1);
        setTableEdges(edgesWithPhase1);
        setTableEdgePositions(edgePositionsWithPhase1);
        setTableEdgeMetacognition(edgeMetacognitionWithPhase1);

        // phase=1で保存
        await saveEditorStateApi(
          userId || '',
          1,
          markdown,
          {}, // semanticData is deprecated
          networkNodePositions,
          nodesWithPhase1,
          edgesWithPhase1,
          edgePositionsWithPhase1,
          edgeMetacognitionWithPhase1,
          standaloneNodes
        );
        setCurrentPhase(1);
      } catch (error) {
        console.warn('[MelageEditor] Failed to save with phase 1 before ending activity', error);
      }
    }
    setIsMetaCognitionActivityMode(false);
    setIsPeerMetaKnowledgeDisplayMode(false);
    setIsPeerInferenceResultDisplayMode(false);
    setPeerInferenceAuthorFilter(null);
    setIncomingPeerInferenceRows([]);
    handleComparisonActivityToggle(false);
    handlePeerMetaCognitionToggle(false);
  }, [currentPhase, userId, markdown, networkNodePositions, tableNodes, tableEdges, tableEdgePositions, tableEdgeMetacognition, standaloneNodes, handleComparisonActivityToggle, handlePeerMetaCognitionToggle]);

  // ドラッグ中ハイライト管理（スライド内ドロップターゲット用）
  const dragHoverElRef = useRef<HTMLElement | null>(null);
  const clearDragHover = useCallback(() => {
    const el = dragHoverElRef.current;
    if (!el) return;
    try {
      el.style.backgroundColor = '';
      (el.style as any).outline = '';
      el.style.boxShadow = '';
    } catch {}
    dragHoverElRef.current = null;
  }, []);

  const handleSlideDragOver = useCallback((e: React.DragEvent) => {
    try {
      const dt = e.dataTransfer;
      const hasSemantic = Array.from(dt.types || []).includes('application/x-melage-semantic-row');
      if (!hasSemantic) return;
      e.preventDefault();

      const target = e.target as HTMLElement | null;
      if (!target) return;
      const editable = slideEditableRef.current as HTMLElement | null;
      // 優先: 図形
      const shapeEl = (target.closest && (target.closest('.shape') as HTMLElement)) || null;
      const textEl = (!shapeEl && editable) ? ((target.closest && (target.closest('li,h1,h2,h3,p,blockquote,pre') as HTMLElement)) || null) : null;

      // 既存ハイライトをクリア/更新
      if (dragHoverElRef.current && dragHoverElRef.current !== (shapeEl || textEl)) {
        clearDragHover();
      }

      const el = shapeEl || textEl;
      if (el && dragHoverElRef.current !== el) {
        dragHoverElRef.current = el;
        try {
          if (shapeEl) {
            (el.style as any).outline = '2px solid rgba(255, 215, 0, 0.7)';
            el.style.backgroundColor = 'rgba(255, 255, 0, 0.06)';
            el.style.boxShadow = '0 0 0 2px rgba(255, 215, 0, 0.2) inset';
          } else {
            el.style.backgroundColor = 'rgba(255, 255, 0, 0.12)';
          }
        } catch {}
      }
    } catch {}
  }, [clearDragHover]);

  const handleSlideDrop = useCallback((e: React.DragEvent) => {
    try {
      const dt = e.dataTransfer;
      const payload = dt.getData('application/x-melage-semantic-row');
      if (!payload) return;
      e.preventDefault();

      const info = JSON.parse(payload || '{}');
      const { originalSlideIndex, localIndex } = info || {};
      clearDragHover();

      // 異なるスライドの行は対象外（必要ならここで移動の仕様を実装）
      if (typeof originalSlideIndex !== 'number' || originalSlideIndex !== currentSlideIndex) {
        return;
      }

      const target = e.target as HTMLElement | null;
      if (!target) return;
      const editable = slideEditableRef.current as HTMLElement | null;
      const shapeEl = (target.closest && (target.closest('.shape') as HTMLElement)) || null;

      // スライドの行配列を取得
      const currentSlideRows = Array.isArray(semanticData[originalSlideIndex]) ? [...semanticData[originalSlideIndex]] : [];
      if (localIndex < 0 || localIndex >= currentSlideRows.length) return;
      const updatedRow = { ...(currentSlideRows[localIndex] || {}) } as any;

      if (shapeEl) {
        const sid = shapeEl.getAttribute('data-shape-id');
        if (sid) {
          updatedRow.targetShapeId = sid;
          // 任意: テキスト位置は維持
        }
      } else if (editable) {
        const textEl = (target.closest && (target.closest('li,h1,h2,h3,p,blockquote,pre') as HTMLElement)) || null;
        if (textEl) {
          const slideContent = slides[currentSlideIndex]?.content || '';
          const lines = slideContent.split('\n');
          const elementText = (textEl.textContent || '').trim();
          const pos = findTextPosition(lines, elementText);
          if (pos !== -1) {
            const startAbs = calculateSlideStartLine(currentSlideIndex, markdown) + pos + 1;
            // Store canonical lineRanges instead of legacy startLine/endLine
            updatedRow.lineRanges = [{ start: startAbs, end: startAbs }];
            updatedRow.textContent = elementText;
            updatedRow.lastKnownPosition = startAbs;
          }
        }
      }

      currentSlideRows[localIndex] = updatedRow;
      handleSemanticChange(originalSlideIndex, currentSlideRows);
    } catch {}
  }, [semanticData, currentSlideIndex, slides, markdown, handleSemanticChange, clearDragHover]);

  const handleStandaloneNodesChange = useCallback((nextNodes: string[]) => {
    // 「メタ認知的推察活動」モード時は自分のデータを変更しない
    if (isPeerMetaCognitionMode || isPeerMetaCognitionModeRef.current) {
      return;
    }
    const normalized = normalizeStandaloneNodes(nextNodes);
    setStandaloneNodes(prev => {
      if (areStringArraysEqual(prev, normalized)) return prev;
      hasUserEditedRef.current = true;
      return normalized;
    });
  }, [isPeerMetaCognitionMode]);

  const handleContextMenu = useCallback((e, index) => {
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY, slideIndex: index });
  }, []);

  const handleContextAction = useCallback((action, slideIndex) => {
    const slideMarkdowns = splitMarkdownSlidesForEditing(markdown);
    let newSlides = [...slideMarkdowns];
    const separator = getSlideSeparator(markdown);
    
    switch (action) {
      case 'insert':
        newSlides.splice(slideIndex + 1, 0, "# 新しいスライド\n\n");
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
    
    setMarkdown(newSlides.join(separator));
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
    // 0〜100% の範囲で許可（ギリギリまでリサイズ）
    setPreviewHeight(prev => {
      const next = prev + (delta / containerHeight) * 100;
      return Math.min(Math.max(next, 0), 100);
    });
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
      tripleId: generateTripleId(),
      subject: '',
      predicate: '',
      object: '',
      visibility: '',
      highlightLines: buildHighlightLinesFromRanges([{ start: selectedRange.startLine, end: selectedRange.endLine }]),
      lineRanges: buildLineRangesFromLines(
        buildHighlightLinesFromRanges([{ start: selectedRange.startLine, end: selectedRange.endLine }])
      ),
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
              highlightLines: buildHighlightLinesFromRanges([{ start: selectedRange.startLine, end: selectedRange.endLine }]),
              lineRanges: buildLineRangesFromLines(
                buildHighlightLinesFromRanges([{ start: selectedRange.startLine, end: selectedRange.endLine }])
              ),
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
      <input
        type="file"
        accept="application/json"
        ref={jsonImportInputRef}
        style={{ display: 'none' }}
        onChange={handleImportJsonFromFile}
      />
      <input
        type="file"
        accept="application/json"
        ref={peerComparisonInputRef}
        style={{ display: 'none' }}
        onChange={handlePeerComparisonFileChange}
      />
      
      <Toolbar 
        onInsert={handleInsert}
        onInsertList={handleInsertList}
        onFormat={handleFormat}
        currentSlide={currentSlideIndex}
        onSlideAction={handleSlideAction}
        onExportSlide={exportSlideAsPNG}
        isMetaPanelVisible={isMetaPanelVisible}
        onToggleMetaPanel={() => {
          setIsMetaPanelVisible((prev) => {
            const next = !prev;
            if (next) {
              setMetaCognitionContextMenu(null);
              setMetaCognitionLinkArea(null);
              setHighlightedMetaAreas([]);
            }
            return next;
          });
        }}
        onInsertImage={handleInsertImage}
        onSave={handleUnifiedSave}
        isSaving={isSaving}
        onOpenPeerComparison={handleOpenPeerComparisonDialog}
        onExportJson={handleExportEditorStateJson}
        onImportJson={handleOpenJsonImportDialog}
        isJsonMode={isPeerComparisonJsonMode}
        onToggleJsonMode={setIsPeerComparisonJsonMode}
        isPeerComparisonMode={isPeerComparisonMode}
        onTogglePeerComparisonMode={setIsPeerComparisonMode}
        isMetaCognitionActivityMode={isMetaCognitionActivityMode}
        onToggleMetaCognitionActivityMode={setIsMetaCognitionActivityMode}
        isComparisonActivityMode={isComparisonActivityMode}
        onToggleComparisonActivityMode={handleComparisonActivityToggle}
        onOpenComparisonUserSelector={openComparisonUserModal}
        comparisonActivityUser={comparisonActivityUser}
        isComparisonUserLoading={isComparisonUserLoading}
        onEndActivity={handleEndActivity}
        
        isPeerMetaKnowledgeDisplayMode={isPeerMetaKnowledgeDisplayMode}
        onTogglePeerMetaKnowledgeDisplayMode={handlePeerMetaKnowledgeDisplayToggle}
        onSavePeerMetaKnowledge={handleSavePeerMetaKnowledge}
        isPeerMetaKnowledgeSaving={isSavingPeerMetaKnowledge}
        isPeerInferenceResultDisplayMode={isPeerInferenceResultDisplayMode}
        onTogglePeerInferenceResultDisplayMode={handlePeerInferenceResultDisplayToggle}
        isPeerInferenceResultLoading={isPeerInferenceResultLoading}
        peerInferenceResultUser={peerInferenceAuthorFilter}
        onOpenPeerInferenceResultSelector={() => openPeerInferenceUserModal(false)}
        isMarkdownVisible={isMarkdownVisible}
        onToggleMarkdownView={() => setIsMarkdownVisible((prev) => !prev)}
      />
      
      <div className="flex flex-1 overflow-hidden">
        <div 
          className="left-panel border-r border-gray-300 flex flex-col overflow-hidden" 
          style={{ width: `${leftPanelWidth}%`, minWidth: 0 }}
        >
          <div 
            className="border-b border-gray-300 bg-white p-4 overflow-auto"
            style={{ height: `${isMarkdownVisible ? previewHeight : 100}%` }}
          >
            <SlidePreview 
              currentSlideIndex={currentSlideIndex}
              slides={slides}
              onPrevSlide={handlePrevSlide}
              onNextSlide={handleNextSlide}
              onSlideMouseOver={handleSlideMouseOver}
              onSlideMouseOut={handleSlideMouseOut}
            />
            {/* 他者のメタ認知的推察活動モード時は他者のスライドも表示 */}
            {isPeerMetaCognitionMode && peerSlides.length > 0 && (
              <div className="mt-4 border-t border-purple-300 pt-4">
                <div className="text-sm text-purple-700 font-semibold mb-2">
                  📋 {peerMetaCognitionUser}さんのスライド
                </div>
                <SlidePreview 
                  currentSlideIndex={currentSlideIndex}
                  slides={peerSlides}
                  onPrevSlide={() => {}}
                  onNextSlide={() => {}}
                  onSlideMouseOver={() => {}}
                  onSlideMouseOut={() => {}}
                />
              </div>
            )}
            <div className="flex flex-col justify-start items-center gap-2 pt-2 h-full">
                {/* スライド外ルーラー */}
                <div
                  ref={rulerRef}
                  className="relative select-none"
                  style={{
                    height: 24,
                    width: '90%',
                    backgroundImage: `repeating-linear-gradient(90deg, #e5e7eb, #e5e7eb 1px, transparent 1px, transparent 10px)`,
                    borderBottom: '1px solid #e5e7eb'
                  }}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    try {
                      const sel = window.getSelection();
                      const anchor = sel?.anchorNode || null;
                      const editable = slideEditableRef.current as HTMLElement | null;
                      let targetEl: HTMLElement | null = null;
                      if (anchor && editable) {
                        let node: Node | null = anchor;
                        while (node && node !== editable) {
                          if (node instanceof HTMLElement) {
                            if (/^(P|H1|H2|H3|H4|H5|H6|LI|BLOCKQUOTE|PRE)$/i.test(node.tagName)) {
                              targetEl = node;
                              break;
                            }
                          }
                          node = node.parentNode;
                        }
                      }
                      indentTargetRef.current = targetEl;
                      if (targetEl) {
                        const cs = getComputedStyle(targetEl);
                        const pad = parseFloat(cs.paddingInlineStart || '0') || 0;
                        setTextStartPx(pad);
                      }
                    } catch {}
                    setIsDraggingRuler(true);
                  }}
                >
                  <div
                    role="slider"
                    aria-label="text-indent"
                    aria-valuemin={0}
                    aria-valuemax={1000}
                    aria-valuenow={Math.round(textStartPx)}
                    className="absolute top-0 h-full cursor-col-resize"
                    style={{
                      left: `${(rulerLeftOffset) + (textStartPx * (slideScale || 1))}px`,
                      width: 8,
                      backgroundColor: '#60a5fa'
                    }}
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      try {
                        const sel = window.getSelection();
                        const anchor = sel?.anchorNode || null;
                        const editable = slideEditableRef.current as HTMLElement | null;
                        let targetEl: HTMLElement | null = null;
                        if (anchor && editable) {
                          let node: Node | null = anchor;
                          while (node && node !== editable) {
                            if (node instanceof HTMLElement) {
                              if (/^(P|H1|H2|H3|H4|H5|H6|LI|BLOCKQUOTE|PRE)$/i.test(node.tagName)) {
                                targetEl = node;
                                break;
                              }
                            }
                            node = node.parentNode;
                          }
                        }
                        indentTargetRef.current = targetEl;
                        if (targetEl) {
                          const cs = getComputedStyle(targetEl);
                          const pad = parseFloat(cs.paddingInlineStart || '0') || 0;
                          setTextStartPx(pad);
                        }
                      } catch {}
                      setIsDraggingRuler(true);
                    }}
                    title={`左余白: ${Math.round(textStartPx)}px`}
                  />
                </div>
                
                <div 
                  ref={slideContainerRef}
                  className="border border-gray-200 rounded-lg bg-white shadow-inner overflow-hidden"
                  style={{ aspectRatio: '16 / 9', width: '90%' }}
                >
                
                <div 
                  className="w-full h-full p-4 overflow-auto"
                  style={{
                    transform: `scale(${slideScale})`,
                    transformOrigin: 'top left',
                    width: `${100 / slideScale}%`,
                    height: `${100 / slideScale}%`,
                    overflow: 'hidden',
                    position: 'relative'
                  }}
                  onMouseOver={handleSlideMouseOver}
                  onMouseOut={handleSlideMouseOut}
                  onContextMenu={handleSlideContentContextMenu}
                  onDragOver={handleSlideDragOver}
                  onDrop={handleSlideDrop}
                >
                  {/* ここをcontentEditableにしてスライドの内容を直接編集できるようにします。
                      編集後は markdown を更新してスライドを再生成します。
                      「他者のメタ認知的推察活動の結果を表示」または「他者の発揮したメタ認知知識の表示」がオンの時は編集不可 */}
                  <div
                    className="w-full h-full text-lg leading-7 outline-none"
                    contentEditable={!isPeerInferenceResultDisplayMode && !isViewingPeerMetaKnowledge && !isPeerMetaCognitionMode}
                    suppressContentEditableWarning
                    onDragOver={handleSemanticRowDragOverOnSlide}
                    onDrop={handleSemanticRowDropOnSlide}
                    onMouseUp={() => {
                      // 選択範囲を保存（semantic rowのドラッグ時に使用）
                      try {
                        const sel = window.getSelection();
                        if (sel && !sel.isCollapsed && sel.rangeCount > 0) {
                          const wrapper = slideEditableRef.current as HTMLElement | null;
                          if (!wrapper) return;
                          const slideContent = wrapper.querySelector('.slide-content') as HTMLElement | null;
                          const searchRoot = slideContent || wrapper;
                          const blocks = Array.from(searchRoot.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6')) as HTMLElement[];
                          
                        const range = sel.getRangeAt(0);
                        const selectedBlocks: number[] = [];
                        blocks.forEach((block, idx) => {
                          try {
                            if (range.intersectsNode(block)) {
                              selectedBlocks.push(idx);
                            }
                          } catch (e) {}
                        });
                        if (selectedBlocks.length > 0) {
                          const startBlockIdx = Math.min(...selectedBlocks);
                          const endBlockIdx = Math.max(...selectedBlocks);
                          savedSelectionRangeRef.current = { startBlockIdx, endBlockIdx };
                          const slideContentText = slides[currentSlideIndex]?.content || '';
                          const lines = slideContentText.split('\n');
                          const slideStartLine = calculateSlideStartLine(currentSlideIndex, markdown);
                          const lineSet = new Set<number>();
                          selectedBlocks.forEach((blockIdx) => {
                            const lineIdx = getMarkdownLineIndexForBlock(lines, blockIdx);
                            if (lineIdx !== -1) {
                              lineSet.add(slideStartLine + lineIdx + 1);
                            }
                          });
                          savedSelectionLineIndicesRef.current = Array.from(lineSet).sort((a, b) => a - b);
                        }
                      } else {
                          // clear saved selection visuals
                          try {
                            const wrapper = slideEditableRef.current as HTMLElement | null;
                            if (wrapper) {
                              const slideContent = wrapper.querySelector('.slide-content') as HTMLElement | null;
                              const searchRoot = slideContent || wrapper;
                              const blocks = Array.from(searchRoot.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6')) as HTMLElement[];
                              blocks.forEach(b => {
                                if (b.hasAttribute('data-saved-selection')) {
                                  b.removeAttribute('data-saved-selection');
                                  if (b.getAttribute('data-inference-highlight') === 'true') {
                                    b.style.setProperty('background-color', '#d8b4fe', 'important');
                                  } else if (b.getAttribute('data-semantic-highlight') === 'true') {
                                    b.style.setProperty('background-color', '#fef08a', 'important');
                                  } else {
                                    b.style.removeProperty('background-color');
                                  }
                                }
                              });
                            }
                          } catch (e) {}
                        savedSelectionRangeRef.current = null;
                        savedSelectionLineIndicesRef.current = null;
                      }
                      } catch (e) {
                        console.error('[slide-content] Error saving selection:', e);
                      }
                    }}
                    onMouseDown={() => {
                      // クリックでカーソル行にハンドル位置を同期
                      try {
                        const sel = window.getSelection();
                        const anchor = sel?.anchorNode || null;
                        const editable = slideEditableRef.current as HTMLElement | null;
                        let targetEl: HTMLElement | null = null;
                        if (anchor && editable) {
                          let node: Node | null = anchor;
                          while (node && node !== editable) {
                            if (node instanceof HTMLElement) {
                              if (/^(P|H1|H2|H3|H4|H5|H6|LI|BLOCKQUOTE|PRE)$/i.test(node.tagName)) {
                                targetEl = node;
                                break;
                              }
                            }
                            node = node.parentNode;
                          }
                        }
                        indentTargetRef.current = targetEl;
                        if (targetEl) {
                          const cs = getComputedStyle(targetEl);
                          const pad = parseFloat(cs.paddingInlineStart || '0') || 0;
                          setTextStartPx(pad);
                        }
                      } catch {}
                    }}
                    onKeyUp={() => {
                      // キー移動でカーソル行が変わった場合に同期
                      try {
                        const sel = window.getSelection();
                        const anchor = sel?.anchorNode || null;
                        const editable = slideEditableRef.current as HTMLElement | null;
                        let targetEl: HTMLElement | null = null;
                        if (anchor && editable) {
                          let node: Node | null = anchor;
                          while (node && node !== editable) {
                            if (node instanceof HTMLElement) {
                              if (/^(P|H1|H2|H3|H4|H5|H6|LI|BLOCKQUOTE|PRE)$/i.test(node.tagName)) {
                                targetEl = node;
                                break;
                              }
                            }
                            node = node.parentNode;
                          }
                        }
                        indentTargetRef.current = targetEl;
                        if (targetEl) {
                          const cs = getComputedStyle(targetEl);
                          const pad = parseFloat(cs.paddingInlineStart || '0') || 0;
                          setTextStartPx(pad);
                        }
                      } catch {}
                    }}
                     onBeforeInput={(e: any) => {
                       // 入力がテキスト追加の場合のみチェック
                       if (e.inputType && e.inputType.startsWith('insert')) {
                         const target = e.target as HTMLElement;
                         // 現在のスクロール高さが表示高さを超えている場合は入力を拒否
                         requestAnimationFrame(() => {
                           if (target.scrollHeight > target.clientHeight) {
                             // 入力後に超過している場合は元に戻す
                             document.execCommand('undo');
                           }
                         });
                       }
                     }}
                    onInput={(e: any) => {
                      // 「メタ認知的推察活動」モード時は編集内容をmarkdownに反映しない
                      // （他者のデータを自分のデータとして保存してしまうのを防ぐ）
                      if (isPeerMetaCognitionMode || isPeerMetaCognitionModeRef.current) {
                        return;
                      }
                      const container = e.currentTarget as HTMLElement;
                      const html = container.innerHTML || '';
                       // 高さ制限チェック
                       const target = container as HTMLElement;
                       if (target.scrollHeight > target.clientHeight) {
                         // 超過している場合は元に戻す
                         document.execCommand('undo');
                         e.preventDefault();
                         return;
                       }
                      setEditingSlideHTML(html);
                      // ユーザー編集フラグを設定して自動保存を有効化
                      hasUserEditedRef.current = true;
                      // Debounced live update to markdown and slides
                      try {
                        if (editingDebounceRef.current) {
                          clearTimeout(editingDebounceRef.current);
                        }
                      } catch (err) {}
                      editingDebounceRef.current = window.setTimeout(() => {
                        // タイマー実行時に再度モードをチェック
                        if (isPeerMetaCognitionModeRef.current) {
                          return;
                        }
                        try {
                          const converted = htmlToMarkdown(html);
                          const newSlidesRaw = (slides || []).map((s: any, idx: number) => {
                            if (idx === currentSlideIndex) return converted;
                            return s.content || '';
                          });
                          const newMarkdown = joinSlidesMarkdown(newSlidesRaw, markdown);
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
                      // 「メタ認知的推察活動」モード時は編集内容をmarkdownに反映しない
                      if (isPeerMetaCognitionMode || isPeerMetaCognitionModeRef.current) {
                        setEditingSlideHTML('');
                        return;
                      }
                      const html = (e.currentTarget as HTMLElement).innerHTML || editingSlideHTML || '';
                      try {
                        const converted = htmlToMarkdown(html);
                        const newSlidesRaw = (slides || []).map((s: any, idx: number) => {
                          if (idx === currentSlideIndex) return converted;
                          return s.content || '';
                        });
                        const newMarkdown = joinSlidesMarkdown(newSlidesRaw, markdown);
                        // Update markdown and slides synchronously so the markdown editor
                        // reflects the change immediately and the slide state matches.
                        setMarkdown(newMarkdown);
                        const parsed = parseMarkdown(newMarkdown);
                        setSlides(parsed);
                        setEditingSlideHTML('');
                      } catch (err) {
                        console.error('failed to apply slide edit', err);
                      }
                      // Clean up orphaned selection markers when focus leaves the slide
                      // to prevent stale markers from causing unwanted blue highlighting
                      try {
                        const el = slideEditableRef.current;
                        if (el) {
                          const markers = el.querySelectorAll('[data-melage-selection-marker]');
                          markers.forEach(m => {
                            try { if (m.parentNode) m.parentNode.removeChild(m); } catch (e) {}
                          });
                        }
                      } catch (e) {}
                    }}
                    onKeyDown={(e: any) => {
                      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                        (e.target as HTMLElement).blur();
                        return;
                      }
                      // 順序付きリスト（ol > li）内でEnterを押したときに次の番号を挿入
                      if (e.key === 'Enter' && !e.shiftKey) {
                        const sel = window.getSelection();
                        if (!sel || sel.rangeCount === 0) return;
                        
                        let currentLi: HTMLElement | null = null;
                        let node: Node | null = sel.anchorNode;
                        while (node && node !== e.target) {
                          if (node instanceof HTMLElement && node.tagName === 'LI') {
                            currentLi = node;
                            break;
                          }
                          node = node.parentNode;
                        }
                        
                        if (currentLi) {
                          const parentList = currentLi.parentElement;
                          if (parentList && parentList.tagName === 'OL') {
                            // 空のリストアイテムの場合はリストを終了
                            if (currentLi.textContent?.trim() === '') {
                              e.preventDefault();
                              // リストの外に新しい段落を作成
                              const p = document.createElement('p');
                              p.innerHTML = '<br>';
                              parentList.insertAdjacentElement('afterend', p);
                              // カーソルを新しい段落に移動
                              const range = document.createRange();
                              range.setStart(p, 0);
                              range.collapse(true);
                              sel.removeAllRanges();
                              sel.addRange(range);
                              // 空のliを削除
                              currentLi.remove();
                              // olが空になったら削除
                              if (parentList.children.length === 0) {
                                parentList.remove();
                              }
                              return;
                            }
                            
                            e.preventDefault();
                            // 新しいリストアイテムを作成
                            const newLi = document.createElement('li');
                            newLi.innerHTML = '<br>';
                            
                            // 現在のliの番号を取得して次の番号を設定
                            const currentOrder = parseInt(currentLi.getAttribute('data-melage-order') || '1', 10);
                            const nextOrder = currentOrder + 1;
                            newLi.setAttribute('data-melage-order', String(nextOrder));
                            newLi.setAttribute('value', String(nextOrder));
                            // クラスをコピー
                            if (currentLi.classList.contains('ordered-dot')) {
                              newLi.classList.add('mb-1', 'ordered-dot');
                            } else if (currentLi.classList.contains('ordered-paren')) {
                              newLi.classList.add('mb-1', 'ordered-paren');
                            }
                            
                            // カーソル位置以降のテキストを新しいliに移動
                            const range = sel.getRangeAt(0);
                            const afterRange = document.createRange();
                            afterRange.setStart(range.endContainer, range.endOffset);
                            afterRange.setEndAfter(currentLi.lastChild || currentLi);
                            const afterContent = afterRange.extractContents();
                            if (afterContent.textContent?.trim() || afterContent.querySelector('*')) {
                              newLi.innerHTML = '';
                              newLi.appendChild(afterContent);
                            }
                            
                            // 現在のliの後に新しいliを挿入
                            currentLi.insertAdjacentElement('afterend', newLi);
                            
                            // カーソルを新しいliの先頭に移動
                            const newRange = document.createRange();
                            newRange.setStart(newLi, 0);
                            newRange.collapse(true);
                            sel.removeAllRanges();
                            sel.addRange(newRange);
                            
                            // 変更をトリガー
                            const inputEvent = new InputEvent('input', { bubbles: true });
                            e.target.dispatchEvent(inputEvent);
                            return;
                          }
                        }
                      }
                    }}
                    // 初期表示はスライドのプレーンテキスト（content）を innerText として入れる
                    ref={slideEditableRef}
                  />
                </div>
              </div>
            </div>
          </div>
          
          {isMarkdownVisible && (
            <>
              <Divider orientation="horizontal" onResize={handlePreviewResize} />
              <div className="flex-1 p-4 flex flex-col" style={{ minHeight: 0 }}>
                <div className="flex-1 min-h-0">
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
                </div>
              </div>
            </>
          )}
        </div>
        
        <Divider orientation="vertical" onResize={handleHorizontalResize} />
        <div className="flex-1 flex flex-col min-w-0 bg-white p-0" style={{overflow: 'hidden'}}>
          <div className="meta-semantic-container flex flex-col" style={{ height: '100%', width: '100%' }}>
            <div style={{ flex: '1 1 0%', minHeight: 0, overflow: 'auto' }}>
              {/* MetaCognitionPanelの領域数を取得して渡す */}
        <UnifiedSemanticEditor
          slides={slides}
          currentSlideIndex={currentSlideIndex}
          semanticData={semanticDataFromTables}
          onSemanticChange={handleSemanticChange}
          markdown={markdown}
                selectedSemanticRow={selectedSemanticRow}
                setSelectedSemanticRow={setSelectedSemanticRow}
                selectedSemanticRows={selectedSemanticRows}
                setSelectedSemanticRows={setSelectedSemanticRows}
                onRowHover={() => {}}
                setHighlightedMetaAreas={setHighlightedMetaAreas}
                setSemanticHighlightedLines={setSemanticHighlightedLines}
                setInferenceHighlightedLines={setInferenceHighlightedLines}
                metaCognitionAreaCount={META_COGNITION_AREA_COUNT} // MetaCognitionPanelのareas配列長と合わせる
                metaCognitionNotes={metaCognitionNotes}
                highlightedSemanticRows={highlightedSemanticRows}
                slideContentContextMenu={slideContentContextMenu}
                setSlideContentContextMenu={setSlideContentContextMenu}
                setHighlightedSemanticRows={setHighlightedSemanticRows}
                metaCognitionContextMenu={metaCognitionContextMenu}
                metaCognitionLinkArea={metaCognitionLinkArea}
                setMetaCognitionContextMenu={setMetaCognitionContextMenu}
                setMetaCognitionLinkArea={setMetaCognitionLinkArea}
                clearSavedSelection={clearSavedSelection}
                showTable={isSemanticTableVisible}
                tableView={semanticTableView}
                onTableViewToggle={handleSemanticTableViewToggle}
                onNodePositionsChange={handleNodePositionsChange}
                nodePositions={nodePositionsFromTables}
                standaloneNodes={standaloneNodes}
                onStandaloneNodesChange={handleStandaloneNodesChange}
                isMetaCognitionActivityMode={isMetaCognitionActivityMode}
                isPeerMetaCognitionMode={isPeerMetaCognitionMode}
                peerSemanticData={(Object.keys(peerSemanticDataFromTables || {}).length > 0) ? peerSemanticDataFromTables : peerSemanticData}
                peerSlides={peerSlides}
                peerMarkdown={peerMarkdown}
                peerNetworkNodePositions={peerNetworkNodePositions}
                peerStandaloneNodes={peerStandaloneNodes}
                peerMetaCognitionUser={peerMetaCognitionUser}
                peerTableEdges={peerTableEdges}
                ownTableEdges={isViewingPeerMetaKnowledge && ownPhase0TableEdges.length > 0 ? ownPhase0TableEdges : tableEdges}
                hidePeerMetaColumns={shouldHidePeerMetaNotes}
                metaInferenceRows={displayMetaInferenceRows}
                comparisonActivityUser={comparisonActivityUser}
                isComparisonActivityMode={isComparisonActivityMode}
                metaInferenceAttributesByTriple={displayInferenceAttributesByTriple}
                incomingPeerInferenceAttributesByTriple={incomingPeerInferenceAttributesByTriple}
                incomingPeerInferenceMetaByTriple={incomingPeerInferenceMetaByTriple}
                isPeerInferenceResultDisplayMode={isPeerInferenceResultDisplayMode}
                peerInferenceAuthorFilter={peerInferenceAuthorFilter}
                onPersistMetaInferenceVisibility={persistMetaInferenceVisibility}
                metaInferenceMetaByTriple={displayInferenceMetaByTriple}
          onPersistMetaInferenceMetacognition={persistMetaInferenceMetacognition}
          pendingMetaInferenceNotes={pendingMetaInferenceNotes}
          isViewingPeerMetaKnowledge={isViewingPeerMetaKnowledge}
                normalizedDbPayload={normalizedDbPayload}
                nodeIdByLabel={nodeIdByLabel}
                userId={userId}
                isPeerComparisonJsonMode={isPeerComparisonJsonMode}
                isPeerComparisonJsonImportMode={isPeerComparisonJsonImportMode}
                onNodeLabelChange={handleNodeLabelChange}
                onEdgeLabelChange={handleEdgeLabelChange}
                onNodeDeleted={handleNodeDeleted}
                readOnly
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
        highlightedHtmlByIndex={thumbnailHighlightHtmlByIndex}
        height={thumbnailHeight}
      />

      {isMetaPanelVisible && createPortal(
        <div
          ref={metaPanelRef}
          className="fixed z-50 max-w-[90vw] bg-white border border-gray-300 rounded-lg shadow-xl flex flex-col overflow-hidden"
          style={{
            width: `${metaPanelWidth}px`,
            height: `${metaPanelHeight}px`,
            maxHeight: '70vh',
            minWidth: '280px',
            minHeight: '220px',
            left: metaPanelPosition ? `${metaPanelPosition.x}px` : '50%',
            top: metaPanelPosition ? `${metaPanelPosition.y}px` : '50%',
            transform: metaPanelPosition ? 'none' : 'translate(-50%, -50%)',
            resize: 'both'
          }}
          onMouseUp={syncMetaPanelSize}
        >
          <div
            className="flex items-center justify-between px-3 py-2 border-b bg-gray-50 cursor-move select-none"
            onMouseDown={startMetaPanelDrag}
          >
            <span className="text-xs font-semibold text-gray-600">メタ認知知識</span>
            <button
              type="button"
              className="text-gray-400 hover:text-red-600 hover:bg-red-50 rounded px-1 text-base leading-none"
              onMouseDown={(e) => {
                e.stopPropagation();
              }}
              onClick={() => setIsMetaPanelVisible(false)}
              aria-label="閉じる"
            >
              ×
            </button>
          </div>
          <div className="flex-1 overflow-auto p-2">
            <MetaCognitionPanel
              key={`${activeRowContext ? `${activeRowContext.slideIndex}-${activeRowContext.rowIndex}` : 'no-context'}-${metaCognitionContextMenu?.tripleId ?? 'no-triple'}-${metaCognitionContextMenu?.uid ?? 0}`}
              highlightedIndices={highlightedMetaAreas}
              onAreaClick={handleMetaAreaClick}
              onAreaContextMenu={(index) => {
                // -1 が渡された場合は右クリック記憶を解除
                if (index === -1) {
                  setMetaCognitionContextMenu(null);
                  setMetaCognitionLinkArea(null);
                  setHighlightedMetaAreas([]);
                } else {
                  setMetaCognitionLinkArea(index);
                  setMetaCognitionContextMenu(null);
                  setHighlightedMetaAreas([index]); // 右クリックでハイライト
                }
              }}
              onShowGeneralStructure={() => setShowGeneralStructure(true)}
              menuRequest={metaCognitionContextMenu}
              metaCognitionNotes={metaCognitionNotes}
              setMetaCognitionNotes={setMetaCognitionNotes}
              onPersistAreaNote={persistMetaNoteForRow}
              rowContextNotes={activeRowMetaNotes}
              peerRowContextNotes={activeRowPeerMetaNotes}
              peerInferenceContext={activePeerInferenceContext}
              showPeerNotes={isViewingPeerMetaKnowledge}
              isMetaCognitionActivityMode={isMetaCognitionActivityMode}
              activeRowContext={activeRowContext}
              showPanel={true}
            />
          </div>
          <div
            className="absolute right-0 top-0 h-full w-2 cursor-ew-resize"
            onMouseDown={(e) => startMetaPanelResize(e, 'right')}
          />
          <div
            className="absolute bottom-0 left-0 w-full h-2 cursor-ns-resize"
            onMouseDown={(e) => startMetaPanelResize(e, 'bottom')}
          />
          <div
            className="absolute right-0 bottom-0 w-3 h-3 cursor-nwse-resize"
            onMouseDown={(e) => startMetaPanelResize(e, 'corner')}
          />
        </div>,
        document.body
      )}

      {!isMetaPanelVisible && metaCognitionContextMenu && (
        <MetaCognitionPanel
          highlightedIndices={highlightedMetaAreas}
          onAreaClick={handleMetaAreaClick}
          onAreaContextMenu={(index) => {
            if (index === -1) {
              setMetaCognitionContextMenu(null);
              setMetaCognitionLinkArea(null);
              setHighlightedMetaAreas([]);
            } else {
              setMetaCognitionLinkArea(index);
              setMetaCognitionContextMenu(null);
              setHighlightedMetaAreas([index]);
            }
          }}
          menuRequest={metaCognitionContextMenu}
          metaCognitionNotes={metaCognitionNotes}
          setMetaCognitionNotes={setMetaCognitionNotes}
          onPersistAreaNote={persistMetaNoteForRow}
          rowContextNotes={activeRowMetaNotes}
          peerRowContextNotes={activeRowPeerMetaNotes}
          peerInferenceContext={activePeerInferenceContext}
          showPeerNotes={isViewingPeerMetaKnowledge}
          isMetaCognitionActivityMode={isMetaCognitionActivityMode}
          activeRowContext={activeRowContext}
          showPanel={false}
        />
      )}
      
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

      {isComparisonUserModalOpen && (
        <ComparisonUserModal
          onClose={closeComparisonUserModal}
          onSelectUser={handleComparisonUserSelect}
          initialSelectedUser={comparisonActivityUser}
        />
      )}

      {isPeerMetaCognitionModalOpen && (
        <ComparisonUserModal
          onClose={closePeerMetaCognitionModal}
          onSelectUser={handlePeerMetaCognitionUserSelect}
          initialSelectedUser={peerMetaCognitionUser}
          heading="他者スライドを参照するユーザーを選択"
          description="ビューに表示する他者の教材を選んでください。"
          confirmLabel="このユーザーを読み込む"
          radioGroupName="peer-metacognition-user"
        />
      )}

      {isPeerInferenceUserModalOpen && (
        <ComparisonUserModal
          onClose={closePeerInferenceUserModal}
          onSelectUser={handlePeerInferenceResultUserSelect}
          initialSelectedUser={peerInferenceAuthorFilter}
          usersOverride={peerInferenceCandidates}
          heading="推察結果を表示するユーザーを選択"
          description="あなたの教材にメタ認知的推察を残したユーザーを選択します。"
          confirmLabel="このユーザーの推察を表示"
          radioGroupName="peer-inference-user"
        />
      )}
      
      {/* slide-content右クリック時はメニュー表示せず、強調表示のみ */}
      {/* slideContentContextMenu && (
        <SlideContentContextMenu
          x={slideContentContextMenu.x}
          y={slideContentContextMenu.y}
          onClose={() => {
            setSlideContentContextMenu(null);
            setHighlightedSemanticRows([]);
          }}
          onAssociate={() => {
            // 「選択」チェックが付いている行に対応付けを追加
            if (!slideContentContextMenu) return;
            const { globalLineIdx } = slideContentContextMenu;
            
            // selectedSemanticRowsにチェックが付いている行を取得
            if (!selectedSemanticRows || selectedSemanticRows.length === 0) {
              alert('「選択」にチェックを入れた行がありません');
              return;
            }

            // 各選択された行のlineRangesに新しい範囲を追加
            const updatedSemanticData = { ...semanticData };
            selectedSemanticRows.forEach((rowIdx: number) => {
              // rowIdxから元のslideIndexとlocalIndexを取得
              let targetSlideIndex = -1;
              let targetLocalIndex = -1;
              let rowCounter = 0;
              Object.keys(semanticData).forEach((key) => {
                const slideIdx = parseInt(key, 10);
                const slideData = semanticData[slideIdx] || [];
                slideData.forEach((row: any, localIdx: number) => {
                  if (rowCounter === rowIdx) {
                    targetSlideIndex = slideIdx;
                    targetLocalIndex = localIdx;
                  }
                  rowCounter++;
                });
              });

              if (targetSlideIndex === -1 || targetLocalIndex === -1) return;

              const row = updatedSemanticData[targetSlideIndex][targetLocalIndex];
              if (!row) return;

              // lineRangesに新しい範囲を追加（1行のみ）
              if (!Array.isArray(row.lineRanges)) {
                row.lineRanges = [];
              }
              row.lineRanges.push({ start: globalLineIdx, end: globalLineIdx });
              
              // visibilityをexplicitに変更
              row.visibility = 'explicit';

              updatedSemanticData[targetSlideIndex][targetLocalIndex] = row;
            });

            // 更新を反映
            Object.keys(updatedSemanticData).forEach((key) => {
              const slideIdx = parseInt(key, 10);
              handleSemanticChange(slideIdx, updatedSemanticData[slideIdx]);
            });

            // メニューを閉じる
            setSlideContentContextMenu(null);
            setHighlightedSemanticRows([]);
          }}
        />
      ) */}

      {/* 一般構造表示パネル */}
      {showGeneralStructure && (
        <div 
          className="fixed bg-blue-50 border-2 border-blue-400 rounded-lg shadow-2xl p-6 z-50"
          style={{
            top: generalStructurePos.y || '50%',
            left: generalStructurePos.x || '50%',
            transform: generalStructurePos.x ? 'none' : 'translate(-50%, -50%)',
            maxWidth: '500px',
            cursor: isDraggingGeneral ? 'grabbing' : 'grab'
          }}
          onMouseDown={(e) => {
            if ((e.target as HTMLElement).tagName !== 'BUTTON') {
              setIsDraggingGeneral(true);
              const rect = e.currentTarget.getBoundingClientRect();
              setDragOffset({
                x: e.clientX - rect.left,
                y: e.clientY - rect.top
              });
            }
          }}
          onMouseMove={(e) => {
            if (isDraggingGeneral) {
              setGeneralStructurePos({
                x: e.clientX - dragOffset.x,
                y: e.clientY - dragOffset.y
              });
            }
          }}
          onMouseUp={() => setIsDraggingGeneral(false)}
          onMouseLeave={() => setIsDraggingGeneral(false)}
        >
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-xl font-bold text-blue-800">一般構造</h2>
            <button
              onClick={() => setShowGeneralStructure(false)}
              className="text-blue-600 hover:text-blue-800 text-2xl font-bold leading-none"
            >
              ×
            </button>
          </div>
          <div className="space-y-3 text-gray-800 text-sm">
            <div className="flex bg-white p-2 rounded">
              <span className="font-semibold flex-shrink-0 mr-2 text-blue-600">①</span>
              <span>テキストに書かれていなくても「〜」を読み取れるようにする</span>
            </div>
            <div className="flex bg-white p-2 rounded">
              <span className="font-semibold flex-shrink-0 mr-2 text-blue-600">②</span>
              <span>（手段）：何を考えることで①を達成することにつながるか</span>
            </div>
            <div className="flex bg-white p-2 rounded">
              <span className="font-semibold flex-shrink-0 mr-2 text-blue-600">③</span>
              <span>（目的に対する手段の合理性）：①を読み取るために②を考えることが有効な理由は何か</span>
            </div>
          </div>
        </div>
      )}

      <StatusBar 
        slideCount={slides.length}
        currentSlide={currentSlideIndex + 1}
        characterCount={markdown.length}
        isSaving={isSaving}
        lastSavedAt={lastSavedAt}
      />
    </div>
  );
};

// StatusBar is provided by src/components/StatusBar and imported above.

export default MelageEditor;
