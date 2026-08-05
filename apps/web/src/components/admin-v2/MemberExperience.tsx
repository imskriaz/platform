'use client';

import Link from 'next/link';
import {
  ArrowLeft,
  Bell,
  Briefcase,
  Building2,
  Camera,
  Check,
  ChevronDown,
  Edit3,
  Eye,
  Globe,
  GraduationCap,
  Link2,
  Lock,
  MapPin,
  MessageSquare,
  MoreHorizontal,
  Plus,
  Save,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, cn } from '@alumnicommons/ui';

function MemberHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2 font-bold text-slate-950"><span className="grid h-9 w-9 place-items-center rounded-xl bg-teal-600 text-xs font-bold text-white">AC</span><span className="hidden sm:inline">AlumniCommons</span></Link>
        <div className="relative ml-0 min-w-0 flex-1 sm:ml-4 sm:max-w-sm"><Search size={15} className="absolute left-3 top-3 text-slate-400" /><input className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm outline-none focus:border-teal-500" placeholder="Search people and opportunities" /></div>
        <nav className="hidden items-center gap-1 md:flex" aria-label="Member navigation"><Link href="/directory" className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100">My network</Link><Link href="/content" className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100">Discover</Link><Link href="/settings/profile" className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100">Profile</Link></nav>
        <button type="button" className="relative grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100" aria-label="Notifications"><Bell size={17} /><span className="absolute right-2 top-1.5 h-2 w-2 rounded-full border-2 border-white bg-rose-500" /></button>
        <Link href="/settings/profile" className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-amber-300 to-orange-500 text-xs font-bold">AM</Link>
      </div>
    </header>
  );
}

const skills = ['Product strategy', 'Community building', 'SaaS', 'Research', 'Design systems'];

export function MemberProfile() {
  const [connected, setConnected] = useState(false);
  return (
    <div className="min-h-screen bg-slate-100">
      <MemberHeader />
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="space-y-5">
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="relative h-44 bg-gradient-to-r from-slate-950 via-teal-950 to-teal-500"><div className="absolute inset-0 opacity-20" style={{ backgroundImage: 'radial-gradient(circle at 30% 20%, white 0 1px, transparent 1px)', backgroundSize: '24px 24px' }} /><button type="button" className="absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-full bg-white/90 text-slate-700 shadow" aria-label="More profile actions"><MoreHorizontal size={17} /></button></div>
              <div className="relative px-5 pb-6 sm:px-7">
                <div className="-mt-16 flex items-end justify-between gap-4"><div className="grid h-32 w-32 place-items-center rounded-3xl border-[5px] border-white bg-gradient-to-br from-amber-300 to-orange-500 text-3xl font-bold text-slate-950 shadow-sm">AM</div><div className="mb-2 flex gap-2"><Button variant="outline" size="sm"><MessageSquare size={14} className="mr-1.5" />Message</Button><Button size="sm" onClick={() => setConnected((value) => !value)}>{connected ? <Check size={14} className="mr-1.5" /> : <UserPlus size={14} className="mr-1.5" />}{connected ? 'Connected' : 'Connect'}</Button></div></div>
                <div className="mt-5"><div className="flex flex-wrap items-center gap-2"><h1 className="text-2xl font-bold tracking-tight text-slate-950">Alex Morgan</h1><Badge className="border-0 bg-teal-50 text-teal-700"><ShieldCheck size={11} className="mr-1" />Verified alum</Badge></div><p className="mt-1 text-base font-medium text-slate-700">Product leader building trusted alumni communities</p><p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500"><span className="flex items-center gap-1"><MapPin size={13} />Dhaka, Bangladesh</span><span className="flex items-center gap-1"><Building2 size={13} />AlumniCommons</span><span className="flex items-center gap-1"><Users size={13} />540 connections</span></p><p className="mt-3 text-xs text-teal-700">Global Alumni Network · 3 shared communities</p></div>
              </div>
            </section>

            <ProfileSection title="About"><p className="text-sm leading-7 text-slate-600">I build products and communities that help alumni turn shared history into lifelong opportunity. My work spans product strategy, design systems, and trusted network infrastructure.</p></ProfileSection>
            <ProfileSection title="Experience">
              <TimelineItem icon={Briefcase} title="VP, Product & Community" org="AlumniCommons" meta="2023 – Present · Dhaka, Bangladesh" text="Leading the platform experience for multi-tenant professional and alumni networks." />
              <TimelineItem icon={Briefcase} title="Director of Product" org="Northstar Labs" meta="2019 – 2023 · Singapore" text="Built collaboration products used by distributed professional communities." last />
            </ProfileSection>
            <ProfileSection title="Education">
              <TimelineItem icon={GraduationCap} title="Master of Business Administration" org="Dhaka Business School" meta="Class of 2018" text="Strategy and organizational leadership." last />
            </ProfileSection>
            <ProfileSection title="Skills & credentials"><div className="flex flex-wrap gap-2">{skills.map((skill) => <span key={skill} className="rounded-full border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800">{skill}</span>)}</div></ProfileSection>
          </div>

          <aside className="space-y-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-center justify-between"><h2 className="text-sm font-bold text-slate-900">Profile strength</h2><span className="text-sm font-bold text-teal-700">92%</span></div><div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full w-[92%] rounded-full bg-gradient-to-r from-teal-600 to-emerald-400" /></div><p className="mt-3 text-xs leading-5 text-slate-500">This member has a complete, verified professional profile.</p></div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="text-sm font-bold text-slate-900">Profile visibility</h2><div className="mt-4 space-y-3"><PrivacyLine icon={Globe} label="Public facts" value="7 fields" /><PrivacyLine icon={Users} label="Network members" value="8 fields" /><PrivacyLine icon={Lock} label="Private" value="2 fields" /></div></div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="text-sm font-bold text-slate-900">Also belongs to</h2><div className="mt-4 space-y-3"><NetworkLine initials="GA" name="Global Alumni" members="12.4k members" tone="bg-teal-100 text-teal-700" /><NetworkLine initials="DB" name="DBS Alumni" members="4.8k members" tone="bg-violet-100 text-violet-700" /></div></div>
          </aside>
        </div>
      </main>
    </div>
  );
}

export function ProfileSettings() {
  const [active, setActive] = useState<'profile' | 'visibility'>('profile');
  const [saved, setSaved] = useState(true);
  const [visibility, setVisibility] = useState<Record<string, string>>({ headline: 'public', location: 'members', biography: 'public', studentId: 'private' });
  return (
    <div className="min-h-screen bg-slate-100">
      <MemberHeader />
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <Link href="/members/alex-morgan" className="mb-5 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-teal-700"><ArrowLeft size={14} />Back to public profile</Link>
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-teal-700">Member settings</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Your professional profile</h1><p className="mt-2 text-sm text-slate-500">Reuse global facts, add Network details, and control who can see each field.</p></div><div className="flex items-center gap-3"><span className={cn('text-xs font-medium', saved ? 'text-emerald-700' : 'text-amber-700')}>{saved ? 'All changes saved' : 'Unsaved changes'}</span><Button onClick={() => setSaved(true)} disabled={saved}><Save size={14} className="mr-1.5" />Save changes</Button></div></div>
        <div className="grid gap-5 lg:grid-cols-[230px_minmax(0,1fr)]">
          <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-3 shadow-sm"><button type="button" onClick={() => setActive('profile')} className={cn('flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold', active === 'profile' ? 'bg-teal-50 text-teal-800' : 'text-slate-600 hover:bg-slate-50')}><Edit3 size={16} />Profile details</button><button type="button" onClick={() => setActive('visibility')} className={cn('mt-1 flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold', active === 'visibility' ? 'bg-teal-50 text-teal-800' : 'text-slate-600 hover:bg-slate-50')}><ShieldCheck size={16} />Visibility & privacy</button><div className="my-3 border-t border-slate-100" /><Link href="/members/alex-morgan" className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50"><Eye size={16} />View profile</Link></aside>
          {active === 'profile' ? <ProfileForm onDirty={() => setSaved(false)} /> : <VisibilityForm value={visibility} onChange={(key, value) => { setVisibility((current) => ({ ...current, [key]: value })); setSaved(false); }} />}
        </div>
      </main>
    </div>
  );
}

function ProfileForm({ onDirty }: { onDirty: () => void }) {
  return <div className="space-y-5">
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="h-28 bg-gradient-to-r from-slate-950 via-teal-950 to-teal-500" /><div className="relative flex flex-col gap-4 px-6 pb-6 sm:flex-row sm:items-end"><div className="relative -mt-12 grid h-24 w-24 place-items-center rounded-2xl border-4 border-white bg-gradient-to-br from-amber-300 to-orange-500 text-xl font-bold shadow">AM<button type="button" className="absolute -bottom-2 -right-2 grid h-8 w-8 place-items-center rounded-full bg-slate-900 text-white" aria-label="Change profile image"><Camera size={14} /></button></div><div className="pb-1"><p className="text-sm font-bold text-slate-900">Profile media</p><p className="mt-1 text-xs text-slate-500">JPG or PNG. Avatar up to 5 MB; cover up to 10 MB.</p></div><Button variant="outline" size="sm" className="sm:ml-auto"><Upload size={14} className="mr-1.5" />Change cover</Button></div></section>
    <SettingsSection title="Profile header" eyebrow="Platform base · Global facts" description="These facts can be reused across Networks. You decide their visibility separately."><div className="grid gap-4 sm:grid-cols-2"><TextField label="Full name" defaultValue="Alex Morgan" required onChange={onDirty} /><TextField label="Professional headline" defaultValue="Product leader building trusted alumni communities" required onChange={onDirty} /><TextField label="Location" defaultValue="Dhaka, Bangladesh" onChange={onDirty} /><TextField label="Personal website" defaultValue="https://alexmorgan.dev" icon={Link2} onChange={onDirty} /></div></SettingsSection>
    <SettingsSection title="About" eyebrow="Platform base · Global fact" description="Tell members about your professional focus and interests."><label className="block"><span className="mb-1.5 block text-xs font-semibold text-slate-700">Biography</span><textarea onChange={onDirty} defaultValue="I build products and communities that help alumni turn shared history into lifelong opportunity." rows={5} maxLength={1000} className="w-full resize-none rounded-xl border border-slate-200 px-3 py-2.5 text-sm leading-6 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/15" /><span className="mt-1 block text-right text-[10px] text-slate-400">Maximum 1,000 characters</span></label></SettingsSection>
    <SettingsSection title="Alumni details" eyebrow="Global Alumni Network · Network fields" description="These details are isolated to this Network and are not copied elsewhere."><div className="grid gap-4 sm:grid-cols-2"><label><span className="mb-1.5 block text-xs font-semibold text-slate-700">Graduation year <span className="text-rose-500">*</span></span><div className="relative"><select onChange={onDirty} defaultValue="2018" className="h-10 w-full appearance-none rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-teal-500"><option>2018</option><option>2019</option><option>2020</option></select><ChevronDown size={14} className="pointer-events-none absolute right-3 top-3 text-slate-400" /></div></label><TextField label="Student ID" defaultValue="DBS-2018-0421" disabled onChange={onDirty} /></div><div className="mt-4 flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-500"><Lock size={14} className="mt-0.5 shrink-0" />Student ID is managed by a Network administrator and is always private.</div></SettingsSection>
  </div>;
}

function VisibilityForm({ value, onChange }: { value: Record<string, string>; onChange: (key: string, value: string) => void }) {
  const fields = [{ key: 'headline', label: 'Professional headline', source: 'Platform base' }, { key: 'location', label: 'Location', source: 'Platform base' }, { key: 'biography', label: 'Biography', source: 'Platform base' }, { key: 'studentId', label: 'Student ID', source: 'Global Alumni Network', locked: true }];
  return <div className="space-y-5"><div className="rounded-2xl border border-teal-200 bg-teal-50 p-5"><div className="flex items-start gap-3"><ShieldCheck className="mt-0.5 text-teal-700" size={18} /><div><p className="text-sm font-bold text-teal-950">Privacy follows the most restrictive rule</p><p className="mt-1 text-xs leading-5 text-teal-800">You can make a field more private than the Network default, but never more public. Changes apply across all Sites in this Network.</p></div></div></div><section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="border-b border-slate-200 p-5"><h2 className="text-sm font-bold text-slate-900">Field visibility</h2><p className="mt-1 text-xs text-slate-500">Control the resolved audience for Global Alumni Network.</p></div><div className="divide-y divide-slate-100">{fields.map((field) => <div key={field.key} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center"><div className="min-w-0 flex-1"><p className="text-sm font-semibold text-slate-800">{field.label}</p><p className="mt-0.5 text-[11px] text-slate-400">{field.source}</p></div><div className="relative"><select value={value[field.key]} onChange={(event) => onChange(field.key, event.target.value)} disabled={field.locked} className="h-9 min-w-44 appearance-none rounded-lg border border-slate-200 bg-white pl-3 pr-8 text-xs font-semibold text-slate-700 disabled:bg-slate-50 disabled:text-slate-400"><option value="public">Anyone</option><option value="members">Network members</option><option value="connections">Connections only</option><option value="private">Only me</option></select><ChevronDown size={13} className="pointer-events-none absolute right-3 top-3 text-slate-400" /></div>{field.locked && <Lock size={14} className="text-slate-400" />}</div>)}</div></section></div>;
}

function SettingsSection({ title, eyebrow, description, children }: { title: string; eyebrow: string; description: string; children: React.ReactNode }) { return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-teal-700">{eyebrow}</p><h2 className="mt-2 text-lg font-bold text-slate-900">{title}</h2><p className="mt-1 text-xs leading-5 text-slate-500">{description}</p><div className="mt-5">{children}</div></section>; }
function TextField({ label, defaultValue, required, disabled, icon: Icon, onChange }: { label: string; defaultValue: string; required?: boolean; disabled?: boolean; icon?: typeof Link2; onChange: () => void }) { return <label><span className="mb-1.5 block text-xs font-semibold text-slate-700">{label}{required && <span className="text-rose-500"> *</span>}</span><div className="relative">{Icon && <Icon size={14} className="absolute left-3 top-3 text-slate-400" />}<input defaultValue={defaultValue} onChange={onChange} disabled={disabled} className={cn('h-10 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/15 disabled:bg-slate-50 disabled:text-slate-500', Icon && 'pl-9')} /></div></label>; }
function ProfileSection({ title, children }: { title: string; children: React.ReactNode }) { return <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"><div className="mb-5 flex items-center justify-between"><h2 className="text-lg font-bold text-slate-900">{title}</h2><button type="button" className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100" aria-label={`More ${title} options`}><MoreHorizontal size={16} /></button></div>{children}</section>; }
function TimelineItem({ icon: Icon, title, org, meta, text, last }: { icon: typeof Briefcase; title: string; org: string; meta: string; text: string; last?: boolean }) { return <div className={cn('flex gap-4 py-4 first:pt-0', !last && 'border-b border-slate-100')}><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600"><Icon size={19} /></span><div><p className="text-sm font-bold text-slate-900">{title}</p><p className="mt-0.5 text-xs font-semibold text-teal-700">{org}</p><p className="mt-1 text-[11px] text-slate-400">{meta}</p><p className="mt-2 text-xs leading-5 text-slate-600">{text}</p></div></div>; }
function PrivacyLine({ icon: Icon, label, value }: { icon: typeof Globe; label: string; value: string }) { return <div className="flex items-center gap-3"><span className="grid h-8 w-8 place-items-center rounded-lg bg-slate-100 text-slate-500"><Icon size={14} /></span><span className="min-w-0 flex-1 text-xs font-medium text-slate-600">{label}</span><span className="text-[10px] text-slate-400">{value}</span></div>; }
function NetworkLine({ initials, name, members, tone }: { initials: string; name: string; members: string; tone: string }) { return <div className="flex items-center gap-3"><span className={cn('grid h-9 w-9 place-items-center rounded-xl text-[10px] font-bold', tone)}>{initials}</span><div><p className="text-xs font-semibold text-slate-700">{name}</p><p className="text-[10px] text-slate-400">{members}</p></div></div>; }

