export type EditorStateExportData = {
  markdown: string;
  slides: any[];
  semanticData: Record<string, any>;
  currentSlideIndex: number | null;
  networkNodePositions: Record<string, { x: number; y: number }>;
  standaloneNodes: string[];
  editorVersion?: string;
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
    standaloneNodes: data.standaloneNodes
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
