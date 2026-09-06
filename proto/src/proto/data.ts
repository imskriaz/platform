import type {
  Account, ActivityLogEntry, Application, Budget, BloodDonorEntry, CvEntry, Committee, CommitteePosition, Company,
  ContentItem, DocumentItem, Election, EventItem, Extension, Experience, FeedItem, Group, Job, MembershipPlan,
  LedgerEntry, MediaItem, Meeting, Member, MemberType, Network, Notice, PaymentTxn,
  PointLogEntry, PointRule, Product, ProfileField, ProfileVisit, Proposal, ReportItem, RoleDef,
  Site, Task, MentorshipOffer, FormDef, FormSettings, CommentItem, TaxonomyTerm, ContactRequest, Conversation,
  Connection, ConnectionInvitation, ContactBookEntry, AchievementDef, RewardItem, RewardLevel, Invoice, PaymentMethod,
  JobAlert, NotificationPrefMap, WebmailMessage, Cause, PartnerItem, SiteStat,
  Article, SupportTicket, FeedbackEntry, FaqItem, BatchResultRow, TopperRow, AwardShowcase, LeaderboardVote,
  Campus, ResultRecord, SemesterRecord, CourseGrade, SyncRun, ButexSourceDoc,
  Poll, Motion, Course, CourseEnrollment, GameDef, GameLeaderEntry, GameIdea, ComplianceFlag, AdCampaign, AiChatTurn, AiUsageEntry, BannerTemplate,
} from "./types";

export const PRODUCT_NAME = "Riverside";

/* ---------------- Networks & Sites ---------------- */

export const networks: Network[] = [
  { id: "ruaa", name: "Riverside University Alumni Association", short: "RUAA", domain: "ruaa.org", plan: "Pro", planStatus: "active", renews: "14 Mar 2027", sitesCount: 4, membersCount: 12840, status: "active" },
  { id: "glha", name: "Green Lake High Alumni", short: "GLHA", domain: "glha.org", plan: "Standard", planStatus: "expiring", renews: "22 Sep 2026", sitesCount: 2, membersCount: 1943, status: "active" },
  { id: "mits", name: "Marine Institute of Technology & Sciences", short: "MITS", domain: "mits-alumni.net", plan: "Trial", planStatus: "trial", renews: "13 Sep 2026", sitesCount: 1, membersCount: 812, status: "active" },
];

export const sites: Site[] = [
  { id: "ruaa-main", networkId: "ruaa", name: "Riverside Alumni", chapter: "Central Community", region: "Global", path: "ruaa.org", tagline: "The home of Riverside University alumni — 12,840 strong.", theme: "Community", status: "active", members: 12840, posts: 486, registered: "12 Jan 2024" },
  { id: "ruaa-dhaka", networkId: "ruaa", name: "Dhaka Chapter", chapter: "Dhaka", region: "Bangladesh", path: "ruaa.org/dhaka", tagline: "Events, mentorship and the annual reunion.", theme: "Community", status: "active", members: 3211, posts: 112, registered: "3 Mar 2024" },
  { id: "ruaa-na", networkId: "ruaa", name: "North America Chapter", chapter: "North America", region: "USA & Canada", path: "ruaa.org/na", tagline: "Regional meetups and career network.", theme: "Bulletin", status: "active", members: 2484, posts: 78, registered: "20 May 2024" },
  { id: "ruaa-eu", networkId: "ruaa", name: "Europe Chapter", chapter: "Europe", region: "EU & UK", path: "ruaa.org/eu", tagline: "Chapter in formation.", theme: "Bulletin", status: "draft", members: 0, posts: 3, registered: "19 Aug 2026" },
  { id: "glha-main", networkId: "glha", name: "Green Lake Alumni", chapter: "Central Community", region: "USA", path: "glha.org", tagline: "Stay connected with Green Lake High.", theme: "Bulletin", status: "active", members: 1943, posts: 96, registered: "8 Feb 2024" },
  { id: "mits-main", networkId: "mits", name: "MITS Alumni", chapter: "Central Community", region: "Bangladesh", path: "mits-alumni.net", tagline: "Marine engineers stay afloat together.", theme: "Journal", status: "active", members: 812, posts: 312, registered: "2 Jun 2026" },
];

export const activeSite = sites[0];
export const activeNetwork = networks[0];

/* ---------------- Members ---------------- */

export const members: Member[] = [
  { id: "m-001", name: "Amara Osei", bloodGroup: "O+", bloodDonor: true, highlight: "none", handle: "amara-osei", email: "amara.osei@ruaa.example", phone: "+880 1711-000001", headline: "Chief Technology Officer at Delta Systems · CSE '05", batch: "2005", dept: "CSE", chapter: "Dhaka", city: "Dhaka", country: "Bangladesh", company: "Delta Systems", roleTitle: "Chief Technology Officer", memberType: "Life member", membershipStatus: "active", plan: "Life membership", since: "2018", expires: "—", joinedPlatform: "12 Jan 2024", status: "active", locale: "en", hue: 168, lastActive: "2 min ago", points: 2380, level: "Platinum", skills: ["Cloud architecture", "Leadership", "Databases"], bio: "Building resilient infrastructure teams. Happy to mentor juniors on systems design careers.", willingToMentor: true, openToWork: false, profileViews: 1284, rating: 4.9, profileUpdatedAt: "12 Aug 2026", birthday: "Mar 3", lat: 23.7925, lng: 90.4078, profileTheme: "aurora" },
  { id: "m-002", name: "Dev Patel", bloodGroup: "A-", bloodDonor: false, highlight: "none", handle: "dev-patel", email: "dev.patel@ruaa.example", phone: "+1 415-555-0102", headline: "Platform Operator · Riverside Alumni (IT Team)", batch: "2012", dept: "CSE", chapter: "North America", city: "San Francisco", country: "USA", company: "Riverside Alumni Platform", roleTitle: "Platform Operator", memberType: "Life member", membershipStatus: "active", plan: "Life membership", since: "2020", expires: "—", joinedPlatform: "12 Jan 2024", status: "active", locale: "en", hue: 210, lastActive: "18 min ago", points: 940, level: "Gold", skills: ["Platform ops", "Security", "Automation"], openToWork: false, profileViews: 342, profileUpdatedAt: "28 Jul 2026", birthday: "Sep 6", lat: 23.7383, lng: 90.3952 },
  { id: "m-003", name: "Lena Hart", bloodGroup: "B+", bloodDonor: false, highlight: "none", handle: "lena-hart", email: "lena.hart@ruaa.example", phone: "+44 7700-900003", headline: "Support Lead, RUAA Secretariat", batch: "2008", dept: "BBA", chapter: "Europe", city: "London", country: "UK", company: "RUAA Secretariat", roleTitle: "Support Lead", memberType: "Life member", membershipStatus: "active", plan: "Life membership", since: "2019", expires: "—", joinedPlatform: "12 Jan 2024", status: "active", locale: "en", hue: 285, lastActive: "1 h ago", points: 410, level: "Silver", skills: ["Community support"], openToWork: false, profileViews: 156 },
  { id: "m-004", name: "Priya Rahman", bloodGroup: "AB+", bloodDonor: true, highlight: "none", handle: "priya-rahman", email: "priya@ruaa.example", phone: "+880 1711-000004", headline: "General Secretary, RUAA · EEE '98", batch: "1998", dept: "EEE", chapter: "Dhaka", city: "Dhaka", country: "Bangladesh", company: "Rahman Energy", roleTitle: "Managing Director", memberType: "Life member", membershipStatus: "active", plan: "Life membership", since: "2008", expires: "—", joinedPlatform: "12 Jan 2024", status: "active", locale: "en", hue: 12, lastActive: "9 min ago", points: 3120, level: "Platinum", skills: ["Renewables", "Governance", "Public speaking"], bio: "MD at Rahman Energy. Serving RUAA as General Secretary for the 2026–2028 term.", willingToMentor: true, openToWork: false, profileViews: 2410, rating: 4.8, profileUpdatedAt: "18 Aug 2026", birthday: "Sep 4", lat: 23.7383, lng: 90.3952 },
  { id: "m-005", name: "Marcus Webb", bloodGroup: "O-", bloodDonor: true, highlight: "none", handle: "marcus-webb", email: "marcus@ruaa.example", phone: "+880 1711-000005", headline: "Site administrator — Riverside Alumni Central", batch: "2003", dept: "Civil", chapter: "Dhaka", city: "Dhaka", country: "Bangladesh", company: "Webb & Partners", roleTitle: "Principal Engineer", memberType: "Annual member", membershipStatus: "active", plan: "Annual membership", since: "2024", expires: "14 Sep 2026", joinedPlatform: "12 Jan 2024", status: "active", locale: "en", hue: 205, lastActive: "Just now", points: 1760, level: "Gold", skills: ["Structural engineering", "Project management"], openToWork: false, profileViews: 892, profileUpdatedAt: "2 Feb 2026", birthday: "Nov 22" },
  { id: "m-006", name: "Elena Vasquez", bloodGroup: "A+", bloodDonor: false, highlight: "open-to-work", handle: "elena-vasquez", email: "elena@ruaa.example", phone: "+880 1711-000006", headline: "Communications volunteer · Content lead", batch: "2011", dept: "English", chapter: "Dhaka", city: "Dhaka", country: "Bangladesh", company: "Freelance", roleTitle: "Editor & Writer", memberType: "Annual member", membershipStatus: "active", plan: "Annual membership", since: "2024", expires: "14 Sep 2026", joinedPlatform: "12 Jan 2024", status: "active", locale: "en", hue: 25, lastActive: "26 min ago", points: 1180, level: "Gold", skills: ["Editing", "Storytelling", "Newsletter"], openToWork: true, profileViews: 641, profileUpdatedAt: "15 Mar 2026", birthday: "Sep 3", lat: 23.8103, lng: 90.3997 },
  { id: "m-007", name: "Joy Adeyemi", bloodGroup: "B-", bloodDonor: true, highlight: "none", handle: "joy-adeyemi", email: "joy@ruaa.example", phone: "+880 1711-000007", headline: "Moderation volunteer · Community safety", batch: "2014", dept: "Sociology", chapter: "Dhaka", city: "Dhaka", country: "Bangladesh", company: "Dhaka Social Lab", roleTitle: "Researcher", memberType: "Annual member", membershipStatus: "active", plan: "Annual membership", since: "2024", expires: "14 Sep 2026", joinedPlatform: "12 Jan 2024", status: "active", locale: "en", hue: 320, lastActive: "3 h ago", points: 860, level: "Silver", skills: ["Research", "Moderation"], openToWork: false, profileViews: 214 },
  { id: "m-008", name: "Tomás Silva", bloodGroup: "O+", bloodDonor: false, highlight: "none", handle: "tomas-silva", email: "tomas@ruaa.example", phone: "+880 1711-000008", headline: "Founder at Silva Marine Works · ME '99", batch: "1999", dept: "ME", chapter: "Dhaka", city: "Chattogram", country: "Bangladesh", company: "Silva Marine Works", roleTitle: "Founder & CEO", memberType: "Life member", membershipStatus: "expired", plan: "Life membership", since: "2010", expires: "—", joinedPlatform: "12 Jan 2024", status: "active", locale: "en", hue: 95, lastActive: "2 d ago", points: 2210, level: "Platinum", skills: ["Marine engineering", "Entrepreneurship", "Welding"], bio: "Boatbuilder turned yard owner. Twenty-two years on the water.", willingToMentor: true, openToWork: false, profileViews: 1032, rating: 4.6, profileUpdatedAt: "9 May 2026", birthday: "Dec 30", lat: 22.3569, lng: 91.7832, profileTheme: "forest" },
  { id: "m-009", name: "Sofia Jensen", bloodGroup: "A+", bloodDonor: false, highlight: "none", handle: "sofia-jensen", email: "sofia@ruaa.example", phone: "+880 1711-000009", headline: "Product designer at Northbridge · CSE '15", batch: "2015", dept: "CSE", chapter: "Dhaka", city: "Dhaka", country: "Bangladesh", company: "Northbridge Digital", roleTitle: "Senior Product Designer", memberType: "Annual member", membershipStatus: "expiring", plan: "Annual membership", since: "2024", expires: "14 Sep 2026", joinedPlatform: "30 Apr 2024", status: "active", locale: "en", hue: 52, lastActive: "12 min ago", points: 720, level: "Silver", skills: ["Product design", "Figma", "Accessibility", "Research"], pronouns: "she/her", bio: "Designing civic products. Occasional printmaker on weekends.", openToWork: false, profileViews: 486, profileUpdatedAt: "3 Mar 2026", birthday: "Sep 8", lat: 23.8103, lng: 90.3997, profileTheme: "sunset" },
  { id: "m-010", name: "Nadia Chowdhury", bloodGroup: "AB-", bloodDonor: false, highlight: "none", handle: "nadia-chowdhury", email: "nadia@ruaa.example", phone: "+880 1711-000010", headline: "Assistant Curator, Bay Gallery · BBA '13", batch: "2013", dept: "BBA", chapter: "Dhaka", city: "Dhaka", country: "Bangladesh", company: "Bay Gallery", roleTitle: "Assistant Curator", memberType: "Organization member", membershipStatus: "active", plan: "Organization plan", since: "2024", expires: "9 Jun 2027", joinedPlatform: "9 Jun 2024", status: "active", locale: "bn", hue: 4, lastActive: "1 h ago", points: 540, level: "Silver", skills: ["ছাপচিত্র", "Curation", "বাংলা ভাষা"], bio: "পিয়ার গ্যালারির সহকারী কিউরেটর। সমকালীন ছাপচিত্র নিয়ে কাজ করেন।", openToWork: false, profileViews: 322, profileUpdatedAt: "21 Jun 2026", birthday: "Jan 17", lat: 23.8103, lng: 90.3997 },
  { id: "m-011", name: "James Whitfield", bloodGroup: "O+", bloodDonor: true, highlight: "open-to-work", handle: "james-whitfield", email: "james.whitfield@ruaa.example", phone: "+880 1711-000011", headline: "Data analyst (seeking roles) · EEE '16", batch: "2016", dept: "EEE", chapter: "Dhaka", city: "Dhaka", country: "Bangladesh", company: "—", roleTitle: "—", memberType: "Annual member", membershipStatus: "active", plan: "Annual membership", since: "2026", expires: "14 Sep 2026", joinedPlatform: "14 Jul 2026", status: "invited", locale: "en", hue: 240, lastActive: "—", points: 60, level: "Bronze", skills: ["SQL", "Python", "Power BI"], openToWork: true, profileViews: 38, profileUpdatedAt: "30 Jan 2026", birthday: "Sep 2", lat: 23.7772, lng: 90.3747 },
  { id: "m-012", name: "Grace O'Donnell", bloodGroup: "A+", bloodDonor: false, highlight: "none", handle: "grace-od", email: "grace@ruaa.example", phone: "+61 400-000012", headline: "Civil engineer at Harbourline · CE '09", batch: "2009", dept: "CE", chapter: "North America", city: "Sydney", country: "Australia", company: "Harbourline Constructions", roleTitle: "Senior Civil Engineer", memberType: "Annual member", membershipStatus: "pending", plan: "Annual membership", since: "—", expires: "—", joinedPlatform: "31 Aug 2026", status: "pending", locale: "en", hue: 265, lastActive: "Just now", points: 0, level: "New", skills: ["Bridges", "Site safety"], openToWork: false, profileViews: 5, profileUpdatedAt: "7 Apr 2026", lat: 23.8103, lng: 90.3997 },
  { id: "m-013", name: "Rui Zhang", bloodGroup: "B+", bloodDonor: false, highlight: "none", handle: "rui-zhang", email: "rui.zhang@ruaa.example", phone: "+86 138-0000013", headline: "Embedded engineer at SenzMicro · EEE '14", batch: "2014", dept: "EEE", chapter: "Europe", city: "Shenzhen", country: "China", company: "SenzMicro", roleTitle: "Lead Embedded Engineer", memberType: "Annual member", membershipStatus: "active", plan: "Annual membership", since: "2025", expires: "1 Nov 2026", joinedPlatform: "2 Nov 2025", status: "active", locale: "en", hue: 190, lastActive: "4 h ago", points: 430, level: "Silver", skills: ["Firmware", "RTOS", "C"], openToWork: false, profileViews: 178 },
  { id: "m-014", name: "Bilal Haque", bloodGroup: "O-", bloodDonor: false, highlight: "none", handle: "bilal-haque", email: "bilal.haque@ruaa.example", phone: "+880 1711-000014", headline: "HR manager at Orbit Logistics · BBA '10", batch: "2010", dept: "BBA", chapter: "Dhaka", city: "Dhaka", country: "Bangladesh", company: "Orbit Logistics", roleTitle: "HR Manager", memberType: "Annual member", membershipStatus: "active", plan: "Annual membership", since: "2024", expires: "22 Mar 2027", joinedPlatform: "22 Mar 2024", status: "active", locale: "bn", hue: 150, lastActive: "1 d ago", points: 310, level: "Silver", skills: ["Recruitment", "People ops"], openToWork: false, profileViews: 205, profileUpdatedAt: "26 May 2026", birthday: "Sep 5", lat: 23.8022, lng: 90.4037 },  { id: "m-015", name: "Vikram Rao", handle: "vikram-rao", email: "vikram.rao@ruaa.example", phone: "+880 1711-000015", bloodGroup: "A+", bloodDonor: false, highlight: "none", headline: "Data analyst at Metro Retail Group · EEE '13", batch: "2013", dept: "EEE", chapter: "Dhaka", city: "Dhaka", country: "Bangladesh", company: "Metro Retail Group", roleTitle: "Data Analyst", memberType: "Annual member", membershipStatus: "active", plan: "Annual membership", since: "2025", expires: "8 Nov 2026", joinedPlatform: "8 Nov 2025", status: "active", locale: "en", hue: 355, lastActive: "5 d ago", points: 810, level: "Gold", skills: ["SQL", "Python", "Power BI", "Data analytics"], openToWork: true, profileViews: 402, rating: 3.1 },
  { id: "m-016", name: "Kabir Chowdhury", handle: "kabir-chowdhury", email: "kabir.chowdhury@ruaa.example", phone: "—", bloodGroup: "B+", bloodDonor: false, highlight: "none", headline: "Structural engineer, Riverside EEE '04 · batch benefactor", batch: "2004", dept: "EEE", chapter: "Dhaka", city: "Dhaka", country: "Bangladesh", company: "Independent practice", roleTitle: "Structural Engineer", memberType: "Life member", membershipStatus: "active", plan: "Life membership", since: "2016", expires: "—", joinedPlatform: "12 Jan 2024", status: "active", locale: "en", hue: 262, lastActive: "14 Feb 2026", points: 1890, level: "Gold", skills: ["Structural design", "Bridge inspection"], openToWork: false, profileViews: 512, profileUpdatedAt: "10 Jan 2026", birthday: "Apr 19", deceased: { date: "14 Feb 2026", note: "Passed away peacefully in Dhaka. Kabir funded the EEE lab renovation and mentored eleven juniors; the batch wall keeps his project notes online in his memory." } },
];

export const memberById = (id: string) => members.find((m) => m.id === id);

/* ---------------- Experience & ratings ---------------- */

export const experiences: Experience[] = [
  { id: "e-01", memberId: "m-009", title: "Senior Product Designer", company: "Northbridge Digital", from: "2023", to: "present", type: "Full-time" },
  { id: "e-02", memberId: "m-009", title: "Product Designer", company: "Tangerine Labs", from: "2020", to: "2023", type: "Full-time", leftReason: "resigned", rating: 4, note: "Great mentorship culture; moved for a civic-tech focus." },
  { id: "e-03", memberId: "m-009", title: "UX Intern", company: "Tangerine Labs", from: "2019", to: "2020", type: "Internship" },
  { id: "e-04", memberId: "m-001", title: "Chief Technology Officer", company: "Delta Systems", from: "2021", to: "present", type: "Full-time" },
  { id: "e-05", memberId: "m-001", title: "VP Engineering", company: "Cloudpeak", from: "2016", to: "2021", type: "Full-time", leftReason: "resigned", rating: 5, note: "Scaled the team from 12 to 80. Left to take a CTO seat." },
  { id: "e-06", memberId: "m-004", title: "Managing Director", company: "Rahman Energy", from: "2015", to: "present", type: "Full-time" },
  { id: "e-07", memberId: "m-008", title: "Founder & CEO", company: "Silva Marine Works", from: "2011", to: "present", type: "Full-time" },
  { id: "e-08", memberId: "m-008", title: "Hull Repair Lead", company: "Eastdock Yards", from: "2002", to: "2011", type: "Full-time", leftReason: "retired", rating: 4 },
  { id: "e-09", memberId: "m-011", title: "Junior Data Analyst", company: "Metro Retail Group", from: "2021", to: "2026", type: "Full-time", leftReason: "laid-off", rating: 3, note: "Team dissolved after restructuring. Open to analytics roles." },
  { id: "e-10", memberId: "m-013", title: "Lead Embedded Engineer", company: "SenzMicro", from: "2020", to: "present", type: "Full-time" },
];

/* ---------------- Companies / Business ---------------- */

export const companies: Company[] = [
  { id: "co-01", name: "Delta Systems", kind: "company", categories: ["Software", "Cloud"], address: "12 Gulshan Avenue, Gulshan 2", city: "Dhaka", phone: "+880 2-8833011", email: "careers@deltasystems.example", website: "https://deltasystems.example", contactPerson: "Amara Osei", contactPosition: "CTO", contactType: "Alumna", description: "Cloud infrastructure and data platform vendor founded by CSE alumni. 420 employees across three offices.", associatedMembers: 34, hue: 168, logo: "DS", social: ["linkedin", "facebook"], map: { x: 62, y: 38 }, status: "verified", size: "Mid-size", founded: 2016, sector: "Cloud & data platforms", perks: ["Hybrid work", "Annual retreat", "Certification budget", "Flexible hours"], rating: 4.6, reviewCount: 12, openings: 2, services: ["Cloud migration", "Data platforms", "SRE retainers"], lat: 23.7925, lng: 90.4078 },
  { id: "co-02", name: "Rahman Energy", kind: "company", categories: ["Energy", "Renewables"], address: "Level 7, Green Tower, Motijheel", city: "Dhaka", phone: "+880 2-9566022", email: "info@rahmanenergy.example", website: "https://rahmanenergy.example", contactPerson: "Priya Rahman", contactPosition: "Managing Director", contactType: "Alumna", description: "Utility-scale solar and grid consultancy; 260 staff. RUAA corporate partner since 2022.", associatedMembers: 21, hue: 12, logo: "RE", social: ["linkedin"], map: { x: 58, y: 52 }, status: "verified", size: "Mid-size", founded: 2014, sector: "Renewable energy", perks: ["Site visits", "ESOP eligibility", "Training sponsorships"], rating: 4.4, reviewCount: 7, openings: 1, services: ["Utility solar", "Grid consultancy", "Feasibility studies"], lat: 23.7383, lng: 90.3952, founderId: "m-004", apiSync: { source: "Companies Registry API", lastSync: "28 Aug 2026" }, followers: ["m-001", "m-009", "m-010"], pagePosts: [
  { id: "pp-02-1", body: "Fresher intake complete: 14 graduate engineers joined the utility solar team this week, five of them Riverside alumni.", date: "30 Aug 2026", kind: "update", likes: ["m-009", "m-010"] },
  { id: "pp-02-2", body: "Rooftop feasibility scans are free for alumni-run businesses this quarter — our way of paying the network forward.", date: "24 Aug 2026", kind: "product", likes: ["m-001"] },
], products: [
    { id: "prd-01", name: "Rooftop Solar Kit 3kW", tagline: "Home bundle with hybrid inverter and 12-year warranty", price: "BDT 185,000", stage: "Live", hue: 32 },
    { id: "prd-02", name: "Solar Feasibility Study", tagline: "Site survey, shading analysis and payback model in 72 h", price: "BDT 9,500", stage: "Live", hue: 42 },
    { id: "prd-03", name: "Community Micro-grid Planner", tagline: "Sizing tool for neighbourhood solar cooperatives", price: "Free (members)", stage: "Beta", hue: 52 },
  ] },
  { id: "co-03", name: "Northbridge Digital", kind: "company", categories: ["Software", "Design"], address: "House 44, Road 11, Banani", city: "Dhaka", phone: "+880 2-5501212", email: "hello@northbridge.example", website: "https://northbridge.example", contactPerson: "Sofia Jensen", contactPosition: "Senior Product Designer", contactType: "Alumna", description: "Product studio for civic and fintech clients; 90 people.", associatedMembers: 17, hue: 52, logo: "ND", social: ["linkedin", "instagram"], map: { x: 60, y: 30 }, status: "verified", size: "Small", founded: 2019, sector: "Product design studio", perks: ["Remote-first", "4-day sprint weeks", "Conference budget"], rating: 4.8, reviewCount: 9, openings: 1, services: ["Product design", "Design systems", "Usability research"], lat: 23.8103, lng: 90.3997 , founderId: "m-009", apiSync: { source: "Companies Registry API", lastSync: "1 Sep 2026" }, followers: ["m-001", "m-004", "m-006", "m-011", "m-012", "m-016", "m-017"], pagePosts: [
  { id: "pp-03-1", body: "Design systems audit slots are open for September. Two civic-tech teams already booked — alumna-founded studios get first pick on our calendar.", date: "1 Sep 2026", kind: "update", likes: ["m-001", "m-006"] },
  { id: "pp-03-2", body: "We are hiring a junior product designer. Portfolio over pedigree — RUAA members jump the queue with the referral tag #ruaa-first.", date: "29 Aug 2026", kind: "hiring", likes: ["m-004", "m-011", "m-017"] },
  { id: "pp-03-3", body: "Seven years of Northbridge this month. From a two-desk studio above a Banani bakery to 90 people across three timezones — thank you, Riverside.", date: "21 Aug 2026", kind: "milestone", likes: ["m-001", "m-004", "m-006", "m-012", "m-016"] },
] },
  { id: "co-04", name: "Silva Marine Works", kind: "company", categories: ["Marine", "Manufacturing"], address: "Yard 7, Karnafuli Industrial Zone", city: "Chattogram", phone: "+880 31-710444", email: "office@silvamarine.example", website: "https://silvamarine.example", contactPerson: "Tomás Silva", contactPosition: "Founder & CEO", contactType: "Alumnus", description: "Hull repair, retrofit and small-craft builds; 140 staff at two yards.", associatedMembers: 9, hue: 95, logo: "SM", social: ["facebook"], map: { x: 78, y: 74 }, status: "verified", size: "Mid-size", founded: 2011, sector: "Marine engineering", perks: ["Yard allowance", "Safety gear", "Overtime pay"], rating: 4.2, reviewCount: 5, openings: 1, services: ["Hull repair", "Retrofit", "Small-craft builds"], lat: 22.3569, lng: 91.7832, founderId: "m-008", apiSync: { source: "Companies Registry API", lastSync: "30 Aug 2026" }, followers: ["m-003", "m-005"], pagePosts: [
  { id: "pp-04-1", body: "Yard 7 apprenticeship cohort fills in days every time we post it here. Next intake announcement lands on this page first.", date: "27 Aug 2026", kind: "update", likes: ["m-003"] },
], products: [
    { id: "prd-04", name: "Jubilee Day-Boat (18 ft)", tagline: "CED-planked skiff with brass fittings, built to order", price: "BDT 480,000", stage: "Live", hue: 95 },
    { id: "prd-05", name: "Hull Retrofit Package", tagline: "Survey, refasten and re-caulk for boats under 40 ft", price: "On quote", stage: "Live", hue: 105 },
    { id: "prd-06", name: "Boatbuilding Apprenticeship", tagline: "Six Saturdays in Yard 7 learning plank-on-frame basics", price: "BDT 12,000", stage: "Beta", hue: 115 },
  ] },
  { id: "co-05", name: "Orbit Logistics", kind: "company", categories: ["Logistics", "Supply chain"], address: "Plot 19, Kamal Ataturk Avenue, Banani", city: "Dhaka", phone: "+880 2-9876543", email: "hr@orbitlogistics.example", website: "https://orbitlogistics.example", contactPerson: "Bilal Haque", contactPosition: "HR Manager", contactType: "Alumnus", description: "Cold-chain logistics covering all 64 districts.", associatedMembers: 11, hue: 150, logo: "OL", social: ["linkedin"], map: { x: 57, y: 33 }, status: "pending", size: "Large", founded: 2009, sector: "Cold-chain logistics", perks: ["District rotations", "Health coverage"], rating: 3.9, reviewCount: 4, openings: 1, services: ["Cold chain", "Last-mile", "Warehousing"], lat: 23.8022, lng: 90.4037 },
  { id: "co-06", name: "Harbourline Constructions", kind: "company", categories: ["Construction", "Infrastructure"], address: "9 King Street, Millers Point", city: "Sydney", phone: "+61 2-8000-1111", email: "careers@harbourline.example", website: "https://harbourline.example", contactPerson: "Grace O'Donnell", contactPosition: "Senior Civil Engineer", contactType: "Alumna", description: "Bridge and marine structures contractor.", associatedMembers: 5, hue: 265, logo: "HC", social: ["linkedin"], map: { x: 88, y: 82 }, status: "verified", size: "Mid-size", founded: 2004, sector: "Civil construction", perks: ["RDO accrual", "Site vehicle"], rating: 4.3, reviewCount: 3, openings: 1, services: ["Bridges", "Marine structures", "Remediation"], lat: -33.8568, lng: 151.2153 },
  { id: "co-07", name: "SenzMicro", kind: "company", categories: ["Electronics", "IoT"], address: "Building 3, Innovation Park, Nanshan", city: "Shenzhen", phone: "+86 755-8888-0013", email: "jobs@senzmicro.example", website: "https://senzmicro.example", contactPerson: "Rui Zhang", contactPosition: "Lead Embedded Engineer", contactType: "Alumnus", description: "Low-power microcontrollers and sensor modules.", associatedMembers: 7, hue: 190, logo: "SZ", social: ["linkedin"], map: { x: 84, y: 46 }, status: "verified", size: "Startup", founded: 2021, sector: "Embedded electronics", perks: ["Remote (Asia)", "Hardware budget", "Stock options"], rating: 4.5, reviewCount: 6, openings: 1, services: ["MCU modules", "Sensor design", "Reference firmware"], lat: 22.5431, lng: 114.0579 },
  { id: "co-08", name: "Riverside University", kind: "institute", categories: ["Academic", "Research"], address: "University Road, Riverside Campus", city: "Dhaka", phone: "+880 2-9661000", email: "alumni@riverside.example", website: "https://riverside.example", contactPerson: "Office of Alumni Affairs", contactPosition: "Registrar", contactType: "Institute", description: "The parent institute of all RUAA members. 38 departments, 22 research centres and the alma mater of 12,840 registered alumni.", associatedMembers: 12840, hue: 220, logo: "RU", social: ["linkedin", "facebook"], map: { x: 52, y: 42 }, status: "verified", size: "Enterprise", founded: 1964, sector: "Higher education", perks: ["Library access", "Lab bookings", "Campus events"], rating: 4.7, reviewCount: 58, openings: 0, services: ["Degrees", "Research", "Continuing education"], lat: 23.8759, lng: 90.3195, reviews: [
  { id: "cr-1", memberId: "m-009", rating: 5, title: "The network is the real product", body: "Riverside gave me the degree, but RUAA gave me my first three jobs. The campus labs and alumni mentors are a combo nobody talks about enough.", pros: "Research centres, campus life, alumni network", cons: "Bureaucratic registrar office", date: "18 Aug 2026", helpful: 24 },
  { id: "cr-2", memberId: "m-001", rating: 5, title: "From dorm to cloud career", body: "The CSE department's systems lab got me hooked on infrastructure. Came back as a mentor last year — full circle.", pros: "Faculty access, lab culture", cons: "Needs more industry electives", date: "2 Jun 2026", helpful: 17 },
] },
  { id: "co-09", name: "Bangla Print House", kind: "vendor", categories: ["Printing", "Stationery"], address: "45 Karim Market, Tejgaon", city: "Dhaka", phone: "+880 2-8877654", email: "sales@banglaprint.example", website: "https://banglaprint.example", contactPerson: "Shahin Alam", contactPosition: "Sales Manager", contactType: "Vendor", description: "Printing vendor for event banners, ID cards and the annual reunion kit. A recurring transaction party in the association ledger.", associatedMembers: 0, hue: 20, logo: "BP", social: [], map: { x: 68, y: 36 }, status: "verified", size: "Small", founded: 2008, sector: "Commercial printing", services: ["Banners", "ID cards", "Event kits"], lat: 23.7772, lng: 90.3747 },
  { id: "co-10", name: "Silverline Catering", kind: "vendor", categories: ["Catering", "Events"], address: "17/A Road 5, Dhanmondi", city: "Dhaka", phone: "+880 2-9612345", email: "book@silverline.example", website: "https://silverline.example", contactPerson: "Nusrat Jahan", contactPosition: "Operations Head", contactType: "Vendor", description: "Catering partner for committee meetings, AGM lunches and reunion dinners. Two ledger entries reference their invoices.", associatedMembers: 0, hue: 45, logo: "SC", social: [], map: { x: 54, y: 26 }, status: "pending", size: "Small", founded: 2015, sector: "Catering & events", services: ["Event catering", "AGM lunches", "Reunion dinners"], lat: 23.7461, lng: 90.3762 },
  { id: "co-11", name: "Riverside Climate Collective", kind: "community", categories: ["Climate", "Volunteer"], address: "Alumni Centre, Riverside Campus", city: "Dhaka", phone: "+880 1711-000009", email: "climate@ruaa.example", website: "https://ruaa.example/climate", contactPerson: "Sofia Jensen", contactPosition: "Community lead", contactType: "Alumna", description: "An alumni-led community turning engineering experience into practical climate action, mentoring and neighbourhood projects.", tagline: "Alumni building practical climate solutions together", cta: "follow", associatedMembers: 46, hue: 152, logo: "RC", social: ["linkedin"], map: { x: 49, y: 44 }, status: "verified", sector: "Community & climate action", services: ["Volunteer projects", "Climate mentoring", "Community workshops"], followers: ["m-001", "m-004", "m-006", "m-009", "m-013"], roles: [{ memberId: "m-004", role: "admin", since: "Sep 2026", active: true }, { memberId: "m-009", role: "editor", since: "Sep 2026", active: true }], pagePosts: [{ id: "pp-11-1", body: "Our first rooftop cooling workshop is open. Bring one real building problem and leave with a measured intervention plan.", date: "3 Sep 2026", kind: "update", likes: ["m-001", "m-009"], comments: 3, shares: 2 }] },
];

export const companyById = (id: string) => companies.find((c) => c.id === id);

/* ---------------- Jobs ---------------- */

export const jobs: Job[] = [
  { id: "j-01", subject: "Senior Platform Engineer — Payments", companyId: "co-01", designation: "Senior Platform Engineer", experienceLevel: "Senior", jobType: "Full-time", employmentNature: "Hybrid", industry: "Software", workDays: "5 days/week", workHours: "40 h/week", salaryMin: 220000, salaryMax: 300000, salaryCurrency: "BDT", negotiable: true, skills: ["Go", "PostgreSQL", "Payments", "Kubernetes"], location: "Dhaka (Hybrid)", deadline: "20 Sep 2026", posted: "28 Aug 2026", postedBy: "m-001", description: "Own the payments ledger services behind our marketplace. You will design idempotent transaction flows, reconcile against mobile financial services, and mentor two mid-level engineers.", status: "open", applications: 18, map: { x: 62, y: 38 } },
  { id: "j-02", subject: "Product Designer — Civic Tools", companyId: "co-03", designation: "Product Designer", experienceLevel: "Mid", jobType: "Full-time", employmentNature: "Remote", industry: "Software", workDays: "5 days/week", workHours: "40 h/week", salaryMin: 90000, salaryMax: 140000, salaryCurrency: "BDT", negotiable: false, skills: ["Figma", "Accessibility", "Research"], location: "Remote (Bangladesh)", deadline: "10 Sep 2026", posted: "24 Aug 2026", postedBy: "m-009", description: "Design public-interest tools used by city agencies. Strong systems thinking and accessibility practice required; you'll run discovery with real users every sprint.", status: "closing-soon", applications: 27, map: { x: 60, y: 30 } },
  { id: "j-03", subject: "Hull Inspector (Yard 7)", companyId: "co-04", designation: "Hull Inspector", experienceLevel: "Mid", jobType: "Contract", employmentNature: "On-site", industry: "Marine", workDays: "6 days/week", workHours: "48 h/week", salaryMin: 60000, salaryMax: 80000, salaryCurrency: "BDT", negotiable: true, skills: ["Welding inspection", "NDT", "Classification rules"], location: "Chattogram", deadline: "5 Sep 2026", posted: "21 Aug 2026", postedBy: "m-008", description: "Survey hull repairs against class rules, sign off work stages, and keep the yard's safety file current. NDT Level 2 preferred.", status: "closing-soon", applications: 6, map: { x: 78, y: 74 } },
  { id: "j-04", subject: "Data Analyst — People Analytics", companyId: "co-05", designation: "Data Analyst", experienceLevel: "Entry", jobType: "Full-time", employmentNature: "On-site", industry: "Logistics", workDays: "5 days/week", workHours: "40 h/week", salaryMin: 40000, salaryMax: 55000, salaryCurrency: "BDT", negotiable: false, skills: ["SQL", "Python", "Power BI"], location: "Dhaka", deadline: "15 Sep 2026", posted: "26 Aug 2026", postedBy: "m-014", description: "Turn 64-district operations data into weekly decisions. You'll build the dashions the leadership actually reads, and own the headcount model.", status: "open", applications: 44, map: { x: 57, y: 33 } },
  { id: "j-05", subject: "Bridge Structures Lead", companyId: "co-06", designation: "Structures Lead", experienceLevel: "Lead", jobType: "Full-time", employmentNature: "On-site", industry: "Construction", workDays: "5 days/week", workHours: "42 h/week", salaryMin: 130000, salaryMax: 165000, salaryCurrency: "AUD", negotiable: true, skills: ["Bridges", "Site safety", "RMS standards"], location: "Sydney", deadline: "30 Sep 2026", posted: "12 Aug 2026", postedBy: "m-012", description: "Lead delivery of two marine-structure packages. Mentor four engineers and own the site safety interface with the principal.", status: "open", applications: 9, map: { x: 88, y: 82 } },
  { id: "j-06", subject: "Firmware Engineer — RTOS", companyId: "co-07", designation: "Firmware Engineer", experienceLevel: "Senior", jobType: "Full-time", employmentNature: "Remote", industry: "Electronics", workDays: "5 days/week", workHours: "40 h/week", salaryMin: 45, salaryMax: 70, salaryCurrency: "CNY (×1000)", negotiable: true, skills: ["RTOS", "C", "BSP", "Low power"], location: "Remote (Asia)", deadline: "25 Sep 2026", posted: "30 Aug 2026", postedBy: "m-013", description: "Bring up new MCU families, own the low-power stack, and unblock customers' integration teams.", status: "open", applications: 3, map: { x: 84, y: 46 } },
];

export const jobById = (id: string) => jobs.find((j) => j.id === id);

export const applications: Application[] = [
  { id: "a-01", jobId: "j-01", applicantId: "m-013", submitted: "29 Aug 2026", stage: "interview", cv: "rui-zhang-cv-2026.pdf", coverLetter: "12 years in embedded; ready to move up-stack into payments infrastructure.", rating: 4, interview: { date: "4 Sep 2026, 15:00", subject: "Systems design — idempotent payments", vcLink: "https://vc.example/room/a-01", status: "scheduled" }, evaluations: [{ round: "Screening call", score: 82, note: "Strong fundamentals; needs Go exposure ramp." }], remarks: "Sponsorship not required." },
  { id: "a-02", jobId: "j-02", applicantId: "m-011", submitted: "27 Aug 2026", stage: "shortlisted", cv: "james-whitfield-cv.pdf", coverLetter: "Analytics background with strong data storytelling; portfolio attached.", rating: 3, evaluations: [{ round: "Portfolio review", score: 74, note: "Good research instincts; visual craft needs mentoring." }], remarks: "" },
  { id: "a-03", jobId: "j-02", applicantId: "m-009", submitted: "25 Aug 2026", stage: "offer", cv: "sofia-jensen-cv-2026.pdf", coverLetter: "I've shipped civic tools for four years — this is the role I want next.", rating: 5, evaluations: [{ round: "Portfolio review", score: 91, note: "Excellent systems + accessibility depth." }, { round: "Panel interview", score: 88, note: "Strong facilitation." }], offerDate: "31 Aug 2026", remarks: "Offer sent — awaiting response." },
  { id: "a-04", jobId: "j-04", applicantId: "m-011", submitted: "27 Aug 2026", stage: "submitted", cv: "james-whitfield-cv.pdf", coverLetter: "Metro Retail restructured our team; I know district data cold.", remarks: "" },
  { id: "a-05", jobId: "j-03", applicantId: "m-008", submitted: "22 Aug 2026", stage: "appointed", cv: "tomas-silva-cv.pdf", coverLetter: "Internal move — inspecting my own repairs keeps everyone honest.", rating: 4, evaluations: [{ round: "Yard walk", score: 95, note: "Knows every welder by name." }], interview: { date: "26 Aug 2026, 10:00", subject: "Yard walk & safety file", vcLink: "—", status: "completed" }, offerDate: "27 Aug 2026", appointmentDate: "1 Sep 2026", remarks: "Starts Monday." },
  { id: "a-06", jobId: "j-01", applicantId: "m-002", submitted: "28 Aug 2026", stage: "rejected", cv: "dev-patel-cv.pdf", coverLetter: "Ops to platform engineering move.", rating: 2, evaluations: [{ round: "Screening call", score: 55, note: "Great ops instincts; coding bar not met this cycle." }], remarks: "Encourage to reapply in 12 months." },
];

/* ---------------- Governance ---------------- */

export const committeePositions: CommitteePosition[] = [
  { id: "cp-1", title: "President", category: "Executive", access: "Elected, all alumni", order: 1, elected: true },
  { id: "cp-2", title: "Vice President", category: "Executive", access: "Elected, all alumni", order: 2, elected: true },
  { id: "cp-3", title: "General Secretary", category: "Executive", access: "Elected, all alumni", order: 3, elected: true },
  { id: "cp-4", title: "Treasurer", category: "Executive", access: "Elected, life members", order: 4, elected: true },
  { id: "cp-5", title: "Membership Secretary", category: "Standing", access: "Appointed, Secretariat", order: 5, elected: false },
  { id: "cp-6", title: "Election Commissioner", category: "Ad-hoc", access: "Appointed, non-candidate", order: 6, elected: false },
  { id: "cp-7", title: "Chapter Representative", category: "Standing", access: "Elected per chapter", order: 7, elected: true },
  { id: "cp-8", title: "IT & Platform Lead", category: "Standing", access: "Appointed, IT Team", order: 8, elected: false },
];

export const committees: Committee[] = [
  { id: "cm-1", title: "Executive Committee 2026–2028", type: "Executive", category: "Executive", scope: "Network — RUAA", starting: "1 Jul 2026", ending: "30 Jun 2028", context: "Governing body of the association between AGMs. Meets monthly; quorum is seven of eleven.", electionId: "el-1", status: "active", members: [
    { memberId: "m-004", position: "General Secretary", active: true, electionId: "el-1", since: "1 Jul 2026" },
    { memberId: "m-001", position: "President", active: true, electionId: "el-1", since: "1 Jul 2026" },
    { memberId: "m-008", position: "Vice President", active: true, electionId: "el-1", since: "1 Jul 2026" },
    { memberId: "m-005", position: "Treasurer", active: true, electionId: "el-1", since: "1 Jul 2026" },
    { memberId: "m-007", position: "Membership Secretary", active: true, since: "1 Jul 2026" },
    { memberId: "m-002", position: "IT & Platform Lead", active: true, since: "1 Jul 2026" },
  ]},
  { id: "cm-2", title: "Election Commission 2026", type: "Ad-hoc", category: "Ad-hoc", scope: "Network — RUAA", starting: "1 Mar 2026", ending: "30 Jun 2026", context: "Conducts the 2026 executive election. Dissolves after results are gazetted.", status: "concluded", members: [
    { memberId: "m-003", position: "Election Commissioner", active: false, since: "1 Mar 2026" },
  ]},
  { id: "cm-3", title: "Dhaka Chapter Committee 2026", type: "Standing", category: "Standing", scope: "Site — Dhaka Chapter", starting: "1 Aug 2026", ending: "31 Jul 2027", context: "Runs chapter events, mentorship circles and the annual reunion in Dhaka.", status: "active", members: [
    { memberId: "m-006", position: "Chapter Representative", active: true, since: "1 Aug 2026" },
    { memberId: "m-014", position: "Membership Secretary", active: true, since: "1 Aug 2026" },
    { memberId: "m-010", position: "Chapter Representative", active: true, electionId: "el-1", since: "1 Aug 2026" },
  ]},
  { id: "cm-4", title: "Reunion 2027 Organising Committee", type: "Sub", category: "Ad-hoc", scope: "Site — Dhaka Chapter", starting: "1 Sep 2026", ending: "31 Mar 2027", context: "Silver-jubilee reunion programme: venue, tickets, volunteers and publicity.", status: "upcoming", members: [] },
];

export const meetings: Meeting[] = [
  { id: "mt-4", committeeId: "cm-4", eventId: "ev-1", title: "Reunion 2027 Planning Town Hall", date: "18 Sep 2026", time: "19:00–20:30", location: "VC (Zoom) + Dhaka Chapter hall watch party", agenda: ["Welcome and progress since the May survey", "Three reunion format proposals", "Open floor and volunteer sign-up"], minutes: "Town hall notes are published after the session and remain linked to the public event page.", status: "upcoming", quorum: 1, attendees: [
    { memberId: "m-001", rsvp: "pending", presence: "—", remarks: "" },
    { memberId: "m-004", rsvp: "yes", presence: "—", remarks: "Chairing the town hall." },
  ]},
  { id: "mt-1", committeeId: "cm-1", title: "Monthly Executive Meeting — September", date: "7 Sep 2026", time: "19:00–21:00", location: "RUAA Secretariat + VC", agenda: ["Treasurer's report — Q3 ledger approval", "Membership drive results", "Election 2026 gazette note", "Reunion 2027 budget proposal (B-101)", "AOB"], minutes: "Draft minutes circulated to members 48 h after conclusion; final after approval at the next sitting.", status: "upcoming", quorum: 7, attendees: [
    { memberId: "m-001", rsvp: "yes", presence: "—", remarks: "" },
    { memberId: "m-004", rsvp: "yes", presence: "—", remarks: "Will join by VC from the Energy ministry event." },
    { memberId: "m-005", rsvp: "pending", presence: "—", remarks: "" },
    { memberId: "m-008", rsvp: "yes", presence: "—", remarks: "" },
    { memberId: "m-007", rsvp: "no", presence: "—", remarks: "On leave; sending membership stats by email." },
  ]},
  { id: "mt-2", committeeId: "cm-1", title: "Monthly Executive Meeting — August", date: "3 Aug 2026", time: "19:00–21:00", location: "RUAA Secretariat + VC", agenda: ["Handover from 2024–2026 committee", "Accounts signatory update", "Platform access audit (IT Team)"], minutes: "1. Handover completed; secretariat keys and account signatories transferred. 2. Bank signatories updated to President, Treasurer, GS (any two of three). 3. IT lead to review admin roles quarterly. Action list attached.", status: "concluded", quorum: 7, attendees: [
    { memberId: "m-001", rsvp: "yes", presence: "present", remarks: "Chaired." },
    { memberId: "m-004", rsvp: "yes", presence: "present", remarks: "Took minutes." },
    { memberId: "m-005", rsvp: "yes", presence: "present", remarks: "" },
    { memberId: "m-008", rsvp: "yes", presence: "late", remarks: "Arrived 19:20 from Chattogram." },
    { memberId: "m-007", rsvp: "no", presence: "absent", remarks: "Apologies recorded." },
  ]},
  { id: "mt-3", committeeId: "cm-2", title: "Election Result Gazetting", date: "28 Jun 2026", time: "16:00", location: "VC only", agenda: ["Verify vote counts", "Publish results", "Gazette to all members"], minutes: "Results verified against hash log with two tellers. Gazette #2026-06 published 28 Jun 18:00.", status: "concluded", quorum: 2, attendees: [
    { memberId: "m-003", rsvp: "yes", presence: "present", remarks: "Commissioner." },
  ]},
];

export const elections: Election[] = [
  { id: "el-1", title: "Executive Committee Election 2026", type: "Election", mode: "Online — secret", subject: "President, Vice President, General Secretary, Treasurer (2026–2028)", description: "Biennial election of the association's executive officers. Secret online ballot; one vote per position for eligible members.", opens: "20 Jun 2026", deadline: "27 Jun 2026, 23:59", eligibility: "All members with active membership as of 1 Jun 2026", access: "Role: any · Batch: any · Chapter: any", status: "closed", phase: "gazetted", seats: 4, eligibleVoters: 11072, resultsPublished: true, totalVoters: 8412, yourVote: null, documents: ["election-rules-2026.pdf", "candidate-statements.pdf"], nominations: [
    { memberId: "m-001", position: "President", proposedBy: "m-004", secondedBy: "m-014", accepted: true, received: "1 May 2026" },
    { memberId: "m-014", position: "President", proposedBy: "m-008", secondedBy: "m-006", accepted: true, received: "2 May 2026" },
    { memberId: "m-009", position: "Vice President", proposedBy: "m-001", secondedBy: "m-002", accepted: false, received: "5 May 2026" },
    { memberId: "m-008", position: "Vice President", proposedBy: "m-011", secondedBy: "m-003", accepted: true, received: "6 May 2026" },
    { memberId: "m-004", position: "General Secretary", proposedBy: "m-005", secondedBy: "m-001", accepted: true, received: "8 May 2026" },
    { memberId: "m-005", position: "Treasurer", proposedBy: "m-004", secondedBy: "m-007", accepted: true, received: "9 May 2026" },
  ], timeline: [
    { label: "Notice issued", date: "1 May 2026", done: true },
    { label: "Nominations closed", date: "15 May 2026", note: "9 received · 7 accepted · 1 declined · 1 invalid ( proposer not eligible )", done: true },
    { label: "Scrutiny & statements published", date: "1 Jun 2026", done: true },
    { label: "Campaign window", date: "2–19 Jun 2026", done: true },
    { label: "Voting", date: "20–27 Jun 2026", done: true },
    { label: "Count & audit", date: "28 Jun 2026", done: true },
    { label: "Gazetted", date: "28 Jun 2026, 18:00", note: "Gazette #2026-06 published to all members", done: true },
  ], auditLog: [
    { at: "1 May 2026 10:02", actor: "Election Commission", action: "Notice published; eligibility rule frozen (active membership as of 1 Jun)", hash: "ec1f9a04" },
    { at: "15 May 2026 23:59", actor: "Election Commission", action: "Nominations closed — 9 received", hash: "77bd21c9" },
    { at: "20 Jun 2026 09:00", actor: "Platform (auto)", action: "Ballot opened; 11,072 eligible, keys sealed", hash: "a41c55be" },
    { at: "27 Jun 2026 23:59", actor: "Platform (auto)", action: "Ballot closed; 8,412 ballots cast (76.0% turnout)", hash: "d92e7730" },
    { at: "28 Jun 2026 16:00", actor: "Two tellers + EC chair", action: "Counts verified against hash log; results approved", hash: "0f11aa92" },
    { at: "28 Jun 2026 18:00", actor: "Election Commission", action: "Results gazetted to all members (Gazette #2026-06)", hash: "b8e4d671" },
  ], turnoutSeries: [
    { label: "Day 1", votes: 1204 }, { label: "Day 2", votes: 1886 }, { label: "Day 3", votes: 2415 }, { label: "Day 4", votes: 3022 }, { label: "Day 5", votes: 3841 }, { label: "Day 6", votes: 4910 }, { label: "Day 7", votes: 6018 }, { label: "Day 8", votes: 8412 },
  ], segmentBreakdown: [
    { segment: "Life members", turnout: 82 }, { segment: "Annual members", turnout: 74 }, { segment: "Batch 1996–2005", turnout: 79 }, { segment: "Batch 2006–2015", turnout: 76 }, { segment: "Batch 2016+", turnout: 63 }, { segment: "Overseas chapters", turnout: 58 },
  ], candidates: [
    { id: "c-1", name: "Amara Osei", memberId: "m-001", position: "President", email: "amara.osei@ruaa.example", statement: "Platform-first term: transparent finances, mentorship at scale, chapter equity.", votes: 4820 },
    { id: "c-2", name: "Dev Chowdhury", memberId: "m-014", position: "President", email: "dev.c@ruaa.example", statement: "Focus on membership growth and regional chapters.", votes: 3592 },
    { id: "c-3", name: "Tomás Silva", memberId: "m-008", position: "Vice President", email: "tomas@ruaa.example", statement: "Industry partnerships and jobs for young alumni.", votes: 5201 },
    { id: "c-4", name: "Priya Rahman", memberId: "m-004", position: "General Secretary", email: "priya@ruaa.example", statement: "Governance you can read: minutes, budgets and gazettes published on time.", votes: 6104 },
    { id: "c-5", name: "Marcus Webb", memberId: "m-005", position: "Treasurer", email: "marcus@ruaa.example", statement: "Audited ledger, monthly tracker, no surprises.", votes: 5467 },
  ]},
  { id: "el-2", title: "By-law amendment — membership fees 2027", type: "Policy", mode: "Online — logged", subject: "Raise the annual membership fee from BDT 4,000 to BDT 5,000", description: "First fee revision since 2019. Logged ballot (names recorded in the register, votes sealed for 90 days). Requires a two-thirds majority of votes cast.", policy: "By-law §4.2 — Membership dues", opens: "10 Sep 2026", deadline: "24 Sep 2026, 23:59", eligibility: "All members with active membership", access: "Role: any · Batch: any", status: "open", phase: "voting", eligibleVoters: 11072, timeline: [
    { label: "Motion debated (M-2026-08)", date: "7 Sep 2026", done: true },
    { label: "Ballot wording fixed", date: "8 Sep 2026", done: true },
    { label: "Voting", date: "10–24 Sep 2026", note: "Live — partial counts shown after close", done: false },
    { label: "Count & gazette", date: "26 Sep 2026", done: false },
  ], turnoutSeries: [
    { label: "Day 1", votes: 611 }, { label: "Day 2", votes: 1148 }, { label: "Day 3", votes: 2416 },
  ], segmentBreakdown: [
    { segment: "Life members", turnout: 24 }, { segment: "Annual members", turnout: 19 }, { segment: "Concession members", turnout: 12 },
  ], resultsPublished: false, totalVoters: 2416, yourVote: null, documents: ["bylaw-4-2-proposal.pdf"], candidates: [
    { id: "c-10", name: "Approve the revision", memberId: "—", position: "Option", email: "—", statement: "Covers platform costs and keeps the reunion fund whole.", votes: 1543 },
    { id: "c-11", name: "Keep the current fee", memberId: "—", position: "Option", email: "—", statement: "Find savings before raising dues.", votes: 873 },
  ]},
  { id: "el-3", title: "Survey — reunion 2027 format", type: "Survey", mode: "Online — logged", subject: "Which reunion format should the organising committee budget for?", description: "Non-binding survey to guide the Reunion 2027 committee. One response per member.", opens: "30 Aug 2026", deadline: "13 Sep 2026", status: "open", phase: "voting", resultsPublished: false, totalVoters: 741, yourVote: null, eligibility: "All members", access: "Chapter: Dhaka", documents: [], candidates: [
    { id: "c-20", name: "Full-day campus + dinner", memberId: "—", position: "Option", email: "—", statement: "Classic format with families invited.", votes: 402 },
    { id: "c-21", name: "Evening dinner only", memberId: "—", position: "Option", email: "—", statement: "Lower ticket price, downtown venue.", votes: 218 },
    { id: "c-22", name: "Hybrid + regional watch parties", memberId: "—", position: "Option", email: "—", statement: "Live stream plus chapter meetups.", votes: 121 },
  ]},
  { id: "el-4", title: "Election Commission 2027 (adhoc body)", type: "Election", mode: "Online — secret", subject: "Three Election Commissioners (Jan–Jun 2027)", description: "Nominations window for the commission that will run the 2027 chapter elections. Members nominate; self-nomination allowed with one seconder.", opens: "15 Sep 2026", deadline: "30 Sep 2026, 23:59", eligibility: "Members not contesting any 2027 election", access: "Role: any · Chapter: any", status: "draft", phase: "nominations", seats: 3, eligibleVoters: 11072, resultsPublished: false, totalVoters: 0, yourVote: null, documents: ["ec-terms-of-reference.pdf"], nominations: [
    { memberId: "m-007", position: "Commissioner", proposedBy: "m-003", secondedBy: "m-002", accepted: true, received: "1 Sep 2026" },
    { memberId: "m-013", position: "Commissioner", proposedBy: "m-002", secondedBy: "m-001", accepted: false, received: "2 Sep 2026" },
  ], timeline: [
    { label: "Notice issued", date: "1 Sep 2026", done: true },
    { label: "Nominations", date: "1–14 Sep 2026", note: "2 received so far", done: false },
    { label: "Scrutiny", date: "16 Sep 2026", done: false },
    { label: "Voting (if contested)", date: "Oct 2026", done: false },
  ], candidates: [] },
];

/* ---------------- Polls (civic pulse) ---------------- */

export const polls: Poll[] = [
  { id: "po-1", question: "Which city should host the 2027 mid-year mixer?", description: "The winning city gets the events budget line and a chapter volunteer squad. One choice per member.", scope: "Network — RUAA", kind: "single", status: "open", createdBy: "m-001", opens: "28 Aug 2026", closes: "14 Sep 2026", anonymity: "Secret", resultsVisibility: "live", tags: ["Events", "Chapters"], voters: 1247, myVote: [1], pinned: true, options: [
    { label: "Dhaka", votes: 612 }, { label: "Chattogram", votes: 391 }, { label: "Singapore", votes: 244 },
  ], discussion: [
    { id: "pd-1", memberId: "m-006", date: "29 Aug 2026", text: "Chattogram venue prices are ~30% lower — worth a site visit before we decide." },
    { id: "pd-2", memberId: "m-008", date: "30 Aug 2026", text: "Silva Marine Works can co-host the Chattogram option at the yard hall. Capacity 400." },
  ] },
  { id: "po-2", question: "Which member benefits should we prioritise in the 2027 budget?", description: "Pick up to three. Results feed the October executive sitting (agenda item B-102).", scope: "Network — RUAA", kind: "multi", status: "open", createdBy: "m-004", opens: "30 Aug 2026", closes: "20 Sep 2026", anonymity: "Logged", resultsVisibility: "after-close", tags: ["Finance", "Planning"], voters: 843, options: [
    { label: "Mentorship at scale", votes: 501 }, { label: "Jobs board upgrades", votes: 466 }, { label: "Chapter event fund", votes: 388 }, { label: "Scholarship top-up", votes: 351 }, { label: "Print directory", votes: 122 },
  ] },
  { id: "po-3", question: "Should the blood bank send quarterly donor reminders?", description: "Donor circle asked for a gentler cadence than monthly. Non-binding preference poll.", scope: "Network — RUAA", kind: "single", status: "closed", createdBy: "m-007", opens: "1 Aug 2026", closes: "22 Aug 2026", anonymity: "Secret", resultsVisibility: "members", tags: ["Blood bank"], voters: 214, options: [
    { label: "Yes — quarterly", votes: 152 }, { label: "No — keep monthly", votes: 44 }, { label: "No reminders at all", votes: 18 },
  ] },
  { id: "po-4", question: "How useful are the monthly Dhaka chapter meetups?", description: "1 = not useful, 5 = essential. Chapter committee reviews results each quarter.", scope: "Site — Dhaka Chapter", kind: "rating", status: "open", createdBy: "m-003", opens: "25 Aug 2026", closes: "10 Sep 2026", anonymity: "Secret", resultsVisibility: "live", tags: ["Events", "Dhaka"], voters: 176, options: [
    { label: "1", votes: 4 }, { label: "2", votes: 9 }, { label: "3", votes: 31 }, { label: "4", votes: 68 }, { label: "5", votes: 64 },
  ] },
  { id: "po-5", question: "Association logo: keep the current mark or commission a refresh?", scope: "Network — RUAA", kind: "single", status: "closed", createdBy: "m-006", opens: "2 Jun 2026", closes: "20 Jun 2026", anonymity: "Secret", resultsVisibility: "members", description: "Comms team's 30th-anniversary proposal. 62% kept the current mark; a refresh was rejected.", tags: ["Branding"], voters: 1908, options: [
    { label: "Keep the current mark", votes: 1181 }, { label: "Commission a refresh", votes: 727 },
  ] },
  { id: "po-6", question: "Annual dinner 2026: which theme?", description: "Secretariat shortlist; the winning theme drives décor, menu and the invite design.", scope: "Site — Dhaka Chapter", kind: "single", status: "scheduled", createdBy: "m-003", opens: "15 Sep 2026", closes: "29 Sep 2026", anonymity: "Secret", resultsVisibility: "after-close", tags: ["Events"], voters: 0, options: [
    { label: "Riverside through the decades", votes: 0 }, { label: "Navy & brass formal", votes: 0 }, { label: "Garden dinner (outdoor)", votes: 0 },
  ] },
  { id: "po-7", question: "Where should the monthly letter reach you?", scope: "Network — RUAA", kind: "single", status: "closed", createdBy: "m-006", opens: "12 Jul 2026", closes: "26 Jul 2026", anonymity: "Logged", resultsVisibility: "members", description: "Comms used the result to retire the SMS blast — email won at 74%.", tags: ["Newsletter", "Comms"], voters: 2611, options: [
    { label: "Email", votes: 1932 }, { label: "In-app only", votes: 402 }, { label: "WhatsApp broadcast", votes: 277 },
  ] },
  { id: "po-8", question: "Mentorship matching: curated pairs or platform-suggested?", description: "Draft — mentorship circle wants members' input before proposing M-2026-11.", scope: "Network — RUAA", kind: "single", status: "draft", createdBy: "m-004", opens: "—", closes: "—", anonymity: "Secret", resultsVisibility: "after-close", tags: ["Mentorship"], voters: 0, options: [
    { label: "Curated by the circle", votes: 0 }, { label: "Platform-suggested (skills match)", votes: 0 }, { label: "Both — suggest, then confirm", votes: 0 },
  ] },
];

/* ---------------- Motions (the register) ---------------- */

export const motions: Motion[] = [
  { id: "mo-1", code: "M-2026-07", title: "Approve the Reunion 2027 venue deposit", summary: "Authorise BDT 800,000 (40% of the venue contract) from the Events Fund to hold Riverside Convention Hall for the silver-jubilee reunion. Refundable until 60 days out.", raisedById: "m-005", committeeId: "cm-1", stage: "carried", meetingId: "mt-2", date: "3 Aug 2026", vote: { yes: 9, no: 1, abstain: 1, yourVote: "yes" }, discussion: [
    { id: "md-1", memberId: "m-004", date: "3 Aug 2026", text: "Contract reviewed; the 60-day refund clause is the key protection. Recommend approval." },
    { id: "md-2", memberId: "m-014", date: "3 Aug 2026", text: "1,200 capacity covers every batch except a full turnout — acceptable risk with ticketing data." },
  ] },
  { id: "mo-2", code: "M-2026-08", title: "Membership fee revision 2027 (by-law §4.2)", summary: "Raise the annual membership fee from BDT 4,000 to BDT 5,000 from 1 Jan 2027. Requires a two-thirds majority of the full membership ballot (el-2); the committee motion sets the ballot wording.", raisedById: "m-004", committeeId: "cm-1", stage: "debated", meetingId: "mt-1", date: "7 Sep 2026", discussion: [
    { id: "md-3", memberId: "m-001", date: "7 Sep 2026", text: "First revision since 2019; platform costs are up 38%. Ballot opens 10 Sep." },
    { id: "md-4", memberId: "m-003", date: "7 Sep 2026", text: "Concession members keep the BDT 2,000 rate — confirm the wording covers that." },
  ] },
  { id: "mo-3", code: "M-2026-09", title: "Adopt the digital gazette as the official channel", summary: "Make the in-app gazette the official publication of results and notices, replacing the paid newspaper gazette. Saves BDT 96,000/year; members without app access get email by default.", raisedById: "m-002", committeeId: "cm-1", stage: "scheduled", meetingId: "mt-1", date: "7 Sep 2026" },
  { id: "mo-4", code: "M-2026-10", title: "Chapter discretionary fund — BDT 50,000/year", summary: "Give each chapter committee a standing BDT 50,000/year discretionary line for small events (under BDT 20,000 each), with quarterly reporting to the Treasurer instead of per-event proposals.", raisedById: "m-003", committeeId: "cm-3", stage: "seconded", date: "30 Aug 2026", discussion: [
    { id: "md-5", memberId: "m-001", date: "1 Sep 2026", text: "Seconded. This removes ~60 minor proposals a year from the executive agenda." },
  ] },
  { id: "mo-5", code: "M-2026-05", title: "Directory access for all graduates", summary: "Open the member directory to every verified graduate regardless of membership status. Rejected on privacy grounds — the register stays a member benefit.", raisedById: "m-014", committeeId: "cm-1", stage: "lost", meetingId: "mt-2", date: "3 Aug 2026", vote: { yes: 4, no: 6, abstain: 1 } },
  { id: "mo-6", code: "M-2026-11", title: "Open the jobs board to final-year students", summary: "Draft — let final-year students (verified via the campus roll) view the jobs board and apply to posts marked student-friendly. Ties into the mentorship poll (po-8).", raisedById: "m-008", committeeId: "cm-1", stage: "draft", date: "1 Sep 2026" },
];

/* ---------------- Finance ---------------- */

export const proposals: Proposal[] = [
  { id: "pr-1", type: "Events", companyId: "co-03", date: "28 Aug 2026", subject: "Reunion 2027 — venue deposit", details: "Hold the silver-jubilee venue (Riverside Convention Hall) with a 40% deposit. Capacity 1,200; refundable until 60 days out.", submittedTo: "Executive Committee", submittedBy: "m-006", meetingDate: "7 Sep 2026", approvalDate: "—", status: "under-review", proposedAmount: 800000, amountDetail: "Deposit 40% of BDT 2,000,000 venue contract; balance due 30 Jan 2027.", documents: ["venue-quote-2027.pdf", "reunion-budget-v1.xlsx"], remarks: "Chapter committee recommends Option A." },
  { id: "pr-2", type: "Publication", date: "14 Aug 2026", subject: "Alumni directory print run (500 copies)", details: "Bounded print of the 2027 directory for life members and libraries.", submittedTo: "Executive Committee", submittedBy: "m-003", meetingDate: "3 Aug 2026", approvalDate: "17 Aug 2026", status: "approved", proposedAmount: 250000, amountDetail: "500 copies × BDT 500 incl. delivery.", documents: ["printer-quote.pdf"], remarks: "Approved in the August sitting, minute 4.1." },
  { id: "pr-3", type: "Establishment", date: "2 Jul 2026", subject: "Secretariat — server & backup upgrade", details: "Replace the 2021 backup appliance and add offsite replication for the platform database.", submittedTo: "IT & Platform Lead", submittedBy: "m-002", meetingDate: "3 Aug 2026", approvalDate: "—", status: "submitted", proposedAmount: 340000, amountDetail: "Appliance BDT 260,000 + offsite replication 12 months BDT 80,000.", documents: ["it-quote.pdf"], remarks: "" },
  { id: "pr-4", type: "Donation", date: "20 Jul 2026", subject: "Scholarship top-up — 2026 cohort", details: "Top up the merit scholarship fund to cover six students instead of four.", submittedTo: "Executive Committee", submittedBy: "m-004", meetingDate: "—", approvalDate: "—", status: "draft", proposedAmount: 600000, amountDetail: "Two additional scholarships at BDT 300,000 each.", documents: [], remarks: "Awaiting scholarship committee numbers." },
  { id: "pr-5", type: "Visit", date: "5 May 2026", subject: "Chapter delegation — campus careers fair", details: "Travel support for four alumni to represent the association at the university careers fair.", submittedTo: "Executive Committee", submittedBy: "m-014", meetingDate: "3 Aug 2026", approvalDate: "3 Aug 2026", status: "approved", proposedAmount: 40000, amountDetail: "Travel + per diem for 4 alumni.", documents: ["careers-fair-report.pdf"], remarks: "" },
];

export const budgets: Budget[] = [
  { id: "b-1", subject: "Reunion 2027 — venue & programme", allocated: 800000, approvalDate: "pending", approvedBy: "Executive Committee", status: "draft", proposalId: "pr-1", account: "Events Fund (acc-2)", spent: 0, documents: ["reunion-budget-v1.xlsx"], remarks: "Linked to proposal pr-1; activates after 7 Sep sitting." },
  { id: "b-2", subject: "Publications 2026–27", allocated: 250000, approvalDate: "17 Aug 2026", approvedBy: "Executive Committee", status: "active", proposalId: "pr-2", account: "Operations Fund (acc-1)", spent: 96000, documents: ["printer-quote.pdf"], remarks: "Directory print + quarterly newsletter." },
  { id: "b-3", subject: "Secretariat IT 2026", allocated: 340000, approvalDate: "pending", approvedBy: "Executive Committee", status: "draft", proposalId: "pr-3", account: "Operations Fund (acc-1)", spent: 0, documents: ["it-quote.pdf"], remarks: "" },
  { id: "b-4", subject: "Scholarships 2026", allocated: 1200000, approvalDate: "12 Feb 2026", approvedBy: "Executive Committee", status: "active", account: "Scholarship Fund (acc-3)", spent: 900000, documents: ["scholarship-terms.pdf"], remarks: "Four students funded; two pending top-up (pr-4)." },
  { id: "b-5", subject: "Chapter events 2026", allocated: 300000, approvalDate: "20 Jan 2026", approvedBy: "Executive Committee", status: "exhausted", account: "Events Fund (acc-2)", spent: 298400, documents: [], remarks: "Dhaka meetups Jan–Jun." },
];

export const ledger: LedgerEntry[] = [
  { id: "lg-1", date: "18 Aug 2026", account: "Operations Fund (acc-1)", tenure: "2026–27", type: "Credit", payee: "Bangla Print House", paidTo: "—", mode: "Bank transfer", amount: 250000, subject: "Directory print run — invoice #4412", description: "Approved proposal pr-2; 500 copies.", budgetId: "b-2", proposalId: "pr-2", slip: "attached", entryBy: "m-005", entryDate: "18 Aug 2026", approvalBy: "Amara Osei", approvalDate: "18 Aug 2026", signs: { payee: true, payer: true, finance: true }, status: "approved", remarks: "Payment slip #SL-118 issued." },
  { id: "lg-2", date: "12 Aug 2026", account: "Scholarship Fund (acc-3)", tenure: "2026–27", type: "Credit", payee: "University Bursary", paidTo: "Riverside University", mode: "Cheque", amount: 450000, subject: "Scholarship disbursement — 2 students, 2026", description: "Autumn term fees paid directly to the bursary.", budgetId: "b-4", slip: "attached", entryBy: "m-005", entryDate: "12 Aug 2026", approvalBy: "Amara Osei", approvalDate: "12 Aug 2026", signs: { payee: true, payer: true, finance: true }, status: "approved", remarks: "" },
  { id: "lg-3", date: "30 Jun 2026", account: "Events Fund (acc-2)", tenure: "2025–26", type: "Debit", payee: "Silverline Catering", paidTo: "—", mode: "Card", amount: 86000, subject: "Mid-year mixer — venue & catering", description: "240 attendees; ticket revenue reconciled separately.", budgetId: "b-5", slip: "attached", entryBy: "m-007", entryDate: "1 Jul 2026", approvalBy: "—", approvalDate: "—", signs: { payee: true, payer: false, finance: false }, status: "pending-approval", remarks: "Awaiting Treasurer + finance sign-off." },
  { id: "lg-4", date: "9 Jun 2026", account: "Operations Fund (acc-1)", tenure: "2025–26", type: "Credit", payee: "Members — June renewals", paidTo: "—", mode: "bKash", amount: 118000, subject: "Membership renewals — June batch", description: "47 annual renewals at BDT 4,000 (9 waived/concession).", slip: "not-required", entryBy: "Platform (auto)", entryDate: "9 Jun 2026", approvalBy: "—", approvalDate: "—", signs: { payee: false, payer: false, finance: false }, status: "approved", remarks: "Auto-reconciled against payment gateway." },
  { id: "lg-5", date: "5 May 2026", account: "Events Fund (acc-2)", tenure: "2025–26", type: "Debit", payee: "Members — travel claims", paidTo: "4 alumni", mode: "bKash", amount: 40000, subject: "Careers fair delegation (pr-5)", description: "Travel + per diem as approved.", budgetId: "b-5", proposalId: "pr-5", slip: "attached", entryBy: "m-007", entryDate: "6 May 2026", approvalBy: "Marcus Webb", approvalDate: "6 May 2026", signs: { payee: true, payer: true, finance: true }, status: "approved", remarks: "Payment slip #SL-097." },
  { id: "lg-6", date: "2 Sep 2026", account: "Operations Fund (acc-1)", tenure: "2026–27", type: "Debit", payee: "SafePay Hosting", paidTo: "—", mode: "Card", amount: 18000, subject: "Platform hosting — September", description: "Monthly infrastructure invoice.", slip: "pending", entryBy: "m-002", entryDate: "2 Sep 2026", approvalBy: "—", approvalDate: "—", signs: { payee: false, payer: false, finance: false }, status: "draft", remarks: "Slip upload pending." },
];

export const accounts: Account[] = [
  { id: "acc-1", name: "Operations Fund", type: "Bank", balance: 1842600, manageAuthority: "Treasurer + Secretariat", approvalAuthority: "President + Treasurer (any two of three signatories)", documents: ["bank-mandate-2026.pdf"], status: "active" },
  { id: "acc-2", name: "Events Fund", type: "Bank", balance: 214800, manageAuthority: "Events Secretary", approvalAuthority: "Treasurer", documents: [], status: "active" },
  { id: "acc-3", name: "Scholarship Fund", type: "Bank", balance: 3420000, manageAuthority: "Scholarship Committee", approvalAuthority: "President + GS", documents: ["scholarship-terms.pdf"], status: "active" },
  { id: "acc-4", name: "bKash Collection (float)", type: "Mobile financial service", balance: 96400, manageAuthority: "Secretariat", approvalAuthority: "Treasurer", documents: [], status: "active" },
];

/* ---------------- Membership plans / member types ---------------- */

export const memberTypes: MemberType[] = [
  { id: "mt-1", title: "Life member", description: "One-time fee, permanent standing, full directory and voting rights.", view: "Public", directory: true, status: "active", members: 3821, permissions: { "Directory": ["view", "message"], "Governance": ["vote", "stand"], "Finance": [], "Jobs": ["apply", "post"] } },
  { id: "mt-2", title: "Annual member", description: "Calendar-year membership, auto-renew optional.", view: "Public", directory: true, status: "active", members: 8497, permissions: { "Directory": ["view", "message"], "Governance": ["vote"], "Finance": [], "Jobs": ["apply", "post"] } },
  { id: "mt-3", title: "Organization member", description: "One organisation, up to 10 named contacts, company profile in directory.", view: "Public", directory: true, status: "active", members: 522, permissions: { "Directory": ["view", "message", "company-page"], "Governance": [], "Finance": [], "Jobs": ["post"] } },
  { id: "mt-4", title: "Youth member", description: "Recent graduates (≤ 2 years), free first year, guardian consent if under 18.", view: "Members only", directory: true, status: "active", members: 0, permissions: { "Directory": ["view"], "Governance": [], "Finance": [], "Jobs": ["apply"] } },
];

export const profileFields: ProfileField[] = [
  { id: "pf-1", label: "Full name", type: "text", required: true, placeholder: "As on your certificate", access: "Public", section: "Identity", core: true },
  { id: "pf-2", label: "Display name", type: "text", required: false, placeholder: "How you'd like to be shown", access: "Public", section: "Identity", core: false },
  { id: "pf-3", label: "Email address", type: "email", required: true, access: "Self only", section: "Contact", core: true },
  { id: "pf-4", label: "Phone", type: "phone", required: false, access: "Members only", section: "Contact", core: false },
  { id: "pf-5", label: "Headline", type: "text", required: true, placeholder: "e.g. CTO at Delta Systems · CSE '05", access: "Public", section: "Profile", core: false },
  { id: "pf-6", label: "About", type: "textarea", required: false, placeholder: "A short bio", access: "Public", section: "Profile", core: false },
  { id: "pf-7", label: "Batch year", type: "select", required: true, access: "Public", section: "Education", core: true },
  { id: "pf-8", label: "Department", type: "select", required: true, access: "Public", section: "Education", core: true },
  { id: "pf-9", label: "Chapter", type: "radio", required: true, access: "Public", section: "Education", core: false },
  { id: "pf-10", label: "Current employer", type: "text", required: false, access: "Public", section: "Career", core: false },
  { id: "pf-11", label: "Job title", type: "text", required: false, access: "Public", section: "Career", core: false },
  { id: "pf-12", label: "Years of experience", type: "number", required: false, access: "Members only", section: "Career", core: false, conditional: { logic: "and", rules: [{ field: "Currently employed", op: "equals", value: "Yes" }] } },
  { id: "pf-13", label: "Skills", type: "text", required: false, placeholder: "Comma separated", access: "Public", section: "Career", core: false },
  { id: "pf-14", label: "Open to work", type: "checkbox", required: false, access: "Public", section: "Career", core: false },
  { id: "pf-15", label: "Willing to mentor", type: "checkbox", required: false, access: "Public", section: "Career", core: false },
  { id: "pf-16", label: "Pronouns", type: "select", required: false, access: "Public", section: "Identity", core: false },
  { id: "pf-17", label: "CV / résumé", type: "file", required: false, access: "Admins only", section: "Career", core: false },
];

/* ---------------- Payments / Shop ---------------- */

export const paymentTxns: PaymentTxn[] = [
  { id: "tx-01", date: "30 Apr 2026", purpose: "Annual membership renewal 2026–27", kind: "membership", amount: 4000, method: "bKash", status: "paid", invoice: "INV-2026-0412" },
  { id: "tx-02", date: "12 Aug 2026", purpose: "Mid-year mixer — 2 tickets", kind: "event-ticket", amount: 1200, method: "Card", status: "paid", invoice: "INV-2026-0955" },
  { id: "tx-03", date: "1 Mar 2026", purpose: "Donation — scholarship fund", kind: "donation", amount: 5000, method: "bKash", status: "paid", invoice: "INV-2026-0207" },
  { id: "tx-04", date: "22 Mar 2024", purpose: "Annual membership 2024–25", kind: "membership", amount: 4000, method: "Bank transfer", status: "paid", invoice: "INV-2024-0388" },
  { id: "tx-05", date: "14 Sep 2026", purpose: "Annual membership renewal 2026–27 (pending)", kind: "membership", amount: 4000, method: "bKash", status: "pending", invoice: "INV-2026-1088" },
  { id: "tx-06", date: "18 Aug 2026", purpose: "Course — Interview systems design sprint", kind: "course", amount: 2500, method: "Card", status: "paid", invoice: "INV-2026-1013", refId: "cs-2", memberId: "m-009" },
  { id: "tx-07", date: "30 Aug 2026", purpose: "Gala donation — Scholarship Fund", kind: "fundraiser", amount: 5000, method: "bKash", status: "paid", invoice: "INV-2026-1102", refId: "ev-5", memberId: "m-009", message: "Happy to help — see you at the gala!" },
  { id: "tx-08", date: "1 Sep 2026", purpose: "Ad campaign — Silverline Catering (sidebar ×30d)", kind: "ad", amount: 12000, method: "Invoice", status: "paid", invoice: "ADV-2026-014", refId: "ad-3" },
];

export const products: Product[] = [
  { id: "p-1", name: "RUAA hoodie — navy", kind: "merch", price: 1800, description: "Heavyweight fleece hoodie with embroidered crest. Unisex S–XXL.", hue: 205, stock: 42 },
  { id: "p-2", name: "Silver-jubilee mug", kind: "merch", price: 650, description: "Ceramic mug, 350 ml, reunion 2027 artwork.", hue: 25, stock: 120 },
  { id: "p-3", name: "Alumni directory 2027 (print)", kind: "digital", price: 500, description: "Bounded print posted to life members and libraries.", hue: 168, stock: 500 },
  { id: "p-4", name: "Reunion 2027 — dinner ticket", kind: "ticket", price: 2500, description: "Admits one + one. Includes dinner and programme.", hue: 95, stock: "unlimited" },
  { id: "p-5", name: "Support the scholarship fund", kind: "donation", price: 1000, description: "100% goes to merit scholarships for the 2026 cohort.", hue: 12, stock: "unlimited" },
];

/* ---------------- Events / Mentorship ---------------- */

export const events: EventItem[] = [
  { id: "ev-1", title: "Silver-Jubilee Reunion 2027 — planning town hall", organizer: "Reunion 2027 Organising Committee", organizerId: "m-004", meetingId: "mt-4", date: "18 Sep 2026", time: "19:00–20:30", location: "VC (Zoom) + Dhaka Chapter hall watch party", online: true, description: "Open town hall to choose the reunion format (see Survey el-3) and recruit volunteers.", tickets: [{ type: "Free attendance", fee: 0, left: 999 }], paymentOptions: ["—"], globalPayment: false, attendance: 184, status: "upcoming", rsvp: null, map: { x: 62, y: 38 }, kind: "meetup", lat: 23.79, lng: 90.41, category: "Town hall", agenda: [{ time: "19:00", title: "Welcome & where we are", note: "Priya Rahman — progress since the May survey" }, { time: "19:15", title: "Three format proposals", note: "Campus mega-reunion vs regional clusters vs hybrid" }, { time: "19:45", title: "Open floor & volunteer sign-up", note: "12 volunteer roles to fill" }], attendees: ["m-001", "m-004", "m-005", "m-006", "m-009", "m-010", "m-014"], whatToBring: ["Your batch's opinion (we'll poll live)", "Questions for the organising committee"] },
  { id: "ev-2", title: "Dhaka Chapter — autumn mixer", organizer: "Dhaka Chapter Committee", organizerId: "m-005", date: "11 Oct 2026", time: "18:30–21:30", location: "Banani Community Centre, Dhaka", online: false, description: "Drinks, lightning talks by three alumni founders, and the mentorship-circle kickoff.", tickets: [{ type: "Early bird", fee: 500, left: 84, conditions: [{ field: "date", op: "before", value: "2026-09-30" }, { field: "perMember", op: "max", value: 2 }], description: "Limit 2 per member — window closes 30 Sep" }, { type: "Standard", fee: 700, left: 200 }, { type: "Concession (students)", fee: 300, left: 50, conditions: [{ field: "batch", op: "gte", value: 2023 }], description: "Recent graduates and final years" }], paymentOptions: ["bKash", "Card", "Bank transfer"], globalPayment: true, attendance: 61, status: "upcoming", rsvp: null, map: { x: 60, y: 31 }, kind: "meetup", lat: 23.7937, lng: 90.4065, category: "Mixer", agenda: [{ time: "18:30", title: "Doors & nametags", note: "Find your batch wall" }, { time: "19:00", title: "Lightning talks", note: "Tomás Silva, Amara Osei, Nadia Chowdhury — 7 min each" }, { time: "20:00", title: "Mentorship-circle kickoff", note: "Match sign-ups on the spot" }], attendees: ["m-001", "m-005", "m-008", "m-009", "m-010", "m-014"], whatToBring: ["Business cards or your membership QR", "Student ID for concession tickets"] },
  { id: "ev-3", title: "Webinar — career switching into climate tech", organizer: "Mentorship Programme", organizerId: "m-001", date: "24 Sep 2026", time: "20:00–21:00", location: "Online (VC)", online: true, description: "Panel with four alumni who moved into renewables and climate analytics. Bring questions.", tickets: [{ type: "Free", fee: 0, left: 999 }], paymentOptions: ["—"], globalPayment: false, attendance: 312, status: "upcoming", rsvp: "yes", map: { x: 50, y: 50 }, kind: "webinar", lat: 23.78, lng: 90.4, category: "Webinar", agenda: [{ time: "20:00", title: "Panel: the switch", note: "Four alumni, four different entry routes" }, { time: "20:35", title: "Live Q&A", note: "Submit questions in the chat" }], attendees: ["m-001", "m-009", "m-011", "m-013"], whatToBring: ["Questions for the panel"] },
  { id: "ev-4", title: "Mid-year mixer", organizer: "RUAA Executive", organizerId: "m-004", date: "28 Jun 2026", time: "18:30–21:30", location: "Banquet Hall Downtown, Dhaka", online: false, description: "240 alumni, one very long photo queue.", tickets: [], paymentOptions: ["Card", "bKash"], globalPayment: true, attendance: 240, status: "concluded", rsvp: null, map: { x: 59, y: 33 }, kind: "meetup", lat: 23.7561, lng: 90.3775, category: "Mixer", attendees: ["m-001", "m-004", "m-005", "m-008", "m-009", "m-010", "m-014", "m-013"] },
  { id: "ev-5", title: "Silver-Jubilee Scholarship Gala — fundraising dinner", organizer: "Scholarship Fund Volunteers + RUAA Executive", organizerId: "m-003", date: "14 Nov 2026", time: "18:00–22:00", location: "Grand Ballroom, Radisson Dhaka", online: false, description: "The flagship fundraiser of the jubilee year: silent auction, pledge wall, and a dinner where every table funds a semester of scholarships. All proceeds go to the RUAA merit scholarship fund.", tickets: [{ type: "Patron table (8 seats)", fee: 40000, left: 12, conditions: [{ field: "audience", op: "is", value: "members" }, { field: "perMember", op: "max", value: 1 }], description: "Named on the pledge wall and programme" }, { type: "Regular seat", fee: 5000, left: 180 }, { type: "Student seat", fee: 1500, left: 60, conditions: [{ field: "batch", op: "gte", value: 2022 }] }], paymentOptions: ["bKash", "Card", "Bank transfer", "Nagad"], globalPayment: true, attendance: 96, status: "upcoming", rsvp: null, map: { x: 55, y: 34 }, kind: "fundraiser", lat: 23.8089, lng: 90.4143, category: "Fundraiser", fundraising: { goal: 1500000, raised: 938500, donorCount: 214, ends: "20 Nov 2026", recipient: "RUAA Merit Scholarship Fund 2026", allowAnonymous: true, tiers: [{ label: "Supporter", amount: 5000, perks: ["Donor wall recognition", "Campaign report"] }, { label: "Patron", amount: 25000, perks: ["Patron table priority", "Pledge wall feature", "Fund report"], conditions: [{ field: "audience", op: "is", value: "members" }] }, { label: "Founding circle", amount: 100000, perks: ["Named scholarship", "Keynote invitation"], conditions: [{ field: "perMember", op: "max", value: 1 }] }], donations: [
    { id: "dn-1", memberId: "m-001", name: "Amara Osei", amount: 50000, date: "12 Aug 2026", anonymous: false, message: "For the batch that carried me through first year." },
    { id: "dn-2", memberId: "m-004", name: "Priya Rahman", amount: 100000, date: "15 Aug 2026", anonymous: false, message: "Paying forward the 2012 scholarship." },
    { id: "dn-3", name: "Anonymous", amount: 250000, date: "22 Aug 2026", anonymous: true, message: "Grateful forever." },
    { id: "dn-4", memberId: "m-008", name: "Tomás Silva", amount: 30000, date: "28 Aug 2026", anonymous: false },
    { id: "dn-5", memberId: "m-009", name: "Sofia Jensen", amount: 5000, date: "30 Aug 2026", anonymous: false, message: "Happy to help — see you at the gala!" },
  ] }, agenda: [{ time: "18:00", title: "Doors & silent auction opens", note: "46 lots from alumni businesses" }, { time: "19:30", title: "Dinner & pledge wall", note: "Live pledge matching by corporate partners" }, { time: "21:00", title: "Fund announcement", note: "How many scholarships we fund tonight" }], attendees: ["m-001", "m-003", "m-004", "m-008", "m-009"], whatToBring: ["Pledge appetite", "A story about your first year"] },
  { id: "ev-6", title: "Reunion 5K Charity Run — Hatirjheel loop", organizer: "Dhaka Chapter Runners", organizerId: "m-005", date: "6 Dec 2026", time: "06:30–09:00", location: "Hatirjheel Boating Ghat Start Line, Dhaka", online: false, description: "Run the jubilee 5K: every kilometre logged converts into scholarship credit donated by our corporate partners. Finishers get the commemorative medal and 50 points.", tickets: [{ type: "Runner (includes medal)", fee: 800, left: 400, conditions: [{ field: "perMember", op: "max", value: 1 }] }, { type: "Virtual runner", fee: 300, left: 999 }], paymentOptions: ["bKash", "Card"], globalPayment: true, attendance: 180, status: "upcoming", rsvp: null, map: { x: 61, y: 29 }, kind: "fundraiser", lat: 23.7646, lng: 90.4023, category: "Sports · Fundraiser", fundraising: { goal: 400000, raised: 152750, donorCount: 63, ends: "10 Dec 2026", recipient: "Jubilee Scholarship top-up", allowAnonymous: true, tiers: [{ label: "Kilometre sponsor", amount: 2500, perks: ["Race-day donor wall"] }, { label: "Batch patron", amount: 50000, perks: ["Batch plaque", "Annual scholarship report"], conditions: [{ field: "audience", op: "is", value: "members" }] }], donations: [
    { id: "dn-6", memberId: "m-005", name: "Nadia Chowdhury", amount: 10000, date: "2 Sep 2026", anonymous: false, message: "1 km = 1 scholarship credit. Run!" },
    { id: "dn-7", name: "Anonymous", amount: 7500, date: "4 Sep 2026", anonymous: true },
  ] }, attendees: ["m-005", "m-009", "m-010"], whatToBring: ["Running shoes", "Race bib (pick-up at the ghat)"] },
  { id: "ev-7", title: "CV & LinkedIn clinic — bring your draft", organizer: "Mentorship Programme", organizerId: "m-001", date: "9 Oct 2026", time: "17:00–19:00", location: "Innovation Hub, Riverside Campus", online: false, description: "Volunteer reviewers from Delta, Northbridge and SenzMicro rewrite your CV section by section, then optimise your LinkedIn headline. Bring a printed draft — printers on site.", tickets: [{ type: "Clinic seat", fee: 0, left: 60 }], paymentOptions: ["—"], globalPayment: false, attendance: 38, status: "upcoming", rsvp: null, map: { x: 53, y: 40 }, kind: "workshop", lat: 23.8759, lng: 90.3195, category: "Workshop", agenda: [{ time: "17:00", title: "CV triage", note: "10-minute rotations with three reviewers" }, { time: "18:00", title: "LinkedIn headline lab", note: "Before/after wall" }], attendees: ["m-001", "m-011", "m-009"], whatToBring: ["Printed CV draft", "Laptop for LinkedIn edits"] },
  { id: "ev-8", title: "Dhaka Chapter adda & cultural night", organizer: "Dhaka Chapter Committee", organizerId: "m-005", date: "20 Dec 2026", time: "18:00–21:00", location: "Shilpakala Academy courtyard, Dhaka", online: false, description: "Year-end adda: alumni band, poetry wall, batch skits and the famous khichuri stall. Families welcome.", tickets: [{ type: "Family pass", fee: 1000, left: 150 }, { type: "Single", fee: 400, left: 300 }], paymentOptions: ["bKash", "Card"], globalPayment: true, attendance: 45, status: "upcoming", rsvp: null, map: { x: 56, y: 37 }, kind: "cultural", lat: 23.7383, lng: 90.3952, category: "Cultural", attendees: ["m-005", "m-009", "m-010", "m-014"] },
];

export const mentorshipOffers: MentorshipOffer[] = [
  { id: "mo-1", mentorId: "m-001", subject: "Breaking into cloud architecture", requirement: "Final-year or early-career CSE/EEE; 20-min intro call, then monthly.", areas: ["Cloud", "Career"], slots: 4, taken: 2, status: "open" },
  { id: "mo-2", mentorId: "m-004", subject: "Running for committee — what it actually takes", requirement: "Any member considering the 2028 election cycle.", areas: ["Governance"], slots: 3, taken: 0, status: "open" },
  { id: "mo-3", mentorId: "m-008", subject: "Starting a marine works business", requirement: "ME/CE alumni with 2+ years yard experience.", areas: ["Entrepreneurship"], slots: 2, taken: 2, status: "full" },
];

/* ---------------- Groups ---------------- */

export const groups: Group[] = [
  { id: "g-01", name: "CSE Alumni Circle", category: "Department", privacy: "Members only", members: 1840, posts: 342, activity: "Very active", description: "Study notes, referral threads and a monthly systems-design talk for CSE graduates.", hue: 168, joined: true, organizerId: "m-001", status: "active", rules: ["Batch-mates first: referral threads are for alumni, not recruiters.", "No paid course promotion without mod approval.", "Keep threads technical — use #random for the rest."], recentPosts: [{ id: "gp-1", authorId: "m-001", text: "Notes from yesterday's systems-design talk are up in the Files tab — thanks Rui for walking us through the idempotency patterns!", date: "2 d ago", likes: 34, comments: 6 }, { id: "gp-2", authorId: "m-013", text: "Referral thread: SenzMicro is hiring 2 firmware engineers. DM me with your CV — batch 2012+ preferred.", date: "5 d ago", likes: 21, comments: 9 }] },
  { id: "g-02", name: "Women in Engineering", category: "Affinity", privacy: "Members only", members: 940, posts: 156, activity: "Active", description: "Peer support, return-to-work guidance and an annual spotlight series for women engineers.", hue: 285, joined: false, organizerId: "m-004", status: "active", rules: ["Confidential — screenshotting threads is not okay.", "Mentor sign-ups verified by the organisers."], recentPosts: [{ id: "gp-3", authorId: "m-004", text: "The return-to-work playbook now has 14 member stories. If you came back after a break, add yours this week ❤", date: "1 d ago", likes: 58, comments: 12 }] },
  { id: "g-03", name: "Entrepreneurs' Roundtable", category: "Career", privacy: "Members only", members: 610, posts: 203, activity: "Very active", description: "Founders comparing notes on hiring, pricing and fundraising. Meets online every first Friday.", hue: 12, joined: false, organizerId: "m-008", status: "active" },
  { id: "g-04", name: "Dhaka Chapter Runners", category: "Social", privacy: "Public", members: 415, posts: 88, activity: "Active", description: "Weekend 5k and 10k runs before chapter meetups. All paces welcome.", hue: 95, joined: true, organizerId: "m-005", status: "active", rules: ["Saturday 6:30 AM at Hatirjheel bridge — don't be late, we warm up at 6:35."], recentPosts: [{ id: "gp-4", authorId: "m-005", text: "28 runners last Saturday! Route map for this weekend is pinned — 10k loop with a tea stop.", date: "3 d ago", likes: 41, comments: 7 }] },
  { id: "g-05", name: "Scholarship Fund Volunteers", category: "Service", privacy: "Members only", members: 122, posts: 41, activity: "Quiet", description: "Screens scholarship applications and organises the annual fund drive.", hue: 52, joined: false, organizerId: "m-003", status: "active" },
  { id: "g-06", name: "Photography Club", category: "Social", privacy: "Public", members: 530, posts: 274, activity: "Active", description: "Photo walks, print swaps and the reunion exhibition wall.", hue: 320, joined: false, organizerId: "m-010", status: "active" },
  { id: "g-07", name: "Blood Bank Responders", category: "Service", privacy: "Members only", members: 230, posts: 67, activity: "Active", description: "On-call donor circle that answers urgent blood requests within the hour.", hue: 205, joined: false, organizerId: "m-007", status: "active" },
];

/* ---------------- Trust: member reports ---------------- */

export const memberReports: ReportItem[] = [
  { id: "r-01", memberId: "m-015", reporterId: "m-014", reason: "Spam", details: "Repeated bulk messages promoting a paid analytics bootcamp in group threads.", date: "18 Aug 2026", status: "active", pointsPenalty: 25 },
  { id: "r-02", memberId: "m-015", reporterId: "m-006", reason: "False profile info", details: "Claims a role at Metro Retail Group that ended in May, according to his own earlier posts.", date: "24 Aug 2026", status: "active", pointsPenalty: 25 },
  { id: "r-03", memberId: "m-008", reporterId: "m-012", reason: "Duplicate account", details: "Reviewed: old chapter roster artifact, not a real duplicate.", date: "2 Jun 2026", status: "dismissed", pointsPenalty: 0 },
];

/* ---------------- Blood bank & CV bank ---------------- */

export const bloodBank: BloodDonorEntry[] = [
  { memberId: "m-001", bloodGroup: "O+", lastDonation: "12 Apr 2026", available: true, donations: 9 },
  { memberId: "m-004", bloodGroup: "AB+", lastDonation: "30 Jun 2026", available: false, donations: 6 },
  { memberId: "m-005", bloodGroup: "O-", lastDonation: "3 Aug 2026", available: true, donations: 11 },
  { memberId: "m-007", bloodGroup: "B-", lastDonation: "22 May 2026", available: true, donations: 4 },
  { memberId: "m-011", bloodGroup: "O+", lastDonation: "Never", available: true, donations: 0 },
  { memberId: "m-009", bloodGroup: "A+", lastDonation: "8 Feb 2026", available: false, donations: 3 },
  { memberId: "m-010", bloodGroup: "AB-", lastDonation: "17 Mar 2026", available: true, donations: 2 },
  { memberId: "m-013", bloodGroup: "B+", lastDonation: "5 Jan 2026", available: true, donations: 7 },
];

export const cvBank: CvEntry[] = [
  { memberId: "m-001", file: "amara-osei-cv-2026.pdf", updated: "12 Jul 2026", views: 412 },
  { memberId: "m-004", file: "priya-rahman-cv-2026.pdf", updated: "2 Jun 2026", views: 980 },
  { memberId: "m-008", file: "tomas-silva-cv-2026.pdf", updated: "19 Aug 2026", views: 356 },
  { memberId: "m-009", file: "sofia-jensen-cv-2026.pdf", updated: "30 Apr 2026", views: 214 },
  { memberId: "m-011", file: "james-whitfield-cv.pdf", updated: "14 Jul 2026", views: 68 },
  { memberId: "m-013", file: "rui-zhang-cv-2026.pdf", updated: "22 May 2026", views: 143 },
  { memberId: "m-014", file: "bilal-haque-cv-2026.pdf", updated: "9 Mar 2026", views: 95 },
  { memberId: "m-015", file: "vikram-rao-cv-2026.pdf", updated: "28 Aug 2026", views: 178 },
];

/* ---------------- Points ---------------- */

export const pointRules: PointRule[] = [
  { id: "pt-1", hook: "post.published", event: "Publishing a post", points: 10, active: true, scope: "Site" },
  { id: "pt-2", hook: "comment.created", event: "Commenting on a post", points: 2, active: true, scope: "Site" },
  { id: "pt-3", hook: "event.attended", event: "Attending an event (checked in)", points: 15, active: true, scope: "Site" },
  { id: "pt-4", hook: "mentorship.session", event: "Completing a mentorship session", points: 25, active: true, scope: "Network" },
  { id: "pt-5", hook: "profile.completed", event: "Completing your profile", points: 50, active: true, scope: "Network" },
  { id: "pt-6", hook: "job.referred", event: "Referring a member who gets hired", points: 100, active: true, scope: "Network" },
  { id: "pt-7", hook: "member.referred", event: "Referring a new member who joins", points: 30, active: true, scope: "Network" },
  { id: "pt-8", hook: "vote.cast", event: "Casting a vote in an election", points: 5, active: false, scope: "Network" },
];

export const pointLog: PointLogEntry[] = [
  { id: "pl-1", memberId: "m-009", hook: "post.published", points: 10, date: "30 Aug 2026", object: "Feed post — print fair recap" },
  { id: "pl-2", memberId: "m-009", hook: "comment.created", points: 2, date: "29 Aug 2026", object: "Comment on autumn workshops" },
  { id: "pl-3", memberId: "m-009", hook: "mentorship.session", points: 25, date: "24 Aug 2026", object: "Session with James Whitfield" },
  { id: "pl-4", memberId: "m-009", hook: "event.attended", points: 15, date: "28 Jun 2026", object: "Mid-year mixer" },
  { id: "pl-5", memberId: "m-001", hook: "mentorship.session", points: 25, date: "26 Aug 2026", object: "Session with a final-year mentee" },
];

/* ---------------- Documents ---------------- */

export const documents: DocumentItem[] = [
  { id: "d-1", name: "RUAA constitution (amended 2026).pdf", kind: "PDF", category: "Governance", size: "1.2 MB", updated: "1 Jul 2026", access: "Public", masked: false, downloads: 3411, hue: 12 },
  { id: "d-2", name: "Election rules 2026.pdf", kind: "PDF", category: "Governance", size: "640 KB", updated: "20 Jun 2026", access: "Members only", masked: false, downloads: 2210, hue: 12 },
  { id: "d-3", name: "Audited accounts 2025.pdf", kind: "PDF", category: "Finance", size: "3.4 MB", updated: "30 Mar 2026", access: "Members only", masked: false, downloads: 1184, hue: 168 },
  { id: "d-4", name: "Q3-2026 financial tracker.xlsx", kind: "XLSX", category: "Finance", size: "220 KB", updated: "31 Aug 2026", access: "Admins only", masked: false, downloads: 12, hue: 168 },
  { id: "d-5", name: "Alumni directory 2027 — draft.xlsx", kind: "XLSX", category: "Directory", size: "5.8 MB", updated: "28 Aug 2026", access: "Admins only", masked: false, downloads: 4, hue: 205 },
  { id: "d-6", name: "Meeting minutes — Aug 2026.docx", kind: "DOCX", category: "Governance", size: "88 KB", updated: "5 Aug 2026", access: "Members only", masked: false, downloads: 302, hue: 12 },
  { id: "d-7", name: "Scholarship donor pack.pdf", kind: "PDF", category: "Fundraising", size: "2.1 MB", updated: "12 Jul 2026", access: "Public", masked: true, downloads: 76, hue: 52 },
];

/* ---------------- Feed ---------------- */

export const feed: FeedItem[] = [
  { id: "f-1", kind: "post", authorId: "m-004", date: "1 h ago", contentId: "c-103", text: "Reminder: the by-law vote on 2027 membership fees closes 24 Sep. Two options, logged ballot — read §4.2 before you vote. This affects every annual member.", likes: 84, comments: 12, liked: false },
  { id: "f-2", kind: "job", authorId: "m-009", date: "3 h ago", jobId: "j-02", text: "We're hiring a Product Designer (Remote, BD). If civic tools are your thing, my inbox is open — happy to review portfolios before you apply.", likes: 61, comments: 7, liked: false },
  { id: "f-3", kind: "position", authorId: "m-011", date: "6 h ago", text: "After five years at Metro Retail our analytics team was dissolved. I'm looking for data analyst roles — SQL, Python, Power BI. Referrals very welcome.", likes: 129, comments: 23, liked: true },
  { id: "f-4", kind: "poll", authorId: "m-006", date: "1 d ago", poll: { question: "What should the September newsletter lead with?", options: [{ label: "Reunion 2027 news", votes: 41 }, { label: "Job board highlights", votes: 28 }, { label: "Mentorship stories", votes: 19 }] }, likes: 22, comments: 4, liked: false },
  { id: "f-5", kind: "event", authorId: "m-003", date: "1 d ago", eventId: "ev-3", text: "Four alumni panelists on moving into climate tech — 24 Sep, free, online. Bring your questions for the Q&A.", likes: 47, comments: 3, liked: false },
  { id: "f-6", kind: "post", authorId: "m-008", date: "2 d ago", contentId: "c-102", text: "Twenty-two years on the water. Thanks for the kind words on the member story — the full interview is below. Yards are hiring, see the job board.", likes: 210, comments: 31, liked: false },
  { id: "f-7", kind: "member-joined", authorId: "m-012", date: "2 d ago", text: "Grace O'Donnell (CE '09, North America Chapter) joined the community. Say hello.", likes: 18, comments: 5, liked: false },
];

/* ---------------- Content (posts/pages) ---------------- */

const b = (id: string, type: import("./types").Block["type"], extra: Partial<import("./types").Block> = {}): import("./types").Block => ({ id, type, ...extra });

export const content: ContentItem[] = [
  { id: "c-101", type: "post", title: "Autumn printmaking workshops open for booking", slug: "autumn-printmaking-workshops", excerpt: "Six-week evening courses in relief, etching and screen print start the first week of October.", status: "published", authorId: "m-006", date: "28 Aug 2026", categories: ["Workshops"], tags: ["printmaking", "booking"], comments: 12, locale: "en", translations: { bn: { title: "শরৎ মৌসুমে ছাপচিত্র কর্মশালার নিবন্ধন শুরু", state: "saved" } }, featured: "workshop-relief-press.jpg", wordCount: 480, views: 2140, blocks: [ b("b1", "paragraph", { text: "Six-week evening courses run at the Dhaka Chapter studio, all materials included and no prior experience required." }), b("b2", "heading", { text: "What's on offer", level: 2 }), b("b3", "list", { items: ["Relief printing — Tuesdays", "Etching and drypoint — Wednesdays", "Screen print basics — Thursdays"] }), b("b4", "quote", { text: "The small class sizes make a real difference — you get a press to yourself most evenings.", label: "Sofia Jensen, spring participant" }) ] },
  { id: "c-102", type: "post", title: "Member stories: boatbuilder turned sculptor", slug: "member-stories-tomas-silva", excerpt: "Tomás Silva spent twenty years repairing hulls before he started carving them.", status: "published", authorId: "m-008", date: "24 Aug 2026", categories: ["Member stories"], tags: ["members", "profile"], comments: 7, locale: "en", translations: { bn: { title: "সদস্যের গল্প: নৌকা নির্মাতা থেকে ভাস্কর", state: "fallback" } }, featured: "tomas-studio-wood.jpg", wordCount: 920, views: 1876, blocks: [ b("b1", "paragraph", { text: "The first thing you notice in Tomás's studio is the smell — linseed oil, cedar shavings and salt. Nothing is wasted: offcuts become maquettes, broken tools become sculpture." }), b("b2", "quote", { text: "A boat teaches you patience. Wood tells you what it wants to become — you just remove what isn't it.", label: "Tomás Silva" }) ] },
  { id: "c-103", type: "post", title: "Call for entries: spring exhibition 2027", slug: "call-entries-spring-2027", excerpt: "Members are invited to submit work responding to this year's theme — tide lines.", status: "published", authorId: "m-004", date: "21 Aug 2026", categories: ["Exhibitions"], tags: ["exhibition", "deadline"], comments: 3, locale: "en", wordCount: 350, views: 1502, blocks: [] },
  { id: "c-104", type: "post", title: "শরৎ মৌসুমে ছাপচিত্র কর্মশালার নিবন্ধন শুরু", slug: "autumn-printmaking-bn", excerpt: "অক্টোবরের প্রথম সপ্তাহ থেকে ছয় সপ্তাহের সন্ধ্যাকালীন কোর্স শুরু।", status: "published", authorId: "m-010", date: "20 Aug 2026", categories: ["Workshops"], tags: ["printmaking"], comments: 2, locale: "bn", translations: { en: { title: "Autumn printmaking workshops open for booking", state: "saved" } }, wordCount: 420, views: 640, blocks: [] },
  { id: "c-105", type: "post", title: "Jobs board: 6 open roles from member companies", slug: "jobs-board-september", excerpt: "From hull inspection to platform engineering — this month's roles from the alumni network.", status: "published", authorId: "m-002", date: "30 Aug 2026", categories: ["Jobs"], tags: ["careers"], comments: 4, locale: "en", wordCount: 260, views: 3320, blocks: [] },
  { id: "c-107", type: "post", title: "How our grant panel reviews applications", slug: "grant-panel-reviews", excerpt: "A transparent look at scoring, conflicts and decisions.", status: "draft", authorId: "m-005", date: "30 Aug 2026", categories: ["Announcements"], tags: [], comments: 0, locale: "en", wordCount: 210, views: 0, blocks: [] },
  { id: "c-108", type: "post", title: "Studio safety refresher (required before booking)", slug: "studio-safety-refresher", excerpt: "Updated guidance effective October.", status: "scheduled", authorId: "m-006", date: "scheduled 5 Sep 2026, 09:00", categories: ["Announcements"], tags: [], comments: 0, locale: "en", wordCount: 280, views: 0, blocks: [] },
  { id: "c-109", type: "post", title: "Print fair 2026 recap", slug: "print-fair-recap", excerpt: "Two thousand visitors, forty-one stalls, one very long risograph queue.", status: "pending", authorId: "m-011", date: "26 Aug 2026", categories: ["Events"], tags: [], comments: 0, locale: "en", wordCount: 430, views: 0, blocks: [] },
  { id: "c-201", type: "page", title: "About the association", slug: "about", excerpt: "Who we are, how we're run and how to find us.", status: "published", authorId: "m-004", date: "12 Jan 2024", categories: [], tags: [], comments: 0, locale: "en", wordCount: 340, views: 4100, blocks: [] },
  { id: "c-203", type: "page", title: "Membership", slug: "membership", excerpt: "Plans, rates and what membership includes.", status: "published", authorId: "m-004", date: "30 Apr 2024", categories: [], tags: [], comments: 0, locale: "en", wordCount: 520, views: 2960, blocks: [] },
  { id: "c-204", type: "page", title: "Code of conduct", slug: "code-of-conduct", excerpt: "The standards we hold ourselves to as a community.", status: "published", authorId: "m-007", date: "19 Feb 2024", categories: [], tags: [], comments: 0, locale: "en", wordCount: 640, views: 1740, blocks: [] },
  { id: "c-205", type: "page", title: "Venue hire", slug: "venue-hire", excerpt: "Rooms, rates and booking conditions.", status: "draft", authorId: "m-005", date: "30 Aug 2026", categories: [], tags: [], comments: 0, locale: "en", wordCount: 180, views: 0, blocks: [ b("b1", "paragraph", { text: "The chapter hall is available for member-run workshops and community meetings." }), b("b3", "embed-unknown", { unknown: "events-calendar/rooms", label: "Availability calendar" }) ] },
];

export const categories: TaxonomyTerm[] = [
  { id: "t-1", name: "Announcements", slug: "announcements", count: 28, description: "News from the association" },
  { id: "t-2", name: "Workshops", slug: "workshops", count: 41, description: "Courses, dates and booking" },
  { id: "t-3", name: "Member stories", slug: "member-stories", count: 17, description: "Profiles and interviews" },
  { id: "t-4", name: "Exhibitions", slug: "exhibitions", count: 22, description: "Current and upcoming shows" },
  { id: "t-5", name: "Events", slug: "events", count: 14, description: "Fairs, mixers and reunions" },
  { id: "t-6", name: "Jobs", slug: "jobs", count: 6, description: "Jobs board highlights" },
];
export const tags: TaxonomyTerm[] = [
  { id: "g-1", name: "printmaking", slug: "printmaking", count: 19, description: "" },
  { id: "g-4", name: "members", slug: "members", count: 31, description: "" },
  { id: "g-8", name: "deadline", slug: "deadline", count: 4, description: "" },
  { id: "g-9", name: "careers", slug: "careers", count: 9, description: "" },
];

export const comments: CommentItem[] = [
  { id: "m-1", postId: "c-101", postTitle: "Autumn printmaking workshops open for booking", author: "Sofia Jensen", authorId: "m-009", date: "28 Aug 2026, 14:12", status: "approved", body: "Booked the etching course — the spring session was excellent. Is the concession rate still available for volunteers?", replies: 2, hue: 52 },
  { id: "m-2", postId: "c-101", postTitle: "Autumn printmaking workshops open for booking", author: "Bilal Haque", authorId: "m-014", date: "28 Aug 2026, 16:40", status: "pending", body: "Are the Thursday screen print sessions suitable for complete beginners? আমি কখনো প্রিন্ট করিনি।", replies: 0, hue: 150 },
  { id: "m-3", postId: "c-102", postTitle: "Member stories: boatbuilder turned sculptor", author: "Grace O'Donnell", authorId: "m-012", date: "25 Aug 2026, 09:03", status: "pending", body: "Loved this piece. The reclaimed teak hull is still my favourite from the spring show.", replies: 0, hue: 265 },
  { id: "m-4", postId: "c-106", postTitle: "Volunteer spotlight: the front-of-house team", author: "cheap-prints.example", date: "6 Aug 2026, 22:57", status: "spam", body: "Great article!!! We offer discount canvas prints, visit our site for 70% off…", replies: 0, hue: 0 },
  { id: "m-5", postId: "c-103", postTitle: "Call for entries: spring exhibition 2027", author: "Nadia Chowdhury", authorId: "m-010", date: "22 Aug 2026, 11:20", status: "approved", body: "Will there be a Bangla-language submission form again this year? It made a big difference for our collective.", replies: 1, hue: 4 },
  { id: "m-6", postId: "c-105", postTitle: "Jobs board: 6 open roles from member companies", author: "Rui Zhang", authorId: "m-013", date: "30 Aug 2026, 08:41", status: "approved", body: "The payments engineering role looks like my lane — applied!", replies: 1, hue: 190 },
];

export const media: MediaItem[] = [
  { id: "md-1", name: "workshop-relief-press.jpg", type: "image", dimensions: "2400×1600", size: "1.8 MB", uploaded: "26 Aug 2026", uploadedBy: "Elena Vasquez", hue: 174, usedIn: "Autumn printmaking workshops", alt: "A relief press with inked lino block" },
  { id: "md-2", name: "tomas-studio-wood.jpg", type: "image", dimensions: "3600×2400", size: "3.2 MB", uploaded: "23 Aug 2026", uploadedBy: "Tomás Silva", hue: 28, usedIn: "Member stories", alt: "Wood shavings and chisels on a workbench" },
  { id: "md-3", name: "campus-quad-sunrise.jpg", type: "image", dimensions: "4000×2600", size: "4.1 MB", uploaded: "14 Jul 2026", uploadedBy: "Marcus Webb", hue: 200, usedIn: "About page header", alt: "The campus quad at sunrise" },
  { id: "md-4", name: "reunion-2027-teaser.jpg", type: "image", dimensions: "3200×2100", size: "2.6 MB", uploaded: "2 Jun 2026", uploadedBy: "Priya Rahman", hue: 96, usedIn: "Reunion 2027", alt: "Abstract jubilee crest" },
  { id: "md-5", name: "mixer-2026-booths.jpg", type: "image", dimensions: "2800×1800", size: "2.2 MB", uploaded: "9 Nov 2024", uploadedBy: "Joy Adeyemi", hue: 330, usedIn: "Print fair recap", alt: "Stalls at the mixer" },
  { id: "md-6", name: "logo-ruaa.svg", type: "file", dimensions: "512×512", size: "14 KB", uploaded: "12 Jan 2024", uploadedBy: "Priya Rahman", hue: 172, usedIn: "Site identity", alt: "RUAA crest" },
];

/* ---------------- Roles ---------------- */

export const siteRoles: RoleDef[] = [
  { key: "site-admin", scope: "site", name: "Site administrator", description: "Runs this site: content, appearance, people and site settings.", users: 2, source: "default", capabilities: [
    { name: "Manage posts & pages", value: true, inherited: "Inherited from Editor" },
    { name: "Moderate comments", value: true, inherited: "Inherited from Editor" },
    { name: "Approve members for this site", value: true },
    { name: "Issue member ID cards (bulk)", value: true },
    { name: "Manage site users & roles", value: true },
    { name: "Change theme & site style", value: true },
    { name: "Edit site settings", value: true },
    { name: "Manage Network roles", value: false },
  ]},
  { key: "editor", scope: "site", name: "Editor", description: "Publishes and manages all content including others'.", users: 3, source: "default", capabilities: [
    { name: "Manage posts & pages", value: true, inherited: "Inherited from Author" },
    { name: "Moderate comments", value: true, inherited: "Inherited from Author" },
    { name: "Approve members for this site", value: false },
    { name: "Manage site users & roles", value: false },
  ]},
  { key: "moderator", scope: "site", name: "Moderator", description: "Reviews comments, activity and flagged profiles.", users: 1, source: "default", capabilities: [
    { name: "Moderate comments", value: true },
    { name: "View activity log", value: true },
    { name: "Manage posts & pages", value: false },
  ]},
  { key: "author", scope: "site", name: "Author", description: "Writes and publishes their own posts.", users: 8, source: "default", capabilities: [
    { name: "Create & edit own posts", value: true },
    { name: "Publish own posts", value: true },
    { name: "Moderate comments", value: false },
  ]},
];

export const networkRoleDefs: RoleDef[] = [
  { key: "network-admin", scope: "network", name: "Network administrator", description: "Manages the association: chapters, people, structures and extensions.", users: 2, source: "default", capabilities: [
    { name: "Create & archive sites (chapters)", value: true },
    { name: "Manage Network roles", value: true },
    { name: "Roles editor & profile fields editor", value: true },
    { name: "Member types & directory settings", value: true },
    { name: "Committees, meetings & elections", value: true },
    { name: "Approve proposals & budgets", value: true },
    { name: "Manage Platform subscriptions", value: false },
  ]},
  { key: "secretariat", scope: "network", name: "Secretariat", description: "Runs registration, fees and member support.", users: 3, source: "default", capabilities: [
    { name: "Open or close registration", value: true },
    { name: "Fee setup & memberships", value: true },
    { name: "Issue member ID cards (bulk)", value: true },
    { name: "Ledger: view", value: true },
    { name: "Ledger: entry & edit", value: false },
    { name: "Budget approval", value: false },
  ]},
  { key: "finance-officer", scope: "network", name: "Finance officer", description: "Owns the financial tracker, ledger and accounts.", users: 1, source: "default", capabilities: [
    { name: "Ledger: view, entry & edit", value: true },
    { name: "Accounts & payment slips", value: true },
    { name: "Budget management", value: true },
    { name: "Approve proposals", value: true },
    { name: "Open or close registration", value: false },
    { name: "Roles editor", value: false },
  ]},
  { key: "it-team", scope: "network", name: "IT team", description: "Maintains roles, profile fields and platform plumbing.", users: 2, source: "default", capabilities: [
    { name: "Roles editor", value: true },
    { name: "Profile fields editor", value: true },
    { name: "Ledger: view", value: false },
    { name: "Budget approval", value: false },
  ]},
  { key: "election-commissioner", scope: "network", name: "Election commissioner", description: "Runs elections and publishes results.", users: 0, source: "custom", capabilities: [
    { name: "Create elections & ballots", value: true },
    { name: "Publish results", value: true },
    { name: "View individual votes (secret ballots)", value: false },
  ]},
];

export const platformRoleDefs: RoleDef[] = [
  { key: "platform-admin", scope: "platform", name: "Platform administrator", description: "Full control of networks, sites, extensions and settings.", users: 1, source: "default", capabilities: [
    { name: "Manage networks & sites", value: true },
    { name: "Manage global users & roles", value: true },
    { name: "Publish extensions to inventory", value: true },
    { name: "Manage Network subscriptions", value: true },
    { name: "Run & retry background tasks", value: true },
    { name: "Inspect database records", value: true },
  ]},
  { key: "platform-operator", scope: "platform", name: "Platform operator", description: "Keeps the platform running: tasks, delivery, inspection.", users: 1, source: "default", capabilities: [
    { name: "Run & retry background tasks", value: true },
    { name: "Inspect database records", value: true },
    { name: "View networks & sites", value: true },
    { name: "Publish extensions to inventory", value: false },
  ]},
  { key: "support", scope: "platform", name: "Support", description: "Read-only access to help networks and sites.", users: 1, source: "default", capabilities: [
    { name: "View networks & sites", value: true },
    { name: "Inspect database records", value: false },
  ]},
];

/* ---------------- Activity / visitors / requests ---------------- */

export const activityLog: ActivityLogEntry[] = [
  { id: "al-1", memberId: "m-009", action: "Updated profile — headline", object: "profile", date: "30 Aug 2026, 11:04", ip: "103.108.0.0" },
  { id: "al-2", memberId: "m-009", action: "Applied to job", object: "j-02 · Product Designer", date: "27 Aug 2026, 09:41", ip: "103.108.0.0" },
  { id: "al-3", memberId: "m-009", action: "Downloaded member ID card", object: "id-card.pdf", date: "12 Aug 2026, 10:02", ip: "103.108.0.0" },
  { id: "al-4", memberId: "m-004", action: "Approved proposal", object: "pr-2 · Directory print run", date: "17 Aug 2026, 16:20", ip: "119.30.0.0" },
  { id: "al-5", memberId: "m-005", action: "Created ledger entry", object: "lg-1 · BDT 250,000", date: "18 Aug 2026, 09:12", ip: "119.30.0.0" },
];

export const profileVisitors: ProfileVisit[] = [
  { id: "v-1", memberId: "m-001", visitedAt: "Today, 09:12", count: 3 },
  { id: "v-2", memberId: "m-014", visitedAt: "Yesterday, 21:40", count: 1 },
  { id: "v-3", memberId: "m-011", visitedAt: "29 Aug 2026", count: 2 },
  { id: "v-4", memberId: "m-004", visitedAt: "28 Aug 2026", count: 5 },
];

export const contactRequests: ContactRequest[] = [
  { id: "cr-1", fromId: "m-011", toId: "m-001", kind: "message", note: "Could I ask you two questions about moving from analytics into platform teams?", date: "31 Aug 2026", status: "pending" },
  { id: "cr-2", fromId: "m-012", toId: "m-005", kind: "vc", note: "Bridge structures lead role — worth a 15-minute chat?", date: "30 Aug 2026", status: "pending" },
  { id: "cr-3", fromId: "m-014", toId: "m-009", kind: "contact", note: "Sharing your portfolio with our design hiring circle.", date: "29 Aug 2026", status: "accepted" },
];

export const notifications: Notice[] = [
  { id: "n-1", title: "Priya Rahman replied to your comment", body: "“Yes — the concession rate still applies for volunteers, just tick the box at booking.”", date: "2 h ago", read: false, kind: "reply", hue: 12 },
  { id: "n-2", title: "New post: Call for entries — spring 2027", body: "You follow the Exhibitions category.", date: "1 d ago", read: false, kind: "publish", hue: 168 },
  { id: "n-3", title: "Your membership expires in 14 days", body: "Annual membership · renews automatically on 14 Sep 2026 unless you cancel.", date: "2 d ago", read: false, kind: "membership", hue: 40 },
  { id: "n-4", title: "Vote open: by-law amendment — fees 2027", body: "Ballot closes 24 Sep 2026, 23:59. One vote per member.", date: "2 d ago", read: false, kind: "governance", hue: 205 },
  { id: "n-5", title: "Rui Zhang applied to your referral", body: "Senior Platform Engineer — Payments at Delta Systems.", date: "3 d ago", read: true, kind: "job", hue: 190 },
  { id: "n-6", title: "Elena mentioned you in the September newsletter draft", body: "“thanks to Sofia for the print fair photos”.", date: "3 d ago", read: true, kind: "mention", hue: 25 },
  { id: "n-7", title: "Payment received — mixer tickets", body: "BDT 1,200 · bKash · INV-2026-0955", date: "12 Aug 2026", read: true, kind: "payment", hue: 140 },
];

/* ---------------- Extensions / Ops ---------------- */

export const extensions: Extension[] = [
  { id: "x-jobs", family: "plugin", name: "Jobs & Careers", description: "Job board, applications, interviews, offers and appointments.", version: "3.4.1", installedVersion: "3.4.1", inventory: "available", networkAvailable: true, siteState: "active", hasSettings: true, navContribution: "Jobs" },
  { id: "x-directory", family: "plugin", name: "Directory & Map", description: "Grid, map and list directory with member access controls.", version: "2.9.0", installedVersion: "2.9.0", inventory: "available", networkAvailable: true, siteState: "active", hasSettings: true, navContribution: "Directory" },
  { id: "x-governance", family: "plugin", name: "Governance", description: "Committees, positions, meetings, minutes and gazettes.", version: "5.2.0", installedVersion: "5.0.4", inventory: "available", networkAvailable: true, siteState: "update", hasSettings: true, updateVersion: "5.2.0", navContribution: "Governance" },
  { id: "x-elections", family: "plugin", name: "Elections & Voting", description: "Elections, policy ballots and surveys with secret or logged modes.", version: "2.3.0", installedVersion: "2.3.0", inventory: "available", networkAvailable: true, siteState: "active", hasSettings: true },
  { id: "x-finance", family: "plugin", name: "Financial Tracker", description: "Proposals, budgets, ledger, accounts and payment slips.", version: "1.8.3", installedVersion: "1.8.3", inventory: "available", networkAvailable: true, siteState: "active", hasSettings: true },
  { id: "x-points", family: "plugin", name: "Points & Levels", description: "Hook-based pointing system with logs and level badges.", version: "1.2.0", installedVersion: "1.2.0", inventory: "available", networkAvailable: true, siteState: "active", hasSettings: true },
  { id: "x-idcards", family: "plugin", name: "Member ID Cards", description: "Issue, download and bulk-export member ID cards.", version: "0.9.1", inventory: "available", networkAvailable: false, siteState: "not-installed", hasSettings: true },
  { id: "x-shop", family: "plugin", name: "Shop & Cart", description: "Merch, tickets and donations with global payment options.", version: "2.1.0", installedVersion: "2.1.0", inventory: "available", networkAvailable: true, siteState: "inactive", hasSettings: true, navContribution: "Shop" },
  { id: "x-mentorship", family: "plugin", name: "Mentorship", description: "Mentor offers, requests and session tracking.", version: "1.1.0", inventory: "available", networkAvailable: true, siteState: "inactive", hasSettings: false },
  { id: "x-seo", family: "plugin", name: "SEO Toolkit", description: "Meta tags, sitemaps and search previews.", version: "4.1.0", inventory: "available", networkAvailable: false, siteState: "not-installed", hasSettings: true },
  { id: "x-community", family: "theme", name: "Community", description: "The default calm, content-led community theme.", version: "1.6.0", installedVersion: "1.6.0", inventory: "available", networkAvailable: true, siteState: "active", hasSettings: false },
  { id: "x-journal", family: "theme", name: "Journal", description: "Long-form editorial layouts.", version: "2.1.0", installedVersion: "2.1.0", inventory: "available", networkAvailable: true, siteState: "inactive", hasSettings: false },
  { id: "x-bulletin", family: "theme", name: "Bulletin", description: "Compact announcement-heavy layouts for chapters.", version: "3.0.2", installedVersion: "2.9.0", inventory: "available", networkAvailable: true, siteState: "update", hasSettings: false, updateVersion: "3.0.2" },
  { id: "x-en", family: "locale", name: "English (United States)", description: "Primary language of this platform install.", version: "—", installedVersion: "—", inventory: "available", networkAvailable: true, siteState: "active", hasSettings: false, coverage: 100 },
  { id: "x-bn", family: "locale", name: "Bangla (বাংলা)", description: "Community translation, actively maintained.", version: "—", installedVersion: "—", inventory: "available", networkAvailable: true, siteState: "inactive", hasSettings: false, coverage: 78 },
  { id: "x-es", family: "locale", name: "Español", description: "Available in the language inventory.", version: "—", inventory: "available", networkAvailable: true, siteState: "not-installed", hasSettings: false, coverage: 91 },
];

export const tasks: Task[] = [
  { id: "k-8801", type: "membership.expiry.notify", label: "Send expiry reminders (14-day window)", status: "failed", queue: "memberships", attempts: 3, maxAttempts: 3, scheduled: "31 Aug 2026, 06:00", updated: "31 Aug 2026, 06:00", lastError: "email.deliver: provider connection timed out after 30s", detail: "84 reminders affected. Delivery provider reported a timeout during connection.", worker: "workers-2" },
  { id: "k-8802", type: "search.reindex_site", label: "Reindex site — Riverside Alumni", status: "running", queue: "search", attempts: 1, maxAttempts: 3, scheduled: "31 Aug 2026, 05:30", updated: "31 Aug 2026, 06:02", worker: "workers-1" },
  { id: "k-8803", type: "media.thumbnail.regenerate", label: "Regenerate thumbnails (media import)", status: "completed", queue: "media", attempts: 1, maxAttempts: 3, scheduled: "30 Aug 2026, 23:00", updated: "30 Aug 2026, 23:04", worker: "workers-3" },
  { id: "k-8804", type: "idcards.bulk_render", label: "Bulk render member ID cards (311 queued)", status: "pending", queue: "exports", attempts: 0, maxAttempts: 3, scheduled: "1 Sep 2026, 08:00", updated: "—" },
  { id: "k-8805", type: "imports.members_sync", label: "Sync members from chapter spreadsheet", status: "retrying", queue: "imports", attempts: 2, maxAttempts: 5, scheduled: "31 Aug 2026, 04:00", updated: "31 Aug 2026, 05:12", lastError: "source endpoint returned 503, retry scheduled in 15 min", worker: "workers-2" },
  { id: "k-8807", type: "backups.nightly", label: "Nightly database backup", status: "completed", queue: "maintenance", attempts: 1, maxAttempts: 1, scheduled: "31 Aug 2026, 02:00", updated: "31 Aug 2026, 02:18", worker: "workers-4" },
  { id: "k-8808", type: "webhooks.deliver", label: "Deliver webhook — job.application.created", status: "failed", queue: "delivery", attempts: 3, maxAttempts: 3, scheduled: "30 Aug 2026, 19:22", updated: "30 Aug 2026, 19:22", lastError: "endpoint https://hooks.example/ruaa returned 500", detail: "Consumer endpoint responded with a server error. Stored body preserved for replay.", worker: "workers-1" },
];

export const dbTables: Record<string, { columns: { key: string; label: string; mono?: boolean }[]; rows: Record<string, string>[] }> = {
  members: { columns: [ { key: "id", label: "ID", mono: true }, { key: "name", label: "Name" }, { key: "batch", label: "Batch" }, { key: "type", label: "Member type" }, { key: "status", label: "Status" } ], rows: [
    { id: "m-001", name: "Amara Osei", batch: "2005", type: "life-member", status: "active" },
    { id: "m-009", name: "Sofia Jensen", batch: "2015", type: "annual-member", status: "active" },
    { id: "m-012", name: "Grace O'Donnell", batch: "2009", type: "annual-member", status: "pending" },
  ]},
  memberships: { columns: [ { key: "id", label: "ID", mono: true }, { key: "member", label: "Member" }, { key: "plan", label: "Plan" }, { key: "status", label: "Status" }, { key: "expires", label: "Expires" } ], rows: [
    { id: "ms-01", member: "Sofia Jensen", plan: "annual", status: "active", expires: "2026-09-14" },
    { id: "ms-02", member: "Tomás Silva", plan: "life", status: "expired", expires: "—" },
  ]},
  votes: { columns: [ { key: "id", label: "ID", mono: true }, { key: "election", label: "Election" }, { key: "date", label: "Cast" }, { key: "hash", label: "Hash", mono: true }, { key: "status", label: "Status" } ], rows: [
    { id: "v-771", election: "el-1", date: "2026-06-21 09:14", hash: "9f2a…c41d", status: "counted" },
    { id: "v-772", election: "el-2", date: "2026-08-31 18:40", hash: "1d4e…88b0", status: "counted" },
  ]},
  ledger: { columns: [ { key: "id", label: "ID", mono: true }, { key: "date", label: "Date" }, { key: "type", label: "Type" }, { key: "amount", label: "Amount", mono: true }, { key: "status", label: "Status" } ], rows: [
    { id: "lg-1", date: "2026-08-18", type: "Credit", amount: "250000", status: "approved" },
    { id: "lg-3", date: "2026-06-30", type: "Debit", amount: "86000", status: "pending-approval" },
  ]},
};

/* ---------------- Forms ---------------- */

const defaultFormSettings: FormSettings = {
  successTitle: "Thanks — we've got it",
  successBody: "The programme team reviews applications weekly and will reach out by email.",
  submitLabel: "Submit application",
  visibility: "public",
  requireSignIn: false,
  oneResponsePerMember: true,
  notifyEmail: "programmes@ruaa.org",
  theme: "boxed",
  progressBar: true,
};

export const forms: FormDef[] = [
  {
    id: "f-volunteer", title: "Volunteer application", status: "published", responses: 42, updated: "2 Aug 2026",
    description: "Join the reunion and year-round programme crews.",
    settings: { ...defaultFormSettings, visibility: "public", requireSignIn: false, theme: "boxed", submitLabel: "Submit application" },
    pages: [
      {
        id: "vp-1", title: "About you", description: "Tell us who you are — fields pre-fill from your profile when you're signed in.",
        fields: [
          { id: "vf-1", type: "text", label: "Full name", required: true, width: "half", source: { autofill: "name" }, placeholder: "e.g. Sofia Jensen" },
          { id: "vf-2", type: "email", label: "Email", required: true, width: "half", source: { autofill: "email" }, placeholder: "you@example.com" },
          { id: "vf-3", type: "phone", label: "Phone", required: false, width: "half", source: { autofill: "phone" }, help: "Optional — used only for rota reminders.", placeholder: "+880…" },
          { id: "vf-4", type: "autosuggest", label: "City", required: true, width: "half", source: { datasource: "cities", autofill: "city" }, placeholder: "Start typing a city…" },
          { id: "vf-5", type: "select", label: "Batch", required: true, width: "half", options: ["2016", "2015", "2014", "2013", "2012", "2011", "2009", "2008", "2005", "2003", "1999", "1998"], source: { autofill: "batch" } },
          { id: "vf-6", type: "divider", label: "Divider", required: false, width: "full" },
          { id: "vf-7", type: "heading", label: "Where you are now", required: false, width: "full", help: "A quick snapshot for the rota leads." },
          { id: "vf-8", type: "text", label: "Current role", required: false, width: "half", source: { autofill: "roleTitle" }, placeholder: "e.g. Senior Product Designer" },
          { id: "vf-9", type: "object", label: "Employer", required: false, width: "half", source: { datasource: "companies", autofill: "company", linkObject: { kind: "companies", property: "name" } }, placeholder: "Search member companies…", help: "Linked to the company directory." },
        ],
      },
      {
        id: "vp-2", title: "Availability & areas", description: "Pick where you'd like to help — extra questions appear as you choose.",
        fields: [
          { id: "vf-10", type: "checkbox-group", label: "Areas you'd like to help with", required: true, width: "full", options: ["Front of house", "Events crew", "Mentorship", "Newsletter", "Other"] },
          { id: "vf-11", type: "textarea", label: "Tell us about your idea", required: true, width: "full", rows: 3, variant: "line", conditional: { logic: "and", rules: [{ field: "vf-10", op: "contains", value: "Other" }] }, placeholder: "What would you like to volunteer as?" },
          { id: "vf-12", type: "radio", label: "Availability", required: true, width: "full", options: ["Weekdays", "Evenings", "Weekends"] },
          { id: "vf-13", type: "repeater", label: "Weekend slots", required: false, width: "full", help: "Add each slot you can cover.", repeater: { min: 1, max: 4, addLabel: "Add a slot", itemLabel: "Slot" },
            conditional: { logic: "and", rules: [{ field: "vf-12", op: "equals", value: "Weekends" }] },
            fields: [
              { id: "vf-13a", type: "select", label: "Day", required: true, width: "half", options: ["Saturday", "Sunday"] },
              { id: "vf-13b", type: "select", label: "Shift", required: true, width: "half", options: ["Morning", "Afternoon", "All day"] },
            ] },
          { id: "vf-14", type: "scale", label: "How many hours a month can you give?", required: true, width: "full", min: 1, max: 10 },
        ],
      },
      {
        id: "vp-3", title: "Experience & consent", description: "Almost done — two short sections.",
        fields: [
          { id: "vf-15", type: "heading", label: "Previous volunteering", required: false, width: "full" },
          { id: "vf-16", type: "repeater", label: "Past roles", required: false, width: "full", repeater: { min: 0, max: 5, addLabel: "Add a role", itemLabel: "Role" },
            fields: [
              { id: "vf-16a", type: "text", label: "Organisation", required: false, width: "half", placeholder: "Where did you help?" },
              { id: "vf-16b", type: "number", label: "Years involved", required: false, width: "half", min: 0, max: 50 },
            ] },
          { id: "vf-17", type: "object", label: "Who referred you?", required: false, width: "full", source: { datasource: "members", linkObject: { kind: "members", property: "name" } }, placeholder: "Search members…", help: "Linked to the member directory — shows in the submission record." },
          { id: "vf-18", type: "rating", label: "Rate this year's reunion programme", required: false, width: "full", max: 5 },
          { id: "vf-19", type: "file", label: "Optional portfolio or CV", required: false, width: "full", help: "PDF, DOC or images up to 5 MB." },
          { id: "vf-20", type: "consent", label: "I agree to the volunteer code of conduct and privacy notice.", required: true, width: "full" },
        ],
      },
    ],
    submissions: [
      { id: "fs-1", date: "31 Aug 2026, 10:02", memberId: "m-010", name: "Fatima Noor", email: "fatima.n@example.com", status: "new", summary: "Front of house · Weekends", values: { "vf-1": "Fatima Noor", "vf-10": "Front of house", "vf-12": "Weekends" } },
      { id: "fs-2", date: "28 Aug 2026, 15:44", memberId: "m-006", name: "Hana Petrov", email: "hana.p@example.com", status: "read", summary: "Workshop support · Evenings", values: { "vf-1": "Hana Petrov", "vf-10": "Newsletter", "vf-12": "Evenings" } },
      { id: "fs-3", date: "27 Aug 2026, 09:12", memberId: "m-012", name: "Grace O'Donnell", email: "grace.od@example.com", status: "new", summary: "Events crew · Weekdays", values: { "vf-1": "Grace O'Donnell", "vf-10": "Events crew", "vf-12": "Weekdays" } },
      { id: "fs-4", date: "26 Aug 2026, 18:30", memberId: "m-013", name: "Rui Zhang", email: "rui.z@example.com", status: "read", summary: "Newsletter · Evenings", values: { "vf-1": "Rui Zhang", "vf-10": "Mentorship", "vf-12": "Evenings" } },
    ],
  },
  {
    id: "f-workshop", title: "Workshop registration", status: "published", responses: 96, updated: "28 Aug 2026",
    description: "Design systems workshop — 12 September, 18:00.",
    settings: { ...defaultFormSettings, submitLabel: "Register", successTitle: "You're registered", successBody: "A calendar invite with the join link is on its way.", oneResponsePerMember: true, theme: "clean", responseLimit: 120 },
    pages: [
      { id: "wp-1", title: "Registration", description: "One short page — seats are limited to 120.",
        fields: [
          { id: "wf-1", type: "text", label: "Full name", required: true, width: "half", source: { autofill: "name" } },
          { id: "wf-2", type: "email", label: "Email", required: true, width: "half", source: { autofill: "email" } },
          { id: "wf-3", type: "select", label: "Experience level", required: true, width: "full", options: ["New to design systems", "Some exposure", "Practitioner", "Lead / strategist"] },
          { id: "wf-4", type: "checkbox", label: "I'll need a certificate of attendance", required: false, width: "full" },
        ] },
    ],
    submissions: [],
  },
  {
    id: "f-grant", title: "Spring grant proposal", status: "draft", responses: 0, updated: "29 Aug 2026",
    description: "Community project grant — BDT 150,000 round.",
    settings: { ...defaultFormSettings, visibility: "members", requireSignIn: true, submitLabel: "Submit proposal", successTitle: "Proposal received", successBody: "The finance committee reviews proposals monthly.", theme: "conversational", closesAt: "30 Sep 2026" },
    pages: [
      { id: "gp-1", title: "Project", description: "Members only — sign in to draft a proposal.",
        fields: [
          { id: "gf-1", type: "text", label: "Project title", required: true, width: "full" },
          { id: "gf-2", type: "textarea", label: "Summary", required: true, width: "full", rows: 4 },
          { id: "gf-3", type: "number", label: "Amount requested (BDT)", required: true, width: "half", min: 5000, max: 150000 },
          { id: "gf-4", type: "url", label: "Project page or deck", required: false, width: "half" },
        ] },
      { id: "gp-2", title: "Budget", description: "Break the budget into line items.",
        fields: [
          { id: "gf-5", type: "repeater", label: "Line items", required: true, width: "full", repeater: { min: 1, max: 10, addLabel: "Add a line item", itemLabel: "Item" },
            fields: [
              { id: "gf-5a", type: "text", label: "Item", required: true, width: "half" },
              { id: "gf-5b", type: "number", label: "Amount (BDT)", required: true, width: "half", min: 0 },
            ] },
        ] },
    ],
    submissions: [],
  },
];

export const initialNotices = notifications;

/* ---------------- Membership plans ---------------- */

export const membershipPlans: MembershipPlan[] = [
  { id: "p-1", name: "Life membership", price: "BDT 40,000 once", description: "Permanent standing, voting rights, printed directory.", status: "active", members: 3821, duration: "Lifetime", eligibility: "Open to everyone", grace: "—", audience: "Individuals" },
  { id: "p-2", name: "Annual membership", price: "BDT 4,000 / year", description: "Calendar-year membership, auto-renew optional.", status: "active", members: 8497, duration: "12 months", eligibility: "Open to everyone", grace: "14-day grace period", audience: "Individuals" },
  { id: "p-3", name: "Organization plan", price: "BDT 15,000 / year", description: "One organisation, up to 10 named contacts, company page.", status: "active", members: 522, duration: "12 months", eligibility: "Registered organizations", grace: "30-day grace period", audience: "Organizations", conditions: [{ field: "memberType", op: "is", value: "Organization member" }] },
  { id: "p-4", name: "Youth (free first year)", price: "Free", description: "Recent graduates within 2 years.", status: "active", members: 0, duration: "12 months", eligibility: "Age-verified", grace: "—", audience: "Graduates ≤ 2 years", conditions: [{ field: "batch", op: "gte", value: 2024 }] },
  { id: "p-5", name: "Patron", price: "BDT 10,000 / year", description: "Supporter membership with recognition.", status: "draft", members: 0, duration: "12 months", eligibility: "By invitation", grace: "—", audience: "Individuals", conditions: [{ field: "memberType", op: "is", value: "Life member" }] },
];

export const networkSubscriptions = [
  { id: "ns-1", network: "Riverside University Alumni Association", plan: "Pro", sites: "4 of 10 included", status: "active", renews: "14 Mar 2027", mrr: "BDT 24,000" },
  { id: "ns-2", network: "Green Lake High Alumni", plan: "Standard", sites: "2 of 5 included", status: "expiring", renews: "22 Sep 2026", mrr: "BDT 9,000" },
  { id: "ns-3", network: "Marine Institute of Technology & Sciences", plan: "Trial", sites: "1 of 3 included", status: "trial", renews: "13 Sep 2026", mrr: "—" },
];

/* ---------------- Messaging (chat) ---------------- */

export const conversations: Conversation[] = [
  {
    id: "cv-01", memberId: "m-001", unread: 1, pinned: true,
    context: { label: "From job · Senior Platform Engineer — Payments", to: "/jobs/j-01" },
    messages: [
      { id: "ms-101", fromId: "m-001", text: "Hi Sofia — we reviewed the internal referrals for the payments role. Your name came up twice. Any interest in a staff-designer hybrid?", at: "09:12", day: "Yesterday" },
      { id: "ms-102", fromId: "me", text: "That's flattering. I'd want to keep 2 days on product design if the team can live with that split.", at: "09:31", day: "Yesterday" },
      { id: "ms-103", fromId: "m-001", text: "Split is fine — Amara will approve it. Can you walk me through the civic tools discovery work on Thursday?", at: "09:34", day: "Yesterday" },
      { id: "ms-104", fromId: "me", text: "Thursday works. I'll bring the research reels and the accessibility audit summary.", at: "09:40", day: "Yesterday" },
      { id: "ms-105", fromId: "m-001", text: "Perfect. Also sending the levelling rubric we use — no surprises in it.", at: "10:02", day: "Today", kind: "file", file: { name: "payments-eng-rubric-2026.pdf", size: "312 KB" } },
      { id: "ms-106", fromId: "m-001", text: "Ping me when you've had a look — and feel free to call rather than type, easier.", at: "10:03", day: "Today" },
    ],
  },
  {
    id: "cv-02", memberId: "m-013", unread: 2,
    context: { label: "From application · Senior Platform Engineer", to: "/jobs/j-01" },
    messages: [
      { id: "ms-201", fromId: "m-013", text: "Submitted my application last night. 12 years embedded — happy to share the RTOS bring-up notes I mentioned in the cover letter.", at: "14:20", day: "Yesterday" },
      { id: "ms-202", fromId: "m-013", text: "Also left a voice note about the low-power stack approach.", at: "14:21", day: "Yesterday", kind: "voice", seconds: 42 },
      { id: "ms-203", fromId: "me", text: "Got it — reviewing with the panel tomorrow. The bring-up notes will help Ravi on the team.", at: "18:05", day: "Yesterday" },
      { id: "ms-204", fromId: "m-013", text: "Interview slot confirmed for 4 Sep, 15:00. Will the systems-design round be over video?", at: "08:44", day: "Today" },
      { id: "ms-205", fromId: "m-013", text: "One more thing — I can join a call any evening this week if the panel wants a pre-chat.", at: "08:46", day: "Today" },
    ],
  },
  {
    id: "cv-03", memberId: "m-004", unread: 0,
    context: { label: "From committee · Programme Committee", to: "/governance" },
    messages: [
      { id: "ms-301", fromId: "m-004", text: "সোফিয়া, AGM স্লাইডগুলোর জন্য আপনার ডিজাইন পরামর্শ দরকার। কাল ৫টায় ১৫ মিনিট কথা বলা যাবে?", at: "16:10", day: "Yesterday" },
      { id: "ms-302", fromId: "me", text: "অবশ্যই! I'll bring the slide template options — 2 layouts, both print-safe.", at: "16:32", day: "Yesterday" },
      { id: "ms-303", fromId: "m-004", text: "Excellent. Duties assigned on the minutes doc. Thanks for stepping up again this term.", at: "16:33", day: "Yesterday" },
    ],
  },
  {
    id: "cv-04", memberId: "m-008", unread: 1,
    context: { label: "From group · Marine Engineering Circle", to: "/network/groups" },
    messages: [
      { id: "ms-401", fromId: "m-008", text: "The yard visit for the marine circle is confirmed for the 19th. You said you wanted photos for the newsletter?", at: "11:24", day: "Today" },
      { id: "ms-402", fromId: "m-008", text: "Missed you on the quick call just now — the number dropped after one ring.", at: "11:40", day: "Today", kind: "call-note", call: { kind: "voice", duration: "—", missed: true } },
      { id: "ms-403", fromId: "m-008", text: "Newsletter photo package — your price", at: "11:52", day: "Today", kind: "offer", offer: { title: "Yard-visit photo package (newsletter)", description: "40 edited photos from the 19th visit, delivered print-ready; one revision round included.", amount: 8000, currency: "BDT", days: 3, status: "pending" } },
    ],
  },
  {
    id: "cv-05", memberId: "m-006", unread: 0,
    context: { label: "From post · Autumn printmaking workshops", to: "/post/c-101" },
    messages: [
      { id: "ms-501", fromId: "m-006", text: "Your etching course booking is confirmed. Want me to hold the Thursday screen-print taster too?", at: "13:02", day: "Yesterday" },
      { id: "ms-502", fromId: "me", text: "Yes please — and is the concession rate still on for volunteers?", at: "13:15", day: "Yesterday" },
      { id: "ms-503", fromId: "m-006", text: "It is. I've applied it to your invoice already.", at: "13:16", day: "Yesterday", read: true },
    ],
  },
  {
    id: "cv-06", memberId: "m-010", unread: 1,
    context: { label: "From event · Print & Plinth gallery evening", to: "/events" },
    messages: [
      { id: "ms-601", fromId: "m-010", text: "আপনার প্রিন্টগুলো গ্যালারি সন্ধ্যায় দেখানো যাবে কি? কিউরেটর সাহেব আগ্রহী।", at: "10:18", day: "Today" },
    ],
  },
  {
    id: "cv-07", memberId: "m-014", unread: 0,
    context: { label: "From job · Data Analyst — People Analytics", to: "/jobs/j-04" },
    messages: [
      { id: "ms-701", fromId: "m-014", text: "Sofia! We're hiring an entry-level data analyst. Do you know any CSE juniors who'd fit? Power BI heavy.", at: "15:45", day: "Yesterday" },
      { id: "ms-702", fromId: "me", text: "James Whitfield from EEE '16 — open to work and strong in Power BI. Want his CV from the CV bank?", at: "16:02", day: "Yesterday" },
      { id: "ms-703", fromId: "m-014", text: "Please. Send it through the CV bank request so HR can log it properly.", at: "16:03", day: "Yesterday", read: true },
    ],
  },
];

export const conversationById = (id: string) => conversations.find((c) => c.id === id);

/* ---------------- Group chats (WhatsApp-style) ---------------- */

/* deterministic "shared photo" placeholders — compact inline SVG data URLs,
   so image messages / media rails work end-to-end without binary assets */
export const photoUrl = (seed: number): string => {
  const h1 = (seed * 47) % 360;
  const h2 = (seed * 89 + 130) % 360;
  const cx = 120 + ((seed * 137) % 380);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420" viewBox="0 0 640 420"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${h1} 52% 64%)"/><stop offset="1" stop-color="hsl(${h2} 46% 34%)"/></linearGradient></defs><rect width="640" height="420" fill="url(#g)"/><circle cx="${cx}" cy="104" r="44" fill="rgba(255,255,255,0.88)"/><path d="M0 420 L170 252 L296 356 L430 216 L640 420 Z" fill="rgba(22,30,42,0.55)"/><path d="M0 420 L118 328 L258 420 Z" fill="rgba(14,20,30,0.72)"/><rect y="364" width="640" height="56" fill="rgba(10,14,20,0.5)"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
};

export const groupChats: Conversation[] = [
  {
    id: "gp-01", type: "group", title: "Reunion 2026 Planning Crew", hue: 25, unread: 3, pinned: true,
    description: "The crew behind the Riverside reunion — venue, programme, comms and logistics.",
    topic: "Next: venue shortlist review · Friday 5 PM", inviteCode: "ruaa-reunion-26",
    memberIds: ["m-004", "m-006", "m-002", "m-013", "m-010"], adminIds: ["m-004", "m-006"],
    createdById: "m-004", createdAt: "4 Jun 2026",
    context: { label: "Group chat · 6 members including you" },
    messages: [
      { id: "gm-001", fromId: "m-004", text: "Priya Rahman created group “Reunion 2026 Planning Crew”", at: "—", day: "Yesterday", system: true },
      { id: "gm-002", fromId: "m-004", text: "Team — 12 weeks to the reunion. Master checklist attached; claim your lane by Friday.", at: "16:02", day: "Yesterday", pinned: true, reactions: [{ emoji: "👍", memberIds: ["m-006", "m-002"] }, { emoji: "🎉", memberIds: ["m-009"] }] },
      { id: "gm-003", fromId: "m-004", text: "Master checklist — reunion-2026 v3", at: "16:03", day: "Yesterday", kind: "file", file: { name: "reunion-2026-master-checklist.pdf", size: "184 KB" } },
      { id: "gm-004", fromId: "m-006", text: "Comms lane is mine — newsletter, banners, the lot. @Sofia Jensen can you sanity-check the registration page copy this week?", at: "09:14", day: "Today", mentions: ["m-009"] },
      { id: "gm-005", fromId: "m-009", text: "On it — will review tonight after the accessibility pass. 🔎", at: "09:31", day: "Today", read: true },
      { id: "gm-006", fromId: "m-002", text: "Badge QR generation is mine. Testing the offline fallback tonight from SF — expect noisy logs in #events-reunions.", at: "09:40", day: "Today", read: true, reactions: [{ emoji: "🚀", memberIds: ["m-004"] }] },
      { id: "gm-007", fromId: "m-013", text: "Catering question — buffet stations or plated? Plated reads formal, but stations move 400 people faster.", at: "11:20", day: "Today", threadReplies: [
        { id: "gm-007-r1", fromId: "m-004", text: "Stations. The 2019 buffet line cost us 25 minutes and a speech.", at: "11:26", day: "Today" },
        { id: "gm-007-r2", fromId: "m-009", text: "Agreed — and stations let people cluster by batch year naturally. I'll sketch the floor flow.", at: "11:33", day: "Today" },
        { id: "gm-007-r3", fromId: "m-013", text: "Great, then stations it is. I'll get two quotes by Sunday.", at: "11:41", day: "Today" },
      ], threadParticipants: ["m-004", "m-009", "m-013"] },
      { id: "gm-008", fromId: "m-010", text: "গ্যালারি সন্ধ্যার পোস্টারের খসড়া পাঠালাম — প্রিয়া দিদি, দেখে দিন।", at: "12:02", day: "Today" },
      { id: "gm-008p", fromId: "m-010", text: "Gallery evening poster — draft 2", at: "12:03", day: "Today", kind: "image", image: { url: photoUrl(11), caption: "Gallery evening poster — draft 2" }, reactions: [{ emoji: "🔥", memberIds: ["m-004"] }] },
      { id: "gm-009", fromId: "m-006", text: "Elena Vasquez added Nadia Chowdhury", at: "—", day: "Today", system: true },
      { id: "gm-010", fromId: "m-004", text: "Budget note — treasurer cleared the venue deposit. Details in the voice note.", at: "13:15", day: "Today", kind: "voice", seconds: 23, reactions: [{ emoji: "🙏", memberIds: ["m-006", "m-002"] }] },
    ],
  },
  {
    id: "gp-02", type: "group", title: "RUAA Board 2026–28", hue: 335, unread: 1, announcement: true,
    description: "Official board group — announcements only. Replies happen in committee rooms.",
    topic: "Board meeting minutes & circulars", inviteCode: "ruaa-board-26",
    memberIds: ["m-004", "m-005", "m-001", "m-003", "m-007"], adminIds: ["m-004", "m-005"],
    createdById: "m-004", createdAt: "12 Jan 2026",
    context: { label: "Announcement group · admins only post" },
    messages: [
      { id: "bm-001", fromId: "m-004", text: "Priya Rahman created group “RUAA Board 2026–28”", at: "—", day: "14 Jan", system: true },
      { id: "bm-002", fromId: "m-004", text: "Circular 04/2026 — board composition and committee chairs confirmed. Minutes of the first meeting attached.", at: "10:00", day: "9 Aug", pinned: true, reactions: [{ emoji: "✅", memberIds: ["m-001", "m-003", "m-005"] }] },
      { id: "bm-003", fromId: "m-004", text: "Board minutes #1 — 2026 term", at: "10:01", day: "9 Aug", kind: "file", file: { name: "board-minutes-2026-01.pdf", size: "96 KB" } },
      { id: "bm-004", fromId: "m-005", text: "Reminder: membership audit closes 10 Sep. Secretariat will chase expired cards via email + SMS.", at: "09:30", day: "Yesterday", starred: true },
      { id: "bm-005", fromId: "m-004", text: "Next board sitting: 18 Sep, 7 PM, RUAA boardroom + video for overseas members. Agenda follows Monday.", at: "08:05", day: "Today", reactions: [{ emoji: "👍", memberIds: ["m-001", "m-003"] }] },
    ],
  },
  {
    id: "gp-03", type: "group", title: "Design & Product Circle", hue: 260, unread: 0, muted: true,
    description: "Designers, PMs and product-minded alumni comparing craft notes.",
    topic: "Weekly crit — bring one screen, get three opinions", inviteCode: "ruaa-design",
    memberIds: ["m-001", "m-006", "m-013"], adminIds: ["m-001"],
    createdById: "m-001", createdAt: "2 Mar 2026",
    context: { label: "Group chat · 4 members including you" },
    messages: [
      { id: "dm-101", fromId: "m-001", text: "Amara Osei added you to “Design & Product Circle”", at: "—", day: "2 Mar", system: true },
      { id: "dm-102", fromId: "m-001", text: "House rule: one screen each, 5 minutes, no “make the logo bigger”.", at: "14:00", day: "2 Mar", reactions: [{ emoji: "😂", memberIds: ["m-006", "m-009"] }] },
      { id: "dm-103", fromId: "m-013", text: "Sharing the embedded dashboards onboarding flow — hardware folks judge UIs by error states, so I collected every failure screen first.", at: "15:20", day: "Yesterday", shared: { kind: "article", id: "c-102" }, threadReplies: [
        { id: "dm-103-r1", fromId: "m-009", text: "The error-state-first approach is *chef's kiss*. We do the same for civic tools.", at: "15:44", day: "Yesterday" },
      ], threadParticipants: ["m-009"], read: true },
      { id: "dm-104", fromId: "m-001", text: "Ratings on the internship badge proposal are in — summary thread Monday.", at: "10:11", day: "Today", read: true, reactions: [{ emoji: "👀", memberIds: ["m-006"] }] },
    ],
  },
  {
    id: "gp-04", type: "group", title: "Blood Drive — September", hue: 0, unread: 2,
    description: "Volunteers coordinating the September blood donation drive with the hospital.",
    topic: "Drive day: 21 Sep · Dhaka Medical campus", inviteCode: "ruaa-blood-sept",
    memberIds: ["m-007", "m-004", "m-008", "m-011"], adminIds: ["m-007"],
    createdById: "m-007", createdAt: "18 Aug 2026", groupId: "g-07",
    context: { label: "Website group · Blood Bank Responders", to: "/network/groups/g-07" },
    messages: [
      { id: "bd-01", fromId: "m-007", text: "Joy Adeyemi created group “Blood Drive — September”", at: "—", day: "18 Aug", system: true },
      { id: "bd-02", fromId: "m-007", text: "Volunteers, hospital confirmed 21 Sep. We need 4 people on registration desks and 2 floating marshals.", at: "09:00", day: "Yesterday", pinned: true, reactions: [{ emoji: "❤️", memberIds: ["m-004", "m-008"] }] },
      { id: "bd-03", fromId: "m-008", text: "Marshalling from Chattogram is tight — I'll drive up the night before. Put me for the afternoon shift.", at: "10:30", day: "Yesterday" },
      { id: "bd-04", fromId: "m-011", text: "I can do registration all day. Also — data question: last year's donor records in Excel or the platform?", at: "11:02", day: "Today", threadReplies: [
        { id: "bd-04-r1", fromId: "m-007", text: "Platform now — the 2025 spreadsheet was the last of its kind. I'll grant you the volunteer view.", at: "11:15", day: "Today" },
      ], threadParticipants: ["m-007"] },
      { id: "bd-05", fromId: "m-007", text: "Joy Adeyemi added James Whitfield", at: "—", day: "Today", system: true },
      { id: "bd-06", fromId: "m-004", text: "Sponsor banner mock attached to the drive event — feedback before print, please.", at: "12:40", day: "Today", shared: { kind: "event", id: "ev-6" } },
    ],
  },
  {
    id: "gp-05", type: "group", title: "Dhaka Chapter Core", hue: 150, unread: 0,
    description: "Dhaka chapter core team — monthly adda planning and chapter ops.",
    topic: "Autumn mixer prep · sponsors locked", inviteCode: "ruaa-dhk-core",
    memberIds: ["m-004", "m-001", "m-006", "m-014"], adminIds: ["m-004", "m-001"],
    createdById: "m-001", createdAt: "5 Feb 2026",
    context: { label: "Group chat · 5 members including you" },
    messages: [
      { id: "hk-01", fromId: "m-001", text: "Amara Osei created group “Dhaka Chapter Core”", at: "—", day: "5 Feb", system: true },
      { id: "hk-02", fromId: "m-001", text: "Sponsors for the autumn mixer are locked — two silver, one gold. Invoice trail lives in Finance.", at: "17:00", day: "Yesterday", read: true, reactions: [{ emoji: "👏", memberIds: ["m-014", "m-006"] }] },
      { id: "hk-03", fromId: "m-014", text: "আমি ভলান্টিয়ার রোস্টার আপডেট করেছি — ১২ জন কনফার্ম করেছে।", at: "17:31", day: "Yesterday", read: true },
      { id: "hk-04", fromId: "m-006", text: "Mixer run-of-show v2 posted on the event page — 6:30 doors, 7:00 welcome, adda from 8.", at: "09:05", day: "Today", read: true },
    ],
  },
  {
    id: "gp-06", type: "group", title: "CSE Alumni Circle", hue: 168, unread: 2,
    description: "Study notes, referral threads and a monthly systems-design talk for CSE graduates.",
    topic: "Referral thread live · SenzMicro firmware ×2", inviteCode: "ruaa-cse",
    memberIds: ["m-001", "m-013", "m-011"], adminIds: ["m-001"],
    createdById: "m-001", createdAt: "9 Mar 2024", groupId: "g-01",
    context: { label: "Website group · CSE Alumni Circle", to: "/network/groups/g-01" },
    messages: [
      { id: "cs-01", fromId: "m-001", text: "Amara Osei added you to the CSE Alumni Circle group", at: "—", day: "9 Mar", system: true },
      { id: "cs-02", fromId: "m-001", text: "Notes from yesterday's systems-design talk are up — thanks Rui for walking us through the idempotency patterns!", at: "15:20", day: "Yesterday", read: true, reactions: [{ emoji: "👏", memberIds: ["m-013"] }] },
      { id: "cs-03", fromId: "m-001", text: "Systems-design talk — whiteboard", at: "15:21", day: "Yesterday", kind: "image", image: { url: photoUrl(23), caption: "Systems-design talk — whiteboard" } },
      { id: "cs-04", fromId: "m-013", text: "Referral thread: SenzMicro is hiring 2 firmware engineers. DM me with your CV — batch 2012+ preferred.", at: "09:02", day: "Today", pinned: true },
      { id: "cs-05", fromId: "m-011", text: "Notes bundle for juniors — idempotency + retries", at: "09:40", day: "Today", kind: "file", file: { name: "cse-notes-bundle.pdf", size: "312 KB" } },
      { id: "cs-06", fromId: "m-013", text: "@Sofia Jensen the intern badge thread got 14 replies — worth pinning a summary?", at: "10:05", day: "Today", mentions: ["m-009"] },
    ],
  },
  {
    id: "gp-07", type: "group", title: "Photography Club", hue: 320, unread: 0,
    description: "Photo walks, print swaps and the reunion exhibition wall.",
    topic: "Reunion exhibition wall — prints due 30 Sep", inviteCode: "ruaa-photo",
    memberIds: ["m-010", "m-006", "m-002"], adminIds: ["m-010"],
    createdById: "m-010", createdAt: "22 Jan 2026", groupId: "g-06",
    context: { label: "Website group · Photography Club", to: "/network/groups/g-06" },
    messages: [
      { id: "ph-01", fromId: "m-010", text: "Nadia Chowdhury created group “Photography Club”", at: "—", day: "22 Jan", system: true },
      { id: "ph-02", fromId: "m-010", text: "Saturday's photo walk route — old town, starting at the Armenian church 6 AM. Golden hour is 6:10–6:40.", at: "18:30", day: "Yesterday", read: true },
      { id: "ph-03", fromId: "m-010", text: "Old town at dawn — route recce", at: "18:31", day: "Yesterday", kind: "image", image: { url: photoUrl(37), caption: "Old town at dawn — route recce" }, reactions: [{ emoji: "😍", memberIds: ["m-006", "m-009"] }] },
      { id: "ph-04", fromId: "m-006", text: "Elena Vasquez added you to the exhibition wall committee", at: "—", day: "Today", system: true },
      { id: "ph-05", fromId: "m-006", text: "Exhibition wall mockup — 12 frames up", at: "11:12", day: "Today", kind: "image", image: { url: photoUrl(52), caption: "Exhibition wall mockup — 12 frames up" }, threadReplies: [
        { id: "ph-05-r1", fromId: "m-010", text: "Loving the grid. Can we reserve two frames for batch 2016 polaroids?", at: "11:26", day: "Today" },
        { id: "ph-05-r2", fromId: "m-006", text: "Done — corner frames, warm light.", at: "11:31", day: "Today" },
      ], threadParticipants: ["m-010", "m-006"] },
    ],
  },
];

/* ---------------- Topic channels (Slack-style) ---------------- */

export const channels: Conversation[] = [
  {
    id: "ch-01", type: "channel", title: "announcements", hue: 210, unread: 2, joined: true,
    description: "One-way notices from the secretariat — events, deadlines, circulars.",
    topic: "Membership audit closes 10 Sep", category: "Official", visibility: "public",
    createdById: "m-004", createdAt: "12 Jan 2024", announcement: true,
    memberIds: ["m-004", "m-005", "m-001", "m-002", "m-003", "m-006", "m-007", "m-008", "m-010", "m-013", "m-014", "m-011"],
    context: { label: "Official channel · all members" },
    messages: [
      { id: "an-01", fromId: "m-004", text: "Circular 05/2026 — membership audit: expired cards must renew by 10 Sep to keep event access. Renewal link is on your membership card page.", at: "09:00", day: "Yesterday", pinned: true, reactions: [{ emoji: "👍", memberIds: ["m-001", "m-006", "m-013"] }] },
      { id: "an-02", fromId: "m-005", text: "Platform maintenance window moved to Saturday 02:00–04:00 (BDT). Messaging and payments go read-only during the window.", at: "15:40", day: "Yesterday" },
      { id: "an-03", fromId: "m-004", text: "Nominations for the 2027 election cycle open Monday. Eligibility rules and the timeline live under Governance → Elections.", at: "08:30", day: "Today", reactions: [{ emoji: "🗳️", memberIds: ["m-003", "m-014"] }] },
    ],
  },
  {
    id: "ch-02", type: "channel", title: "general", hue: 190, unread: 0, joined: true,
    description: "The commons. Say hi, ask anything, find people.",
    topic: "Introduce yourself before you ask — it works better", category: "Community", visibility: "public",
    createdById: "m-005", createdAt: "12 Jan 2024",
    memberIds: ["m-005", "m-001", "m-002", "m-003", "m-004", "m-006", "m-007", "m-009", "m-010", "m-011", "m-013", "m-014", "m-015"],
    context: { label: "Channel · 13 members + you" },
    messages: [
      { id: "ge-01", fromId: "m-015", text: "Vikram Rao joined #general", at: "—", day: "Yesterday", system: true },
      { id: "ge-02", fromId: "m-015", text: "Hello from Metro Retail's analytics team! EEE '13 — I owe this community a coffee for the SQL interview tips in 2019.", at: "10:02", day: "Yesterday", reactions: [{ emoji: "👋", memberIds: ["m-001", "m-005", "m-006", "m-009"] }, { emoji: "☕", memberIds: ["m-003"] }] },
      { id: "ge-03", fromId: "m-003", text: "Welcome Vikram! Support desk says hi — if your membership card QR misbehaves, that's my team's queue.", at: "10:20", day: "Yesterday", read: true },
      { id: "ge-04", fromId: "m-002", text: "Reminder that the platform changelog is public — this week: saved searches on the jobs board and webmail keyboard shortcuts.", at: "16:55", day: "Yesterday", read: true, reactions: [{ emoji: "🔥", memberIds: ["m-009", "m-015"] }] },
      { id: "ge-05", fromId: "m-010", text: "নতুন সদস্যরা — পরিচিতি চ্যানেলে নিজের সম্পর্কে দুই লাইন লিখুন, আমরা সবাই পড়ি।", at: "11:12", day: "Today", read: true },
    ],
  },
  {
    id: "ch-03", type: "channel", title: "jobs-bangladesh", hue: 130, unread: 1, joined: true,
    description: "Roles based in Bangladesh — engineering, design, ops and everything between.",
    topic: "Senior PE (payments) closing 12 Sep", category: "Careers", visibility: "public",
    createdById: "m-001", createdAt: "3 Feb 2024",
    memberIds: ["m-001", "m-002", "m-004", "m-011", "m-013", "m-014", "m-015"],
    context: { label: "Channel · 7 members + you" },
    messages: [
      { id: "jb-01", fromId: "m-001", text: "Delta Systems is hiring a Senior Platform Engineer for payments — internal referrals carry weight. Posting attached.", at: "09:12", day: "Yesterday", kind: "job-card", jobId: "j-01", pinned: true, reactions: [{ emoji: "💼", memberIds: ["m-011", "m-014"] }, { emoji: "👀", memberIds: ["m-015"] }] },
      { id: "jb-02", fromId: "m-014", text: "Orbit Logistics has two ops roles opening next week — I'll post here before they hit the boards.", at: "11:40", day: "Yesterday", read: true },
      { id: "jb-03", fromId: "m-011", text: "Is the payments role hybrid or full-time on-site? Asking for a friend who is me.", at: "09:02", day: "Today", threadReplies: [
        { id: "jb-03-r1", fromId: "m-001", text: "Hybrid — 2 days remote after probation. Interview loop is systems design + a pairing session.", at: "09:20", day: "Today" },
        { id: "jb-03-r2", fromId: "m-011", text: "Perfect. CV bank request going in today.", at: "09:24", day: "Today" },
      ], threadParticipants: ["m-001", "m-011"] },
      { id: "jb-04", fromId: "m-014", text: "@Sofia Jensen — the CV bank draft James sent is with HR. If you have one more EEE referral, today's the day.", at: "12:31", day: "Today", mentions: ["m-009"] },
    ],
  },
  {
    id: "ch-04", type: "channel", title: "introductions", hue: 45, unread: 0, joined: true,
    description: "New members introduce themselves — welcome them, don't sell to them.",
    topic: "Give more than you take", category: "Community", visibility: "public",
    createdById: "m-006", createdAt: "12 Jan 2024",
    memberIds: ["m-006", "m-003", "m-005", "m-001", "m-010", "m-014"],
    context: { label: "Channel · 6 members + you" },
    messages: [
      { id: "in-01", fromId: "m-012", text: "Grace O'Donnell joined #introductions", at: "—", day: "Yesterday", system: true },
      { id: "in-02", fromId: "m-012", text: "Civil engineer, Sydney, CE '09 — bridges and site safety. Just migrated my membership over; will be at the harbour run if anyone's visiting.", at: "09:45", day: "Yesterday", reactions: [{ emoji: "👋", memberIds: ["m-006", "m-003", "m-005", "m-009"] }, { emoji: "🌉", memberIds: ["m-001"] }] },
      { id: "in-03", fromId: "m-005", text: "Welcome Grace! The harbour run crew is in the Dhaka Chapter Runners group — cross-join from the directory.", at: "10:02", day: "Yesterday", read: true },
    ],
  },
  {
    id: "ch-05", type: "channel", title: "events-reunions", hue: 305, unread: 4, joined: true,
    description: "Event logistics, reunions, meetups — dates, venues, volunteers.",
    topic: "Reunion town hall: 14 Sep · 7 PM", category: "Events", visibility: "public",
    createdById: "m-006", createdAt: "20 Jan 2024",
    memberIds: ["m-006", "m-004", "m-002", "m-010", "m-013"],
    context: { label: "Channel · 5 members + you" },
    messages: [
      { id: "ev-101", fromId: "m-006", text: "Town-hall agenda for the reunion is locked — venue renderings, budget, and the scholarship gala tie-in. Event page has the full agenda.", at: "10:00", day: "Yesterday", shared: { kind: "event", id: "ev-1" }, pinned: true, reactions: [{ emoji: "📅", memberIds: ["m-004", "m-002"] }] },
      { id: "ev-102", fromId: "m-002", text: "Badge QR test results are in — 96% scan rate at 1.2s median. The 4% failures were all glare on lamination; switching to matte sleeves.", at: "23:15", day: "Yesterday", threadReplies: [
        { id: "ev-102-r1", fromId: "m-006", text: "Matte sleeves approved — ordering 450 today.", at: "08:02", day: "Today" },
      ], threadParticipants: ["m-006"] },
      { id: "ev-103", fromId: "m-004", text: "Volunteers get free registration — spread the word in your circles. Signup form is on the event page.", at: "08:30", day: "Today", reactions: [{ emoji: "🙌", memberIds: ["m-010", "m-013"] }] },
      { id: "ev-104", fromId: "m-010", text: "প্রিন্ট অ্যান্ড প্লিনথ গ্যালারি সন্ধ্যা রিইউনিয়নের সাথে যুক্ত হচ্ছে — কিউরেটর কথা বলেছেন।", at: "10:40", day: "Today" },
      { id: "ev-105", fromId: "m-013", text: "A/V quote v2 arrived — 15% under budget. Same crew did our Shenzhen meetup, they're solid.", at: "11:55", day: "Today", reactions: [{ emoji: "👍", memberIds: ["m-006"] }] },
    ],
  },
  {
    id: "ch-06", type: "channel", title: "mentors-corner", hue: 275, unread: 1, joined: true,
    description: "Mentors answer career questions — mentees ask in the open so everyone learns.",
    topic: "Mentor matching wave 3 — open", category: "Mentorship", visibility: "public",
    createdById: "m-001", createdAt: "8 Mar 2024",
    memberIds: ["m-001", "m-004", "m-008", "m-011", "m-015"],
    context: { label: "Channel · 5 members + you" },
    messages: [
      { id: "mc-01", fromId: "m-011", text: "First real interview loop next week (data analyst). How do I talk about a 6-month gap after graduation honestly?", at: "14:10", day: "Yesterday", reactions: [{ emoji: "💪", memberIds: ["m-001", "m-004"] }] },
      { id: "mc-02", fromId: "m-001", text: "Lead with what the gap built, not what it cost. You spent it on Power BI projects — say that sentence first, then the dates stop mattering.", at: "14:38", day: "Yesterday", read: true, starred: true, threadReplies: [
        { id: "mc-02-r1", fromId: "m-011", text: "Stealing that framing. Thank you!", at: "15:01", day: "Yesterday" },
        { id: "mc-02-r2", fromId: "m-015", text: "Also works for career switchers — I used a version of it for the analytics move.", at: "15:20", day: "Yesterday" },
      ], threadParticipants: ["m-011", "m-015"] },
      { id: "mc-03", fromId: "m-004", text: "Mentor matching wave 3 is open — 9 mentors, 21 mentee slots. Signups under Mentorship → My mentorship.", at: "09:00", day: "Today", mentions: [] },
    ],
  },
  {
    id: "ch-07", type: "channel", title: "random", hue: 55, unread: 0, joined: true, muted: true,
    description: "Memes, tea, and the annual argument about whether Chattogram counts as “upcountry”.",
    topic: "bridge pics or it didn't happen", category: "Interests", visibility: "public",
    createdById: "m-002", createdAt: "12 Jan 2024",
    memberIds: ["m-002", "m-003", "m-005", "m-008", "m-010", "m-013", "m-015"],
    context: { label: "Channel · 7 members + you" },
    messages: [
      { id: "ra-01", fromId: "m-008", text: "Unpopular opinion: the Dhaka adda should rotate to Chattogram once a year. We have the sea AND better bhuna.", at: "19:20", day: "Yesterday", reactions: [{ emoji: "😂", memberIds: ["m-002", "m-005", "m-010"] }, { emoji: "🤝", memberIds: ["m-013"] }] },
      { id: "ra-02", fromId: "m-010", text: "সমুদ্রের পাশে আড্ডা — এতে বিরোধ কী? রাজি আছি।", at: "19:35", day: "Yesterday", read: true },
      { id: "ra-03", fromId: "m-002", text: "Motion seconded. Someone tell the events channel before it becomes a *whole thing* again.", at: "19:41", day: "Yesterday", read: true, reactions: [{ emoji: "🎉", memberIds: ["m-008", "m-010"] }] },
    ],
  },
  {
    id: "ch-08", type: "channel", title: "jobs-global", hue: 120, unread: 0, joined: false,
    description: "Roles outside Bangladesh — visa sponsorship flagged in each post.",
    topic: "Remote-first listings doubled this quarter", category: "Careers", visibility: "public",
    createdById: "m-013", createdAt: "15 May 2024",
    memberIds: ["m-013", "m-001", "m-002", "m-015"],
    context: { label: "Channel · 4 members" },
    messages: [
      { id: "jg-01", fromId: "m-013", text: "SenzMicro has 2 firmware roles open in Shenzhen — relocation package includes housing for year one.", at: "10:00", day: "Yesterday", reactions: [{ emoji: "🌍", memberIds: ["m-002"] }] },
      { id: "jg-02", fromId: "m-002", text: "A North-America-friendly reminder: referral bonuses at most SF shops vest after the hire's 90 days, so refer your best, not your fastest.", at: "18:30", day: "Yesterday" },
    ],
  },
  {
    id: "ch-09", type: "channel", title: "class-2015", hue: 95, unread: 0, joined: false,
    description: "CSE & friends, class of 2015 — the group that still quotes second-year exams.",
    topic: "Decennial meet-up: booking the old common room", category: "Class years", visibility: "public",
    createdById: "m-009", createdAt: "4 Jun 2025",
    memberIds: ["m-009", "m-001", "m-011"],
    context: { label: "Channel · 3 members" },
    messages: [
      { id: "cl-01", fromId: "m-009", text: "Ten years since thesis defense — anyone else feel personally attacked by that number?", at: "09:30", day: "Yesterday", reactions: [{ emoji: "🎓", memberIds: ["m-001"] }] },
      { id: "cl-02", fromId: "m-001", text: "Attacked and delighted. The common room is bookable through the campus office — I'll email them this week.", at: "10:15", day: "Yesterday" },
    ],
  },
  {
    id: "ch-10", type: "channel", title: "tech-talk", hue: 205, unread: 0, joined: false,
    description: "Deep dives, war stories and links worth your 20 minutes.",
    topic: "This month: local-first sync engines", category: "Interests", visibility: "public",
    createdById: "m-002", createdAt: "12 Jan 2024",
    memberIds: ["m-002", "m-001", "m-013", "m-015"],
    context: { label: "Channel · 4 members" },
    messages: [
      { id: "tt-01", fromId: "m-002", text: "Local-first sync engines — CRDTs finally shipping in production apps. Our events queue quietly moved to one; conflict tickets down 80%.", at: "11:05", day: "Yesterday", reactions: [{ emoji: "🤓", memberIds: ["m-013"] }] },
      { id: "tt-02", fromId: "m-013", text: "We evaluated three for the sensor fleet. Picking one is less about math and more about merge UX for humans.", at: "12:00", day: "Yesterday" },
    ],
  },
  {
    id: "ch-11", type: "channel", title: "buy-sell-dhaka", hue: 30, unread: 0, joined: false,
    description: "Member-to-member marketplace for Dhaka — furniture, gear, bikes, books.",
    topic: "No dealer listings, members only", category: "Marketplace", visibility: "public",
    createdById: "m-014", createdAt: "22 Jul 2024",
    memberIds: ["m-014", "m-004", "m-010"],
    context: { label: "Channel · 3 members" },
    messages: [
      { id: "bs-01", fromId: "m-014", text: "Selling: 6-month-old ergonomic chair (grey), Gulshan pickup. ৳12,000 — links in the shop module now.", at: "13:00", day: "Yesterday", shared: { kind: "product", id: "p-01" }, reactions: [{ emoji: "🔥", memberIds: ["m-010"] }] },
    ],
  },
  {
    id: "ch-12", type: "channel", title: "blood-donors", hue: 355, unread: 0, joined: false,
    description: "Emergency donor matching — post group, city, and urgency in one line.",
    topic: "O− and AB− always scarce — spread awareness", category: "Causes", visibility: "public",
    createdById: "m-007", createdAt: "30 Jan 2024",
    memberIds: ["m-007", "m-004", "m-008", "m-001"],
    context: { label: "Channel · 4 members" },
    messages: [
      { id: "bl-01", fromId: "m-007", text: "Reminder format: blood group + hospital + city + contact. The blood bank module now pings eligible donors within 5km automatically.", at: "08:00", day: "Yesterday", pinned: true, reactions: [{ emoji: "❤️", memberIds: ["m-001", "m-004"] }] },
    ],
  },
];

/** every conversation seed — DMs, groups and channels, in one list */
export const conversationSeeds: Conversation[] = [...conversations, ...groupChats, ...channels];

export const channelById = (id: string) => channels.find((c) => c.id === id);

/* ---------------- Connections (LinkedIn degrees) ---------------- */

/** Accepted connections across the member graph (both directions count). */
export const connections: Connection[] = [
  { id: "cn-01", aId: "m-009", bId: "m-001", status: "accepted", since: "Mar 2024", note: "Met at the winter product meetup" },
  { id: "cn-02", aId: "m-009", bId: "m-004", status: "accepted", since: "Jun 2024" },
  { id: "cn-03", aId: "m-009", bId: "m-005", status: "accepted", since: "Jan 2025" },
  { id: "cn-04", aId: "m-009", bId: "m-013", status: "accepted", since: "Aug 2025", note: "Design × firmware collab" },
  { id: "cn-05", aId: "m-001", bId: "m-004", status: "accepted", since: "2019" },
  { id: "cn-06", aId: "m-001", bId: "m-008", status: "accepted", since: "2022" },
  { id: "cn-07", aId: "m-004", bId: "m-006", status: "accepted", since: "2023" },
  { id: "cn-08", aId: "m-005", bId: "m-010", status: "accepted", since: "2024" },
  { id: "cn-09", aId: "m-005", bId: "m-014", status: "accepted", since: "2025" },
  { id: "cn-10", aId: "m-013", bId: "m-011", status: "accepted", since: "2026" },
  { id: "cn-11", aId: "m-001", bId: "m-002", status: "accepted", since: "2024" },
  { id: "cn-12", aId: "m-008", bId: "m-014", status: "accepted", since: "2025" },
];

/** Pending invitations — incoming ones are shown to the signed-in member (m-009). */
export const invitations: ConnectionInvitation[] = [
  { id: "in-01", fromId: "m-006", toId: "m-009", note: "We keep bumping into each other at chapter events — let's connect properly!", sentAt: "2 d ago", status: "pending" },
  { id: "in-02", fromId: "m-011", toId: "m-009", note: "Would love your feedback on my portfolio before the Northbridge interview.", sentAt: "5 d ago", status: "pending" },
  { id: "in-03", fromId: "m-009", toId: "m-010", note: "Loved the printmaking exhibition — let's stay in touch.", sentAt: "1 w ago", status: "pending" },
];

/* ---------------- Contact book (syncs with connections & QR shares) ---------------- */

export const contactBook: ContactBookEntry[] = [
  { id: "cb-01", memberId: "m-001", name: "Amara Osei", headline: "CTO at Delta Systems · CSE '05", org: "Delta Systems", email: "amara.osei@ruaa.example", phone: "+880 1711-000001", city: "Dhaka", source: "connection", tags: ["CSE", "Mentor", "Dhaka"], favorite: true, addedAt: "Mar 2024" },
  { id: "cb-02", memberId: "m-004", name: "Priya Rahman", headline: "General Secretary, RUAA · EEE '98", org: "Rahman Energy", email: "priya@ruaa.example", phone: "+880 1711-000004", city: "Dhaka", source: "connection", tags: ["EEE", "Governance", "Dhaka"], favorite: true, addedAt: "Jun 2024" },
  { id: "cb-03", memberId: "m-005", name: "Marcus Webb", headline: "Principal Engineer at Webb & Partners", org: "Webb & Partners", email: "marcus@ruaa.example", phone: "+880 1711-000005", city: "Dhaka", source: "connection", tags: ["Civil", "Site admin"], favorite: false, addedAt: "Jan 2025" },
  { id: "cb-04", memberId: "m-013", name: "Rui Zhang", headline: "Lead Embedded Engineer at SenzMicro", org: "SenzMicro", email: "rui.zhang@ruaa.example", phone: "+86 138-0000013", city: "Shenzhen", source: "connection", tags: ["EEE", "Collaborator"], favorite: false, addedAt: "Aug 2025" },
  { id: "cb-05", memberId: "m-012", name: "Grace O'Donnell", headline: "Senior Civil Engineer at Harbourline", org: "Harbourline Constructions", email: "grace@ruaa.example", phone: "+61 400-000012", city: "Sydney", source: "card-qr", tags: ["CE", "Sydney", "Scanned at mixer"], favorite: false, addedAt: "28 Jun 2026" },
  { id: "cb-06", name: "Nusrat Jahan", headline: "Operations Head at Silverline Catering", org: "Silverline Catering", email: "book@silverline.example", phone: "+880 2-9612345", city: "Dhaka", source: "manual", tags: ["Vendor", "Events"], favorite: false, addedAt: "Jul 2026" },
];

/* ---------------- Rewards: levels, achievements, redeem ---------------- */

export const rewardLevels: RewardLevel[] = [
  { key: "bronze", label: "Bronze", min: 0, color: "#b0793a", perks: "Directory badge + newsletter" },
  { key: "silver", label: "Silver", min: 400, color: "#8a94a6", perks: "+ Event priority booking" },
  { key: "gold", label: "Gold", min: 1000, color: "#c99414", perks: "+ Shop discount 10% · CV boost" },
  { key: "platinum", label: "Platinum", min: 2000, color: "#3fa7bf", perks: "+ Committee eligibility · VIP seating" },
  { key: "founders", label: "Founder's Circle", min: 3000, color: "#7c5cd6", perks: "+ Lifetime name on the donor wall" },
];

export const achievements: AchievementDef[] = [
  { id: "ac-01", title: "Face to a Name", description: "Upload a profile photo", category: "Profile", icon: "Camera", rule: "profile.photo", goal: 1, points: 25, hue: 205 },
  { id: "ac-02", title: "All Grown Up", description: "Reach 85% profile completeness", category: "Profile", icon: "BadgeCheck", rule: "profile.complete", goal: 85, points: 100, hue: 168 },
  { id: "ac-03", title: "First Handshake", description: "Make your first connection", category: "Network", icon: "UserPlus", rule: "network.connections", goal: 1, points: 15, hue: 210 },
  { id: "ac-04", title: "Well Connected", description: "Reach 10 connections", category: "Network", icon: "Network", rule: "network.connections", goal: 10, points: 60, hue: 190 },
  { id: "ac-05", title: "The Connector", description: "Have 5 invitations you sent get accepted", category: "Network", icon: "Link2", rule: "network.invites", goal: 5, points: 80, hue: 240 },
  { id: "ac-06", title: "Voice of the Community", description: "Publish 5 posts or comments", category: "Community", icon: "MessageCircle", rule: "community.posts", goal: 5, points: 40, hue: 320 },
  { id: "ac-07", title: "Seen You Around", description: "Attend 3 association events", category: "Community", icon: "CalendarCheck", rule: "community.events", goal: 3, points: 75, hue: 25 },
  { id: "ac-08", title: "Roll Up a Sleeve", description: "Donate blood through the Blood Bank", category: "Contribution", icon: "Droplet", rule: "contribution.blood", goal: 1, points: 50, hue: 355 },
  { id: "ac-09", title: "Lifesaver ×3", description: "Donate blood 3 times", category: "Contribution", icon: "HeartPulse", rule: "contribution.blood", goal: 3, points: 150, hue: 12 },
  { id: "ac-10", title: "Open Door", description: "Back a fundraising cause", category: "Contribution", icon: "HandCoins", rule: "contribution.donation", goal: 1, points: 45, hue: 52 },
  { id: "ac-11", title: "Mentor Moment", description: "Complete a mentorship session", category: "Contribution", icon: "Handshake", rule: "contribution.mentorship", goal: 1, points: 50, hue: 95 },
  { id: "ac-12", title: "Back in the Game", description: "Apply to a job through the board", category: "Career", icon: "Send", rule: "career.applications", goal: 1, points: 20, hue: 150 },
  { id: "ac-13", title: "Serial Candidate", description: "Track 3 applications", category: "Career", icon: "FileCheck", rule: "career.applications", goal: 3, points: 55, hue: 285 },
  { id: "ac-14", title: "Point Collector", description: "Earn 500 standing points", category: "Profile", icon: "Star", rule: "contribution.points", goal: 500, points: 0, hue: 45 },
];

export const rewardItems: RewardItem[] = [
  { id: "rw-01", name: "Mixer ticket — Dhaka autumn", cost: 300, kind: "ticket", description: "Redeem 300 points for a Standard mixer ticket (a 700 BDT value).", stock: 20, hue: 25 },
  { id: "rw-02", name: "RUAA crest tote bag", cost: 450, kind: "merch", description: "Canvas tote with the woven crest. Pickup at the chapter hall or AGM.", stock: 8, hue: 168 },
  { id: "rw-03", name: "10% shop voucher", cost: 200, kind: "voucher", description: "One-time 10% voucher for the association shop, valid 90 days.", stock: "unlimited", hue: 210 },
  { id: "rw-04", name: "Donate 250 BDT to the scholarship fund", cost: 250, kind: "donation", description: "Convert points into a scholarship-fund contribution in your name.", stock: "unlimited", hue: 12 },
  { id: "rw-05", name: "Priority job-alert slot", cost: 150, kind: "perk", description: "Instant-frequency alert matching for 90 days (usually weekly for Silver).", stock: "unlimited", hue: 285 },
  { id: "rw-06", name: "AGM reserved seating", cost: 600, kind: "perk", description: "Reserved front seating at the 2027 AGM + printed programme with your name.", stock: 6, hue: 45 },
];

/* ---------------- Invoices & payment methods ---------------- */

export const invoices: Invoice[] = [
  { id: "iv-01", number: "RUAA-2026-0341", memberId: "m-009", issued: "1 Sep 2026", due: "14 Sep 2026", lines: [{ label: "Annual membership — FY2026/27", qty: 1, unit: 2500 }], taxRate: 0, status: "sent", purpose: "Membership renewal", kind: "membership" },
  { id: "iv-02", number: "RUAA-2026-0289", memberId: "m-009", issued: "11 Jun 2026", due: "25 Jun 2026", lines: [{ label: "Mid-year mixer — Standard ticket", qty: 1, unit: 700 }, { label: "Mid-year mixer — guest", qty: 1, unit: 700 }], taxRate: 0, status: "paid", purpose: "Event tickets", kind: "event-ticket", method: "bKash", txnId: "t-2041" },
  { id: "iv-03", number: "RUAA-2026-0312", memberId: "m-009", issued: "20 Jul 2026", due: "3 Aug 2026", lines: [{ label: "Scholarship fund — silver donor", qty: 1, unit: 2000 }], taxRate: 0, status: "overdue", purpose: "Fundraising pledge", kind: "donation" },
];

export const paymentMethods: PaymentMethod[] = [
  { id: "pm-01", kind: "bKash", label: "bKash •••• 4417", detail: "Sofia Jensen · +880 1711-000009", isDefault: true },
  { id: "pm-02", kind: "Card", label: "Visa •••• 3021", detail: "Expires 04/28 · Northbridge Digital billed", isDefault: false },
];

/* ---------------- Job alerts ---------------- */

export const jobAlerts: JobAlert[] = [
  { id: "ja-01", memberId: "m-009", name: "Design roles (remote-friendly)", keywords: ["design", "figma", "product"], frequency: "instant", channels: ["in-app", "email"], active: true, created: "12 May 2026", lastMatch: "24 Aug 2026" },
  { id: "ja-02", memberId: "m-009", name: "Dhaka civic-tech openings", keywords: ["civic", "research"], frequency: "weekly", channels: ["in-app"], active: true, created: "30 Jun 2026" },
];

/* ---------------- Notification preferences ---------------- */

export const defaultNotifPrefs: NotificationPrefMap = {
  mentions:      { "in-app": true, push: true,  sms: false, email: true,  whatsapp: false },
  messages:      { "in-app": true, push: true,  sms: false, email: false, whatsapp: true },
  connections:   { "in-app": true, push: true,  sms: false, email: true,  whatsapp: false },
  jobs:          { "in-app": true, push: false, sms: false, email: true,  whatsapp: false },
  events:        { "in-app": true, push: true,  sms: true,  email: true,  whatsapp: false },
  groups:        { "in-app": true, push: false, sms: false, email: false, whatsapp: false },
  governance:    { "in-app": true, push: false, sms: true,  email: true,  whatsapp: false },
  payments:      { "in-app": true, push: true,  sms: true,  email: true,  whatsapp: true },
  rewards:       { "in-app": true, push: false, sms: false, email: false, whatsapp: false },
  digest:        { "in-app": false, push: false, sms: false, email: true,  whatsapp: false },
};

/* ---------------- Webmail ---------------- */

export const webmail: WebmailMessage[] = [
  { id: "wm-01", threadId: "th-1", from: { name: "RUAA Secretariat", email: "office@ruaa.example" }, to: [{ name: "Sofia Jensen", email: "sofia@ruaa.example" }], subject: "Your renewal invoice RUAA-2026-0341", body: "Dear Sofia,\n\nYour FY2026/27 annual membership invoice is attached — BDT 2,500, due 14 Sep 2026. You can settle it from Payments & invoices in the member portal.\n\nThank you for staying with the association.\n\n— RUAA Secretariat", date: "1 Sep 2026, 09:12", read: false, starred: false, folder: "inbox", attachments: [{ name: "RUAA-2026-0341.pdf", size: "88 KB" }] },
  { id: "wm-02", threadId: "th-2", from: { name: "Priya Rahman", email: "priya@ruaa.example" }, to: [{ name: "Sofia Jensen", email: "sofia@ruaa.example" }], subject: "Mixer lightning talk — 7 minutes, want it?", body: "Sofia —\n\nThe Dhaka autumn mixer needs one more lightning talk. Your accessibility work at Northbridge would land perfectly with students and returning members. 7 minutes, no slides needed.\n\nCan you confirm by Friday?\n\nPriya\nGeneral Secretary, RUAA", date: "31 Aug 2026, 16:40", read: true, starred: true, folder: "inbox" },
  { id: "wm-03", threadId: "th-3", from: { name: "Scholarship Fund Volunteers", email: "fund@ruaa.example" }, to: [{ name: "Sofia Jensen", email: "sofia@ruaa.example" }], subject: "Pledge reminder — RUAA-2026-0312 (overdue)", body: "Gentle reminder: your silver-donor pledge of BDT 2,000 (invoice RUAA-2026-0312) is now overdue. If you'd like to convert it into points instead, reply CANCEL-PLEDGE.\n\n— Scholarship Fund Volunteers", date: "4 Aug 2026, 08:00", read: true, starred: false, folder: "inbox" },
  { id: "wm-04", threadId: "th-4", from: { name: "Nadia Chowdhury", email: "nadia@ruaa.example" }, to: [{ name: "Sofia Jensen", email: "sofia@ruaa.example" }], subject: "প্রিন্টমেকিং ওয়ার্কশপ — আপনার সিলেকশন কনফার্ম?", body: "সোফিয়া আপু,\n\nপ্রিন্টমেকিং ওয়ার্কশপের জন্য আপনার তিনটি প্রিন্ট সিলেক্ট করা হয়েছে। রিইউনিয়ন ওয়ালের জন্য ফ্রেমিং কনফার্ম করতে চাইলে রিপ্লাই দিন।\n\nনাদিয়া", date: "29 Aug 2026, 21:05", read: false, starred: false, folder: "inbox" },
  { id: "wm-05", threadId: "th-5", from: { name: "Riverside University", email: "alumni@riverside.example" }, to: [{ name: "Sofia Jensen", email: "sofia@ruaa.example" }], subject: "Campus newsletter — September edition", body: "The September campus letter is out: new research centre openings, two RUAA members on the faculty honour roll, and reunion 2027 planning updates.", date: "28 Aug 2026, 07:30", read: true, starred: false, folder: "inbox" },
  { id: "wm-06", threadId: "th-6", from: { name: "Sofia Jensen", email: "sofia@ruaa.example" }, to: [{ name: "Priya Rahman", email: "priya@ruaa.example" }], subject: "Re: Mixer lightning talk — 7 minutes, want it?", body: "Yes — confirmed. I'll demo two accessibility teardowns, live. Booking the 7-minute slot!\n\nS.", date: "31 Aug 2026, 17:02", read: true, starred: false, folder: "sent" },
];

/* ---------------- Public website: causes, partners, stats ---------------- */

export const causes: Cause[] = [
  { id: "ca-01", title: "Scholarship fund — 2027 intake", goal: 600000, raised: 412500, donors: 214, deadline: "31 Dec 2026", description: "Full tuition support for 12 deserving final-year students. 68% funded — every 50,000 BDT unlocks one more seat.", hue: 12, category: "Education" },
  { id: "ca-02", title: "Blood bank cold-chain upgrade", goal: 150000, raised: 96000, donors: 87, deadline: "30 Nov 2026", description: "A dedicated refrigerator and transport boxes so the donor circle can safely store whole blood between drives.", hue: 355, category: "Health" },
  { id: "ca-03", title: "Reunion 2027 — legacy archive digitisation", goal: 250000, raised: 41000, donors: 23, deadline: "31 Mar 2027", description: "Scan and index forty years of batch photos, yearbooks and event records into the member archive.", hue: 210, category: "Heritage" },
];

export const partners: PartnerItem[] = [
  { id: "pt-01", name: "Delta Systems", tier: "Corporate", since: "2022", hue: 168 },
  { id: "pt-02", name: "Rahman Energy", tier: "Corporate", since: "2022", hue: 12 },
  { id: "pt-03", name: "Northbridge Digital", tier: "Professional", since: "2023", hue: 52 },
  { id: "pt-04", name: "Silva Marine Works", tier: "Professional", since: "2021", hue: 95 },
  { id: "pt-05", name: "Orbit Logistics", tier: "Professional", since: "2024", hue: 150 },
  { id: "pt-06", name: "SenzMicro", tier: "Professional", since: "2023", hue: 190 },
  { id: "pt-07", name: "Harbourline Constructions", tier: "Professional", since: "2025", hue: 265 },
  { id: "pt-08", name: "Riverside University", tier: "Founding", since: "1996", hue: 220 },
];

export const publicStats: SiteStat[] = [
  { label: "Students", value: "18,240", hint: "currently enrolled" },
  { label: "Alumni", value: "12,840", hint: "across 64 districts" },
  { label: "Registered", value: "9,112", hint: "on the platform" },
  { label: "Members", value: "5,860", hint: "active membership" },
];

/* ---------------- Member-owned documents (profile Documents tab) ---------------- */

export const memberDocuments: DocumentItem[] = [
  { id: "md-1", name: "CV — Amara Osei (2026).pdf", kind: "PDF", category: "Career", size: "310 KB", updated: "12 Aug 2026", access: "Members only", masked: false, downloads: 42, hue: 168, ownerId: "m-001", origin: "member" },
  { id: "md-2", name: "Keynote — Cloud resilience (Bangla).pptx.pdf", kind: "PDF", category: "Talks", size: "2.4 MB", updated: "3 Jul 2026", access: "Public", masked: false, downloads: 610, hue: 168, ownerId: "m-001", origin: "member" },
  { id: "md-3", name: "Renewable policy brief — Priya Rahman.pdf", kind: "PDF", category: "Publications", size: "880 KB", updated: "18 May 2026", access: "Public", masked: false, downloads: 1187, hue: 12, ownerId: "m-004", origin: "member" },
  { id: "md-4", name: "AGM 2026 slide deck.pdf", kind: "PDF", category: "Governance", size: "4.1 MB", updated: "24 Apr 2026", access: "Members only", masked: false, downloads: 903, hue: 12, ownerId: "m-004", origin: "association" },
  { id: "md-5", name: "Design portfolio — Marcus Webb.pdf", kind: "PDF", category: "Career", size: "6.7 MB", updated: "2 Sep 2026", access: "Members only", masked: false, downloads: 156, hue: 205, ownerId: "m-009", origin: "member" },
  { id: "md-6", name: "Alumni mentor handbook.pdf", kind: "PDF", category: "Guides", size: "540 KB", updated: "11 Feb 2026", access: "Public", masked: false, downloads: 2304, hue: 52, ownerId: "m-007", origin: "member" },
  { id: "md-7", name: "Blood drive SOP 2026.pdf", kind: "PDF", category: "Health", size: "210 KB", updated: "6 Jun 2026", access: "Members only", masked: false, downloads: 88, hue: 355, ownerId: "m-005", origin: "association" },
];

/* ---------------- Articles (LinkedIn-style publishing) ---------------- */

export const articles: Article[] = [
  {
    id: "ar-01", authorId: "m-001", title: "What 15 years of alumni mentoring taught me about systems careers",
    excerpt: "Six honest lessons from 120+ mentoring sessions — from résumé myths to the interview question nobody prepares for.",
    coverUrl: undefined, tags: ["Mentorship", "Careers", "CSE"], status: "published", publishedAt: "28 Aug 2026", readMinutes: 7, likes: 186, liked: false, topic: "Career mentorship", featured: true,
    comments: [
      { id: "ac-1", authorId: "m-009", text: "The 'foot in two doors' point is exactly what I needed before reunion interviews. Saving this.", at: "29 Aug 2026" },
      { id: "ac-2", authorId: "m-007", text: "Sharing this with the Dhaka mentorship circle — brilliant framing of the first-90-days question.", at: "30 Aug 2026" },
    ],
    body: [
      { id: "ab-1", kind: "p", text: "When I joined the alumni mentorship circle in 2011, I expected to teach. I did not expect to be taught. One hundred and twenty sessions later, the pattern is impossible to ignore: the careers that compound are the ones built on boring fundamentals, done unusually well." },
      { id: "ab-2", kind: "h", text: "Lesson 1 — The résumé is a ticket, not a story" },
      { id: "ab-3", kind: "p", text: "Every mentee arrives with a beautifully formatted résumé and no narrative. Reviewers spend ninety seconds on a CV and nine seconds deciding whether the person behind it solves a problem they have. Write the story first, then let the résumé carry it." },
      { id: "ab-4", kind: "quote", text: "Nobody remembers the candidate who listed everything. Everybody remembers the candidate who solved one thing, measurably." },
      { id: "ab-5", kind: "p", text: "A mentee from the 2014 batch cut her CV from three pages to one, kept only outcomes with numbers, and tripled her callback rate in five weeks. The skills did not change. The signal did." },
      { id: "ab-6", kind: "h", text: "Lesson 2 — Systems thinking is a people skill" },
      { id: "ab-7", kind: "p", text: "The strongest engineers I have mentored treat an organisation like a distributed system: latency in approvals, single points of failure in knowledge, caching in every 'as per my last email'. Learn the topology of your company and you will debug your career the way you debug production." },
      { id: "ab-8", kind: "li", text: "Map who blocks decisions — not who makes them." },
      { id: "ab-9", kind: "li", text: "Keep a runbook of your own recurring problems; review it quarterly." },
      { id: "ab-10", kind: "li", text: "Instrument your calendar: where the hours actually went vs. where you claim they went." },
      { id: "ab-11", kind: "p", text: "If you take one thing from this article, take the runbook habit. It is the closest thing to a cheat code this profession has." },
    ],
  },
  {
    id: "ar-02", authorId: "m-004", title: "Governance that members actually trust: the RUAA playbook",
    excerpt: "How a 12,840-member association ran a fully audited election, published every expense, and doubled engagement doing it.",
    coverUrl: undefined, tags: ["Governance", "Transparency", "RUAA"], status: "published", publishedAt: "16 Aug 2026", readMinutes: 9, likes: 243, liked: false, topic: "Association governance",
    comments: [
      { id: "ac-3", authorId: "m-006", text: "The published-expenses table changed how our chapter budgets. Nobody argues about the tea budget anymore.", at: "17 Aug 2026" },
    ],
    body: [
      { id: "ab-12", kind: "p", text: "Trust in member organisations is not built by statements; it is built by artefacts anyone can open. When we took office in 2024, the association had 61% trust in our annual survey. The 2026 number is 87%. Nothing we did was clever — it was all publishable." },
      { id: "ab-13", kind: "h", text: "Rule 1 — Publish the money before anyone asks" },
      { id: "ab-14", kind: "p", text: "Every expense above BDT 10,000 lands in the monthly ledger within seven days, with receipt scans attached. The comments section stays open. In two years, exactly three entries drew questions, and all three were typos we fixed publicly." },
      { id: "ab-15", kind: "quote", text: "Transparency is not a value you announce. It is a queue you keep empty." },
      { id: "ab-16", kind: "h", text: "Rule 2 — Elections must be boring" },
      { id: "ab-17", kind: "p", text: "Secret online ballots, one vote per position, results audited by two non-candidate members and an external observer. The drama-free 2026 executive election had the highest turnout in association history — 8,412 voters. Boring scales." },
      { id: "ab-18", kind: "p", text: "The full playbook, including the minute templates and the ledger schema, is in the documents library. Fork it for your chapter." },
    ],
  },
  {
    id: "ar-03", authorId: "m-006", title: "Dhaka traffic and donor logistics: a field report",
    excerpt: "What moving 42 units of blood across the city in one monsoon week taught us about cold chains and kindness.",
    coverUrl: undefined, tags: ["Blood bank", "Field notes", "Dhaka"], status: "published", publishedAt: "2 Aug 2026", readMinutes: 6, likes: 158, liked: false, topic: "Community service",
    comments: [],
    body: [
      { id: "ab-19", kind: "p", text: "The call came at 6:40am: a thalassemia patient in Mirpur needed two units of B−, the hospital fridge had failed overnight, and the backup donor on our list had switched jobs to Chattogram. This is the story of the week that followed — and the cold-chain upgrade it convinced us to fund." },
      { id: "ab-20", kind: "p", text: "Our donor circle is 840 strong, but geography is the silent tax on generosity. A donor in Uttara to a hospital in Jigatola is ninety minutes in traffic, and whole blood has a six-hour window at room temperature. The maths is unforgiving." },
      { id: "ab-21", kind: "quote", text: "We don't have a blood shortage. We have a distance problem wearing a blood-shortage costume." },
      { id: "ab-22", kind: "p", text: "The answer, tested across 42 deliveries: transport cool boxes with temperature strips, four decentralised storage points, and a WhatsApp group that never sleeps. The fundraiser for a dedicated refrigerator is 64% funded as I write this." },
    ],
  },
  {
    id: "ar-04", authorId: "m-007", title: "Your first alumni event: a host's checklist",
    excerpt: "Room layout, name tags, the 20-minute rule, and why the last 15 minutes matter more than the first hour.",
    coverUrl: undefined, tags: ["Events", "Checklist", "Chapters"], status: "published", publishedAt: "21 Jul 2026", readMinutes: 5, likes: 97, liked: false, topic: "Event craft",
    comments: [],
    body: [
      { id: "ab-23", kind: "p", text: "I have hosted chapter mixers for eleven years, from nine-attendee coffee meets to a 1,200-person reunion. Every successful event shares the same skeleton, and the skeleton is boring — which is exactly why hosts keep skipping it." },
      { id: "ab-24", kind: "li", text: "Name tags at the door, never on a table. The queue is where strangers become acquaintances." },
      { id: "ab-25", kind: "li", text: "The 20-minute rule: circulate every twenty minutes and introduce two people who should know each other." },
      { id: "ab-26", kind: "li", text: "Close the doors well: the last 15 minutes decide whether anyone signs up for the next one." },
      { id: "ab-27", kind: "p", text: "Print the full checklist from the documents library. Then ignore it exactly once, learn why it was right, and never ignore it again." },
    ],
  },
  {
    id: "ar-05", authorId: "m-012", title: "Hiring from the network: what 30 placements taught me",
    excerpt: "A recruiter's honest note on alumni referrals — when they beat the market, and the one time they badly didn't.",
    coverUrl: undefined, tags: ["Jobs", "Hiring", "Recruiting"], status: "published", publishedAt: "9 Jul 2026", readMinutes: 6, likes: 132, liked: false, topic: "Talent & hiring",
    comments: [
      { id: "ac-4", authorId: "m-001", text: "The 'skip the referral interview for known quantities' paragraph will be controversial — and correct.", at: "10 Jul 2026" },
    ],
    body: [
      { id: "ab-28", kind: "p", text: "Thirty placements in five years, all from this network's directory. Referral hires from the alumni pool have outperformed agency hires on two-year retention by 34 points in my own tracking — with one spectacular exception I will share so you can avoid my mistake." },
      { id: "ab-29", kind: "h", text: "Where referrals win" },
      { id: "ab-30", kind: "p", text: "Signal density. A batchmate of twelve years is a reference check that money cannot buy. When the network can vouch for both competence and character, you are not filling a vacancy — you are maturing a team." },
      { id: "ab-31", kind: "h", text: "Where they lose" },
      { id: "ab-32", kind: "p", text: "The failure case: I let friendship launder a weak signal. The résumé was thin, the relationship was warm, and I hired the relationship instead of the record. Ninety days later, both the role and the friendship needed repair." },
      { id: "ab-33", kind: "quote", text: "Referrals should accelerate trust, not replace verification." },
    ],
  },
  {
    id: "ar-06", authorId: "m-009", title: "Design systems for volunteer teams (draft)",
    excerpt: "How a fully-volunteer design crew shipped a consistent member app — tokens, review rituals, and saying no.",
    coverUrl: undefined, tags: ["Design", "Volunteers"], status: "draft", publishedAt: "—", readMinutes: 4, likes: 0, liked: false, topic: "Design systems",
    comments: [],
    body: [
      { id: "ab-34", kind: "p", text: "Volunteers have no performance reviews, so consistency must come from the system, not the org chart. This is the token discipline our crew used to ship…" },
    ],
  },
];

/* ---------------- Support & feedback ---------------- */

export const supportTickets: SupportTicket[] = [
  {
    id: "tk-1", ref: "RU-1042", memberId: "m-009", subject: "Membership card QR scans to someone else's profile", category: "Technical", priority: "high", status: "open", openedAt: "30 Aug 2026, 09:12", updatedAt: "1 Sep 2026, 11:40", assignedTo: "m-002",
    about: { kind: "member", id: "m-009" },
    messages: [
      { id: "tm-1", fromId: "m-009", text: "Scanned my printed card at the reunion gate and it opened m-007's contact page. The QR on the screen version works fine.", at: "30 Aug 2026, 09:12" },
      { id: "tm-2", fromId: "m-002", staff: true, text: "Thanks Marcus — we can reproduce it: the print layout caches the QR at download time. Fix ships in the 1.2 build. Meanwhile, regenerate the card right before printing.", at: "30 Aug 2026, 14:03" },
      { id: "tm-3", fromId: "m-009", text: "Regenerated and re-printed — gate scan now resolves correctly. Keep this open until the build ships?", at: "1 Sep 2026, 11:40" },
    ],
  },
  {
    id: "tk-2", ref: "RU-1041", memberId: "m-006", subject: "Duplicate invoice INV-2026-088 for reunion dinner", category: "Payments", priority: "normal", status: "pending", openedAt: "29 Aug 2026, 18:55", updatedAt: "31 Aug 2026, 10:20", assignedTo: "m-003",
    about: { kind: "product", id: "p-2" },
    messages: [
      { id: "tm-4", fromId: "m-006", text: "Paid by bKash at the gate and again online — both show 'paid' now. Please void the duplicate and refund the wallet.", at: "29 Aug 2026, 18:55" },
      { id: "tm-5", fromId: "m-003", staff: true, text: "Confirmed the double capture. Refund of BDT 1,500 to your bKash wallet is queued for tomorrow's batch; the duplicate invoice will be voided after it settles.", at: "31 Aug 2026, 10:20" },
    ],
  },
  {
    id: "tk-3", ref: "RU-1039", memberId: "m-011", subject: "Cannot upload CV — the picker rejects my PDF", category: "Technical", priority: "normal", status: "resolved", openedAt: "26 Aug 2026, 21:02", updatedAt: "27 Aug 2026, 09:31",
    messages: [
      { id: "tm-6", fromId: "m-011", text: "Every time I pick the file it says 'unsupported'. It's a normal PDF, 2 pages.", at: "26 Aug 2026, 21:02" },
      { id: "tm-7", fromId: "m-002", staff: true, text: "Your PDF was actually a Word doc renamed to .pdf — the file header says so. Resave as PDF and it will upload. Added a clearer error message in 1.2.", at: "27 Aug 2026, 09:31" },
      { id: "tm-8", fromId: "m-011", text: "That was it — works now, thanks!", at: "27 Aug 2026, 10:02" },
    ],
  },
  {
    id: "tk-4", ref: "RU-1031", memberId: "m-013", subject: "Suspicious message offering 'guaranteed' overseas placement", category: "Abuse", priority: "urgent", status: "open", openedAt: "24 Aug 2026, 08:14", updatedAt: "24 Aug 2026, 08:40",
    about: { kind: "member", id: "m-013" },
    messages: [
      { id: "tm-9", fromId: "m-013", text: "Got a chat from a member I've never met asking for a 'processing fee' for a Canada placement. Screenshot attached. Reported the profile too.", at: "24 Aug 2026, 08:14" },
      { id: "tm-10", fromId: "m-002", staff: true, text: "Report received — the profile is under moderation review (−25 ranking penalty active). If upheld, the account is suspended and the message trail is preserved as evidence.", at: "24 Aug 2026, 08:40" },
    ],
  },
];

export const feedbackBoard: FeedbackEntry[] = [
  { id: "fb-1", memberId: "m-009", kind: "idea", title: "Dark mode for the public website", body: "The member app has a beautiful dark mode — let the public site follow the system theme too.", status: "in-review", votes: 34, date: "18 Aug 2026", staffNote: "Design pass done; tokens need a contrast audit first." },
  { id: "fb-2", memberId: "m-006", kind: "idea", title: "Blood-donor availability calendar", body: "A month view where donors mark blackout dates — would cut failed dispatch calls dramatically.", status: "planned", votes: 27, date: "12 Aug 2026", staffNote: "Slotted for the 1.3 volunteer sprint." },
  { id: "fb-3", memberId: "m-008", kind: "issue", title: "Bangla auto-reply in chat sends twice", body: "When I message in Bangla, the typing indicator shows twice and I get the automated reply duplicated.", status: "received", votes: 11, date: "22 Aug 2026" },
  { id: "fb-4", memberId: "m-010", kind: "praise", title: "Invoice flow is genuinely delightful", body: "bKash OTP inside the invoice modal, receipt in the same breath — our chapter treasurer asks for this in every tool now.", rating: 5, status: "shipped", votes: 19, date: "2 Aug 2026" },
  { id: "fb-5", memberId: "m-011", kind: "idea", title: "Batch-wise leaderboard filters in search", body: "Let me filter the member search by 'same batch' in one tap instead of typing the year.", status: "received", votes: 8, date: "25 Aug 2026" },
];

export const faqs: FaqItem[] = [
  { id: "fq-1", category: "Membership", q: "How do I join the association?", a: "Start at the public website's Join page — pick a plan (Annual, Life or Corporate), pay by bKash, Nagad, card or bank transfer, and your member account is provisioned instantly. Membership activates the member app, webmail, the directory and the member card.", helpful: 412, link: { label: "Open the join page", to: "/www/join" } },
  { id: "fq-2", category: "Membership", q: "What is the difference between Registered and Member?", a: "Anyone from the alumni roll can register a platform account for free — that gives you the directory and events board. Full membership (annual or life) unlocks governance voting, webmail, the CV & blood banks, mentorship and the rewards programme.", helpful: 238 },
  { id: "fq-3", category: "Payments", q: "Which payment methods are supported?", a: "bKash and Nagad (wallet + OTP), Visa/Mastercard cards, direct bank transfer, and cash at the secretariat desk. Every payment generates an invoice and a receipt in Payments & invoices, and refunds route back to the original method.", helpful: 176, link: { label: "See your payments", to: "/me?tab=membership&view=payments" } },
  { id: "fq-4", category: "Payments", q: "A payment failed but money left my account — what now?", a: "Failed captures auto-reverse within 3 working days. If the money hasn't returned by then, open a Payments ticket with the transaction ID from your statement — support voids the stuck invoice and chases the reversal with the gateway.", helpful: 64 },
  { id: "fq-5", category: "Account", q: "How do I get the @ruaa webmail address?", a: "Webmail is a full-membership benefit. It appears automatically in the member app under Association → Webmail — your address is your handle @ruaa.example, and you can forward it to any personal inbox from settings.", helpful: 121, link: { label: "Open webmail", to: "/webmail" } },
  { id: "fq-6", category: "Account", q: "My member card QR doesn't scan — what should I check?", a: "Regenerate the card before printing (QRs cache at download time in versions before 1.2), ensure the print is at least 85mm wide, and avoid lamination gloss over the code. Scanning always resolves to the live contact page, never a stale vCard.", helpful: 58, link: { label: "Open your card", to: "/me?tab=membership&view=card" } },
  { id: "fq-7", category: "Privacy", q: "What does 'mask this site' actually do?", a: "Restricted mode shows a sign-in wall to visitors. Masked mode goes further: the server never sends real member content to an unsigned browser — visitors see an inert blurred skeleton and a sign-in modal, and even devtools / HTML editing cannot recover the underlying data. Only the sign-in form is real.", helpful: 95, link: { label: "Privacy settings (admin)", to: "/admin/settings/privacy" } },
  { id: "fq-8", category: "Community", q: "How do I report a member or a post?", a: "Every profile and post has a ⋯ menu with Report. Reports subtract 25 ranking points immediately while moderation reviews evidence; upheld reports suspend the account, dismissed ones restore the points in full. You can also block a member — they lose all contact paths, not just visibility.", helpful: 143 },
];

/* ---------------- Public website: results & awards ---------------- */

export const batchResults: BatchResultRow[] = [
  { batch: "1st Batch", year: "1998", seats: { CSE: 22, EEE: 31, CE: 5, ME: 0, BBA: 0 }, total: 58, graduated: 58, retakes: 0, rate: "100%" },
  { batch: "2nd Batch", year: "1999", seats: { CSE: 4, EEE: 42, CE: 10, ME: 0, BBA: 1 }, total: 57, graduated: 57, retakes: 0, rate: "100%" },
  { batch: "3rd Batch", year: "2003", seats: { CSE: 17, EEE: 24, CE: 10, ME: 2, BBA: 2 }, total: 55, graduated: 55, retakes: 0, rate: "100%" },
  { batch: "4th Batch", year: "2005", seats: { CSE: 6, EEE: 22, CE: 20, ME: 3, BBA: 3 }, total: 54, graduated: 54, retakes: 0, rate: "100%" },
  { batch: "5th Batch", year: "2008", seats: { CSE: 2, EEE: 23, CE: 22, ME: 3, BBA: 3 }, total: 53, graduated: 53, retakes: 0, rate: "100%" },
  { batch: "6th Batch", year: "2009", seats: { CSE: 14, EEE: 20, CE: 23, ME: 4, BBA: 3 }, total: 64, graduated: 63, retakes: 1, rate: "98.44%" },
  { batch: "7th Batch", year: "2011", seats: { CSE: 31, EEE: 25, CE: 20, ME: 6, BBA: 3 }, total: 85, graduated: 82, retakes: 3, rate: "96.47%" },
  { batch: "8th Batch", year: "2012", seats: { CSE: 24, EEE: 18, CE: 21, ME: 20, BBA: 9 }, total: 92, graduated: 92, retakes: 0, rate: "100%" },
  { batch: "9th Batch", year: "2013", seats: { CSE: 28, EEE: 29, CE: 25, ME: 27, BBA: 6 }, total: 115, graduated: 101, retakes: 14, rate: "87.83%" },
  { batch: "10th Batch", year: "2014", seats: { CSE: 30, EEE: 27, CE: 25, ME: 28, BBA: 2 }, total: 112, graduated: 106, retakes: 6, rate: "94.64%" },
  { batch: "11th Batch", year: "2015", seats: { CSE: 31, EEE: 30, CE: 24, ME: 25, BBA: 4 }, total: 114, graduated: 105, retakes: 9, rate: "92.11%" },
  { batch: "12th Batch", year: "2016", seats: { CSE: 29, EEE: 31, CE: 25, ME: 25, BBA: 7 }, total: 117, graduated: 105, retakes: 12, rate: "89.74%" },
  { batch: "13th Batch", year: "2018", seats: { CSE: 27, EEE: 28, CE: 22, ME: 28, BBA: 6 }, total: 111, graduated: 104, retakes: 7, rate: "93.69%" },
  { batch: "14th Batch", year: "2019", seats: { CSE: 26, EEE: 30, CE: 22, ME: 27, BBA: 7 }, total: 112, graduated: "ongoing", retakes: "—", rate: "—" },
  { batch: "15th Batch", year: "2022", seats: { CSE: 28, EEE: 30, CE: 20, ME: 23, BBA: 5 }, total: 106, graduated: "ongoing", retakes: "—", rate: "—" },
];

export const toppers: TopperRow[] = [
  { rank: 1, batch: "12th (2016)", name: "Anika Rahman", dept: "EEE", cgpa: 3.92 },
  { rank: 2, batch: "11th (2015)", name: "Farhan Chowdhury", dept: "CSE", cgpa: 3.89 },
  { rank: 3, batch: "12th (2016)", name: "Nusrat Jahan", dept: "BBA", cgpa: 3.88 },
  { rank: 4, batch: "9th (2013)", name: "Imran Hossain", dept: "CE", cgpa: 3.87 },
  { rank: 5, batch: "11th (2015)", name: "Sadia Afrin", dept: "EEE", cgpa: 3.86 },
  { rank: 6, batch: "13th (2018)", name: "Tahmid Hasan", dept: "CSE", cgpa: 3.86 },
  { rank: 7, batch: "12th (2016)", name: "Ravi Sharma", dept: "ME", cgpa: 3.85 },
  { rank: 8, batch: "10th (2014)", name: "Maliha Karim", dept: "CSE", cgpa: 3.84 },
  { rank: 9, batch: "13th (2018)", name: "Zubair Ahmed", dept: "CE", cgpa: 3.83 },
  { rank: 10, batch: "12th (2016)", name: "Priyanka Das", dept: "BBA", cgpa: 3.83 },
];

export const awardShowcases: AwardShowcase[] = [
  { id: "aw-1", category: "Academic", memberId: "m-001", summary: "Graduated top of CSE '05, now guest-lectures systems design every winter term.", metric: "CGPA 3.94 · 14 lectures", year: "2026" },
  { id: "aw-2", category: "Professional", memberId: "m-004", summary: "Scaled Rahman Energy to three countries while serving two full terms as General Secretary.", metric: "3 countries · 8,412-vote mandate", year: "2026" },
  { id: "aw-3", category: "Entrepreneur", memberId: "m-012", summary: "Founded Rivera Textiles from a garage loom; today 400 jobs across two plants.", metric: "400 jobs · 2 plants", year: "2026" },
  { id: "aw-4", category: "Organisation", memberId: "m-006", summary: "Built the blood-donor dispatch network that now covers all Dhaka medical zones.", metric: "840 donors · 42 units/week", year: "2026" },
];

export const leaderboardVotes: LeaderboardVote[] = [
  { memberId: "m-001", targetId: "m-004", year: "2026" },
  { memberId: "m-006", targetId: "m-004", year: "2026" },
  { memberId: "m-009", targetId: "m-001", year: "2026" },
];

/* ============================================================
   Campus database & BUTEX results sync (admin-only pipeline)
   ============================================================ */

export const BUTEX_LABEL = "BUTEX — Board of Undergraduate Technical Examinations";

export const campuses: Campus[] = [
  { id: "c-1", name: "Riverside Main Campus", shortName: "Main", code: "RU-M", district: "Dhaka", students: 9120, batches: ["1998", "2003", "2005", "2008", "2011", "2012", "2013", "2015", "2016", "2018", "2019", "2022"], hue: 172, active: true },
  { id: "c-2", name: "Riverside City Campus", shortName: "City", code: "RU-C", district: "Chattogram", students: 3840, batches: ["2005", "2008", "2012", "2013", "2015", "2016", "2018", "2019", "2022"], hue: 200, active: true },
  { id: "c-3", name: "Riverside Engineering Campus", shortName: "Engineering", code: "RU-E", district: "Sylhet", students: 1620, batches: ["2011", "2015", "2016", "2018", "2019", "2022"], hue: 285, active: true },
];

export const DEPT_FULL: Record<string, string> = {
  CSE: "Computer Science & Engineering",
  EEE: "Electrical & Electronic Engineering",
  CE: "Civil Engineering",
  ME: "Mechanical Engineering",
  BBA: "Business Administration",
};

/* deterministic seeded rng — stable course tables across renders */
function seeded(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const CATALOG: Record<string, Array<[string, string, number]>> = {
  CSE: [["CSE-1101", "Structured Programming", 3], ["CSE-1203", "Discrete Mathematics", 3], ["CSE-2105", "Data Structures & Algorithms", 3], ["CSE-2207", "Digital Logic Design", 3], ["CSE-3109", "Operating Systems", 3], ["CSE-3211", "Database Management Systems", 3], ["CSE-4113", "Computer Networks", 3], ["CSE-4215", "Software Engineering", 3], ["CSE-4219", "Machine Learning", 3], ["Math-1201", "Linear Algebra", 3]],
  EEE: [["EEE-1101", "Electrical Circuits I", 3], ["EEE-1203", "Electrical Circuits II", 3], ["EEE-2105", "Electronics I", 3], ["EEE-2207", "Electronics II", 3], ["EEE-3109", "Signals & Systems", 3], ["EEE-3211", "Power System Analysis", 3], ["EEE-4113", "Control Systems", 3], ["EEE-4215", "Renewable Energy Technology", 3], ["EEE-4219", "Power Plant Engineering", 3]],
  CE: [["CE-1101", "Engineering Mechanics", 3], ["CE-1203", "Surveying", 3], ["CE-2105", "Structural Mechanics", 3], ["CE-2207", "Fluid Mechanics", 3], ["CE-3109", "Design of Concrete Structures", 3], ["CE-3211", "Geotechnical Engineering", 3], ["CE-4113", "Transportation Engineering", 3], ["CE-4215", "Environmental Engineering", 3]],
  ME: [["ME-1101", "Engineering Thermodynamics", 3], ["ME-1203", "Engineering Materials", 3], ["ME-2105", "Fluid Machinery", 3], ["ME-2207", "Machine Design", 3], ["ME-3109", "Heat Transfer", 3], ["ME-3211", "Manufacturing Processes", 3], ["ME-4113", "Marine Propulsion", 3], ["ME-4215", "Industrial Management", 3]],
  BBA: [["BBA-1101", "Principles of Management", 3], ["BBA-1203", "Financial Accounting", 3], ["BBA-2105", "Marketing Management", 3], ["BBA-2207", "Business Statistics", 3], ["BBA-3109", "Operations Management", 3], ["BBA-3211", "Human Resource Management", 3], ["BBA-4113", "Strategic Management", 3], ["BBA-4215", "Entrepreneurship & Innovation", 3]],
};

const GRADE_SCALE: Array<[string, number]> = [["A+", 4], ["A", 3.75], ["A-", 3.5], ["B+", 3.25], ["B", 3], ["B-", 2.75], ["C+", 2.5]];

export function mkSemesters(seed: number, baseGpa: number, dept: string, years: [string, string]): SemesterRecord[] {
  const rand = seeded(seed);
  const levels = ["Level-1", "Level-2", "Level-3", "Level-4"];
  const terms = ["Term-I", "Term-II"];
  const startYear = parseInt(years[0], 10);
  const cat = CATALOG[dept] ?? CATALOG.CSE;
  const out: SemesterRecord[] = [];
  let idx = 0;
  for (let l = 0; l < 4; l++) {
    for (let t = 0; t < 2; t++) {
      const year = String(startYear + Math.floor(idx / 2) + 1);
      const jitter = (rand() - 0.5) * 0.34;
      const gpa = Math.min(4, Math.max(2.6, baseGpa + jitter));
      const n = 5 + Math.floor(rand() * 2);
      const courses: CourseGrade[] = [];
      for (let c = 0; c < n; c++) {
        const [code, title, credits] = cat[(idx * 3 + c * 2) % cat.length];
        /* grade draw weighted around the semester gpa */
        const p = Math.min(GRADE_SCALE.length - 1, Math.max(0, Math.round((4 - gpa) / 0.42 + (rand() - 0.5))));
        const [grade, point] = GRADE_SCALE[p];
        courses.push({ code, title, credits, grade, point });
      }
      out.push({ id: `s-${idx + 1}`, level: levels[l], term: terms[t], year, gpa: Math.round(gpa * 100) / 100, courses });
      idx++;
    }
  }
  return out;
}

function rec(id: string, rollNo: string, name: string, campusId: string, batch: string, dept: string, cgpa: number, opts: Partial<ResultRecord> = {}): ResultRecord {
  const gradYear = String(parseInt(batch, 10) + 4);
  return {
    id, rollNo, name, campusId, batch, dept, prog: "B.Sc. Engg.", cgpa,
    semesters: mkSemesters(id.length * 37 + parseInt(batch, 10) + rollNo.charCodeAt(rollNo.length - 1), cgpa, dept, [batch, gradYear]),
    graduated: true, gradYear, retakes: 0,
    publishedAt: "12 Aug 2026", source: "butex-sync", verified: true,
    ...opts,
  };
}

export const seedResultRecords: ResultRecord[] = [
  rec("r-001", "1998/041", "Priya Rahman", "c-1", "1998", "EEE", 3.81, { lastSyncId: "SYNC-2025", retakes: 0 }),
  rec("r-002", "2005/011", "Amara Osei", "c-1", "2005", "CSE", 3.94, { lastSyncId: "SYNC-2025" }),
  rec("r-003", "2012/041", "Dev Patel", "c-1", "2012", "CSE", 3.42, { lastSyncId: "SYNC-2029", retakes: 1 }),
  rec("r-004", "2015/038", "Sofia Jensen", "c-1", "2015", "CSE", 3.58, { lastSyncId: "SYNC-2028" }),
  rec("r-005", "2016/023", "Anika Rahman", "c-2", "2016", "EEE", 3.92, { lastSyncId: "SYNC-2029" }),
  rec("r-006", "2015/014", "Farhan Chowdhury", "c-2", "2015", "CSE", 3.89, { lastSyncId: "SYNC-2028" }),
  rec("r-007", "2016/091", "Nusrat Jahan", "c-2", "2016", "BBA", 3.88, { lastSyncId: "SYNC-2029" }),
  rec("r-008", "2013/077", "Imran Hossain", "c-3", "2013", "CE", 3.87, { lastSyncId: "SYNC-2027", source: "campus-registry" }),
  rec("r-009", "2019/012", "Tanvir Ahmed", "c-3", "2019", "ME", 3.35, { graduated: false, gradYear: undefined, lastSyncId: "SYNC-2026", publishedAt: "02 Sep 2026" }),
  rec("r-010", "2022/004", "Maliha Chowdhury", "c-1", "2022", "CSE", 3.61, { graduated: false, gradYear: undefined, lastSyncId: "SYNC-2026", publishedAt: "02 Sep 2026" }),
  rec("r-011", "2019/058", "Rifat Karim", "c-2", "2019", "EEE", 3.19, { graduated: false, gradYear: undefined, lastSyncId: "SYNC-2026", publishedAt: "02 Sep 2026", retakes: 2 }),
  rec("r-012", "1999/018", "Tomás Silva", "c-1", "1999", "ME", 3.27, { lastSyncId: "SYNC-2025", retakes: 2 }),
];

export const seedSyncRuns: SyncRun[] = [
  {
    id: "SYNC-2029", source: "pdf", file: { name: "butex_result_L4T2_2016_eee.pdf", pages: 24, sizeKb: 4218 },
    campusId: "c-2", batch: "2016", dept: "EEE", status: "committed", progress: 100,
    rowsFound: 92, rowsNew: 86, rowsUpdated: 6, rowsConflict: 0, startedAt: "18 Aug 2026, 10:04", durationSec: 214, by: "Marcus Webb",
    parsed: [], committedAt: "18 Aug 2026, 10:08",
  },
  {
    id: "SYNC-2028", source: "portal", file: { name: "portal-auto-check: 2015/CSE", pages: 1, sizeKb: 0 },
    campusId: "c-2", batch: "2015", dept: "CSE", status: "committed", progress: 100,
    rowsFound: 31, rowsNew: 0, rowsUpdated: 31, rowsConflict: 0, startedAt: "12 Aug 2026, 03:00 (scheduled)", durationSec: 38, by: "Auto-check · System",
    parsed: [], committedAt: "12 Aug 2026, 03:01",
  },
  {
    id: "SYNC-2027", source: "pdf", file: { name: "scan_2013_batch_mixed.pdf", pages: 18, sizeKb: 8802 },
    campusId: "c-3", batch: "2013", dept: "CE", status: "failed", progress: 67,
    rowsFound: 0, rowsNew: 0, rowsUpdated: 0, rowsConflict: 0, startedAt: "04 Aug 2026, 16:22", durationSec: 96, by: "Marcus Webb",
    parsed: [], error: "OCR confidence on page 12 fell to 38% — table borders unreadable. Re-upload a 300dpi scan or split the batch.",
  },
  {
    id: "SYNC-2026", source: "pdf", file: { name: "butex_sheet_L1T2_2019_all.pdf", pages: 30, sizeKb: 5340 },
    campusId: "c-1", batch: "2019", dept: "all", status: "review", progress: 100,
    rowsFound: 108, rowsNew: 104, rowsUpdated: 2, rowsConflict: 2, startedAt: "02 Sep 2026, 09:12", durationSec: 331, by: "Marcus Webb",
    parsed: [
      { rollNo: "2019/012", name: "Tanvir Ahmed", dept: "ME", cgpa: 3.35, semester: "L-1 T-II", gpa: 3.42, courses: 6, status: "update", note: "CGPA moved 3.31 → 3.35 after retake clearance" },
      { rollNo: "2019/058", name: "Rifat Karim", dept: "EEE", cgpa: 3.19, semester: "L-1 T-II", gpa: 3.05, courses: 6, status: "conflict", note: "Registry name “Rifat Karim Chowdhury” — needs review" },
      { rollNo: "2019/101", name: "Sabina Huq", dept: "CSE", cgpa: 3.72, semester: "L-1 T-II", gpa: 3.81, courses: 6, status: "conflict", note: "Roll exists under City Campus in registry" },
      { rollNo: "2019/102", name: "Adnan Malik", dept: "CE", cgpa: 3.44, semester: "L-1 T-II", gpa: 3.5, courses: 6, status: "new" },
      { rollNo: "2019/103", name: "Farhana Yasmin", dept: "BBA", cgpa: 3.66, semester: "L-1 T-II", gpa: 3.7, courses: 6, status: "new" },
    ],
  },
  {
    id: "SYNC-2025", source: "portal", file: { name: "portal-auto-check: graduates 1998-2012", pages: 1, sizeKb: 0 },
    campusId: "c-1", batch: "1998-2012", dept: "all", status: "committed", progress: 100,
    rowsFound: 486, rowsNew: 12, rowsUpdated: 474, rowsConflict: 0, startedAt: "12 Aug 2026, 02:00 (scheduled)", durationSec: 122, by: "Auto-check · System",
    parsed: [], committedAt: "12 Aug 2026, 02:02",
  },
];

export const butexSourceDocs: ButexSourceDoc[] = [
  { id: "bx-1", label: "B.Sc. result sheet — L-4 T-II, 2025 term", kind: "result-sheet", term: "L-4 T-II · 2025", pages: 18, rows: 54, status: "awaiting" },
  { id: "bx-2", label: "Retake & clearance sheet — L-2 T-I, 2025", kind: "result-sheet", term: "L-2 T-I · 2025", pages: 6, rows: 21, status: "awaiting" },
  { id: "bx-3", label: "Transcript batch — graduating 2019, Main Campus", kind: "transcript", term: "2019 · Main", pages: 41, rows: 108, status: "awaiting" },
  { id: "bx-4", label: "BUTEX notice — tabulation change, effective 2026", kind: "notice", term: "2026", pages: 2, rows: 0, status: "awaiting" },
  { id: "bx-5", label: "B.Sc. result sheet — L-1 T-II, 2019 intake", kind: "result-sheet", term: "L-1 T-II · 2019", pages: 30, rows: 108, status: "synced" },
  { id: "bx-6", label: "B.Sc. result sheet — L-4 T-II, 2016 EEE", kind: "result-sheet", term: "L-4 T-II · 2016", pages: 24, rows: 92, status: "synced" },
];

/* ============================================================
   Insight datasets — public Data & Insights charts (Task 8)
   ============================================================ */

export const memberGrowth: Array<Record<string, string | number>> = [
  { year: "1996", members: 120, students: 0 },
  { year: "2000", members: 980, students: 0 },
  { year: "2004", members: 2140, students: 400 },
  { year: "2008", members: 3960, students: 1100 },
  { year: "2012", members: 5880, students: 2100 },
  { year: "2016", members: 8020, students: 4300 },
  { year: "2020", members: 10240, students: 6200 },
  { year: "2024", members: 12110, students: 8100 },
  { year: "2025", members: 12530, students: 8240 },
  { year: "2026", members: 12840, students: 8460 },
];

export const engagementWeekly: Array<Record<string, string | number>> = [
  { week: "W1", posts: 48, events: 2, connections: 61, reactions: 214 },
  { week: "W2", posts: 61, events: 3, connections: 74, reactions: 286 },
  { week: "W3", posts: 55, events: 1, connections: 69, reactions: 241 },
  { week: "W4", posts: 72, events: 4, connections: 88, reactions: 358 },
  { week: "W5", posts: 66, events: 2, connections: 79, reactions: 302 },
  { week: "W6", posts: 84, events: 5, connections: 102, reactions: 412 },
  { week: "W7", posts: 78, events: 3, connections: 96, reactions: 366 },
  { week: "W8", posts: 92, events: 4, connections: 118, reactions: 458 },
  { week: "W9", posts: 87, events: 2, connections: 109, reactions: 421 },
  { week: "W10", posts: 103, events: 6, connections: 131, reactions: 512 },
  { week: "W11", posts: 96, events: 3, connections: 124, reactions: 474 },
  { week: "W12", posts: 114, events: 5, connections: 142, reactions: 556 },
];

export const batchDistribution: Array<Record<string, string | number>> = [
  { batch: "1st–5th", members: 1180, volunteers: 96 },
  { batch: "6th–8th", members: 1640, volunteers: 142 },
  { batch: "9th–10th", members: 1870, volunteers: 168 },
  { batch: "11th–12th", members: 2210, volunteers: 224 },
  { batch: "13th–14th", members: 1980, volunteers: 187 },
  { batch: "15th–16th", members: 1420, volunteers: 121 },
];

export const planDistribution: Array<Record<string, string | number>> = [
  { plan: "Starter", members: 4210 },
  { plan: "Professional", members: 5480 },
  { plan: "Patron", members: 2410 },
  { plan: "Lifetime", members: 740 },
];

export const cityCoverage: Array<Record<string, string | number>> = [
  { city: "Dhaka", members: 4860, country: "Bangladesh" },
  { city: "Chattogram", members: 1840, country: "Bangladesh" },
  { city: "Sylhet", members: 1240, country: "Bangladesh" },
  { city: "Singapore", members: 980, country: "Singapore" },
  { city: "London", members: 860, country: "United Kingdom" },
  { city: "Toronto", members: 720, country: "Canada" },
  { city: "New York", members: 680, country: "United States" },
  { city: "Sydney", members: 410, country: "Australia" },
  { city: "Dubai", members: 390, country: "UAE" },
  { city: "Berlin", members: 240, country: "Germany" },
];

export const chapterStats: Array<Record<string, string | number>> = [
  { chapter: "Dhaka Central", members: 4860, growth: 12.4, events: 38, volunteers: 214, fund: 486000 },
  { chapter: "Chattogram", members: 1840, growth: 9.1, events: 16, volunteers: 96, fund: 184000 },
  { chapter: "Sylhet", members: 1240, growth: 7.8, events: 11, volunteers: 74, fund: 121000 },
  { chapter: "Singapore", members: 980, growth: 14.2, events: 9, volunteers: 58, fund: 156000 },
  { chapter: "UK & Europe", members: 1100, growth: 10.6, events: 8, volunteers: 61, fund: 142000 },
  { chapter: "North America", members: 1400, growth: 11.8, events: 12, volunteers: 84, fund: 198000 },
];

export const causeFundingSeries: Array<Record<string, string | number>> = [
  { month: "Jan", raised: 18200 },
  { month: "Feb", raised: 22400 },
  { month: "Mar", raised: 28600 },
  { month: "Apr", raised: 24100 },
  { month: "May", raised: 31800 },
  { month: "Jun", raised: 41200 },
  { month: "Jul", raised: 36800 },
  { month: "Aug", raised: 46400 },
];

export const salaryBands: Array<Record<string, string | number>> = [
  { band: "< 25k", jobs: 4 },
  { band: "25–50k", jobs: 9 },
  { band: "50–75k", jobs: 12 },
  { band: "75–100k", jobs: 8 },
  { band: "100–150k", jobs: 6 },
  { band: "150k+", jobs: 3 },
];

export const moderationTrend: Array<Record<string, string | number>> = [
  { month: "Jan", filed: 14, upheld: 6 },
  { month: "Feb", filed: 18, upheld: 8 },
  { month: "Mar", filed: 12, upheld: 5 },
  { month: "Apr", filed: 21, upheld: 9 },
  { month: "May", filed: 16, upheld: 7 },
  { month: "Jun", filed: 19, upheld: 8 },
  { month: "Jul", filed: 15, upheld: 6 },
  { month: "Aug", filed: 11, upheld: 4 },
];

export const bloodStockLevels: Array<Record<string, string | number>> = [
  { group: "A+", units: 26, target: 40 },
  { group: "A−", units: 8, target: 16 },
  { group: "B+", units: 31, target: 40 },
  { group: "B−", units: 6, target: 14 },
  { group: "O+", units: 38, target: 44 },
  { group: "O−", units: 9, target: 18 },
  { group: "AB+", units: 12, target: 16 },
  { group: "AB−", units: 4, target: 10 },
];

export const donationTrend: Array<Record<string, string | number>> = [
  { month: "Jan", donations: 148, requests: 96 },
  { month: "Feb", donations: 162, requests: 108 },
  { month: "Mar", donations: 141, requests: 102 },
  { month: "Apr", donations: 178, requests: 118 },
  { month: "May", donations: 166, requests: 112 },
  { month: "Jun", donations: 194, requests: 126 },
  { month: "Jul", donations: 181, requests: 121 },
  { month: "Aug", donations: 212, requests: 134 },
];

export const eventAttendanceSeries: Array<Record<string, string | number>> = [
  { event: "Reunion", rsvp: 420, attended: 368 },
  { event: "Iftar", rsvp: 310, attended: 289 },
  { event: "Job fair", rsvp: 260, attended: 224 },
  { event: "Golf", rsvp: 84, attended: 79 },
  { event: "Webinar", rsvp: 512, attended: 341 },
  { event: "Gala", rsvp: 180, attended: 172 },
];

export const pointsSeries: Array<Record<string, string | number>> = [
  { week: "W1", points: 120 }, { week: "W2", points: 175 }, { week: "W3", points: 160 },
  { week: "W4", points: 215 }, { week: "W5", points: 190 }, { week: "W6", points: 260 },
  { week: "W7", points: 235 }, { week: "W8", points: 290 },
];

/* Globe geography — chapter hub coordinates + member-city pins */
export interface GeoCity { id: string; city: string; country: string; lat: number; lng: number; members: number; chapter?: boolean }
export const geoCities: GeoCity[] = [
  { id: "g-dhaka", city: "Dhaka", country: "Bangladesh", lat: 23.81, lng: 90.41, members: 4860, chapter: true },
  { id: "g-ctg", city: "Chattogram", country: "Bangladesh", lat: 22.36, lng: 91.78, members: 1840, chapter: true },
  { id: "g-syl", city: "Sylhet", country: "Bangladesh", lat: 24.9, lng: 91.87, members: 1240, chapter: true },
  { id: "g-sin", city: "Singapore", country: "Singapore", lat: 1.35, lng: 103.82, members: 980, chapter: true },
  { id: "g-lon", city: "London", country: "United Kingdom", lat: 51.51, lng: -0.13, members: 860, chapter: true },
  { id: "g-tor", city: "Toronto", country: "Canada", lat: 43.65, lng: -79.38, members: 720, chapter: true },
  { id: "g-nyc", city: "New York", country: "United States", lat: 40.71, lng: -74.01, members: 680 },
  { id: "g-syd", city: "Sydney", country: "Australia", lat: -33.87, lng: 151.21, members: 410 },
  { id: "g-dub", city: "Dubai", country: "UAE", lat: 25.2, lng: 55.27, members: 390 },
  { id: "g-ber", city: "Berlin", country: "Germany", lat: 52.52, lng: 13.4, members: 240, chapter: true },
];

/* ---------------- Courses (network learning) ---------------- */

export const courses: Course[] = [
  { id: "cs-1", title: "Give a talk people remember", subtitle: "Public speaking for engineers and founders", instructorId: "m-004", category: "Communication", level: "Beginner", description: "Priya Rahman has keynoted 40+ alumni and industry events. This course compresses her prep system — structure, story, slides and nerves — into six short lessons you can finish before your next lightning talk.", outcomes: ["Structure a 7-minute lightning talk", "Design slides that carry, not distract", "Handle Q&A with confidence"], prerequisites: [], price: 0, pointsPrice: 0, durationMinutes: 96, enrolled: 412, rating: 4.8, ratingCount: 118, status: "published", updated: "12 Aug 2026", hue: 285, tags: ["speaking", "storytelling"], certificate: false, modules: [
    { id: "cm-1", title: "Before you open the deck", lessons: [{ id: "cl-1", title: "Who is in the room (and what they want)", minutes: 9, kind: "video", free: true }, { id: "cl-2", title: "One message, three beats", minutes: 12, kind: "video" }] },
    { id: "cm-2", title: "Slides that carry", lessons: [{ id: "cl-3", title: "The 1-slide-1-idea rule", minutes: 10, kind: "video" }, { id: "cl-4", title: "Reading: teardown of 3 alumni talks", minutes: 14, kind: "reading" }] },
    { id: "cm-3", title: "Delivery & nerves", lessons: [{ id: "cl-5", title: "Rehearsal loop that works in 3 days", minutes: 11, kind: "video" }, { id: "cl-6", title: "Quiz: match the fix to the symptom", minutes: 8, kind: "quiz" }, { id: "cl-7", title: "Assignment: your 60-second opener", minutes: 15, kind: "assignment" }] },
  ] },
  { id: "cs-2", title: "Interview systems-design sprint", subtitle: "The 45-minute whiteboard, decoded", instructorId: "m-001", category: "Career", level: "Advanced", description: "Amara Osei's hiring-side view of the systems-design round: the four questions every interviewer silently scores, the template answer that fits 80% of prompts, and three full worked examples from payments, feeds and file sync.", outcomes: ["Run a requirements-first design pass", "Score well on trade-offs and failure modes", "Practice with 3 worked prompts"], prerequisites: ["2+ years backend experience recommended"], price: 2500, pointsPrice: 800, durationMinutes: 214, enrolled: 96, rating: 4.9, ratingCount: 41, status: "published", updated: "26 Aug 2026", hue: 168, tags: ["interviews", "systems"], certificate: true, modules: [
    { id: "cm-4", title: "The scoring rubric", lessons: [{ id: "cl-8", title: "What the interviewer is actually grading", minutes: 12, kind: "video", free: true }, { id: "cl-9", title: "Reading: the 4-question rubric", minutes: 9, kind: "reading" }] },
    { id: "cm-5", title: "Worked examples", lessons: [{ id: "cl-10", title: "Payments ledger at 10k TPS", minutes: 31, kind: "video" }, { id: "cl-11", title: "Feed ranking under burst load", minutes: 28, kind: "video" }, { id: "cl-12", title: "File sync with offline clients", minutes: 26, kind: "video" }] },
    { id: "cm-6", title: "Mock round", lessons: [{ id: "cl-13", title: "Quiz: spot the failure mode", minutes: 12, kind: "quiz" }, { id: "cl-14", title: "Assignment: design a poll service", minutes: 45, kind: "assignment" }] },
  ] },
  { id: "cs-3", title: "CV & LinkedIn tune-up", subtitle: "Get past the 6-second scan", instructorId: "m-009", category: "Career", level: "Beginner", description: "Sofia Jensen reviewed 1,400+ alumni CVs through the CV bank. This course is her edit checklist: what to cut, what recruiters actually read, and how to write a headline that survives the ATS.", outcomes: ["Rewrite your CV section by section", "Optimise your LinkedIn headline & About", "Use the CV bank feedback loop"], prerequisites: [], price: 900, pointsPrice: 300, durationMinutes: 84, enrolled: 268, rating: 4.7, ratingCount: 89, status: "published", updated: "19 Jul 2026", hue: 52, tags: ["cv", "linkedin", "career"], certificate: false, modules: [
    { id: "cm-7", title: "The scan test", lessons: [{ id: "cl-15", title: "What 6 seconds of reading looks like", minutes: 8, kind: "video", free: true }, { id: "cl-16", title: "Reading: before/after CV teardown", minutes: 12, kind: "reading" }] },
    { id: "cm-8", title: "Rebuild", lessons: [{ id: "cl-17", title: "Bullets that quantify", minutes: 10, kind: "video" }, { id: "cl-18", title: "LinkedIn headline lab", minutes: 9, kind: "video" }, { id: "cl-19", title: "Assignment: submit your CV to the CV bank", minutes: 20, kind: "assignment" }] },
  ] },
  { id: "cs-4", title: "Volunteer treasurer bootcamp", subtitle: "Association finances without the fear", instructorId: "m-003", category: "Governance", level: "Intermediate", description: "David Kim has audited six alumni associations. Budgets, ledgers, receipts and the AGM pack — everything a volunteer treasurer needs for a clean handover, taught on the actual RUAA tools.", outcomes: ["Run the monthly ledger close", "Prepare an AGM finance pack", "Survive an audit with receipts intact"], prerequisites: ["Basic spreadsheet comfort"], price: 1500, pointsPrice: 500, durationMinutes: 156, enrolled: 44, rating: 4.6, ratingCount: 17, status: "published", updated: "2 Jun 2026", hue: 12, tags: ["finance", "governance"], certificate: true, modules: [
    { id: "cm-9", title: "The ledger is the product", lessons: [{ id: "cl-20", title: "Monthly close in 90 minutes", minutes: 14, kind: "video", free: true }, { id: "cl-21", title: "Reading: RUAA chart of accounts", minutes: 11, kind: "reading" }] },
    { id: "cm-10", title: "Reports people trust", lessons: [{ id: "cl-22", title: "The AGM pack walkthrough", minutes: 18, kind: "video" }, { id: "cl-23", title: "Quiz: is this expense compliant?", minutes: 10, kind: "quiz" }] },
  ] },
  { id: "cs-5", title: "Bangla for the diaspora kitchen", subtitle: "Everyday Bangla through 24 family recipes", instructorId: "m-010", category: "Culture", level: "Beginner", description: "Mei Lin teaches survival Bangla the tasty way — market vocab, kitchen verbs and dinner-table courtesy through 24 recipes contributed by chapter cooks.", outcomes: ["Order at the market in Bangla", "Follow a Bangla recipe card", "30 kitchen verbs you'll actually use"], prerequisites: [], price: 0, pointsPrice: 200, durationMinutes: 132, enrolled: 587, rating: 4.9, ratingCount: 203, status: "published", updated: "8 Aug 2026", hue: 95, tags: ["bangla", "culture", "cooking"], certificate: false, modules: [
    { id: "cm-11", title: "Market runs", lessons: [{ id: "cl-24", title: "Bazar vocab you need on day one", minutes: 9, kind: "video", free: true }, { id: "cl-25", title: "Quiz: name that vegetable", minutes: 7, kind: "quiz" }] },
    { id: "cm-12", title: "Kitchen verbs", lessons: [{ id: "cl-26", title: "Bhuna, kawa, chechra — what they actually mean", minutes: 11, kind: "video" }, { id: "cl-27", title: "Reading: 6 recipe cards, decoded", minutes: 16, kind: "reading" }] },
  ] },
  { id: "cs-6", title: "Ship your first embedded board", subtitle: "From datasheet to blinking LED", instructorId: "m-013", category: "Engineering", level: "Intermediate", description: "Rui Zhang's breadboard-to-PCB path: pick a micro, read the datasheet like a pro, and avoid the ten classic first-board mistakes. Uses the same MCU family as SenzMicro's reference kits.", outcomes: ["Choose an MCU family for your project", "Wire a minimal bring-up board", "Debug with a logic analyzer"], prerequisites: ["Basic C", "Multimeter familiarity"], price: 3200, pointsPrice: 1000, durationMinutes: 248, enrolled: 61, rating: 4.8, ratingCount: 23, status: "published", updated: "30 Aug 2026", hue: 190, tags: ["embedded", "hardware"], certificate: true, modules: [
    { id: "cm-13", title: "Pick the brain", lessons: [{ id: "cl-28", title: "Datasheet speed-reading", minutes: 13, kind: "video", free: true }, { id: "cl-29", title: "Quiz: which MCU for which job?", minutes: 9, kind: "quiz" }] },
    { id: "cm-14", title: "Bring-up", lessons: [{ id: "cl-30", title: "Minimal board, maximal learning", minutes: 22, kind: "video" }, { id: "cl-31", title: "The 10 first-board mistakes", minutes: 16, kind: "video" }, { id: "cl-32", title: "Assignment: blink from your own board", minutes: 40, kind: "assignment" }] },
  ] },
];

export const courseEnrollments: CourseEnrollment[] = [
  { courseId: "cs-2", memberId: "m-009", enrolled: "18 Aug 2026", completedLessons: ["cl-8", "cl-9", "cl-10"], status: "active" },
  { courseId: "cs-5", memberId: "m-009", enrolled: "5 Jul 2026", completedLessons: ["cl-24", "cl-25", "cl-26", "cl-27"], status: "completed", certificateId: "CERT-2026-0141" },
];

export const courseById = (id: string) => courses.find((c) => c.id === id);

/* ---------------- Games (play & earn points) ---------------- */

export const games: GameDef[] = [
  { id: "gm-1", title: "Riverside Legends Quiz", kind: "quiz", description: "Twenty questions on campus lore, jubilee history and famous alumni. Fast streaks earn bonus points.", category: "Alumni trivia", difficulty: "Easy", pointsPerPlay: 15, pointsCap: 45, plays: 1284, likes: 312, hue: 168, status: "live" },
  { id: "gm-2", title: "Founding Year Memory", kind: "memory", description: "Match company founders to their alumni-run companies — 8 pairs, 3 lives.", category: "Brain", difficulty: "Easy", pointsPerPlay: 10, pointsCap: 30, plays: 926, likes: 198, hue: 285, status: "live" },
  { id: "gm-3", title: "Chapter Word Scramble", kind: "word", description: "Unscramble chapter names and campus landmarks before the timer runs out.", category: "Skill", difficulty: "Medium", pointsPerPlay: 12, pointsCap: 36, plays: 715, likes: 154, hue: 52, status: "live" },
  { id: "gm-4", title: "Pin Point Reaction", kind: "reaction", description: "Campus landmarks flash on the map — hit the right one before it fades.", category: "Skill", difficulty: "Hard", pointsPerPlay: 18, pointsCap: 54, plays: 402, likes: 96, hue: 12, status: "live" },
  { id: "gm-5", title: "Batch Typing Sprint", kind: "typing", description: "Type the reunion welcome speech at speed — accuracy multiplies your score.", category: "Skill", difficulty: "Medium", pointsPerPlay: 14, pointsCap: 42, plays: 548, likes: 121, hue: 205, status: "live" },
  { id: "gm-6", title: "Constitution Trivia", kind: "trivia", description: "True/false rounds on the RUAA constitution. Voting members, this is your warm-up.", category: "Alumni trivia", difficulty: "Medium", pointsPerPlay: 16, pointsCap: 48, plays: 261, likes: 58, hue: 12, status: "live" },
  { id: "gm-7", title: "Blood Bank Dash", kind: "reaction", description: "Match donors to blood groups against the clock — coming to the arcade soon.", category: "Brain", difficulty: "Hard", pointsPerPlay: 20, pointsCap: 60, plays: 0, likes: 44, hue: 350, status: "soon" },
  { id: "gm-8", title: "Jobs Pipeline Puzzle", kind: "memory", description: "Order the hiring stages under pressure. Recruiter-approved.", category: "Brain", difficulty: "Medium", pointsPerPlay: 15, pointsCap: 45, plays: 0, likes: 31, hue: 150, status: "soon" },
  { id: "gm-9", title: "Riverside Chess", kind: "chess", description: "Classic chess against a practice computer or a fellow alum — every game sharpens planning and judgement.", category: "Skill duels", difficulty: "Medium", pointsPerPlay: 20, pointsCap: 60, plays: 634, likes: 220, hue: 40, status: "live" },
  { id: "gm-10", title: "Case Chat Duel", kind: "quiz", description: "Head-to-head business case rounds — ranked duels between alumni.", category: "Skill duels", difficulty: "Hard", pointsPerPlay: 22, pointsCap: 66, plays: 0, likes: 87, hue: 265, status: "soon" },
];

/** member-submitted game & quiz ideas — reviewed by the games admin */
export const gameIdeas: GameIdea[] = [
  { id: "gi-1", title: "Startup Financial Trivia", kind: "trivia", category: "Skill", description: "Burn rate, runway, cap tables — rapid true/false rounds for founder-minded alumni.", submittedById: "m-004", date: "22 Aug 2026", status: "new" },
  { id: "gi-2", title: "Mentor Match Memory", kind: "memory", category: "Brain", description: "Match mentors to their advice areas — doubles as a mentorship directory tour.", submittedById: "m-006", date: "25 Aug 2026", status: "approved" },
  { id: "gi-3", title: "Bengali Type Race", kind: "typing", category: "Skill", description: "Typing sprint with Bangla passage — chapter newsletter excerpts.", submittedById: "m-011", date: "28 Aug 2026", status: "new" },
];

/* HR compliance flags — active ones subtract points and stay on member records */
export const bannerTemplates: BannerTemplate[] = [
  { id: "bt-1", name: "Confetti burst", authorId: "m-009", style: "confetti", accent: "#7c5cd6", status: "approved", date: "Aug 2026" },
  { id: "bt-2", name: "Bold type", authorId: "m-001", style: "bold-type", accent: "#1d6fd2", status: "approved", date: "Jul 2026" },
  { id: "bt-3", name: "Quiet ribbon", authorId: "m-006", style: "ribbon", accent: "#2e7d32", status: "pending", date: "31 Aug 2026" },
];

export const complianceFlags: ComplianceFlag[] = [
  { id: "cf-1", memberId: "m-007", reporterId: "m-014", companyId: "co-05", reason: "Interview no-show", note: "Confirmed for panel interview on 12 Aug, did not join and did not respond to two follow-ups.", date: "12 Aug 2026", status: "active", pointsPenalty: 30 },
  { id: "cf-2", memberId: "m-010", reporterId: "m-014", companyId: "co-05", reason: "Left role early", note: "Resigned 5 weeks into a 12-month contract without notice period.", date: "3 Jul 2026", status: "reviewed", pointsPenalty: 50 },
];

export const gameLeaders: GameLeaderEntry[] = [
  { memberId: "m-013", gameId: "gm-1", score: 1900 },
  { memberId: "m-001", gameId: "gm-1", score: 1720 },
  { memberId: "m-009", gameId: "gm-1", score: 1540 },
  { memberId: "m-004", gameId: "gm-2", score: 1420 },
  { memberId: "m-010", gameId: "gm-3", score: 1310 },
  { memberId: "m-005", gameId: "gm-4", score: 980 },
  { memberId: "m-011", gameId: "gm-5", score: 61 },
];

export const gameById = (id: string) => games.find((g) => g.id === id);

/* quiz question banks for the live games */
export const gameQuizBanks: Record<string, { q: string; a: string[]; correct: number }[]> = {
  "gm-1": [
    { q: "Riverside University was founded in…", a: ["1964", "1972", "1981", "1953"], correct: 0 },
    { q: "How many registered alumni does RUAA serve?", a: ["3,400", "8,120", "12,840", "21,000"], correct: 2 },
    { q: "Which fund does the Silver-Jubilee Gala raise for?", a: ["Building fund", "Merit scholarship fund", "Sports fund", "Library fund"], correct: 1 },
    { q: "RUAA's parent network is called…", a: ["Riverside", "Riverline", "Riverside Alumni International", "RU Global"], correct: 0 },
    { q: "The alumni blood-bank responders group answers requests within…", a: ["The hour", "A day", "6 hours", "30 minutes"], correct: 0 },
    { q: "Who is the current RUAA president?", a: ["Amara Osei", "Priya Rahman", "David Kim", "Nadia Chowdhury"], correct: 1 },
    { q: "The jubilee reunion year is…", a: ["2026", "2027", "2028", "2025"], correct: 1 },
    { q: "Which company did Tomás Silva found?", a: ["Delta Systems", "Silva Marine Works", "Northbridge Digital", "Orbit Logistics"], correct: 1 },
    { q: "The Dhaka chapter runners meet at…", a: ["Ramna Park", "Hatirjheel bridge", "Dhanmondi Lake", "Gulshan Park"], correct: 1 },
    { q: "Points can be redeemed in the…", a: ["Rewards bazaar", "Shop", "Finance office", "Games arcade"], correct: 0 },
  ],
  "gm-6": [
    { q: "The executive committee is elected every two years.", a: ["True", "False"], correct: 0 },
    { q: "A motion needs a seconder before it is scheduled for debate.", a: ["True", "False"], correct: 0 },
    { q: "Only life members can vote in general elections.", a: ["True", "False"], correct: 1 },
    { q: "The treasurer must present an audited pack at the AGM.", a: ["True", "False"], correct: 0 },
    { q: "Election results become final immediately after voting closes.", a: ["True", "False"], correct: 1 },
    { q: "Each standing committee must keep minutes.", a: ["True", "False"], correct: 0 },
    { q: "Membership fees are set by the platform, not the association.", a: ["True", "False"], correct: 1 },
    { q: "Quorum for an AGM is 10% of voting members.", a: ["True", "False"], correct: 0 },
  ],
};

/* memory pairs per game */
export const gameMemoryDecks: Record<string, { left: string; right: string }[]> = {
  "gm-2": [
    { left: "Amara Osei", right: "Delta Systems" },
    { left: "Tomás Silva", right: "Silva Marine Works" },
    { left: "Sofia Jensen", right: "Northbridge Digital" },
    { left: "Rui Zhang", right: "SenzMicro" },
    { left: "Priya Rahman", right: "Rahman Energy" },
    { left: "Bilal Haque", right: "Orbit Logistics" },
    { left: "Mei Lin", right: "Chapter Kitchen" },
    { left: "Grace O'Donnell", right: "Harbourline" },
  ],
  "gm-8": [
    { left: "Submitted", right: "Stage 1" },
    { left: "Shortlisted", right: "Stage 2" },
    { left: "Interview", right: "Stage 3" },
    { left: "Offer", right: "Stage 4" },
    { left: "Appointed", right: "Stage 5" },
    { left: "Rejected", right: "Closed" },
    { left: "Withdrawn", right: "Closed" },
    { left: "Screening call", right: "Stage 1b" },
  ],
};

/* word scramble puzzles */
export const gameWordPuzzles: { word: string; hint: string }[] = [
  { word: "HATIRJHEEL", hint: "Dhaka landmark — runners start here" },
  { word: "BANGLADESH", hint: "Home country of the network" },
  { word: "REUNION", hint: "The jubilee event of 2027" },
  { word: "SCHOLARSHIP", hint: "What the gala fund pays for" },
  { word: "MENTORSHIP", hint: "Programme pairing alumni with students" },
  { word: "COMMITTEE", hint: "Group of members running a mandate" },
  { word: "CHAPTER", hint: "Regional branch of the association" },
  { word: "DIRECTORY", hint: "Where every alum can be found" },
  { word: "BLOODBANK", hint: "On-call donor circle" },
  { word: "LEADERBOARD", hint: "Where top points show" },
];

/* reaction game targets: campus/landmark pins */
export const gameReactionTargets: { label: string; lat: number; lng: number }[] = [
  { label: "Riverside Campus", lat: 23.8759, lng: 90.3195 },
  { label: "Hatirjheel", lat: 23.7646, lng: 90.4023 },
  { label: "Banani", lat: 23.7937, lng: 90.4065 },
  { label: "Motijheel", lat: 23.7383, lng: 90.3952 },
  { label: "Tejgaon", lat: 23.7772, lng: 90.3747 },
  { label: "Dhanmondi", lat: 23.7461, lng: 90.3762 },
  { label: "Karnafuli Yard", lat: 22.3569, lng: 91.7832 },
  { label: "Gulshan", lat: 23.7925, lng: 90.4078 },
];

/* typing sprint passage */
export const gameTypingPassage = "Welcome alumni, families and friends to the Silver Jubilee Reunion. Twenty five years of chapters, scholarships, mentorship and memories — and the best is still ahead. Sign the pledge wall, find your batch wall, and keep the network strong.";

/* ---------------- Ads (revenue) ---------------- */

export const adCampaigns: AdCampaign[] = [
  { id: "ad-1", advertiser: "Delta Systems", title: "Hiring platform engineers — hybrid Dhaka", body: "Two senior roles on the payments ledger team. RUAA members get a guaranteed first-round call.", cta: "See openings", ctaTarget: "/jobs", placement: "jobs", hue: 168, emoji: "🛠", impressions: 18400, clicks: 612, cpm: 350, budget: 15000, spent: 6440, starts: "1 Aug 2026", ends: "30 Sep 2026", status: "active", audience: "CSE/EEE alumni, 3+ yrs" },
  { id: "ad-2", advertiser: "Northbridge Digital", title: "Design systems audit — alumni rate", body: "A 2-week audit of your component library and tokens, done by RUAA designers.", cta: "Book the intro call", ctaTarget: "/companies/co-03", placement: "sidebar", hue: 52, emoji: "🎨", impressions: 9200, clicks: 288, cpm: 300, budget: 6000, spent: 2760, starts: "10 Aug 2026", ends: "10 Oct 2026", status: "active", audience: "All members" },
  { id: "ad-3", advertiser: "Silverline Catering", title: "Chapter events, catered", body: "AGM lunches to reunion dinners — RUAA partner pricing for chapter committees.", cta: "View catering menu", ctaTarget: "/companies/co-10", placement: "events", hue: 45, emoji: "🍽", impressions: 12600, clicks: 344, cpm: 280, budget: 12000, spent: 3528, starts: "1 Sep 2026", ends: "31 Dec 2026", status: "active", audience: "Committee members, organisers" },
  { id: "ad-4", advertiser: "Orbit Logistics", title: "Send the reunion kit anywhere in Bangladesh", body: "64-district cold-chain and same-day metro delivery for your merchandise and kits.", cta: "Track a shipment", ctaTarget: "/companies/co-05", placement: "feed-top", hue: 150, emoji: "📦", impressions: 24500, clicks: 701, cpm: 260, budget: 18000, spent: 6370, starts: "15 Jul 2026", ends: "15 Oct 2026", status: "active", audience: "All members" },
  { id: "ad-5", advertiser: "Rahman Energy", title: "Solar for your rooftop — home consultation free", body: "Alumni households get a free feasibility study and partner pricing on installation.", cta: "Book a study", ctaTarget: "/companies/co-02", placement: "public-mid", hue: 12, emoji: "☀", impressions: 48200, clicks: 1105, cpm: 190, budget: 20000, spent: 9158, starts: "1 Jun 2026", ends: "30 Nov 2026", status: "active", audience: "Public site visitors" },
  { id: "ad-6", advertiser: "SenzMicro", title: "Reference firmware kits for students", body: "Sponsor-tickets for final-year project teams — apply through the mentorship programme.", cta: "Apply for a kit", ctaTarget: "/mentorship", placement: "directory", hue: 190, emoji: "🔌", impressions: 7300, clicks: 402, cpm: 400, budget: 9000, spent: 2920, starts: "5 Aug 2026", ends: "5 Feb 2027", status: "paused", audience: "Final-year, students" },
];

export const adRevenueSeries: Array<Record<string, string | number>> = [
  { month: "Apr", ads: 21000, events: 48000, courses: 0, shop: 21000, memberships: 62000 },
  { month: "May", ads: 24500, events: 52000, courses: 4000, shop: 26000, memberships: 60000 },
  { month: "Jun", ads: 26200, events: 31000, courses: 8500, shop: 24500, memberships: 64000 },
  { month: "Jul", ads: 28800, events: 22000, courses: 12500, shop: 28000, memberships: 58000 },
  { month: "Aug", ads: 31400, events: 27000, courses: 15800, shop: 33500, memberships: 66000 },
  { month: "Sep", ads: 34500, events: 41000, courses: 18400, shop: 30200, memberships: 68000 },
];

/* ---------------- AI assistant ---------------- */

export const AI_POINTS_PER_MESSAGE = 2;

export const aiWelcome: AiChatTurn = {
  id: "ai-0",
  role: "assistant",
  text: "I'm the RUAA Assistant — connected to the network's people, events, jobs and courses.\n\nAsk me things like:\n- \"Who in my batch works at Delta Systems?\"\n- \"Draft a committee announcement for the autumn mixer\"\n- \"How close is the gala to its goal?\"\n\nEach message costs 2 points from your rewards balance.",
  date: "Just now",
};

export const aiUsageLog: AiUsageEntry[] = [
  { id: "au-1", memberId: "m-009", kind: "chat", pointsCost: 2, date: "30 Aug 2026", note: "\"Draft a caption for the print fair recap\"" },
  { id: "au-2", memberId: "m-009", kind: "summary", pointsCost: 3, date: "29 Aug 2026", note: "Summarised election thread (12 comments)" },
  { id: "au-3", memberId: "m-001", kind: "chat", pointsCost: 2, date: "28 Aug 2026", note: "\"Interview rubric for a firmware role\"" },
];
