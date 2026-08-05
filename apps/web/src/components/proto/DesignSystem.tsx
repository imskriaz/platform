'use client';
import { useState } from 'react'
import { AlertCircle, ChevronDown, Calendar, User, Briefcase, MapPin, DollarSign, Clock, Tag } from 'lucide-react'
import { RemoteStateWrapper, ScreenState } from './RemoteScreenState'

// ─── Tokens ───────────────────────────────────────────────────────────────────
const TOKEN_GROUPS = [
  {
    label: 'Colors',
    tokens: [
      { name: '--accent', value: '#0D9488', label: 'Teal 600' },
      { name: '--teal-500', value: '#14B8A6', label: 'Teal 500' },
      { name: '--teal-700', value: '#0F766E', label: 'Teal 700' },
      { name: '--text-primary', value: '#0F172A', label: 'Slate 900' },
      { name: '--text-secondary', value: '#475569', label: 'Slate 600' },
      { name: '--text-muted', value: '#94A3B8', label: 'Slate 400' },
      { name: '--border', value: '#E2E8F0', label: 'Slate 200' },
      { name: '--surface', value: '#FFFFFF', label: 'White' },
      { name: '--background', value: '#F8FAFC', label: 'Slate 50' },
    ],
  },
  {
    label: 'Typography Scale',
    tokens: [
      { name: 'text-xs', value: '12px', label: 'Micro / Label' },
      { name: 'text-sm', value: '14px', label: 'Caption / Helper' },
      { name: 'text-base', value: '16px', label: 'Body' },
      { name: 'text-lg', value: '18px', label: 'Body Large' },
      { name: 'text-xl', value: '20px', label: 'Subheading' },
      { name: 'text-2xl', value: '24px', label: 'Heading 3' },
      { name: 'text-3xl', value: '30px', label: 'Heading 2' },
      { name: 'text-4xl', value: '36px', label: 'Heading 1' },
      { name: 'text-5xl', value: '48px', label: 'Display' },
    ],
  },
  {
    label: 'Spacing (4px grid)',
    tokens: [
      { name: '1', value: '4px' },
      { name: '2', value: '8px' },
      { name: '3', value: '12px' },
      { name: '4', value: '16px' },
      { name: '6', value: '24px' },
      { name: '8', value: '32px' },
      { name: '12', value: '48px' },
      { name: '16', value: '64px' },
    ],
  },
]

// ─── Primitives ───────────────────────────────────────────────────────────────
function Btn({ variant = 'primary', size = 'md', children, disabled, className = '', ...props }: any) {
  const base = 'inline-flex items-center gap-2 font-medium rounded transition-all border cursor-pointer select-none'
  const sizes: any = {
    sm: 'h-7 px-3 text-xs',
    md: 'h-9 px-4 text-sm',
    lg: 'h-11 px-6 text-base',
  }
  const variants: any = {
    primary: 'bg-[#0d9488] text-white border-[#0d9488] hover:bg-[#0f766e] hover:border-[#0f766e]',
    secondary: 'bg-white text-[#0f172a] border-[#e2e8f0] hover:bg-[#f1f5f9] hover:border-[#cbd5e1]',
    ghost: 'bg-transparent text-[#475569] border-transparent hover:bg-[#f1f5f9] hover:text-[#0f172a]',
    destructive: 'bg-[#ef4444] text-white border-[#ef4444] hover:bg-[#dc2626]',
  }
  return (
    <button
      className={`${base} ${sizes[size]} ${variants[variant]} ${disabled ? 'opacity-40 pointer-events-none' : ''} ${className}`}
      disabled={disabled}
      {...props}
    >
      {children}
    </button>
  )
}

function Avatar({ src, name, size = 'md', online }: any) {
  const sizes: any = { xs: 'w-6 h-6 text-xs', sm: 'w-8 h-8 text-xs', md: 'w-10 h-10 text-sm', lg: 'w-12 h-12 text-base', xl: 'w-16 h-16 text-xl' }
  const initials = name?.split(' ').map((n: string) => n[0]).join('').slice(0, 2)
  return (
    <div className="relative inline-flex">
      {src ? (
        <img src={src} alt={name} className={`${sizes[size]} rounded-full object-cover`} />
      ) : (
        <div className={`${sizes[size]} rounded-full bg-[#0d9488] text-white flex items-center justify-center font-semibold`}>
          {initials}
        </div>
      )}
      {online && <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-[#22c55e] border-2 border-white" />}
    </div>
  )
}

function Badge({ label, color = 'teal', size = 'sm' }: any) {
  const colors: any = {
    teal: 'bg-[#f0fdfa] text-[#0f766e] border-[#99f6e4]',
    slate: 'bg-[#f1f5f9] text-[#475569] border-[#e2e8f0]',
    amber: 'bg-amber-50 text-amber-700 border-amber-200',
    green: 'bg-green-50 text-green-700 border-green-200',
    red: 'bg-red-50 text-red-700 border-red-200',
    blue: 'bg-blue-50 text-blue-700 border-blue-200',
  }
  return (
    <span className={`inline-flex items-center border rounded px-2 py-0.5 text-xs font-medium ${colors[color]}`}>
      {label}
    </span>
  )
}

// ─── Dynamic Field Wrapper ────────────────────────────────────────────────────
type FieldWidth = 'full' | 'half' | 'third'
type FieldState = 'default' | 'error' | 'disabled' | 'hidden'
type FieldInner = 'text' | 'select' | 'date'

function DynamicFieldWrapper({
  label,
  width = 'full',
  state = 'default',
  inner = 'text',
  required,
  helpText,
  errorText,
}: {
  label: string
  width?: FieldWidth
  state?: FieldState
  inner?: FieldInner
  required?: boolean
  helpText?: string
  errorText?: string
}) {
  const widthClass: any = { full: 'w-full', half: 'w-1/2', third: 'w-1/3' }
  const isError = state === 'error'
  const isDisabled = state === 'disabled'
  const isHidden = state === 'hidden'

  if (isHidden) return null

  const inputBase = `w-full h-9 px-3 text-sm rounded border bg-white transition-colors outline-none
    focus:border-[#0d9488] focus:ring-2 focus:ring-[#0d9488]/10
    ${isError ? 'border-[#ef4444] bg-red-50' : 'border-[#e2e8f0]'}
    ${isDisabled ? 'bg-[#f1f5f9] text-[#94a3b8] cursor-not-allowed' : ''}
  `

  return (
    <div className={`${widthClass[width]} flex flex-col gap-1`}>
      <label className="flex items-center gap-1 text-xs font-medium text-[#0f172a]">
        {label}
        {required && <span className="text-[#ef4444]">*</span>}
        <span className="ml-auto font-mono text-xs text-[#94a3b8] border border-[#e2e8f0] rounded px-1">{width}</span>
      </label>

      {inner === 'text' && (
        <input
          type="text"
          className={inputBase}
          placeholder="Enter value…"
          disabled={isDisabled}
        />
      )}

      {inner === 'select' && (
        <div className="relative">
          <select className={`${inputBase} pr-8 appearance-none`} disabled={isDisabled}>
            <option>Select an option…</option>
            <option>Option A</option>
            <option>Option B</option>
          </select>
          <ChevronDown size={14} className="absolute right-2.5 top-2.5 text-[#94a3b8] pointer-events-none" />
        </div>
      )}

      {inner === 'date' && (
        <div className="relative">
          <input type="date" className={`${inputBase} pr-8`} disabled={isDisabled} />
          <Calendar size={14} className="absolute right-2.5 top-2.5 text-[#94a3b8] pointer-events-none" />
        </div>
      )}

      {isError && errorText && (
        <p className="flex items-center gap-1 text-xs text-[#ef4444]">
          <AlertCircle size={12} /> {errorText}
        </p>
      )}
      {!isError && helpText && <p className="text-xs text-[#94a3b8]">{helpText}</p>}
    </div>
  )
}

// ─── Universal Card ───────────────────────────────────────────────────────────
type CardType = 'post' | 'job' | 'event'

function UniversalCard({ type = 'post' }: { type?: CardType }) {
  const [liked, setLiked] = useState(false)

  if (type === 'post') {
    return (
      <div className="bg-white border border-[#e2e8f0] rounded-lg overflow-hidden">
        <div className="p-4 flex items-start gap-3">
          <Avatar name="Sarah Chen" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-[#0f172a]">Sarah Chen</p>
            <p className="text-xs text-[#94a3b8]">Senior Product Designer · 2h ago</p>
          </div>
          <Badge label="Following" color="teal" />
        </div>
        <div className="px-4 pb-3">
          <p className="text-sm text-[#0f172a] leading-relaxed">
            Excited to share that we just shipped our new design system at Luma! 🎨 Three months of
            work, 140+ components, fully tokenized. Thread below ↓
          </p>
        </div>
        <img
          src="https://images.unsplash.com/photo-1559028012-481c04fa702d?w=600&h=300&fit=crop&auto=format"
          alt="Design system preview"
          className="w-full h-40 object-cover bg-slate-100"
        />
        <div className="px-4 py-3 flex items-center gap-4 border-t border-[#e2e8f0]">
          <button onClick={() => setLiked(l => !l)} className={`flex items-center gap-1.5 text-xs font-medium transition-colors ${liked ? 'text-[#0d9488]' : 'text-[#94a3b8] hover:text-[#475569]'}`}>
            <span>{liked ? '♥' : '♡'}</span> {liked ? '248' : '247'}
          </button>
          <button className="flex items-center gap-1.5 text-xs font-medium text-[#94a3b8] hover:text-[#475569]">
            💬 34
          </button>
          <button className="ml-auto text-xs font-medium text-[#94a3b8] hover:text-[#0d9488]">Share</button>
        </div>
      </div>
    )
  }

  if (type === 'job') {
    return (
      <div className="bg-white border border-[#e2e8f0] rounded-lg p-4">
        <div className="flex items-start gap-3 mb-3">
          <div className="w-10 h-10 rounded-lg border border-[#e2e8f0] flex items-center justify-center bg-[#f8fafc] text-lg font-bold text-[#0d9488]">L</div>
          <div className="flex-1">
            <p className="text-sm font-semibold text-[#0f172a]">Senior Product Designer</p>
            <p className="text-xs text-[#475569]">Luma Inc. · San Francisco, CA</p>
          </div>
          <Badge label="New" color="teal" />
        </div>
        <p className="text-xs text-[#475569] leading-relaxed mb-3">
          We're looking for a senior designer to lead our core product experience. You'll work
          closely with engineering and product leadership to define the future of Luma.
        </p>
        <div className="flex flex-wrap gap-2 mb-4">
          <span className="flex items-center gap-1 text-xs text-[#475569] bg-[#f1f5f9] border border-[#e2e8f0] rounded px-2 py-1">
            <DollarSign size={10} /> $140k–$180k
          </span>
          <span className="flex items-center gap-1 text-xs text-[#475569] bg-[#f1f5f9] border border-[#e2e8f0] rounded px-2 py-1">
            <MapPin size={10} /> Hybrid
          </span>
          <span className="flex items-center gap-1 text-xs text-[#475569] bg-[#f1f5f9] border border-[#e2e8f0] rounded px-2 py-1">
            <Briefcase size={10} /> Full-time
          </span>
          <span className="flex items-center gap-1 text-xs text-[#475569] bg-[#f1f5f9] border border-[#e2e8f0] rounded px-2 py-1">
            <Clock size={10} /> Posted 2d ago
          </span>
        </div>
        <div className="flex gap-2">
          <Btn variant="primary" size="sm">Apply Now</Btn>
          <Btn variant="secondary" size="sm">Save</Btn>
        </div>
      </div>
    )
  }

  if (type === 'event') {
    return (
      <div className="bg-white border border-[#e2e8f0] rounded-lg overflow-hidden">
        <div className="h-28 bg-gradient-to-br from-[#0d9488] to-[#0f766e] relative">
          <div className="absolute inset-0 opacity-20" style={{ backgroundImage: 'radial-gradient(circle at 70% 30%, white 1px, transparent 1px)', backgroundSize: '20px 20px' }} />
          <div className="absolute top-3 right-3 bg-white rounded-lg px-3 py-1 text-center shadow-sm">
            <p className="text-xs font-semibold text-[#0d9488] uppercase tracking-wider">Sep</p>
            <p className="text-xl font-bold text-[#0f172a] leading-none">18</p>
          </div>
          <div className="absolute bottom-3 left-4">
            <p className="text-white font-semibold text-sm">ProductCon 2026</p>
            <p className="text-white/70 text-xs">Annual Product Design Summit</p>
          </div>
        </div>
        <div className="p-4">
          <div className="flex flex-wrap gap-2 mb-3">
            <span className="flex items-center gap-1 text-xs text-[#475569] bg-[#f1f5f9] border border-[#e2e8f0] rounded px-2 py-1">
              <MapPin size={10} /> Moscone Center, SF
            </span>
            <span className="flex items-center gap-1 text-xs text-[#475569] bg-[#f1f5f9] border border-[#e2e8f0] rounded px-2 py-1">
              <Tag size={10} /> Conference
            </span>
            <span className="flex items-center gap-1 text-xs text-[#475569] bg-[#f1f5f9] border border-[#e2e8f0] rounded px-2 py-1">
              <User size={10} /> 2,400 attending
            </span>
          </div>
          <div className="flex gap-2">
            <Btn variant="primary" size="sm">Register</Btn>
            <Btn variant="secondary" size="sm">Learn More</Btn>
          </div>
        </div>
      </div>
    )
  }

  return null
}

// ─── Main Section ─────────────────────────────────────────────────────────────
export default function DesignSystem({ screenState = 'normal', setScreenState }: { screenState?: ScreenState; setScreenState?: (s: ScreenState) => void } = {}) {
  const [fieldInner, setFieldInner] = useState<FieldInner>('text')
  const [fieldState, setFieldState] = useState<FieldState>('default')
  const [cardType, setCardType] = useState<CardType>('post')
  const [demoState, setDemoState] = useState<ScreenState>('loading')

  return (
    <div className="min-h-screen bg-[#f8fafc] p-6 space-y-10">
      <div>
        <h1 className="text-2xl font-bold text-[#0f172a] mb-1">Phase 1 — Foundations & Design System</h1>
        <p className="text-sm text-[#94a3b8]">Tokens · Primitives · Dynamic Field Wrapper · Universal Card</p>
      </div>

      {/* Tokens */}
      {TOKEN_GROUPS.map(group => (
        <section key={group.label}>
          <h2 className="text-xs font-semibold text-[#94a3b8] uppercase tracking-widest mb-3">{group.label}</h2>
          <div className="flex flex-wrap gap-3">
            {group.tokens.map(t => (
              <div key={t.name} className="bg-white border border-[#e2e8f0] rounded-lg p-3 min-w-[120px]">
                {group.label === 'Colors' && (
                  <div className="w-8 h-8 rounded mb-2 border border-[#e2e8f0]" style={{ backgroundColor: t.value }} />
                )}
                {group.label === 'Typography Scale' && (
                  <div className="mb-2 font-semibold text-[#0f172a]" style={{ fontSize: t.value }}>Aa</div>
                )}
                {group.label === 'Spacing (4px grid)' && (
                  <div className="mb-2 bg-[#0d9488]/10 rounded" style={{ height: '8px', width: t.value }} />
                )}
                <p className="font-mono text-xs text-[#0d9488]">{t.name}</p>
                <p className="text-xs text-[#94a3b8]">{t.value}</p>
                {'label' in t && <p className="text-xs text-[#475569]">{(t as any).label}</p>}
              </div>
            ))}
          </div>
        </section>
      ))}

      {/* Buttons */}
      <section>
        <h2 className="text-xs font-semibold text-[#94a3b8] uppercase tracking-widest mb-3">Button Primitives</h2>
        <div className="bg-white border border-[#e2e8f0] rounded-lg p-6 flex flex-wrap items-center gap-4">
          {(['primary', 'secondary', 'ghost', 'destructive'] as const).map(v => (
            <div key={v} className="flex flex-col items-start gap-2">
              <p className="text-xs font-mono text-[#94a3b8]">{v}</p>
              <div className="flex flex-col gap-2">
                {(['sm', 'md', 'lg'] as const).map(s => (
                  <Btn key={s} variant={v} size={s}>{v}</Btn>
                ))}
                <Btn variant={v} disabled>disabled</Btn>
              </div>
            </div>
          ))}
          <div className="flex flex-col gap-3 ml-6">
            <h3 className="text-xs font-semibold text-[#475569]">Avatars</h3>
            <div className="flex items-end gap-3">
              {(['xs', 'sm', 'md', 'lg', 'xl'] as const).map(s => (
                <Avatar key={s} name="Alex Kim" size={s} online={s === 'md'} />
              ))}
            </div>
            <h3 className="text-xs font-semibold text-[#475569] mt-2">Badges</h3>
            <div className="flex flex-wrap gap-2">
              {(['teal', 'slate', 'amber', 'green', 'red', 'blue'] as const).map(c => (
                <Badge key={c} label={c} color={c} />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Dynamic Field Wrapper */}
      <section>
        <h2 className="text-xs font-semibold text-[#94a3b8] uppercase tracking-widest mb-3">Dynamic\_Field\_Wrapper</h2>
        <div className="bg-white border border-[#e2e8f0] rounded-lg p-6">
          <div className="flex flex-wrap gap-3 mb-5">
            <div className="flex items-center gap-2">
              <span className="text-xs text-[#475569] font-medium">Inner slot:</span>
              {(['text', 'select', 'date'] as const).map(v => (
                <button
                  key={v}
                  onClick={() => setFieldInner(v)}
                  className={`px-3 h-7 rounded text-xs font-medium border transition-colors ${fieldInner === v ? 'bg-[#0d9488] text-white border-[#0d9488]' : 'bg-white text-[#475569] border-[#e2e8f0] hover:bg-[#f1f5f9]'}`}
                >{v}</button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-[#475569] font-medium">State:</span>
              {(['default', 'error', 'disabled', 'hidden'] as const).map(v => (
                <button
                  key={v}
                  onClick={() => setFieldState(v)}
                  className={`px-3 h-7 rounded text-xs font-medium border transition-colors ${fieldState === v ? 'bg-[#0d9488] text-white border-[#0d9488]' : 'bg-white text-[#475569] border-[#e2e8f0] hover:bg-[#f1f5f9]'}`}
                >{v}</button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-4 items-start">
            <DynamicFieldWrapper label="Full Width Field" width="full" state={fieldState} inner={fieldInner} required helpText="This field spans the full container." errorText="This field is required." />
            <DynamicFieldWrapper label="Half Width" width="half" state={fieldState} inner={fieldInner} helpText="Occupies 50% of the row." errorText="Invalid value." />
            <DynamicFieldWrapper label="One Third" width="third" state={fieldState} inner={fieldInner} />
          </div>
          {fieldState === 'hidden' && (
            <p className="text-xs text-[#94a3b8] italic mt-4">↑ Fields with state=hidden are unmounted from the DOM entirely.</p>
          )}
        </div>
      </section>

      {/* Universal Card */}
      <section>
        <h2 className="text-xs font-semibold text-[#94a3b8] uppercase tracking-widest mb-3">Universal_Card (Attribute Pills Transform)</h2>
        <div className="bg-white border border-[#e2e8f0] rounded-lg p-6">
          <div className="flex items-center gap-2 mb-5">
            <span className="text-xs text-[#475569] font-medium">Card type:</span>
            {(['post', 'job', 'event'] as const).map(v => (
              <button
                key={v}
                onClick={() => setCardType(v)}
                className={`px-3 h-7 rounded text-xs font-medium border transition-colors ${cardType === v ? 'bg-[#0d9488] text-white border-[#0d9488]' : 'bg-white text-[#475569] border-[#e2e8f0] hover:bg-[#f1f5f9]'}`}
              >{v}</button>
            ))}
            <span className="ml-4 text-xs text-[#94a3b8] font-mono">type: "{cardType}"</span>
          </div>
          <div className="max-w-md">
            <UniversalCard type={cardType} />
          </div>
        </div>
      </section>

      {/* Remote Screen States (Rule 6) */}
      <section>
        <h2 className="text-xs font-semibold text-[#94a3b8] uppercase tracking-widest mb-3">
          Remote Screen States (AGENTS.md Rule #6 Compliance & TanStack Query Simulator)
        </h2>
        <div className="bg-white border border-[#e2e8f0] rounded-xl p-6 shadow-xs space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <p className="text-xs text-slate-500 max-w-lg leading-relaxed">
              Every remote screen in AlumniCommons Platform must implement loading, empty, error, forbidden, offline, and retry states. Select a state below to test the UI response:
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(['loading', 'empty', 'error', 'forbidden', 'offline', 'normal'] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setDemoState(s)}
                  className={`px-3 h-8 rounded-lg text-xs font-semibold transition-all ${
                    demoState === s
                      ? 'bg-teal-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                  }`}
                >
                  {s.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          <div className="border border-slate-200 rounded-xl overflow-hidden min-h-[420px] relative bg-slate-50">
            <RemoteStateWrapper
              state={demoState}
              onReset={() => setDemoState('normal')}
              onRetry={() => setDemoState('normal')}
              screenName="Sample Domain Screen"
            >
              <div className="p-8 text-center max-w-lg mx-auto my-12 bg-white rounded-2xl border border-slate-200 shadow-sm">
                <h3 className="text-base font-bold text-slate-900">Normal State (Data Successfully Resolved)</h3>
                <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                  The data has been successfully fetched via TanStack Query and verified under active Row-Level Security (RLS) policies.
                </p>
                <div className="mt-6 flex justify-center gap-3">
                  <Btn variant="primary" size="sm" onClick={() => setDemoState('loading')}>Simulate Reloading</Btn>
                  <Btn variant="secondary" size="sm" onClick={() => setDemoState('error')}>Trigger Exception</Btn>
                </div>
              </div>
            </RemoteStateWrapper>
          </div>
        </div>
      </section>
    </div>
  )
}

export { Btn, Avatar, Badge, DynamicFieldWrapper, UniversalCard }
