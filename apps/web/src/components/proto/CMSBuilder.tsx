'use client';
import { useState } from 'react'
import {
  Type, Image as ImageIcon, AlignLeft, Minus, Layout, FormInput,
  Columns, Video, Star, ChevronDown, ChevronRight, Monitor, Smartphone,
  Layers, Settings, Eye, Undo2, Redo2, Save, Globe, Plus, Move,
  AlignCenter, AlignLeft as AlignLeftIcon, AlignRight, Bold, Italic,
  Palette, Link, Trash2, Copy
} from 'lucide-react'

// ─── Block Library ────────────────────────────────────────────────────────────
const BLOCK_CATEGORIES = [
  {
    label: 'Typography',
    blocks: [
      { id: 'h1', icon: Type, label: 'Heading', color: '#0d9488' },
      { id: 'text', icon: AlignLeft, label: 'Text', color: '#475569' },
    ],
  },
  {
    label: 'Media',
    blocks: [
      { id: 'image', icon: ImageIcon, label: 'Image', color: '#8b5cf6' },
      { id: 'video', icon: Video, label: 'Video', color: '#ec4899' },
    ],
  },
  {
    label: 'Layout',
    blocks: [
      { id: 'columns', icon: Columns, label: 'Columns', color: '#f59e0b' },
      { id: 'spacer', icon: Minus, label: 'Spacer', color: '#94a3b8' },
      { id: 'section', icon: Layout, label: 'Section', color: '#0ea5e9' },
    ],
  },
  {
    label: 'Dynamic',
    blocks: [
      { id: 'form', icon: FormInput, label: 'Dynamic Form', color: '#0d9488' },
      { id: 'feed', icon: Layers, label: 'Content Feed', color: '#0d9488' },
    ],
  },
]

const DYNAMIC_FORMS = [
  'Member Profile',
  'Tenant Inquiry',
  'Survey / Feedback',
  'Content Submission',
  'Service Request',
]

// ─── Canvas Blocks ─────────────────────────────────────────────────────────
type CanvasBlock = {
  id: string
  type: string
  label: string
  content?: string
  selected?: boolean
  children?: CanvasBlock[]
}

const INITIAL_CANVAS: CanvasBlock[] = [
  {
    id: 'b1', type: 'h1', label: 'Heading',
    content: 'Join the AlumniCommons Community',
  },
  {
    id: 'b2', type: 'text', label: 'Text',
    content: 'Connect with 50,000+ professionals, discover opportunities, and grow your career on AlumniCommons — the platform built for modern work.',
  },
  {
    id: 'b3', type: 'columns', label: 'Columns',
    children: [
      { id: 'b3a', type: 'image', label: 'Image', content: 'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?w=400&h=260&fit=crop&auto=format' },
      { id: 'b3b', type: 'text', label: 'Text', content: 'Our platform adapts to your workflow. Whether you are a freelancer, startup, or enterprise team, AlumniCommons scales with you.' },
    ],
  },
  {
    id: 'b4', type: 'form', label: 'Dynamic Form',
    content: 'Member Profile',
  },
  {
    id: 'b5', type: 'spacer', label: 'Spacer',
  },
]

// ─── Settings Panel ───────────────────────────────────────────────────────────
function ImageSettings({ block }: { block: CanvasBlock }) {
  return (
    <div className="space-y-4">
      <div>
        <label className="text-xs font-semibold text-[#94a3b8] uppercase tracking-wider block mb-1.5">Image Source</label>
        <div className="border border-[#e2e8f0] rounded-lg overflow-hidden mb-2">
          <img src={block.content} alt="Selected" className="w-full h-28 object-cover bg-slate-100" />
        </div>
        <button className="w-full h-8 border border-dashed border-[#0d9488] rounded-lg text-xs font-medium text-[#0d9488] hover:bg-[#f0fdfa] transition-colors">
          Replace Image
        </button>
      </div>
      <div>
        <label className="text-xs font-semibold text-[#94a3b8] uppercase tracking-wider block mb-1.5">Alt Text</label>
        <input className="w-full h-8 px-3 text-xs rounded-lg border border-[#e2e8f0] bg-[#f8fafc] focus:outline-none focus:border-[#0d9488]" placeholder="Describe the image…" />
      </div>
      <div>
        <label className="text-xs font-semibold text-[#94a3b8] uppercase tracking-wider block mb-1.5">Layout</label>
        <div className="grid grid-cols-3 gap-1">
          {['Fill', 'Fit', 'Crop'].map(v => (
            <button key={v} className={`h-7 rounded text-xs font-medium border transition-colors
              ${v === 'Fill' ? 'bg-[#0d9488] text-white border-[#0d9488]' : 'bg-white text-[#475569] border-[#e2e8f0] hover:bg-[#f1f5f9]'}`}>
              {v}
            </button>
          ))}
        </div>
      </div>
      <div>
        <label className="text-xs font-semibold text-[#94a3b8] uppercase tracking-wider block mb-1.5">Border Radius</label>
        <div className="flex items-center gap-2">
          <input type="range" min="0" max="24" defaultValue="8" className="flex-1 accent-[#0d9488]" />
          <span className="text-xs font-mono text-[#475569] w-8 text-right">8px</span>
        </div>
      </div>
      <div>
        <label className="text-xs font-semibold text-[#94a3b8] uppercase tracking-wider block mb-1.5">Opacity</label>
        <div className="flex items-center gap-2">
          <input type="range" min="0" max="100" defaultValue="100" className="flex-1 accent-[#0d9488]" />
          <span className="text-xs font-mono text-[#475569] w-8 text-right">100%</span>
        </div>
      </div>
    </div>
  )
}

function DynamicFormSettings({ block, onChange }: { block: CanvasBlock; onChange: (content: string) => void }) {
  const selectedForm = block.content || DYNAMIC_FORMS[0]

  return (
    <div className="space-y-4">
      <div className="p-3 bg-[#f0fdfa] border border-[#99f6e4] rounded-lg">
        <p className="text-xs text-[#0f766e] font-medium">Dynamic Form Block</p>
        <p className="text-xs text-[#0f766e]/70 mt-0.5">Renders a JSON-schema form. Zero hardcoded fields.</p>
      </div>
      <div>
        <label className="text-xs font-semibold text-[#94a3b8] uppercase tracking-wider block mb-1.5">Select Form Schema</label>
        <div className="relative">
          <select
            value={selectedForm}
            onChange={e => onChange(e.target.value)}
            className="w-full h-9 pl-3 pr-8 text-xs rounded-lg border border-[#e2e8f0] bg-white appearance-none focus:outline-none focus:border-[#0d9488]"
          >
            {DYNAMIC_FORMS.map(f => <option key={f}>{f}</option>)}
          </select>
          <ChevronDown size={12} className="absolute right-2.5 top-3 text-[#94a3b8] pointer-events-none" />
        </div>
      </div>
      <div>
        <label className="text-xs font-semibold text-[#94a3b8] uppercase tracking-wider block mb-2">Form Preview</label>
        <div className="border border-[#e2e8f0] rounded-lg p-3 space-y-2 bg-[#f8fafc]">
          {['Full Name', 'Email Address', 'Professional Title', 'Bio'].map((f, i) => (
            <div key={f} className="flex items-center gap-2">
              <div className="flex-1 h-7 rounded border border-[#e2e8f0] bg-white px-2 text-xs text-[#94a3b8] flex items-center">{f}</div>
              {i === 3 && <span className="text-xs text-[#94a3b8] font-mono">textarea</span>}
            </div>
          ))}
        </div>
      </div>
      <div>
        <label className="text-xs font-semibold text-[#94a3b8] uppercase tracking-wider block mb-1.5">Submit Button Label</label>
        <input className="w-full h-8 px-3 text-xs rounded-lg border border-[#e2e8f0] bg-[#f8fafc] focus:outline-none focus:border-[#0d9488]" defaultValue="Submit" />
      </div>
      <div>
        <label className="text-xs font-semibold text-[#94a3b8] uppercase tracking-wider block mb-1.5">On Submit</label>
        <div className="relative">
          <select className="w-full h-9 pl-3 pr-8 text-xs rounded-lg border border-[#e2e8f0] bg-white appearance-none focus:outline-none focus:border-[#0d9488]">
            <option>Redirect to profile</option>
            <option>Show success message</option>
            <option>Trigger webhook</option>
          </select>
          <ChevronDown size={12} className="absolute right-2.5 top-3 text-[#94a3b8] pointer-events-none" />
        </div>
      </div>
    </div>
  )
}

function TextSettings() {
  return (
    <div className="space-y-4">
      <div>
        <label className="text-xs font-semibold text-[#94a3b8] uppercase tracking-wider block mb-1.5">Typography</label>
        <div className="space-y-2">
          <div className="relative">
            <select className="w-full h-8 pl-3 pr-8 text-xs rounded-lg border border-[#e2e8f0] bg-white appearance-none focus:outline-none focus:border-[#0d9488]">
              <option>DM Sans</option>
              <option>DM Mono</option>
            </select>
            <ChevronDown size={12} className="absolute right-2.5 top-2.5 text-[#94a3b8] pointer-events-none" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="relative">
              <select className="w-full h-8 pl-3 pr-8 text-xs rounded-lg border border-[#e2e8f0] bg-white appearance-none focus:outline-none focus:border-[#0d9488]">
                <option>16px</option>
                <option>14px</option>
                <option>18px</option>
                <option>20px</option>
                <option>24px</option>
              </select>
              <ChevronDown size={12} className="absolute right-2.5 top-2.5 text-[#94a3b8] pointer-events-none" />
            </div>
            <div className="relative">
              <select className="w-full h-8 pl-3 pr-8 text-xs rounded-lg border border-[#e2e8f0] bg-white appearance-none focus:outline-none focus:border-[#0d9488]">
                <option>Regular</option>
                <option>Medium</option>
                <option>Semibold</option>
                <option>Bold</option>
              </select>
              <ChevronDown size={12} className="absolute right-2.5 top-2.5 text-[#94a3b8] pointer-events-none" />
            </div>
          </div>
          <div className="flex gap-1">
            {[Bold, Italic, AlignLeftIcon, AlignCenter, AlignRight].map((Icon, i) => (
              <button key={i} className={`flex-1 h-7 rounded border flex items-center justify-center transition-colors
                ${i === 2 ? 'bg-[#0d9488] text-white border-[#0d9488]' : 'bg-white text-[#475569] border-[#e2e8f0] hover:bg-[#f1f5f9]'}`}>
                <Icon size={13} />
              </button>
            ))}
          </div>
        </div>
      </div>
      <div>
        <label className="text-xs font-semibold text-[#94a3b8] uppercase tracking-wider block mb-1.5">Color</label>
        <div className="flex gap-2">
          <div className="w-8 h-8 rounded-lg border border-[#e2e8f0] bg-[#0f172a] cursor-pointer" />
          <input className="flex-1 h-8 px-3 text-xs font-mono rounded-lg border border-[#e2e8f0] bg-[#f8fafc] focus:outline-none focus:border-[#0d9488]" defaultValue="#0F172A" />
        </div>
      </div>
      <div>
        <label className="text-xs font-semibold text-[#94a3b8] uppercase tracking-wider block mb-1.5">Spacing</label>
        <div className="grid grid-cols-2 gap-2">
          {['Margin Top', 'Margin Bottom'].map(l => (
            <div key={l}>
              <p className="text-xs text-[#94a3b8] mb-1">{l}</p>
              <input type="number" defaultValue="16" className="w-full h-7 px-2 text-xs rounded-lg border border-[#e2e8f0] bg-[#f8fafc] focus:outline-none focus:border-[#0d9488]" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// ─── Canvas Block Render ──────────────────────────────────────────────────────
function CanvasBlockItem({
  block, selected, onSelect, onDuplicate, onDelete, isMobile,
}: {
  block: CanvasBlock; selected: boolean; onSelect: () => void; onDuplicate: () => void; onDelete: () => void; isMobile: boolean
}) {
  const ring = `outline outline-2 outline-[#0d9488] outline-offset-2`

  if (block.type === 'h1') return (
    <div onClick={onSelect} className={`relative group rounded ${selected ? ring : 'hover:outline hover:outline-1 hover:outline-[#0d9488]/30 hover:outline-offset-2 cursor-pointer'}`}>
      {selected && <BlockActions onDuplicate={onDuplicate} onDelete={onDelete} />}
      <h1 className={`${isMobile ? 'text-2xl' : 'text-4xl'} font-bold text-[#0f172a] leading-tight`}>{block.content}</h1>
    </div>
  )

  if (block.type === 'text') return (
    <div onClick={onSelect} className={`relative group rounded ${selected ? ring : 'hover:outline hover:outline-1 hover:outline-[#0d9488]/30 hover:outline-offset-2 cursor-pointer'}`}>
      {selected && <BlockActions onDuplicate={onDuplicate} onDelete={onDelete} />}
      <p className="text-sm text-[#475569] leading-relaxed">{block.content}</p>
    </div>
  )

  if (block.type === 'image') return (
    <div onClick={onSelect} className={`relative group rounded overflow-hidden ${selected ? ring : 'hover:outline hover:outline-1 hover:outline-[#0d9488]/30 hover:outline-offset-2 cursor-pointer'}`}>
      {selected && <BlockActions onDuplicate={onDuplicate} onDelete={onDelete} />}
      <img src={block.content} alt="" className="w-full h-48 object-cover bg-slate-100 rounded-lg" />
    </div>
  )

  if (block.type === 'columns') return (
    <div onClick={onSelect} className={`relative group rounded ${selected ? ring : 'hover:outline hover:outline-1 hover:outline-[#0d9488]/30 hover:outline-offset-2 cursor-pointer'}`}>
      {selected && <BlockActions label="Columns" onDuplicate={onDuplicate} onDelete={onDelete} />}
      <div className={`grid gap-4 ${isMobile ? 'grid-cols-1' : 'grid-cols-2'}`}>
        {block.children?.map(child => (
          <CanvasBlockItem key={child.id} block={child} selected={false} onSelect={() => {}} onDuplicate={() => {}} onDelete={() => {}} isMobile={isMobile} />
        ))}
      </div>
    </div>
  )

  if (block.type === 'form') return (
    <div onClick={onSelect} className={`relative group rounded-xl border-2 border-dashed border-[#0d9488]/30 bg-[#f0fdfa] p-4 ${selected ? ring : 'hover:border-[#0d9488]/60 cursor-pointer'}`}>
      {selected && <BlockActions label="Dynamic Form" onDuplicate={onDuplicate} onDelete={onDelete} />}
      <div className="flex items-center gap-2 mb-3">
        <FormInput size={14} className="text-[#0d9488]" />
        <span className="text-xs font-semibold text-[#0f766e]">Dynamic Form — {block.content}</span>
        <span className="ml-auto text-xs font-mono text-[#0f766e]/60 bg-[#0d9488]/10 rounded px-1.5 py-0.5">schema-driven</span>
      </div>
      <div className="space-y-2">
        {['Full Name *', 'Email Address *', 'Professional Title', 'Bio'].map(f => (
          <div key={f} className="h-8 rounded-lg border border-[#0d9488]/20 bg-white flex items-center px-3">
            <span className="text-xs text-[#94a3b8]">{f}</span>
          </div>
        ))}
        <div className="h-8 bg-[#0d9488] rounded-lg flex items-center justify-center mt-3">
          <span className="text-xs font-medium text-white">Submit</span>
        </div>
      </div>
    </div>
  )

  if (block.type === 'spacer') return (
    <div onClick={onSelect} className={`relative group rounded ${selected ? ring : 'hover:outline hover:outline-1 hover:outline-[#0d9488]/30 hover:outline-offset-2 cursor-pointer'}`}>
      {selected && <BlockActions label="Spacer" onDuplicate={onDuplicate} onDelete={onDelete} />}
      <div className="h-8 border border-dashed border-[#e2e8f0] rounded flex items-center justify-center">
        <span className="text-xs text-[#94a3b8]">Spacer · 32px</span>
      </div>
    </div>
  )

  return null
}

function BlockActions({ label, onDuplicate, onDelete }: { label?: string; onDuplicate: () => void; onDelete: () => void }) {
  return (
    <div onClick={event => event.stopPropagation()} className="absolute -top-7 left-0 flex items-center gap-1 z-10">
      {label && <span className="text-xs font-medium bg-[#0d9488] text-white px-2 py-0.5 rounded">{label}</span>}
      <div className="flex items-center bg-white border border-[#e2e8f0] rounded shadow-sm">
        <span className="p-1 text-[#94a3b8]" title="Drag to reorder"><Move size={12} /></span>
        <button type="button" onClick={onDuplicate} aria-label="Duplicate block" className="p-1 hover:bg-[#f1f5f9] text-[#475569]"><Copy size={12} /></button>
        <button type="button" onClick={onDelete} aria-label="Delete block" className="p-1 hover:bg-[#fef2f2] text-[#ef4444]"><Trash2 size={12} /></button>
      </div>
    </div>
  )
}

// ─── Main Builder ─────────────────────────────────────────────────────────────
export default function CMSBuilder() {
  const [selectedId, setSelectedId] = useState<string | null>('b4')
  const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile'>('desktop')
  const [expandedCat, setExpandedCat] = useState<string[]>(['Typography', 'Layout', 'Dynamic'])
  const [canvas, setCanvas] = useState<CanvasBlock[]>(INITIAL_CANVAS)
  const [history, setHistory] = useState<CanvasBlock[][]>([])
  const [future, setFuture] = useState<CanvasBlock[][]>([])
  const [notice, setNotice] = useState<string | null>(null)

  const selected = (() => {
    for (const b of canvas) {
      if (b.id === selectedId) return b
      if (b.children) for (const c of b.children) if (c.id === selectedId) return c
    }
    return null
  })()

  function toggleCat(label: string) {
    setExpandedCat(prev => prev.includes(label) ? prev.filter(l => l !== label) : [...prev, label])
  }

  function commitCanvas(next: CanvasBlock[]) {
    setHistory(current => [...current, canvas])
    setFuture([])
    setCanvas(next)
  }

  function addBlock(type: string, label?: string) {
    const id = `b${Date.now()}`
    const content = type === 'h1' ? 'New heading' : type === 'text' ? 'Start writing your content here.' : type === 'image' ? 'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?w=800&h=480&fit=crop&auto=format' : type === 'form' ? 'Contact Form' : undefined
    commitCanvas([...canvas, { id, type, label: label || type, content }])
    setSelectedId(id)
  }

  function duplicateBlock(block: CanvasBlock) {
    const copy = { ...block, id: `b${Date.now()}`, label: `${block.label} copy`, children: block.children?.map(child => ({ ...child, id: `${child.id}-${Date.now()}` })) }
    commitCanvas([...canvas, copy])
    setSelectedId(copy.id)
  }

  function deleteBlock(id: string) {
    commitCanvas(canvas.filter(block => block.id !== id))
    setSelectedId(null)
  }

  function updateBlockContent(id: string, content: string) {
    commitCanvas(canvas.map(block => block.id === id ? { ...block, content } : block))
  }

  function undo() {
    const previous = history.at(-1)
    if (!previous) return setNotice('Nothing to undo.')
    setFuture(current => [canvas, ...current])
    setHistory(current => current.slice(0, -1))
    setCanvas(previous)
    setSelectedId(null)
  }

  function redo() {
    const next = future[0]
    if (!next) return setNotice('Nothing to redo.')
    setHistory(current => [...current, canvas])
    setFuture(current => current.slice(1))
    setCanvas(next)
    setSelectedId(null)
  }

  return (
    <div className="flex h-full bg-[#f1f5f9] overflow-hidden" style={{ fontFamily: 'var(--font-sans)' }}>
      {/* Left — Block Library */}
      <aside className="hidden w-48 bg-white border-r border-[#e2e8f0] md:flex flex-col shrink-0">
        <div className="h-11 border-b border-[#e2e8f0] flex items-center px-3 gap-2 shrink-0">
          <Layers size={13} className="text-[#0d9488]" />
          <span className="text-xs font-semibold text-[#0f172a]">Blocks</span>
        </div>
        <div className="flex-1 overflow-y-auto py-2">
          {BLOCK_CATEGORIES.map(cat => (
            <div key={cat.label}>
              <button
                onClick={() => toggleCat(cat.label)}
                className="w-full flex items-center justify-between px-3 py-1.5 text-xs font-bold text-[#94a3b8] uppercase tracking-wider hover:text-[#475569] transition-colors"
              >
                {cat.label}
                <ChevronRight size={9} className={`transition-transform ${expandedCat.includes(cat.label) ? 'rotate-90' : ''}`} />
              </button>
              {expandedCat.includes(cat.label) && (
                <div className="grid grid-cols-2 gap-1.5 px-2 pb-2">
                  {cat.blocks.map(block => (
                    <button
                      key={block.id}
                      type="button"
                      onClick={() => addBlock(block.id, block.label)}
                      className="flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-lg border border-[#e2e8f0] bg-[#f8fafc] hover:border-[#0d9488]/50 hover:bg-[#f0fdfa] cursor-grab active:cursor-grabbing transition-all group"
                    >
                      <block.icon size={16} style={{ color: block.color }} />
                      <span className="text-xs font-medium text-[#475569] group-hover:text-[#0d9488] leading-tight text-center">{block.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </aside>

      {/* Center — Canvas */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Toolbar */}
        <div className="h-11 bg-white border-b border-[#e2e8f0] flex items-center px-4 gap-3 shrink-0">
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={undo} aria-label="Undo" className="p-1.5 rounded hover:bg-[#f1f5f9] text-[#b0bec5] hover:text-[#475569] transition-colors"><Undo2 size={13} /></button>
            <button type="button" onClick={redo} aria-label="Redo" className="p-1.5 rounded hover:bg-[#f1f5f9] text-[#b0bec5] hover:text-[#475569] transition-colors"><Redo2 size={13} /></button>
          </div>

          <div className="mx-auto flex items-center bg-[#f1f5f9] rounded-lg p-0.5 gap-0.5">
            {([['desktop', Monitor, 'Desktop'], ['mobile', Smartphone, 'Mobile']] as const).map(([mode, Icon, label]) => (
              <button
                key={mode}
                onClick={() => setPreviewMode(mode)}
                className={`flex items-center gap-1.5 px-3 h-6 rounded-md text-xs font-medium transition-all ${previewMode === mode ? 'bg-white text-[#0f172a] shadow-sm' : 'text-[#94a3b8] hover:text-[#475569]'}`}
              >
                <Icon size={12} /> {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {notice && <button type="button" onClick={() => setNotice(null)} className="hidden xl:block max-w-56 truncate text-xs text-teal-700" title="Dismiss status">{notice}</button>}
            <button type="button" onClick={() => setNotice(`Previewing ${canvas.length} blocks in ${previewMode} mode.`)} className="flex items-center gap-1.5 px-3 h-7 rounded-lg border border-[#e2e8f0] text-xs font-medium text-[#475569] hover:bg-[#f1f5f9] transition-colors">
              <Eye size={12} /> Preview
            </button>
            <button type="button" onClick={() => setNotice("Published locally — the schema is ready to sync through the existing backend.")} className="flex items-center gap-1.5 px-3 h-7 rounded-lg bg-[#0d9488] text-white text-xs font-semibold hover:bg-[#0f766e] transition-colors">
              <Globe size={12} /> Publish
            </button>
          </div>
        </div>

        {/* Canvas Area */}
        <div className="flex-1 overflow-auto flex items-start justify-center p-4 sm:p-8" style={{ background: 'radial-gradient(circle at 50% 0%, #e2e8f0 0%, #cbd5e1 100%)' }}>
          <div
            className={`bg-white transition-all duration-300 ${previewMode === 'mobile' ? 'w-[390px] rounded-[32px] overflow-hidden border-4 border-[#94a3b8] shadow-2xl' : 'w-full max-w-2xl rounded-2xl shadow-lg border border-[#e2e8f0]'}`}
          >
            {previewMode === 'desktop' && (
              <div className="h-9 border-b border-[#e2e8f0] flex items-center px-3 gap-2 bg-[#f8fafc] rounded-t-2xl">
                {['#ef4444', '#f59e0b', '#22c55e'].map(c => (
                  <div key={c} className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: c }} />
                ))}
                <div className="flex-1 mx-3 h-5 rounded-full bg-[#e2e8f0] flex items-center justify-center gap-1.5">
                  <div className="w-2 h-2 rounded-full bg-[#94a3b8]" />
                  <span className="text-xs text-[#94a3b8] font-mono">alumnicommons.io/landing</span>
                </div>
              </div>
            )}
            <div className="p-8 space-y-5">
              {canvas.map(block => (
                <div key={block.id} className="relative pt-6">
                  <CanvasBlockItem
                    block={block}
                    selected={selectedId === block.id}
                    onSelect={() => setSelectedId(block.id)}
                    onDuplicate={() => duplicateBlock(block)}
                    onDelete={() => deleteBlock(block.id)}
                    isMobile={previewMode === 'mobile'}
                  />
                </div>
              ))}
              <button type="button" onClick={() => addBlock('text', 'Text')} className="h-10 w-full border-2 border-dashed border-[#e2e8f0] rounded-xl flex items-center justify-center hover:border-[#0d9488]/40 hover:bg-[#f0fdfa] transition-colors cursor-pointer group">
                <span className="text-xs text-[#94a3b8] group-hover:text-[#0d9488] flex items-center gap-1 font-medium"><Plus size={12} /> Drop a block here</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Right — Contextual Settings */}
      <aside className="hidden w-60 bg-white border-l border-[#e2e8f0] xl:flex flex-col shrink-0">
        <div className="h-11 border-b border-[#e2e8f0] flex items-center px-3 gap-2 shrink-0">
          <Settings size={13} className="text-[#0d9488]" />
          <span className="text-xs font-semibold text-[#0f172a]">
            {selected ? `${selected.label}` : 'Settings'}
          </span>
        </div>
        <div className="flex-1 overflow-y-auto p-4">
          {!selected && (
            <div className="flex flex-col items-center gap-2 py-12 text-center">
              <Settings size={24} className="text-[#e2e8f0]" />
              <p className="text-xs text-[#94a3b8]">Select a block on the canvas to edit its settings</p>
            </div>
          )}
          {selected?.type === 'image' && <ImageSettings block={selected} />}
          {selected?.type === 'form' && <DynamicFormSettings block={selected} onChange={content => updateBlockContent(selected.id, content)} />}
          {(selected?.type === 'text' || selected?.type === 'h1') && <TextSettings />}
          {selected?.type === 'columns' && (
            <div className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-[#94a3b8] uppercase tracking-wider block mb-1.5">Columns Count</label>
                <div className="grid grid-cols-3 gap-1">
                  {['1', '2', '3'].map(v => (
                    <button key={v} className={`h-8 rounded border text-sm font-medium transition-colors ${v === '2' ? 'bg-[#0d9488] text-white border-[#0d9488]' : 'bg-white text-[#475569] border-[#e2e8f0] hover:bg-[#f1f5f9]'}`}>{v}</button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-[#94a3b8] uppercase tracking-wider block mb-1.5">Column Gap</label>
                <input type="range" min="0" max="64" defaultValue="16" className="w-full accent-[#0d9488]" />
              </div>
            </div>
          )}
          {selected?.type === 'spacer' && (
            <div>
              <label className="text-xs font-semibold text-[#94a3b8] uppercase tracking-wider block mb-1.5">Height</label>
              <div className="flex items-center gap-2">
                <input type="range" min="8" max="128" defaultValue="32" className="flex-1 accent-[#0d9488]" />
                <span className="text-xs font-mono text-[#475569] w-8">32px</span>
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  )
}
