import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Upload, X } from 'lucide-react';

export type PeerDataset = {
  slides?: any[];
  semanticData?: Record<number, any[]>;
  markdown?: string;
};

const getSlideHtml = (slide: any): string => {
  if (!slide) return '';
  if (typeof slide === 'string') return slide;
  if (typeof slide?.html === 'string') return slide.html;
  if (typeof slide?.content === 'string') return slide.content;
  return '';
};

export const normalizePeerPayload = (raw: any): PeerDataset | null => {
  if (!raw || typeof raw !== 'object') return null;
  let source = raw;
  if (source?.editorState) {
    source = source.editorState;
  }
  if (source?.state) {
    source = source.state;
  }
  const slides = source?.slides || source?.savedSlides || [];
  const semanticData = source?.semanticData || source?.semantic_data || source?.data?.semanticData || {};
  const markdown = typeof source?.markdown === 'string' ? source.markdown : '';
  if (!Array.isArray(slides) && (!semanticData || typeof semanticData !== 'object')) {
    return null;
  }
  return {
    slides: Array.isArray(slides) ? slides : [],
    semanticData: semanticData && typeof semanticData === 'object' ? semanticData : {},
    markdown
  };
};

const buildEdgeList = (data?: Record<number, any[]>) => {
  if (!data) return [] as Array<{ key: string; subject: string; predicate: string; object: string; slideIndex: number }>;
  const edges: Array<{ key: string; subject: string; predicate: string; object: string; slideIndex: number }> = [];
  Object.entries(data).forEach(([slideKey, rows]) => {
    if (!Array.isArray(rows)) return;
    rows.forEach((row: any) => {
      if (!row) return;
      const subject = String(row.subject || '').trim();
      const predicate = String(row.predicate || row.relation || row.label || '').trim();
      const object = String(row.object || '').trim();
      if (!subject || !object) return;
      const key = `${subject}__${predicate}__${object}`;
      edges.push({ key, subject, predicate, object, slideIndex: Number(slideKey) || 0 });
    });
  });
  return edges;
};

const formatEdge = (edge: { subject: string; predicate: string; object: string; slideIndex: number }) => {
  const predicateLabel = edge.predicate ? edge.predicate : '(述語記録なし)';
  return `S${edge.slideIndex + 1}: ${edge.subject} — ${predicateLabel} → ${edge.object}`;
};

interface PeerComparisonModalProps {
  onClose: () => void;
  slides: any[];
  semanticData: Record<number, any[]>;
  currentSlideIndex: number;
  peerData: PeerDataset | null;
  onImportPeerData: (data: PeerDataset | null) => void;
}

const PeerComparisonModal = ({ onClose, slides, semanticData, currentSlideIndex, peerData, onImportPeerData }: PeerComparisonModalProps) => {
  const [manualJson, setManualJson] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  const currentSlideHtml = getSlideHtml(slides?.[currentSlideIndex]);
  const peerSlideHtml = getSlideHtml(peerData?.slides?.[currentSlideIndex]);

  const edgeDiff = useMemo(() => {
    const currentEdges = buildEdgeList(semanticData);
    const peerEdges = buildEdgeList(peerData?.semanticData);
    const peerKeySet = new Set(peerEdges.map(edge => edge.key));
    const currentKeySet = new Set(currentEdges.map(edge => edge.key));
    return {
      onlyCurrent: currentEdges.filter(edge => !peerKeySet.has(edge.key)),
      onlyPeer: peerEdges.filter(edge => !currentKeySet.has(edge.key)),
      overlap: currentEdges.filter(edge => peerKeySet.has(edge.key))
    };
  }, [semanticData, peerData]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = originalOverflow;
    };
  }, [onClose]);

  const handlePeerJson = (text: string) => {
    if (!text.trim()) {
      setError('JSONを入力してください');
      return;
    }
    try {
      const parsed = JSON.parse(text);
      const normalized = normalizePeerPayload(parsed);
      if (!normalized) {
        setError('slides と semanticData を含むJSONを読み込んでください');
        return;
      }
      onImportPeerData(normalized);
      setManualJson('');
      setError(null);
    } catch (err) {
      console.error('[PeerComparisonModal] Failed to parse peer JSON', err);
      setError('JSONの解析に失敗しました。ファイル形式を再確認してください。');
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setIsImporting(true);
    const reader = new FileReader();
    reader.onload = () => {
      setIsImporting(false);
      handlePeerJson(String(reader.result || ''));
    };
    reader.onerror = () => {
      setIsImporting(false);
      setError('ファイルの読み込みに失敗しました');
    };
    reader.readAsText(file, 'utf-8');
  };

  const renderEdgeGroup = (title: string, edges: ReturnType<typeof buildEdgeList>, emptyLabel: string, accent: string) => (
    <div className="flex-1 min-w-[220px] border border-gray-200 rounded-lg p-3 bg-white shadow-sm">
      <div className="text-sm font-semibold text-gray-700 mb-2 flex items-center justify-between">
        <span>{title}</span>
        <span className={`text-xs px-2 py-0.5 rounded-full ${accent}`}>{edges.length} 件</span>
      </div>
      {edges.length === 0 ? (
        <p className="text-sm text-gray-500">{emptyLabel}</p>
      ) : (
        <ul className="text-sm space-y-1 max-h-48 overflow-auto pr-1">
          {edges.map((edge, idx) => (
            <li key={`${edge.key}-${idx}`} className="text-gray-700">
              {formatEdge(edge)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={onClose}>
      <div
        className="bg-white rounded-xl shadow-2xl w-full max-w-5xl max-h-full overflow-y-auto"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div>
            <h2 className="text-xl font-semibold text-gray-900">他者比較ビュー</h2>
            <p className="text-sm text-gray-500 mt-1">スライドとセマンティックネットワーク（NetworkVisualization）の差分を確認できます。</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-gray-100" aria-label="閉じる">
            <X size={18} />
          </button>
        </div>

        <div className="px-6 py-4 space-y-5">
          <div className="bg-gray-50 border border-dashed border-gray-300 rounded-lg p-4">
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-sm font-medium text-blue-700 cursor-pointer">
                <Upload size={16} />
                JSONファイルを選択
                <input type="file" accept="application/json" className="hidden" onChange={handleFileChange} />
              </label>
              <span className="text-xs text-gray-500">※ 他者がエクスポートした editorState.json などを読み込めます</span>
              {isImporting && <span className="text-xs text-gray-500">読み込み中...</span>}
              {peerData && (
                <button
                  className="text-xs text-red-600 hover:text-red-700 ml-auto"
                  onClick={() => onImportPeerData(null)}
                >
                  読み込んだデータをクリア
                </button>
              )}
            </div>
            <div className="mt-3">
              <textarea
                value={manualJson}
                onChange={(e) => setManualJson(e.target.value)}
                placeholder="JSONを直接貼り付けることもできます"
                className="w-full border border-gray-200 rounded-md text-sm p-2 focus:outline-none focus:ring-2 focus:ring-blue-400"
                rows={4}
              />
              <div className="flex justify-end mt-2">
                <button
                  onClick={() => handlePeerJson(manualJson)}
                  className="text-sm px-3 py-1.5 rounded bg-blue-600 text-white hover:bg-blue-700"
                >
                  貼り付けたJSONを読み込む
                </button>
              </div>
            </div>
            {error && (
              <div className="mt-2 flex items-center text-sm text-red-600">
                <AlertCircle size={16} className="mr-2" />
                {error}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <h3 className="text-lg font-semibold text-gray-800">スライド内容（slide-content）</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="border border-gray-200 rounded-lg p-3">
                <p className="text-sm font-medium text-gray-600 mb-2">現在のスライド</p>
                {currentSlideHtml ? (
                  <div className="prose prose-sm max-w-none" dangerouslySetInnerHTML={{ __html: currentSlideHtml }} />
                ) : (
                  <p className="text-sm text-gray-500">このスライドにはまだ内容がありません。</p>
                )}
              </div>
              <div className="border border-gray-200 rounded-lg p-3 bg-gray-50">
                <p className="text-sm font-medium text-gray-600 mb-2">他者のスライド</p>
                {peerSlideHtml ? (
                  <div className="prose prose-sm max-w-none" dangerouslySetInnerHTML={{ __html: peerSlideHtml }} />
                ) : (
                  <p className="text-sm text-gray-500">
                    他者データが読み込まれていないか、該当スライドの内容が見つかりません。
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-gray-800">NetworkVisualization の差分</h3>
              <span className="text-xs text-gray-500">共有: {edgeDiff.overlap.length} / 現在: {edgeDiff.overlap.length + edgeDiff.onlyCurrent.length}</span>
            </div>
            <div className="flex flex-col lg:flex-row gap-4">
              {renderEdgeGroup('自分のみで確認できるエッジ', edgeDiff.onlyCurrent, '他者には存在しない述語です', 'bg-blue-100 text-blue-700')}
              {renderEdgeGroup('他者のみが持つエッジ', edgeDiff.onlyPeer, '自分には存在しない述語です', 'bg-red-100 text-red-700')}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PeerComparisonModal;
