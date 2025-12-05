import { useState, useEffect, useRef, useCallback } from 'react';
import { Plus, Settings, Trash2 } from 'lucide-react';

const NodeContextMenu = ({ x, y, onClose, onDelete, onStartEdge }: { x: number; y: number; onClose: () => void; onDelete: () => void; onStartEdge?: () => void }) => (
  <div
    className="fixed bg-white border border-gray-200 rounded-lg shadow-lg py-1 z-50 min-w-[160px]"
    style={{ left: x, top: y }}
    onClick={(e) => e.stopPropagation()}
  >
    {onStartEdge && (
      <button
        onClick={onStartEdge}
        className="w-full text-left px-4 py-2 hover:bg-blue-50 text-sm text-blue-600 flex items-center gap-2"
      >
        <span className="inline-block h-3 w-3 rounded-full bg-blue-500" aria-hidden />
        このノードからエッジ追加
      </button>
    )}
    {onStartEdge && (
      <div className="border-t border-gray-200 my-1" />
    )}
    <button
      onClick={onDelete}
      className="w-full text-left px-4 py-2 hover:bg-red-50 text-sm text-red-600 flex items-center gap-2"
    >
      <span className="inline-block h-3 w-3 rounded-full bg-red-500" aria-hidden />
      ノードの削除
    </button>
    <button
      onClick={onClose}
      className="w-full text-left px-4 py-2 hover:bg-gray-50 text-sm text-gray-600"
    >
      キャンセル
    </button>
  </div>
);

const EdgeContextMenu = ({ x, y, showVisibilityOptions, onClose, onSelectVisibility, onDelete }: {
  x: number;
  y: number;
  showVisibilityOptions: boolean;
  onClose: () => void;
  onSelectVisibility: (mode: 'explicit' | 'implicit') => void;
  onDelete: () => void;
}) => (
  <div
    className="fixed bg-white border border-gray-200 rounded-lg shadow-lg py-1 z-50 min-w-[180px]"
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
      onClick={onDelete}
      className="w-full text-left px-4 py-2 hover:bg-red-50 text-sm text-red-600 flex items-center gap-2"
    >
      <Trash2 size={14} />
      エッジの削除
    </button>
    <button
      onClick={onClose}
      className="w-full text-left px-4 py-2 hover:bg-gray-50 text-sm text-gray-600"
    >
      キャンセル
    </button>
  </div>
);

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
  setMetaCognitionContextMenu,
  setHighlightedMetaAreas,
  clearSavedSelection
}: any) {
  const networkRef = useRef(null);
  const networkInstanceRef = useRef<any>(null);
  const nodesDSRef = useRef<any>(null);
  const edgesDSRef = useRef<any>(null);
  const [networkError, setNetworkError] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [editingNodeValue, setEditingNodeValue] = useState<string>('');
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
  } | null>(null);
  const [nodeContextMenu, setNodeContextMenu] = useState<{ x: number; y: number; nodeId: string } | null>(null);
  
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
  const edgeMetaInfoRef = useRef<Record<string, string>>({});
  const orphanNodesRef = useRef<Set<string>>(new Set());
  const semanticDataRef = useRef(semanticData);
  const rebuildNetworkDataRef = useRef<() => void>(() => {});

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
    if (!network || !edgesDS || !metaInfo || Object.keys(metaInfo).length === 0) {
      return;
    }

    const drawCircle = (edge: any, label: string) => {
      if (!edge || !label) return;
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

        ctx.save();
        ctx.beginPath();
        ctx.fillStyle = 'rgba(37,99,235,0.9)';
        ctx.strokeStyle = '#1d4ed8';
        ctx.lineWidth = 2;
        ctx.arc(baseX, baseY, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = '12px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, baseX, baseY);
        ctx.restore();
      } catch (err) {
        console.warn('[NetworkVisualization] drawEdgeMetaBadges error:', err);
      }
    };

    Object.entries(metaInfo).forEach(([edgeId, label]) => {
      if (!label) return;
      let edge = edgesDS.get(edgeId);
      if (!edge) {
        const numericId = Number(edgeId);
        if (!Number.isNaN(numericId)) {
          edge = edgesDS.get(numericId);
        }
      }
      if (edge) {
        drawCircle(edge, label);
      }
    });
  }, []);

  const updateEdgeMetaInfo = useCallback(() => {
    const edgesDS = edgesDSRef.current;
    if (!edgesDS) return;

    const slideData = Array.isArray(semanticData?.[currentSlideIndex]) ? semanticData[currentSlideIndex] : [];
    const metaMap: Record<string, string> = {};

    slideData.forEach((row: any) => {
      if (!row || !row.metacognition) return;
      const metaNumbers = String(row.metacognition)
        .split(',')
        .map((v: any) => parseInt(String(v).trim(), 10))
        .filter((n: number) => !Number.isNaN(n) && n > 0);
      if (metaNumbers.length === 0) return;
      const label = metaNumbers.map((n: number) => `例${n}`).join(',');

      if (row.id != null) {
        metaMap[row.id] = label;
      } else if (row.subject && row.object) {
        const matches = edgesDS.get({
          filter: (edge: any) => edge.from === row.subject && edge.to === row.object
        });
        if (Array.isArray(matches)) {
          matches.forEach((edge: any) => {
            if (edge && edge.id != null) {
              metaMap[edge.id] = label;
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
  }, [semanticData, currentSlideIndex]);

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
      let fallbackEdgeCounter = 0;

      const selectedNodeIds = new Set<string>();
      try {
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
      } catch (e) {
        // ignore errors when computing selected node ids
      }

      Object.entries((semanticData as any) || {}).forEach(([slideIndex, slideData]: any) => {
        slideData?.forEach((row: any, rowIdx: number) => {
          if (!row?.subject || !row?.object) return;
          const predicateLabel = row.predicate || '';

          if (!nodeMap.has(row.subject)) {
            const node = {
              id: row.subject,
              label: row.subject,
              shape: 'box',
              color: (selectedNodeIds.has(row.subject) ? {
                background: '#fde68a',
                border: '#92400e',
                highlight: { background: '#f59e0b', border: '#92400e' }
              } : {
                background: '#86efac',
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

          if (!nodeMap.has(row.object)) {
            const node = {
              id: row.object,
              label: row.object,
              shape: 'box',
              color: (selectedNodeIds.has(row.object) ? {
                background: '#fde68a',
                border: '#92400e',
                highlight: { background: '#f59e0b', border: '#92400e' }
              } : {
                background: '#86efac',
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

          const visibility = row.visibility;
          const edgeColor = {
            color: '#000000',
            highlight: '#000000',
            hover: '#000000'
          };
          if (visibility === 'explicit') {
            edgeColor.color = '#86efac';
            edgeColor.highlight = '#4ade80';
            edgeColor.hover = '#22c55e';
          } else if (visibility === 'implicit') {
            edgeColor.color = '#7dd3fc';
            edgeColor.highlight = '#38bdf8';
            edgeColor.hover = '#0ea5e9';
          }
          const edgeHasEmphasis = visibility === 'explicit' || visibility === 'implicit';
          const isMetaUnused = !row.metacognition || String(row.metacognition).trim() === '';
          const fallbackEdgeId = `edge_${slideIndex}_${rowIdx}_${fallbackEdgeCounter++}`;
          const thisEdgeId = row.id != null ? row.id : fallbackEdgeId;
          const edgeConfig = {
            id: thisEdgeId,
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
            color: edgeColor,
            shadow: {
              enabled: edgeHasEmphasis,
              color: '#000000',
              size: edgeHasEmphasis ? 2 : 0,
              x: 0,
              y: 0
            },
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
            },
            width: 2,
            hoverWidth: 4,
            selectionWidth: 4
          };

          if (row.subject === row.object) {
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
        if (!orphanId || nodeIdsFromSemantics.has(orphanId)) {
          return;
        }
        if (!nodeMap.has(orphanId)) {
          const orphanNode = {
            id: orphanId,
            label: orphanId,
            shape: 'box',
            color: {
              background: '#86efac',
              border: '#1f2937',
              highlight: { background: '#22c55e', border: '#111827' }
            },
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
          nodes.push(orphanNode);
          nodeMap.set(orphanId, orphanNode);
        }
        remainingOrphans.add(orphanId);
      });
      orphanNodesRef.current = remainingOrphans;

      console.debug('[NetworkVisualization] rebuilt nodes=', nodes.length, 'edges=', edges.length);

      nodesDS.update(nodes);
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
  }, [semanticData, selectedSemanticRow, updateEdgeMetaInfo, setIsLoading]);

  useEffect(() => {
    rebuildNetworkDataRef.current = rebuildNetworkData;
  }, [rebuildNetworkData]);

  useEffect(() => {
    rebuildNetworkData();
  }, [rebuildNetworkData]);
  
  // ref を常に最新の値で更新
  useEffect(() => {
    editingCellRef.current = editingCell;
    setTempValueRef.current = setTempValue;
    setEditingNodeIdRef.current = setEditingNodeId;
    setEditingNodeValueRef.current = setEditingNodeValue;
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

  useEffect(() => {
    semanticDataRef.current = semanticData;
  }, [semanticData]);

  useEffect(() => {
    updateEdgeMetaInfo();
  }, [updateEdgeMetaInfo]);
  
  useEffect(() => {
    if (!networkRef.current) {
      return;
    }
    // vis.jsのスクリプトを動的に読み込む
    const loadVisJs = async () => {
      try {
        if ((window as any).vis) {
          return initializeNetwork();
        }

        return await new Promise<any>((resolve, reject) => {
          const candidates = [
            'https://unpkg.com/vis-network@9.1.2/dist/vis-network.min.js',
            '/vis-network.min.js',
            '/src/vis-network.min.js'
          ];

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
                console.error('[NetworkVisualization] initializeNetwork error:', err);
                reject(err);
              }
            };
            script.onerror = () => {
              script.remove();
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
        const nodesDataSet = new window.vis.DataSet([]);
        const edgesDataSet = new window.vis.DataSet([]);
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
  const network = new window.vis.Network(networkRef.current, data, options);
  networkInstanceRef.current = network;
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
        
        // ノード/エッジクリック: 編集中のフィールドにラベルをコピー、またはエッジ追加モード処理
        network.on('click', function(params) {
          try {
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
                        if ((row.id != null && row.id === edgeId) || 
                            (row.subject === edge.from && row.object === edge.to)) {
                          matchingRows.push(globalRowCounter);
                          // lineRangesから行番号を取得
                          if (Array.isArray(row.lineRanges)) {
                            row.lineRanges.forEach((range: any) => {
                              if (range && typeof range.start === 'number' && typeof range.end === 'number') {
                                for (let i = range.start; i <= range.end; i++) {
                                  lineIndicesToHighlight.push(i);
                                }
                              }
                            });
                          }
                          // metacognitionフィールドからMetaCognitionPanel領域をハイライト
                          if (row?.metacognition) {
                            String(row.metacognition)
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

          let foundSlideIdx: number | null = null;
          let foundLocalIdx: number | null = null;
          const semanticDataLatest = semanticDataRef.current || {};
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
              } else if (row.subject === edge.from && row.object === edge.to) {
                foundSlideIdx = slideIdx;
                foundLocalIdx = idx;
              }
            });
          });

          return {
            edgeId,
            edge,
            slideIndex: foundSlideIdx,
            rowIndex: foundLocalIdx,
            row: (foundSlideIdx != null && foundLocalIdx != null && Array.isArray(semanticDataLatest?.[foundSlideIdx]))
              ? semanticDataLatest[foundSlideIdx][foundLocalIdx]
              : null
          };
        };
        
        const handleNetworkContext = function(params: any) {
          // ブラウザのコンテキストメニューを抑制
          if (params && params.event) {
            params.event.preventDefault();
            params.event.stopPropagation();
          }
          
          const scc = slideContentContextMenuRef.current;
          const mcc = metaCognitionContextMenuRef.current;
          const menuPos = getContextMenuPosition(params);
          const network = networkInstanceRef.current;

          const resolveNodeId = () => {
            if (params?.nodes && params.nodes.length > 0) {
              return params.nodes[0];
            }
            try {
              if (network) {
                if (params?.pointer?.DOM) {
                  const domPos = params.pointer.DOM;
                  const nodeFromDom = network.getNodeAt(domPos);
                  if (nodeFromDom) return nodeFromDom;
                } else if (params?.pointer?.canvas) {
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
            return null;
          };
          const clickedNodeId = resolveNodeId();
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
          
          // 右クリックされたノードを選択状態にする
          if (clickedNodeId && network) {
            network.selectNodes([clickedNodeId]);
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
              nodesDS.update({
                id: clickedNodeId,
                color: {
                  background: '#fde68a',
                  border: '#92400e',
                  highlight: { background: '#f59e0b', border: '#92400e' }
                }
              });
            }
            if (!isAddingEdgeRef.current) {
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
          
          // slide-content または MetaCognitionPanel が選択されている場合は対応付けモード
          if (scc || mcc) {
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
                hasAssociation: Array.isArray(edgeContextInfo.row?.lineRanges) && edgeContextInfo.row.lineRanges.length > 0
              });
            } else {
              alert('エッジの対応付け手順:\n\n【slide-contentとの対応付け】\n1. slide-content領域（左側のスライド表示部分）で対応付けたい行を右クリックして黄色くハイライトさせます\n2. 黄色ハイライトが表示されたまま、ネットワークグラフ（下側）のエッジまたはノードを右クリックします\n\n【MetaCognitionPanelとの対応付け】\n1. MetaCognitionPanel（右側）で対応付けたい領域を右クリックして青くハイライトさせます\n2. 青ハイライトが表示されたまま、ネットワークグラフ（下側）のエッジまたはノードを右クリックします\n\n現在、どちらの領域も選択されていません。\n\n先にslide-contentまたはMetaCognitionPanelで対応付けたい箇所を右クリックしてから、ネットワークグラフを右クリックしてください。');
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
                hasAssociation: Array.isArray(edgeContextInfo.row?.lineRanges) && edgeContextInfo.row.lineRanges.length > 0
              });
              return; // wait for explicit/implicit selection via context menu

            } catch (err) {
              console.error('[NetworkVisualization] handleNetworkContext slide-content error:', err);
            }
          }
          
          // MetaCognitionPanel area to edge metacognition assignment
          if (mcc && mcc.areaIndex !== undefined) {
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
                  } else if (row.subject === edge.from && row.object === edge.to) {
                    foundSlideIdx = slideIdx;
                    foundLocalIdx = idx;
                  }
                });
              });

              if (foundSlideIdx == null || foundLocalIdx == null) {
                return;
              }

              const currentSlideData = Array.isArray(semanticDataLatest[foundSlideIdx]) ? [...semanticDataLatest[foundSlideIdx]] : [];
              const targetRow = { ...(currentSlideData[foundLocalIdx] || {}) };

              // Set metacognition field to area index + 1 (1-indexed)
              targetRow.metacognition = String(mcc.areaIndex + 1);
              targetRow.visibility = 'explicit';
              currentSlideData[foundLocalIdx] = targetRow;
              
              if (typeof onSemanticChange === 'function') {
                onSemanticChange(foundSlideIdx, currentSlideData);
              }

              // cleanup MetaCognitionPanel context UI
              try { if (typeof setMetaCognitionContextMenu === 'function') setMetaCognitionContextMenu(null); } catch (e) {}
              try { if (typeof setHighlightedMetaAreas === 'function') setHighlightedMetaAreas([]); } catch (e) {}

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
      console.error('[NetworkVisualization] vis.js load/init error:', err);
      setNetworkError(true);
      setIsLoading(false);
    });

    // effect のクリーンアップで Network のクリーンアップも行う
    return () => {
      if (typeof cleanupFn === 'function') {
        try { cleanupFn(); } catch (e) {}
      }
    };
    
  }, [drawEdgeMetaBadges, getContextMenuPosition]);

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

      // prepare updates for all nodes
      const allNodes = nodesDS.get();
      const updates = allNodes.map((n: any) => {
        const id = n.id;
        if (selectedNodeIds.has(id)) {
          return { id, color: { background: '#fde68a', border: '#92400e', highlight: { background: '#f59e0b', border: '#92400e' } } };
        }
        return { id, color: { background: '#86efac', border: '#1f2937', highlight: { background: '#22c55e', border: '#111827' } } };
      });
      nodesDS.update(updates);
    } catch (e) {
      // ignore
    }
  }, [selectedSemanticRow, semanticData]);

  const commitNodeEdit = useCallback(() => {
    if (!editingNodeId) return;
    const newLabel = (editingNodeValue || '').trim();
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
      if (typeof onNodeLabelChange === 'function') {
        onNodeLabelChange(oldId, newLabel);
      }
    } catch (e) {
      console.error('[NetworkVisualization] commitNodeEdit error:', e);
    }
    setEditingNodeId(null);
    setEditingNodeValue('');
  }, [editingNodeId, editingNodeValue, onNodeLabelChange]);

  const commitEdgeEdit = useCallback(() => {
    if (editingEdgeId == null) return;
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

      const newNode = {
        id: sanitizedLabel,
        label: sanitizedLabel,
        shape: 'box',
        color: {
          background: '#86efac',
          border: '#1f2937',
          highlight: { background: '#22c55e', border: '#111827' }
        },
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
      orphanNodesRef.current = new Set([...(orphanNodesRef.current || new Set()), sanitizedLabel]);
      try { network.redraw(); } catch (e) {}
    } catch (e) {
      console.error('[NetworkVisualization] addNewNode error:', e);
      alert('ノードの追加に失敗しました');
    }
  }, [isLoading]);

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
        subject: fromNode.label,
        predicate: predicate.trim(),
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
  }, []);

  const handleDeleteNode = useCallback(() => {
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

      if (typeof onSemanticChange === 'function') {
        Object.keys(semanticData || {}).forEach((key) => {
          const slideIdx = parseInt(key, 10);
          if (Number.isNaN(slideIdx)) return;
          const slideRows = Array.isArray(semanticData?.[slideIdx]) ? semanticData[slideIdx] : [];
          const filteredRows = slideRows.filter((row: any) => row?.subject !== nodeId && row?.object !== nodeId);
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
  }, [nodeContextMenu, semanticData, onSemanticChange, setHighlightedSemanticRows, setSemanticHighlightedLines, setSelectedSemanticRows, setHighlightedMetaAreas]);

  const clearSlideContentSelectionState = useCallback(() => {
    try { if (typeof setSlideContentContextMenu === 'function') setSlideContentContextMenu(null); } catch (e) {}
    try { if (typeof setHighlightedSemanticRows === 'function') setHighlightedSemanticRows([]); } catch (e) {}
    try { if (typeof clearSavedSelection === 'function') clearSavedSelection(); } catch (e) {}
  }, [setSlideContentContextMenu, setHighlightedSemanticRows, clearSavedSelection]);

  const handleEdgeVisibilitySelection = useCallback((mode: 'explicit' | 'implicit') => {
    if (!edgeContextMenu) {
      setEdgeContextMenu(null);
      return;
    }

    const { slideIndex, rowIndex, lineRanges = [] } = edgeContextMenu;
    if (slideIndex == null || rowIndex == null) {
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
      const existingKeys = new Set(
        updatedRow.lineRanges.map((range: any) => `${range.start}-${range.end}`)
      );
      lineRanges.forEach((range: any) => {
        if (!range || typeof range.start !== 'number' || typeof range.end !== 'number') return;
        const key = `${range.start}-${range.end}`;
        if (!existingKeys.has(key)) {
          updatedRow.lineRanges.push({ start: range.start, end: range.end });
          existingKeys.add(key);
        }
      });
    }

    updatedRow.visibility = mode;
    slideRows[rowIndex] = updatedRow;

    if (typeof onSemanticChange === 'function') {
      onSemanticChange(slideIndex, slideRows);
    }

    if (lineRanges.length > 0) {
      clearSlideContentSelectionState();
    }

    setEdgeContextMenu(null);
  }, [edgeContextMenu, semanticData, onSemanticChange, clearSlideContentSelectionState]);

  const handleDeleteEdge = useCallback(() => {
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
            if (edgeData && row.subject === edgeData.from && row.object === edgeData.to) return true;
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
    } catch (err) {
      console.error('[NetworkVisualization] handleDeleteEdge error:', err);
      alert('エッジの削除に失敗しました');
    } finally {
      if (triggeredFromSlideSelection) {
        clearSlideContentSelectionState();
      }
      setEdgeContextMenu(null);
    }
  }, [edgeContextMenu, semanticData, onSemanticChange, clearSlideContentSelectionState]);

  const handleEdgeContextMenuClose = useCallback(() => {
    if (edgeContextMenu && Array.isArray(edgeContextMenu.lineRanges) && edgeContextMenu.lineRanges.length > 0) {
      clearSlideContentSelectionState();
    }
    setEdgeContextMenu(null);
  }, [edgeContextMenu, clearSlideContentSelectionState]);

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
        <div className="absolute top-2 right-2 z-10 flex flex-col gap-2 items-end">
          <button
            onClick={reorganizeLayout}
            className="bg-purple-500 hover:bg-purple-600 text-white text-xs px-3 py-1.5 rounded shadow flex items-center gap-1"
            title="ノードの位置を整理"
          >
            <Settings size={14} />
            位置を整理
          </button>
          <div className="text-xs text-gray-500 bg-white px-2 py-1 rounded shadow">
            マウスホイール: ズーム | ドラッグ: ノード移動
          </div>
        </div>
        {edgeContextMenu && (
          <EdgeContextMenu
            x={edgeContextMenu.x}
            y={edgeContextMenu.y}
            showVisibilityOptions={Boolean(edgeContextMenu.hasAssociation || (edgeContextMenu.lineRanges && edgeContextMenu.lineRanges.length > 0))}
            onSelectVisibility={handleEdgeVisibilitySelection}
            onDelete={handleDeleteEdge}
            onClose={handleEdgeContextMenuClose}
          />
        )}
        {nodeContextMenu && (
          <NodeContextMenu
            x={nodeContextMenu.x}
            y={nodeContextMenu.y}
            onClose={() => setNodeContextMenu(null)}
            onDelete={handleDeleteNode}
            onStartEdge={() => beginAddEdgeFromNode(nodeContextMenu.nodeId)}
          />
        )}
      </div>
    </div>
  );
}
