#!/usr/bin/env python3
"""Extend data.ts: company kind, member blood/highlight, new flagged member, institute+vendor companies."""
import re

P = "/home/z/my-project/src/proto/data.ts"
src = open(P, encoding="utf-8").read()

# 1) companies: add kind field after name
kind_map = {
    "co-01": "company", "co-02": "company", "co-03": "company", "co-04": "company",
    "co-05": "company", "co-06": "company", "co-07": "company",
    "co-08": "institute", "co-09": "vendor", "co-10": "vendor",
}
def add_kind(m):
    cid = m.group(1)
    k = kind_map.get(cid, "company")
    return m.group(0) + f'kind: "{k}", '
src = re.sub(r'\{ id: "(co-\d+)", name: "[^"]+", ', add_kind, src)

# 2) members: insert bloodGroup / bloodDonor / highlight after name
blood = {
    "m-001": ("O+", True), "m-002": ("A-", False), "m-003": ("B+", False), "m-004": ("AB+", True),
    "m-005": ("O-", True), "m-006": ("A+", False), "m-007": ("B-", True), "m-008": ("O+", False),
    "m-009": ("A+", False), "m-010": ("AB-", False), "m-011": ("O+", True), "m-012": ("A+", False),
    "m-013": ("B+", False), "m-014": ("O-", False), "m-015": ("A+", False),
}
def add_member_fields(m):
    mid = m.group(1)
    bg, donor = blood.get(mid, ("O+", False))
    hl = '"open-to-work"' if mid in ("m-006", "m-011") else "none"
    return m.group(0) + f'bloodGroup: "{bg}", bloodDonor: {str(donor).lower()}, highlight: {hl}, '
src = re.sub(r'\{ id: "(m-\d+)", name: "[^"]+", ', add_member_fields, src)

# 3) new flagged member m-015 — appended as last member
member_close = src.index("\n];", src.index("export const members: Member[] = ["))
m015 = '''  { id: "m-015", name: "Vikram Rao", handle: "vikram-rao", email: "vikram.rao@ruaa.example", phone: "+880 1711-000015", bloodGroup: "A+", bloodDonor: false, highlight: "none", headline: "Data analyst at Metro Retail Group · EEE '13", batch: "2013", dept: "EEE", chapter: "Dhaka", city: "Dhaka", country: "Bangladesh", company: "Metro Retail Group", roleTitle: "Data Analyst", memberType: "Annual member", membershipStatus: "active", plan: "Annual membership", since: "2025", expires: "8 Nov 2026", joinedPlatform: "8 Nov 2025", status: "active", locale: "en", hue: 355, lastActive: "5 d ago", points: 810, level: "Gold", skills: ["SQL", "Python", "Power BI", "Data analytics"], openToWork: true, profileViews: 402, rating: 3.1 },
];'''
src = src[:member_close] + m015 + src[member_close + 3:]

# 4) new companies (institute + vendors) appended to companies array
co_start = src.index("export const companies: Company[] = [")
co_close = src.index("\n];", co_start)
new_companies = '''  { id: "co-08", name: "Riverside University", kind: "institute", categories: ["Academic", "Research"], address: "University Road, Riverside Campus", city: "Dhaka", phone: "+880 2-9661000", email: "alumni@riverside.example", website: "https://riverside.example", contactPerson: "Office of Alumni Affairs", contactPosition: "Registrar", contactType: "Institute", description: "The parent institute of all RUAA members. 38 departments, 22 research centres and the alma mater of 12,840 registered alumni.", associatedMembers: 12840, hue: 220, logo: "RU", social: ["linkedin", "facebook"], map: { x: 52, y: 42 }, status: "verified" },
  { id: "co-09", name: "Bangla Print House", kind: "vendor", categories: ["Printing", "Stationery"], address: "45 Karim Market, Tejgaon", city: "Dhaka", phone: "+880 2-8877654", email: "sales@banglaprint.example", website: "https://banglaprint.example", contactPerson: "Shahin Alam", contactPosition: "Sales Manager", contactType: "Vendor", description: "Printing vendor for event banners, ID cards and the annual reunion kit. A recurring transaction party in the association ledger.", associatedMembers: 0, hue: 20, logo: "BP", social: [], map: { x: 68, y: 36 }, status: "verified" },
  { id: "co-10", name: "Silverline Catering", kind: "vendor", categories: ["Catering", "Events"], address: "17/A Road 5, Dhanmondi", city: "Dhaka", phone: "+880 2-9612345", email: "book@silverline.example", website: "https://silverline.example", contactPerson: "Nusrat Jahan", contactPosition: "Operations Head", contactType: "Vendor", description: "Catering partner for committee meetings, AGM lunches and reunion dinners. Two ledger entries reference their invoices.", associatedMembers: 0, hue: 45, logo: "SC", social: [], map: { x: 54, y: 26 }, status: "pending" },
];'''
src = src[:co_close] + new_companies + src[co_close + 3:]

open(P, "w", encoding="utf-8").write(src)
print("OK: kinds, member fields, m-015, co-08..co-10")
