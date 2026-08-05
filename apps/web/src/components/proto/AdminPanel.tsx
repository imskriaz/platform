'use client';
import React, { useState } from 'react'
import {
  LayoutDashboard, Network, Globe, Users, FileText,
  HardDrive, Activity, ChevronDown, ChevronRight,
  ToggleRight, Upload, Plus, Trash2, Edit3, Eye,
  Check, GripVertical, Search, Filter, Copy,
  Briefcase, Calendar, MessageSquare, Star, Zap, Shield, Database,
  Layers, FormInput, Link2, Bell, Code, ExternalLink, AlignLeft,
  X, ArrowUpDown, Save, Settings, Image as ImageIcon, Hash,
  UserPlus, Mail, Phone, Building2,
  ChevronLeft, Bold, Italic, Heading1, Heading2, List, ListOrdered,
  Quote, Link as LinkIcon, ImagePlus, Minus, AlignCenter, MoreHorizontal,
  Clock, Tag, Globe2, Trash,
} from 'lucide-react'
import { Btn, Badge } from './DesignSystem'
import { DatabaseBrowser } from './DatabaseBrowser'

// ─── Shared ────────────────────────────────────────────────────────────────────
function Modal({ title, onClose, children, footer }: {
  title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 shrink-0">
          <h2 className="text-sm font-bold text-slate-900">{title}</h2>
          <button onClick={onClose} className="grid h-7 w-7 place-items-center rounded-full hover:bg-slate-100 text-slate-400 transition-colors">
            <X size={15} />
          </button>
        </div>
        <div className="overflow-y-auto flex-1 p-5">{children}</div>
        {footer && <div className="px-5 py-4 border-t border-slate-100 flex justify-end gap-2 shrink-0">{footer}</div>}
      </div>
    </div>
  )
}

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider block mb-1.5">
        {label}{required && <span className="text-red-400 ml-0.5">*</span>}
      </label>
      {children}
    </div>
  )
}

const input = "w-full h-9 px-3 text-sm rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500 transition-colors"
const select = "w-full h-9 pl-3 pr-8 text-sm rounded-lg border border-slate-200 bg-white appearance-none focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500 transition-colors"
const textarea = "w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500 transition-colors resize-none"

// ─── Data ──────────────────────────────────────────────────────────────────────
type Network = { id: number; name: string; plan: string; users: number; status: string; storage: string; created: string; domain: string; color: string }
const INIT_NETWORKS: Network[] = [
  { id: 1, name: 'AlumniCommons Global Professional Network', plan: 'Enterprise (10-Yr Stack)', users: 12400, status: 'Active', storage: '124 GB', created: '2026-01-15', domain: 'main.localhost', color: '#0d9488' },
  { id: 2, name: 'Alpha AI Innovations', plan: 'Pro (RLS Partition 2)', users: 4800, status: 'Active', storage: '48 GB', created: '2026-03-22', domain: 'alpha.localhost', color: '#8b5cf6' },
  { id: 3, name: 'Beta Systems Enterprise', plan: 'Pro (RLS Partition 3)', users: 3200, status: 'Active', storage: '31 GB', created: '2026-06-01', domain: 'beta.localhost', color: '#ec4899' },
]

type Member = { id: number; name: string; email: string; role: string; joined: string; status: string }
const INIT_MEMBERS: Member[] = [
  { id: 1, name: 'Alex Mercer', email: 'alex.mercer@alumnicommons.io', role: 'Principal Architect', joined: 'Jan 15, 2026', status: 'Active' },
  { id: 2, name: 'Sarah Jenkins', email: 'sarah.jenkins@techcorp.com', role: 'VP of Engineering', joined: 'Feb 3, 2026', status: 'Active' },
  { id: 3, name: 'David Chen', email: 'david.chen@aistudio.org', role: 'AI Research Lead', joined: 'Mar 20, 2026', status: 'Active' },
  { id: 4, name: 'Elena Rostova', email: 'lead.ai@alpha.localhost', role: 'Chief AI Architect', joined: 'Apr 8, 2026', status: 'Active' },
  { id: 5, name: 'Arthur Pendelton', email: 'ciso@beta.localhost', role: 'VP Cyber Security', joined: 'May 2, 2026', status: 'Active' },
]

type Page = { id: number; title: string; slug: string; status: string; updated: string; author: string; template: string }
const INIT_PAGES: Page[] = [
  { id: 1, title: 'Home Dashboard', slug: '/', status: 'Published', updated: 'Aug 4, 2026', author: 'Alex Mercer', template: 'Landing' },
  { id: 2, title: 'Network Directory', slug: '/directory', status: 'Published', updated: 'Aug 4, 2026', author: 'Sarah Jenkins', template: 'Default' },
  { id: 3, title: 'Content Workflows', slug: '/content', status: 'Published', updated: 'Aug 4, 2026', author: 'David Chen', template: 'Form' },
  { id: 4, title: 'Multi-Tenant Governance', slug: '/admin', status: 'Published', updated: 'Aug 4, 2026', author: 'Alex Mercer', template: 'Default' },
]

type Post = { id: number; title: string; category: string; status: string; published: string; author: string; views: number }
const INIT_POSTS: Post[] = [
  { id: 1, title: 'Scaling Modular Monoliths with Go & PostgreSQL RLS', category: 'Tech Article (type_def)', status: 'Published', published: 'Aug 4, 2026', author: 'Alex Mercer', views: 2841 },
  { id: 2, title: 'Global Developer Summit 2026', category: 'Live Event (type_def)', status: 'Published', published: 'Aug 4, 2026', author: 'Sarah Jenkins', views: 1204 },
  { id: 3, title: 'Staff Backend Systems Engineer (Go & PostgreSQL)', category: 'Job Listing (type_def)', status: 'Published', published: 'Aug 4, 2026', author: 'David Chen', views: 948 },
]

const MODULES = [
  { id: 'directory', label: 'Member Directory', desc: 'Member profiles, search, and dynamic entity fields', enabled: true, icon: Users },
  { id: 'discussions', label: 'Community Feed', desc: 'Post types, feed streams, and entity link engagement', enabled: true, icon: MessageSquare },
  { id: 'messaging', label: 'Direct Messaging', desc: 'Real-time member-to-member messaging', enabled: true, icon: MessageSquare },
  { id: 'reviews', label: 'Endorsements & Reputation', desc: 'Member reputation and skill endorsements', enabled: false, icon: Star },
  { id: 'cms', label: 'Website Builder', desc: 'Visual page builder for network sites', enabled: true, icon: Globe },
  { id: 'api', label: 'Developer API', desc: 'REST and GraphQL API access with rate limits', enabled: true, icon: Code },
  { id: 'sso', label: 'SSO / SAML', desc: 'Enterprise single sign-on integration', enabled: false, icon: Shield },
  { id: 'audit', label: 'Audit & Outbox Logs', desc: 'Outbox event stream and tenant compliance audit log', enabled: true, icon: Database },
]

const FIELD_TYPES = [
  { id: 'text', label: 'Short Text', icon: FileText, color: '#0d9488' },
  { id: 'textarea', label: 'Long Text', icon: AlignLeft, color: '#0d9488' },
  { id: 'number', label: 'Number', icon: Hash, color: '#8b5cf6' },
  { id: 'select', label: 'Dropdown', icon: ChevronDown, color: '#f59e0b' },
  { id: 'multi', label: 'Multi-Select', icon: Layers, color: '#f59e0b' },
  { id: 'date', label: 'Date Picker', icon: Calendar, color: '#0ea5e9' },
  { id: 'file', label: 'File Upload', icon: Upload, color: '#ec4899' },
  { id: 'url', label: 'URL', icon: Link2, color: '#475569' },
  { id: 'toggle', label: 'Toggle', icon: ToggleRight, color: '#22c55e' },
  { id: 'entity_link', label: 'Entity Link (Dynamic Relationship)', icon: Link2, color: '#0d9488' },
  { id: 'relation', label: 'Relation', icon: Database, color: '#94a3b8' },
]

type FormField = { id: string; label: string; type: string; required: boolean; width: 'full' | 'half' | 'third' }
const INIT_FIELDS: FormField[] = [
  { id: 'f1', label: 'Full Name', type: 'text', required: true, width: 'full' },
  { id: 'f2', label: 'Email Address', type: 'text', required: true, width: 'half' },
  { id: 'f3', label: 'Phone Number', type: 'text', required: false, width: 'half' },
  { id: 'f4', label: 'Role / Title', type: 'text', required: false, width: 'half' },
  { id: 'f5', label: 'Employment Type', type: 'select', required: true, width: 'half' },
  { id: 'f6', label: 'Bio', type: 'textarea', required: false, width: 'full' },
]

// ─── Network Modals ────────────────────────────────────────────────────────────
function NetworkFormModal({ initial, onClose, onSave }: {
  initial?: Partial<Network>; onClose: () => void; onSave: (n: Omit<Network, 'id'>) => void
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [domain, setDomain] = useState(initial?.domain ?? '')
  const [plan, setPlan] = useState(initial?.plan ?? 'Starter')
  const [color, setColor] = useState(initial?.color ?? '#0d9488')
  const [status, setStatus] = useState(initial?.status ?? 'Active')
  const isEdit = !!initial?.id
  return (
    <Modal
      title={isEdit ? `Edit Network — ${initial?.name}` : 'New Network'}
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose} className="h-8 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors">Cancel</button>
          <button
            onClick={() => { if (!name.trim()) return; onSave({ name, domain, plan, color, status, users: initial?.users ?? 0, storage: initial?.storage ?? '0 GB', created: initial?.created ?? new Date().toISOString().slice(0, 10) }); onClose() }}
            className="h-8 px-4 rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 transition-colors flex items-center gap-1.5"
          >
            <Save size={12} /> {isEdit ? 'Save changes' : 'Create network'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Network name" required>
          <input className={input} value={name} onChange={e => setName(e.target.value)} placeholder="e.g. AlumniCommons Global Professional Network" autoFocus />
        </Field>
        <Field label="Custom domain">
          <input className={input} value={domain} onChange={e => setDomain(e.target.value)} placeholder="community.yourdomain.io" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Plan">
            <div className="relative">
              <select className={select} value={plan} onChange={e => setPlan(e.target.value)}>
                <option>Starter</option><option>Pro</option><option>Enterprise</option>
              </select>
              <ChevronDown size={12} className="absolute right-2.5 top-3 text-slate-400 pointer-events-none" />
            </div>
          </Field>
          <Field label="Status">
            <div className="relative">
              <select className={select} value={status} onChange={e => setStatus(e.target.value)}>
                <option>Active</option><option>Suspended</option><option>Archived</option>
              </select>
              <ChevronDown size={12} className="absolute right-2.5 top-3 text-slate-400 pointer-events-none" />
            </div>
          </Field>
        </div>
        <Field label="Brand color">
          <div className="flex gap-2.5 items-center">
            <input type="color" value={color} onChange={e => setColor(e.target.value)} className="w-9 h-9 rounded-lg border border-slate-200 cursor-pointer p-0.5 bg-white" />
            <input className={input + ' flex-1 font-mono'} value={color} onChange={e => setColor(e.target.value)} placeholder="#0d9488" />
          </div>
        </Field>
        {isEdit && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3">
            <p className="text-xs font-semibold text-amber-800">Changing domain will invalidate existing links.</p>
            <p className="text-xs text-amber-600 mt-0.5">Propagation may take up to 48 hours via DNS.</p>
          </div>
        )}
      </div>
    </Modal>
  )
}

// ─── Member Modals ─────────────────────────────────────────────────────────────
function MemberFormModal({ initial, onClose, onSave }: {
  initial?: Partial<Member>; onClose: () => void; onSave: (m: Omit<Member, 'id'>) => void
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [email, setEmail] = useState(initial?.email ?? '')
  const [role, setRole] = useState(initial?.role ?? 'Member')
  const [status, setStatus] = useState(initial?.status ?? 'Invited')
  const isEdit = !!initial?.id
  return (
    <Modal
      title={isEdit ? `Edit Member — ${initial?.name}` : 'Invite Member'}
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose} className="h-8 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors">Cancel</button>
          <button
            onClick={() => { if (!email.trim()) return; onSave({ name: name || email, email, role, status, joined: initial?.joined ?? 'Just now' }); onClose() }}
            className="h-8 px-4 rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 transition-colors flex items-center gap-1.5"
          >
            {isEdit ? <><Save size={12} /> Save</> : <><Mail size={12} /> Send invite</>}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {!isEdit && (
          <Field label="Email address" required>
            <input className={input} type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="colleague@company.com" autoFocus />
          </Field>
        )}
        {isEdit && (
          <>
            <Field label="Name"><input className={input} value={name} onChange={e => setName(e.target.value)} /></Field>
            <Field label="Email"><input className={input} type="email" value={email} onChange={e => setEmail(e.target.value)} /></Field>
          </>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Role">
            <div className="relative">
              <select className={select} value={role} onChange={e => setRole(e.target.value)}>
                <option>Member</option><option>Moderator</option><option>Admin</option>
              </select>
              <ChevronDown size={12} className="absolute right-2.5 top-3 text-slate-400 pointer-events-none" />
            </div>
          </Field>
          {isEdit && (
            <Field label="Status">
              <div className="relative">
                <select className={select} value={status} onChange={e => setStatus(e.target.value)}>
                  <option>Active</option><option>Invited</option><option>Suspended</option>
                </select>
                <ChevronDown size={12} className="absolute right-2.5 top-3 text-slate-400 pointer-events-none" />
              </div>
            </Field>
          )}
        </div>
        {!isEdit && (
          <div className="rounded-xl bg-teal-50 border border-teal-200 px-4 py-3">
            <p className="text-xs font-semibold text-teal-800">An invitation email will be sent to this address.</p>
            <p className="text-xs text-teal-600 mt-0.5">They'll be added with <strong>{role}</strong> access once they accept.</p>
          </div>
        )}
      </div>
    </Modal>
  )
}

// ─── Page Modals ──────────────────────────────────────────────────────────────
function PageFormModal({ initial, onClose, onSave }: {
  initial?: Partial<Page>; onClose: () => void; onSave: (p: Omit<Page, 'id'>) => void
}) {
  const [title, setTitle] = useState(initial?.title ?? '')
  const [slug, setSlug] = useState(initial?.slug ?? '')
  const [status, setStatus] = useState(initial?.status ?? 'Draft')
  const [template, setTemplate] = useState(initial?.template ?? 'Default')
  const isEdit = !!initial?.id

  function makeSlug(val: string) {
    return '/' + val.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  }

  return (
    <Modal
      title={isEdit ? `Edit Page — ${initial?.title}` : 'New Page'}
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose} className="h-8 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors">Cancel</button>
          <button
            onClick={() => { if (!title.trim()) return; onSave({ title, slug: slug || makeSlug(title), status, template, updated: 'Just now', author: 'Alex Mercer' }); onClose() }}
            className="h-8 px-4 rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 transition-colors flex items-center gap-1.5"
          >
            <Save size={12} /> {isEdit ? 'Save changes' : 'Create page'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Page title" required>
          <input
            className={input} value={title} autoFocus
            onChange={e => { setTitle(e.target.value); if (!isEdit) setSlug(makeSlug(e.target.value)) }}
            placeholder="e.g. About Us"
          />
        </Field>
        <Field label="URL slug">
          <div className="flex items-center gap-0">
            <span className="h-9 px-3 flex items-center text-sm text-slate-400 bg-slate-50 border border-r-0 border-slate-200 rounded-l-lg font-mono">alumnicommons.io/luma</span>
            <input className="h-9 flex-1 px-3 text-sm font-mono rounded-r-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500 transition-colors" value={slug} onChange={e => setSlug(e.target.value)} placeholder="/about" />
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Template">
            <div className="relative">
              <select className={select} value={template} onChange={e => setTemplate(e.target.value)}>
                <option>Default</option><option>Landing</option><option>Form</option><option>Pricing</option><option>Blog</option>
              </select>
              <ChevronDown size={12} className="absolute right-2.5 top-3 text-slate-400 pointer-events-none" />
            </div>
          </Field>
          <Field label="Status">
            <div className="relative">
              <select className={select} value={status} onChange={e => setStatus(e.target.value)}>
                <option>Draft</option><option>Published</option><option>Archived</option>
              </select>
              <ChevronDown size={12} className="absolute right-2.5 top-3 text-slate-400 pointer-events-none" />
            </div>
          </Field>
        </div>
      </div>
    </Modal>
  )
}

// ─── Post Modals ───────────────────────────────────────────────────────────────
function PostFormModal({ initial, onClose, onSave }: {
  initial?: Partial<Post>; onClose: () => void; onSave: (p: Omit<Post, 'id'>) => void
}) {
  const [title, setTitle] = useState(initial?.title ?? '')
  const [category, setCategory] = useState(initial?.category ?? 'Blog')
  const [status, setStatus] = useState(initial?.status ?? 'Draft')
  const [excerpt, setExcerpt] = useState('')
  const isEdit = !!initial?.id

  return (
    <Modal
      title={isEdit ? `Edit Post — ${initial?.title}` : 'New Post'}
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose} className="h-8 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors">Cancel</button>
          <button
            onClick={() => { if (!title.trim()) return; onSave({ title, category, status, published: status === 'Published' ? new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—', author: 'Alex Mercer', views: initial?.views ?? 0 }); onClose() }}
            className="h-8 px-4 rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 transition-colors flex items-center gap-1.5"
          >
            <Save size={12} /> {isEdit ? 'Save changes' : 'Create post'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Post title" required>
          <input className={input} value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Getting Started with AlumniCommons" autoFocus />
        </Field>
        <Field label="Excerpt">
          <textarea className={textarea + ' min-h-[72px]'} value={excerpt} onChange={e => setExcerpt(e.target.value)} placeholder="A short summary shown in previews and search results…" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Category">
            <div className="relative">
              <select className={select} value={category} onChange={e => setCategory(e.target.value)}>
                <option>Blog</option><option>Announcement</option><option>Event</option><option>Tutorial</option><option>Showcase</option>
              </select>
              <ChevronDown size={12} className="absolute right-2.5 top-3 text-slate-400 pointer-events-none" />
            </div>
          </Field>
          <Field label="Status">
            <div className="relative">
              <select className={select} value={status} onChange={e => setStatus(e.target.value)}>
                <option>Draft</option><option>Published</option><option>Archived</option>
              </select>
              <ChevronDown size={12} className="absolute right-2.5 top-3 text-slate-400 pointer-events-none" />
            </div>
          </Field>
        </div>
      </div>
    </Modal>
  )
}

// ─── Nav ───────────────────────────────────────────────────────────────────────
type AdminView =
  | 'platform-networks' | 'platform-users' | 'platform-sites'
  | 'network-settings' | 'network-members' | 'network-modules' | 'network-fields' | 'network-sites'
  | 'site-pages' | 'site-posts'
  | 'database-browser' | 'database-sql' | 'database-rls'

const NAV_GROUPS = [
  {
    id: 'database', label: 'Database (Supabase Studio)', icon: Database,
    items: [
      { id: 'database-browser', label: 'Table Browser & Editor' },
      { id: 'database-sql', label: 'SQL Query Scratchpad' },
      { id: 'database-rls', label: 'RLS & Schema Inspector' },
    ],
  },
  {
    id: 'platform', label: 'Platform', icon: LayoutDashboard,
    items: [
      { id: 'platform-networks', label: 'Networks' },
      { id: 'platform-users', label: 'All Users' },
      { id: 'platform-sites', label: 'Site Manager' },
    ],
  },
  {
    id: 'network', label: 'Network', icon: Network,
    items: [
      { id: 'network-settings', label: 'Settings & Branding' },
      { id: 'network-members', label: 'Members' },
      { id: 'network-modules', label: 'Modules' },
      { id: 'network-fields', label: 'Field Builder' },
      { id: 'network-sites', label: 'Site Manager' },
    ],
  },
  {
    id: 'site', label: 'Site', icon: Globe,
    items: [
      { id: 'site-pages', label: 'Pages' },
      { id: 'site-posts', label: 'Posts' },
    ],
  },
]

function AdminShell({ active, setActive, children }: {
  active: AdminView; setActive: (v: AdminView) => void; children: React.ReactNode
}) {
  const [expanded, setExpanded] = useState<string[]>(['database', 'platform', 'network', 'site'])

  function toggle(id: string) {
    setExpanded(p => p.includes(id) ? p.filter(e => e !== id) : [...p, id])
  }

  return (
    <div className="flex h-full bg-[#f8fafc] overflow-hidden">
      <aside className="w-52 bg-[#0f172a] flex flex-col shrink-0">
        <div className="h-12 flex items-center px-4 border-b border-white/8 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-6 h-6 rounded-md bg-[#0d9488] grid place-items-center shrink-0">
              <span className="text-white font-bold text-xs">N</span>
            </div>
            <div>
              <p className="text-white text-xs font-semibold leading-tight">AlumniCommons Admin</p>
              <p className="text-white/35 text-[10px]">v2.4.1</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto p-2 space-y-1">
          {NAV_GROUPS.map(({ id, label, icon: Icon, items }) => (
            <div key={id}>
              <button
                onClick={() => toggle(id)}
                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-white/40 hover:text-white/70 transition-colors"
              >
                <Icon size={12} />
                <span className="flex-1 text-left text-[10px] font-bold uppercase tracking-widest">{label}</span>
                <ChevronRight size={10} className={`transition-transform opacity-60 ${expanded.includes(id) ? 'rotate-90' : ''}`} />
              </button>
              {expanded.includes(id) && (
                <div className="space-y-px ml-1 mb-1">
                  {items.map(item => (
                    <button
                      key={item.id}
                      onClick={() => setActive(item.id as AdminView)}
                      className={`w-full flex items-center gap-2 pl-4 pr-2 py-2 rounded-lg text-xs font-medium transition-all border
                        ${active === item.id
                          ? 'bg-[#0d9488]/20 text-[#5eead4] border-[#0d9488]/30'
                          : 'text-white/50 hover:text-white/80 hover:bg-white/6 border-transparent'
                        }`}
                    >
                      <span className={`w-1 h-1 rounded-full shrink-0 ${active === item.id ? 'bg-teal-400' : 'bg-white/20'}`} />
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-white/8 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-full bg-gradient-to-br from-teal-500 to-teal-700 grid place-items-center text-white text-xs font-bold shrink-0">AM</div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-white/90 truncate">Alex Mercer</p>
              <p className="text-[10px] text-white/35 truncate">Super Admin</p>
            </div>
          </div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="h-12 bg-white border-b border-slate-200 flex items-center px-3 gap-3 shrink-0 relative z-10">
          {/* Search */}
          <div className="relative flex-1 max-w-xs">
            <Search size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input className="h-8 pl-8 pr-3 w-full text-xs rounded-full border border-slate-200 bg-slate-50 focus:outline-none focus:border-teal-400 focus:bg-white transition-colors" placeholder="Search admin…" />
          </div>

          {/* Right actions */}
          <div className="ml-auto flex items-center gap-1.5">
            <a href="#" className="flex items-center gap-1.5 h-7 px-3 rounded-full border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:border-slate-300 transition-colors">
              <ExternalLink size={11} />
              Visit site
            </a>
            <button className="relative p-1.5 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors">
              <Bell size={15} />
              <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-red-500" />
            </button>
            <div className="w-7 h-7 rounded-full bg-gradient-to-br from-teal-500 to-teal-700 grid place-items-center text-white text-xs font-bold cursor-pointer hover:ring-2 hover:ring-teal-400/40 transition-all" title="Alex Mercer">
              AM
            </div>
          </div>
        </header>
        <main className="flex-1 min-h-0 overflow-y-auto">{children}</main>
      </div>
    </div>
  )
}

// ─── Platform: Networks ────────────────────────────────────────────────────────
function PlatformNetworks() {
  const [networks, setNetworks] = useState(INIT_NETWORKS)
  const [selected, setSelected] = useState<number[]>([])
  const [query, setQuery] = useState('')
  const [planFilter, setPlanFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')
  const [modal, setModal] = useState<null | 'new' | { network: Network }>(null)
  const [statsOpen, setStatsOpen] = useState(true)

  const visible = networks.filter(n =>
    n.name.toLowerCase().includes(query.toLowerCase()) &&
    (planFilter === 'All' || n.plan === planFilter) &&
    (statusFilter === 'All' || n.status === statusFilter)
  )

  function save(data: Omit<Network, 'id'>) {
    if (modal === 'new') setNetworks(p => [...p, { ...data, id: Date.now() }])
    else if (modal && typeof modal === 'object') setNetworks(p => p.map(n => n.id === modal.network.id ? { ...n, ...data } : n))
  }
  function remove(ids: number[]) {
    setNetworks(p => p.filter(n => !ids.includes(n.id)))
    setSelected(p => p.filter(id => !ids.includes(id)))
  }

  const STATS = [
    { label: 'Total Networks', value: networks.length, delta: '+2 this month', color: '#0d9488' },
    { label: 'Total Users', value: networks.reduce((a, n) => a + n.users, 0).toLocaleString(), delta: '+12.4% MoM', color: '#8b5cf6' },
    { label: 'Enterprise', value: networks.filter(n => n.plan === 'Enterprise').length, delta: 'Highest plan', color: '#f59e0b' },
    { label: 'Active', value: networks.filter(n => n.status === 'Active').length, delta: `of ${networks.length} total`, color: '#22c55e' },
  ]

  return (
    <>
      {modal === 'new' && <NetworkFormModal onClose={() => setModal(null)} onSave={save} />}
      {modal && typeof modal === 'object' && <NetworkFormModal initial={modal.network} onClose={() => setModal(null)} onSave={save} />}

      {/* Page header */}
      <div className="flex items-center justify-between px-6 pt-6 pb-4">
        <div>
          <h1 className="text-base font-bold text-slate-900">Networks</h1>
          <p className="text-xs text-slate-400 mt-0.5">Platform-wide · Super Admin</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search size={12} className="absolute left-2.5 top-2 text-slate-400" />
            <input value={query} onChange={e => setQuery(e.target.value)} className="h-7 pl-7 pr-3 w-48 text-xs rounded-full border border-slate-200 bg-white focus:outline-none focus:border-teal-500" placeholder="Search networks…" />
          </div>
          <button onClick={() => setModal('new')} className="flex items-center gap-1.5 h-7 px-3 rounded-full bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 transition-colors">
            <Plus size={12} /> New Network
          </button>
        </div>
      </div>

      {/* Collapsible stats */}
      <div className="mx-6 mb-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <button onClick={() => setStatsOpen(o => !o)} className="w-full flex items-center justify-between px-4 py-2 hover:bg-slate-50 transition-colors">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Overview</span>
          <ChevronRight size={12} className={`text-slate-400 transition-transform ${statsOpen ? 'rotate-90' : ''}`} />
        </button>
        {statsOpen && (
          <div className="grid grid-cols-4 divide-x divide-slate-100 border-t border-slate-100">
            {STATS.map(s => (
              <div key={s.label} className="px-4 py-3 space-y-1">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{s.label}</p>
                <p className="text-xl font-bold" style={{ color: s.color }}>{s.value}</p>
                <p className="text-[10px] text-slate-400">{s.delta}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Filter pills */}
      <div className="px-6 mb-3 flex items-center gap-2 flex-wrap border-b border-slate-100 pb-3">
        {(['All', 'Enterprise', 'Pro', 'Starter'] as const).map(opt => (
          <button key={opt} onClick={() => setPlanFilter(opt)}
            className={`flex items-center gap-1 h-7 px-3 rounded-full text-xs font-semibold border transition-all shadow-sm ${planFilter === opt && planFilter !== 'All' ? 'bg-teal-600 text-white border-teal-600' : planFilter === opt ? 'bg-white border-slate-400 text-slate-800 shadow' : 'bg-white border-slate-200 text-slate-600 hover:border-slate-400 hover:text-slate-800'}`}>
            {opt === 'All' ? 'Plan' : opt}
            <ChevronDown size={11} className="opacity-60" />
          </button>
        ))}
        <div className="w-px h-4 bg-slate-200" />
        {(['All', 'Active', 'Suspended'] as const).map(opt => (
          <button key={opt} onClick={() => setStatusFilter(opt)}
            className={`flex items-center gap-1 h-7 px-3 rounded-full text-xs font-semibold border transition-all shadow-sm ${statusFilter === opt && opt !== 'All' ? 'bg-teal-600 text-white border-teal-600' : statusFilter === opt ? 'bg-white border-slate-400 text-slate-800 shadow' : 'bg-white border-slate-200 text-slate-600 hover:border-slate-400 hover:text-slate-800'}`}>
            {opt === 'All' ? 'Status' : opt}
            <ChevronDown size={11} className="opacity-60" />
          </button>
        ))}
        <button className="flex items-center gap-1 h-7 px-3 rounded-full text-xs font-semibold border border-slate-200 bg-white text-slate-600 hover:border-slate-400 hover:text-slate-800 transition-all shadow-sm ml-1">
          <Filter size={11} /> All filters
        </button>
        {selected.length > 0 && (
          <div className="ml-auto flex items-center gap-2">
            <span className="text-xs text-slate-500">{selected.length} selected</span>
            <button onClick={() => remove(selected)} className="h-7 px-3 rounded-full border border-red-200 text-xs font-semibold text-red-600 hover:bg-red-50 transition-colors shadow-sm">Delete</button>
          </div>
        )}
      </div>

      {/* Table */}
      <div className="mx-6 mb-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="grid grid-cols-[28px_1fr_90px_72px_80px_84px_90px_88px] items-center text-[10px] font-bold text-slate-400 uppercase tracking-wider px-4 py-2 bg-slate-50 border-b border-slate-100">
          <input type="checkbox" checked={visible.length > 0 && selected.length === visible.length} onChange={() => setSelected(selected.length === visible.length ? [] : visible.map(n => n.id))} className="w-3.5 h-3.5 accent-teal-600" />
          <span>Network</span><span>Plan</span><span>Users</span><span>Storage</span><span>Status</span><span>Created</span><span />
        </div>
        {visible.map(net => (
          <div key={net.id} className="grid grid-cols-[28px_1fr_90px_72px_80px_84px_90px_88px] items-center px-4 py-1.5 border-b border-slate-50 hover:bg-slate-50/80 transition-colors group">
            <input type="checkbox" checked={selected.includes(net.id)} onChange={() => setSelected(p => p.includes(net.id) ? p.filter(x => x !== net.id) : [...p, net.id])} className="w-3.5 h-3.5 accent-teal-600 cursor-pointer" />
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-lg flex items-center justify-center text-white text-xs font-bold shrink-0" style={{ backgroundColor: net.color }}>{net.name[0]}</div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 truncate">{net.name}</p>
                <p className="text-[10px] text-slate-400 font-mono truncate">{net.domain}</p>
              </div>
            </div>
            <Badge label={net.plan} color={net.plan === 'Enterprise' ? 'teal' : 'slate'} />
            <span className="text-xs font-mono text-slate-600">{net.users.toLocaleString()}</span>
            <span className="text-xs text-slate-500">{net.storage}</span>
            <Badge label={net.status} color={net.status === 'Active' ? 'green' : 'red'} />
            <span className="text-[10px] text-slate-400">{net.created}</span>
            <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
              <button onClick={() => setModal({ network: net })} title="Edit" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-teal-600 transition-colors"><Edit3 size={12} /></button>
              <button title="Preview site" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-violet-600 transition-colors"><Eye size={12} /></button>
              <button title="Open in new tab" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"><ExternalLink size={12} /></button>
              <button onClick={() => remove([net.id])} title="Delete" className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-500 transition-colors"><Trash2 size={12} /></button>
            </div>
          </div>
        ))}
        {visible.length === 0 && (
          <div className="py-12 text-center">
            <Network size={24} className="mx-auto text-slate-200 mb-2" />
            <p className="text-xs text-slate-400">No networks match your filters.</p>
          </div>
        )}
      </div>
    </>
  )
}

// ─── Platform: Users ──────────────────────────────────────────────────────────
type PlatformUser = { id: number; name: string; email: string; networks: string[]; role: string; joined: string; status: string }

const ALL_NETWORKS = ['AlumniCommons Global Professional Network', 'Alpha AI Innovations', 'Beta Systems Enterprise']

const INIT_USERS: PlatformUser[] = [
  { id: 1, name: 'Alex Mercer', email: 'alex.mercer@alumnicommons.io', networks: ['AlumniCommons Global Professional Network', 'Alpha AI Innovations', 'Beta Systems Enterprise'], role: 'Super Admin', joined: 'Jan 2026', status: 'Active' },
  { id: 2, name: 'Sarah Jenkins', email: 'sarah.jenkins@techcorp.com', networks: ['AlumniCommons Global Professional Network'], role: 'Admin', joined: 'Jan 2026', status: 'Active' },
  { id: 3, name: 'David Chen', email: 'david.chen@aistudio.org', networks: ['AlumniCommons Global Professional Network'], role: 'Member', joined: 'Mar 2026', status: 'Active' },
  { id: 4, name: 'Elena Rostova', email: 'lead.ai@alpha.localhost', networks: ['Alpha AI Innovations'], role: 'Tenant Admin (2)', joined: 'Apr 2026', status: 'Active' },
  { id: 5, name: 'Arthur Pendelton', email: 'ciso@beta.localhost', networks: ['Beta Systems Enterprise'], role: 'Tenant Admin (3)', joined: 'May 2026', status: 'Active' },
]

function UserFormModal({ initial, onClose, onSave }: {
  initial?: Partial<PlatformUser>; onClose: () => void; onSave: (u: Omit<PlatformUser, 'id'>) => void
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [email, setEmail] = useState(initial?.email ?? '')
  const [networks, setNetworks] = useState<string[]>(initial?.networks ?? ['AlumniCommons Global Professional Network'])
  const [role, setRole] = useState(initial?.role ?? 'Member')
  const [status, setStatus] = useState(initial?.status ?? 'Active')
  const isEdit = !!initial?.id

  function toggleNetwork(n: string) {
    setNetworks(prev => prev.includes(n) ? prev.filter(x => x !== n) : [...prev, n])
  }

  return (
    <Modal
      title={isEdit ? `Edit User — ${initial?.name}` : 'Add User'}
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose} className="h-8 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors">Cancel</button>
          <button
            onClick={() => {
              if (!name.trim() || !email.trim() || networks.length === 0) return
              onSave({ name, email, networks, role, status, joined: initial?.joined ?? new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) })
              onClose()
            }}
            className="h-8 px-4 rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 transition-colors flex items-center gap-1.5"
          >
            <Save size={12} /> {isEdit ? 'Save changes' : 'Add user'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Full name" required>
            <input className={input} value={name} onChange={e => setName(e.target.value)} placeholder="Jane Smith" autoFocus />
          </Field>
          <Field label="Email address" required>
            <input className={input} type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="jane@company.com" />
          </Field>
        </div>
        <Field label="Network access" required>
          <div className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
            {ALL_NETWORKS.map(n => (
              <label key={n} className="flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-slate-50 transition-colors">
                <input
                  type="checkbox"
                  checked={networks.includes(n)}
                  onChange={() => toggleNetwork(n)}
                  className="w-3.5 h-3.5 accent-teal-600 shrink-0"
                />
                <span className="text-xs text-slate-700">{n}</span>
                {networks.includes(n) && <span className="ml-auto text-[10px] font-semibold text-teal-600">✓</span>}
              </label>
            ))}
          </div>
          {networks.length === 0 && <p className="text-[10px] text-red-400 mt-1">Select at least one network.</p>}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Role">
            <div className="relative">
              <select className={select} value={role} onChange={e => setRole(e.target.value)}>
                <option>Member</option>
                <option>Moderator</option>
                <option>Admin</option>
                <option>Super Admin</option>
              </select>
              <ChevronDown size={12} className="absolute right-2.5 top-3 text-slate-400 pointer-events-none" />
            </div>
          </Field>
          <Field label="Status">
            <div className="relative">
              <select className={select} value={status} onChange={e => setStatus(e.target.value)}>
                <option>Active</option>
                <option>Invited</option>
                <option>Suspended</option>
              </select>
              <ChevronDown size={12} className="absolute right-2.5 top-3 text-slate-400 pointer-events-none" />
            </div>
          </Field>
        </div>
        {!isEdit && (
          <div className="rounded-xl bg-teal-50 border border-teal-200 px-4 py-3">
            <p className="text-xs font-semibold text-teal-800">A welcome email will be sent to this address.</p>
            <p className="text-xs text-teal-600 mt-0.5">They can set their password from the link in the email.</p>
          </div>
        )}
      </div>
    </Modal>
  )
}

function PlatformUsers() {
  const [users, setUsers] = useState(INIT_USERS)
  const [query, setQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')
  const [selected, setSelected] = useState<number[]>([])
  const [modal, setModal] = useState<null | 'new' | { user: PlatformUser }>(null)

  const visible = users.filter(u =>
    (u.name.toLowerCase().includes(query.toLowerCase()) || u.email.toLowerCase().includes(query.toLowerCase())) &&
    (roleFilter === 'All' || u.role === roleFilter) &&
    (statusFilter === 'All' || u.status === statusFilter)
  )

  function save(data: Omit<PlatformUser, 'id'>) {
    if (modal === 'new') setUsers(p => [...p, { ...data, id: Date.now() }])
    else if (modal && typeof modal === 'object') setUsers(p => p.map(u => u.id === modal.user.id ? { ...u, ...data } : u))
  }
  function remove(ids: number[]) {
    setUsers(p => p.filter(u => !ids.includes(u.id)))
    setSelected(p => p.filter(id => !ids.includes(id)))
  }

  const avatarColors = ['from-teal-400 to-teal-600', 'from-violet-400 to-violet-600', 'from-blue-400 to-blue-600', 'from-rose-400 to-rose-600', 'from-amber-400 to-amber-600', 'from-emerald-400 to-emerald-600']

  return (
    <>
      {modal === 'new' && <UserFormModal onClose={() => setModal(null)} onSave={save} />}
      {modal && typeof modal === 'object' && <UserFormModal initial={modal.user} onClose={() => setModal(null)} onSave={save} />}

      {/* Page header */}
      <div className="flex items-center justify-between px-6 pt-6 pb-4">
        <div>
          <h1 className="text-base font-bold text-slate-900">All Users</h1>
          <p className="text-xs text-slate-400 mt-0.5">Platform-wide · {users.length} users</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search size={12} className="absolute left-2.5 top-2 text-slate-400" />
            <input value={query} onChange={e => setQuery(e.target.value)} className="h-7 pl-7 pr-3 w-48 text-xs rounded-full border border-slate-200 bg-white focus:outline-none focus:border-teal-500" placeholder="Search users…" />
          </div>
          <button onClick={() => setModal('new')} className="flex items-center gap-1.5 h-7 px-3 rounded-full bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 transition-colors">
            <UserPlus size={12} /> Add user
          </button>
        </div>
      </div>

      {/* Filter pills */}
      <div className="px-6 mb-3 flex items-center gap-2 flex-wrap border-b border-slate-100 pb-3">
        {(['All', 'Super Admin', 'Admin', 'Moderator', 'Member'] as const).map(opt => (
          <button key={opt} onClick={() => setRoleFilter(opt)}
            className={`flex items-center gap-1 h-7 px-3 rounded-full text-xs font-semibold border transition-all shadow-sm ${roleFilter === opt && opt !== 'All' ? 'bg-teal-600 text-white border-teal-600' : roleFilter === opt ? 'bg-white border-slate-400 text-slate-800 shadow' : 'bg-white border-slate-200 text-slate-600 hover:border-slate-400 hover:text-slate-800'}`}>
            {opt === 'All' ? 'Role' : opt}
            <ChevronDown size={11} className="opacity-60" />
          </button>
        ))}
        <div className="w-px h-4 bg-slate-200" />
        {(['All', 'Active', 'Invited', 'Suspended'] as const).map(opt => (
          <button key={opt} onClick={() => setStatusFilter(opt)}
            className={`flex items-center gap-1 h-7 px-3 rounded-full text-xs font-semibold border transition-all shadow-sm ${statusFilter === opt && opt !== 'All' ? 'bg-teal-600 text-white border-teal-600' : statusFilter === opt ? 'bg-white border-slate-400 text-slate-800 shadow' : 'bg-white border-slate-200 text-slate-600 hover:border-slate-400 hover:text-slate-800'}`}>
            {opt === 'All' ? 'Status' : opt}
            <ChevronDown size={11} className="opacity-60" />
          </button>
        ))}
        <button className="flex items-center gap-1 h-7 px-3 rounded-full text-xs font-semibold border border-slate-200 bg-white text-slate-600 hover:border-slate-400 hover:text-slate-800 transition-all shadow-sm ml-1">
          <Filter size={11} /> All filters
        </button>
        {selected.length > 0 && (
          <div className="ml-auto flex items-center gap-2">
            <span className="text-xs text-slate-500">{selected.length} selected</span>
            <button onClick={() => remove(selected)} className="h-7 px-3 rounded-full border border-red-200 text-xs font-semibold text-red-600 hover:bg-red-50 transition-colors shadow-sm">Remove</button>
          </div>
        )}
      </div>

      {/* Table */}
      <div className="mx-6 mb-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="grid grid-cols-[28px_1fr_160px_120px_80px_80px_64px] items-center text-[10px] font-bold text-slate-400 uppercase tracking-wider px-4 py-2 bg-slate-50 border-b border-slate-100">
          <input type="checkbox" checked={visible.length > 0 && selected.length === visible.length} onChange={() => setSelected(selected.length === visible.length ? [] : visible.map(u => u.id))} className="w-3.5 h-3.5 accent-teal-600" />
          <span>User</span><span>Networks</span><span>Role</span><span>Joined</span><span>Status</span><span />
        </div>
        {visible.map((u, i) => (
          <div key={u.id} className="grid grid-cols-[28px_1fr_160px_120px_80px_80px_64px] items-center px-4 py-1.5 border-b border-slate-50 hover:bg-slate-50/80 transition-colors group">
            <input type="checkbox" checked={selected.includes(u.id)} onChange={() => setSelected(p => p.includes(u.id) ? p.filter(x => x !== u.id) : [...p, u.id])} className="w-3.5 h-3.5 accent-teal-600 cursor-pointer" />
            <div className="flex items-center gap-2.5">
              <div className={`w-7 h-7 rounded-full bg-gradient-to-br ${avatarColors[i % avatarColors.length]} grid place-items-center text-white text-xs font-bold shrink-0`}>
                {u.name.split(' ').map(n => n[0]).join('')}
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-900">{u.name}</p>
                <p className="text-[10px] text-slate-400">{u.email}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-1">
              {u.networks.length <= 2
                ? u.networks.map(n => <span key={n} className="inline-block text-[10px] bg-slate-100 text-slate-600 rounded px-1.5 py-0.5 leading-tight">{n.split(' ')[0]}</span>)
                : <><span className="inline-block text-[10px] bg-slate-100 text-slate-600 rounded px-1.5 py-0.5 leading-tight">{u.networks[0].split(' ')[0]}</span><span className="inline-block text-[10px] bg-teal-50 text-teal-700 rounded px-1.5 py-0.5 leading-tight font-semibold">+{u.networks.length - 1}</span></>
              }
            </div>
            <Badge label={u.role} color={u.role === 'Super Admin' || u.role === 'Admin' ? 'teal' : u.role === 'Moderator' ? 'amber' : 'slate'} />
            <span className="text-xs text-slate-400">{u.joined}</span>
            <Badge label={u.status} color={u.status === 'Active' ? 'green' : 'amber'} />
            <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
              <button onClick={() => setModal({ user: u })} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-teal-600 transition-colors"><Edit3 size={12} /></button>
              <button onClick={() => remove([u.id])} className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-500 transition-colors"><Trash2 size={12} /></button>
            </div>
          </div>
        ))}
        {visible.length === 0 && (
          <div className="py-12 text-center">
            <Users size={24} className="mx-auto text-slate-200 mb-2" />
            <p className="text-xs text-slate-400">No users match your filters.</p>
            <button onClick={() => setModal('new')} className="mt-3 text-xs font-semibold text-teal-600 hover:underline">Add a user</button>
          </div>
        )}
      </div>
    </>
  )
}

// ─── Network: Settings ────────────────────────────────────────────────────────
function NetworkSettings() {
  const [name, setName] = useState('AlumniCommons Global Professional Network')
  const [domain, setDomain] = useState('community.luma.io')
  const [color, setColor] = useState('#0d9488')
  const [saved, setSaved] = useState(false)

  return (
    <>
      {/* Page header */}
      <div className="flex items-center justify-between px-6 pt-6 pb-4">
        <div>
          <h1 className="text-base font-bold text-slate-900">Settings & Branding</h1>
          <p className="text-xs text-slate-400 mt-0.5">AlumniCommons Global Professional Network · Enterprise</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setSaved(true)} className="flex items-center gap-1.5 h-7 px-3 rounded-full bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 transition-colors">
            <Save size={12} /> Save changes
          </button>
          {saved && <span className="text-xs font-medium text-teal-600 flex items-center gap-1"><Check size={12} /> Saved</span>}
        </div>
      </div>

      {/* Settings table */}
      <div className="mx-6 mb-6 bg-white border border-slate-200 rounded-xl overflow-hidden max-w-2xl">
        {/* Column header */}
        <div className="grid grid-cols-[180px_1fr] text-[10px] font-bold text-slate-400 uppercase tracking-wider px-4 py-2 bg-slate-50 border-b border-slate-100">
          <span>Setting</span><span>Value</span>
        </div>

        {/* Network name */}
        <div className="grid grid-cols-[180px_1fr] items-center px-4 py-2.5 border-b border-slate-50">
          <span className="text-xs font-semibold text-slate-600">Network name</span>
          <input className={input} value={name} onChange={e => { setName(e.target.value); setSaved(false) }} />
        </div>

        {/* Domain */}
        <div className="grid grid-cols-[180px_1fr] items-center px-4 py-2.5 border-b border-slate-50">
          <span className="text-xs font-semibold text-slate-600">Custom domain</span>
          <input className={input + ' font-mono text-xs'} value={domain} onChange={e => { setDomain(e.target.value); setSaved(false) }} />
        </div>

        {/* Logo */}
        <div className="grid grid-cols-[180px_1fr] items-start px-4 py-2.5 border-b border-slate-50">
          <span className="text-xs font-semibold text-slate-600 pt-1">Logo</span>
          <div className="h-16 border-2 border-dashed border-slate-200 rounded-xl flex items-center justify-center gap-2.5 hover:border-teal-400 hover:bg-teal-50/40 transition-colors cursor-pointer group">
            <Upload size={13} className="text-slate-400 group-hover:text-teal-500 transition-colors" />
            <span className="text-xs text-slate-400 group-hover:text-teal-600">Drop or click to upload</span>
            <span className="text-[10px] text-slate-300">PNG, SVG · max 2MB</span>
          </div>
        </div>

        {/* Primary color */}
        <div className="grid grid-cols-[180px_1fr] items-center px-4 py-2.5 border-b border-slate-50">
          <span className="text-xs font-semibold text-slate-600">Primary color</span>
          <div className="flex gap-2 items-center">
            <input type="color" value={color} onChange={e => { setColor(e.target.value); setSaved(false) }} className="w-8 h-8 rounded-lg border border-slate-200 cursor-pointer p-0.5 bg-white shrink-0" />
            <input className={input + ' w-28 font-mono text-xs'} value={color} onChange={e => { setColor(e.target.value); setSaved(false) }} />
          </div>
        </div>

        {/* Color preview */}
        <div className="grid grid-cols-[180px_1fr] items-center px-4 py-2.5">
          <span className="text-xs font-semibold text-slate-600">Preview</span>
          <div className="flex gap-2 items-center">
            <div className="h-7 px-3 rounded-full text-white text-xs font-semibold flex items-center" style={{ backgroundColor: color }}>Primary</div>
            <div className="h-7 px-3 rounded-full border text-xs font-semibold flex items-center" style={{ borderColor: color, color }}>Secondary</div>
            <div className="h-7 px-3 rounded-full text-xs font-semibold flex items-center" style={{ backgroundColor: color + '18', color }}>Subtle</div>
          </div>
        </div>
      </div>
    </>
  )
}

// ─── Network: Members ─────────────────────────────────────────────────────────
function NetworkMembers() {
  const [members, setMembers] = useState(INIT_MEMBERS)
  const [query, setQuery] = useState('')
  const [modal, setModal] = useState<null | 'invite' | { member: Member }>(null)
  const [selected, setSelected] = useState<number[]>([])

  const visible = members.filter(m =>
    m.name.toLowerCase().includes(query.toLowerCase()) || m.email.toLowerCase().includes(query.toLowerCase())
  )

  function save(data: Omit<Member, 'id'>) {
    if (modal === 'invite') {
      setMembers(p => [...p, { ...data, id: Date.now() }])
    } else if (modal && typeof modal === 'object') {
      setMembers(p => p.map(m => m.id === modal.member.id ? { ...m, ...data } : m))
    }
  }

  function remove(ids: number[]) {
    setMembers(p => p.filter(m => !ids.includes(m.id)))
    setSelected(p => p.filter(id => !ids.includes(id)))
  }

  return (
    <>
      {modal === 'invite' && <MemberFormModal onClose={() => setModal(null)} onSave={save} />}
      {modal && typeof modal === 'object' && <MemberFormModal initial={modal.member} onClose={() => setModal(null)} onSave={save} />}

      {/* Page header */}
      <div className="flex items-center justify-between px-6 pt-6 pb-4">
        <div>
          <h1 className="text-base font-bold text-slate-900">Members</h1>
          <p className="text-xs text-slate-400 mt-0.5">AlumniCommons Global Professional Network · {members.length} members</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search size={12} className="absolute left-2.5 top-2 text-slate-400" />
            <input value={query} onChange={e => setQuery(e.target.value)} className="h-7 pl-7 pr-3 w-44 text-xs rounded-full border border-slate-200 bg-white focus:outline-none focus:border-teal-500" placeholder="Search members…" />
          </div>
          <button onClick={() => setModal('invite')} className="flex items-center gap-1.5 h-7 px-3 rounded-full bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 transition-colors">
            <UserPlus size={12} /> Invite member
          </button>
        </div>
      </div>

      {/* Filter pills */}
      <div className="px-6 mb-3 flex items-center gap-2 flex-wrap border-b border-slate-100 pb-3">
        {['Admin', 'Moderator', 'Member'].map(opt => (
          <button key={opt}
            className="flex items-center gap-1 h-7 px-3 rounded-full text-xs font-semibold border border-slate-200 bg-white text-slate-600 hover:border-slate-400 hover:text-slate-800 transition-all shadow-sm">
            {opt}<ChevronDown size={11} className="opacity-60" />
          </button>
        ))}
        <div className="w-px h-4 bg-slate-200" />
        {['Active', 'Invited', 'Suspended'].map(opt => (
          <button key={opt}
            className="flex items-center gap-1 h-7 px-3 rounded-full text-xs font-semibold border border-slate-200 bg-white text-slate-600 hover:border-slate-400 hover:text-slate-800 transition-all shadow-sm">
            {opt}<ChevronDown size={11} className="opacity-60" />
          </button>
        ))}
        <button className="flex items-center gap-1 h-7 px-3 rounded-full text-xs font-semibold border border-slate-200 bg-white text-slate-600 hover:border-slate-400 hover:text-slate-800 transition-all shadow-sm ml-1">
          <Filter size={11} /> All filters
        </button>
        {selected.length > 0 && (
          <div className="ml-auto flex items-center gap-2">
            <span className="text-xs text-slate-500">{selected.length} selected</span>
            <button onClick={() => remove(selected)} className="h-7 px-3 rounded-full border border-red-200 text-xs font-semibold text-red-600 hover:bg-red-50 shadow-sm">Remove</button>
          </div>
        )}
      </div>

      {/* Table */}
      <div className="mx-6 mb-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="grid grid-cols-[28px_1fr_120px_90px_100px_60px] items-center text-[10px] font-bold text-slate-400 uppercase tracking-wider px-4 py-2 bg-slate-50 border-b border-slate-100">
          <input type="checkbox" checked={visible.length > 0 && selected.length === visible.length} onChange={() => setSelected(selected.length === visible.length ? [] : visible.map(m => m.id))} className="w-3.5 h-3.5 accent-teal-600" />
          <span>Member</span><span>Role</span><span>Joined</span><span>Status</span><span />
        </div>
        {visible.map(m => (
          <div key={m.id} className="grid grid-cols-[28px_1fr_120px_90px_100px_60px] items-center px-4 py-1.5 border-b border-slate-50 hover:bg-slate-50/80 transition-colors group">
            <input type="checkbox" checked={selected.includes(m.id)} onChange={() => setSelected(p => p.includes(m.id) ? p.filter(x => x !== m.id) : [...p, m.id])} className="w-3.5 h-3.5 accent-teal-600 cursor-pointer" />
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-full bg-gradient-to-br from-violet-400 to-violet-600 grid place-items-center text-white text-xs font-bold shrink-0">
                {m.name.split(' ').map(n => n[0]).join('')}
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-900">{m.name}</p>
                <p className="text-[10px] text-slate-400">{m.email}</p>
              </div>
            </div>
            <Badge label={m.role} color={m.role === 'Admin' ? 'teal' : m.role === 'Moderator' ? 'amber' : 'slate'} />
            <span className="text-xs text-slate-400">{m.joined}</span>
            <Badge label={m.status} color={m.status === 'Active' ? 'green' : 'amber'} />
            <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
              <button onClick={() => setModal({ member: m })} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-teal-600 transition-colors"><Edit3 size={12} /></button>
              <button onClick={() => remove([m.id])} className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-500 transition-colors"><Trash2 size={12} /></button>
            </div>
          </div>
        ))}
      </div>
    </>
  )
}

// ─── Network: Modules ─────────────────────────────────────────────────────────
function NetworkModules() {
  const [modules, setModules] = useState(MODULES.map(m => ({ ...m })))

  const enabledCount = modules.filter(m => m.enabled).length

  return (
    <>
      {/* Page header */}
      <div className="flex items-center justify-between px-6 pt-6 pb-4">
        <div>
          <h1 className="text-base font-bold text-slate-900">Modules</h1>
          <p className="text-xs text-slate-400 mt-0.5">AlumniCommons Global Professional Network · {enabledCount} of {modules.length} enabled</p>
        </div>
      </div>

      {/* Module table */}
      <div className="mx-6 mb-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="grid grid-cols-[1fr_260px_64px] text-[10px] font-bold text-slate-400 uppercase tracking-wider px-4 py-2 bg-slate-50 border-b border-slate-100">
          <span>Module</span><span>Description</span><span className="text-right">Enabled</span>
        </div>
        {modules.map(mod => (
          <div key={mod.id} className="grid grid-cols-[1fr_260px_64px] items-center px-4 py-2 border-b border-slate-50 hover:bg-slate-50/60 transition-colors group">
            <div className="flex items-center gap-2">
              <mod.icon size={13} className={mod.enabled ? 'text-teal-600' : 'text-slate-300'} />
              <span className={`text-xs font-semibold ${mod.enabled ? 'text-slate-900' : 'text-slate-400'}`}>{mod.label}</span>
            </div>
            <span className="text-[11px] text-slate-400 truncate pr-4">{mod.desc}</span>
            <div className="flex justify-end">
              <button
                onClick={() => setModules(prev => prev.map(m => m.id === mod.id ? { ...m, enabled: !m.enabled } : m))}
                className={`relative w-8 h-4 rounded-full transition-all shrink-0 ${mod.enabled ? 'bg-teal-600' : 'bg-slate-200'}`}
              >
                <span className={`absolute top-0.5 w-3 h-3 bg-white rounded-full shadow-sm transition-all ${mod.enabled ? 'left-[18px]' : 'left-0.5'}`} />
              </button>
            </div>
          </div>
        ))}
      </div>
    </>
  )
}

// ─── Network: Field Builder ────────────────────────────────────────────────────
// Width → col-span mapping on a 12-col grid
const WIDTH_COLS: Record<FormField['width'], string> = {
  full: 'col-span-12',
  half: 'col-span-6',
  third: 'col-span-4',
}

function FieldConfigModal({ field, onSave, onClose }: {
  field: FormField; onSave: (f: FormField) => void; onClose: () => void
}) {
  const [label, setLabel] = useState(field.label)
  const [width, setWidth] = useState(field.width)
  const [required, setRequired] = useState(field.required)
  const [placeholder, setPlaceholder] = useState('')

  return (
    <Modal
      title={`Configure — ${field.label}`}
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose} className="h-8 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors">Cancel</button>
          <button
            onClick={() => { onSave({ ...field, label, width, required }); onClose() }}
            className="h-8 px-4 rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 transition-colors flex items-center gap-1.5"
          >
            <Check size={12} /> Apply
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Label">
          <input className={input} value={label} onChange={e => setLabel(e.target.value)} autoFocus />
        </Field>
        <Field label="Field key">
          <input className={input + ' font-mono text-xs'} value={label.toLowerCase().replace(/\s+/g, '_')} readOnly />
        </Field>
        <Field label="Placeholder">
          <input className={input} value={placeholder} onChange={e => setPlaceholder(e.target.value)} placeholder={`Enter ${label.toLowerCase()}…`} />
        </Field>
        <Field label="Column span (12-col grid)">
          <div className="grid grid-cols-3 gap-1.5">
            {([
              { w: 'full' as const, label: '12 cols', sub: 'Full width' },
              { w: 'half' as const, label: '6 cols', sub: 'Half width' },
              { w: 'third' as const, label: '4 cols', sub: 'One third' },
            ]).map(opt => (
              <button
                key={opt.w}
                onClick={() => setWidth(opt.w)}
                className={`h-14 rounded-lg border text-xs font-medium flex flex-col items-center justify-center gap-0.5 transition-colors
                  ${width === opt.w ? 'bg-teal-600 text-white border-teal-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
              >
                <span className="font-bold">{opt.label}</span>
                <span className={`text-[10px] ${width === opt.w ? 'text-teal-100' : 'text-slate-400'}`}>{opt.sub}</span>
              </button>
            ))}
          </div>
          {/* visual preview */}
          <div className="mt-2 grid grid-cols-12 gap-1 h-5">
            <div className={`${WIDTH_COLS[width]} bg-teal-500/20 border border-teal-400/40 rounded`} />
            {width !== 'full' && <div className={`${width === 'half' ? 'col-span-6' : 'col-span-8'} bg-slate-100 rounded border border-slate-200`} />}
          </div>
        </Field>
        <label className="flex items-center gap-2 cursor-pointer select-none">
          <input type="checkbox" checked={required} onChange={e => setRequired(e.target.checked)} className="w-3.5 h-3.5 accent-teal-600" />
          <span className="text-xs text-slate-600">Required field</span>
        </label>
      </div>
    </Modal>
  )
}

function NetworkFields() {
  const [fields, setFields] = useState(INIT_FIELDS)
  const [configuring, setConfiguring] = useState<FormField | null>(null)
  const [saved, setSaved] = useState(false)

  function addField(ft: typeof FIELD_TYPES[number]) {
    const newField: FormField = { id: `f${Date.now()}`, label: ft.label, type: ft.id, required: false, width: 'full' }
    setFields(p => [...p, newField])
    setConfiguring(newField)
    setSaved(false)
  }

  function updateField(updated: FormField) {
    setFields(p => p.map(f => f.id === updated.id ? updated : f))
    setSaved(false)
  }

  return (
    <>
      {configuring && (
        <FieldConfigModal
          field={configuring}
          onSave={updated => { updateField(updated); setConfiguring(null) }}
          onClose={() => setConfiguring(null)}
        />
      )}
      <div className="flex h-full overflow-hidden">
        {/* Compact palette */}
        <aside className="w-40 border-r border-slate-200 bg-white flex flex-col shrink-0">
          <div className="px-3 py-2 border-b border-slate-100 flex items-center justify-between">
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Fields</p>
          </div>
          <div className="flex-1 overflow-y-auto py-1">
            {FIELD_TYPES.map(ft => (
              <button
                key={ft.id}
                onClick={() => addField(ft)}
                className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-teal-50 transition-colors group text-left"
              >
                <ft.icon size={12} style={{ color: ft.color }} className="shrink-0" />
                <span className="text-xs text-slate-600 group-hover:text-teal-700 leading-tight flex-1">{ft.label}</span>
                <Plus size={10} className="text-slate-300 group-hover:text-teal-500 shrink-0" />
              </button>
            ))}
          </div>
        </aside>

        {/* Canvas — 12-col grid */}
        <div className="flex-1 flex flex-col bg-slate-50 min-w-0">
          <div className="h-10 bg-white border-b border-slate-200 flex items-center px-4 gap-3 shrink-0">
            <p className="text-xs font-semibold text-slate-800">Member Profile Form</p>
            <Badge label={`${fields.length} fields`} color="slate" />
            <div className="ml-auto">
              <button onClick={() => setSaved(true)} className="flex items-center gap-1.5 h-7 px-3 rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 transition-colors">
                <Save size={11} /> {saved ? 'Saved ✓' : 'Save schema'}
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-5">
            <div className="grid grid-cols-12 gap-3">
              {fields.map(field => (
                <div
                  key={field.id}
                  className={`${WIDTH_COLS[field.width]} group bg-white border border-slate-200 rounded-xl p-2.5 hover:border-teal-300/70 transition-all`}
                >
                  <div className="flex items-center gap-1.5 mb-1.5">
                    <GripVertical size={11} className="text-slate-300 cursor-grab shrink-0" />
                    <span className="text-[11px] font-semibold text-slate-700 flex-1 truncate">{field.label}{field.required && <span className="text-red-400 ml-0.5">*</span>}</span>
                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                      <button
                        onClick={() => setConfiguring(field)}
                        className="p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-teal-600 transition-colors"
                        title="Configure"
                      ><Settings size={10} /></button>
                      <button
                        onClick={() => { setFields(p => [...p, { ...field, id: `f${Date.now()}` }]); setSaved(false) }}
                        className="p-1 rounded hover:bg-slate-100 text-slate-400 transition-colors"
                        title="Duplicate"
                      ><Copy size={10} /></button>
                      <button
                        onClick={() => { setFields(p => p.filter(f => f.id !== field.id)); setSaved(false) }}
                        className="p-1 rounded hover:bg-red-50 text-slate-400 hover:text-red-500 transition-colors"
                        title="Delete"
                      ><Trash2 size={10} /></button>
                    </div>
                  </div>
                  <div className="h-6 rounded-md border border-dashed border-slate-200 bg-slate-50 flex items-center px-2">
                    <span className="text-[10px] text-slate-400">{field.label}{field.type === 'select' ? ' ▾' : ''}</span>
                  </div>
                  <div className="mt-1 flex items-center gap-1">
                    <Badge label={field.type} color="slate" />
                    <span className="text-[9px] text-slate-300">{field.width === 'full' ? '12' : field.width === 'half' ? '6' : '4'} cols</span>
                  </div>
                </div>
              ))}

              {/* Add placeholder */}
              <div className="col-span-12">
                <button
                  onClick={() => addField(FIELD_TYPES[0])}
                  className="w-full h-9 border-2 border-dashed border-slate-200 rounded-xl flex items-center justify-center gap-1.5 text-xs text-slate-400 hover:border-teal-400/50 hover:text-teal-600 hover:bg-teal-50/30 transition-colors"
                >
                  <Plus size={12} /> Add field
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}

// ─── Editor toolbar ───────────────────────────────────────────────────────────
const TOOLBAR_ACTIONS = [
  { icon: Bold, label: 'Bold', mark: '**' },
  { icon: Italic, label: 'Italic', mark: '_' },
  { icon: Heading1, label: 'Heading 1', mark: '# ' },
  { icon: Heading2, label: 'Heading 2', mark: '## ' },
  { icon: List, label: 'Bullet list', mark: '- ' },
  { icon: ListOrdered, label: 'Numbered list', mark: '1. ' },
  { icon: Quote, label: 'Blockquote', mark: '> ' },
  { icon: LinkIcon, label: 'Link', mark: '[text](url)' },
  { icon: ImagePlus, label: 'Image', mark: '![alt](url)' },
  { icon: Minus, label: 'Divider', mark: '---' },
]

function EditorToolbar({ onAction }: { onAction: (mark: string) => void }) {
  return (
    <div className="flex items-center gap-0.5 px-3 py-1.5 border-b border-slate-100 bg-white shrink-0 flex-wrap">
      {TOOLBAR_ACTIONS.map((a, i) => (
        <React.Fragment key={a.label}>
          {(i === 2 || i === 4 || i === 6 || i === 8) && (
            <div className="w-px h-4 bg-slate-200 mx-1" />
          )}
          <button
            title={a.label}
            onClick={() => onAction(a.mark)}
            className="p-1.5 rounded hover:bg-slate-100 text-slate-500 hover:text-slate-800 transition-colors"
          >
            <a.icon size={13} />
          </button>
        </React.Fragment>
      ))}
    </div>
  )
}

// ─── Page Editor ──────────────────────────────────────────────────────────────
function PageEditor({ page, onSave, onClose }: {
  page: Partial<Page>; onSave: (p: Omit<Page, 'id'>) => void; onClose: () => void
}) {
  const isNew = !page.id
  const [title, setTitle] = useState(page.title ?? '')
  const [slug, setSlug] = useState(page.slug ?? '')
  const [template, setTemplate] = useState(page.template ?? 'Default')
  const [status, setStatus] = useState(page.status ?? 'Draft')
  const [body, setBody] = useState(
    page.title
      ? `## Welcome to ${page.title}\n\nStart writing your page content here. Use Markdown for formatting.\n\nYou can add **bold**, _italic_, and [links](https://example.com).\n\n### Section heading\n\nAdd more sections by inserting heading blocks above.`
      : ''
  )
  const [seoTitle, setSeoTitle] = useState(page.title ?? '')
  const [seoDesc, setSeoDesc] = useState('')
  const [saved, setSaved] = useState(false)
  const [activeTab, setActiveTab] = useState<'write' | 'preview'>('write')

  function makeSlug(val: string) {
    return '/' + val.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  }

  function handleSave(nextStatus = status) {
    onSave({ title, slug: slug || makeSlug(title), template, status: nextStatus, updated: 'Just now', author: 'Alex Mercer' })
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  function insertMark(mark: string) {
    setBody(b => b + (b.endsWith('\n') || b === '' ? '' : '\n') + mark)
  }

  const wordCount = body.trim().split(/\s+/).filter(Boolean).length

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Top bar */}
      <div className="flex items-center gap-3 px-4 h-11 border-b border-slate-200 shrink-0 bg-white">
        <button onClick={onClose} className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 transition-colors">
          <ChevronLeft size={14} /> Pages
        </button>
        <span className="text-slate-300">·</span>
        <span className="text-xs text-slate-500 truncate max-w-[200px]">{title || 'Untitled page'}</span>
        <div className="ml-auto flex items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-100 rounded-lg p-0.5">
            {(['write', 'preview'] as const).map(t => (
              <button key={t} onClick={() => setActiveTab(t)}
                className={`h-6 px-3 rounded-md text-xs font-semibold capitalize transition-colors ${activeTab === t ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
              >{t}</button>
            ))}
          </div>
          <button className="flex items-center gap-1.5 h-7 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors">
            <Eye size={12} /> Preview
          </button>
          <button onClick={() => handleSave('Draft')} className="h-7 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors">
            Save draft
          </button>
          <button
            onClick={() => { handleSave('Published'); onClose() }}
            className="h-7 px-3 rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 transition-colors flex items-center gap-1.5"
          >
            {saved ? <><Check size={11} /> Saved</> : <><Globe2 size={11} /> {status === 'Published' ? 'Update' : 'Publish'}</>}
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex flex-1 overflow-hidden">
        {/* Editor area */}
        <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
          {/* Title */}
          <div className="px-10 pt-8 pb-2 shrink-0 border-b border-slate-100">
            <input
              className="w-full text-2xl font-bold text-slate-900 placeholder:text-slate-300 focus:outline-none bg-transparent"
              placeholder="Page title…"
              value={title}
              onChange={e => { setTitle(e.target.value); if (isNew) setSlug(makeSlug(e.target.value)); setSeoTitle(e.target.value) }}
            />
            <div className="mt-2 flex items-center gap-2 text-xs text-slate-400">
              <Globe size={11} />
              <span className="font-mono">alumnicommons.io/luma{slug || makeSlug(title) || '/untitled'}</span>
              <Badge label={status} color={status === 'Published' ? 'green' : 'amber'} />
              <span className="ml-auto">{wordCount} words</span>
            </div>
          </div>

          {/* Toolbar */}
          {activeTab === 'write' && <EditorToolbar onAction={insertMark} />}

          {/* Content */}
          <div className="flex-1 overflow-y-auto">
            {activeTab === 'write' ? (
              <textarea
                className="w-full h-full px-10 py-6 text-sm text-slate-700 leading-7 focus:outline-none resize-none bg-white font-mono"
                placeholder="Start writing… (Markdown supported)"
                value={body}
                onChange={e => setBody(e.target.value)}
              />
            ) : (
              <div className="px-10 py-6 prose prose-sm max-w-none text-slate-700">
                <div className="text-xs text-slate-400 mb-4 pb-4 border-b border-slate-100 font-mono">Preview mode · Markdown rendered</div>
                {body.split('\n').map((line, i) => {
                  if (line.startsWith('## ')) return <h2 key={i} className="text-xl font-bold text-slate-900 mt-6 mb-2">{line.slice(3)}</h2>
                  if (line.startsWith('### ')) return <h3 key={i} className="text-base font-bold text-slate-800 mt-4 mb-1">{line.slice(4)}</h3>
                  if (line.startsWith('- ')) return <li key={i} className="ml-4 text-slate-700">{line.slice(2)}</li>
                  if (line.startsWith('> ')) return <blockquote key={i} className="border-l-4 border-teal-400 pl-4 text-slate-600 italic my-2">{line.slice(2)}</blockquote>
                  if (line === '---') return <hr key={i} className="my-4 border-slate-200" />
                  if (line === '') return <div key={i} className="h-3" />
                  return <p key={i} className="text-slate-700 leading-7">{line.replace(/\*\*(.*?)\*\*/g, '$1').replace(/_(.*?)_/g, '$1')}</p>
                })}
              </div>
            )}
          </div>
        </div>

        {/* Settings sidebar */}
        <aside className="w-64 border-l border-slate-200 flex flex-col overflow-y-auto shrink-0 bg-slate-50/40">
          <div className="p-4 space-y-5">
            {/* Status */}
            <div>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Publish</p>
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
                <div className="flex items-center justify-between px-3 py-2.5">
                  <span className="text-xs text-slate-600 flex items-center gap-1.5"><Clock size={12} className="text-slate-400" /> Status</span>
                  <div className="relative">
                    <select value={status} onChange={e => setStatus(e.target.value)} className="text-xs font-semibold text-teal-700 bg-transparent border-0 appearance-none focus:outline-none pr-4 cursor-pointer">
                      <option>Draft</option><option>Published</option><option>Archived</option>
                    </select>
                    <ChevronDown size={10} className="absolute right-0 top-1 text-slate-400 pointer-events-none" />
                  </div>
                </div>
                <div className="flex items-center justify-between px-3 py-2.5">
                  <span className="text-xs text-slate-600 flex items-center gap-1.5"><Globe2 size={12} className="text-slate-400" /> Visibility</span>
                  <span className="text-xs font-semibold text-slate-700">Public</span>
                </div>
                <div className="flex items-center justify-between px-3 py-2.5">
                  <span className="text-xs text-slate-600 flex items-center gap-1.5"><Clock size={12} className="text-slate-400" /> Updated</span>
                  <span className="text-xs text-slate-400">Just now</span>
                </div>
              </div>
            </div>

            {/* Page settings */}
            <div>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Page settings</p>
              <div className="space-y-2">
                <div>
                  <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block mb-1">URL Slug</label>
                  <div className="flex items-center h-8 rounded-lg border border-slate-200 bg-white overflow-hidden">
                    <span className="px-2 text-[10px] text-slate-400 font-mono border-r border-slate-100 bg-slate-50 h-full flex items-center">/luma</span>
                    <input className="flex-1 px-2 text-xs font-mono focus:outline-none bg-transparent" value={slug} onChange={e => setSlug(e.target.value)} placeholder="/page-name" />
                  </div>
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block mb-1">Template</label>
                  <div className="relative">
                    <select value={template} onChange={e => setTemplate(e.target.value)} className="w-full h-8 pl-2.5 pr-7 text-xs rounded-lg border border-slate-200 bg-white appearance-none focus:outline-none focus:border-teal-500">
                      <option>Default</option><option>Landing</option><option>Form</option><option>Pricing</option><option>Blog</option>
                    </select>
                    <ChevronDown size={10} className="absolute right-2 top-2.5 text-slate-400 pointer-events-none" />
                  </div>
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block mb-1">Author</label>
                  <input className="w-full h-8 px-2.5 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none" defaultValue="Alex Mercer" />
                </div>
              </div>
            </div>

            {/* SEO */}
            <div>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">SEO</p>
              <div className="space-y-2">
                <div>
                  <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block mb-1">Meta title</label>
                  <input className="w-full h-8 px-2.5 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-teal-500" value={seoTitle} onChange={e => setSeoTitle(e.target.value)} />
                  <p className={`text-[10px] mt-0.5 ${seoTitle.length > 60 ? 'text-amber-500' : 'text-slate-400'}`}>{seoTitle.length}/60</p>
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block mb-1">Meta description</label>
                  <textarea className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-teal-500 resize-none min-h-[56px]" value={seoDesc} onChange={e => setSeoDesc(e.target.value)} placeholder="Describe this page for search engines…" />
                  <p className={`text-[10px] mt-0.5 ${seoDesc.length > 160 ? 'text-amber-500' : 'text-slate-400'}`}>{seoDesc.length}/160</p>
                </div>
              </div>
            </div>

            {/* Danger */}
            {!isNew && (
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Danger zone</p>
                <button onClick={onClose} className="w-full h-8 rounded-lg border border-red-200 text-xs font-semibold text-red-500 hover:bg-red-50 transition-colors flex items-center justify-center gap-1.5">
                  <Trash size={12} /> Delete page
                </button>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}

// ─── Post Editor ──────────────────────────────────────────────────────────────
const POST_BODY_SAMPLES: Record<string, string> = {
  'Welcome to AlumniCommons Global Professional Network — Getting Started Guide': `## Welcome to AlumniCommons Global Professional Network\n\nWe're thrilled to have you here. This guide will walk you through everything you need to get started.\n\n### Setting up your profile\n\nBegin by completing your member profile. Add a photo, a short bio, and link your social profiles so other members can find you.\n\n### Joining groups\n\nAlumniCommons Global has dozens of interest groups you can join. Head to the **Groups** tab to explore communities within the community.\n\n### Asking for help\n\nIf you ever get stuck, post in the **#help** channel. Our moderators and members are quick to respond.\n\n---\n\nHappy connecting!`,
}

function PostEditor({ post, onSave, onClose }: {
  post: Partial<Post>; onSave: (p: Omit<Post, 'id'>) => void; onClose: () => void
}) {
  const isNew = !post.id
  const [title, setTitle] = useState(post.title ?? '')
  const [category, setCategory] = useState(post.category ?? 'Blog')
  const [status, setStatus] = useState(post.status ?? 'Draft')
  const [excerpt, setExcerpt] = useState('')
  const [body, setBody] = useState(POST_BODY_SAMPLES[post.title ?? ''] ?? (post.title ? `## ${post.title}\n\nStart writing your post here. This editor supports **Markdown** formatting.\n\n> Add a blockquote for emphasis.\n\n- List item one\n- List item two\n- List item three` : ''))
  const [tags, setTags] = useState('design, community')
  const [featuredImg] = useState('https://images.unsplash.com/photo-1522202176988-66273c2fd55f?w=600&h=240&fit=crop&auto=format')
  const [saved, setSaved] = useState(false)
  const [activeTab, setActiveTab] = useState<'write' | 'preview'>('write')

  function handleSave(nextStatus = status) {
    onSave({ title, category, status: nextStatus, published: nextStatus === 'Published' ? new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—', author: 'Alex Mercer', views: post.views ?? 0 })
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  function insertMark(mark: string) {
    setBody(b => b + (b.endsWith('\n') || b === '' ? '' : '\n') + mark)
  }

  const wordCount = body.trim().split(/\s+/).filter(Boolean).length
  const readTime = Math.max(1, Math.ceil(wordCount / 200))

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Top bar */}
      <div className="flex items-center gap-3 px-4 h-11 border-b border-slate-200 shrink-0 bg-white">
        <button onClick={onClose} className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 transition-colors">
          <ChevronLeft size={14} /> Posts
        </button>
        <span className="text-slate-300">·</span>
        <span className="text-xs text-slate-500 truncate max-w-[200px]">{title || 'Untitled post'}</span>
        <Badge label={status} color={status === 'Published' ? 'green' : 'amber'} />
        <div className="ml-auto flex items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-100 rounded-lg p-0.5">
            {(['write', 'preview'] as const).map(t => (
              <button key={t} onClick={() => setActiveTab(t)}
                className={`h-6 px-3 rounded-md text-xs font-semibold capitalize transition-colors ${activeTab === t ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
              >{t}</button>
            ))}
          </div>
          <button onClick={() => handleSave('Draft')} className="h-7 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors">
            Save draft
          </button>
          <button
            onClick={() => { handleSave('Published'); onClose() }}
            className="h-7 px-3 rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 transition-colors flex items-center gap-1.5"
          >
            {saved ? <><Check size={11} /> Saved</> : status === 'Published' ? 'Update post' : 'Publish post'}
          </button>
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* Editor area */}
        <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
          {/* Title + excerpt */}
          <div className="px-10 pt-7 pb-3 border-b border-slate-100 shrink-0 space-y-3">
            <input
              className="w-full text-2xl font-bold text-slate-900 placeholder:text-slate-300 focus:outline-none bg-transparent leading-tight"
              placeholder="Post title…"
              value={title}
              onChange={e => setTitle(e.target.value)}
            />
            <textarea
              className="w-full text-sm text-slate-500 placeholder:text-slate-300 focus:outline-none bg-transparent resize-none leading-6"
              placeholder="Write a short excerpt that appears in previews and search results…"
              value={excerpt}
              onChange={e => setExcerpt(e.target.value)}
              rows={2}
            />
            <div className="flex items-center gap-3 text-xs text-slate-400">
              <span>{wordCount} words · {readTime} min read</span>
              <span>·</span>
              <Badge label={category} color="slate" />
            </div>
          </div>

          {/* Toolbar */}
          {activeTab === 'write' && <EditorToolbar onAction={insertMark} />}

          {/* Content */}
          <div className="flex-1 overflow-y-auto">
            {activeTab === 'write' ? (
              <textarea
                className="w-full h-full px-10 py-6 text-sm text-slate-700 leading-7 focus:outline-none resize-none bg-white font-mono"
                placeholder="Start writing… (Markdown supported)"
                value={body}
                onChange={e => setBody(e.target.value)}
              />
            ) : (
              <div className="px-10 py-6">
                <div className="text-xs text-slate-400 mb-4 pb-4 border-b border-slate-100 font-mono">Preview mode · Markdown rendered</div>
                {body.split('\n').map((line, i) => {
                  if (line.startsWith('## ')) return <h2 key={i} className="text-xl font-bold text-slate-900 mt-6 mb-2">{line.slice(3)}</h2>
                  if (line.startsWith('### ')) return <h3 key={i} className="text-base font-bold text-slate-800 mt-4 mb-1">{line.slice(4)}</h3>
                  if (line.startsWith('- ')) return <li key={i} className="ml-4 text-slate-700">{line.slice(2)}</li>
                  if (line.startsWith('> ')) return <blockquote key={i} className="border-l-4 border-teal-400 pl-4 text-slate-600 italic my-2">{line.slice(2)}</blockquote>
                  if (line === '---') return <hr key={i} className="my-4 border-slate-200" />
                  if (line === '') return <div key={i} className="h-3" />
                  return <p key={i} className="text-slate-700 leading-7">{line.replace(/\*\*(.*?)\*\*/g, '$1').replace(/_(.*?)_/g, '$1')}</p>
                })}
              </div>
            )}
          </div>
        </div>

        {/* Settings sidebar */}
        <aside className="w-64 border-l border-slate-200 flex flex-col overflow-y-auto shrink-0 bg-slate-50/40">
          <div className="p-4 space-y-5">
            {/* Publish */}
            <div>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Publish</p>
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
                <div className="flex items-center justify-between px-3 py-2.5">
                  <span className="text-xs text-slate-600 flex items-center gap-1.5"><Clock size={12} className="text-slate-400" /> Status</span>
                  <div className="relative">
                    <select value={status} onChange={e => setStatus(e.target.value)} className="text-xs font-semibold text-teal-700 bg-transparent border-0 appearance-none focus:outline-none pr-4 cursor-pointer">
                      <option>Draft</option><option>Published</option><option>Archived</option>
                    </select>
                    <ChevronDown size={10} className="absolute right-0 top-1 text-slate-400 pointer-events-none" />
                  </div>
                </div>
                <div className="flex items-center justify-between px-3 py-2.5">
                  <span className="text-xs text-slate-600 flex items-center gap-1.5"><Globe2 size={12} className="text-slate-400" /> Visibility</span>
                  <span className="text-xs font-semibold text-slate-700">Public</span>
                </div>
                {status === 'Published' && (
                  <div className="flex items-center justify-between px-3 py-2.5">
                    <span className="text-xs text-slate-600 flex items-center gap-1.5"><Calendar size={12} className="text-slate-400" /> Published</span>
                    <span className="text-xs text-slate-400">{post.published !== '—' ? post.published : 'Now'}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Post settings */}
            <div>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Post settings</p>
              <div className="space-y-2">
                <div>
                  <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block mb-1">Category</label>
                  <div className="relative">
                    <select value={category} onChange={e => setCategory(e.target.value)} className="w-full h-8 pl-2.5 pr-7 text-xs rounded-lg border border-slate-200 bg-white appearance-none focus:outline-none focus:border-teal-500">
                      <option>Blog</option><option>Announcement</option><option>Event</option><option>Tutorial</option><option>Showcase</option>
                    </select>
                    <ChevronDown size={10} className="absolute right-2 top-2.5 text-slate-400 pointer-events-none" />
                  </div>
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block mb-1">Tags</label>
                  <input className="w-full h-8 px-2.5 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-teal-500" value={tags} onChange={e => setTags(e.target.value)} placeholder="tag1, tag2" />
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block mb-1">Author</label>
                  <input className="w-full h-8 px-2.5 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none" defaultValue="Alex Mercer" />
                </div>
              </div>
            </div>

            {/* Featured image */}
            <div>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Featured image</p>
              <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-100">
                <img src={featuredImg} alt="Featured" className="w-full h-28 object-cover" />
                <button className="w-full py-2 text-xs font-semibold text-slate-500 hover:text-teal-600 hover:bg-slate-50 transition-colors flex items-center justify-center gap-1.5">
                  <ImagePlus size={12} /> Replace image
                </button>
              </div>
            </div>

            {/* Danger */}
            {!isNew && (
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Danger zone</p>
                <button onClick={onClose} className="w-full h-8 rounded-lg border border-red-200 text-xs font-semibold text-red-500 hover:bg-red-50 transition-colors flex items-center justify-center gap-1.5">
                  <Trash size={12} /> Delete post
                </button>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}

// ─── Site: Pages ──────────────────────────────────────────────────────────────
function SitePages() {
  const [pages, setPages] = useState(INIT_PAGES)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('All')
  const [selected, setSelected] = useState<number[]>([])
  const [editing, setEditing] = useState<Partial<Page> | null>(null)

  const visible = pages.filter(p =>
    p.title.toLowerCase().includes(query.toLowerCase()) &&
    (status === 'All' || p.status === status)
  )

  function save(data: Omit<Page, 'id'>) {
    if (editing && !editing.id) {
      setPages(p => [...p, { ...data, id: Date.now() }])
    } else if (editing?.id) {
      setPages(p => p.map(page => page.id === editing.id ? { ...page, ...data } : page))
    }
  }

  function remove(ids: number[]) {
    setPages(p => p.filter(page => !ids.includes(page.id)))
    setSelected(p => p.filter(id => !ids.includes(id)))
  }

  return (
    <>
      {/* Full-screen editor overlay — hides left nav */}
      {editing !== null && (
        <div className="fixed inset-0 z-50 bg-white flex flex-col">
          <PageEditor page={editing} onSave={save} onClose={() => setEditing(null)} />
        </div>
      )}

      {/* Page header */}
      <div className="flex items-center justify-between px-6 pt-6 pb-4">
        <div>
          <h1 className="text-base font-bold text-slate-900">Pages</h1>
          <p className="text-xs text-slate-400 mt-0.5">AlumniCommons Global Professional Network · alumnicommons.io/luma</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search size={12} className="absolute left-2.5 top-2 text-slate-400" />
            <input value={query} onChange={e => setQuery(e.target.value)} className="h-7 pl-7 pr-3 w-44 text-xs rounded-full border border-slate-200 bg-white focus:outline-none focus:border-teal-500" placeholder="Search pages…" />
          </div>
          <button onClick={() => setEditing({})} className="flex items-center gap-1.5 h-7 px-3 rounded-full bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 transition-colors">
            <Plus size={12} /> New page
          </button>
        </div>
      </div>

      {/* Filter pills */}
      <div className="px-6 mb-3 flex items-center gap-1.5 flex-wrap">
        {['All', 'Published', 'Draft', 'Archived'].map(opt => (
          <button key={opt} onClick={() => setStatus(opt)}
            className={`h-6 px-3 rounded-full text-xs font-semibold transition-all ${status === opt ? 'bg-teal-600 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300'}`}>
            {opt}
          </button>
        ))}
        {selected.length > 0 && (
          <div className="ml-auto flex items-center gap-2">
            <span className="text-xs text-slate-500">{selected.length} selected</span>
            <button onClick={() => remove(selected)} className="h-6 px-3 rounded-full border border-red-200 text-xs font-semibold text-red-600 hover:bg-red-50">Delete</button>
          </div>
        )}
      </div>

      {/* Table */}
      <div className="mx-6 mb-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="grid grid-cols-[28px_1fr_140px_90px_100px_84px_80px] items-center text-[10px] font-bold text-slate-400 uppercase tracking-wider px-4 py-2 bg-slate-50 border-b border-slate-100">
          <input type="checkbox" checked={visible.length > 0 && selected.length === visible.length} onChange={() => setSelected(selected.length === visible.length ? [] : visible.map(p => p.id))} className="w-3.5 h-3.5 accent-teal-600" />
          <span>Title</span><span>Slug</span><span>Template</span><span>Updated</span><span>Status</span><span />
        </div>
        {visible.map(page => (
          <div key={page.id} className="grid grid-cols-[28px_1fr_140px_90px_100px_84px_80px] items-center px-4 py-1.5 border-b border-slate-50 hover:bg-slate-50/80 transition-colors group">
            <input type="checkbox" checked={selected.includes(page.id)} onChange={() => setSelected(p => p.includes(page.id) ? p.filter(x => x !== page.id) : [...p, page.id])} className="w-3.5 h-3.5 accent-teal-600 cursor-pointer" />
            <div>
              <button onClick={() => setEditing(page)} className="text-xs font-semibold text-slate-900 hover:text-teal-700 transition-colors text-left">{page.title}</button>
              <p className="text-[10px] text-slate-400">{page.author}</p>
            </div>
            <span className="text-[10px] font-mono text-slate-400 truncate">{page.slug}</span>
            <Badge label={page.template} color="slate" />
            <span className="text-xs text-slate-400">{page.updated}</span>
            <Badge label={page.status} color={page.status === 'Published' ? 'green' : 'amber'} />
            <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
              <button onClick={() => setEditing(page)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-teal-600 transition-colors"><Edit3 size={12} /></button>
              <button className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"><Eye size={12} /></button>
              <button onClick={() => remove([page.id])} className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-500 transition-colors"><Trash2 size={12} /></button>
            </div>
          </div>
        ))}
        {visible.length === 0 && (
          <div className="py-12 text-center">
            <FileText size={24} className="mx-auto text-slate-200 mb-2" />
            <p className="text-xs text-slate-400">No pages match your filters.</p>
            <button onClick={() => setEditing({})} className="mt-3 text-xs font-semibold text-teal-600 hover:underline">Create a new page</button>
          </div>
        )}
      </div>
    </>
  )
}

// ─── Site: Posts ──────────────────────────────────────────────────────────────
function SitePosts() {
  const [posts, setPosts] = useState(INIT_POSTS)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('All')
  const [selected, setSelected] = useState<number[]>([])
  const [editing, setEditing] = useState<Partial<Post> | null>(null)

  const visible = posts.filter(p =>
    p.title.toLowerCase().includes(query.toLowerCase()) &&
    (category === 'All' || p.category === category)
  )

  function save(data: Omit<Post, 'id'>) {
    if (editing && !editing.id) {
      setPosts(p => [...p, { ...data, id: Date.now() }])
    } else if (editing?.id) {
      setPosts(p => p.map(post => post.id === editing.id ? { ...post, ...data } : post))
    }
  }

  function remove(ids: number[]) {
    setPosts(p => p.filter(post => !ids.includes(post.id)))
    setSelected(p => p.filter(id => !ids.includes(id)))
  }

  return (
    <>
      {/* Full-screen editor overlay — hides left nav */}
      {editing !== null && (
        <div className="fixed inset-0 z-50 bg-white flex flex-col">
          <PostEditor post={editing} onSave={save} onClose={() => setEditing(null)} />
        </div>
      )}

      {/* Page header */}
      <div className="flex items-center justify-between px-6 pt-6 pb-4">
        <div>
          <h1 className="text-base font-bold text-slate-900">Posts</h1>
          <p className="text-xs text-slate-400 mt-0.5">AlumniCommons Global Professional Network · Content library</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search size={12} className="absolute left-2.5 top-2 text-slate-400" />
            <input value={query} onChange={e => setQuery(e.target.value)} className="h-7 pl-7 pr-3 w-44 text-xs rounded-full border border-slate-200 bg-white focus:outline-none focus:border-teal-500" placeholder="Search posts…" />
          </div>
          <button onClick={() => setEditing({})} className="flex items-center gap-1.5 h-7 px-3 rounded-full bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 transition-colors">
            <Plus size={12} /> New post
          </button>
        </div>
      </div>

      {/* Filter pills */}
      <div className="px-6 mb-3 flex items-center gap-1.5 flex-wrap">
        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mr-1">Status</span>
        {['All', 'Published', 'Draft'].map(opt => (
          <button key={opt}
            className={`h-6 px-3 rounded-full text-xs font-semibold transition-all ${opt === 'All' ? 'bg-teal-600 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300'}`}>
            {opt}
          </button>
        ))}
        <span className="w-px h-4 bg-slate-200 mx-1" />
        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mr-1">Category</span>
        {['All', 'Blog', 'Announcement', 'Event', 'Tutorial'].map(opt => (
          <button key={opt} onClick={() => setCategory(opt)}
            className={`h-6 px-3 rounded-full text-xs font-semibold transition-all ${category === opt ? 'bg-slate-700 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300'}`}>
            {opt}
          </button>
        ))}
        {selected.length > 0 && (
          <div className="ml-auto flex items-center gap-2">
            <span className="text-xs text-slate-500">{selected.length} selected</span>
            <button onClick={() => remove(selected)} className="h-6 px-3 rounded-full border border-red-200 text-xs font-semibold text-red-600 hover:bg-red-50">Delete</button>
          </div>
        )}
      </div>

      {/* Table */}
      <div className="mx-6 mb-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="grid grid-cols-[28px_1fr_100px_90px_100px_70px_80px] items-center text-[10px] font-bold text-slate-400 uppercase tracking-wider px-4 py-2 bg-slate-50 border-b border-slate-100">
          <input type="checkbox" checked={visible.length > 0 && selected.length === visible.length} onChange={() => setSelected(selected.length === visible.length ? [] : visible.map(p => p.id))} className="w-3.5 h-3.5 accent-teal-600" />
          <span>Title</span><span>Category</span><span>Author</span><span>Published</span><span>Views</span><span />
        </div>
        {visible.map(post => (
          <div key={post.id} className="grid grid-cols-[28px_1fr_100px_90px_100px_70px_80px] items-center px-4 py-1.5 border-b border-slate-50 hover:bg-slate-50/80 transition-colors group">
            <input type="checkbox" checked={selected.includes(post.id)} onChange={() => setSelected(p => p.includes(post.id) ? p.filter(x => x !== post.id) : [...p, post.id])} className="w-3.5 h-3.5 accent-teal-600 cursor-pointer" />
            <div>
              <button onClick={() => setEditing(post)} className="text-xs font-semibold text-slate-900 leading-tight line-clamp-1 hover:text-teal-700 transition-colors text-left">{post.title}</button>
              <Badge label={post.status} color={post.status === 'Published' ? 'green' : 'amber'} />
            </div>
            <Badge label={post.category} color="slate" />
            <span className="text-xs text-slate-500">{post.author.split(' ')[0]}</span>
            <span className="text-xs text-slate-400">{post.published}</span>
            <span className="text-xs font-mono text-slate-600">{post.views > 0 ? post.views.toLocaleString() : '—'}</span>
            <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
              <button onClick={() => setEditing(post)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-teal-600 transition-colors"><Edit3 size={12} /></button>
              <button className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"><Eye size={12} /></button>
              <button onClick={() => remove([post.id])} className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-500 transition-colors"><Trash2 size={12} /></button>
            </div>
          </div>
        ))}
        {visible.length === 0 && (
          <div className="py-12 text-center">
            <FileText size={24} className="mx-auto text-slate-200 mb-2" />
            <p className="text-xs text-slate-400">No posts match your filters.</p>
            <button onClick={() => setEditing({})} className="mt-3 text-xs font-semibold text-teal-600 hover:underline">Create a new post</button>
          </div>
        )}
      </div>
    </>
  )
}

// ─── Site Manager ─────────────────────────────────────────────────────────────
type SiteEntry = { id: number; name: string; domain: string; network: string; pages: number; status: string; updated: string; color: string }

const INIT_SITES: SiteEntry[] = [
  { id: 1, name: 'AlumniCommons Central Hub', domain: 'main.localhost', network: 'AlumniCommons Global Professional Network', pages: 12, status: 'Live', updated: 'Aug 4, 2026', color: '#0d9488' },
  { id: 2, name: 'Alpha Research Portal', domain: 'alpha.localhost', network: 'Alpha AI Innovations', pages: 7, status: 'Live', updated: 'Aug 4, 2026', color: '#8b5cf6' },
  { id: 3, name: 'Beta Security Gateway', domain: 'beta.localhost', network: 'Beta Systems Enterprise', pages: 9, status: 'Live', updated: 'Aug 4, 2026', color: '#ec4899' },
]

function SiteManagerView({ networkFilter }: { networkFilter?: string }) {
  const [sites, setSites] = useState(INIT_SITES)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [selected, setSelected] = useState<number[]>([])
  const [modal, setModal] = useState<null | 'new' | { site: SiteEntry }>(null)
  const [editName, setEditName] = useState('')
  const [editDomain, setEditDomain] = useState('')
  const [editStatus, setEditStatus] = useState('Live')

  const visible = sites.filter(s =>
    (s.name.toLowerCase().includes(query.toLowerCase()) || s.domain.toLowerCase().includes(query.toLowerCase())) &&
    (statusFilter === 'All' || s.status === statusFilter) &&
    (!networkFilter || s.network === networkFilter)
  )

  function openNew() { setEditName(''); setEditDomain(''); setEditStatus('Live'); setModal('new') }
  function openEdit(site: SiteEntry) { setEditName(site.name); setEditDomain(site.domain); setEditStatus(site.status); setModal({ site }) }

  function saveSite() {
    if (!editName.trim()) return
    if (modal === 'new') {
      setSites(p => [...p, { id: Date.now(), name: editName, domain: editDomain, network: networkFilter ?? 'AlumniCommons Global Professional Network', pages: 0, status: editStatus, updated: 'Just now', color: '#0d9488' }])
    } else if (modal && typeof modal === 'object') {
      setSites(p => p.map(s => s.id === modal.site.id ? { ...s, name: editName, domain: editDomain, status: editStatus, updated: 'Just now' } : s))
    }
    setModal(null)
  }

  function remove(ids: number[]) {
    setSites(p => p.filter(s => !ids.includes(s.id)))
    setSelected(p => p.filter(id => !ids.includes(id)))
  }

  return (
    <>
      {modal && (
        <Modal
          title={modal === 'new' ? 'New Site' : `Edit Site — ${(modal as { site: SiteEntry }).site.name}`}
          onClose={() => setModal(null)}
          footer={
            <>
              <button onClick={() => setModal(null)} className="h-8 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors">Cancel</button>
              <button onClick={saveSite} className="h-8 px-4 rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 transition-colors flex items-center gap-1.5">
                <Save size={12} /> {modal === 'new' ? 'Create site' : 'Save changes'}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            <Field label="Site name" required>
              <input className={input} value={editName} onChange={e => setEditName(e.target.value)} placeholder="e.g. Community Hub" autoFocus />
            </Field>
            <Field label="Domain">
              <input className={input + ' font-mono text-xs'} value={editDomain} onChange={e => setEditDomain(e.target.value)} placeholder="community.yourdomain.io" />
            </Field>
            <Field label="Status">
              <div className="relative">
                <select className={select} value={editStatus} onChange={e => setEditStatus(e.target.value)}>
                  <option>Live</option><option>Draft</option><option>Offline</option>
                </select>
                <ChevronDown size={12} className="absolute right-2.5 top-3 text-slate-400 pointer-events-none" />
              </div>
            </Field>
          </div>
        </Modal>
      )}

      {/* Page header */}
      <div className="flex items-center justify-between px-6 pt-6 pb-4">
        <div>
          <h1 className="text-base font-bold text-slate-900">Site Manager</h1>
          <p className="text-xs text-slate-400 mt-0.5">{networkFilter ? `${networkFilter} · ` : 'Platform-wide · '}Manage published sites</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
            <span className="text-base font-bold text-teal-600">{sites.length}</span> Sites
            <span className="w-px h-3 bg-slate-200" />
            <span className="text-base font-bold text-green-600">{sites.filter(s => s.status === 'Live').length}</span> Live
            <span className="w-px h-3 bg-slate-200" />
            <span className="text-base font-bold text-violet-600">{sites.reduce((a, s) => a + s.pages, 0)}</span> Pages
          </div>
          <div className="relative">
            <Search size={12} className="absolute left-2.5 top-2 text-slate-400" />
            <input value={query} onChange={e => setQuery(e.target.value)} className="h-7 pl-7 pr-3 w-40 text-xs rounded-full border border-slate-200 bg-white focus:outline-none focus:border-teal-500" placeholder="Search sites…" />
          </div>
          <button onClick={openNew} className="flex items-center gap-1.5 h-7 px-3 rounded-full bg-teal-600 text-xs font-semibold text-white hover:bg-teal-700 transition-colors">
            <Plus size={12} /> New site
          </button>
        </div>
      </div>

      {/* Filter pills */}
      <div className="px-6 mb-3 flex items-center gap-1.5">
        {['All', 'Live', 'Draft', 'Offline'].map(opt => (
          <button key={opt} onClick={() => setStatusFilter(opt)}
            className={`h-6 px-3 rounded-full text-xs font-semibold transition-all ${statusFilter === opt ? 'bg-teal-600 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300'}`}>
            {opt}
          </button>
        ))}
        {selected.length > 0 && (
          <div className="ml-auto flex items-center gap-2">
            <span className="text-xs text-slate-500">{selected.length} selected</span>
            <button onClick={() => remove(selected)} className="h-6 px-3 rounded-full border border-red-200 text-xs font-semibold text-red-600 hover:bg-red-50">Delete</button>
          </div>
        )}
      </div>

      {/* Table */}
      <div className="mx-6 mb-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="grid grid-cols-[28px_1fr_160px_60px_80px_90px_88px] items-center text-[10px] font-bold text-slate-400 uppercase tracking-wider px-4 py-2 bg-slate-50 border-b border-slate-100">
          <input type="checkbox" checked={visible.length > 0 && selected.length === visible.length} onChange={() => setSelected(selected.length === visible.length ? [] : visible.map(s => s.id))} className="w-3.5 h-3.5 accent-teal-600" />
          <span>Site</span><span>Network</span><span>Pages</span><span>Status</span><span>Updated</span><span />
        </div>
        {visible.map(site => (
          <div key={site.id} className="grid grid-cols-[28px_1fr_160px_60px_80px_90px_88px] items-center px-4 py-1.5 border-b border-slate-50 hover:bg-slate-50/80 transition-colors group">
            <input type="checkbox" checked={selected.includes(site.id)} onChange={() => setSelected(p => p.includes(site.id) ? p.filter(x => x !== site.id) : [...p, site.id])} className="w-3.5 h-3.5 accent-teal-600 cursor-pointer" />
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-lg grid place-items-center text-white text-xs font-bold shrink-0" style={{ backgroundColor: site.color }}>{site.name[0]}</div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 truncate">{site.name}</p>
                <p className="text-[10px] font-mono text-slate-400 truncate">{site.domain}</p>
              </div>
            </div>
            <span className="text-xs text-slate-600 truncate">{site.network}</span>
            <span className="text-xs font-mono text-slate-600">{site.pages}</span>
            <Badge label={site.status} color={site.status === 'Live' ? 'green' : site.status === 'Offline' ? 'red' : 'amber'} />
            <span className="text-[10px] text-slate-400">{site.updated}</span>
            <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
              <button onClick={() => openEdit(site)} title="Edit" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-teal-600 transition-colors"><Edit3 size={12} /></button>
              <button title="Preview" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-violet-600 transition-colors"><Eye size={12} /></button>
              <button title="Open live" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors"><ExternalLink size={12} /></button>
              <button onClick={() => remove([site.id])} title="Delete" className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-500 transition-colors"><Trash2 size={12} /></button>
            </div>
          </div>
        ))}
        {visible.length === 0 && (
          <div className="py-12 text-center">
            <Globe size={24} className="mx-auto text-slate-200 mb-2" />
            <p className="text-xs text-slate-400">No sites match your filters.</p>
            <button onClick={openNew} className="mt-3 text-xs font-semibold text-teal-600 hover:underline">Create a new site</button>
          </div>
        )}
      </div>
    </>
  )
}

// ─── Root ──────────────────────────────────────────────────────────────────────
export default function AdminPanel({ initialView = 'platform-networks' }: { initialView?: any } = {}) {
  const [view, setView] = useState<AdminView>((initialView || 'platform-networks') as AdminView)

  const VIEWS: Record<AdminView, React.ReactNode> = {
    'platform-networks': <PlatformNetworks />,
    'platform-users': <PlatformUsers />,
    'platform-sites': <SiteManagerView />,
    'network-settings': <NetworkSettings />,
    'network-members': <NetworkMembers />,
    'network-modules': <NetworkModules />,
    'network-fields': <NetworkFields />,
    'network-sites': <SiteManagerView networkFilter="AlumniCommons Global Professional Network" />,
    'site-pages': <SitePages />,
    'site-posts': <SitePosts />,
    'database-browser': <DatabaseBrowser initialTab="rows" />,
    'database-sql': <DatabaseBrowser initialTab="sql" />,
    'database-rls': <DatabaseBrowser initialTab="audit" />,
  }

  return (
    <AdminShell active={view} setActive={setView}>
      {VIEWS[view]}
    </AdminShell>
  )
}
