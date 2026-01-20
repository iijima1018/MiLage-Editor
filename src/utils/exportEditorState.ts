export type EditorStateExportData = {
  markdown: string;
  slides: any[];
  semanticData: Record<string, any>;
  currentSlideIndex: number | null;
  networkNodePositions: Record<string, { x: number; y: number }>;
  standaloneNodes: string[];
  editorVersion?: string;
  nodes?: Array<{ node_id: string; label: string; x?: number; y?: number; phase?: number }>;
  edges?: Array<{ edge_id: string; label: string; source_node_id: string; target_node_id: string; visibility?: string; phase?: number }>;
  edgePositions?: Array<{ edge_id: string; slide_id: number; highlight_line: number; phase?: number }>;
  edgeMetacognition?: Array<{ edge_id: string; meta_text: string; meta1: string; meta2: string; meta3: string; phase?: number }>;
};

function buildPayload(data: EditorStateExportData) {
  return {
    exportedAt: new Date().toISOString(),
    editorVersion: data.editorVersion ?? 'v1',
    markdown: data.markdown,
    slides: data.slides,
    semanticData: data.semanticData,
    currentSlideIndex: data.currentSlideIndex,
    networkNodePositions: data.networkNodePositions,
    standaloneNodes: data.standaloneNodes,
    nodes: data.nodes ?? [],
    edges: data.edges ?? [],
    edgePositions: data.edgePositions ?? [],
    edgeMetacognition: data.edgeMetacognition ?? []
  };
}

export function exportEditorStateJson(data: EditorStateExportData) {
  try {
    const payload = buildPayload(data);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const timestamp = new Date().toISOString().replace(/[:]/g, '-');
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `melage-editor-${timestamp}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  } catch (error) {
    console.error('[exportEditorStateJson] Failed to export editor state', error);
    alert('JSON形式での保存に失敗しました');
  }
}
