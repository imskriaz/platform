'use client';

import { SiteLink as Link } from '@/components/SitePathProvider';
import { LoginRedirect } from '@/components/LoginRedirect';
import { ArrowLeft, CalendarDays, Lock, Save, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge, Button, cn, ErrorState, LoadingState } from '@alumnicommons/ui';
import {
  ApiError,
  useAuthSession,
  useMemberProfile,
  useMyProfile,
  useUpdateMyProfile,
} from '@alumnicommons/api-client';
import type { MemberProfile, MemberProfileField, MemberProfileValueInput, ProfileVisibility } from '@alumnicommons/api-client';

function MemberHeader() {
  const session = useAuthSession();
  const account = session.data?.authenticated ? session.data.account : undefined;
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2 font-bold text-slate-950">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-teal-600 text-xs font-bold text-white">AC</span>
          <span className="hidden sm:inline">AlumniCommons</span>
        </Link>
        <nav className="ml-2 hidden items-center gap-1 md:flex" aria-label="Member navigation">
          <Link href="/directory" className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100">My network</Link>
          <Link href="/content" className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100">Discover</Link>
          <Link href="/settings/profile" className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100">Profile</Link>
        </nav>
        <div className="ml-auto flex items-center gap-3">
          {account ? (
            <Link href="/settings/profile" className="grid h-9 w-9 place-items-center rounded-full bg-teal-600 text-xs font-bold text-white">
              {initials(account.display_name)}
            </Link>
          ) : (
            <Link href="/login"><Button size="sm">Sign in</Button></Link>
          )}
        </div>
      </div>
    </header>
  );
}

// ---------------------------------------------------------------------------
// Public member profile (resolved by member slug inside the current Network)
// ---------------------------------------------------------------------------

export function MemberProfileView({ slug }: { slug: string }) {
  const member = useMemberProfile(slug);

  return (
    <div className="min-h-screen bg-slate-100">
      <MemberHeader />
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {member.isLoading ? (
          <LoadingState message="Resolving the member profile…" />
        ) : member.error || !member.data ? (
          <ErrorState
            title={member.error instanceof ApiError && member.error.status === 404 ? 'Member not found' : 'Profile unavailable'}
            error={member.error instanceof ApiError && member.error.status === 404
              ? 'No active member with this slug exists in this Network.'
              : member.error?.message ?? 'The member profile could not be loaded.'}
            onRetry={() => member.refetch()}
          />
        ) : (
          <MemberProfileCard member={member.data} />
        )}
      </main>
    </div>
  );
}

function MemberProfileCard({ member }: { member: NonNullable<ReturnType<typeof useMemberProfile>['data']> }) {
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="h-44 bg-gradient-to-r from-slate-950 via-teal-950 to-teal-500" />
        <div className="relative px-5 pb-6 sm:px-7">
          <div className="-mt-16 grid h-32 w-32 place-items-center rounded-3xl border-[5px] border-white bg-teal-600 text-3xl font-bold text-white shadow-sm">
            {initials(member.name)}
          </div>
          <div className="mt-5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-slate-950">{member.name}</h1>
              <Badge className="border-0 bg-teal-50 capitalize text-teal-700">{member.role}</Badge>
            </div>
            {member.headline && <p className="mt-1 text-base font-medium text-slate-700">{member.headline}</p>}
            <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
              <span className="flex items-center gap-1"><CalendarDays size={13} />Member since {member.joined}</span>
              {member.member_slug && <span className="font-mono">@{member.member_slug}</span>}
            </p>
          </div>
        </div>
      </section>

      <aside className="space-y-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900">Membership</h2>
          <div className="mt-4 space-y-3 text-xs text-slate-600">
            <div className="flex justify-between"><span>Status</span><span className="font-semibold capitalize text-slate-800">{member.status}</span></div>
            <div className="flex justify-between"><span>Spaces</span><span className="font-semibold text-slate-800">{member.spaces}</span></div>
            <div className="flex justify-between"><span>Role</span><span className="font-semibold text-slate-800">{member.role}</span></div>
          </div>
        </div>
      </aside>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Member settings: the member's own profile, persisted through the API.
// ---------------------------------------------------------------------------

type DraftValues = Record<string, { value: unknown; visibility?: ProfileVisibility }>;

export function ProfileSettings() {
  const profile = useMyProfile();
  const update = useUpdateMyProfile();
  const [draft, setDraft] = useState<DraftValues>({});
  const [savedAt, setSavedAt] = useState<number | null>(null);

  useEffect(() => {
    if (update.isSuccess) {
      setDraft({});
      setSavedAt(Date.now());
    }
  }, [update.isSuccess]);

  if (profile.isLoading) {
    return <div className="min-h-screen bg-slate-100"><MemberHeader /><main className="mx-auto max-w-6xl px-4 py-6 sm:px-6"><LoadingState message="Loading your profile…" /></main></div>;
  }
  if (profile.error || !profile.data) {
    if (profile.error instanceof ApiError && profile.error.status === 401) {
      return <LoginRedirect next="/settings/profile" />;
    }
    const forbidden = profile.error instanceof ApiError && profile.error.status === 403;
    return (
      <div className="min-h-screen bg-slate-100"><MemberHeader /><main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <ErrorState
          title={forbidden ? 'Membership required' : 'Profile unavailable'}
          error={forbidden ? 'Profile editing is available to members of this Network.' : profile.error?.message ?? 'Your profile could not be loaded.'}
          onRetry={() => profile.refetch()}
        />
      </main></div>
    );
  }

  const data = profile.data;
  const dirty = Object.keys(draft).length > 0;

  function currentValue(field: MemberProfileField): unknown {
    return draft[field.key]?.value !== undefined ? draft[field.key].value : field.value;
  }
  function currentVisibility(field: MemberProfileField): ProfileVisibility {
    return draft[field.key]?.visibility ?? field.visibility;
  }
  function setField(key: string, value: unknown, visibility?: ProfileVisibility) {
    setDraft((current) => ({ ...current, [key]: { value, visibility } }));
  }

  function handleSave() {
    const values: MemberProfileValueInput[] = Object.entries(draft).map(([field_key, entry]) => ({
      field_key,
      value: entry.value,
      visibility: entry.visibility,
    }));
    update.mutate({ values });
  }

  const sections = groupBySection(data);

  return (
    <div className="min-h-screen bg-slate-100">
      <MemberHeader />
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {data.member_slug && (
          <Link href={`/members/${data.member_slug}`} className="mb-5 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-teal-700">
            <ArrowLeft size={14} />Back to public profile
          </Link>
        )}
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-teal-700">Member settings</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Your professional profile</h1>
            <p className="mt-2 text-sm text-slate-500">Reuse global facts, add Network details, and control who can see each field.</p>
          </div>
          <div className="flex items-center gap-3">
            <span className={cn('text-xs font-medium', dirty ? 'text-amber-700' : 'text-emerald-700')}>
              {dirty ? 'Unsaved changes' : savedAt ? 'All changes saved' : ''}
            </span>
            <Button onClick={handleSave} disabled={!dirty || update.isPending}>
              <Save size={14} className="mr-1.5" />{update.isPending ? 'Saving…' : 'Save changes'}
            </Button>
          </div>
        </div>

        {update.error && (
          <div className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">{update.error.message}</div>
        )}

        <div className="space-y-5">
          {sections.map(([sectionKey, fields]) => (
            <section key={sectionKey} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-teal-700">{sectionKey}</p>
              <div className="mt-5 grid gap-4">
                {fields.map((field) => (
                  <FieldEditor
                    key={field.key}
                    field={field}
                    value={currentValue(field)}
                    visibility={currentVisibility(field)}
                    onChange={(value, visibility) => setField(field.key, value, visibility)}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>

        <div className="mt-6 flex items-center gap-2 rounded-xl bg-slate-50 p-4 text-xs leading-5 text-slate-500">
          <ShieldCheck size={14} className="mt-0.5 shrink-0 text-teal-700" />
          Privacy follows the most restrictive rule: you can make a field more private than the Network default, but never more public.
        </div>
      </main>
    </div>
  );
}

function FieldEditor({ field, value, visibility, onChange }: {
  field: MemberProfileField;
  value: unknown;
  visibility: ProfileVisibility;
  onChange: (value: unknown, visibility?: ProfileVisibility) => void;
}) {
  const textValue = value === null || value === undefined ? '' : String(value);
  const disabled = !field.editable;
  return (
    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px] sm:items-end">
      <label className="block">
        <span className="mb-1.5 block text-xs font-semibold text-slate-700">
          {field.label}{field.required && <span className="text-rose-500"> *</span>}
          {!field.editable && <Lock size={11} className="ml-1.5 inline text-slate-400" />}
        </span>
        {field.type === 'long_text' || field.type === 'textarea' ? (
          <textarea
            value={textValue}
            rows={4}
            disabled={disabled}
            onChange={(event) => onChange(event.target.value, visibility)}
            className="w-full resize-none rounded-xl border border-slate-200 px-3 py-2.5 text-sm leading-6 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/15 disabled:bg-slate-50 disabled:text-slate-500"
          />
        ) : (
          <input
            value={textValue}
            type={field.type === 'integer' || field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : 'text'}
            disabled={disabled}
            onChange={(event) => {
              const raw = event.target.value;
              if (field.type === 'integer' || field.type === 'number') {
                onChange(raw === '' ? null : Number(raw), visibility);
              } else {
                onChange(raw, visibility);
              }
            }}
            className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/15 disabled:bg-slate-50 disabled:text-slate-500"
          />
        )}
      </label>
      <label className="block">
        <span className="mb-1.5 block text-xs font-semibold text-slate-700">Visible to</span>
        <select
          value={visibility}
          disabled={disabled || field.allowed_visibility.length < 2}
          onChange={(event) => onChange(value, event.target.value as ProfileVisibility)}
          className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 outline-none focus:border-teal-500 disabled:bg-slate-50 disabled:text-slate-400"
        >
          {field.allowed_visibility.map((option) => (
            <option key={option} value={option}>{visibilityLabel(option)}</option>
          ))}
        </select>
      </label>
    </div>
  );
}

function groupBySection(profile: MemberProfile): Array<[string, MemberProfileField[]]> {
  const order: string[] = [];
  const map = new Map<string, MemberProfileField[]>();
  for (const field of profile.fields) {
    const key = field.section_key || 'profile';
    if (!map.has(key)) {
      map.set(key, []);
      order.push(key);
    }
    map.get(key)!.push(field);
  }
  return order.map((key) => [key, map.get(key)!]);
}

function visibilityLabel(value: ProfileVisibility): string {
  return value === 'public' ? 'Anyone' : value === 'network' ? 'Network members' : 'Only me';
}

function initials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || '?';
}
