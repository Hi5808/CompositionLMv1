'use client';

import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { toPng } from 'html-to-image';
import ReactFlow, {
  Node,
  Edge,
  Controls,
  Background,
  MiniMap,
  BackgroundVariant,
  useNodesState,
  useEdgesState,
  MarkerType,
} from 'reactflow';
import 'reactflow/dist/style.css';

interface Source {
  id: string;
  name: string;
  doc_type: string;
  status: string;
  chunk_count: number;
}

interface RawNode {
  id: string;
  label: string;
  group: string;
}

interface RawEdge {
  source: string;
  target: string;
  label?: string;
}

interface MindMapData {
  nodes: RawNode[];
  edges: RawEdge[];
}

interface SearchChunk {
  id: string;
  text: string;
  metadata: Record<string, string>;
  distance: number | null;
}

interface NodePanel {
  nodeId: string;
  label: string;
  chunks: SearchChunk[];
  loading: boolean;
}

interface MindMapPanelProps {
  notebookId: string;
  notebookName: string;
  sources: Source[];
}

function formatChunkText(text: string): string {
  let s = text.replace(/\s+/g, ' ').trim();

  // Drop leading fragment when chunk starts mid-sentence (lowercase first word)
  if (/^[a-z]/.test(s)) {
    const m = s.match(/^.*?[.!?]\s+/);
    if (!m) return '';
    s = s.slice(m[0].length);
  }

  // Split into sentences on terminal punctuation
  const sentences = s.split(/(?<=[.!?])\s+/);

  // Drop trailing fragment when the last piece has no terminal punctuation
  const complete = sentences.filter((sent, i) =>
    i < sentences.length - 1 || /[.!?]$/.test(sent.trim())
  );

  return complete.join('\n');
}

function getDocIcon(type: string): string {
  switch (type) {
    case 'pdf': return '📄';
    case 'txt': case 'md': return '📝';
    case 'csv': case 'json': return '📊';
    case 'url': return '🌐';
    case 'mp3': case 'wav': case 'ogg': case 'flac': return '🎵';
    default: return '📎';
  }
}

function nodeStyle(group: string): React.CSSProperties {
  switch (group) {
    case 'main':
      return {
        background: 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)',
        color: '#fff',
        border: '2px solid #60a5fa',
        borderRadius: '14px',
        padding: '10px 22px',
        fontSize: '14px',
        fontWeight: 700,
        minWidth: '130px',
        textAlign: 'center',
        boxShadow: '0 0 24px rgba(59,130,246,0.45)',
      };
    case 'concept':
      return {
        background: '#2a2a3e',
        color: '#c4b5fd',
        border: '1.5px solid #7c3aed',
        borderRadius: '10px',
        padding: '7px 14px',
        fontSize: '12px',
        fontWeight: 600,
        minWidth: '100px',
        textAlign: 'center',
      };
    case 'subconcept':
      return {
        background: '#1a2a3a',
        color: '#7dd3fc',
        border: '1px solid #0284c7',
        borderRadius: '9px',
        padding: '6px 12px',
        fontSize: '11.5px',
        fontWeight: 500,
        minWidth: '90px',
        textAlign: 'center',
      };
    default:
      return {
        background: '#1e1e2e',
        color: '#94a3b8',
        border: '1px solid #3a3a5e',
        borderRadius: '8px',
        padding: '5px 11px',
        fontSize: '11px',
        minWidth: '80px',
        textAlign: 'center',
      };
  }
}

function miniMapColor(group: string): string {
  switch (group) {
    case 'main': return '#3b82f6';
    case 'concept': return '#7c3aed';
    case 'subconcept': return '#0284c7';
    default: return '#3a3a5e';
  }
}

// BFS radial-tree layout
function buildLayout(data: MindMapData): { nodes: Node[]; edges: Edge[] } {
  if (!data.nodes.length) return { nodes: [], edges: [] };

  const adj: Record<string, string[]> = {};
  data.nodes.forEach(n => { adj[n.id] = []; });
  data.edges.forEach(e => {
    adj[e.source]?.push(e.target);
    adj[e.target]?.push(e.source);
  });

  const root = data.nodes.find(n => n.group === 'main') ?? data.nodes[0];
  const visited = new Set([root.id]);
  const kids: Record<string, string[]> = {};
  data.nodes.forEach(n => { kids[n.id] = []; });
  const queue = [root.id];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const nb of adj[cur] ?? []) {
      if (!visited.has(nb)) {
        visited.add(nb);
        kids[cur].push(nb);
        queue.push(nb);
      }
    }
  }

  const leaves: Record<string, number> = {};
  function countLeaves(id: string): number {
    if (!kids[id].length) { leaves[id] = 1; return 1; }
    leaves[id] = kids[id].reduce((s, k) => s + countLeaves(k), 0);
    return leaves[id];
  }
  countLeaves(root.id);

  const radii = [0, 260, 480, 690, 880];
  const pos: Record<string, { x: number; y: number }> = {};

  function place(id: string, from: number, to: number, depth: number) {
    const mid = (from + to) / 2;
    const r = radii[Math.min(depth, radii.length - 1)];
    pos[id] = depth === 0 ? { x: 0, y: 0 } : { x: Math.cos(mid) * r, y: Math.sin(mid) * r };
    const children = kids[id];
    if (!children.length) return;
    const total = leaves[id];
    let angle = from;
    for (const kid of children) {
      const share = (leaves[kid] / total) * (to - from);
      place(kid, angle, angle + share, depth + 1);
      angle += share;
    }
  }
  place(root.id, -Math.PI, Math.PI, 0);

  let fi = 0;
  data.nodes.forEach(n => {
    if (!pos[n.id]) {
      const a = (2 * Math.PI * fi++) / data.nodes.length;
      pos[n.id] = { x: Math.cos(a) * 950, y: Math.sin(a) * 950 };
    }
  });

  const flowNodes: Node[] = data.nodes.map(n => ({
    id: n.id,
    position: pos[n.id],
    data: { label: n.label, group: n.group },
    style: nodeStyle(n.group),
  }));

  const flowEdges: Edge[] = data.edges.map((e, i) => ({
    id: `e${i}-${e.source}-${e.target}`,
    source: e.source,
    target: e.target,
    label: e.label,
    markerEnd: { type: MarkerType.ArrowClosed, color: '#4a4a6e' },
    style: { stroke: '#4a4a6e', strokeWidth: 1.5 },
    labelStyle: { fill: '#64748b', fontSize: 10 },
    labelBgStyle: { fill: '#1e1e2e', fillOpacity: 0.8 },
  }));

  return { nodes: flowNodes, edges: flowEdges };
}

export default function MindMapPanel({ notebookId, notebookName, sources }: MindMapPanelProps) {
  const completedSources = sources.filter(s => s.status === 'completed');

  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(completedSources.map(s => s.id))
  );

  useEffect(() => {
    setSelectedIds(prev => {
      const completedIds = new Set(sources.filter(s => s.status === 'completed').map(s => s.id));
      const next = new Set<string>();
      completedIds.forEach(id => { next.add(id); });
      prev.forEach(id => { if (!completedIds.has(id)) next.delete(id); });
      return next;
    });
  }, [sources]);

  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [isLoading, setIsLoading]     = useState(false);
  const [error, setError]             = useState<string | null>(null);
  const [generated, setGenerated]     = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(true);

  // Focus / node panel
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(null);
  const [nodePanel, setNodePanel]         = useState<NodePanel | null>(null);

  // PNG export
  const flowRef = useRef<HTMLDivElement>(null);

  // Load saved mindmap on mount
  useEffect(() => {
    fetch(`/api/notebooks/${notebookId}/mindmap`)
      .then(r => r.ok ? r.json() : Promise.reject())
      .then((data: MindMapData) => {
        const { nodes: fn, edges: fe } = buildLayout(data);
        setNodes(fn);
        setEdges(fe);
        setGenerated(true);
      })
      .catch(() => {});
  }, [notebookId, setNodes, setEdges]);

  // Derive focused state
  const connectedIds = useMemo(() => {
    if (!focusedNodeId) return null;
    const ids = new Set([focusedNodeId]);
    edges.forEach(e => {
      if (e.source === focusedNodeId) ids.add(e.target);
      if (e.target === focusedNodeId) ids.add(e.source);
    });
    return ids;
  }, [focusedNodeId, edges]);

  const displayNodes = useMemo(() => {
    if (!connectedIds) return nodes;
    return nodes.map(n => ({
      ...n,
      style: { ...n.style, opacity: connectedIds.has(n.id) ? 1 : 0.12 },
    }));
  }, [nodes, connectedIds]);

  const displayEdges = useMemo(() => {
    if (!connectedIds) return edges;
    return edges.map(e => ({
      ...e,
      style: {
        ...e.style,
        opacity: (connectedIds.has(e.source) && connectedIds.has(e.target)) ? 1 : 0.07,
      },
    }));
  }, [edges, connectedIds]);

  // Source checklist handlers
  const toggleSource = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };
  const selectAll  = () => setSelectedIds(new Set(completedSources.map(s => s.id)));
  const selectNone = () => setSelectedIds(new Set());

  // Node click: focus + load source passages
  const handleNodeClick = useCallback(async (_: React.MouseEvent, node: Node) => {
    const nodeId = node.id;
    const label  = (node.data as { label: string }).label;

    if (focusedNodeId === nodeId) {
      setFocusedNodeId(null);
      setNodePanel(null);
      return;
    }

    setFocusedNodeId(nodeId);
    setNodePanel({ nodeId, label, chunks: [], loading: true });

    try {
      const res = await fetch(
        `/api/notebooks/${notebookId}/search?q=${encodeURIComponent(label)}&k=5`
      );
      const data = res.ok ? await res.json() : { results: [] };
      setNodePanel({ nodeId, label, chunks: data.results ?? [], loading: false });
    } catch {
      setNodePanel({ nodeId, label, chunks: [], loading: false });
    }
  }, [focusedNodeId, notebookId]);

  const handlePaneClick = useCallback(() => {
    setFocusedNodeId(null);
    setNodePanel(null);
  }, []);

  // Save as PNG
  const savePng = useCallback(async () => {
    if (!flowRef.current) return;
    try {
      const dataUrl = await toPng(flowRef.current, {
        backgroundColor: '#12121e',
        pixelRatio: 2,
      });
      const a = document.createElement('a');
      a.download = `${notebookName || 'mindmap'}.png`;
      a.href = dataUrl;
      a.click();
    } catch (e) {
      console.error('PNG export failed:', e);
    }
  }, [notebookName]);

  // Generate
  const generate = useCallback(async () => {
    if (selectedIds.size === 0) {
      setError('Select at least one source to generate a mind map.');
      return;
    }
    setIsLoading(true);
    setError(null);
    setFocusedNodeId(null);
    setNodePanel(null);
    try {
      const res = await fetch(`/api/notebooks/${notebookId}/mindmap`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source_ids: [...selectedIds] }),
      });
      if (!res.ok) {
        let msg = 'Failed to generate mind map';
        try { const d = await res.json(); msg = d.detail || msg; } catch {}
        throw new Error(msg);
      }
      const data: MindMapData = await res.json();
      const { nodes: fn, edges: fe } = buildLayout(data);
      setNodes(fn);
      setEdges(fe);
      setGenerated(true);
    } catch (err: any) {
      setError(err.message || 'Unknown error');
    } finally {
      setIsLoading(false);
    }
  }, [notebookId, selectedIds, setNodes, setEdges]);

  return (
    <div className="flex flex-col h-full bg-[#12121e]">

      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-[#2a2a3e] bg-[#1e1e2e]">
        <div className="flex items-center gap-2">
          <span>🗺️</span>
          <span className="text-sm font-medium text-white">Mind Map</span>
          {notebookName && <span className="text-xs text-gray-500">— {notebookName}</span>}
        </div>
        <div className="flex items-center gap-2">
          {generated && !isLoading && (
            <button
              onClick={savePng}
              title="Save as PNG"
              className="px-2.5 py-1 text-xs bg-[#2a2a3e] hover:bg-[#3a3a5e] text-gray-300 rounded transition-colors"
            >
              ⬇ PNG
            </button>
          )}
          <button
            onClick={generate}
            disabled={isLoading || selectedIds.size === 0}
            className="px-3 py-1 text-xs bg-blue-600 hover:bg-blue-700 disabled:bg-gray-700 disabled:cursor-not-allowed text-white rounded transition-colors"
          >
            {isLoading ? 'Generating…' : generated ? 'Regenerate' : 'Generate'}
          </button>
        </div>
      </div>

      {/* Quality note */}
      <div className="mx-4 mt-3 px-3 py-2 bg-yellow-900/20 border border-yellow-700/30 rounded text-xs text-yellow-400/80 leading-relaxed space-y-1">
        <p><strong>Note:</strong> The quality of mind map generation depends on your active LLM model. Larger, more capable models produce richer and more accurate concept maps.</p>
        <p><strong>Best models for mind mapping:</strong> Instruction-tuned models in the 7B–14B range work best:</p>
        <ul className="mt-1 space-y-0.5 pl-1">
          <li className="flex items-center gap-1.5"><span className="text-green-400 font-bold">✓</span><span className="text-white font-semibold">Mistral / Mixtral Instruct</span><span className="text-yellow-400/60">— top pick for JSON compliance</span></li>
          <li className="flex items-center gap-1.5"><span className="text-green-400 font-bold">✓</span><span className="text-white font-semibold">Qwen2.5-Instruct (7B / 14B)</span><span className="text-yellow-400/60">— very strong structured output</span></li>
          <li className="flex items-center gap-1.5"><span className="text-green-400 font-bold">✓</span><span className="text-white font-semibold">Llama 3.1 / 3.2 8B Instruct</span><span className="text-yellow-400/60">— reliable and fast</span></li>
        </ul>
        <p className="mt-1">Avoid base (non-instruct) models and anything under 4B — they tend to ignore the JSON schema and write prose instead.</p>
      </div>

      {/* Source selection */}
      <div className="mx-4 mt-3 bg-[#1e1e2e] border border-[#2a2a3e] rounded">
        <button
          onClick={() => setSourcesOpen(o => !o)}
          className="w-full flex items-center justify-between px-3 py-2 hover:bg-[#2a2a3e] transition-colors rounded"
        >
          <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
            Sources to include
            <span className="ml-2 font-normal text-gray-500 normal-case">
              ({selectedIds.size}/{completedSources.length} selected)
            </span>
          </span>
          <span className={`text-gray-500 text-xs transition-transform duration-200 ${sourcesOpen ? 'rotate-180' : ''}`}>▼</span>
        </button>

        {sourcesOpen && (
          <div className="px-3 pb-2">
            <div className="flex justify-end gap-2 mb-1.5">
              <button onClick={selectAll}  className="text-xs text-blue-400 hover:text-blue-300 transition-colors">All</button>
              <button onClick={selectNone} className="text-xs text-gray-500 hover:text-gray-300 transition-colors">None</button>
            </div>
            {sources.length === 0 ? (
              <p className="text-xs text-gray-500 italic">No sources in this notebook yet.</p>
            ) : (
              <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                {sources.map(src => {
                  const completed = src.status === 'completed';
                  return (
                    <label
                      key={src.id}
                      className={`flex items-center gap-2 px-2 py-1 rounded cursor-pointer transition-colors ${
                        completed ? 'hover:bg-[#2a2a3e]' : 'opacity-50 cursor-not-allowed'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selectedIds.has(src.id)}
                        disabled={!completed}
                        onChange={() => completed && toggleSource(src.id)}
                        className="accent-blue-500 w-3.5 h-3.5 flex-shrink-0"
                      />
                      <span className="text-sm flex-shrink-0">{getDocIcon(src.doc_type)}</span>
                      <span className="text-xs text-gray-300 truncate flex-1">{src.name}</span>
                      {!completed && (
                        <span className="text-xs text-yellow-500 flex-shrink-0">
                          {src.status === 'processing' ? '⋯ processing' : '✗ error'}
                        </span>
                      )}
                      {completed && src.chunk_count > 0 && (
                        <span className="text-xs text-gray-600 flex-shrink-0">{src.chunk_count} chunks</span>
                      )}
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Canvas + node panel */}
      <div className="flex flex-row flex-1 overflow-hidden mt-3 gap-0">

        {/* Flow canvas */}
        <div ref={flowRef} className="flex-1 relative">
          {!generated && !isLoading && !error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center text-gray-500 pointer-events-none z-10">
              <span className="text-5xl mb-4">🗺️</span>
              <p className="text-sm mb-1 text-gray-400">No mind map yet</p>
              <p className="text-xs">Select sources above and click <strong className="text-gray-300">Generate</strong>.</p>
            </div>
          )}

          {isLoading && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-gray-400 pointer-events-none z-10">
              <div className="flex gap-1 mb-4">
                <span className="w-2 h-2 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                <span className="w-2 h-2 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                <span className="w-2 h-2 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
              <p className="text-sm">Analyzing {selectedIds.size} source{selectedIds.size !== 1 ? 's' : ''} and building mind map…</p>
              <p className="text-xs text-gray-500 mt-1">This may take a moment depending on source size and model speed.</p>
            </div>
          )}

          {error && !isLoading && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center text-red-400 px-8 z-10">
              <span className="text-3xl mb-3">⚠️</span>
              <p className="text-sm mb-3">{error}</p>
              <button onClick={generate} className="text-xs text-blue-400 hover:underline">Try again</button>
            </div>
          )}

          {generated && !isLoading && (
            <ReactFlow
              nodes={displayNodes}
              edges={displayEdges}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onNodeClick={handleNodeClick}
              onPaneClick={handlePaneClick}
              fitView
              fitViewOptions={{ padding: 0.18 }}
              style={{ background: '#12121e', height: '100%', width: '100%' }}
            >
              <Controls style={{ background: '#1e1e2e', border: '1px solid #2a2a3e', borderRadius: '8px' }} />
              <MiniMap
                nodeColor={n => miniMapColor((n.data as any)?.group ?? '')}
                style={{ background: '#1e1e2e', border: '1px solid #2a2a3e', borderRadius: '8px' }}
                maskColor="rgba(18,18,30,0.75)"
              />
              <Background variant={BackgroundVariant.Dots} color="#2a2a3e" gap={18} size={1} />
            </ReactFlow>
          )}

          {focusedNodeId && (
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 text-xs text-gray-500 bg-[#1e1e2e] border border-[#2a2a3e] px-3 py-1 rounded-full pointer-events-none">
              Click node again or canvas to unfocus
            </div>
          )}
        </div>

        {/* Node source panel */}
        {nodePanel && (
          <div className="w-72 flex flex-col bg-[#1a1a2e] border-l border-[#2a2a3e] overflow-hidden">
            <div className="flex items-start justify-between px-3 pt-3 pb-2 border-b border-[#2a2a3e]">
              <div>
                <p className="text-xs font-semibold text-white leading-tight">{nodePanel.label}</p>
                <p className="text-xs text-gray-500 mt-0.5">Related passages</p>
              </div>
              <button
                onClick={() => { setNodePanel(null); setFocusedNodeId(null); }}
                className="text-gray-600 hover:text-gray-300 text-sm ml-2 flex-shrink-0 leading-none"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-3 py-2 space-y-3">
              {nodePanel.loading ? (
                <div className="flex items-center gap-2 text-xs text-gray-500 pt-2">
                  <span className="w-1.5 h-1.5 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="w-1.5 h-1.5 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="w-1.5 h-1.5 bg-blue-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                  <span>Searching…</span>
                </div>
              ) : nodePanel.chunks.length === 0 ? (
                <p className="text-xs text-gray-500 italic pt-2">No relevant passages found.</p>
              ) : (
                nodePanel.chunks.map((chunk, i) => (
                  <div key={chunk.id ?? i} className="bg-[#12121e] border border-[#2a2a3e] rounded p-2 space-y-1">
                    {chunk.metadata?.source && (
                      <p className="text-xs font-medium text-blue-400 truncate">
                        {getDocIcon(chunk.metadata.doc_type ?? '')} {chunk.metadata.source}
                      </p>
                    )}
                    <p className="text-xs text-gray-400 leading-relaxed whitespace-pre-line">{formatChunkText(chunk.text)}</p>
                    {chunk.distance != null && (
                      <p className="text-xs text-gray-600">
                        relevance: {(1 - chunk.distance).toFixed(2)}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
