import { Award, BarChart3, BookOpen, ClipboardList, FolderTree, GraduationCap, LayoutDashboard, Megaphone, NotebookPen, Package, ScrollText, ShieldCheck, Sparkles, Trophy, User, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { UserRole } from '@/types/api';

export interface NavigationItem {
  label: string;
  to: string;
  icon: LucideIcon;
  /** When set, only these roles see the item. */
  roles?: UserRole[];
}

/** Primary sidebar navigation. New sections are added here as sprints land. */
export const NAVIGATION_ITEMS: NavigationItem[] = [
  { label: 'Dashboard', to: '/', icon: LayoutDashboard },
  { label: 'Courses', to: '/courses', icon: BookOpen },
  { label: 'My Courses', to: '/my-courses', icon: GraduationCap, roles: ['instructor', 'admin'] },
  { label: 'My Learning', to: '/my-learning', icon: GraduationCap },
  { label: 'Quizzes', to: '/quizzes', icon: ClipboardList },
  { label: 'AI Assistant', to: '/assistant', icon: Sparkles },
  { label: 'Certificates', to: '/certificates', icon: Award },
  { label: 'Achievements', to: '/achievements', icon: Trophy },
  { label: 'My Notes', to: '/my-notes', icon: NotebookPen, roles: ['student'] },
  { label: 'My Bundles', to: '/my-bundles', icon: Package, roles: ['student'] },
  { label: 'Social Publisher', to: '/admin/social-publisher', icon: Megaphone, roles: ['admin'] },
  { label: 'Course Review', to: '/admin/courses', icon: ShieldCheck, roles: ['admin'] },
  { label: 'Admin Dashboard', to: '/admin/dashboard', icon: BarChart3, roles: ['admin'] },
  { label: 'Users', to: '/admin/users', icon: Users, roles: ['admin'] },
  { label: 'Audit Log', to: '/admin/audit-logs', icon: ScrollText, roles: ['admin'] },
  { label: 'Categories', to: '/admin/categories', icon: FolderTree, roles: ['admin'] },
  { label: 'Course Analytics', to: '/instructor/analytics', icon: BarChart3, roles: ['instructor', 'admin'] },
  { label: 'Profile', to: '/profile', icon: User },
];
