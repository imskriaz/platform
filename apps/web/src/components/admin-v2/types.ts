import type { LucideIcon } from 'lucide-react';

export type AdminScope = 'platform' | 'network' | 'site';

export type AdminNavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  badge?: string;
};

export type ProfileField = {
  id: string;
  label: string;
  key: string;
  type: 'text' | 'textarea' | 'url' | 'date' | 'select' | 'tags';
  source: 'platform' | 'network';
  required: boolean;
  searchable: boolean;
  memberEditable: boolean;
  visibility: 'public' | 'members' | 'connections' | 'private';
  locked?: boolean;
};

export type ProfileSection = {
  id: string;
  label: string;
  description: string;
  source: 'platform' | 'network';
  locked?: boolean;
  fields: ProfileField[];
};

