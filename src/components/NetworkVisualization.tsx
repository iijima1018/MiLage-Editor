import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Plus, Settings, Trash2 } from 'lucide-react';
import { DataSet, Network } from 'vis-network/standalone';

const NODE_COLORS = {
  default: {
    background: '#86efac',
    border: '#1f2937',
    highlight: { background: '#22c55e', border: '#111827' }
  },
  orange: {
    background: '#fed7aa',
    border: '#c2410c',
    highlight: { background: '#fb923c', border: '#9a3412' }
  },
  selected: {
    background: '#fde68a',
    border: '#92400e',
    highlight: { background: '#f59e0b', border: '#92400e' }
  }
} as const;

const META_COGNITION_AREA_COUNT = 7;

const describeVisibility = (value?: string) => {
  if (value === 'explicit' || value === '明示') return '明示';
  if (value === 'implicit' || value === '暗黙') return '暗黙';
  return '未設定';
};

const normalizeVisibility = (value?: string) => {
  if (value === 'explicit' || value === '明示') return 'explicit';
  if (value === 'implicit' || value === '暗黙') return 'implicit';
  return '';
};

const NodeContextMenu = ({ x, y, onClose, onDelete, onStartEdge }: { x: number; y: number; onClose: () => void; onDelete: () => void; onStartEdge?: () => void }) => (
  <div
    className="network-context-menu fixed bg-white border border-gray-200 rounded-lg shadow-lg py-1 z-50 min-w-[160px]"
    style={{ left: x, top: y }}
    onClick={(e) => e.stopPropagation()}
  >
    {onStartEdge && (
      <button
        onClick={onStartEdge}
        className="w-full text-left px-4 py-2 hover:bg-blue-50 text-sm text-blue-600 flex items-center gap-2"
      >
        <span className="inline-block h-3 w-3 rounded-full bg-blue-500" aria-hidden />
        述語を追加
      </button>
    )}
    {onStartEdge && (
      <div className="border-t border-gray-200 my-1" />
    )}
    <button
      onClick={typeof onDelete === 'function' ? onDelete : undefined}
      disabled={typeof onDelete !== 'function'}
      className={`w-full text-left px-4 py-2 text-sm flex items-center gap-2 ${
        typeof onDelete === 'function' ? 'hover:bg-red-50 text-red-600' : 'text-gray-400 cursor-not-allowed opacity-70'
      }`}
    >
      <span className="inline-block h-3 w-3 rounded-full bg-red-500" aria-hidden />
      主語/目的語の削除
    </button>
    <button
      onClick={onClose}
      className="w-full text-left px-4 py-2 hover:bg-gray-50 text-sm text-gray-600"
    >
      キャンセル
    </button>
  </div>
);

const EdgeContextMenu = ({ x, y, showVisibilityOptions, onClose, onSelectVisibility, onDelete, onMetaCognition }: {
  x: number;
  y: number;
  showVisibilityOptions: boolean;
  onClose: () => void;
  onSelectVisibility: (mode: 'explicit' | 'implicit') => void;
  onDelete: () => void;
  onMetaCognition?: () => void;
}) => (
  <div
    className="network-context-menu fixed bg-white border border-gray-200 rounded-lg shadow-lg py-1 z-50 min-w-[180px]"
    style={{ left: x, top: y }}
    onClick={(e) => e.stopPropagation()}
  >
    {showVisibilityOptions && (
      <>
        <button
          onClick={() => onSelectVisibility('explicit')}
          className="w-full text-left px-4 py-2 hover:bg-green-50 text-sm flex items-center gap-2"
        >
          <span className="inline-block h-3 w-3 rounded-full bg-green-300 border border-black" aria-hidden />
          明示的（緑）
        </button>
        <button
          onClick={() => onSelectVisibility('implicit')}
          className="w-full text-left px-4 py-2 hover:bg-cyan-50 text-sm flex items-center gap-2"
        >
          <span className="inline-block h-3 w-3 rounded-full bg-cyan-300 border border-black" aria-hidden />
          暗黙的（水色）
        </button>
        <div className="border-t border-gray-200 my-1" />
      </>
    )}
    <button
      onClick={() => {
        if (typeof onMetaCognition === 'function') {
          onMetaCognition();
        }
      }}
      disabled={typeof onMetaCognition !== 'function'}
      className={`w-full text-left px-4 py-2 text-sm flex items-center gap-2 rounded-none ${
        typeof onMetaCognition === 'function'
          ? 'hover:bg-yellow-50 text-yellow-700'
          : 'text-gray-400 cursor-not-allowed opacity-70'
      }`}
    >
      メタ認知知識の記入
    </button>
    <div className="border-t border-gray-200 my-1" />
    <button
      onClick={typeof onDelete === 'function' ? onDelete : undefined}
      disabled={typeof onDelete !== 'function'}
      className={`w-full text-left px-4 py-2 text-sm flex items-center gap-2 ${
        typeof onDelete === 'function' ? 'hover:bg-red-50 text-sm text-red-600' : 'text-gray-400 cursor-not-allowed opacity-70'
      }`}
    >
      <Trash2 size={14} />
      述語の削除
    </button>
    <button
      onClick={onClose}
      className="w-full text-left px-4 py-2 hover:bg-gray-50 text-sm text-gray-600"
    >
      キャンセル
    </button>
  </div>
);

// 他者のネットワークをプレビュー表示するコンポーネント
const PeerNetworkPreview = ({ peerSemanticData, peerNetworkNodePositions }: { 
  peerSemanticData: Record<number, any[]>; 
  peerNetworkNodePositions?: Record<string, { x: number; y: number }>;
}) => {
  // 他者のセマンティックデータからノードとエッジを抽出
  const { nodes, edges } = (() => {
    const nodeSet = new Set<string>();
    const edgeList: Array<{ from: string; to: string; label: string }> = [];
    
    Object.values(peerSemanticData || {}).forEach((slideRows) => {
      if (!Array.isArray(slideRows)) return;
      slideRows.forEach((row: any) => {
        if (!row) return;
        const subject = (row.subject || '').trim();
        const object = (row.object || '').trim();
        const predicate = (row.predicate || row.relation || '').trim();
        if (subject) nodeSet.add(subject);
        if (object) nodeSet.add(object);
        if (subject && object) {
          edgeList.push({ from: subject, to: object, label: predicate || '関係' });
        }
      });
    });
    
    return {
      nodes: Array.from(nodeSet),
      edges: edgeList
    };
  })();

  if (nodes.length === 0) {
    return (
      <div className="text-sm text-gray-500 text-center py-4">
        他者のネットワークデータがありません
      </div>
    );
  }

  return (
    <div className="bg-purple-50 rounded p-3 max-h-64 overflow-auto">
      <div className="mb-2">
        <span className="text-xs text-purple-600 font-semibold">ノード ({nodes.length}件)</span>
        <div className="flex flex-wrap gap-1 mt-1">
          {nodes.map((node, idx) => (
            <span key={idx} className="text-xs bg-purple-200 text-purple-800 px-2 py-0.5 rounded">
              {node}
            </span>
          ))}
        </div>
      </div>
      <div>
        <span className="text-xs text-purple-600 font-semibold">エッジ ({edges.length}件)</span>
        <div className="mt-1 space-y-1">
          {edges.slice(0, 20).map((edge, idx) => (
            <div key={idx} className="text-xs text-gray-700">
              <span className="font-medium">{edge.from}</span>
              <span className="mx-1 text-purple-500">→ {edge.label} →</span>
              <span className="font-medium">{edge.to}</span>
            </div>
          ))}
          {edges.length > 20 && (
            <div className="text-xs text-gray-400">...他 {edges.length - 20} 件</div>
          )}
        </div>
      </div>
    </div>
  );
};

export default function NetworkVisualization({
  semanticData,
  currentSlideIndex,
  selectedSemanticRow,
  editingCell,
  setTempValue,
  onNodeLabelChange,
  onEdgeLabelChange,
  onSemanticChange,
  slideContentContextMenu,
  setSlideContentContextMenu,
  setHighlightedSemanticRows,
  setSemanticHighlightedLines,
  setSelectedSemanticRows,
  metaCognitionContextMenu,
  metaCognitionLinkArea,
  setMetaCognitionContextMenu,
  setMetaCognitionLinkArea,
  setHighlightedMetaAreas,
  clearSavedSelection,
  onNodePositionsChange,
  standaloneNodes,
  onStandaloneNodesChange,
  isPeerMetaCognitionMode,
  peerSemanticData,
  peerNetworkNodePositions,
  peerMetaCognitionUser,
  isComparisonActivityMode,
  isMetaCognitionActivityMode,
  isViewingPeerMetaKnowledge,
  metaInferenceAttributesByTriple,
  metaInferenceMetaByTriple,
  peerInferenceAttributesByTriple,
  peerInferenceMetaByTriple,
  isPeerInferenceResultDisplayMode,
  onPersistMetaInferenceVisibility,
  onPersistMetaInferenceMetacognition,
  hoveredSlideContentSelection,
  clearHoveredSlideContentSelection,
  userId,
  nodePositionsByLabel = {},
  forceNeutralEdges = false,
  allowEdgeLinkingInReadOnly = false,
  onNodeDeleted,
  ownTableEdges = [],
  peerTableEdges = [],
  readOnly = false
}: any) {
  const networkRef = useRef(null);
  const networkInstanceRef = useRef<any>(null);
  const nodesDSRef = useRef<any>(null);
  const edgesDSRef = useRef<any>(null);
  // 「メタ認知的推察活動」モード用のref（イベントハンドラから最新の値を参照するため）
  // emitNodePositionsより前に定義する必要がある
  const isPeerMetaCognitionModeRef = useRef(isPeerMetaCognitionMode);
  useEffect(() => {
    isPeerMetaCognitionModeRef.current = isPeerMetaCognitionMode;
  }, [isPeerMetaCognitionMode]);
  // 「他者の発揮したメタ認知知識の表示」用のref
  const isViewingPeerMetaKnowledgeRef = useRef(isViewingPeerMetaKnowledge);
  useEffect(() => {
    isViewingPeerMetaKnowledgeRef.current = isViewingPeerMetaKnowledge;
  }, [isViewingPeerMetaKnowledge]);
  // 「比較活動」モード用のref
  const isComparisonActivityModeRef = useRef(isComparisonActivityMode);
  useEffect(() => {
    isComparisonActivityModeRef.current = isComparisonActivityMode;
  }, [isComparisonActivityMode]);
  // readOnly用のref
  const readOnlyRef = useRef(readOnly);
  useEffect(() => {
    readOnlyRef.current = readOnly;
  }, [readOnly]);
  const resolveSubjectId = useCallback((row: any) => {
    const value = row?.subjectId ?? row?.subject;
    return String(value || '').trim();
  }, []);
  const resolveObjectId = useCallback((row: any) => {
    const value = row?.objectId ?? row?.object;
    return String(value || '').trim();
  }, []);
  const resolveSubjectLabel = useCallback((row: any) => String(row?.subject || '').trim(), []);
  const resolveObjectLabel = useCallback((row: any) => String(row?.object || '').trim(), []);
  // onNodePositionsChangeのrefを保持（イベントハンドラのキャプチャ問題を回避）
  const onNodePositionsChangeRef = useRef(onNodePositionsChange);
  useEffect(() => {
    onNodePositionsChangeRef.current = onNodePositionsChange;
  }, [onNodePositionsChange]);
  const emitNodePositions = useCallback(() => {
    // 「メタ認知的推察活動」モード時はノード位置を自分のデータとして保存しない
    // refを使って最新の値を参照（イベントハンドラのキャプチャ問題を回避）
    if (isPeerMetaCognitionModeRef.current || isComparisonActivityModeRef.current) {
      console.warn('[emitNodePositions] Blocked: comparison/peer mode is on');
      return;
    }
    // readOnlyモード時もノード位置を保存しない
    if (readOnlyRef.current) {
      console.warn('[emitNodePositions] Blocked: readOnly is on');
      return;
    }
    if (!networkInstanceRef.current || typeof onNodePositionsChangeRef.current !== 'function') {
      return;
    }
    try {
      const positions = networkInstanceRef.current.getPositions();
      onNodePositionsChangeRef.current(positions as Record<string, { x: number; y: number }>);
    } catch (error) {
      console.warn('[NetworkVisualization] Failed to emit node positions:', error);
    }
  }, []);
  const [networkError, setNetworkError] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [editingNodeValue, setEditingNodeValue] = useState<string>('');
  const [editingNodeOriginalLabel, setEditingNodeOriginalLabel] = useState<string>(''); // 元のラベルを保持
  const [editingNodeStyle, setEditingNodeStyle] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const [editingEdgeId, setEditingEdgeId] = useState<any>(null);
  const [editingEdgeValue, setEditingEdgeValue] = useState<string>('');
  const [editingEdgeStyle, setEditingEdgeStyle] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const [edgeContextMenu, setEdgeContextMenu] = useState<{
    x: number;
    y: number;
    edgeId: any;
    slideIndex: number | null;
    rowIndex: number | null;
    lineRanges?: Array<{ start: number; end: number }>;
    hasAssociation: boolean;
    metacognitionAreaIndex?: number;
    tripleId?: string | null;
    lineSelectionSlideIndex?: number | null;
  } | null>(null);
  const [nodeContextMenu, setNodeContextMenu] = useState<{ x: number; y: number; nodeId: string } | null>(null);
  const semanticNodeColorOverrides = useRef<Record<string, 'default' | 'orange'>>({});
  
  // エッジ追加モード用の状態
  const [isAddingEdge, setIsAddingEdge] = useState<boolean>(false);
  const [addEdgeFromNode, setAddEdgeFromNode] = useState<string | null>(null);
  const [addEdgeToNode, setAddEdgeToNode] = useState<string | null>(null);
  const [addEdgeMousePos, setAddEdgeMousePos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const addEdgeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  
  // editingCell と setTempValue の最新値を保持する ref
  const editingCellRef = useRef(editingCell);
  const setTempValueRef = useRef(setTempValue);
  
  // 状態更新関数への参照を保持
  const setEditingNodeIdRef = useRef(setEditingNodeId);
  const setEditingNodeValueRef = useRef(setEditingNodeValue);
  const setEditingNodeOriginalLabelRef = useRef(setEditingNodeOriginalLabel);
  const setEditingNodeStyleRef = useRef(setEditingNodeStyle);
  const setEditingEdgeIdRef = useRef(setEditingEdgeId);
  const setEditingEdgeValueRef = useRef(setEditingEdgeValue);
  const setEditingEdgeStyleRef = useRef(setEditingEdgeStyle);
  
  // エッジ追加モード用のref
  const isAddingEdgeRef = useRef(isAddingEdge);
  const addEdgeFromNodeRef = useRef(addEdgeFromNode);
  const completeAddEdgeRef = useRef<any>(null);
  const slideContentContextMenuRef = useRef<any>(null);
  const metaCognitionContextMenuRef = useRef<any>(null);
  const metaCognitionLinkAreaRef = useRef<number | null>(null);
  const hoveredSlideSelectionRef = useRef<{ slideIndex: number; lineIndices: number[] } | null>(null);
  useEffect(() => {
    hoveredSlideSelectionRef.current = hoveredSlideContentSelection || null;
  }, [hoveredSlideContentSelection]);
  // ownLabel/ownAreas: 自分の推論結果, peerLabel/peerAreas: 他者の元のmetacognition
  const edgeMetaInfoRef = useRef<Record<string, { 
    label: string; 
    areas: number[]; 
    slideIndex?: number; 
    rowIndex?: number; 
    tripleId?: string | null;
    ownLabel?: string;
    ownAreas?: number[];
    peerLabel?: string;
    peerAreas?: number[];
  }>>({});
  const edgeMetaBadgePositionsRef = useRef<Record<string, { x: number; y: number; radius: number; areas: number[]; edgeId: any; rowContext?: { slideIndex: number; rowIndex: number } | null; tripleId?: string | null }>>({});
  const [hoveredBadgeId, setHoveredBadgeId] = useState<string | null>(null);
  const hoveredBadgeIdRef = useRef<string | null>(null);
  const orphanNodesRef = useRef<Set<string>>(new Set(Array.isArray(standaloneNodes) ? standaloneNodes : []));
  const standaloneNodesSnapshotRef = useRef<string[]>(Array.isArray(standaloneNodes) ? [...standaloneNodes] : []);
  const effectiveSemanticData = useMemo(() => {
    if ((isPeerMetaCognitionMode || isViewingPeerMetaKnowledge) && peerSemanticData && Object.keys(peerSemanticData).length > 0) {
      return peerSemanticData;
    }
    return semanticData;
  }, [isPeerMetaCognitionMode, isViewingPeerMetaKnowledge, peerSemanticData, semanticData]);
  const semanticDataRef = useRef(effectiveSemanticData);
  const rebuildNetworkDataRef = useRef<() => void>(() => {});
  const getRowTripleId = useCallback((row: any, slideIndex: number, rowIndex: number) => {
    if (!row) {
      return `${slideIndex}-${rowIndex}`;
    }
    return String(row.tripleId ?? row.triple_id ?? row.id ?? `${slideIndex}-${rowIndex}`);
  }, []);
  const effectiveInferenceAttributesByTriple = useMemo(() => {
    if (isPeerInferenceResultDisplayMode && peerInferenceAttributesByTriple instanceof Map) {
      return peerInferenceAttributesByTriple;
    }
    return metaInferenceAttributesByTriple;
  }, [isPeerInferenceResultDisplayMode, peerInferenceAttributesByTriple, metaInferenceAttributesByTriple]);
  const effectiveInferenceMetaByTriple = useMemo(() => {
    if (isPeerInferenceResultDisplayMode && peerInferenceMetaByTriple instanceof Map) {
      return peerInferenceMetaByTriple;
    }
    return metaInferenceMetaByTriple;
  }, [isPeerInferenceResultDisplayMode, peerInferenceMetaByTriple, metaInferenceMetaByTriple]);
  const canPersistInferenceVisibility = Boolean(
    typeof onPersistMetaInferenceVisibility === 'function' &&
    (isPeerMetaCognitionMode || (isComparisonActivityMode && isMetaCognitionActivityMode))
  );
  const shouldApplyInferenceVisibility = Boolean(
    (isPeerMetaCognitionMode && metaInferenceAttributesByTriple instanceof Map) ||
    (isComparisonActivityMode &&
      isMetaCognitionActivityMode &&
      metaInferenceAttributesByTriple instanceof Map) ||
    (isPeerInferenceResultDisplayMode && peerInferenceAttributesByTriple instanceof Map)
  );
  const shouldUseMetaInferenceMeta = Boolean(
    (isComparisonActivityMode &&
      isMetaCognitionActivityMode &&
      metaInferenceMetaByTriple instanceof Map) ||
    (isPeerInferenceResultDisplayMode && peerInferenceMetaByTriple instanceof Map)
  );
  const canPersistMetaAssociation = Boolean(
    typeof onPersistMetaInferenceMetacognition === 'function' &&
    (isPeerMetaCognitionMode || (isComparisonActivityMode && isMetaCognitionActivityMode))
  );
  const metaInferenceAttributesRef = useRef(effectiveInferenceAttributesByTriple);
  useEffect(() => {
    metaInferenceAttributesRef.current = effectiveInferenceAttributesByTriple;
  }, [effectiveInferenceAttributesByTriple]);
  const metaInferenceMetaRef = useRef(effectiveInferenceMetaByTriple);
  useEffect(() => {
    metaInferenceMetaRef.current = effectiveInferenceMetaByTriple;
  }, [effectiveInferenceMetaByTriple]);
  const shouldApplyInferenceVisibilityRef = useRef(shouldApplyInferenceVisibility);
  useEffect(() => {
    shouldApplyInferenceVisibilityRef.current = shouldApplyInferenceVisibility;
  }, [shouldApplyInferenceVisibility]);
  const shouldUseMetaInferenceMetaRef = useRef(shouldUseMetaInferenceMeta);
  useEffect(() => {
    shouldUseMetaInferenceMetaRef.current = shouldUseMetaInferenceMeta;
  }, [shouldUseMetaInferenceMeta]);
  
  // 「比較活動」モードで自分と他者のvisibilityを比較するためのMap
  const ownVisibilityByEdgeId = useMemo(() => {
    const map = new Map<string, string>();
    if (!Array.isArray(ownTableEdges)) return map;
    ownTableEdges.forEach((edge: any) => {
      if (edge && edge.edge_id && edge.visibility) {
        map.set(edge.edge_id, normalizeVisibility(edge.visibility));
      }
    });
    return map;
  }, [ownTableEdges]);
  
  const peerVisibilityByEdgeId = useMemo(() => {
    const map = new Map<string, string>();
    if (!Array.isArray(peerTableEdges)) return map;
    peerTableEdges.forEach((edge: any) => {
      if (edge && edge.edge_id && edge.visibility) {
        map.set(edge.edge_id, normalizeVisibility(edge.visibility));
      }
    });
    return map;
  }, [peerTableEdges]);
  
  const getInferenceRangesForTriple = useCallback((tripleId: string | null | undefined) => {
    if (!tripleId) {
      return [] as Array<{ start: number; end: number }>;
    }
    const map = metaInferenceAttributesRef.current;
    if (!map || typeof map.get !== 'function') {
      console.log('[getInferenceRangesForTriple] No map available for tripleId:', tripleId);
      return [];
    }
    const attrs = map.get(tripleId);
    console.log('[getInferenceRangesForTriple] tripleId:', tripleId, 'attrs:', attrs, 'mapSize:', map.size);
    if (!attrs) {
      return [];
    }
    
    // selectedLinesがある場合は、個別の行を返す
    if (attrs.selectedLines && typeof attrs.selectedLines === 'string') {
      const lines = attrs.selectedLines.split(',')
        .map(s => parseInt(s, 10))
        .filter(n => !isNaN(n) && n > 0);
      // 各行を個別の範囲として返す
      const result = lines.map(line => ({ start: line, end: line }));
      console.log('[getInferenceRangesForTriple] Returning selectedLines ranges:', result);
      return result;
    }
    
    // 後方互換性: startLine/endLineを使用
    const start = typeof attrs.startLine === 'number' ? attrs.startLine : undefined;
    const end = typeof attrs.endLine === 'number' ? attrs.endLine : undefined;
    if (start == null || end == null) {
      return [];
    }
    const normalizedStart = Math.min(start, end);
    const normalizedEnd = Math.max(start, end);
    const result = [{ start: normalizedStart, end: normalizedEnd }];
    console.log('[getInferenceRangesForTriple] Returning startLine/endLine ranges:', result);
    return result;
  }, []);

  const emitStandaloneNodesChange = useCallback((nextSet?: Set<string>) => {
    if (typeof onStandaloneNodesChange !== 'function') {
      return;
    }
    const sourceSet = nextSet ?? orphanNodesRef.current ?? new Set();
    const nextList = Array.from(sourceSet);
    const prevList = standaloneNodesSnapshotRef.current || [];
    if (prevList.length === nextList.length && prevList.every((value, index) => value === nextList[index])) {
      return;
    }
    standaloneNodesSnapshotRef.current = nextList;
    onStandaloneNodesChange(nextList);
  }, [onStandaloneNodesChange]);

  const getContextMenuPosition = useCallback((params: any) => {
    const event = params?.event?.srcEvent as MouseEvent | PointerEvent | undefined;
    if (event && typeof event.clientX === 'number' && typeof event.clientY === 'number') {
      return { x: event.clientX, y: event.clientY };
    }

    const container = networkRef.current as HTMLElement | null;
    const rect = container?.getBoundingClientRect();

    if (params?.pointer?.DOM && rect) {
      return {
        x: rect.left + params.pointer.DOM.x,
        y: rect.top + params.pointer.DOM.y
      };
    }

    if (params?.pointer?.canvas && rect) {
      const network = networkInstanceRef.current;
      if (network && typeof network.canvasToDOM === 'function') {
        const domPos = network.canvasToDOM(params.pointer.canvas);
        return {
          x: rect.left + domPos.x,
          y: rect.top + domPos.y
        };
      }
    }

    return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  }, []);

  const drawEdgeMetaBadges = useCallback((ctx: CanvasRenderingContext2D) => {
    const network = networkInstanceRef.current;
    const edgesDS = edgesDSRef.current;
    const metaInfo = edgeMetaInfoRef.current;
    edgeMetaBadgePositionsRef.current = {};
    if (!network || !edgesDS || !metaInfo || Object.keys(metaInfo).length === 0) {
      return;
    }

    const drawCircle = (edge: any, info: { 
      label: string; 
      areas: number[];
      slideIndex?: number;
      rowIndex?: number;
      tripleId?: string | null;
      ownLabel?: string;
      ownAreas?: number[];
      peerLabel?: string;
      peerAreas?: number[];
    }) => {
      if (!edge || !info) return;
      try {
        const positions = network.getPositions([edge.from, edge.to]);
        const fromPos = positions[edge.from];
        const toPos = positions[edge.to];
        if (!fromPos || !toPos) return;
        const dx = toPos.x - fromPos.x;
        const dy = toPos.y - fromPos.y;
        const ratioAlongEdge = 0.72; // ラベルと重ならない位置
        const baseX = fromPos.x + dx * ratioAlongEdge;
        const baseY = fromPos.y + dy * ratioAlongEdge;
        const radius = 18;
        const isHovered = hoveredBadgeIdRef.current === String(edge.id);

        // 「メタ認知的推察活動」モードで「他者の発揮したメタ認知知識の表示」がオンの場合
        // または「比較活動」モードで「他者の発揮したメタ認知知識の表示」がオンの場合
        // 左に自分の推論結果、右に他者の元のメタ認知を表示
        const showDual = (
          (isPeerMetaCognitionModeRef.current || isComparisonActivityModeRef.current) &&
          isViewingPeerMetaKnowledgeRef.current &&
          info.ownLabel &&
          info.peerLabel
        );
        
        if (showDual) {
          // 左右に並べて2つ表示
          const spacing = 22; // バッジ間の間隔
          
          // 左バッジ（自分の推論結果）- 緑色
          const leftX = baseX - spacing;
          ctx.save();
          ctx.beginPath();
          ctx.fillStyle = isHovered ? 'rgba(34,197,94,1)' : 'rgba(22,163,74,0.9)';
          ctx.strokeStyle = isHovered ? '#15803d' : '#16a34a';
          ctx.lineWidth = isHovered ? 3 : 2;
          ctx.arc(leftX, baseY, radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.font = '12px "Segoe UI", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(info.ownLabel || '', leftX, baseY);
          ctx.restore();
          
          // 右バッジ（他者の元のメタ認知）- 青色
          const rightX = baseX + spacing;
          ctx.save();
          ctx.beginPath();
          ctx.fillStyle = isHovered ? 'rgba(59,130,246,1)' : 'rgba(37,99,235,0.9)';
          ctx.strokeStyle = isHovered ? '#1e40af' : '#1d4ed8';
          ctx.lineWidth = isHovered ? 3 : 2;
          ctx.arc(rightX, baseY, radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.font = '12px "Segoe UI", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(info.peerLabel || '', rightX, baseY);
          ctx.restore();
          
          // バッジ位置を記録（クリック判定用）
          const rowContext = (typeof info.slideIndex === 'number' && typeof info.rowIndex === 'number')
            ? { slideIndex: info.slideIndex, rowIndex: info.rowIndex }
            : null;
          edgeMetaBadgePositionsRef.current[String(edge.id)] = {
            x: baseX,
            y: baseY,
            radius: radius + spacing, // 拡大した範囲でヒット判定
            areas: Array.isArray(info.ownAreas) ? info.ownAreas : (Array.isArray(info.areas) ? info.areas : []),
            edgeId: edge.id,
            rowContext,
            tripleId: typeof info.tripleId === 'string' ? info.tripleId : (info.tripleId ?? null)
          };
        } else {
          // 通常表示（1つのバッジ）
          if (!info.label) return;
          ctx.save();
          ctx.beginPath();
          ctx.fillStyle = isHovered ? 'rgba(59,130,246,1)' : 'rgba(37,99,235,0.9)';
          ctx.strokeStyle = isHovered ? '#1e40af' : '#1d4ed8';
          ctx.lineWidth = isHovered ? 3 : 2;
          ctx.arc(baseX, baseY, radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.font = '12px "Segoe UI", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(info.label, baseX, baseY);
          const rowContext = (typeof info.slideIndex === 'number' && typeof info.rowIndex === 'number')
            ? { slideIndex: info.slideIndex, rowIndex: info.rowIndex }
            : null;
          edgeMetaBadgePositionsRef.current[String(edge.id)] = {
            x: baseX,
            y: baseY,
            radius,
            areas: Array.isArray(info.areas) ? info.areas : [],
            edgeId: edge.id,
            rowContext,
            tripleId: typeof info.tripleId === 'string' ? info.tripleId : (info.tripleId ?? null)
          };
          ctx.restore();
        }
      } catch (err) {
        console.warn('[NetworkVisualization] drawEdgeMetaBadges error:', err);
      }
    };

    Object.entries(metaInfo).forEach(([edgeId, info]) => {
      // info.labelがなくても、ownLabelまたはpeerLabelがあれば描画対象
      if (!info || (!info.label && !info.ownLabel && !info.peerLabel)) return;
      let edge = edgesDS.get(edgeId);
      if (!edge) {
        const numericId = Number(edgeId);
        if (!Number.isNaN(numericId)) {
          edge = edgesDS.get(numericId);
        }
      }
      if (edge) {
        drawCircle(edge, info);
      }
    });
  }, []);

  const updateEdgeMetaInfo = useCallback(() => {
    const edgesDS = edgesDSRef.current;
    if (!edgesDS) return;

    const slideData = Array.isArray(semanticData?.[currentSlideIndex]) ? semanticData[currentSlideIndex] : [];
    const metaMap: Record<string, { 
      label: string; 
      areas: number[]; 
      slideIndex?: number; 
      rowIndex?: number; 
      tripleId?: string | null;
      ownLabel?: string;
      ownAreas?: number[];
      peerLabel?: string;
      peerAreas?: number[];
    }> = {};

    slideData.forEach((row: any, rowIndex: number) => {
      if (!row) return;
      const tripleId = getRowTripleId(row, currentSlideIndex, rowIndex);
      
      // 自分の推論結果（metaInferenceMetaByTriple）を取得
      let ownMetaSource: string | null = null;
      if (shouldUseMetaInferenceMetaRef.current) {
        const map = metaInferenceMetaRef.current;
        if (map && typeof map.get === 'function') {
          const override = map.get(tripleId);
          if (override && String(override).trim() !== '') {
            ownMetaSource = String(override);
          }
        }
      }
      
      // 他者の元のmetacognitionを取得（row.metacognition）
      let peerMetaSource: string | null = null;
      if (row.metacognition && String(row.metacognition).trim() !== '') {
        peerMetaSource = String(row.metacognition);
      }
      
      // 表示に使用するメタ認知情報を決定
      let metaSource: string | null = null;
      if (isPeerMetaCognitionMode || isComparisonActivityMode) {
        // 「メタ認知的推察活動」モードまたは「比較活動」モードの場合
        if (isViewingPeerMetaKnowledge) {
          // 「他者の発揮したメタ認知知識の表示」がオンの場合
          // 両方の情報を保持し、デフォルトは自分の推論結果
          metaSource = ownMetaSource || peerMetaSource;
        } else {
          // 「他者の発揮したメタ認知知識の表示」がオフの場合
          // 自分の推論結果のみを使用
          metaSource = ownMetaSource;
        }
      } else {
        // 通常モード: row.metacognitionを使用
        metaSource = peerMetaSource;
      }
      
      if (!metaSource && !ownMetaSource && !peerMetaSource) return;
      
      const parseMetaSource = (source: string | null) => {
        if (!source) return { label: '', areas: [] as number[] };
        const metaNumbers = String(source)
          .split(',')
          .map((v: any) => parseInt(String(v).trim(), 10))
          .filter((n: number) => !Number.isNaN(n) && n > 0);
        if (metaNumbers.length === 0) return { label: '', areas: [] as number[] };
        const label = metaNumbers.map((n: number) => `例${n}`).join(',');
        const areaIndices = metaNumbers
          .map((n: number) => n - 1)
          .filter((n: number) => n >= 0);
        return { label, areas: areaIndices };
      };
      
      const mainMeta = parseMetaSource(metaSource);
      const ownMeta = parseMetaSource(ownMetaSource);
      const peerMeta = parseMetaSource(peerMetaSource);
      
      if (mainMeta.areas.length === 0 && ownMeta.areas.length === 0 && peerMeta.areas.length === 0) return;
      
      const info = {
        label: mainMeta.label || ownMeta.label || peerMeta.label,
        areas: mainMeta.areas.length > 0 ? mainMeta.areas : (ownMeta.areas.length > 0 ? ownMeta.areas : peerMeta.areas),
        slideIndex: currentSlideIndex,
        rowIndex,
        tripleId,
        ownLabel: ownMeta.label || undefined,
        ownAreas: ownMeta.areas.length > 0 ? ownMeta.areas : undefined,
        peerLabel: peerMeta.label || undefined,
        peerAreas: peerMeta.areas.length > 0 ? peerMeta.areas : undefined
      };

      if (row.id != null) {
        metaMap[row.id] = info;
      } else {
        const subjectId = resolveSubjectId(row);
        const objectId = resolveObjectId(row);
        if (!subjectId || !objectId) return;
        const matches = edgesDS.get({
          filter: (edge: any) => edge.from === subjectId && edge.to === objectId
        });
        if (Array.isArray(matches)) {
          matches.forEach((edge: any) => {
            if (edge && edge.id != null) {
              metaMap[edge.id] = info;
            }
          });
        }
      }
    });

    edgeMetaInfoRef.current = metaMap;
    const network = networkInstanceRef.current;
    if (network) {
      try { network.redraw(); } catch (e) {}
    }
  }, [semanticData, currentSlideIndex, getRowTripleId, shouldUseMetaInferenceMeta, resolveSubjectId, resolveObjectId, isPeerMetaCognitionMode, isComparisonActivityMode, isViewingPeerMetaKnowledge]);

  const getBaseNodeColor = useCallback((nodeId: string) => {
    const preferred = semanticNodeColorOverrides.current?.[nodeId];
    if (preferred && NODE_COLORS[preferred]) {
      return { color: NODE_COLORS[preferred], metaColorType: preferred };
    }
    return { color: NODE_COLORS.default, metaColorType: 'default' as const };
  }, []);

  const buildNodeFromData = useCallback((
    source: { id: string; label: string },
    override?: 'default' | 'orange',
    fallbackPositionsByLabel?: Map<string, { x: number; y: number }>,
    fallbackPositionsById?: Map<string, { x: number; y: number }>
  ) => {
    const targetType = override && NODE_COLORS[override] ? override : getBaseNodeColor(source.id).metaColorType;
    const palette = NODE_COLORS[targetType];
    // 優先順位: 1) fallbackPositionsById - 現在ネットワーク上の最新位置（ドラッグ直後）
    //          2) fallbackPositionsByLabel - 既存ノードの表示位置維持
    //          3) nodePositionsByLabel (props) - モード切替時などの復元位置
    // これにより、親のstate反映が遅れる瞬間でも「古い保存位置」への一時巻き戻りを防ぐ
    const fallbackPosition = fallbackPositionsById?.get(source.id)
      || fallbackPositionsByLabel?.get(source.label)
      || (nodePositionsByLabel && nodePositionsByLabel[source.label])
      || (nodePositionsByLabel && nodePositionsByLabel[source.id]);
    const hasPosition = fallbackPosition && typeof fallbackPosition.x === 'number' && typeof fallbackPosition.y === 'number';
    return {
      node: {
        id: source.id,
        label: source.label,
        shape: 'box',
        color: palette,
        metaColorType: targetType,
        font: {
          color: '#1f2937',
          size: 14,
          face: 'sans-serif'
        },
        widthConstraint: {
          minimum: 60,
          maximum: 200
        },
        x: fallbackPosition?.x,
        y: fallbackPosition?.y
      },
      type: targetType
    };
  }, [getBaseNodeColor, nodePositionsByLabel]);

  const rebuildNetworkData = useCallback(() => {
    const nodesDS = nodesDSRef.current;
    const edgesDS = edgesDSRef.current;
    if (!nodesDS || !edgesDS) {
      return;
    }

    try {
      const nodes: any[] = [];
      const edges: any[] = [];
      const nodeMap = new Map<string, any>();
      const nodeLabelsFromSemantics = new Set<string>();
      const fallbackPositionsByLabel = new Map<string, { x: number; y: number }>();
      const fallbackPositionsById = new Map<string, { x: number; y: number }>();
      const fallbackLabelsById = new Map<string, string>();
      const preferredLabelById = new Map<string, string>();
      const warnedNodeIdFallbacks = new Set<string>();
      try {
        const existingNodes = nodesDS.get();
        // vis-network から現在のノード位置を取得（ドラッグ後の位置を含む）
        const currentPositions = networkInstanceRef.current?.getPositions() || {};
        if (Array.isArray(existingNodes)) {
          existingNodes.forEach((node: any) => {
            const label = String(node?.label || '').trim();
            if (!label) return;
            const nodeId = node?.id != null ? String(node.id) : null;
            if (nodeId) {
              fallbackLabelsById.set(nodeId, label);
            }
            // 優先順位: currentPositions > node.x/y > undefined
            const currentPos = nodeId ? currentPositions[nodeId] : null;
            const posX = currentPos?.x ?? node.x;
            const posY = currentPos?.y ?? node.y;
            if (typeof posX === 'number' && typeof posY === 'number') {
              fallbackPositionsByLabel.set(label, { x: posX, y: posY });
              if (nodeId) {
                fallbackPositionsById.set(nodeId, { x: posX, y: posY });
              }
            }
          });
        }
      } catch (e) {
        // ignore fallback lookup errors
      }

      const registerPreferredNodeLabel = (nodeId: string, labelRaw: string) => {
        const id = String(nodeId || '').trim();
        const label = String(labelRaw || '').trim();
        if (!id || !label || label === id) return;
        const existing = preferredLabelById.get(id);
        if (!existing || existing === id) {
          preferredLabelById.set(id, label);
        }
      };

      fallbackLabelsById.forEach((label, nodeId) => {
        registerPreferredNodeLabel(nodeId, label);
      });

      Object.entries((effectiveSemanticData as any) || {}).forEach(([, slideData]: any) => {
        (Array.isArray(slideData) ? slideData : []).forEach((row: any) => {
          if (!row) return;
          const subjectId = resolveSubjectId(row);
          const objectId = resolveObjectId(row);
          registerPreferredNodeLabel(subjectId, resolveSubjectLabel(row));
          registerPreferredNodeLabel(objectId, resolveObjectLabel(row));
        });
      });

      const resolveDisplayNodeLabel = (nodeId: string, labelRaw?: string) => {
        const id = String(nodeId || '').trim();
        const directLabel = String(labelRaw || '').trim();
        if (directLabel && directLabel !== id) {
          return directLabel;
        }
        const preferred = preferredLabelById.get(id);
        if (preferred) {
          return preferred;
        }
        const fallbackLabel = fallbackLabelsById.get(id);
        if (fallbackLabel && fallbackLabel.trim()) {
          return fallbackLabel.trim();
        }
        if (directLabel) {
          return directLabel;
        }
        if ((isPeerMetaCognitionMode || isComparisonActivityMode) && id && !warnedNodeIdFallbacks.has(id)) {
          warnedNodeIdFallbacks.add(id);
          console.warn('[NetworkVisualization] Node label fallback to nodeId', {
            nodeId: id,
            isPeerMetaCognitionMode,
            isComparisonActivityMode,
            currentSlideIndex
          });
        }
        return id;
      };

      const selectedNodeIds = new Set<string>();
      try {
        if (typeof selectedSemanticRow === 'number' && selectedSemanticRow !== null) {
          let global = 0;
          for (const [sIdx, sData] of Object.entries(effectiveSemanticData as any)) {
            const arr = Array.isArray(sData) ? (sData as any[]) : [];
            for (let r = 0; r < arr.length; r++) {
              if (global === selectedSemanticRow) {
                const row = arr[r];
                const subjectId = resolveSubjectId(row);
                const objectId = resolveObjectId(row);
                if (subjectId) selectedNodeIds.add(subjectId);
                if (objectId) selectedNodeIds.add(objectId);
                break;
              }
              global++;
            }
            if (selectedNodeIds.size > 0) break;
          }
        }
      } catch (e) {
        // ignore errors when computing selected node ids
      }

      const ensureNodeExists = (nodeId: string, label: string) => {
        if (!nodeId) return;
        if (nodeMap.has(nodeId)) {
          const existingNode = nodeMap.get(nodeId);
          const nextLabel = String(label || '').trim();
          if (
            existingNode &&
            nextLabel &&
            nextLabel !== nodeId &&
            String(existingNode.label || '').trim() === nodeId
          ) {
            existingNode.label = nextLabel;
          }
          return;
        }
        const override = semanticNodeColorOverrides.current[nodeId];
        const { node, type } = buildNodeFromData({ id: nodeId, label }, override, fallbackPositionsByLabel, fallbackPositionsById);
        if (!override) {
          semanticNodeColorOverrides.current[nodeId] = type;
        }
        if (label) {
          nodeLabelsFromSemantics.add(label);
        }
        nodes.push(node);
        nodeMap.set(nodeId, node);
      };

      Object.entries((effectiveSemanticData as any) || {}).forEach(([slideIndex, slideData]: any) => {
        const numericSlideIndex = Number(slideIndex);
        slideData?.forEach((row: any, rowIdx: number) => {
          if (!row) return;
          const subjectId = resolveSubjectId(row);
          const objectId = resolveObjectId(row);
          const subjectLabel = resolveDisplayNodeLabel(subjectId, resolveSubjectLabel(row));
          const objectLabel = resolveDisplayNodeLabel(objectId, resolveObjectLabel(row));
          if (!subjectId || !objectId) return;
          const predicateLabel = row.predicate || '';

          ensureNodeExists(subjectId, subjectLabel);
          ensureNodeExists(objectId, objectLabel);

          const tripleId = getRowTripleId(row, Number.isNaN(numericSlideIndex) ? 0 : numericSlideIndex, rowIdx);
          const peerVisibility = typeof row.visibility === 'string' ? row.visibility : '';
          const baseVisibility = normalizeVisibility(peerVisibility);
          const isInferenceContext = isPeerMetaCognitionMode || (isComparisonActivityMode && isMetaCognitionActivityMode);
          // 「メタ認知的推察活動」モードでは、まず他者のvisibilityをベースとして使用する
          // その後、推論結果（inferredVisibility）があればそれで上書きする
          let effectiveVisibility = isPeerMetaCognitionMode ? baseVisibility : (isInferenceContext ? '' : baseVisibility);
          let inferredVisibility = '';
          if (effectiveInferenceAttributesByTriple instanceof Map) {
            const overrides = effectiveInferenceAttributesByTriple.get(tripleId);
            if (overrides && typeof overrides.visibility === 'string' && overrides.visibility.trim() !== '') {
              inferredVisibility = normalizeVisibility(overrides.visibility);
            }
          }
          // 推論結果がある場合は上書き
          if (shouldApplyInferenceVisibility && inferredVisibility) {
            effectiveVisibility = inferredVisibility;
          }
          const adjustedBaseVisibility = (isPeerMetaCognitionMode && !isViewingPeerMetaKnowledge)
            ? ''
            : baseVisibility;
          if (!isInferenceContext && !isPeerMetaCognitionMode) {
            effectiveVisibility = adjustedBaseVisibility;
          }
          
          // 「比較活動」モードでの顕在性比較
          // ownVisibilityByEdgeIdとpeerVisibilityByEdgeIdを使って比較
          const ownVis = ownVisibilityByEdgeId.get(tripleId) || '';
          const peerVis = peerVisibilityByEdgeId.get(tripleId) || '';
          const hasComparisonVisibilityMismatch = Boolean(
            isComparisonActivityMode &&
            isViewingPeerMetaKnowledge &&
            ownVis &&
            peerVis &&
            ownVis !== peerVis
          );
          
          let hasVisibilityMismatch = Boolean(
            (isViewingPeerMetaKnowledge || isPeerInferenceResultDisplayMode) &&
            inferredVisibility &&
            adjustedBaseVisibility &&
            inferredVisibility !== adjustedBaseVisibility
          ) || hasComparisonVisibilityMismatch;
          const metaSource = (() => {
            if (shouldUseMetaInferenceMeta) {
              const map = effectiveInferenceMetaByTriple as Map<string, string> | undefined;
              if (map && typeof map.get === 'function') {
                const override = map.get(tripleId);
                if (override && String(override).trim() !== '') {
                  return override;
                }
              }
            }
            return row.metacognition;
          })();
          let edgeColor = {
            color: '#000000',
            highlight: '#000000',
            hover: '#000000'
          };
          if (hasVisibilityMismatch) {
            edgeColor.color = '#f97316';
            edgeColor.highlight = '#ea580c';
            edgeColor.hover = '#fb923c';
          } else if (effectiveVisibility === 'explicit') {
            edgeColor.color = '#86efac';
            edgeColor.highlight = '#4ade80';
            edgeColor.hover = '#22c55e';
          } else if (effectiveVisibility === 'implicit') {
            edgeColor.color = '#7dd3fc';
            edgeColor.highlight = '#38bdf8';
            edgeColor.hover = '#0ea5e9';
          }
          let edgeHasEmphasis = effectiveVisibility === 'explicit' || effectiveVisibility === 'implicit';
          const isMetaUnused = !metaSource || String(metaSource).trim() === '';
          let shadowConfig = (() => {
            if (hasVisibilityMismatch) {
              return {
                enabled: true,
                color: '#fb923c',
                size: 18,
                x: 0,
                y: 0
              };
            }
            if (edgeHasEmphasis) {
              return {
                enabled: true,
                color: '#000000',
                size: 2,
                x: 0,
                y: 0
              };
            }
            return {
              enabled: false,
              color: '#000000',
              size: 0,
              x: 0,
              y: 0
            };
          })();
          let dashPattern = hasVisibilityMismatch ? [1, 3] : (isMetaUnused ? [5, 5] : false);
          let edgeWidth = hasVisibilityMismatch ? 6 : 2;
          let hoverWidth = hasVisibilityMismatch ? 7 : 4;
          let selectionWidth = hasVisibilityMismatch ? 7 : 4;
          let mismatchTooltip = (() => {
            if (hasComparisonVisibilityMismatch) {
              return `顕在性の差異\n自分: ${describeVisibility(ownVis)} / 他者: ${describeVisibility(peerVis)}`;
            }
            if (hasVisibilityMismatch && inferredVisibility && adjustedBaseVisibility) {
              return `顕在性の差異\n推察: ${describeVisibility(inferredVisibility)} / 他者: ${describeVisibility(adjustedBaseVisibility)}`;
            }
            return undefined;
          })();
          if (forceNeutralEdges) {
            effectiveVisibility = '';
            inferredVisibility = '';
            hasVisibilityMismatch = false;
            edgeHasEmphasis = false;
            edgeColor = {
              color: '#000000',
              highlight: '#000000',
              hover: '#000000'
            };
            shadowConfig = {
              enabled: false,
              color: '#000000',
              size: 0,
              x: 0,
              y: 0
            };
            dashPattern = false;
            edgeWidth = 2;
            hoverWidth = 4;
            selectionWidth = 4;
            mismatchTooltip = undefined;
          }
          // Generate a stable edge ID based on slide/row indices if row.id is not set
          const fallbackEdgeId = `edge_${slideIndex}_${rowIdx}`;
          const thisEdgeId = row.id != null ? row.id : fallbackEdgeId;
          const edgeConfig = {
            id: thisEdgeId,
            from: subjectId,
            to: objectId,
            label: predicateLabel,
            arrows: {
              to: {
                enabled: true,
                type: 'arrow',
                scaleFactor: 1
              }
            },
            color: edgeColor,
            shadow: shadowConfig,
            dashes: dashPattern,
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
            },
            width: edgeWidth,
            hoverWidth,
            selectionWidth,
            title: mismatchTooltip,
            melageVisibilityMismatch: hasVisibilityMismatch ? {
              base: baseVisibility,
              inferred: inferredVisibility
            } : undefined,
            // Store slide/row/triple info directly on edge for reliable lookup
            melageSlideIndex: numericSlideIndex,
            melageRowIndex: rowIdx,
            melageTripleId: tripleId
          };

          if (subjectId === objectId) {
            (edgeConfig as any).selfReferenceSize = 50;
            (edgeConfig as any).smooth = {
              enabled: true,
              type: 'curvedCW',
              roundness: 0.6
            };
          }

          edges.push(edgeConfig);
        });
      });

      const nodeIdsFromSemantics = new Set(nodeMap.keys());
      const remainingOrphans = new Set<string>();
      orphanNodesRef.current.forEach((orphanId) => {
        const orphanLabel = String(orphanId || '').trim();
        const resolvedLabel = fallbackLabelsById.get(orphanLabel) || orphanLabel;
        if (!resolvedLabel || nodeIdsFromSemantics.has(orphanId) || nodeLabelsFromSemantics.has(resolvedLabel)) {
          return;
        }
        if (!nodeMap.has(orphanId)) {
          const overrideType = (semanticNodeColorOverrides.current[orphanId] && NODE_COLORS[semanticNodeColorOverrides.current[orphanId]])
            ? semanticNodeColorOverrides.current[orphanId]
            : 'default';
          const palette = NODE_COLORS[overrideType];
          // 孤立ノードは現在ネットワーク上の位置を優先し、保存位置はフォールバックで使う
          const orphanPosition = fallbackPositionsById.get(orphanId)
            || fallbackPositionsByLabel.get(resolvedLabel)
            || (nodePositionsByLabel && nodePositionsByLabel[resolvedLabel])
            || (nodePositionsByLabel && nodePositionsByLabel[orphanId]);
          const orphanNode: any = {
            id: orphanId,
            label: resolvedLabel,
            shape: 'box',
            color: palette,
            metaColorType: overrideType,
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
          if (orphanPosition) {
            orphanNode.x = orphanPosition.x;
            orphanNode.y = orphanPosition.y;
          }
          nodes.push(orphanNode);
          nodeMap.set(orphanId, orphanNode);
          if (!semanticNodeColorOverrides.current[orphanId]) {
            semanticNodeColorOverrides.current[orphanId] = overrideType;
          }
        }
        remainingOrphans.add(orphanId);
      });
      orphanNodesRef.current = remainingOrphans;
      emitStandaloneNodesChange(remainingOrphans);

      void 0 && console.debug('[NetworkVisualization] rebuilt nodes=', nodes.length, 'edges=', edges.length);

      // 既存ノードのx/yを除外してupdateすることで、ドラッグ後の位置がリセットされるフリッカーを防止
      // vis-networkが既に正しい位置を保持しているため、既存ノードにはx/yを渡さない
      const existingNodeIds = new Set(nodesDS.getIds());
      const nodesForUpdate = nodes.map((n: any) => {
        if (existingNodeIds.has(n.id)) {
          const { x, y, ...rest } = n;
          return rest;
        }
        return n;
      });
      nodesDS.update(nodesForUpdate);
      const currentNodes = nodesDS.get();
      const desiredNodeIds = new Set(nodes.map((n: any) => n.id));
      const nodesToRemove = currentNodes
        .filter((node: any) => !desiredNodeIds.has(node.id))
        .map((node: any) => node.id);
      if (nodesToRemove.length > 0) {
        nodesDS.remove(nodesToRemove);
      }

      edgesDS.update(edges);
      const currentEdges = edgesDS.get();
      const desiredEdgeIds = new Set(edges.map((edge: any) => edge.id));
      const edgesToRemove = currentEdges
        .filter((edge: any) => !desiredEdgeIds.has(edge.id))
        .map((edge: any) => edge.id);
      if (edgesToRemove.length > 0) {
        edgesDS.remove(edgesToRemove);
      }

      updateEdgeMetaInfo();
      setIsLoading(false);
    } catch (error) {
      console.error('[NetworkVisualization] rebuildNetworkData error:', error);
    }
  }, [
    buildNodeFromData,
    effectiveSemanticData,
    selectedSemanticRow,
    updateEdgeMetaInfo,
    setIsLoading,
    emitStandaloneNodesChange,
    getRowTripleId,
    effectiveInferenceAttributesByTriple,
    shouldApplyInferenceVisibility,
    effectiveInferenceMetaByTriple,
    shouldUseMetaInferenceMeta,
    resolveSubjectId,
    resolveObjectId,
    resolveSubjectLabel,
    resolveObjectLabel,
    nodePositionsByLabel,
    ownVisibilityByEdgeId,
    peerVisibilityByEdgeId,
    isComparisonActivityMode,
    isViewingPeerMetaKnowledge
  ]);

  useEffect(() => {
    rebuildNetworkDataRef.current = rebuildNetworkData;
  }, [rebuildNetworkData]);

  useEffect(() => {
    rebuildNetworkData();
  }, [rebuildNetworkData]);

  useEffect(() => {
    const sanitized = Array.isArray(standaloneNodes)
      ? standaloneNodes.filter((value) => typeof value === 'string' && value.trim() !== '')
      : [];
    const nextSet = new Set<string>(sanitized);
    orphanNodesRef.current = nextSet;
    standaloneNodesSnapshotRef.current = sanitized.slice();
    if (typeof rebuildNetworkDataRef.current === 'function') {
      try {
        rebuildNetworkDataRef.current();
      } catch (e) {}
    }
  }, [standaloneNodes]);
  
  // ref を常に最新の値で更新
  useEffect(() => {
    editingCellRef.current = editingCell;
    setTempValueRef.current = setTempValue;
    setEditingNodeIdRef.current = setEditingNodeId;
    setEditingNodeValueRef.current = setEditingNodeValue;
    setEditingNodeOriginalLabelRef.current = setEditingNodeOriginalLabel;
    setEditingNodeStyleRef.current = setEditingNodeStyle;
    setEditingEdgeIdRef.current = setEditingEdgeId;
    setEditingEdgeValueRef.current = setEditingEdgeValue;
    setEditingEdgeStyleRef.current = setEditingEdgeStyle;
    isAddingEdgeRef.current = isAddingEdge;
    addEdgeFromNodeRef.current = addEdgeFromNode;
    slideContentContextMenuRef.current = (typeof (window as any).__melage_slideContentContextMenu_ref !== 'undefined') ? (window as any).__melage_slideContentContextMenu_ref : slideContentContextMenuRef.current;
  }, [editingCell, setTempValue, isAddingEdge, addEdgeFromNode]);

  // keep latest slideContentContextMenu in a ref for network event handlers
  useEffect(() => {
    try {
      slideContentContextMenuRef.current = slideContentContextMenu;
    } catch (e) {}
  }, [slideContentContextMenu]);
  
  // keep latest metaCognitionContextMenu in a ref for network event handlers
  useEffect(() => {
    try {
      metaCognitionContextMenuRef.current = metaCognitionContextMenu;
    } catch (e) {}
  }, [metaCognitionContextMenu]);

  // keep latest metaCognitionLinkArea in a ref for network event handlers
  useEffect(() => {
    metaCognitionLinkAreaRef.current = metaCognitionLinkArea;
  }, [metaCognitionLinkArea]);

  useEffect(() => {
    hoveredBadgeIdRef.current = hoveredBadgeId;
    const network = networkInstanceRef.current;
    if (network) {
      try { network.redraw(); } catch (e) {}
    }
  }, [hoveredBadgeId]);


  useEffect(() => {
    semanticDataRef.current = effectiveSemanticData;
  }, [effectiveSemanticData]);

  useEffect(() => {
    updateEdgeMetaInfo();
  }, [updateEdgeMetaInfo]);
  
  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    if (!networkRef.current) {
      return;
    }

    const initializeNetwork = () => {
      try {
        const nodesDataSet = new DataSet([]);
        const edgesDataSet = new DataSet([]);
        nodesDSRef.current = nodesDataSet;
        edgesDSRef.current = edgesDataSet;

        const data = {
          nodes: nodesDataSet,
          edges: edgesDataSet
        };

        const options = {
          nodes: {
            shape: 'box',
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
            enabled: false,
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
            dragView: true,
            selectConnectedEdges: false,
            zoomSpeed: 0.5 // ズーム速度を遅く
          }
        };
        
  // ネットワークを作成
  const network = new Network(networkRef.current, data, options);
  networkInstanceRef.current = network;
  emitNodePositions();
        const afterDrawingHandler = (ctx: CanvasRenderingContext2D) => {
          drawEdgeMetaBadges(ctx);
        };
        network.on('afterDrawing', afterDrawingHandler);
        
        // ズーム範囲を制限（ズームアウトしすぎを防ぐ）
        network.on('zoom', function(params) {
          const scale = network.getScale();
          if (scale < 0.1) {
            // ズームアウトしすぎた場合、0.1に制限
            network.moveTo({ scale: 0.1 });
          } else if (scale > 3) {
            // ズームインしすぎた場合、3に制限
            network.moveTo({ scale: 3 });
          }
        });

        network.on('stabilized', emitNodePositions);
        network.on('dragEnd', emitNodePositions);
        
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
          emitNodePositions();
          setIsLoading(false);
        });
        
        // ノード/エッジクリック: 編集中のフィールドにラベルをコピー、またはエッジ追加モード処理
        network.on('click', function(params) {
          try {
            if (!isAddingEdgeRef.current) {
              const pointerCanvas = params?.pointer?.canvas;
              const badgeEntries = Object.values(edgeMetaBadgePositionsRef.current || {});
              if (pointerCanvas && badgeEntries.length > 0) {
                const tolerance = 8;
                for (const badge of badgeEntries) {
                  if (!badge) continue;
                  const dx = pointerCanvas.x - badge.x;
                  const dy = pointerCanvas.y - badge.y;
                  const distance = Math.sqrt(dx * dx + dy * dy);
                  const effectiveRadius = (badge.radius ?? 18) + tolerance;
                  if (distance <= effectiveRadius && Array.isArray(badge.areas) && badge.areas.length > 0) {
                    if (typeof setHighlightedMetaAreas === 'function') {
                      setHighlightedMetaAreas(badge.areas);
                    }
                    const anchor = getContextMenuPosition(params);
                    if (typeof setMetaCognitionContextMenu === 'function') {
                      setMetaCognitionContextMenu({
                        areaIndex: badge.areas[0],
                        anchor,
                        rowContext: badge.rowContext || undefined,
                        tripleId: badge.tripleId ?? undefined
                      });
                    }
                    if (typeof setMetaCognitionLinkArea === 'function') {
                      setMetaCognitionLinkArea(null);
                    }
                    const networkInstance = networkInstanceRef.current;
                    if (networkInstance && badge.edgeId != null) {
                      try {
                        networkInstance.unselectAll();
                        networkInstance.selectEdges([badge.edgeId]);
                      } catch (e) {}
                    }
                    return;
                  }
                }
              }
            }

            // エッジがクリックされた場合、接続されているノードをハイライトし、対応する行を選択
            if (params.edges && params.edges.length > 0 && !isAddingEdgeRef.current) {
              const edgeId = params.edges[0];
              const edgesDS = edgesDSRef.current;
              const nodesDS = nodesDSRef.current;
              
              if (edgesDS && nodesDS) {
                const edge = edgesDS.get(edgeId);
                
                if (edge) {
                  // まず全てのノードの色をデフォルト（緑）にリセット
                  const allNodes = nodesDS.get();
                  allNodes.forEach((node: any) => {
                    nodesDS.update({
                      id: node.id,
                      color: {
                        background: '#86efac',
                        border: '#1f2937',
                        highlight: { background: '#22c55e', border: '#111827' }
                      }
                    });
                  });
                  
                  // クリックされたエッジに接続されているノードを黄色くハイライト
                  nodesDS.update({
                    id: edge.from,
                    color: {
                      background: '#fde68a',
                      border: '#92400e',
                      highlight: { background: '#f59e0b', border: '#92400e' }
                    }
                  });
                  
                  nodesDS.update({
                    id: edge.to,
                    color: {
                      background: '#fde68a',
                      border: '#92400e',
                      highlight: { background: '#f59e0b', border: '#92400e' }
                    }
                  });
                  
                  // 対応するセマンティック行を探して選択
                  let matchingRows: number[] = [];
                  let lineIndicesToHighlight: number[] = [];
                  const metaAreasSet = new Set<number>();
                  let globalRowCounter = 0;
                  
                  const semanticDataLatest = semanticDataRef.current || {};
                  Object.keys(semanticDataLatest).forEach((sKey) => {
                    const slideIdx = parseInt(sKey, 10);
                    const arr = Array.isArray(semanticDataLatest[slideIdx]) ? semanticDataLatest[slideIdx] : [];
                    arr.forEach((row: any, idx: number) => {
                      if (row) {
                        // edgeIdで一致、または主語・目的語で一致
                        const subjectId = resolveSubjectId(row);
                        const objectId = resolveObjectId(row);
                        if ((row.id != null && row.id === edgeId) || 
                            (subjectId && objectId && subjectId === edge.from && objectId === edge.to)) {
                          matchingRows.push(globalRowCounter);
                          const tripleIdForRow = getRowTripleId(row, slideIdx, idx);
                          const applyInferenceLines = shouldApplyInferenceVisibilityRef.current && !isViewingPeerMetaKnowledge;
                          console.log('[Edge click] tripleIdForRow:', tripleIdForRow, 'applyInferenceLines:', applyInferenceLines, 'shouldApplyInferenceVisibilityRef.current:', shouldApplyInferenceVisibilityRef.current, 'isViewingPeerMetaKnowledge:', isViewingPeerMetaKnowledge);
                          // 「メタ認知的推察活動」モードで「他者の発揮したメタ認知知識の表示」がオフの場合は、
                          // 他者のlineRangesをハイライトしない（自分の推論範囲のみを使う）
                          const isPeerModeWithoutViewingPeerKnowledge = isPeerMetaCognitionMode && !isViewingPeerMetaKnowledge;
                          const rangesToUse = applyInferenceLines
                            ? getInferenceRangesForTriple(tripleIdForRow)
                            : (isPeerModeWithoutViewingPeerKnowledge ? [] : (Array.isArray(row.lineRanges) ? row.lineRanges : []));
                          console.log('[Edge click] rangesToUse:', rangesToUse);
                          rangesToUse.forEach((range: any) => {
                            if (range && typeof range.start === 'number' && typeof range.end === 'number') {
                              const startLine = Math.min(range.start, range.end);
                              const endLine = Math.max(range.start, range.end);
                              for (let i = startLine; i <= endLine; i++) {
                                lineIndicesToHighlight.push(i - 1);
                              }
                            }
                          });
                          // metacognitionフィールドからMetaCognitionPanel領域をハイライト
                          const resolvedMeta = (() => {
                            if (shouldUseMetaInferenceMetaRef.current) {
                              const map = metaInferenceMetaRef.current;
                              if (map && typeof map.get === 'function') {
                                const override = map.get(tripleIdForRow);
                                if (override && String(override).trim() !== '') {
                                  return String(override);
                                }
                              }
                            }
                            // 「メタ認知的推察活動」モードで「他者の発揮したメタ認知知識の表示」がオフの場合は、
                            // 他者のmetacognitionを表示しない
                            if (isPeerMetaCognitionMode && !isViewingPeerMetaKnowledge) {
                              return null;
                            }
                            return row?.metacognition;
                          })();
                          if (resolvedMeta) {
                            String(resolvedMeta)
                              .split(',')
                              .map((v: any) => parseInt(v, 10))
                              .filter((n: number) => !isNaN(n) && n > 0)
                              .forEach((n: number) => metaAreasSet.add(n - 1));
                          }
                        }
                      }
                      globalRowCounter++;
                    });
                  });
                  
                  if (matchingRows.length > 0 && typeof setHighlightedSemanticRows === 'function') {
                    setHighlightedSemanticRows(matchingRows);
                  }
                  
                  // 「選択」チェックボックスをオンにする
                  if (matchingRows.length > 0 && typeof setSelectedSemanticRows === 'function') {
                    setSelectedSemanticRows(matchingRows);
                  }
                  
                  // slide-content内の行を黄色くハイライト
                  if (lineIndicesToHighlight.length > 0 && typeof setSemanticHighlightedLines === 'function') {
                    setSemanticHighlightedLines(lineIndicesToHighlight);
                  }

                  if (typeof setHighlightedMetaAreas === 'function') {
                    setHighlightedMetaAreas(Array.from(metaAreasSet));
                  }
                  
                  // 編集モード中でなければここでリターン
                  if (!editingCellRef.current) {
                    return;
                  }
                }
              }
            }
            
            // ノードがクリックされた場合、エッジハイライトをクリア
            if (params.nodes && params.nodes.length > 0 && !isAddingEdgeRef.current) {
              const nodesDS = nodesDSRef.current;
              if (nodesDS) {
                // 全てのノードの色をデフォルト（緑）にリセット
                const allNodes = nodesDS.get();
                allNodes.forEach((node: any) => {
                  nodesDS.update({
                    id: node.id,
                    color: {
                      background: '#86efac',
                      border: '#1f2937',
                      highlight: { background: '#22c55e', border: '#111827' }
                    }
                  });
                });
              }
              
              if (typeof setHighlightedSemanticRows === 'function') {
                setHighlightedSemanticRows([]);
              }
              if (typeof setSemanticHighlightedLines === 'function') {
                setSemanticHighlightedLines([]);
              }
              if (typeof setSelectedSemanticRows === 'function') {
                setSelectedSemanticRows([]);
              }
              if (typeof setHighlightedMetaAreas === 'function') {
                setHighlightedMetaAreas([]);
              }
            }
            
            // 空白部分（エッジでもノードでもない場所）がクリックされた場合、全てクリア
            if (!params.edges?.length && !params.nodes?.length && !isAddingEdgeRef.current) {
              const nodesDS = nodesDSRef.current;
              if (nodesDS) {
                // 全てのノードの色をデフォルト（緑）にリセット
                const allNodes = nodesDS.get();
                allNodes.forEach((node: any) => {
                  nodesDS.update({
                    id: node.id,
                    color: {
                      background: '#86efac',
                      border: '#1f2937',
                      highlight: { background: '#22c55e', border: '#111827' }
                    }
                  });
                });
              }
              
              if (typeof setHighlightedSemanticRows === 'function') {
                setHighlightedSemanticRows([]);
              }
              if (typeof setSemanticHighlightedLines === 'function') {
                setSemanticHighlightedLines([]);
              }
              if (typeof setSelectedSemanticRows === 'function') {
                setSelectedSemanticRows([]);
              }
            }
            
            // エッジ追加モード中の処理
            if (isAddingEdgeRef.current) {
              if (params.nodes && params.nodes.length > 0) {
                const nodeId = params.nodes[0];
                const currentFromNode = addEdgeFromNodeRef.current;
                if (!currentFromNode) {
                  // 始点ノードを設定
                  setAddEdgeFromNode(nodeId);
                  // クリック位置をマウス位置として初期化
                  if (params.pointer && params.pointer.DOM) {
                    setAddEdgeMousePos({ x: params.pointer.DOM.x, y: params.pointer.DOM.y });
                  }
                } else if (currentFromNode !== nodeId) {
                  // 終点ノードを設定してエッジを作成
                  if (completeAddEdgeRef.current) {
                    completeAddEdgeRef.current(currentFromNode, nodeId);
                  }
                }
              }
              return;
            }
            
            const currentEditingCell = editingCellRef.current;
            const currentSetTempValue = setTempValueRef.current;
            
            if (!currentEditingCell || !currentSetTempValue) {
              return;
            }
            
            const field = currentEditingCell.field;
            
            // 述語フィールド編集中の場合
            if (field === 'predicate') {
              // まずエッジがクリックされたかチェック
              if (params.edges && params.edges.length > 0) {
                const edgeId = params.edges[0];
                const edgesDS = edgesDSRef.current;
                if (edgesDS) {
                  const edge = edgesDS.get(edgeId);
                  if (edge && edge.label) {
                    currentSetTempValue(edge.label);
                    return;
                  }
                }
              }
              // エッジがクリックされていない場合、ノードに接続されているエッジを取得
              if (params.nodes && params.nodes.length > 0) {
                const edgesDS = edgesDSRef.current;
                if (edgesDS) {
                  const allEdges = edgesDS.get();
                  // クリックされたノードに接続されているエッジを探す
                  const connectedEdge = allEdges.find((edge: any) => 
                    edge.from === params.nodes[0] || edge.to === params.nodes[0]
                  );
                  if (connectedEdge && connectedEdge.label) {
                    currentSetTempValue(connectedEdge.label);
                    return;
                  }
                }
              }
            }
            // 主語/目的語フィールド編集中の場合
            else if (field === 'subject' || field === 'object') {
              if (params.nodes && params.nodes.length > 0) {
                const nodeId = params.nodes[0];
                const nodesDS = nodesDSRef.current;
                if (!nodesDS) {
                  return;
                }
                const node = nodesDS.get(nodeId);
                if (node && node.label) {
                  currentSetTempValue(node.label);
                }
              }
            }
          } catch (e) {
            // エラーを無視
          }
        });

        // ダブルクリック: ノードまたはエッジのラベル編集を開始
        network.on('doubleClick', function(params) {
          // エッジ追加モード中はダブルクリック編集を無効化
          if (isAddingEdgeRef.current) return;
          
          try {
            // ノードが優先：ノードがクリックされた場合は、ノードラベルを編集
            // 比較モード中またはreadOnlyモード中は編集操作を受け付けない
            if (isComparisonActivityMode || readOnlyRef.current) {
              return;
            }
            if (params.nodes && params.nodes.length > 0) {
              const nodeId = params.nodes[0];
              const nodesDS = nodesDSRef.current;
              if (!nodesDS) return;
              const node = nodesDS.get(nodeId);
              const label = (node && node.label) ? node.label : String(nodeId);

              // get node position and convert to DOM coordinates
              let left = 0, top = 0;
              try {
                const positions = network.getPositions([nodeId]);
                const pos = positions[nodeId];
                const dom = network.canvasToDOM(pos);
                left = dom.x;
                top = dom.y;
              } catch (e) {
                // fallback to pointer
                left = params.pointer && params.pointer.DOM ? (params.pointer.DOM.x || 0) : 0;
                top = params.pointer && params.pointer.DOM ? (params.pointer.DOM.y || 0) : 0;
              }

              setEditingNodeIdRef.current(nodeId);
              setEditingNodeValueRef.current(label);
              setEditingNodeOriginalLabelRef.current(label); // 元のラベルを保存
              // adjust so input is centered-ish
              setEditingNodeStyleRef.current({ left: left - 60, top: top - 12 });
              return;
            }

            // エッジのみがクリックされた場合は、エッジラベルを編集
            if (params.edges && params.edges.length > 0) {
              const edgeId = params.edges[0];
              const edgesDS = edgesDSRef.current;
              if (edgesDS) {
                const edge = edgesDS.get(edgeId);
                const label = (edge && edge.label) ? edge.label : '';
                const left = params.pointer && params.pointer.DOM ? (params.pointer.DOM.x || 0) : 0;
                const top = params.pointer && params.pointer.DOM ? (params.pointer.DOM.y || 0) : 0;
                // 編集不可モードのときはラベル編集を開始しない
                if (isComparisonActivityMode || readOnlyRef.current) return;
                setEditingEdgeIdRef.current(edgeId);
                setEditingEdgeValueRef.current(label);
                setEditingEdgeStyleRef.current({ left: left - 60, top: top - 12 });
                return;
              }
            }
          } catch (e) {
            console.error('[NetworkVisualization] doubleClick error:', e);
          }
        });
        
        // 右クリック（コンテキストメニュー）処理：slide-contentのハイライト範囲とエッジを対応付け
        // ヘルパー関数：点と線分の距離を計算
        const distanceToLineSegment = (px: number, py: number, x1: number, y1: number, x2: number, y2: number): number => {
          const dx = x2 - x1;
          const dy = y2 - y1;
          const lengthSquared = dx * dx + dy * dy;
          
          if (lengthSquared === 0) {
            // 線分が点の場合
            return Math.sqrt((px - x1) * (px - x1) + (py - y1) * (py - y1));
          }
          
          // 線分上の最近点のパラメータ t を計算（0 <= t <= 1）
          let t = ((px - x1) * dx + (py - y1) * dy) / lengthSquared;
          t = Math.max(0, Math.min(1, t));
          
          // 最近点の座標
          const nearestX = x1 + t * dx;
          const nearestY = y1 + t * dy;
          
          // 点と最近点の距離
          return Math.sqrt((px - nearestX) * (px - nearestX) + (py - nearestY) * (py - nearestY));
        };
        
        const locateEdgeContext = (params: any) => {
          const edgesDS = edgesDSRef.current;
          if (!edgesDS) return null;
          const network = networkInstanceRef.current;
          let edgeId: any = null;

          if (params?.edges && params.edges.length > 0) {
            edgeId = params.edges[0];
          } else if (params?.edge || params?.edgeId) {
            edgeId = params.edge || params.edgeId;
          } else if (params?.nodes && params.nodes.length > 0) {
            const nodeId = params.nodes[0];
            const allEdges = edgesDS.get();
            const connectedEdges = allEdges.filter((e: any) => e.from === nodeId || e.to === nodeId);

            if (connectedEdges.length === 1) {
              edgeId = connectedEdges[0].id;
            } else if (connectedEdges.length > 1) {
              alert(`このノードには${connectedEdges.length}つのエッジが接続されています。エッジの線を直接右クリックしてください。\n\n接続エッジ:\n${connectedEdges.map((e: any) => `・${e.label || '(ラベルなし)'} (${e.from} → ${e.to})`).join('\n')}`);
              return null;
            }
          } else if (params?.pointer && params.pointer.canvas && network) {
            const clickPos = params.pointer.canvas;
            const allEdges = edgesDS.get();
            if (allEdges.length === 0) {
              return null;
            }

            let nearestEdge: any = null;
            let minDistance = Infinity;
            const MAX_DISTANCE = 50;

            allEdges.forEach((edge: any) => {
              try {
                const fromPos = network.getPosition(edge.from);
                const toPos = network.getPosition(edge.to);

                if (!fromPos || !toPos) return;

                const distance = distanceToLineSegment(
                  clickPos.x, clickPos.y,
                  fromPos.x, fromPos.y,
                  toPos.x, toPos.y
                );

                if (distance < minDistance && distance <= MAX_DISTANCE) {
                  minDistance = distance;
                  nearestEdge = edge;
                }
              } catch (e) {
                console.warn('[NetworkVisualization] Error calculating edge distance:', e);
              }
            });

            if (nearestEdge) {
              edgeId = nearestEdge.id;
            }
          }

          if (!edgeId) {
            return null;
          }

          let edge = edgesDS.get(edgeId);
          if (!edge) {
            const numericId = Number(edgeId);
            if (!Number.isNaN(numericId)) {
              edge = edgesDS.get(numericId);
            }
          }
          if (!edge) return null;

          // Debug: Log edge properties to verify melageSlideIndex/melageRowIndex are present
          void 0 && console.debug('[locateEdgeContext] edge=', edgeId, 'melageSlideIndex=', edge.melageSlideIndex, 'melageRowIndex=', edge.melageRowIndex, 'melageTripleId=', edge.melageTripleId);

          // First, check if edge has embedded slide/row info (most reliable)
          if (typeof edge.melageSlideIndex === 'number' && typeof edge.melageRowIndex === 'number') {
            const semanticDataLatest = semanticDataRef.current || {};
            const slideRows = semanticDataLatest[edge.melageSlideIndex];
            const resolvedRow = Array.isArray(slideRows) ? slideRows[edge.melageRowIndex] : null;
            return {
              edgeId,
              edge,
              slideIndex: edge.melageSlideIndex,
              rowIndex: edge.melageRowIndex,
              row: resolvedRow,
              tripleId: edge.melageTripleId ?? null
            };
          }

          let foundSlideIdx: number | null = null;
          let foundLocalIdx: number | null = null;
          const semanticDataLatest = semanticDataRef.current || {};
          
          // Check if edgeId follows the fallback format (edge_slideIdx_rowIdx)
          const fallbackMatch = typeof edgeId === 'string' && edgeId.match(/^edge_(\d+)_(\d+)$/);
          if (fallbackMatch) {
            const parsedSlideIdx = parseInt(fallbackMatch[1], 10);
            const parsedRowIdx = parseInt(fallbackMatch[2], 10);
            if (!Number.isNaN(parsedSlideIdx) && !Number.isNaN(parsedRowIdx)) {
              const slideRows = semanticDataLatest[parsedSlideIdx];
              if (Array.isArray(slideRows) && slideRows[parsedRowIdx]) {
                foundSlideIdx = parsedSlideIdx;
                foundLocalIdx = parsedRowIdx;
              }
            }
          }
          
          // First pass: exact ID match (if not already found via fallback pattern)
          if (foundSlideIdx === null) {
            Object.keys(semanticDataLatest).forEach((sKey) => {
              if (foundSlideIdx !== null) return;
              const slideIdx = parseInt(sKey, 10);
              const arr = Array.isArray(semanticDataLatest[slideIdx]) ? semanticDataLatest[slideIdx] : [];
              arr.forEach((row: any, idx: number) => {
                if (foundSlideIdx !== null) return;
                if (!row) return;
                if (row.id != null && row.id === edgeId) {
                  foundSlideIdx = slideIdx;
                  foundLocalIdx = idx;
                }
              });
            });
          }
          
          // Second pass: match by subject/object/predicate if ID match failed
          if (foundSlideIdx === null) {
            Object.keys(semanticDataLatest).forEach((sKey) => {
              if (foundSlideIdx !== null) return;
              const slideIdx = parseInt(sKey, 10);
              const arr = Array.isArray(semanticDataLatest[slideIdx]) ? semanticDataLatest[slideIdx] : [];
              arr.forEach((row: any, idx: number) => {
                if (foundSlideIdx !== null) return;
                if (!row) return;
                const subjectId = resolveSubjectId(row);
                const objectId = resolveObjectId(row);
                if (subjectId && objectId && subjectId === edge.from && objectId === edge.to && row.predicate === edge.label) {
                  foundSlideIdx = slideIdx;
                  foundLocalIdx = idx;
                }
              });
            });
          }
          
          // Third pass: match by subject/object only if predicate match also failed
          if (foundSlideIdx === null) {
            Object.keys(semanticDataLatest).forEach((sKey) => {
              if (foundSlideIdx !== null) return;
              const slideIdx = parseInt(sKey, 10);
              const arr = Array.isArray(semanticDataLatest[slideIdx]) ? semanticDataLatest[slideIdx] : [];
              arr.forEach((row: any, idx: number) => {
                if (foundSlideIdx !== null) return;
                if (!row) return;
                const subjectId = resolveSubjectId(row);
                const objectId = resolveObjectId(row);
                if (subjectId && objectId && subjectId === edge.from && objectId === edge.to) {
                  foundSlideIdx = slideIdx;
                  foundLocalIdx = idx;
                }
              });
            });
          }

          let resolvedRow = (foundSlideIdx != null && foundLocalIdx != null && Array.isArray(semanticDataLatest?.[foundSlideIdx]))
            ? semanticDataLatest[foundSlideIdx][foundLocalIdx]
            : null;
          const tripleId = (resolvedRow && typeof foundSlideIdx === 'number' && typeof foundLocalIdx === 'number')
            ? getRowTripleId(resolvedRow, foundSlideIdx, foundLocalIdx)
            : null;
          if (shouldApplyInferenceVisibilityRef.current) {
            const inferenceRanges = getInferenceRangesForTriple(tripleId);
            if (resolvedRow) {
              resolvedRow = { ...resolvedRow, lineRanges: inferenceRanges };
            } else if (inferenceRanges.length > 0) {
              resolvedRow = { lineRanges: inferenceRanges };
            }
          }

          return {
            edgeId,
            edge,
            slideIndex: foundSlideIdx,
            rowIndex: foundLocalIdx,
            row: resolvedRow,
            tripleId
          };
        };
        
        const handleNetworkContext = function(params: any) {
          // ブラウザのコンテキストメニューを抑制
          if (params && params.event) {
            params.event.preventDefault();
            params.event.stopPropagation();
          }
          
          const rawSlideSelection = slideContentContextMenuRef.current;
          const hoveredSelection = hoveredSlideSelectionRef.current;
          const fallbackScc = !rawSlideSelection && hoveredSelection && Array.isArray(hoveredSelection.lineIndices) && hoveredSelection.lineIndices.length > 0
            ? {
                globalLineIndices: hoveredSelection.lineIndices,
                lineSelectionSlideIndex: hoveredSelection.slideIndex
              }
            : null;
          const scc = rawSlideSelection || fallbackScc;
          const pendingMetaLinkIndex = metaCognitionLinkAreaRef.current;
          const isMetaLinkMode = typeof pendingMetaLinkIndex === 'number';
          const menuPos = getContextMenuPosition(params);
          const network = networkInstanceRef.current;

          const resolveNodeId = () => {
            try {
              if (network) {
                if (params?.pointer?.DOM) {
                  const domPos = params.pointer.DOM;
                  const nodeFromDom = network.getNodeAt(domPos);
                  if (nodeFromDom) return nodeFromDom;
                }
                if (params?.pointer?.canvas) {
                  const domPos = network.canvasToDOM(params.pointer.canvas);
                  if (domPos) {
                    const nodeFromCanvas = network.getNodeAt(domPos);
                    if (nodeFromCanvas) return nodeFromCanvas;
                  }
                }
              }
            } catch (e) {
              console.warn('[NetworkVisualization] resolveNodeId error:', e);
            }
            if (params?.nodes && params.nodes.length > 0) {
              return params.nodes[0];
            }
            return null;
          };
          let clickedNodeId = resolveNodeId();
          const nodesDS = nodesDSRef.current;
          if (clickedNodeId && nodesDS && !nodesDS.get(clickedNodeId)) {
            clickedNodeId = null;
          }
          // ノードがクリックされた場合はエッジ検出をスキップ（ノード優先）
          const edgeContextInfo = clickedNodeId ? null : locateEdgeContext(params);
          
          // 右クリック時はエッジ追加モードをキャンセル
          if (isAddingEdgeRef.current) {
            isAddingEdgeRef.current = false;
            setIsAddingEdge(false);
            setAddEdgeFromNode(null);
            addEdgeFromNodeRef.current = null;
            setAddEdgeToNode(null);
          }
          
          // 右クリックされたノードを左クリック同様に選択＋ハイライト状態を同期
          if (clickedNodeId && network) {
            // 前の選択状態を確実に解除
            try { 
              network.unselectAll(); 
              network.setSelection({ nodes: [], edges: [] });
            } catch (e) {}
            try { network.selectNodes([clickedNodeId]); } catch (e) {}
            if (nodesDS && !isAddingEdgeRef.current) {
              const allNodes = nodesDS.get();
              allNodes.forEach((node: any) => {
                nodesDS.update({
                  id: node.id,
                  color: {
                    background: '#86efac',
                    border: '#1f2937',
                    highlight: { background: '#22c55e', border: '#111827' }
                  }
                });
              });
              if (typeof setHighlightedSemanticRows === 'function') {
                setHighlightedSemanticRows([]);
              }
              if (typeof setSemanticHighlightedLines === 'function') {
                setSemanticHighlightedLines([]);
              }
              if (typeof setSelectedSemanticRows === 'function') {
                setSelectedSemanticRows([]);
              }
              if (typeof setHighlightedMetaAreas === 'function') {
                setHighlightedMetaAreas([]);
              }
            }
          }
          if (!clickedNodeId && edgeContextInfo && network) {
            // 前のエッジの選択状態を確実に解除してから新しいエッジを選択
            try { 
              network.unselectAll(); 
              // 選択状態を確実にクリアするため、setSelectionも使用
              network.setSelection({ nodes: [], edges: [] });
            } catch (e) {}
            try { network.selectEdges([edgeContextInfo.edgeId]); } catch (e) {}
          }
          
          // slide-content または MetaCognitionPanel が選択されている場合は対応付けモード
          if (scc || isMetaLinkMode) {
            // 対応付けモードの処理は後続で実行
          } else {
            // 通常モード：ノードまたはエッジのコンテキストメニューを表示（ノード優先）
            if (clickedNodeId) {
              setEdgeContextMenu(null);
              setNodeContextMenu({ x: menuPos.x, y: menuPos.y, nodeId: clickedNodeId });
            } else if (edgeContextInfo) {
              setNodeContextMenu(null);
              setEdgeContextMenu({
                x: menuPos.x,
                y: menuPos.y,
                edgeId: edgeContextInfo.edgeId,
                slideIndex: edgeContextInfo.slideIndex ?? null,
                rowIndex: edgeContextInfo.rowIndex ?? null,
                lineRanges: Array.isArray(edgeContextInfo.row?.lineRanges) && edgeContextInfo.row.lineRanges.length > 0
                  ? edgeContextInfo.row.lineRanges
                  : undefined,
                hasAssociation: Array.isArray(edgeContextInfo.row?.lineRanges) && edgeContextInfo.row.lineRanges.length > 0,
                tripleId: edgeContextInfo.tripleId ?? null
              });
            } else {
              setNodeContextMenu(null);
              setEdgeContextMenu(null);
              const nodesDS = nodesDSRef.current;
              if (nodesDS) {
                const allNodes = nodesDS.get();
                allNodes.forEach((node: any) => {
                  nodesDS.update({
                    id: node.id,
                    color: {
                      background: '#86efac',
                      border: '#1f2937',
                      highlight: { background: '#22c55e', border: '#111827' }
                    }
                  });
                });
              }
              if (typeof setHighlightedSemanticRows === 'function') {
                setHighlightedSemanticRows([]);
              }
              if (typeof setSemanticHighlightedLines === 'function') {
                setSemanticHighlightedLines([]);
              }
              if (typeof setSelectedSemanticRows === 'function') {
                setSelectedSemanticRows([]);
              }
              if (typeof setHighlightedMetaAreas === 'function') {
                setHighlightedMetaAreas([]);
              }
              try { if (typeof setSlideContentContextMenu === 'function') setSlideContentContextMenu(null); } catch (e) {}
              try { if (typeof setMetaCognitionContextMenu === 'function') setMetaCognitionContextMenu(null); } catch (e) {}
              try { if (typeof setMetaCognitionLinkArea === 'function') setMetaCognitionLinkArea(null); } catch (e) {}
              try { if (typeof clearSavedSelection === 'function') clearSavedSelection(); } catch (e) {}
              const networkInstance = networkInstanceRef.current;
              if (networkInstance) {
                try { networkInstance.unselectAll(); } catch (e) {}
              }
            }
            return;
          }
          
          // slide-contentの対応付け処理
          if (scc) {
            try {
              if (!edgeContextInfo || edgeContextInfo.slideIndex == null || edgeContextInfo.rowIndex == null) {
                return;
              }

              const lineRangesToAdd: Array<{ start: number; end: number }> = [];
              if (Array.isArray(scc.globalLineIndices) && scc.globalLineIndices.length > 0) {
                const minLine = Math.min(...scc.globalLineIndices);
                const maxLine = Math.max(...scc.globalLineIndices);
                lineRangesToAdd.push({ start: minLine, end: maxLine });
              } else if (scc.globalLineIdx !== undefined) {
                lineRangesToAdd.push({ start: scc.globalLineIdx, end: scc.globalLineIdx });
              }

              setNodeContextMenu(null);
              setEdgeContextMenu({
                x: menuPos.x,
                y: menuPos.y,
                slideIndex: edgeContextInfo.slideIndex,
                rowIndex: edgeContextInfo.rowIndex,
                lineRanges: lineRangesToAdd,
                edgeId: edgeContextInfo.edgeId,
                hasAssociation: Array.isArray(edgeContextInfo.row?.lineRanges) && edgeContextInfo.row.lineRanges.length > 0,
                tripleId: edgeContextInfo.tripleId ?? null,
                lineSelectionSlideIndex: typeof scc.lineSelectionSlideIndex === 'number'
                  ? scc.lineSelectionSlideIndex
                  : (typeof edgeContextInfo.slideIndex === 'number' ? edgeContextInfo.slideIndex : null)
              });
              if (!rawSlideSelection && fallbackScc && typeof clearHoveredSlideContentSelection === 'function') {
                clearHoveredSlideContentSelection();
              }
              return; // wait for explicit/implicit selection via context menu

            } catch (err) {
              console.error('[NetworkVisualization] handleNetworkContext slide-content error:', err);
            }
          }
          
          // MetaCognitionPanel area to edge metacognition assignment
          if (isMetaLinkMode) {
            try {
              const edgesDS = edgesDSRef.current;
              const nodesDS = nodesDSRef.current;
              if (!edgesDS || !nodesDS) {
                return;
              }

              let edgeId: any = null;
              
              if (params && params.edges && params.edges.length > 0) {
                edgeId = params.edges[0];
              } else if (params && (params.edge || params.edgeId)) {
                edgeId = params.edge || params.edgeId;
              } else if (params && params.nodes && params.nodes.length > 0) {
                const nodeId = params.nodes[0];
                const allEdges = edgesDS.get();
                const connectedEdges = allEdges.filter((e: any) => e.from === nodeId || e.to === nodeId);
                
                if (connectedEdges.length === 1) {
                  edgeId = connectedEdges[0].id;
                } else if (connectedEdges.length > 1) {
                  alert(`このノードには${connectedEdges.length}つのエッジが接続されています。エッジの線を直接右クリックしてください。\n\n接続エッジ:\n${connectedEdges.map((e: any) => `・${e.label || '(ラベルなし)'} (${e.from} → ${e.to})`).join('\n')}`);
                  return;
                }
              } else if (params && params.pointer && params.pointer.canvas) {
                const clickPos = params.pointer.canvas;
                const network = networkInstanceRef.current;
                if (!network) return;
                
                const allEdges = edgesDS.get();
                if (allEdges.length === 0) {
                  return;
                }
                
                // 各エッジについて、クリック位置との距離を計算
                let nearestEdge: any = null;
                let minDistance = Infinity;
                const MAX_DISTANCE = 50; // 最大50ピクセル以内のエッジのみ選択
                
                allEdges.forEach((edge: any) => {
                  try {
                    const fromPos = network.getPosition(edge.from);
                    const toPos = network.getPosition(edge.to);
                    
                    if (!fromPos || !toPos) return;
                    
                    // 線分とクリック位置の距離を計算
                    const distance = distanceToLineSegment(
                      clickPos.x, clickPos.y,
                      fromPos.x, fromPos.y,
                      toPos.x, toPos.y
                    );
                    
                    if (distance < minDistance && distance <= MAX_DISTANCE) {
                      minDistance = distance;
                      nearestEdge = edge;
                    }
                  } catch (e) {
                    console.warn('[NetworkVisualization] Error calculating edge distance:', e);
                  }
                });
                
                if (nearestEdge) {
                  edgeId = nearestEdge.id;
                }
              }
              
              if (!edgeId) {
                return;
              }

              const edge = edgesDS.get(edgeId);
              if (!edge) {
                return;
              }

              // Find matching semantic row: prefer row.id === edgeId, otherwise match by from/to
              let foundSlideIdx: number | null = null;
              let foundLocalIdx: number | null = null;
              const semanticDataLatest = semanticDataRef.current || {};
              Object.keys(semanticDataLatest || {}).forEach((sKey) => {
                const slideIdx = parseInt(sKey, 10);
                const arr = Array.isArray(semanticDataLatest[slideIdx]) ? semanticDataLatest[slideIdx] : [];
                arr.forEach((row: any, idx: number) => {
                  if (foundSlideIdx !== null) return;
                  if (!row) return;
                  if (row.id != null && row.id === edgeId) {
                    foundSlideIdx = slideIdx;
                    foundLocalIdx = idx;
                  } else {
                    const subjectId = resolveSubjectId(row);
                    const objectId = resolveObjectId(row);
                    if (subjectId && objectId && subjectId === edge.from && objectId === edge.to) {
                      foundSlideIdx = slideIdx;
                      foundLocalIdx = idx;
                    }
                  }
                });
              });

              if (foundSlideIdx == null || foundLocalIdx == null) {
                return;
              }

              const slideRowsForTriple =
                typeof foundSlideIdx === 'number' && Array.isArray(semanticDataRef.current?.[foundSlideIdx])
                  ? (semanticDataRef.current?.[foundSlideIdx] as any[])
                  : undefined;
              const tripleIdForRow =
                typeof foundSlideIdx === 'number' &&
                typeof foundLocalIdx === 'number' &&
                Array.isArray(slideRowsForTriple) &&
                slideRowsForTriple[foundLocalIdx]
                  ? getRowTripleId(slideRowsForTriple[foundLocalIdx], foundSlideIdx, foundLocalIdx)
                  : null;
              setNodeContextMenu(null);
              applyMetaLinkToEdge(foundSlideIdx, foundLocalIdx, pendingMetaLinkIndex, tripleIdForRow);

              const networkInstance = networkInstanceRef.current;
              if (networkInstance && edgeId != null) {
                try {
                  networkInstance.unselectAll();
                  networkInstance.selectEdges([edgeId]);
                } catch (e) {}
              }

              return;

            } catch (err) {
              console.error('[NetworkVisualization] handleNetworkContext metacognition error:', err);
            }
          }
        };

        // Register context handlers
        network.on('oncontext', handleNetworkContext);
        
        // ウィンドウリサイズ時の再描画
        const handleResize = () => {
          network.fit();
        };
        window.addEventListener('resize', handleResize);
        
        // クリーンアップ
        rebuildNetworkDataRef.current();

        return () => {
          window.removeEventListener('resize', handleResize);
          if (network) {
            try { network.off('afterDrawing', afterDrawingHandler); } catch (e) {}
            try { network.off('stabilized', emitNodePositions); } catch (e) {}
            try { network.off('dragEnd', emitNodePositions); } catch (e) {}
            try { network.off('oncontext', handleNetworkContext); } catch (e) {}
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

    let cleanupFn: null | (() => void) = null;
    try {
      cleanupFn = initializeNetwork();
    } catch (err) {
      console.error('[NetworkVisualization] vis.js init error:', err);
      setNetworkError(true);
      setIsLoading(false);
    }

    return () => {
      if (typeof cleanupFn === 'function') {
        try { cleanupFn(); } catch (e) {}
      }
    };
    
  }, [drawEdgeMetaBadges, getContextMenuPosition, emitNodePositions]);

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
                        const subjectId = resolveSubjectId(row);
                        const objectId = resolveObjectId(row);
                        if (subjectId) selectedNodeIds.add(subjectId);
                        if (objectId) selectedNodeIds.add(objectId);
              break;
            }
            global++;
          }
          if (selectedNodeIds.size > 0) break;
        }
      }

      // prepare updates for all nodes
      const allNodes = nodesDS.get();
      const updates = allNodes.map((n: any) => {
        const id = n.id;
        if (selectedNodeIds.has(id)) {
          return { id, color: NODE_COLORS.selected };
        }
        const baseType = n?.metaColorType === 'orange' ? 'orange' : 'default';
        semanticNodeColorOverrides.current[id] = baseType;
        return { id, color: NODE_COLORS[baseType], metaColorType: baseType };
      });
      nodesDS.update(updates);
    } catch (e) {
      // ignore
    }
  }, [selectedSemanticRow, semanticData, resolveSubjectId, resolveObjectId]);

  const commitNodeEdit = useCallback(() => {
    if (!editingNodeId) return;
    if (isComparisonActivityMode) {
      setEditingNodeId(null);
      setEditingNodeValue('');
      setEditingNodeOriginalLabel('');
      return;
    }
    const newLabel = (editingNodeValue || '').trim();
    const oldLabel = editingNodeOriginalLabel; // 元のラベルを使用
    const oldId = editingNodeId;
    try {
      // update node label in-place for immediate feedback
      const nodesDS = nodesDSRef.current;
      if (nodesDS) {
        try {
          nodesDS.update({ id: oldId, label: newLabel });
        } catch (e) {
          // ignore
        }
      }
      // notify parent to update semantic data (this will cause a full rebuild)
      // oldLabel（元のラベル）とnewLabel（新しいラベル）を渡す
      if (typeof onNodeLabelChange === 'function') {
        onNodeLabelChange(oldLabel || oldId, newLabel);
      }
    } catch (e) {
      console.error('[NetworkVisualization] commitNodeEdit error:', e);
    }
    setEditingNodeId(null);
    setEditingNodeValue('');
    setEditingNodeOriginalLabel('');
  }, [editingNodeId, editingNodeValue, editingNodeOriginalLabel, onNodeLabelChange]);

  const commitEdgeEdit = useCallback(() => {
    if (editingEdgeId == null) return;
    if (isComparisonActivityMode) {
      setEditingEdgeId(null);
      setEditingEdgeValue('');
      return;
    }
    const newLabel = (editingEdgeValue || '').trim();
    const thisEdgeId = editingEdgeId;
    try {
      const edgesDS = edgesDSRef.current;
      if (edgesDS) {
        try { edgesDS.update({ id: thisEdgeId, label: newLabel }); } catch (e) {}
      }
      if (typeof onNodeLabelChange === 'function') {
        // backwards-compatible: if parent passed only onNodeLabelChange, it might update rows by id too
      }
      if (typeof onEdgeLabelChange === 'function') {
        onEdgeLabelChange(thisEdgeId, newLabel);
      }
    } catch (e) {
      console.error('[NetworkVisualization] commitEdgeEdit error:', e);
    }
    setEditingEdgeId(null);
    setEditingEdgeValue('');
  }, [editingEdgeId, editingEdgeValue, onEdgeLabelChange, onNodeLabelChange]);

  const cancelEdgeEdit = useCallback(() => {
    setEditingEdgeId(null);
    setEditingEdgeValue('');
  }, []);

  const addNewNode = useCallback(() => {
    if (isComparisonActivityMode) return;
    const nodeLabel = prompt('新しいノードのラベルを入力してください:');
    if (!nodeLabel || nodeLabel.trim() === '') return;
    
    try {
      const nodesDS = nodesDSRef.current;
      const network = networkInstanceRef.current;
      if (!nodesDS || !network) return;
      if (isLoading) {
        setIsLoading(false);
      }

      const sanitizedLabel = nodeLabel.trim();
      const existingNodes = nodesDS.get();
      const isDuplicate = existingNodes.some((n: any) => n.id === sanitizedLabel || n.label === sanitizedLabel);
      if (isDuplicate) {
        alert('同じラベルのノードが既に存在します');
        return;
      }

      const nodeIds = existingNodes.map((n: any) => n.id);
      let nodePositions: Record<string, { x: number; y: number }> = {};
      if (nodeIds.length > 0) {
        try {
          nodePositions = network.getPositions(nodeIds) || {};
        } catch (e) {
          console.warn('[NetworkVisualization] Could not get node positions:', e);
        }
      }

      let centerX = 0;
      let centerY = 0;
      let hasViewCenter = false;
      try {
        if (typeof network.getViewPosition === 'function') {
          const viewCenter = network.getViewPosition();
          if (viewCenter && typeof viewCenter.x === 'number' && typeof viewCenter.y === 'number') {
            centerX = viewCenter.x;
            centerY = viewCenter.y;
            hasViewCenter = true;
          }
        }
      } catch (e) {
        console.warn('[NetworkVisualization] Could not read view center:', e);
      }

      if (!hasViewCenter && existingNodes.length > 0) {
        try {
          let sumX = 0;
          let sumY = 0;
          let count = 0;
          Object.values(nodePositions).forEach((pos: any) => {
            if (pos && typeof pos.x === 'number' && typeof pos.y === 'number') {
              sumX += pos.x;
              sumY += pos.y;
              count++;
            }
          });
          if (count > 0) {
            centerX = sumX / count;
            centerY = sumY / count;
          }
        } catch (e) {
          // already logged when sampling positions
        }
      }

      const scale = typeof network.getScale === 'function' ? network.getScale() : 1;
      const offsetRange = Math.max(20, 60 / Math.max(scale, 0.25));
      const randomOffset = () => (Math.random() - 0.5) * offsetRange;

      let targetX = centerX + randomOffset();
      let targetY = centerY + randomOffset();
      const overlapThreshold = 70;
      const maxShiftAttempts = 10;
      const isOverlapping = (x: number, y: number) => existingNodes.some((node: any) => {
        const pos = nodePositions[node.id];
        if (!pos || typeof pos.x !== 'number' || typeof pos.y !== 'number') {
          return false;
        }
        const dx = pos.x - x;
        const dy = pos.y - y;
        return Math.hypot(dx, dy) < overlapThreshold;
      });
      let attempts = 0;
      // Shift upward in steps until the new node no longer collides with existing ones.
      while (isOverlapping(targetX, targetY) && attempts < maxShiftAttempts) {
        targetY -= overlapThreshold;
        attempts++;
      }

      const metaColorType: 'default' | 'orange' = 'default';
      const nodeColor = NODE_COLORS[metaColorType];

      semanticNodeColorOverrides.current = {
        ...semanticNodeColorOverrides.current,
        [sanitizedLabel]: metaColorType
      };

      const newNode = {
        id: sanitizedLabel,
        label: sanitizedLabel,
        shape: 'box',
        color: nodeColor,
        metaColorType,
        font: {
          color: '#1f2937',
          size: 14,
          face: 'sans-serif'
        },
        widthConstraint: {
          minimum: 60,
          maximum: 200
        },
        x: targetX,
        y: targetY
      };

      nodesDS.add(newNode);
      emitNodePositions();
      const updatedOrphans = new Set(orphanNodesRef.current || new Set());
      updatedOrphans.add(sanitizedLabel);
      orphanNodesRef.current = updatedOrphans;
      emitStandaloneNodesChange(updatedOrphans);
      try { network.redraw(); } catch (e) {}
    } catch (e) {
      console.error('[NetworkVisualization] addNewNode error:', e);
      alert('ノードの追加に失敗しました');
    }
  }, [isLoading, emitNodePositions, emitStandaloneNodesChange]);

  const toggleAddEdgeMode = useCallback(() => {
    const nodesDS = nodesDSRef.current;
    if (!nodesDS) {
      alert('ネットワークが初期化されていません');
      return;
    }

    const allNodes = nodesDS.get();
    if (allNodes.length < 2) {
      alert('述語（エッジ）を追加するには、最低2つのノードが必要です');
      return;
    }

    // モードを切り替え
    setIsAddingEdge(prev => !prev);
    setAddEdgeFromNode(null);
    setAddEdgeToNode(null);
  }, []);

  const beginAddEdgeFromNode = useCallback((nodeId: string) => {
    const nodesDS = nodesDSRef.current;
    if (!nodesDS) {
      alert('ネットワークが初期化されていません');
      return;
    }

    const allNodes = nodesDS.get();
    if (allNodes.length < 2) {
      alert('述語（エッジ）を追加するには、最低2つのノードが必要です');
      return;
    }

    setIsAddingEdge(true);
    setAddEdgeFromNode(nodeId);
    setAddEdgeToNode(null);

    try {
      const network = networkInstanceRef.current;
      if (network) {
        const positions = network.getPositions([nodeId]);
        const pos = positions?.[nodeId];
        if (pos) {
          const dom = network.canvasToDOM(pos);
          if (dom && typeof dom.x === 'number' && typeof dom.y === 'number') {
            setAddEdgeMousePos({ x: dom.x, y: dom.y });
          }
        }
      }
    } catch (e) {
      console.warn('[NetworkVisualization] beginAddEdgeFromNode position error:', e);
    }

    setNodeContextMenu(null);
  }, []);

  const completeAddEdge = useCallback((fromNodeId: string, toNodeId: string) => {
    if (isComparisonActivityMode) {
      setIsAddingEdge(false);
      setAddEdgeFromNode(null);
      setAddEdgeToNode(null);
      return;
    }
    const predicate = prompt('述語を入力してください:');
    if (!predicate || predicate.trim() === '') {
      setIsAddingEdge(false);
      setAddEdgeFromNode(null);
      setAddEdgeToNode(null);
      return;
    }

    try {
      const nodesDS = nodesDSRef.current;
      if (!nodesDS) return;
      
      const fromNode = nodesDS.get(fromNodeId);
      const toNode = nodesDS.get(toNodeId);
      
      if (!fromNode || !toNode) {
        alert('ノードが見つかりません');
        return;
      }

      // 新しいセマンティック行を作成
      const newRow = {
        id: Date.now() + Math.random(),
        tripleId: userId ? `${userId}-tri-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` : undefined,
        subjectId: fromNodeId,
        subject: fromNode.label,
        predicate: predicate.trim(),
        objectId: toNodeId,
        object: toNode.label,
        metacognition: '',
        visibility: '',
        lineRanges: [],
        textContent: '',
        lastKnownPosition: 0
      };

      // セマンティックデータに追加
      if (typeof onSemanticChange === 'function') {
        const currentSlideData = semanticData[currentSlideIndex] || [];
        onSemanticChange(currentSlideIndex, [...currentSlideData, newRow]);
      }
      
      // モードをリセット
      setIsAddingEdge(false);
      setAddEdgeFromNode(null);
      setAddEdgeToNode(null);
    } catch (e) {
      console.error('[NetworkVisualization] completeAddEdge error:', e);
      alert('述語の追加に失敗しました');
    }
  }, [semanticData, currentSlideIndex, onSemanticChange]);
  
  // completeAddEdgeをrefに保存
  useEffect(() => {
    completeAddEdgeRef.current = completeAddEdge;
  }, [completeAddEdge]);

  const cancelNodeEdit = useCallback(() => {
    setEditingNodeId(null);
    setEditingNodeValue('');
    setEditingNodeOriginalLabel('');
  }, []);

  const handleDeleteNode = useCallback(() => {
    if (isComparisonActivityMode) {
      setNodeContextMenu(null);
      return;
    }
    if (!nodeContextMenu) return;
    const nodeId = nodeContextMenu.nodeId;
    const nodesDS = nodesDSRef.current;
    const edgesDS = edgesDSRef.current;

    try {
      const neighborIds = new Set<string>();

      if (edgesDS) {
        try {
          const connectedEdges = edgesDS.get({
            filter: (edge: any) => edge.from === nodeId || edge.to === nodeId
          });
          const edgeIdsToRemove = Array.isArray(connectedEdges) ? connectedEdges.map((edge: any) => {
            const otherNode = edge.from === nodeId ? edge.to : edge.from;
            if (otherNode && otherNode !== nodeId) {
              neighborIds.add(otherNode);
            }
            return edge.id;
          }) : [];
          if (edgeIdsToRemove.length > 0) {
            edgesDS.remove(edgeIdsToRemove);
          }
        } catch (e) {}
      }

      if (nodesDS) {
        try { nodesDS.remove(nodeId); } catch (e) {}
      }

      // 親コンポーネントに削除を通知して tableNodes から直接削除
      if (typeof onNodeDeleted === 'function') {
        onNodeDeleted(nodeId);
      }

      if (typeof onSemanticChange === 'function') {
        Object.keys(semanticData || {}).forEach((key) => {
          const slideIdx = parseInt(key, 10);
          if (Number.isNaN(slideIdx)) return;
          const slideRows = Array.isArray(semanticData?.[slideIdx]) ? semanticData[slideIdx] : [];
          const filteredRows = slideRows.filter((row: any) => {
            const subjectId = resolveSubjectId(row);
            const objectId = resolveObjectId(row);
            return subjectId !== nodeId && objectId !== nodeId;
          });
          if (filteredRows.length !== slideRows.length) {
            onSemanticChange(slideIdx, filteredRows);
          }
        });
      }

      // update orphan nodes so opposite endpoints remain visible
      const currentOrphans = new Set(orphanNodesRef.current);
      currentOrphans.delete(nodeId);
      neighborIds.forEach((neighborId) => {
        if (neighborId && neighborId !== nodeId) {
          currentOrphans.add(neighborId);
        }
      });
      orphanNodesRef.current = currentOrphans;
      emitStandaloneNodesChange(currentOrphans);

      if (typeof setHighlightedSemanticRows === 'function') setHighlightedSemanticRows([]);
      if (typeof setSemanticHighlightedLines === 'function') setSemanticHighlightedLines([]);
      if (typeof setSelectedSemanticRows === 'function') setSelectedSemanticRows([]);
      if (typeof setHighlightedMetaAreas === 'function') setHighlightedMetaAreas([]);
    } catch (err) {
      console.error('[NetworkVisualization] handleDeleteNode error:', err);
      alert('ノードの削除に失敗しました');
    } finally {
      setNodeContextMenu(null);
    }
  }, [nodeContextMenu, semanticData, onSemanticChange, onNodeDeleted, setHighlightedSemanticRows, setSemanticHighlightedLines, setSelectedSemanticRows, setHighlightedMetaAreas, emitStandaloneNodesChange, resolveSubjectId, resolveObjectId]);

  const clearSlideContentSelectionState = useCallback(() => {
    try { if (typeof setSlideContentContextMenu === 'function') setSlideContentContextMenu(null); } catch (e) {}
    try { if (typeof setHighlightedSemanticRows === 'function') setHighlightedSemanticRows([]); } catch (e) {}
    try { if (typeof clearSavedSelection === 'function') clearSavedSelection(); } catch (e) {}
  }, [setSlideContentContextMenu, setHighlightedSemanticRows, clearSavedSelection]);

  const applyMetaLinkToEdge = useCallback((
    slideIndex: number | null,
    rowIndex: number | null,
    areaIndex: number | null,
    tripleIdOverride?: string | null
  ) => {
    if (slideIndex == null || rowIndex == null || areaIndex == null) {
      return false;
    }

    const latestSemantic = semanticDataRef.current || {};
    const sourceRows = Array.isArray(latestSemantic?.[slideIndex]) ? latestSemantic[slideIndex] : [];
    if (!sourceRows[rowIndex]) {
      return false;
    }

    const targetRow = sourceRows[rowIndex];
    const tripleId = tripleIdOverride || getRowTripleId(targetRow, slideIndex, rowIndex);

    if (canPersistMetaAssociation && typeof onPersistMetaInferenceMetacognition === 'function') {
      onPersistMetaInferenceMetacognition({ slideIndex, rowIndex, areaIndex, tripleId });
    } else {
      const slideRows = [...sourceRows];
      const updatedRow = { ...slideRows[rowIndex] };
      const normalizedAreas = String(updatedRow.metacognition || '')
        .split(',')
        .map((value: string) => parseInt(value.trim(), 10))
        .filter((num: number) => !Number.isNaN(num) && num > 0);
      const targetArea = areaIndex + 1;
      if (!normalizedAreas.includes(targetArea)) {
        normalizedAreas.push(targetArea);
      }
      normalizedAreas.sort((a, b) => a - b);
      updatedRow.metacognition = normalizedAreas.join(',');

      slideRows[rowIndex] = updatedRow;
      if (typeof onSemanticChange === 'function') {
        onSemanticChange(slideIndex, slideRows);
      }
    }

    setEdgeContextMenu(null);
    if (typeof setMetaCognitionLinkArea === 'function') setMetaCognitionLinkArea(null);
    if (typeof setMetaCognitionContextMenu === 'function') setMetaCognitionContextMenu(null);
    if (typeof setHighlightedMetaAreas === 'function') setHighlightedMetaAreas([areaIndex]);
    return true;
  }, [
    canPersistMetaAssociation,
    onPersistMetaInferenceMetacognition,
    getRowTripleId,
    onSemanticChange,
    setMetaCognitionLinkArea,
    setMetaCognitionContextMenu,
    setHighlightedMetaAreas
  ]);

  const handleEdgeVisibilitySelection = useCallback((mode: 'explicit' | 'implicit') => {
    const allowInferencePersistence = canPersistInferenceVisibility && !allowEdgeLinkingInReadOnly;
    if (isComparisonActivityMode && !allowInferencePersistence && !allowEdgeLinkingInReadOnly) {
      setEdgeContextMenu(null);
      return;
    }
    if (!edgeContextMenu) {
      setEdgeContextMenu(null);
      return;
    }

    const { slideIndex, rowIndex, lineRanges = [], metacognitionAreaIndex } = edgeContextMenu;
    if (slideIndex == null || rowIndex == null) {
      setEdgeContextMenu(null);
      return;
    }

    if (allowInferencePersistence && typeof onPersistMetaInferenceVisibility === 'function') {
      const persistResult = onPersistMetaInferenceVisibility(mode, {
        slideIndex,
        rowIndex,
        lineRanges,
        tripleId: edgeContextMenu.tripleId || null,
        lineSelectionSlideIndex: typeof edgeContextMenu.lineSelectionSlideIndex === 'number'
          ? edgeContextMenu.lineSelectionSlideIndex
          : undefined
      });
      Promise.resolve(persistResult)
        .then((ok) => {
          if (ok === false) {
            console.warn('[NetworkVisualization] onPersistMetaInferenceVisibility returned false', {
              mode,
              slideIndex,
              rowIndex,
              tripleId: edgeContextMenu.tripleId || null,
              lineRangesCount: Array.isArray(lineRanges) ? lineRanges.length : 0
            });
          }
        })
        .catch((error) => {
          console.warn('[NetworkVisualization] onPersistMetaInferenceVisibility rejected', error);
        });
      if (lineRanges.length > 0) {
        clearSlideContentSelectionState();
      }
      setEdgeContextMenu(null);
      return;
    }

    const slideRows = Array.isArray(semanticData?.[slideIndex]) ? [...semanticData[slideIndex]] : [];
    if (!slideRows[rowIndex]) {
      setEdgeContextMenu(null);
      return;
    }

    const updatedRow = { ...slideRows[rowIndex] };
    if (!Array.isArray(updatedRow.lineRanges)) {
      updatedRow.lineRanges = [];
    }

    if (lineRanges.length > 0) {
      const mergeLineRanges = (ranges: Array<{ start: number; end: number }>) => {
        const normalized = ranges
          .filter((range) => range && typeof range.start === 'number' && typeof range.end === 'number')
          .map((range) => ({
            start: Math.min(range.start, range.end),
            end: Math.max(range.start, range.end)
          }))
          .sort((a, b) => a.start - b.start);
        if (normalized.length === 0) return [];
        const merged: Array<{ start: number; end: number }> = [normalized[0]];
        for (let i = 1; i < normalized.length; i += 1) {
          const current = normalized[i];
          const last = merged[merged.length - 1];
          if (current.start <= last.end + 1) {
            last.end = Math.max(last.end, current.end);
          } else {
            merged.push({ ...current });
          }
        }
        return merged;
      };
      const collectLines = (ranges: Array<{ start: number; end: number }>) => {
        const lines: number[] = [];
        ranges.forEach((range) => {
          if (!range || typeof range.start !== 'number' || typeof range.end !== 'number') return;
          const start = Math.min(range.start, range.end);
          const end = Math.max(range.start, range.end);
          for (let ln = start; ln <= end; ln += 1) {
            lines.push(ln);
          }
        });
        return lines;
      };
      const normalizedRanges = lineRanges
        .filter((range: any) => range && typeof range.start === 'number' && typeof range.end === 'number')
        .map((range: any) => ({ start: range.start, end: range.end }));
      if (normalizedRanges.length > 0) {
        const existingLines = Array.isArray(updatedRow.highlightLines)
          ? updatedRow.highlightLines.slice()
          : collectLines(updatedRow.lineRanges || []);
        const mergedLines = Array.from(new Set([...existingLines, ...collectLines(normalizedRanges)])).sort((a, b) => a - b);
        updatedRow.highlightLines = mergedLines;
        const mergedRanges = mergeLineRanges(mergedLines.map((ln) => ({ start: ln, end: ln })));
        updatedRow.lineRanges = mergedRanges;
        const minLine = mergedLines.length > 0 ? mergedLines[0] : undefined;
        const maxLine = mergedLines.length > 0 ? mergedLines[mergedLines.length - 1] : undefined;
        updatedRow.startLine = minLine;
        updatedRow.endLine = maxLine;
        updatedRow.lastKnownPosition = minLine;
      }
    }

    if (typeof metacognitionAreaIndex === 'number') {
      updatedRow.metacognition = String(metacognitionAreaIndex + 1);
    }

    updatedRow.visibility = mode;
    slideRows[rowIndex] = updatedRow;

    if (typeof onSemanticChange === 'function') {
      onSemanticChange(slideIndex, slideRows);
    }

    if (lineRanges.length > 0) {
      clearSlideContentSelectionState();
      if (typeof clearHoveredSlideContentSelection === 'function') {
        clearHoveredSlideContentSelection();
      }
    }

    if (typeof metacognitionAreaIndex === 'number') {
      try { if (typeof setMetaCognitionContextMenu === 'function') setMetaCognitionContextMenu(null); } catch (e) {}
      try { if (typeof setHighlightedMetaAreas === 'function') setHighlightedMetaAreas([]); } catch (e) {}
      try { if (typeof setMetaCognitionLinkArea === 'function') setMetaCognitionLinkArea(null); } catch (e) {}
    }

    setEdgeContextMenu(null);
  }, [
    edgeContextMenu,
    semanticData,
    onSemanticChange,
    clearSlideContentSelectionState,
    setMetaCognitionContextMenu,
    setHighlightedMetaAreas,
    setMetaCognitionLinkArea,
    canPersistInferenceVisibility,
    onPersistMetaInferenceVisibility,
    clearHoveredSlideContentSelection,
    isComparisonActivityMode,
    allowEdgeLinkingInReadOnly
  ]);

  const handleDeleteEdge = useCallback(() => {
    if (isComparisonActivityMode) {
      setEdgeContextMenu(null);
      return;
    }
    if (!edgeContextMenu) return;
    const { edgeId } = edgeContextMenu;
    if (edgeId == null) {
      setEdgeContextMenu(null);
      return;
    }

    const triggeredFromSlideSelection = Array.isArray(edgeContextMenu.lineRanges) && edgeContextMenu.lineRanges.length > 0;

    const edgesDS = edgesDSRef.current;
    let edgeData: any = null;

    try {
      if (edgesDS) {
        try {
          edgeData = edgesDS.get(edgeId);
          edgesDS.remove(edgeId);
        } catch (e) {}
      }

      const neighborIds = new Set<string>();
      if (edgeData) {
        if (edgeData.from) neighborIds.add(edgeData.from);
        if (edgeData.to) neighborIds.add(edgeData.to);
      }

      const removeRowByIndex = (slideIdx: number, rowIdx: number) => {
        const slideRows = Array.isArray(semanticData?.[slideIdx]) ? [...semanticData[slideIdx]] : [];
        if (!slideRows[rowIdx]) return false;
        slideRows.splice(rowIdx, 1);
        if (typeof onSemanticChange === 'function') {
          onSemanticChange(slideIdx, slideRows);
        }
        return true;
      };

      let removed = false;
      if (edgeContextMenu.slideIndex != null && edgeContextMenu.rowIndex != null) {
        removed = removeRowByIndex(edgeContextMenu.slideIndex, edgeContextMenu.rowIndex);
      }

      if (!removed) {
        Object.keys(semanticData || {}).forEach((key) => {
          if (removed) return;
          const slideIdx = parseInt(key, 10);
          if (Number.isNaN(slideIdx)) return;
          const slideRows = Array.isArray(semanticData?.[slideIdx]) ? semanticData[slideIdx] : [];
          const idx = slideRows.findIndex((row: any) => {
            if (!row) return false;
            if (row.id != null && row.id === edgeId) return true;
            if (edgeData) {
              const subjectId = resolveSubjectId(row);
              const objectId = resolveObjectId(row);
              if (subjectId && objectId && subjectId === edgeData.from && objectId === edgeData.to) return true;
            }
            return false;
          });
          if (idx >= 0) {
            removed = removeRowByIndex(slideIdx, idx);
          }
        });
      }

      const currentOrphans = new Set(orphanNodesRef.current);
      neighborIds.forEach((neighborId) => {
        if (neighborId) currentOrphans.add(neighborId);
      });
      orphanNodesRef.current = currentOrphans;
      emitStandaloneNodesChange(currentOrphans);
    } catch (err) {
      console.error('[NetworkVisualization] handleDeleteEdge error:', err);
      alert('述語の削除に失敗しました');
    } finally {
      if (triggeredFromSlideSelection) {
        clearSlideContentSelectionState();
      }
      setEdgeContextMenu(null);
    }
  }, [edgeContextMenu, semanticData, onSemanticChange, clearSlideContentSelectionState, emitStandaloneNodesChange, resolveSubjectId, resolveObjectId]);

  const handleEdgeContextMenuClose = useCallback(() => {
    if (edgeContextMenu && Array.isArray(edgeContextMenu.lineRanges) && edgeContextMenu.lineRanges.length > 0) {
      clearSlideContentSelectionState();
    }
    setEdgeContextMenu(null);
  }, [edgeContextMenu, clearSlideContentSelectionState]);

  useEffect(() => {
    if (!edgeContextMenu && !nodeContextMenu) {
      return;
    }

    const handleGlobalMouseDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('.network-context-menu')) {
        return;
      }
      if (nodeContextMenu) {
        setNodeContextMenu(null);
      }
      if (edgeContextMenu) {
        handleEdgeContextMenuClose();
      }
    };

    document.addEventListener('mousedown', handleGlobalMouseDown, true);
    return () => {
      document.removeEventListener('mousedown', handleGlobalMouseDown, true);
    };
  }, [edgeContextMenu, nodeContextMenu, handleEdgeContextMenuClose]);

  const handleEdgeOpenMetaCognition = useCallback(() => {
    if (!edgeContextMenu) {
      return;
    }

    try {
      const anchor = { x: edgeContextMenu.x, y: edgeContextMenu.y };
      const metaInfo = edgeMetaInfoRef.current || {};
      let targetAreas: number[] = [];

      if (edgeContextMenu.edgeId != null) {
        const info = metaInfo[String(edgeContextMenu.edgeId)];
        if (info && Array.isArray(info.areas)) {
          targetAreas = info.areas.filter((idx: number) => typeof idx === 'number' && idx >= 0);
        }
      }

      if (
        targetAreas.length === 0 &&
        edgeContextMenu.slideIndex != null &&
        edgeContextMenu.rowIndex != null
      ) {
        const latestSemantic = semanticDataRef.current || {};
        const slideRows = Array.isArray(latestSemantic?.[edgeContextMenu.slideIndex])
          ? latestSemantic[edgeContextMenu.slideIndex]
          : [];
        const targetRow = Array.isArray(slideRows)
          ? slideRows[edgeContextMenu.rowIndex]
          : undefined;
        const resolvedMeta = (() => {
          if (shouldUseMetaInferenceMetaRef.current) {
            const map = metaInferenceMetaRef.current;
            if (map && typeof map.get === 'function') {
              const fromMap = map.get(edgeContextMenu.tripleId || '') || map.get(
                targetRow ? getRowTripleId(targetRow, edgeContextMenu.slideIndex as number, edgeContextMenu.rowIndex as number) : ''
              );
              if (fromMap && String(fromMap).trim() !== '') {
                return String(fromMap);
              }
            }
          }
          return targetRow?.metacognition;
        })();
        if (resolvedMeta) {
          targetAreas = String(resolvedMeta)
            .split(',')
            .map((value: string) => parseInt(value.trim(), 10) - 1)
            .filter((idx: number) => !Number.isNaN(idx) && idx >= 0);
        }
      }

      targetAreas = Array.from(new Set(targetAreas)).sort((a, b) => a - b);
      const fallbackAreaIndex = targetAreas.length > 0 ? targetAreas[0] : 0;

      if (typeof setHighlightedMetaAreas === 'function') {
        setHighlightedMetaAreas(targetAreas.length > 0 ? targetAreas : []);
      }
      if (typeof setMetaCognitionLinkArea === 'function') {
        setMetaCognitionLinkArea(null);
      }
      if (typeof setMetaCognitionContextMenu === 'function') {
        const rowContext = edgeContextMenu.slideIndex != null && edgeContextMenu.rowIndex != null
          ? { slideIndex: edgeContextMenu.slideIndex, rowIndex: edgeContextMenu.rowIndex }
          : undefined;
        const resolvedSlideIndex = rowContext?.slideIndex ?? 0;
        const resolvedRowIndex = rowContext?.rowIndex ?? 0;
        const latestSemantic = semanticDataRef.current || {};
        const targetRow = Array.isArray(latestSemantic?.[resolvedSlideIndex])
          ? latestSemantic[resolvedSlideIndex]?.[resolvedRowIndex]
          : undefined;
        const derivedTripleId = (() => {
          if (edgeContextMenu.tripleId) {
            return edgeContextMenu.tripleId;
          }
          if (targetRow) {
            return getRowTripleId(targetRow, resolvedSlideIndex, resolvedRowIndex);
          }
          return undefined;
        })();
        void 0 && console.debug('[handleEdgeOpenMetaCognition] edgeContextMenu=', edgeContextMenu, 'rowContext=', rowContext, 'derivedTripleId=', derivedTripleId);
        setMetaCognitionContextMenu({
          areaIndex: fallbackAreaIndex,
          anchor,
          suppressHighlight: targetAreas.length === 0,
          rowContext,
          tripleId: derivedTripleId,
          uid: Date.now()
        });
      }
    } catch (e) {
      console.error('[NetworkVisualization] handleEdgeOpenMetaCognition error:', e);
    } finally {
      setEdgeContextMenu(null);
    }
  }, [edgeContextMenu, setMetaCognitionContextMenu, setHighlightedMetaAreas, setMetaCognitionLinkArea, getRowTripleId]);

  const reorganizeLayout = useCallback(() => {
    const network = networkInstanceRef.current;
    if (!network) {
      alert('ネットワークが初期化されていません');
      return;
    }

    try {
      // まず即座にネットワーク全体をフィット（ズームアウトしすぎた状態から復帰）
      network.fit({
        animation: {
          duration: 300,
          easingFunction: 'easeInOutQuad'
        }
      });
      
      // 少し待ってから物理演算を有効化してレイアウトを再計算
      setTimeout(() => {
        network.setOptions({ 
          physics: { 
            enabled: true,
            stabilization: {
              enabled: true,
              iterations: 200,
              updateInterval: 50
            }
          } 
        });

        // 安定化が完了したら物理演算を無効化し、再度フィット
        network.once('stabilizationIterationsDone', () => {
          network.setOptions({ physics: { enabled: false } });
          // ネットワーク全体が見えるようにフィット
          network.fit({
            animation: {
              duration: 500,
              easingFunction: 'easeInOutQuad'
            }
          });
        });

        // タイムアウト後に強制的に物理演算を停止し、フィット
        setTimeout(() => {
          network.setOptions({ physics: { enabled: false } });
          // ネットワーク全体が見えるようにフィット
          network.fit({
            animation: {
              duration: 500,
              easingFunction: 'easeInOutQuad'
            }
          });
        }, 3000);
      }, 350); // フィットアニメーションが完了してから物理演算を開始
    } catch (e) {
      console.error('[NetworkVisualization] reorganizeLayout error:', e);
      alert('レイアウト整理に失敗しました');
    }
  }, []);

  // エッジ追加モード時の矢印描画
  useEffect(() => {
    if (!isAddingEdge || !addEdgeFromNode || !addEdgeCanvasRef.current || !networkInstanceRef.current) {
      return;
    }

    const canvas = addEdgeCanvasRef.current;
    const network = networkInstanceRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // キャンバスサイズを親要素に合わせる
    const parent = canvas.parentElement;
    if (parent) {
      canvas.width = parent.clientWidth;
      canvas.height = parent.clientHeight;
    }

    // 描画をクリア
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    try {
      // 始点ノードの位置を取得
      const positions = network.getPositions([addEdgeFromNode]);
      const fromPos = positions[addEdgeFromNode];
      if (!fromPos) return;

      // キャンバス座標に変換
      const fromDOM = network.canvasToDOM(fromPos);

      // 矢印を描画
      ctx.strokeStyle = '#3b82f6';
      ctx.lineWidth = 3;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(fromDOM.x, fromDOM.y);
      ctx.lineTo(addEdgeMousePos.x, addEdgeMousePos.y);
      ctx.stroke();

      // 矢印の先端を描画
      const angle = Math.atan2(addEdgeMousePos.y - fromDOM.y, addEdgeMousePos.x - fromDOM.x);
      const arrowLength = 15;
      ctx.setLineDash([]);
      ctx.fillStyle = '#3b82f6';
      ctx.beginPath();
      ctx.moveTo(addEdgeMousePos.x, addEdgeMousePos.y);
      ctx.lineTo(
        addEdgeMousePos.x - arrowLength * Math.cos(angle - Math.PI / 6),
        addEdgeMousePos.y - arrowLength * Math.sin(angle - Math.PI / 6)
      );
      ctx.lineTo(
        addEdgeMousePos.x - arrowLength * Math.cos(angle + Math.PI / 6),
        addEdgeMousePos.y - arrowLength * Math.sin(angle + Math.PI / 6)
      );
      ctx.closePath();
      ctx.fill();
    } catch (e) {
      console.error('[NetworkVisualization] arrow draw error:', e);
    }
  }, [isAddingEdge, addEdgeFromNode, addEdgeMousePos]);
  
  if (networkError) {
    return (
      <div className="h-full p-3 bg-gray-50 rounded">
        <div className="w-full h-full bg-white border border-gray-300 rounded flex items-center justify-center text-gray-500">
          ネットワークの読み込みに失敗しました
        </div>
      </div>
    );
  }

  const allowVisibilitySelection = !isComparisonActivityMode || canPersistInferenceVisibility || allowEdgeLinkingInReadOnly;
  const showVisibilityMenu = edgeContextMenu
    ? Boolean(
        allowVisibilitySelection &&
        (
          edgeContextMenu.hasAssociation ||
          (edgeContextMenu.lineRanges && edgeContextMenu.lineRanges.length > 0) ||
          canPersistInferenceVisibility
        )
      )
    : false;
  
  return (
    <div 
      className="h-full p-3 bg-gray-50 rounded network-visualization" 
      onPointerDown={(e) => { e.stopPropagation(); }} 
      onMouseDown={(e) => { e.stopPropagation(); }} 
      onClick={(e) => { e.stopPropagation(); }}
      onContextMenu={(e) => { e.preventDefault(); }}
    >
      <div 
        className="w-full h-full bg-white border border-gray-300 rounded relative"
        onMouseMove={(e) => {
          if (isAddingEdge && addEdgeFromNode) {
            const rect = e.currentTarget.getBoundingClientRect();
            setAddEdgeMousePos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
            return;
          }
          const network = networkInstanceRef.current;
          if (!network) return;
          try {
            const rect = e.currentTarget.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            const canvasPos = network.DOMtoCanvas({ x, y });
            const badgeEntries = Object.entries(edgeMetaBadgePositionsRef.current || {});
            let foundHover = false;
            let newHoveredId: string | null = null;
            for (const [badgeId, badge] of badgeEntries) {
              if (!badge) continue;
              const dx = canvasPos.x - badge.x;
              const dy = canvasPos.y - badge.y;
              const distance = Math.sqrt(dx * dx + dy * dy);
              const effectiveRadius = (badge.radius ?? 18) + 8;
              if (distance <= effectiveRadius) {
                newHoveredId = badgeId;
                e.currentTarget.style.cursor = 'pointer';
                foundHover = true;
                break;
              }
            }
            if (!foundHover) {
              newHoveredId = null;
              e.currentTarget.style.cursor = 'default';
            }
            if (hoveredBadgeId !== newHoveredId) {
              setHoveredBadgeId(newHoveredId);
            }
          } catch (err) {
            // Ignore errors during hover detection
          }
        }}
        onContextMenu={(e) => { e.preventDefault(); }}
      >
        <div ref={networkRef} className="w-full h-full" onContextMenu={(e) => { e.preventDefault(); }} />
        {isAddingEdge && addEdgeFromNode && (
          <canvas
            ref={addEdgeCanvasRef}
            className="absolute inset-0 pointer-events-none"
            style={{ zIndex: 5 }}
          />
        )}
        {editingNodeId && (
          <div
            className="absolute"
            style={{ left: editingNodeStyle.left, top: editingNodeStyle.top, zIndex: 9999 }}
            onMouseDown={(e) => { e.stopPropagation(); }}
          >
            <input
              value={editingNodeValue}
              onChange={(e) => setEditingNodeValue(e.target.value)}
              onBlur={() => { commitNodeEdit(); }}
              onKeyDown={(e) => {
                const native = e.nativeEvent as any;
                if (native?.isComposing || native?.keyCode === 229) {
                  return;
                }
                if (e.key === 'Enter') { e.preventDefault(); commitNodeEdit(); }
                if (e.key === 'Escape') { e.preventDefault(); cancelNodeEdit(); }
              }}
              className="border border-gray-300 rounded px-2 py-1 text-sm bg-white"
              style={{ minWidth: 120 }}
              autoFocus
            />
          </div>
        )}
        {editingEdgeId != null && (
          <div
            className="absolute"
            style={{ left: editingEdgeStyle.left, top: editingEdgeStyle.top, zIndex: 9999 }}
            onMouseDown={(e) => { e.stopPropagation(); }}
          >
            <input
              value={editingEdgeValue}
              onChange={(e) => setEditingEdgeValue(e.target.value)}
              onBlur={() => { commitEdgeEdit(); }}
              onKeyDown={(e) => {
                const native = e.nativeEvent as any;
                if (native?.isComposing || native?.keyCode === 229) {
                  return;
                }
                if (e.key === 'Enter') { e.preventDefault(); commitEdgeEdit(); }
                if (e.key === 'Escape') { e.preventDefault(); cancelEdgeEdit(); }
              }}
              className="border border-gray-300 rounded px-2 py-1 text-sm bg-white"
              style={{ minWidth: 120 }}
              autoFocus
            />
          </div>
        )}
        {isLoading && (
          <div className="absolute inset-0 bg-white bg-opacity-75 flex items-center justify-center pointer-events-none">
            <div className="text-gray-600">ネットワークを読み込み中...</div>
          </div>
        )}
        {!isComparisonActivityMode && (
        <div className="absolute top-2 left-2 z-10 flex gap-2">
          <button
            onClick={addNewNode}
            className="bg-blue-500 hover:bg-blue-600 text-white text-xs px-3 py-1.5 rounded shadow flex items-center gap-1"
            title="新しい主語/目的語ノードを追加"
          >
            <Plus size={14} />
            主語/目的語追加
          </button>
          <button
            onClick={toggleAddEdgeMode}
            className={`text-white text-xs px-3 py-1.5 rounded shadow flex items-center gap-1 ${
              isAddingEdge ? 'bg-red-500 hover:bg-red-600' : 'bg-green-500 hover:bg-green-600'
            }`}
            title="新しい述語（エッジ）を追加"
          >
            <Plus size={14} />
            {isAddingEdge ? '追加モード解除' : '述語追加'}
          </button>
        </div>
        )}
        <div className="absolute top-2 right-2 z-10 flex flex-col gap-2 items-end">
          <button
            onClick={reorganizeLayout}
            className="bg-purple-500 hover:bg-purple-600 text-white text-xs px-3 py-1.5 rounded shadow flex items-center gap-1"
            title="ノードの位置を整理"
          >
            <Settings size={14} />
            位置を整理
          </button>
        </div>
        {edgeContextMenu && (
          <EdgeContextMenu
            x={edgeContextMenu.x}
            y={edgeContextMenu.y}
            showVisibilityOptions={showVisibilityMenu && !readOnly}
            onSelectVisibility={(allowVisibilitySelection && !readOnly) ? handleEdgeVisibilitySelection : undefined}
            onDelete={(isComparisonActivityMode || readOnly) ? undefined : handleDeleteEdge}
            onClose={handleEdgeContextMenuClose}
            onMetaCognition={handleEdgeOpenMetaCognition}
          />
        )}
        {nodeContextMenu && !readOnly && (
          <NodeContextMenu
            x={nodeContextMenu.x}
            y={nodeContextMenu.y}
            onClose={() => setNodeContextMenu(null)}
            onDelete={isComparisonActivityMode ? undefined : handleDeleteNode}
            onStartEdge={isComparisonActivityMode ? undefined : () => beginAddEdgeFromNode(nodeContextMenu.nodeId)}
          />
        )}
      </div>
      {/* 他者のメタ認知的推察活動モード時: 他者のネットワークを並列表示 */}
      {isPeerMetaCognitionMode && peerSemanticData && (
        <div className="border-t-2 border-purple-300 mt-2 pt-2">
          <div className="text-sm text-purple-700 font-semibold mb-2 px-2">
            🔗 {peerMetaCognitionUser || '他者'}さんのネットワーク
          </div>
          <PeerNetworkPreview 
            peerSemanticData={peerSemanticData}
            peerNetworkNodePositions={peerNetworkNodePositions}
          />
        </div>
      )}
    </div>
  );
}
