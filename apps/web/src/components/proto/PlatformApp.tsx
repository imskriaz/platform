'use client';
import { useState } from "react"
import {
  Home,
  Users,
  BriefcaseBusiness,
  MessageSquare,
  Bell,
  Search,
  Plus,
  MoreHorizontal,
  Image as ImageIcon,
  CalendarDays,
  FileText,
  ThumbsUp,
  MessageCircle,
  Repeat2,
  Send,
  Bookmark,
  ChevronDown,
  SlidersHorizontal,
  MapPin,
  ExternalLink,
  Check,
  X,
  Video,
  Newspaper,
  UserPlus,
  Sparkles,
  Settings,
  CircleHelp,
  Globe2,
  ShieldCheck,
  CheckCircle2,
} from "lucide-react"
import { Avatar, Btn } from "./DesignSystem"

const people = [
  { name: "Alex Mercer", role: "Principal Architect at AlumniCommons Global", mutual: "18 mutual network links" },
  { name: "Sarah Jenkins", role: "VP of Engineering at AlumniCommons Global", mutual: "7 mutual network links" },
  { name: "David Chen", role: "AI Research Lead at AlumniCommons Global", mutual: "12 mutual network links" },
]
const jobs = [
  { title: "Staff Backend Systems Engineer (Go & PostgreSQL)", company: "AlumniCommons Central Hub", place: "Remote · Partition 1", age: "2d ago", applicants: "87 applicants", easy: true },
  { title: "Chief AI Architect (Multi-Tenant RLS)", company: "Alpha Research Portal", place: "Remote · Partition 2", age: "1d ago", applicants: "42 applicants", easy: false },
  { title: "VP of Cyber Security & Compliance", company: "Beta Security Gateway", place: "Remote · Partition 3", age: "3d ago", applicants: "61 applicants", easy: false },
]

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <section className={`bg-white border border-slate-200/80 rounded-xl overflow-hidden ${className}`}>
      {children}
    </section>
  )
}

function MiniProfile({ onSaved }: { onSaved: () => void }) {
  return (
    <Card>
      <div className="h-16 bg-gradient-to-br from-teal-800 via-teal-600 to-teal-400" />
      <div className="px-4 pb-4 -mt-8">
        <div className="mb-3">
          <Avatar name="Alex Mercer" size="lg" />
        </div>
        <p className="text-sm font-bold text-slate-900 leading-tight">Alex Mercer</p>
        <p className="text-xs text-slate-500 mt-0.5 leading-4">Principal Architect at AlumniCommons Global</p>
        <div className="mt-3 pt-3 border-t border-slate-100 space-y-2">
          <div className="flex justify-between items-center text-xs">
            <span className="text-slate-500">Profile viewers</span>
            <span className="font-bold text-teal-700">184</span>
          </div>
          <div className="flex justify-between items-center text-xs">
            <span className="text-slate-500">Post impressions</span>
            <span className="font-bold text-teal-700">2,941</span>
          </div>
        </div>
        <div className="mt-3 pt-3 border-t border-slate-100">
          <button onClick={onSaved} className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-teal-700 transition-colors">
            <Bookmark size={13} />
            Saved items
          </button>
        </div>
      </div>
    </Card>
  )
}

function Post({ second = false }: { second?: boolean }) {
  const [liked, setLiked] = useState(false)
  const [commentsOpen, setCommentsOpen] = useState(false)
  const [comment, setComment] = useState("")
  const [comments, setComments] = useState<string[]>([])
  const author = second ? "David Chen" : "Sarah Jenkins"
  const role = second ? "Engineering leader · Alpha AI" : "Principal Architect at AlumniCommons Global"
  const time = second ? "5h" : "2h"
  const body = second
    ? "A team is not a collection of roles. It is a collection of promises people make to one another. Here are the practices that helped us scale with clarity."
    : "We just shipped our new design system — 140 components, fully tokenized, with a schema that lets every product surface adapt without a hard-coded field. Here's what we learned ↓"

  return (
    <Card>
      <div className="p-4 flex gap-3 items-start">
        <Avatar name={author} />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-slate-900 leading-tight">
            {author} <span className="font-normal text-slate-400">· 1st</span>
          </p>
          <p className="text-xs text-slate-500 mt-0.5">{role}</p>
          <p className="text-xs text-slate-400 mt-0.5">{time} · 🌐</p>
        </div>
        <button className="text-slate-400 hover:text-slate-600 transition-colors -mr-1">
          <MoreHorizontal size={18} />
        </button>
      </div>

      <p className="px-4 pb-4 text-sm leading-6 text-slate-700">{body}</p>

      {!second && (
        <>
          <img
            className="w-full h-52 object-cover"
            src="https://images.unsplash.com/photo-1559028012-481c04fa702d?w=1000&h=520&fit=crop&auto=format"
            alt="Design system component boards"
          />
          <div className="px-4 py-2.5 flex justify-between text-xs text-slate-400 border-t border-slate-100">
            <span className="flex items-center gap-1.5">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-teal-600 text-white text-xs">♥</span>
              {liked ? "248" : "247"} reactions
            </span>
            <span>34 comments · 8 reposts</span>
          </div>
        </>
      )}

      <div className="grid grid-cols-4 border-t border-slate-100 px-1">
        {[
          { label: "Like", icon: <ThumbsUp size={15} fill={liked ? "currentColor" : "none"} />, onClick: () => setLiked(!liked), active: liked },
          { label: "Comment", icon: <MessageCircle size={15} />, onClick: () => setCommentsOpen(v => !v), active: commentsOpen },
          { label: "Repost", icon: <Repeat2 size={15} />, onClick: () => setCommentsOpen(true), active: false },
          { label: "Send", icon: <Send size={15} />, onClick: () => setCommentsOpen(true), active: false },
        ].map(({ label, icon, onClick, active }) => (
          <button
            key={label}
            onClick={onClick}
            className={`flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold transition-colors hover:bg-slate-50 rounded-lg m-1 ${active ? "text-teal-700" : "text-slate-500 hover:text-slate-800"}`}
          >
            {icon}
            {label}
          </button>
        ))}
      </div>

      {commentsOpen && (
        <div className="border-t border-slate-100 bg-slate-50/60 px-4 py-3">
          <div className="flex gap-2 items-center">
            <Avatar name="Alex Mercer" size="xs" />
            <form
              onSubmit={e => { e.preventDefault(); if (comment.trim()) { setComments(v => [...v, comment.trim()]); setComment("") } }}
              className="flex flex-1 gap-2"
            >
              <input
                value={comment}
                onChange={e => setComment(e.target.value)}
                className="h-8 flex-1 min-w-0 rounded-full border border-slate-200 bg-white px-3 text-xs focus:outline-none focus:ring-1 focus:ring-teal-500"
                placeholder="Add a comment…"
              />
              <button className="text-xs font-bold text-teal-700 disabled:text-slate-300 px-1" disabled={!comment.trim()}>
                Post
              </button>
            </form>
          </div>
          {comments.map((c, i) => (
            <div key={i} className="ml-8 mt-2 rounded-xl bg-white border border-slate-100 px-3 py-2 text-xs text-slate-700">
              <span className="font-semibold">Alex Mercer</span>
              <p className="mt-0.5 text-slate-600">{c}</p>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

function Feed({ onCompose, onSaved }: { onCompose: () => void; onSaved: () => void }) {
  return (
    <div className="mx-auto grid max-w-[1128px] grid-cols-1 gap-4 px-4 py-5 lg:grid-cols-[220px_minmax(0,560px)_280px]">
      <aside className="hidden space-y-3 lg:block">
        <MiniProfile onSaved={onSaved} />
        <Card className="p-4 text-xs text-slate-600 space-y-2.5">
          <p className="font-bold text-slate-800 text-xs uppercase tracking-wider text-slate-400">Recent</p>
          {["# design-systems", "# product-design", "# web-development"].map(tag => (
            <p key={tag} className="hover:text-teal-700 cursor-pointer transition-colors">{tag}</p>
          ))}
          <button onClick={onSaved} className="border-t border-slate-100 pt-2.5 w-full text-left font-semibold text-teal-700 text-xs">
            Groups & events
          </button>
        </Card>
      </aside>

      <main className="space-y-3">
        <Card className="p-4">
          <div className="flex gap-3 items-center">
            <Avatar name="Alex Mercer" />
            <button
              onClick={onCompose}
              className="h-10 flex-1 rounded-full border border-slate-200 px-4 text-left text-sm text-slate-400 hover:bg-slate-50 hover:border-slate-300 transition-all"
            >
              What&apos;s on your mind?
            </button>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-1">
            {([[ImageIcon, "Media"], [CalendarDays, "Event"], [FileText, "Article"]] as const).map(([I, l]: any) => (
              <button
                key={l}
                onClick={onCompose}
                className="flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-50 hover:text-teal-700 rounded-lg transition-colors"
              >
                <I size={16} className="text-teal-600" />
                {l}
              </button>
            ))}
          </div>
        </Card>

        <div className="flex items-center gap-2 text-xs text-slate-400 px-1">
          <div className="h-px flex-1 bg-slate-200" />
          <span>Sort by</span>
          <button className="flex items-center gap-0.5 font-semibold text-slate-600">
            Top <ChevronDown size={12} />
          </button>
        </div>

        <Post />
        <Post second />
      </main>

      <aside className="hidden space-y-3 lg:block">
        <Card className="p-4">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">Add to your feed</h2>
          {people.slice(0, 2).map(p => (
            <div key={p.name} className="flex gap-3 mb-4 last:mb-0">
              <Avatar name={p.name} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-slate-900 leading-tight">{p.name}</p>
                <p className="text-xs text-slate-500 mt-0.5 leading-4">{p.role}</p>
                <button className="mt-2 rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-600 hover:border-teal-500 hover:text-teal-700 transition-colors">
                  + Follow
                </button>
              </div>
            </div>
          ))}
          <button onClick={onSaved} className="text-xs font-semibold text-teal-700 hover:underline mt-1">
            View all recommendations →
          </button>
        </Card>

        <Card className="p-4 bg-gradient-to-br from-teal-50 to-white">
          <div className="flex items-center gap-2 mb-2">
            <Sparkles size={14} className="text-teal-600" />
            <h2 className="text-xs font-bold text-slate-800">AlumniCommons Premium</h2>
          </div>
          <p className="text-xs text-slate-500 leading-4 mb-3">See who viewed your profile, get AI-powered insights, and stand out to recruiters.</p>
          <button className="w-full rounded-full bg-teal-600 py-2 text-xs font-bold text-white hover:bg-teal-700 transition-colors">
            Try Premium for free
          </button>
        </Card>

        <p className="px-2 text-xs text-slate-400 leading-5">
          About · Help · Privacy · Terms
          <br />
          AlumniCommons © 2026
        </p>
      </aside>
    </div>
  )
}

const NETWORK_CATEGORIES = [
  { id: "people", label: "People", icon: Users },
  { id: "jobs", label: "Jobs", icon: BriefcaseBusiness },
  { id: "events", label: "Events", icon: CalendarDays },
  { id: "pages", label: "Pages", icon: Newspaper },
  { id: "groups", label: "Groups", icon: Globe2 },
] as const
type NetworkCategory = typeof NETWORK_CATEGORIES[number]["id"]

function Network() {
  const [category, setCategory] = useState<NetworkCategory>("people")
  const [tab, setTab] = useState<"invitations"|"suggestions"|"followers">("invitations")
  const [accepted, setAccepted] = useState<string[]>([])
  const [ignored, setIgnored] = useState<string[]>([])
  const [connected, setConnected] = useState<string[]>([])
  const [following, setFollowing] = useState<string[]>([])

  const allPeople = [
    ...people,
    { name: "Elena Rostova", role: "Chief AI Architect at Alpha AI", mutual: "9 mutual network links" },
    { name: "Marcus Vance", role: "Senior Research Fellow at Alpha AI", mutual: "22 mutual network links" },
    { name: "Arthur Pendelton", role: "VP Cyber Security at Beta Systems", mutual: "15 mutual network links" },
  ]

  const invitations = allPeople.slice(0, 3).filter(p => !accepted.includes(p.name) && !ignored.includes(p.name))
  const suggestions = allPeople.slice(1)

  return (
    <div>
      {/* Top category nav */}
      <div className="bg-white border-b border-slate-200/80 sticky top-11 z-20">
        <div className="mx-auto max-w-[1128px] px-4 flex gap-1 overflow-x-auto">
          {NETWORK_CATEGORIES.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setCategory(id)}
              className={`flex items-center gap-2 px-4 py-3 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors ${
                category === id
                  ? "border-teal-600 text-teal-700"
                  : "border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300"
              }`}
            >
              <Icon size={15} />
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="mx-auto max-w-[1128px] px-4 py-5 grid gap-4 lg:grid-cols-[220px_1fr]">
        {/* Sidebar */}
        <aside className="hidden lg:block space-y-3">
          <Card className="p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">Manage network</p>
            {([
              [Users, "Connections", "84"],
              [UserPlus, "Following & followers", "312"],
              [CalendarDays, "Events", "4"],
              [Newspaper, "Pages", "2"],
            ] as const).map(([I, l, count]: any) => (
              <button key={l} className="w-full flex items-center gap-2.5 py-2.5 text-xs text-slate-600 hover:text-teal-700 transition-colors group">
                <I size={14} className="text-slate-400 group-hover:text-teal-600 shrink-0" />
                <span className="flex-1 text-left">{l}</span>
                <span className="text-xs font-semibold text-slate-400">{count}</span>
              </button>
            ))}
          </Card>
          <Card>
            <div
              className="relative h-32 bg-[#e8f5f3]"
              style={{
                backgroundImage: "linear-gradient(30deg,transparent 48%,rgba(13,148,136,.1) 49%,rgba(13,148,136,.1) 51%,transparent 52%),linear-gradient(120deg,transparent 48%,rgba(13,148,136,.08) 49%,rgba(13,148,136,.08) 51%,transparent 52%)",
                backgroundSize: "44px 36px",
              }}
            >
              {[{x:"20%",y:"50%"},{x:"52%",y:"28%"},{x:"72%",y:"62%"}].map((p,i)=>(
                <span key={i} className="absolute grid h-6 w-6 place-items-center rounded-full border-2 border-white bg-teal-600 text-white shadow-sm" style={{left:p.x,top:p.y}}>
                  <MapPin size={12}/>
                </span>
              ))}
              <div className="absolute bottom-2 left-2 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs font-semibold text-slate-600 shadow-sm">SF Bay Area</div>
            </div>
            <div className="p-3">
              <p className="text-xs font-bold text-slate-800 mb-1">Near you</p>
              <p className="text-xs text-slate-400 mb-2">12 professionals in your area</p>
              <button className="w-full rounded-full bg-teal-600 py-1.5 text-xs font-bold text-white hover:bg-teal-700 transition-colors">Explore map</button>
            </div>
          </Card>
        </aside>

        <div className="space-y-4">
          {/* People tab */}
          {category === "people" && (<>
            <div className="flex gap-1 bg-white border border-slate-200/80 rounded-2xl p-1">
              {(["invitations","suggestions","followers"] as const).map(t => (
                <button key={t} onClick={()=>setTab(t)} className={`flex-1 rounded-xl py-2 text-xs font-semibold capitalize transition-colors ${tab===t?"bg-teal-600 text-white shadow-sm":"text-slate-500 hover:text-slate-800"}`}>
                  {t}{t==="invitations"&&invitations.length>0?` (${invitations.length})`:""}
                </button>
              ))}
            </div>

            {tab === "invitations" && (
              <Card>
                <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                  <div>
                    <h1 className="font-bold text-slate-900">Pending invitations</h1>
                    <p className="text-xs text-slate-400 mt-0.5">{invitations.length} waiting for your response</p>
                  </div>
                </div>
                {invitations.length === 0 && (
                  <div className="flex flex-col items-center py-14 text-slate-400">
                    <Users size={32} className="mb-3 opacity-30"/>
                    <p className="text-sm font-semibold">All caught up!</p>
                    <p className="text-xs mt-1">No pending invitations.</p>
                  </div>
                )}
                {invitations.map(p => (
                  <div key={p.name} className="flex gap-4 px-5 py-4 border-b border-slate-100 last:border-0 items-center">
                    <Avatar name={p.name} size="lg"/>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-slate-900">{p.name}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{p.role}</p>
                      <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-1"><Users size={10}/>{p.mutual}</p>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <button onClick={()=>setIgnored(v=>[...v,p.name])} className="rounded-full border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-50 transition-colors">Ignore</button>
                      <button onClick={()=>setAccepted(v=>[...v,p.name])} className="rounded-full bg-teal-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-700 transition-colors">Accept</button>
                    </div>
                  </div>
                ))}
                {accepted.length>0 && (
                  <div className="px-5 py-3 bg-emerald-50 border-t border-emerald-100">
                    <p className="text-xs font-semibold text-emerald-700">✓ Connected with {accepted.join(", ")}</p>
                  </div>
                )}
              </Card>
            )}

            {tab === "suggestions" && (
              <Card>
                <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                  <div>
                    <h2 className="font-bold text-slate-900">People you may know</h2>
                    <p className="text-xs text-slate-400 mt-0.5">Based on your profile, connections and activity</p>
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
                  {suggestions.map(p=>(
                    <div key={p.name} className="p-5 flex flex-col">
                      <Avatar name={p.name} size="lg"/>
                      <p className="mt-3 text-sm font-bold text-slate-900 leading-tight">{p.name}</p>
                      <p className="mt-1 text-xs text-slate-500 leading-4 flex-1">{p.role}</p>
                      <p className="mt-1.5 text-xs text-slate-400 flex items-center gap-1"><Users size={10}/>{p.mutual}</p>
                      {connected.includes(p.name) ? (
                        <button className="mt-3 w-full rounded-full border border-slate-200 bg-slate-50 py-1.5 text-xs font-semibold text-slate-400 cursor-default flex items-center justify-center gap-1">
                          <Check size={12}/> Pending
                        </button>
                      ) : (
                        <button onClick={()=>setConnected(v=>[...v,p.name])} className="mt-3 w-full rounded-full border border-teal-600 py-1.5 text-xs font-bold text-teal-700 hover:bg-teal-50 transition-colors flex items-center justify-center gap-1">
                          <UserPlus size={12}/> Connect
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {tab === "followers" && (
              <Card>
                <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                  <div>
                    <h2 className="font-bold text-slate-900">Following & followers</h2>
                    <p className="text-xs text-slate-400 mt-0.5">312 people follow you · You follow 148</p>
                  </div>
                </div>
                {allPeople.map(p=>(
                  <div key={p.name} className="flex items-center gap-4 px-5 py-3.5 border-b border-slate-100 last:border-0">
                    <Avatar name={p.name} size="sm"/>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-slate-900">{p.name}</p>
                      <p className="text-xs text-slate-400">{p.role}</p>
                    </div>
                    <button onClick={()=>setFollowing(v=>v.includes(p.name)?v.filter(x=>x!==p.name):[...v,p.name])} className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${following.includes(p.name)?"border-slate-300 bg-slate-100 text-slate-500":"border-teal-600 text-teal-700 hover:bg-teal-50"}`}>
                      {following.includes(p.name)?"Following":"Follow"}
                    </button>
                  </div>
                ))}
              </Card>
            )}
          </>)}

          {/* Jobs tab */}
          {category === "jobs" && (
            <Card>
              <div className="px-5 py-4 border-b border-slate-100">
                <h2 className="font-bold text-slate-900">Jobs in your network</h2>
                <p className="text-xs text-slate-400 mt-0.5">Roles at companies where connections work</p>
              </div>
              {[
                { title: "Senior Product Designer", company: "Alpha AI", place: "Remote · United States", mutual: "3 connections work here", easy: true },
                { title: "Product Designer, Design Systems", company: "Figma", place: "San Francisco, CA", mutual: "7 connections work here", easy: false },
                { title: "Staff UX Designer", company: "Notion", place: "New York, NY · Hybrid", mutual: "2 connections work here", easy: false },
                { title: "Lead Product Designer", company: "Linear", place: "Remote · Worldwide", mutual: "5 connections work here", easy: true },
              ].map(j => (
                <div key={j.title} className="flex gap-4 px-5 py-4 border-b border-slate-100 last:border-0">
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-sm font-black text-teal-700">{j.company[0]}</div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-slate-900">{j.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{j.company} · {j.place}</p>
                    <p className="text-xs text-teal-600 mt-0.5 flex items-center gap-1"><Users size={10}/>{j.mutual}</p>
                    {j.easy && <span className="mt-1.5 inline-block rounded bg-blue-50 px-1.5 py-0.5 text-xs font-semibold text-blue-700">Easy Apply</span>}
                  </div>
                  <button className="shrink-0 self-start rounded-full border border-teal-600 px-3 py-1 text-xs font-semibold text-teal-700 hover:bg-teal-50 transition-colors">Apply</button>
                </div>
              ))}
            </Card>
          )}

          {/* Events tab */}
          {category === "events" && (
            <Card>
              <div className="px-5 py-4 border-b border-slate-100">
                <h2 className="font-bold text-slate-900">Upcoming events</h2>
                <p className="text-xs text-slate-400 mt-0.5">Events your connections are attending</p>
              </div>
              {[
                { name: "Config 2025 — Figma's Annual Design Conference", date: "Jun 18–19", place: "San Francisco, CA · In-person", going: 1240 },
                { name: "Product Design Summit", date: "Jul 8", place: "Online · Virtual", going: 430 },
                { name: "Design Systems Day", date: "Jul 22", place: "New York, NY · Hybrid", going: 318 },
              ].map(ev => (
                <div key={ev.name} className="flex gap-4 px-5 py-4 border-b border-slate-100 last:border-0 items-start">
                  <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-700 flex-col">
                    <CalendarDays size={20}/>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-slate-900 leading-tight">{ev.name}</p>
                    <p className="text-xs text-slate-500 mt-1">{ev.date} · {ev.place}</p>
                    <p className="text-xs text-slate-400 mt-0.5">{ev.going.toLocaleString()} attending</p>
                  </div>
                  <button className="shrink-0 rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-600 hover:border-teal-500 hover:text-teal-700 transition-colors">Attend</button>
                </div>
              ))}
            </Card>
          )}

          {/* Pages tab */}
          {category === "pages" && (
            <Card>
              <div className="px-5 py-4 border-b border-slate-100">
                <h2 className="font-bold text-slate-900">Pages to follow</h2>
                <p className="text-xs text-slate-400 mt-0.5">Companies and creators your connections follow</p>
              </div>
              {[
                { name: "Figma", desc: "Design software · 2.1M followers", mutual: "14 connections follow" },
                { name: "Vercel", desc: "Cloud infrastructure · 890K followers", mutual: "8 connections follow" },
                { name: "Linear", desc: "Project management · 420K followers", mutual: "5 connections follow" },
                { name: "Loom", desc: "Video communication · 310K followers", mutual: "3 connections follow" },
              ].map(pg => (
                <div key={pg.name} className="flex gap-4 px-5 py-4 border-b border-slate-100 last:border-0 items-center">
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-600 font-black text-sm">{pg.name[0]}</div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-slate-900">{pg.name}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{pg.desc}</p>
                    <p className="text-xs text-teal-600 mt-0.5">{pg.mutual}</p>
                  </div>
                  <button className="shrink-0 rounded-full border border-teal-600 px-3 py-1 text-xs font-semibold text-teal-700 hover:bg-teal-50 transition-colors">Follow</button>
                </div>
              ))}
            </Card>
          )}

          {/* Groups tab */}
          {category === "groups" && (
            <Card>
              <div className="px-5 py-4 border-b border-slate-100">
                <h2 className="font-bold text-slate-900">Groups you might like</h2>
                <p className="text-xs text-slate-400 mt-0.5">Based on your skills and connections</p>
              </div>
              {[
                { name: "Product Designers Guild", members: "48K members", activity: "892 posts/week", mutual: "6 connections" },
                { name: "Design Systems Community", members: "31K members", activity: "440 posts/week", mutual: "11 connections" },
                { name: "UX Research Network", members: "22K members", activity: "210 posts/week", mutual: "4 connections" },
                { name: "Founders & Makers", members: "67K members", activity: "1.2K posts/week", mutual: "9 connections" },
              ].map(g => (
                <div key={g.name} className="flex gap-4 px-5 py-4 border-b border-slate-100 last:border-0 items-center">
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-teal-50 text-teal-700"><Globe2 size={18}/></div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-slate-900">{g.name}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{g.members} · {g.activity}</p>
                    <p className="text-xs text-teal-600 mt-0.5">{g.mutual} are members</p>
                  </div>
                  <button className="shrink-0 rounded-full border border-teal-600 px-3 py-1 text-xs font-semibold text-teal-700 hover:bg-teal-50 transition-colors">Join</button>
                </div>
              ))}
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}

const allJobs = [
  { title: "Staff Backend Systems Engineer (Go & PostgreSQL)", company: "AlumniCommons Central Hub", place: "Remote · Partition 1", age: "2d ago", applicants: "87 applicants", easy: true, salary: "$160k–$210k", type: "Full-time" },
  { title: "Chief AI Architect (Multi-Tenant RLS)", company: "Alpha Research Portal", place: "Remote · Partition 2", age: "1d ago", applicants: "42 applicants", easy: false, salary: "$180k–$235k", type: "Full-time" },
  { title: "VP of Cyber Security & Compliance", company: "Beta Security Gateway", place: "Remote · Partition 3", age: "3d ago", applicants: "61 applicants", easy: false, salary: "$175k–$220k", type: "Full-time" },
  { title: "Go Platform Infrastructure Lead", company: "Go Platform Guild", place: "Remote · Worldwide", age: "4h ago", applicants: "28 applicants", easy: true, salary: "$150k–$190k", type: "Full-time" },
  { title: "Distributed Systems Reliability Engineer", company: "AlumniCommons Global", place: "Remote · Partition 1", age: "1d ago", applicants: "54 applicants", easy: true, salary: "$170k–$220k", type: "Full-time" },
]

function Jobs() {
  const [saved, setSaved] = useState<string[]>([])
  const [applied, setApplied] = useState<string[]>([])
  const [activeJob, setActiveJob] = useState(allJobs[0])
  const [filterTag, setFilterTag] = useState<string|null>(null)
  const [alertsOn, setAlertsOn] = useState(false)

  const displayed = filterTag === "Remote" ? allJobs.filter(j=>j.place.includes("Remote"))
    : filterTag === "Easy Apply" ? allJobs.filter(j=>j.easy)
    : allJobs

  return (
    <div className={`mx-auto max-w-[1128px] px-4 py-5 grid gap-4 ${activeJob ? '' : 'lg:grid-cols-[220px_1fr]'}`}>
      {/* Sidebar — hidden when a job detail is open */}
      <aside className={activeJob ? 'hidden' : 'hidden lg:block space-y-3'}>
        <Card className="p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">Jobs</p>
          {[
            { icon: Bookmark, label: "Saved jobs", count: saved.length },
            { icon: Send, label: "Applied", count: applied.length },
            { icon: Bell, label: "Job alerts", count: 3 },
            { icon: FileText, label: "Application settings", count: null },
          ].map(({ icon: I, label, count }) => (
            <button key={label} className="w-full flex items-center gap-2.5 py-2.5 text-xs text-slate-600 hover:text-teal-700 transition-colors group">
              <I size={14} className="text-slate-400 group-hover:text-teal-600 shrink-0"/>
              <span className="flex-1 text-left">{label}</span>
              {count != null && <span className="text-xs font-bold text-teal-700">{count}</span>}
            </button>
          ))}
          <button className="mt-3 w-full rounded-full bg-teal-600 py-2 text-xs font-bold text-white hover:bg-teal-700 transition-colors">
            Post a job
          </button>
        </Card>
        <Card className="p-4 bg-gradient-to-br from-blue-50 to-white">
          <p className="text-xs font-bold text-slate-800 mb-1">Job alert</p>
          <p className="text-xs text-slate-500 mb-3 leading-4">Get notified for "Product Designer" in San Francisco</p>
          <button onClick={()=>setAlertsOn(v=>!v)} className={`w-full rounded-full border py-1.5 text-xs font-bold transition-colors ${alertsOn?"border-teal-600 bg-teal-50 text-teal-700":"border-slate-300 text-slate-600 hover:border-teal-500"}`}>
            {alertsOn ? "✓ Alert on" : "Create alert"}
          </button>
        </Card>
      </aside>

      {/* Main: split list + detail */}
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        {/* Job list */}
        <Card className="flex flex-col">
          <div className="px-4 py-3.5 border-b border-slate-100">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h1 className="text-sm font-bold text-slate-900">Top picks for you</h1>
                <p className="text-xs text-slate-400">{displayed.length} roles · Based on your profile</p>
              </div>
              <button className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 text-slate-400 hover:text-slate-600 transition-colors">
                <SlidersHorizontal size={14}/>
              </button>
            </div>
            <div className="flex gap-1.5 overflow-x-auto">
              {["Remote","Easy Apply","Design systems"].map(tag=>(
                <button key={tag} onClick={()=>setFilterTag(filterTag===tag?null:tag)} className={`whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${filterTag===tag?"bg-teal-600 border-teal-600 text-white":"border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100"}`}>
                  {tag}
                </button>
              ))}
            </div>
          </div>
          <div className="divide-y divide-slate-100 flex-1 overflow-y-auto">
            {displayed.map(j=>(
              <article key={j.title} onClick={()=>setActiveJob(j)} className={`flex gap-3 px-4 py-3.5 cursor-pointer transition-colors ${activeJob.title===j.title?"bg-teal-50/70 border-l-2 border-teal-500":"hover:bg-slate-50/70 border-l-2 border-transparent"}`}>
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-sm font-black text-teal-700 shadow-sm">
                  {j.company[0]}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-slate-900 leading-tight">{j.title}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{j.company} · {j.place}</p>
                  <p className="text-xs text-slate-400 mt-0.5">{j.age} · {j.applicants}</p>
                  <div className="mt-1.5 flex gap-1">
                    {j.easy && <span className="rounded bg-blue-50 px-1.5 py-0.5 text-xs font-semibold text-blue-700">Easy Apply</span>}
                    <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-xs font-semibold text-emerald-700">Actively hiring</span>
                  </div>
                </div>
                <button onClick={e=>{e.stopPropagation();setSaved(v=>v.includes(j.title)?v.filter(x=>x!==j.title):[...v,j.title])}} className={`self-start mt-0.5 transition-colors ${saved.includes(j.title)?"text-teal-600":"text-slate-300 hover:text-teal-600"}`}>
                  <Bookmark size={16} fill={saved.includes(j.title)?"currentColor":"none"}/>
                </button>
              </article>
            ))}
          </div>
        </Card>

        {/* Job detail */}
        <Card className="hidden lg:flex flex-col">
          <div className="p-5 border-b border-slate-100">
            <div className="flex items-start gap-3">
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-lg font-black text-teal-700 shadow-sm">
                {activeJob.company[0]}
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-bold text-slate-900 leading-tight">{activeJob.title}</p>
                <p className="text-xs text-slate-600 mt-0.5">{activeJob.company}</p>
                <p className="text-xs text-slate-400 mt-0.5">{activeJob.place} · {activeJob.type}</p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600 font-semibold">{activeJob.salary}</span>
              {activeJob.easy && <span className="rounded-full bg-blue-50 px-2.5 py-1 text-blue-700 font-semibold">Easy Apply</span>}
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700 font-semibold">Actively reviewing</span>
            </div>
            <div className="mt-4 flex gap-2">
              {applied.includes(activeJob.title) ? (
                <button className="flex-1 rounded-full bg-slate-100 py-2 text-xs font-bold text-slate-500 cursor-default flex items-center justify-center gap-1.5">
                  <Check size={13}/> Applied
                </button>
              ) : (
                <button onClick={()=>setApplied(v=>[...v,activeJob.title])} className="flex-1 rounded-full bg-teal-600 py-2 text-xs font-bold text-white hover:bg-teal-700 transition-colors">
                  {activeJob.easy ? "Easy Apply" : "Apply now"}
                </button>
              )}
              <button onClick={()=>setSaved(v=>v.includes(activeJob.title)?v.filter(x=>x!==activeJob.title):[...v,activeJob.title])} className={`rounded-full border px-3 py-2 text-xs font-semibold transition-colors ${saved.includes(activeJob.title)?"border-teal-600 text-teal-700 bg-teal-50":"border-slate-300 text-slate-600 hover:border-teal-500"}`}>
                <Bookmark size={14} fill={saved.includes(activeJob.title)?"currentColor":"none"}/>
              </button>
            </div>
          </div>
          <div className="p-5 flex-1 overflow-y-auto space-y-4">
            <div>
              <h3 className="text-xs font-bold text-slate-800 mb-2">About the role</h3>
              <p className="text-xs text-slate-600 leading-5">
                We're looking for a thoughtful, experienced designer who cares about craft and systems. You'll work closely with engineering and product to define how {activeJob.company}'s core experiences look and feel — and ensure they scale across every surface.
              </p>
            </div>
            <div>
              <h3 className="text-xs font-bold text-slate-800 mb-2">Responsibilities</h3>
              <ul className="space-y-1.5">
                {["Lead design for core product areas end-to-end","Contribute to and maintain the design system","Partner with engineers and PMs to ship high-quality work","Drive design reviews and cross-functional alignment"].map(item=>(
                  <li key={item} className="flex gap-2 text-xs text-slate-600 leading-5">
                    <span className="text-teal-500 mt-0.5 shrink-0">•</span>{item}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-xs font-bold text-slate-800 mb-2">Requirements</h3>
              <ul className="space-y-1.5">
                {["5+ years of product design experience","Strong portfolio with shipped products","Deep knowledge of design systems","Figma expert"].map(item=>(
                  <li key={item} className="flex gap-2 text-xs text-slate-600 leading-5">
                    <span className="text-teal-500 mt-0.5 shrink-0">•</span>{item}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-100 p-3">
              <p className="text-xs font-bold text-slate-700 mb-1">About {activeJob.company}</p>
              <p className="text-xs text-slate-500 leading-4">A top-tier company building tools that millions rely on. Backed by leading investors with a strong design culture.</p>
            </div>
          </div>
        </Card>
      </div>
    </div>
  )
}

function Messaging() {
  const [text, setText] = useState("")
  const [active, setActive] = useState(0)
  const contacts = ["Elena Rostova", "Arthur Pendelton", "Diana Prince"]
  const previews = ["Love the direction! Let's sync tomorrow…", "Sent over the API docs yesterday", "Available for a call this week?"]
  return (
    <div className="mx-auto max-w-[1128px] px-4 py-5 h-full">
      <div className="grid grid-cols-[minmax(200px,280px)_1fr] h-full bg-white border border-slate-200/80 rounded-2xl overflow-hidden" style={{ minHeight: "calc(100vh - 100px)" }}>
        <aside className="border-r border-slate-100 flex flex-col">
          <div className="p-4 border-b border-slate-100">
            <p className="font-bold text-slate-900 text-sm">Messaging</p>
            <div className="relative mt-3">
              <Search size={13} className="absolute left-2.5 top-2.5 text-slate-400" />
              <input className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-7 pr-3 text-xs focus:outline-none focus:ring-1 focus:ring-teal-500" placeholder="Search messages" />
            </div>
          </div>
          {contacts.map((n, i) => (
            <button key={n} onClick={() => setActive(i)} className={`flex gap-3 p-3.5 text-left transition-colors ${active === i ? "bg-teal-50" : "hover:bg-slate-50"}`}>
              <Avatar name={n} size="sm" online={i === 0} />
              <span className="min-w-0">
                <b className={`block text-xs truncate ${active === i ? "text-teal-800" : "text-slate-900"}`}>{n}</b>
                <span className="block truncate text-xs text-slate-400 mt-0.5">{previews[i]}</span>
              </span>
            </button>
          ))}
        </aside>

        <main className="flex flex-col min-w-0">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3.5">
            <div>
              <p className="text-sm font-bold text-slate-900">{contacts[active]}</p>
              <p className="text-xs text-slate-400 mt-0.5">{active === 0 ? "Design Lead · Active now" : "Active 2h ago"}</p>
            </div>
            <div className="flex gap-3 text-slate-400">
              <button className="hover:text-slate-600 transition-colors"><Video size={17} /></button>
              <button className="hover:text-slate-600 transition-colors"><MoreHorizontal size={18} /></button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            <p className="w-fit max-w-[75%] rounded-2xl rounded-tl-sm bg-slate-100 px-3.5 py-2.5 text-sm text-slate-700">
              Hey! Saw your post about the design system. Really impressive work!
            </p>
            <p className="ml-auto w-fit max-w-[75%] rounded-2xl rounded-tr-sm bg-teal-600 px-3.5 py-2.5 text-sm text-white">
              Thanks so much! It was a huge team effort honestly.
            </p>
            <p className="w-fit max-w-[75%] rounded-2xl rounded-tl-sm bg-slate-100 px-3.5 py-2.5 text-sm text-slate-700">
              Would you be open to sharing how you structured the token architecture?
            </p>
          </div>

          <div className="border-t border-slate-100 p-3">
            <div className="flex gap-2 items-center">
              <input
                value={text}
                onChange={e => setText(e.target.value)}
                className="h-10 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm focus:outline-none focus:ring-1 focus:ring-teal-500"
                placeholder="Write a message…"
              />
              <button className={`grid h-10 w-10 place-items-center rounded-xl transition-colors ${text ? "bg-teal-600 text-white hover:bg-teal-700" : "bg-slate-100 text-slate-400"}`}>
                <Send size={16} />
              </button>
            </div>
          </div>
        </main>
      </div>
    </div>
  )
}

const SECTIONS = [
  { icon: FileText, label: "About", desc: "Introduce yourself and highlight what makes you stand out." },
  { icon: BriefcaseBusiness, label: "Work experience", desc: "Add a position to show your career history." },
  { icon: Newspaper, label: "Education", desc: "Add your degrees and certifications." },
  { icon: Sparkles, label: "Skills", desc: "Showcase the skills that define your expertise." },
  { icon: ImageIcon, label: "Featured", desc: "Highlight your best work, posts, or links." },
  { icon: UserPlus, label: "Volunteering", desc: "Share causes you care about." },
  { icon: Newspaper, label: "Publications", desc: "Add articles, papers, or books you've authored." },
  { icon: CalendarDays, label: "Certifications", desc: "Add licenses and professional certifications." },
]

function AddSectionModal({ close }: { close: () => void }) {
  const [added, setAdded] = useState<string[]>([])
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 backdrop-blur-sm p-4">
      <div className="w-full max-w-[480px] bg-white rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h2 className="font-bold text-slate-900">Add profile section</h2>
          <button onClick={close} className="grid h-7 w-7 place-items-center rounded-full hover:bg-slate-100 text-slate-400 transition-colors">
            <X size={16} />
          </button>
        </div>
        <div className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto">
          {SECTIONS.map(({ icon: Icon, label, desc }) => {
            const done = added.includes(label)
            return (
              <div key={label} className="flex items-center gap-4 px-5 py-3.5 hover:bg-slate-50 transition-colors">
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-500">
                  <Icon size={16} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-slate-900">{label}</p>
                  <p className="text-xs text-slate-400 mt-0.5 leading-4">{desc}</p>
                </div>
                <button
                  onClick={() => setAdded(v => done ? v.filter(x => x !== label) : [...v, label])}
                  className={`shrink-0 grid h-7 w-7 place-items-center rounded-full border transition-colors ${done ? "border-teal-500 bg-teal-50 text-teal-600" : "border-slate-300 text-slate-400 hover:border-teal-500 hover:text-teal-600"}`}
                >
                  {done ? <Check size={13} /> : <Plus size={13} />}
                </button>
              </div>
            )
          })}
        </div>
        <div className="flex justify-end gap-2 px-5 py-4 border-t border-slate-100">
          <button onClick={close} className="rounded-full border border-slate-300 px-4 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors">Cancel</button>
          <button onClick={close} className="rounded-full bg-teal-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-teal-700 transition-colors">
            Save {added.length > 0 ? `(${added.length})` : ""}
          </button>
        </div>
      </div>
    </div>
  )
}

function AddExperienceModal({ close, save }: { close: () => void; save: (entry: { org: string; role: string; period: string; location: string; desc: string; color: string }) => void }) {
  const [role, setRole] = useState("")
  const [org, setOrg] = useState("")
  const [location, setLocation] = useState("")
  const [desc, setDesc] = useState("")
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-4" role="dialog" aria-modal="true" aria-labelledby="add-experience-title">
      <form onSubmit={event => { event.preventDefault(); if (!role.trim() || !org.trim()) return; save({ role: role.trim(), org: org.trim(), period: "Aug 2026 – Present", location: location.trim() || "Remote", desc: desc.trim() || "New experience added to your profile.", color: "bg-teal-100 text-teal-700" }); close() }} className="max-h-[min(640px,calc(100vh-2rem))] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><div><h2 id="add-experience-title" className="text-base font-bold text-slate-900">Add experience</h2><p className="mt-0.5 text-xs text-slate-500">Add a role to your profile.</p></div><button type="button" onClick={close} aria-label="Close add experience modal" className="grid h-8 w-8 place-items-center rounded-full text-slate-400 hover:bg-slate-100"><X size={17} /></button></div>
        <div className="space-y-4 p-5"><label className="block text-xs font-semibold text-slate-700">Title<input autoFocus value={role} onChange={event => setRole(event.target.value)} required className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal focus:outline-none focus:ring-2 focus:ring-teal-500" placeholder="e.g. Staff Product Designer" /></label><label className="block text-xs font-semibold text-slate-700">Company<input value={org} onChange={event => setOrg(event.target.value)} required className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal focus:outline-none focus:ring-2 focus:ring-teal-500" placeholder="Company name" /></label><label className="block text-xs font-semibold text-slate-700">Location<input value={location} onChange={event => setLocation(event.target.value)} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm font-normal focus:outline-none focus:ring-2 focus:ring-teal-500" placeholder="City, region, or Remote" /></label><label className="block text-xs font-semibold text-slate-700">Description<textarea value={desc} onChange={event => setDesc(event.target.value)} className="mt-1.5 min-h-24 w-full resize-y rounded-lg border border-slate-200 p-3 text-sm font-normal focus:outline-none focus:ring-2 focus:ring-teal-500" placeholder="Describe your role and impact" /></label></div>
        <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-4"><button type="button" onClick={close} className="rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50">Cancel</button><button type="submit" className="rounded-full bg-teal-600 px-4 py-2 text-xs font-bold text-white hover:bg-teal-700">Save experience</button></div>
      </form>
    </div>
  )
}

function ProfilePage({ onCompose }: { onCompose: () => void }) {
  const [openToOpen, setOpenToOpen] = useState(false)
  const [addSection, setAddSection] = useState(false)
  const [connected, setConnected] = useState(false)
  const [connectPending, setConnectPending] = useState(false)
  const [following, setFollowing] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [addExperience, setAddExperience] = useState(false)
  const skills = ["Product Design", "Design Systems", "Figma", "UX Strategy", "Prototyping", "Token Architecture", "B2B SaaS", "Component Libraries"]
  const [experience, setExperience] = useState([
    { org: "AlumniCommons Global Inc.", role: "Senior Product Designer", period: "Jan 2023 – Present · 1 yr 7 mos", location: "San Francisco, CA · Hybrid", desc: "Leading design of the core platform and design system. Own the component library (140+ components), token architecture, and cross-functional design reviews.", color: "bg-violet-100 text-violet-700" },
    { org: "Figma", role: "Product Designer", period: "Mar 2021 – Dec 2022 · 1 yr 10 mos", location: "Remote", desc: "Worked on the editor canvas and collaboration features. Contributed to the auto layout redesign shipped to 4M+ users.", color: "bg-blue-100 text-blue-700" },
    { org: "IDEO", role: "UX Designer", period: "Jun 2019 – Feb 2021 · 1 yr 9 mos", location: "San Francisco, CA", desc: "Human-centered design consulting across healthcare, fintech, and enterprise software clients.", color: "bg-orange-100 text-orange-700" },
  ])
  const education = [
    { school: "Carnegie Mellon University", degree: "M.Des, Interaction Design", period: "2017 – 2019" },
    { school: "UC San Diego", degree: "B.S, Cognitive Science", period: "2013 – 2017" },
  ]
  const activity = [
    { text: "We just shipped our new design system — 140 components, fully tokenized…", time: "2h ago", likes: 247, comments: 34 },
    { text: "Great conversation at Config 2026 about the future of component APIs. Here are my notes…", time: "3d ago", likes: 512, comments: 61 },
  ]

  return (
    <>
    {addSection && <AddSectionModal close={() => setAddSection(false)} />}
    <div className="mx-auto max-w-[1128px] px-4 py-5 grid gap-3 lg:grid-cols-[minmax(0,1fr)_280px]">
      <div className="space-y-3 min-w-0">
        {/* Hero card */}
        <Card>
          <div className="relative h-52 bg-gradient-to-br from-teal-900 via-teal-700 to-teal-400 overflow-hidden">
            <img
              src="https://images.unsplash.com/photo-1557804506-669a67965ba0?w=900&h=200&fit=crop&auto=format"
              alt="Profile banner"
              className="w-full h-full object-cover opacity-60 mix-blend-luminosity"
            />
          </div>
          <div className="px-6 pb-5">
            <div className="-mt-16 flex flex-wrap items-end justify-between gap-3">
              <div className="relative">
                <div className="h-28 w-28 rounded-2xl border-4 border-white bg-teal-600 grid place-items-center shadow-md">
                  <span className="text-4xl font-black text-white">AM</span>
                </div>
                <span className="absolute -bottom-1 -right-1 h-5 w-5 rounded-full border-2 border-white bg-emerald-500" />
              </div>
              <div className="flex gap-2 pb-1">
                <button
                  onClick={() => setOpenToOpen(v => !v)}
                  className="flex items-center gap-1.5 rounded-full border border-teal-600 px-3.5 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-50 transition-colors"
                >
                  Open to <ChevronDown size={13} />
                </button>
                <button onClick={() => setAddSection(true)} className="flex items-center gap-1.5 rounded-full border border-slate-300 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-teal-500 hover:text-teal-700 hover:bg-teal-50 transition-colors">
                  <Plus size={13} /> Add section
                </button>
                <button className="grid h-8 w-8 place-items-center rounded-full border border-slate-200 text-slate-400 hover:text-slate-700 transition-colors">
                  <MoreHorizontal size={16} />
                </button>
              </div>
            </div>
            {openToOpen && (
              <div className="mt-3 rounded-xl border border-teal-200 bg-teal-50 p-4">
                <p className="text-xs font-bold text-teal-800 mb-2">Open to work</p>
                <div className="flex flex-wrap gap-2">
                  {["Full-time roles", "Contract", "Freelance", "Advisory"].map(opt => (
                    <label key={opt} className="flex items-center gap-1.5 text-xs text-teal-700 cursor-pointer">
                      <input type="checkbox" className="accent-teal-600" defaultChecked={opt === "Full-time roles"} />
                      {opt}
                    </label>
                  ))}
                </div>
                <button onClick={() => setOpenToOpen(false)} className="mt-3 text-xs font-semibold text-teal-700 hover:underline">Save preferences</button>
              </div>
            )}
            <div className="mt-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h1 className="text-xl font-bold text-slate-900 leading-tight">Alex Mercer</h1>
                  <p className="mt-1 text-sm text-slate-600">Principal Architect at AlumniCommons Global Inc.</p>
                  <p className="text-xs text-slate-400 mt-0.5">Design systems · Platform UX · Token architecture</p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                <span className="flex items-center gap-1"><MapPin size={12} /> San Francisco, California</span>
                <button className="font-semibold text-teal-700 hover:underline">Contact info</button>
              </div>
              <div className="mt-2 flex items-center gap-3 text-xs">
                <button className="font-bold text-teal-700 hover:underline">500+ connections</button>
                <span className="text-slate-300">·</span>
                <span className="text-slate-500">184 profile views this week</span>
              </div>
              <div className="mt-4 flex flex-wrap gap-2 relative">
                <button className="rounded-full bg-teal-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-teal-700 transition-colors flex items-center gap-1.5">
                  <MessageSquare size={13} /> Message
                </button>
                <button
                  onClick={() => { if (!connected) { setConnectPending(true); setTimeout(() => { setConnectPending(false); setConnected(true) }, 1200) } }}
                  className={`rounded-full px-4 py-1.5 text-xs font-bold transition-all flex items-center gap-1.5 ${
                    connected ? "border border-slate-300 bg-slate-50 text-slate-500 cursor-default"
                    : connectPending ? "border border-teal-300 bg-teal-50 text-teal-600 cursor-wait"
                    : "border border-teal-600 text-teal-700 hover:bg-teal-50"
                  }`}
                >
                  {connected ? <><Check size={13} /> Connected</> : connectPending ? "Sending…" : <><UserPlus size={13} /> Connect</>}
                </button>
                <button
                  onClick={() => setFollowing(v => !v)}
                  className={`rounded-full border px-4 py-1.5 text-xs font-semibold transition-colors ${following ? "border-slate-300 bg-slate-100 text-slate-600" : "border-slate-300 text-slate-600 hover:border-slate-400 hover:bg-slate-50"}`}
                >
                  {following ? "Following ✓" : "Follow"}
                </button>
                <div className="relative">
                  <button
                    onClick={() => setMoreOpen(v => !v)}
                    className="rounded-full border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-50 transition-colors flex items-center gap-1"
                  >
                    More <ChevronDown size={12} />
                  </button>
                  {moreOpen && (
                    <div className="absolute left-0 top-9 z-20 w-52 rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
                      {["Share profile", "Save to PDF", "Block or report", "Remove connection"].map(opt => (
                        <button key={opt} onClick={() => setMoreOpen(false)} className={`w-full px-4 py-2.5 text-left text-xs transition-colors hover:bg-slate-50 ${opt === "Block or report" || opt === "Remove connection" ? "text-red-500" : "text-slate-700"}`}>
                          {opt}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </Card>

        {/* About */}
        <Card className="p-6">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-bold text-slate-900">About</h2>
            <button className="grid h-7 w-7 place-items-center rounded-full hover:bg-slate-100 text-slate-400 transition-colors"><MoreHorizontal size={15} /></button>
          </div>
          <p className="text-sm leading-6 text-slate-600">
            Product designer with 7+ years of experience shaping complex B2B tools. I specialize in building adaptable design systems — where product surfaces, forms, and information architecture evolve with the teams using them.
          </p>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            I care deeply about the relationship between design tokens, component APIs, and the humans who use them. Currently leading platform UX and the full design system at AlumniCommons Global Inc.
          </p>
          <div className="mt-4 flex flex-wrap gap-1.5">
            {skills.slice(0, 5).map(s => (
              <span key={s} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">{s}</span>
            ))}
          </div>
        </Card>

        {/* Activity */}
        <Card className="p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-bold text-slate-900">Activity</h2>
              <p className="text-xs text-slate-400 mt-0.5">2,941 followers</p>
            </div>
            <Btn variant="secondary" size="sm" onClick={onCompose}>Create a post</Btn>
          </div>
          <div className="space-y-4">
            {activity.map(post => (
              <div key={post.text} className="border border-slate-100 rounded-xl p-4 hover:border-slate-200 transition-colors">
                <p className="text-xs text-slate-400 mb-1.5">Alex Mercer posted · {post.time}</p>
                <p className="text-sm text-slate-700 leading-5 line-clamp-2">{post.text}</p>
                <p className="mt-2 text-xs text-slate-400">{post.likes} likes · {post.comments} comments</p>
              </div>
            ))}
          </div>
          <button className="mt-4 text-xs font-semibold text-slate-600 hover:text-teal-700 transition-colors">Show all activity →</button>
        </Card>

        {/* Experience */}
        <Card className="p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-bold text-slate-900">Experience</h2>
            <div className="flex gap-1">
              <button onClick={() => setAddExperience(true)} aria-label="Add experience" className="grid h-7 w-7 place-items-center rounded-full hover:bg-slate-100 text-slate-400 transition-colors"><Plus size={15} /></button>
              <button className="grid h-7 w-7 place-items-center rounded-full hover:bg-slate-100 text-slate-400 transition-colors"><MoreHorizontal size={15} /></button>
            </div>
          </div>
          <div className="space-y-0">
            {experience.map((item, i) => (
              <div key={item.org} className={`flex gap-4 py-4 ${i > 0 ? "border-t border-slate-100" : ""}`}>
                <div className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl text-base font-black ${item.color}`}>
                  {item.org[0]}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-900">{item.role}</p>
                  <p className="text-xs text-slate-600 mt-0.5">{item.org} · Full-time</p>
                  <p className="text-xs text-slate-400 mt-0.5">{item.period}</p>
                  <p className="text-xs text-slate-400">{item.location}</p>
                  <p className="mt-2 text-xs text-slate-600 leading-5">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>

        {/* Education */}
        <Card className="p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-bold text-slate-900">Education</h2>
            <button className="grid h-7 w-7 place-items-center rounded-full hover:bg-slate-100 text-slate-400 transition-colors"><Plus size={15} /></button>
          </div>
          {education.map((item, i) => (
            <div key={item.school} className={`flex gap-4 py-4 ${i > 0 ? "border-t border-slate-100" : ""}`}>
              <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-indigo-100 text-indigo-700 text-base font-black">
                {item.school[0]}
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900">{item.school}</p>
                <p className="text-xs text-slate-600 mt-0.5">{item.degree}</p>
                <p className="text-xs text-slate-400 mt-0.5">{item.period}</p>
              </div>
            </div>
          ))}
        </Card>

        {/* Skills */}
        <Card className="p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-bold text-slate-900">Skills</h2>
            <button className="grid h-7 w-7 place-items-center rounded-full hover:bg-slate-100 text-slate-400 transition-colors"><Plus size={15} /></button>
          </div>
          <div className="flex flex-wrap gap-2">
            {skills.map(s => (
              <div key={s} className="rounded-xl border border-slate-200 px-3 py-2 hover:border-teal-200 hover:bg-teal-50 transition-colors cursor-default">
                <p className="text-xs font-semibold text-slate-700">{s}</p>
                <p className="text-xs text-slate-400 mt-0.5">Endorsed by 12</p>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Right sidebar */}
      <div className="hidden lg:block space-y-3">
        <Card className="p-4">
          <h3 className="text-xs font-bold text-slate-800 mb-3">Profile language</h3>
          <p className="text-xs text-slate-600">English</p>
        </Card>

        <Card className="p-4">
          <h3 className="text-xs font-bold text-slate-800 mb-3">Public profile & URL</h3>
          <p className="text-xs text-teal-700 font-mono break-all">alumnicommons.io/in/alexmorgan</p>
          <button className="mt-2 text-xs font-semibold text-teal-700 hover:underline">Edit custom URL</button>
        </Card>

        <Card className="p-4">
          <h3 className="text-xs font-bold text-slate-800 mb-3">People also viewed</h3>
          {people.map(p => (
            <div key={p.name} className="flex gap-2.5 mb-3 last:mb-0">
              <Avatar name={p.name} size="sm" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 leading-tight truncate">{p.name}</p>
                <p className="text-xs text-slate-400 leading-4 truncate">{p.role}</p>
                <button className="mt-1 rounded-full border border-slate-300 px-2 py-0.5 text-xs font-semibold text-slate-600 hover:border-teal-500 hover:text-teal-700 transition-colors">Connect</button>
              </div>
            </div>
          ))}
        </Card>

        <Card className="p-4 bg-gradient-to-br from-amber-50 to-white border-amber-200">
          <div className="flex items-center gap-2 mb-2">
            <Sparkles size={14} className="text-amber-500" />
            <h3 className="text-xs font-bold text-slate-800">Premium insights</h3>
          </div>
          <p className="text-xs text-slate-500 leading-4 mb-3">See who viewed your profile and how you compare to other applicants.</p>
          <button className="w-full rounded-full bg-amber-500 py-1.5 text-xs font-bold text-white hover:bg-amber-600 transition-colors">Try Premium free</button>
        </Card>
      </div>
    </div>
    </>
  )
}

const notifItems = [
  { id: "n1", type: "connection", avatar: "Maya Patel", text: "Maya Patel accepted your invitation to connect.", sub: "Product Design Lead at Airbnb", time: "1h ago", cta: "Message" },
  { id: "n2", type: "post", avatar: "Sarah Jenkins", text: "Sarah Jenkins posted something you might like.", sub: "We just shipped our new design system — 140 components…", time: "2h ago", cta: "View post" },
  { id: "n3", type: "profile", avatar: null, text: "Your profile appeared in 27 searches this week.", sub: "You're ranking well for 'Product Designer' in San Francisco.", time: "4h ago", cta: "View analytics" },
  { id: "n4", type: "follow", avatar: "Jordan Lee", text: "Jordan Lee started following you.", sub: "Staff Engineer at Vercel · 7 mutual connections", time: "6h ago", cta: "Follow back" },
  { id: "n5", type: "reaction", avatar: "Ada Okafor", text: "Ada Okafor and 12 others reacted to your post.", sub: "\"We just shipped our new design system…\"", time: "8h ago", cta: "View post" },
  { id: "n6", type: "job", avatar: null, text: "New job alert: 3 new Senior Product Designer roles.", sub: "Alpha AI, Linear, AlumniCommons Global — matching your preferences.", time: "1d ago", cta: "View jobs" },
  { id: "n7", type: "mention", avatar: "Elena Rostova", text: "Elena Rostova mentioned you in a comment.", sub: "\"Agree with @Alex Mercer — token-first architecture is the way.\"", time: "2d ago", cta: "View comment" },
]

function Notifications() {
  const [read, setRead] = useState<string[]>([])
  const [filter, setFilter] = useState<"all"|"jobs"|"posts"|"connections">("all")

  const filtered = filter === "all" ? notifItems
    : filter === "jobs" ? notifItems.filter(n => n.type === "job")
    : filter === "posts" ? notifItems.filter(n => n.type === "post" || n.type === "reaction" || n.type === "mention")
    : notifItems.filter(n => n.type === "connection" || n.type === "follow")

  const unread = notifItems.filter(n => !read.includes(n.id)).length

  return (
    <div className="mx-auto max-w-[1128px] px-4 py-5 grid gap-4 lg:grid-cols-[220px_1fr]">
      {/* Sidebar */}
      <aside className="hidden lg:block space-y-3">
        <Card className="p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">Filter notifications</p>
          {([
            ["all", Bell, "All notifications", notifItems.length],
            ["jobs", BriefcaseBusiness, "Jobs", 1],
            ["posts", FileText, "Posts & mentions", 3],
            ["connections", Users, "Connections", 2],
          ] as const).map(([f, I, label, count]: any) => (
            <button key={f} onClick={() => setFilter(f)} className={`w-full flex items-center gap-2.5 py-2.5 text-xs transition-colors rounded-lg px-2 -mx-2 ${filter === f ? "text-teal-700 bg-teal-50 font-semibold" : "text-slate-600 hover:text-teal-700"}`}>
              <I size={14} className={filter === f ? "text-teal-600" : "text-slate-400"} />
              <span className="flex-1 text-left">{label}</span>
              <span className={`text-xs font-bold rounded-full px-1.5 py-0.5 ${filter === f ? "bg-teal-600 text-white" : "bg-slate-100 text-slate-500"}`}>{count}</span>
            </button>
          ))}
        </Card>
        <Card className="p-4">
          <p className="text-xs font-bold text-slate-800 mb-1">Notification settings</p>
          <p className="text-xs text-slate-400 mb-3 leading-4">Control what you're notified about and how.</p>
          <button className="text-xs font-semibold text-teal-700 hover:underline">Manage settings →</button>
        </Card>
      </aside>

      <Card>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div>
            <h1 className="font-bold text-slate-900">Notifications</h1>
            {unread > 0 && <p className="text-xs text-slate-400 mt-0.5">{unread} unread</p>}
          </div>
          <button onClick={() => setRead(notifItems.map(n => n.id))} className="text-xs font-semibold text-teal-700 hover:underline">
            Mark all as read
          </button>
        </div>
        {filtered.map(item => {
          const isRead = read.includes(item.id)
          const iconEl = item.type === "connection" ? <Users size={16}/> : item.type === "post" || item.type === "reaction" ? <ThumbsUp size={16}/> : item.type === "job" ? <BriefcaseBusiness size={16}/> : item.type === "mention" ? <MessageCircle size={16}/> : item.type === "follow" ? <UserPlus size={16}/> : <Bell size={16}/>
          return (
            <div key={item.id} onClick={() => setRead(v => [...v, item.id])} className={`flex gap-4 px-5 py-4 border-b border-slate-100 last:border-0 cursor-pointer transition-colors hover:bg-slate-50/60 ${!isRead ? "bg-teal-50/30" : ""}`}>
              <div className="relative shrink-0">
                {item.avatar ? (
                  <Avatar name={item.avatar} size="sm"/>
                ) : (
                  <div className={`grid h-9 w-9 place-items-center rounded-full ${isRead ? "bg-slate-100 text-slate-400" : "bg-teal-100 text-teal-700"}`}>
                    {iconEl}
                  </div>
                )}
                {item.avatar && (
                  <div className={`absolute -bottom-0.5 -right-0.5 grid h-5 w-5 place-items-center rounded-full border-2 border-white ${isRead ? "bg-slate-200 text-slate-500" : "bg-teal-500 text-white"}`}>
                    <span className="scale-75">{iconEl}</span>
                  </div>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className={`text-sm leading-5 ${isRead ? "text-slate-600" : "text-slate-900 font-medium"}`}>{item.text}</p>
                <p className="text-xs text-slate-400 mt-0.5 leading-4">{item.sub}</p>
                <div className="flex items-center gap-3 mt-2">
                  <span className="text-xs text-slate-400">{item.time}</span>
                  <button className="text-xs font-semibold text-teal-700 hover:underline">{item.cta}</button>
                </div>
              </div>
              {!isRead && <div className="mt-2 h-2 w-2 shrink-0 rounded-full bg-teal-600"/>}
            </div>
          )
        })}
      </Card>
    </div>
  )
}

const savedItems = [
  { id: "s1", title: "Design system architecture: a practical guide", type: "Post", when: "2 days ago", author: "Sarah Jenkins", preview: "We just shipped our new design system — 140 components, fully tokenized…" },
  { id: "s2", title: "Senior Product Designer — Alpha AI", type: "Job", when: "Yesterday", author: "Alpha AI", preview: "Remote · $160k–$210k · Easy Apply · 87 applicants" },
  { id: "s3", title: "The craft of building calm enterprise software", type: "Article", when: "2 days ago", author: "David Chen", preview: "A team is not a collection of roles. It is a collection of promises…" },
  { id: "s4", title: "Product Designer, Design Systems — Figma", type: "Job", when: "3 days ago", author: "Figma", preview: "San Francisco, CA · $140k–$185k · 142 applicants" },
  { id: "s5", title: "How I built a schema-driven CMS in 6 weeks", type: "Post", when: "4 days ago", author: "Ada Okafor", preview: "Here's the architecture that let us ship 4 admin panels with one codebase…" },
]

function Saved({ setActive }: { setActive: (view: string) => void }) {
  const [removed, setRemoved] = useState<string[]>([])
  const [filterType, setFilterType] = useState<string>("All")
  const visible = savedItems.filter(s => !removed.includes(s.id) && (filterType === "All" || s.type === filterType))

  return (
    <div className="mx-auto max-w-[1128px] px-4 py-5 grid gap-4 lg:grid-cols-[220px_1fr]">
      {/* Sidebar */}
      <aside className="hidden lg:block">
        <Card className="p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">Filter saved</p>
          {["All", "Post", "Article", "Job"].map(t => (
            <button key={t} onClick={() => setFilterType(t)} className={`w-full flex items-center gap-2.5 py-2.5 text-xs transition-colors rounded-lg px-2 -mx-2 ${filterType === t ? "text-teal-700 bg-teal-50 font-semibold" : "text-slate-600 hover:text-teal-700"}`}>
              {t === "Job" ? <BriefcaseBusiness size={14} className={filterType===t?"text-teal-600":"text-slate-400"}/> : t === "Article" ? <FileText size={14} className={filterType===t?"text-teal-600":"text-slate-400"}/> : <Bookmark size={14} className={filterType===t?"text-teal-600":"text-slate-400"}/>}
              <span className="flex-1 text-left">{t}</span>
              <span className="text-xs font-semibold text-slate-400">{t==="All"?savedItems.length:savedItems.filter(s=>s.type===t).length}</span>
            </button>
          ))}
        </Card>
      </aside>

      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <p className="text-sm font-bold text-slate-800">{visible.length} saved item{visible.length !== 1 ? "s" : ""}</p>
        </div>
        {visible.length === 0 && (
          <Card className="flex flex-col items-center py-16 text-slate-400">
            <Bookmark size={32} className="mb-3 opacity-30"/>
            <p className="text-sm font-semibold">Nothing saved here</p>
            <p className="text-xs mt-1">Items you save will appear in this view.</p>
          </Card>
        )}
        {visible.map(item => (
          <Card key={item.id} className="p-4">
            <div className="flex gap-4">
              <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl text-sm font-black ${item.type === "Job" ? "bg-blue-100 text-blue-700" : item.type === "Article" ? "bg-violet-100 text-violet-700" : "bg-teal-100 text-teal-700"}`}>
                {item.type === "Job" ? <BriefcaseBusiness size={18}/> : item.type === "Article" ? <FileText size={18}/> : <Newspaper size={18}/>}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className={`text-xs font-bold uppercase tracking-wider ${item.type==="Job"?"text-blue-600":item.type==="Article"?"text-violet-600":"text-teal-600"}`}>{item.type}</span>
                    <p className="text-sm font-bold text-slate-900 leading-tight mt-0.5">{item.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{item.author}</p>
                  </div>
                  <button onClick={() => setRemoved(v => [...v, item.id])} className="text-slate-300 hover:text-red-400 transition-colors shrink-0 mt-0.5">
                    <X size={15}/>
                  </button>
                </div>
                <p className="mt-1.5 text-xs text-slate-400 leading-4 line-clamp-2">{item.preview}</p>
                <div className="mt-2.5 flex items-center gap-3">
                  <span className="text-xs text-slate-400">Saved {item.when}</span>
                  <button onClick={() => setActive(item.type === "Job" ? "jobs" : "home")} className="text-xs font-semibold text-teal-700 hover:underline">
                    {item.type === "Job" ? "View job" : "Read post"}
                  </button>
                </div>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  )
}

function Composer({ close }: { close: () => void }) {
  const [content, setContent] = useState("")
  const [posted, setPosted] = useState(false)
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4">
      <Card className="w-full max-w-[540px] shadow-2xl flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h2 className="font-bold text-slate-900">Create a post</h2>
          <button onClick={close} className="grid h-7 w-7 place-items-center rounded-full hover:bg-slate-100 text-slate-500 transition-colors">
            <X size={18} />
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex-1">
          <div className="flex gap-3 items-center mb-4">
            <Avatar name="Alex Mercer" size="sm" />
            <div>
              <p className="text-sm font-semibold text-slate-900">Alex Mercer</p>
              <button className="mt-0.5 rounded-full border border-slate-200 px-2.5 py-0.5 text-xs text-slate-500 hover:border-slate-300 transition-colors">
                🌐 Anyone
              </button>
            </div>
          </div>
          <textarea
            value={content}
            onChange={e => setContent(e.target.value)}
            placeholder="What do you want to talk about?"
            className="w-full h-36 resize-none text-sm text-slate-800 placeholder:text-slate-400 outline-none leading-6"
            autoFocus
          />
          <div className="flex items-center justify-between mt-3 pt-3 border-t border-slate-100">
            <div className="flex gap-3 text-slate-400">
              {[ImageIcon, Video, CalendarDays].map((I, i) => (
                <button key={i} className="hover:text-teal-700 transition-colors"><I size={18} /></button>
              ))}
            </div>
            <button
              onClick={() => { setPosted(true); setTimeout(close, 700) }}
              disabled={!content}
              className="rounded-full bg-teal-600 px-5 py-1.5 text-xs font-bold text-white disabled:opacity-30 hover:bg-teal-700 transition-colors"
            >
              {posted ? "Posted!" : "Post"}
            </button>
          </div>
        </div>
      </Card>
    </div>
  )
}

const SEARCH_CATEGORIES = ["All", "People", "Jobs", "Posts", "Companies", "Schools", "Events"]
const RECENTS = ["design systems", "product designer remote", "Maya Patel"]
const SUGGESTIONS = [
  { name: "Maya Patel", sub: "Product Design Lead at Airbnb", type: "person" },
  { name: "Jordan Lee", sub: "Staff Engineer at Vercel", type: "person" },
  { name: "Design Systems", sub: "7,412 followers · Topic", type: "topic" },
  { name: "Senior Product Designer", sub: "Jobs · 340 open roles", type: "job" },
  { name: "Figma", sub: "Company · 1,200 employees", type: "company" },
]

function SearchBar({ setActive }: { setActive: (v: string) => void }) {
  const [query, setQuery] = useState("")
  const [focused, setFocused] = useState(false)
  const [category, setCategory] = useState("All")
  const [searchResults, setSearchResults] = useState(false)
  const ref = useState(() => ({ current: null as HTMLDivElement | null }))[0]

  const filtered = query
    ? SUGGESTIONS.filter(s => s.name.toLowerCase().includes(query.toLowerCase()) || s.sub.toLowerCase().includes(query.toLowerCase()))
    : []
  const showDropdown = focused && !searchResults
  const categoryFiltered = category === "All" ? filtered : filtered.filter(result => {
    const resultCategory = result.type === "person" ? "People" : result.type === "job" ? "Jobs" : result.type === "company" ? "Companies" : result.type === "topic" ? "Posts" : "All"
    return resultCategory === category
  })

  function doSearch() {
    if (query.trim()) setSearchResults(true)
  }

  return (
    <>
      {/* Search results overlay */}
      {searchResults && (
        <div className="fixed inset-0 z-40 bg-slate-900/20 backdrop-blur-[1px]" onClick={() => setSearchResults(false)} />
      )}
      {searchResults && (
        <div className="fixed left-0 right-0 top-11 z-50 bg-white border-b border-slate-200 shadow-lg">
          <div className="mx-auto max-w-[1128px] px-4">
            {/* Category tabs */}
            <div className="flex gap-0 overflow-x-auto">
              {SEARCH_CATEGORIES.map(cat => (
                <button
                  key={cat}
                  onClick={() => setCategory(cat)}
                  className={`px-4 py-2.5 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors ${category === cat ? "border-teal-600 text-teal-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>
          <div className="mx-auto max-w-[1128px] px-4 py-4 grid gap-4 lg:grid-cols-[1fr_280px]">
            <div className="space-y-2">
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-bold text-slate-800">
                  {category === "All" ? `Results for "${query}"` : `${category} matching "${query}"`}
                </p>
                <div className="flex gap-2">
                  <button className="flex items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors">
                    <SlidersHorizontal size={12} /> Filters
                  </button>
                </div>
              </div>
              {categoryFiltered.map(s => (
                <button
                  key={s.name}
                  onClick={() => { setSearchResults(false); setActive(s.type === "person" ? "profile" : s.type === "job" ? "jobs" : "network") }}
                  className="flex w-full items-center gap-3 rounded-xl border border-slate-100 bg-white p-3 text-left hover:border-teal-200 hover:bg-teal-50/30 transition-colors"
                >
                  <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl text-sm font-bold text-white ${s.type === "person" ? "bg-teal-600" : s.type === "job" ? "bg-blue-500" : s.type === "company" ? "bg-violet-500" : "bg-slate-500"}`}>
                    {s.name[0]}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-slate-900 leading-tight">{s.name}</p>
                    <p className="text-xs text-slate-400 mt-0.5">{s.sub}</p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
                    s.type === "person" ? "bg-teal-50 text-teal-700" :
                    s.type === "job" ? "bg-blue-50 text-blue-700" :
                    s.type === "company" ? "bg-violet-50 text-violet-700" :
                    "bg-slate-100 text-slate-600"
                  }`}>
                    {s.type === "person" ? "Person" : s.type === "job" ? "Job" : s.type === "company" ? "Company" : "Topic"}
                  </span>
                </button>
              ))}
              {categoryFiltered.length === 0 && <Card className="p-8 text-center text-xs text-slate-400">No {category.toLowerCase()} results match this search.</Card>}
            </div>
            <aside className="hidden lg:block space-y-3">
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="text-xs font-bold text-slate-800 mb-3">Search filters</p>
                {["Connections", "Location", "Industry", "Date posted"].map(f => (
                  <div key={f} className="flex items-center justify-between py-2 border-b border-slate-100 last:border-0">
                    <span className="text-xs text-slate-600">{f}</span>
                    <ChevronDown size={13} className="text-slate-400" />
                  </div>
                ))}
              </div>
            </aside>
          </div>
        </div>
      )}

      {/* Inline search input */}
      <div className="relative block" style={{ minWidth: 200 }}>
        <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
        <input
          value={query}
          onChange={e => { setQuery(e.target.value); setSearchResults(false) }}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 150)}
          onKeyDown={e => { if (e.key === "Enter") doSearch(); if (e.key === "Escape") { setSearchResults(false); setFocused(false) } }}
          className="h-8 w-full rounded-md bg-slate-100 pl-8 pr-3 text-xs focus:outline-none focus:bg-white focus:ring-1 focus:ring-teal-500 transition-all"
          placeholder="Search"
        />

        {/* Typeahead dropdown */}
        {showDropdown && (
          <div className="absolute left-0 top-9 z-50 w-80 rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
            {!query && (
              <>
                <div className="px-3 pt-3 pb-1">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Recent</p>
                </div>
                {RECENTS.map(r => (
                  <button key={r} onClick={() => { setQuery(r); doSearch() }} className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 transition-colors">
                    <div className="grid h-6 w-6 place-items-center rounded-full bg-slate-100 text-slate-400"><Search size={11} /></div>
                    {r}
                  </button>
                ))}
                <div className="border-t border-slate-100 px-3 pt-2 pb-1 mt-1">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Try searching for</p>
                </div>
                {["People", "Jobs", "Companies", "Posts"].map(cat => (
                  <button key={cat} onClick={() => { setQuery(cat); doSearch() }} className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 transition-colors">
                    <div className="grid h-6 w-6 place-items-center rounded-full bg-teal-50 text-teal-600"><Search size={11} /></div>
                    {cat}
                  </button>
                ))}
              </>
            )}
            {query && filtered.length > 0 && (
              <>
                {filtered.map(s => (
                  <button key={s.name} onClick={() => { setQuery(""); setFocused(false); setActive(s.type === "person" ? "profile" : s.type === "job" ? "jobs" : "network") }} className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left hover:bg-slate-50 transition-colors">
                    <div className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg text-xs font-bold text-white ${s.type === "person" ? "bg-teal-600" : s.type === "job" ? "bg-blue-500" : "bg-violet-500"}`}>{s.name[0]}</div>
                    <div>
                      <p className="text-xs font-semibold text-slate-900">{s.name}</p>
                      <p className="text-xs text-slate-400">{s.sub}</p>
                    </div>
                  </button>
                ))}
                <button onClick={doSearch} className="flex w-full items-center gap-2 border-t border-slate-100 px-3 py-2.5 text-xs font-semibold text-teal-700 hover:bg-teal-50 transition-colors">
                  <Search size={12} /> See all results for &ldquo;{query}&rdquo;
                </button>
              </>
            )}
            {query && filtered.length === 0 && (
              <div className="px-3 py-4 text-xs text-slate-400 text-center">No results for &ldquo;{query}&rdquo;</div>
            )}
          </div>
        )}
      </div>
    </>
  )
}

function AccountLayout({ title, description, children, onBack }: { title: string; description: string; children: React.ReactNode; onBack: () => void }) {
  return (
    <div className="mx-auto max-w-[1128px] px-4 py-6">
      <button onClick={onBack} className="mb-4 text-xs font-semibold text-teal-700 hover:underline">← Back to home</button>
      <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,640px)]">
        <Card className="h-fit p-3">
          <p className="px-2 pb-2 text-xs font-bold uppercase tracking-wider text-slate-400">Account</p>
          {["My Membership", "Settings & Privacy", "Help", "Language"].map(item => <p key={item} className="px-2 py-2 text-xs text-slate-600">{item}</p>)}
        </Card>
        <div className="space-y-4">
          <div><h1 className="text-xl font-bold text-slate-900">{title}</h1><p className="mt-1 text-sm text-slate-500">{description}</p></div>
          {children}
        </div>
      </div>
    </div>
  )
}

function Membership({ onBack }: { onBack: () => void }) {
  const [premium, setPremium] = useState(false)
  return <AccountLayout title="My Membership" description="Manage your plan and professional tools." onBack={onBack}>
    <Card className="p-5">
      <div className="flex items-start gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl bg-teal-50 text-teal-700"><ShieldCheck size={20} /></div><div className="flex-1"><p className="text-sm font-bold text-slate-900">{premium ? "AlumniCommons Premium" : "AlumniCommons Basic"}</p><p className="mt-1 text-xs leading-5 text-slate-500">{premium ? "Advanced insights, InMail, and priority applicant tools are active." : "Your essential networking features are active."}</p></div></div>
      <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4"><span className="text-xs font-medium text-slate-600">{premium ? "$29.99 / month" : "Free"}</span><button onClick={() => setPremium(value => !value)} className="rounded-full bg-teal-600 px-4 py-2 text-xs font-bold text-white hover:bg-teal-700">{premium ? "Manage plan" : "Try Premium"}</button></div>
    </Card>
    <Card className="divide-y divide-slate-100">{["Who viewed your profile", "Advanced job insights", "Message people outside your network"].map((feature, index) => <div key={feature} className="flex items-center gap-3 px-5 py-4"><CheckCircle2 size={16} className={premium || index === 0 ? "text-teal-600" : "text-slate-300"} /><span className="text-sm text-slate-700">{feature}</span></div>)}</Card>
  </AccountLayout>
}

function SettingsPage({ onBack }: { onBack: () => void }) {
  const [privacy, setPrivacy] = useState(true); const [readReceipts, setReadReceipts] = useState(true)
  const Toggle = ({ value, onChange }: { value: boolean; onChange: () => void }) => <button onClick={onChange} aria-pressed={value} className={`relative h-5 w-9 rounded-full transition-colors ${value ? "bg-teal-600" : "bg-slate-300"}`}><span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${value ? "translate-x-4" : "translate-x-0.5"}`} /></button>
  return <AccountLayout title="Settings & Privacy" description="Control how your profile and activity appear on AlumniCommons." onBack={onBack}>
    <Card className="divide-y divide-slate-100">{[["Profile visibility", "Let your profile appear in search results", privacy, () => setPrivacy(v => !v)], ["Read receipts", "Show when you have read messages", readReceipts, () => setReadReceipts(v => !v)]].map(([name, detail, value, toggle]) => <div key={name as string} className="flex items-center gap-4 p-5"><div className="flex-1"><p className="text-sm font-semibold text-slate-800">{name as string}</p><p className="mt-1 text-xs text-slate-500">{detail as string}</p></div><Toggle value={value as boolean} onChange={toggle as () => void} /></div>)}</Card>
  </AccountLayout>
}

function HelpPage({ onBack }: { onBack: () => void }) {
 const [open, setOpen] = useState<number | null>(null); const faqs = ["How do I update my profile?", "How do connection requests work?", "Where can I manage job alerts?"]
 return <AccountLayout title="Help Center" description="Find quick answers and support for your AlumniCommons account." onBack={onBack}><Card className="divide-y divide-slate-100">{faqs.map((question, index) => <button key={question} onClick={() => setOpen(open === index ? null : index)} className="w-full px-5 py-4 text-left"><p className="text-sm font-semibold text-slate-800">{question}</p>{open === index && <p className="mt-2 text-xs leading-5 text-slate-500">Use the profile menu to access this setting. Changes apply immediately within your current network.</p>}</button>)}</Card></AccountLayout>
}

function LanguagePage({ onBack }: { onBack: () => void }) { const [language, setLanguage] = useState("English (US)"); return <AccountLayout title="Language" description="Choose the language used throughout AlumniCommons." onBack={onBack}><Card className="p-5"><label className="text-xs font-semibold text-slate-700">Display language</label><select value={language} onChange={event => setLanguage(event.target.value)} className="mt-2 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-500"><option>English (US)</option><option>English (UK)</option><option>Español</option><option>Français</option></select><p className="mt-3 text-xs text-slate-500">Your preference is saved locally for this session.</p></Card></AccountLayout> }

function ActivityPage({ onBack }: { onBack: () => void }) { const [tab, setTab] = useState("Posts"); return <AccountLayout title="Posts & Activity" description="A record of your conversations and contributions." onBack={onBack}><Card><div className="flex border-b border-slate-100">{["Posts", "Comments", "Reactions"].map(item => <button key={item} onClick={() => setTab(item)} className={`px-4 py-3 text-xs font-semibold ${tab === item ? "border-b-2 border-teal-600 text-teal-700" : "text-slate-500"}`}>{item}</button>)}</div><div className="p-5 text-sm text-slate-600">Your recent {tab.toLowerCase()} will appear here as you use AlumniCommons.</div></Card></AccountLayout> }

function JobPreferences({ onBack }: { onBack: () => void }) { const [remote, setRemote] = useState(true); const [alerts, setAlerts] = useState(true); return <AccountLayout title="Job Preferences" description="Set the criteria AlumniCommons uses to surface relevant roles." onBack={onBack}><Card className="space-y-5 p-5"><div><label className="text-xs font-semibold text-slate-700">Open to work</label><select className="mt-2 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"><option>Product design roles</option><option>Design leadership roles</option></select></div>{[["Remote opportunities", remote, setRemote], ["Job alert emails", alerts, setAlerts]].map(([label, value, setter]) => <label key={label as string} className="flex items-center justify-between text-sm text-slate-700"><span>{label as string}</span><input type="checkbox" checked={value as boolean} onChange={() => (setter as React.Dispatch<React.SetStateAction<boolean>>)(v => !v)} className="h-4 w-4 accent-teal-600" /></label>)}</Card></AccountLayout> }

function MeMenu({ active, setActive }: { active: string; setActive: (v: string) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="relative flex h-full items-stretch border-l border-slate-200 ml-1">
      <button
        onClick={() => setOpen(v => !v)}
        className={`flex items-center gap-1 px-3 transition-opacity ${active === "profile" ? "opacity-100" : "opacity-60 hover:opacity-100"}`}
      >
        <Avatar name="Alex Mercer" size="xs" />
        <ChevronDown size={11} className="text-slate-400" />
      </button>
      {open && (
        <div className="absolute right-0 top-12 w-64 rounded-xl border border-slate-200 bg-white shadow-xl z-50 overflow-hidden">
          {/* Profile summary */}
          <div className="flex gap-2.5 px-3 py-3 border-b border-slate-100 items-center">
            <Avatar name="Alex Mercer" size="sm" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-slate-900 leading-tight">Alex Mercer</p>
              <p className="text-xs text-slate-400 truncate">Senior Product Designer</p>
            </div>
            <button
              onClick={() => { setActive("profile"); setOpen(false) }}
              className="shrink-0 rounded-full border border-teal-600 px-2.5 py-1 text-xs font-semibold text-teal-700 hover:bg-teal-50 transition-colors"
            >
              View
            </button>
          </div>
          {/* Account */}
          <div className="py-1 border-b border-slate-100">
            <p className="px-4 pt-2 pb-1 text-xs font-bold uppercase tracking-wider text-slate-400">Account</p>
            {[
              { label: "My Membership", action: () => { setActive("membership"); setOpen(false) } },
              { label: "Settings & Privacy", action: () => { setActive("settings"); setOpen(false) } },
              { label: "Help", action: () => { setActive("help"); setOpen(false) } },
              { label: "Language", action: () => { setActive("language"); setOpen(false) } },
            ].map(item => (
              <button key={item.label} onClick={item.action} className="w-full px-4 py-2 text-left text-xs text-slate-600 hover:bg-slate-50 transition-colors">
                {item.label}
              </button>
            ))}
          </div>
          {/* Manage */}
          <div className="py-1 border-b border-slate-100">
            <p className="px-4 pt-2 pb-1 text-xs font-bold uppercase tracking-wider text-slate-400">Manage</p>
            {[
              { label: "Posts & Activity", action: () => { setActive("activity"); setOpen(false) } },
              { label: "Saved Items", action: () => { setActive("saved"); setOpen(false) } },
              { label: "Job Preferences", action: () => { setActive("job-preferences"); setOpen(false) } },
            ].map(item => (
              <button key={item.label} onClick={item.action} className="w-full px-4 py-2 text-left text-xs text-slate-600 hover:bg-slate-50 transition-colors">
                {item.label}
              </button>
            ))}
          </div>
          <button onClick={() => setOpen(false)} className="w-full px-4 py-3 text-left text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors">
            Sign Out
          </button>
        </div>
      )}
    </div>
  )
}

export default function LinkedInApp() {
  const [active, setActive] = useState("home")
  const [search, setSearch] = useState("")
  const [composer, setComposer] = useState(false)
  const [networkOpen, setNetworkOpen] = useState(false)

  const nav = [
    { id: "home", icon: Home, label: "Home" },
    { id: "network", icon: Users, label: "My Network" },
    { id: "jobs", icon: BriefcaseBusiness, label: "Jobs" },
    { id: "messaging", icon: MessageSquare, label: "Messaging" },
    { id: "notifications", icon: Bell, label: "Notifications" },
  ]

  const view =
    active === "network" ? <Network /> :
    active === "jobs" ? <Jobs /> :
    active === "messaging" ? <Messaging /> :
    active === "notifications" ? <Notifications /> :
    active === "profile" ? <ProfilePage onCompose={() => setComposer(true)} /> :
    active === "saved" ? <Saved setActive={setActive} /> :
    active === "membership" ? <Membership onBack={() => setActive("home")} /> :
    active === "settings" ? <SettingsPage onBack={() => setActive("home")} /> :
    active === "help" ? <HelpPage onBack={() => setActive("home")} /> :
    active === "language" ? <LanguagePage onBack={() => setActive("home")} /> :
    active === "activity" ? <ActivityPage onBack={() => setActive("home")} /> :
    active === "job-preferences" ? <JobPreferences onBack={() => setActive("home")} /> :
    <Feed onCompose={() => setComposer(true)} onSaved={() => setActive("saved")} />

  return (
    <div className="h-full overflow-y-auto bg-[#f1f5f9] text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-11 max-w-[1128px] items-center gap-2 px-4">
          {/* Logo + network switcher */}
          <div className="relative">
            <button
              onClick={() => setNetworkOpen(v => !v)}
              className={`flex items-center gap-2 rounded-xl px-2 py-1.5 border transition-colors ${networkOpen ? 'bg-slate-50 border-slate-200' : 'border-transparent hover:bg-slate-50 hover:border-slate-200'}`}
            >
              <div className="grid h-7 w-7 place-items-center rounded-lg bg-teal-600 text-white font-bold text-sm shadow-sm shrink-0">N</div>
              <div className="text-left leading-tight">
                <p className="text-xs font-bold text-slate-900">AlumniCommons Pro</p>
                <p className="text-[10px] text-slate-400">Community</p>
              </div>
              <ChevronDown size={12} className={`text-slate-400 transition-transform shrink-0 ${networkOpen ? 'rotate-180' : ''}`} />
            </button>
            {networkOpen && (
              <div className="absolute left-0 top-12 w-56 rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
                {/* View site */}
                <div className="p-1.5 border-b border-slate-100">
                  <button
                    onClick={() => setNetworkOpen(false)}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-teal-700 hover:bg-teal-50 transition-colors"
                  >
                    <ExternalLink size={12} className="text-teal-600" />
                    View site
                    <span className="ml-auto text-[10px] font-normal text-slate-400">alumnicommons.io/pro</span>
                  </button>
                </div>
                {/* Network list */}
                <div className="p-1.5">
                  <p className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Your Networks</p>
                  {[{ name: "AlumniCommons Professional", color: "bg-teal-600", initial: "N" }, { name: "AlumniCommons Global Design Guild", color: "bg-slate-600", initial: "L" }].map((net, i) => (
                    <button key={net.name} onClick={() => setNetworkOpen(false)} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-slate-50 transition-colors">
                      <span className={`grid h-5 w-5 shrink-0 place-items-center rounded text-[10px] font-bold text-white ${net.color}`}>{net.initial}</span>
                      <span className="flex-1 text-slate-700 font-medium">{net.name}</span>
                      {i === 0 && <Check size={12} className="text-teal-600 shrink-0" />}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Search */}
          <SearchBar setActive={setActive} />

          {/* Nav */}
          <nav className="ml-auto flex h-full items-stretch">
            {nav.map(({ id, icon: Icon, label }) => (
              <button
                key={id}
                onClick={() => setActive(id)}
                className={`relative flex min-w-[56px] flex-col items-center justify-center gap-0.5 px-3 text-xs font-medium transition-colors ${
                  active === id ? "text-slate-900" : "text-slate-400 hover:text-slate-700"
                }`}
              >
                <Icon size={19} strokeWidth={active === id ? 2.5 : 1.8} />
                <span>{label}</span>
                {active === id && <div className="absolute bottom-0 left-3 right-3 h-0.5 rounded-full bg-teal-600" />}
                {id === "notifications" && active !== "notifications" && (
                  <i className="absolute right-3 top-2.5 h-1.5 w-1.5 rounded-full bg-teal-600" />
                )}
              </button>
            ))}
          </nav>

          {/* Me dropdown */}
          <MeMenu active={active} setActive={setActive} />
        </div>
      </header>

      {view}
      {composer && <Composer close={() => setComposer(false)} />}

      <button
        onClick={() => setComposer(true)}
        className="fixed bottom-20 right-4 grid h-12 w-12 place-items-center rounded-full bg-teal-600 text-white shadow-lg hover:bg-teal-700 transition-colors lg:hidden"
      >
        <Plus size={20} />
      </button>
    </div>
  )
}
