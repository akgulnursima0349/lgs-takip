"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { BarChart3, BookOpenCheck, CalendarDays, ClipboardList, FileText, Home, LogOut, Menu, MessagesSquare, NotebookPen, Settings, Sun, Target, User } from "lucide-react";
import { useRequireProfile, useSession } from "@/lib/session";
import type { Profile, Role } from "@/lib/types";
import { BaseProvider } from "./base";
import { Loading } from "./ui";

type NavItem = { href: string; label: string; icon: typeof Home; match?: string[]; secondary?: boolean };

const STUDENT_NAV: NavItem[] = [
  { href: "/ogrenci/", label: "Bugün", icon: Sun },
  { href: "/ogrenci/hafta/", label: "Hafta", icon: CalendarDays },
  { href: "/ogrenci/sorular/", label: "Sorular", icon: NotebookPen, match: ["/ogrenci/soru/"] },
  { href: "/ogrenci/denemeler/", label: "Denemeler", icon: FileText, match: ["/deneme/"] },
  { href: "/ogrenci/ben/", label: "Ben", icon: User, match: ["/ogrenci/hedef/"] },
];

export function adultNav(p: Profile): NavItem[] {
  return [
    { href: "/panel/", label: "Ana sayfa", icon: Home },
    { href: "/panel/odevler/", label: "Ödevler", icon: ClipboardList, match: ["/panel/odev/", "/panel/odev-duzenle/"] },
    { href: "/panel/sorular/", label: "Sorular", icon: NotebookPen, match: ["/panel/soru/"] },
    { href: "/panel/denemeler/", label: "Denemeler", icon: FileText, match: ["/deneme/", "/deneme-yukle/"] },
    { href: "/panel/kazanimlar/", label: "Kazanımlar", icon: Target, match: ["/panel/kazanim/"], secondary: true },
    { href: "/panel/dersler/", label: "Ders kayıtları", icon: BookOpenCheck, match: ["/panel/ders-kaydi/"], secondary: true },
    { href: "/panel/raporlar/", label: "Raporlar", icon: BarChart3, secondary: true },
    { href: "/panel/talepler/", label: "Talepler", icon: MessagesSquare, secondary: true },
    { href: "/panel/ayarlar/", label: p.is_admin ? "Ayarlar" : "Hesabım", icon: Settings, secondary: true },
  ];
}

const MORE: NavItem = { href: "/panel/diger/", label: "Diğer", icon: Menu, match: ["/panel/kazanim", "/panel/ders", "/panel/raporlar/", "/panel/talepler/", "/panel/ayarlar/"] };

export function Brand({ small = false }: { small?: boolean }) {
  return (
    <span className={`font-display font-semibold tracking-tight ${small ? "text-lg" : "text-xl"}`}>
      Adım<span className="text-iris"> Adım</span>
    </span>
  );
}

function isActive(pathname: string, item: NavItem) {
  const p = pathname.endsWith("/") ? pathname : pathname + "/";
  if (p === item.href) return true;
  if (item.href !== "/ogrenci/" && item.href !== "/panel/" && p.startsWith(item.href)) return true;
  return (item.match ?? []).some((m) => p.includes(m));
}

function BottomTabs({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="Ana menü">
      <ul className="mx-auto flex max-w-lg">
        {items.map((it) => {
          const active = isActive(pathname, it);
          const Icon = it.icon;
          return (
            <li key={it.href} className="flex-1">
              <Link href={it.href} aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center gap-0.5 py-2 text-xs font-bold ${active ? "text-iris" : "text-mist"}`}>
                <Icon size={22} strokeWidth={active ? 2.4 : 1.8} />
                {it.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Guard({ roles, children }: { roles: Role[]; children: (p: Profile) => ReactNode }) {
  const profile = useRequireProfile(roles);
  if (!profile) return <div className="p-6"><Loading /></div>;
  return <BaseProvider>{children(profile)}</BaseProvider>;
}

export function StudentShell({ children }: { children: ReactNode }) {
  return (
    <Guard roles={["student"]}>
      {() => (
        <div className="min-h-dvh pb-24 md:pb-10">
          <div className="mx-auto max-w-lg px-5 pt-5 md:max-w-2xl">
            <div className="mb-5 hidden items-center justify-between md:flex">
              <Brand small />
              <nav className="flex gap-1" aria-label="Ana menü"><TopLinks items={STUDENT_NAV} /></nav>
            </div>
            {children}
          </div>
          <BottomTabs items={STUDENT_NAV} />
        </div>
      )}
    </Guard>
  );
}

function TopLinks({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return items.map((it) => {
    const active = isActive(pathname, it);
    return (
      <Link key={it.href} href={it.href} aria-current={active ? "page" : undefined}
        className={`rounded-full px-3 py-1.5 text-sm font-bold ${active ? "bg-iris-soft text-iris" : "text-mist hover:text-ink"}`}>
        {it.label}
      </Link>
    );
  });
}

export function AdultShell({ children }: { children: ReactNode }) {
  return (
    <Guard roles={["parent", "teacher"]}>
      {(p) => <AdultFrame profile={p}>{children}</AdultFrame>}
    </Guard>
  );
}

function AdultFrame({ profile, children }: { profile: Profile; children: ReactNode }) {
  const { signOut } = useSession();
  const pathname = usePathname();
  const items = adultNav(profile);
  const roleLabel = profile.role === "teacher" ? "Öğretmen" : profile.is_admin ? "Veli, yönetici" : "Veli";
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[232px_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-paper px-4 py-6 md:flex">
        <div className="px-2"><Brand /></div>
        <nav className="mt-8 flex flex-col gap-1" aria-label="Ana menü">
          {items.map((it) => {
            const active = isActive(pathname, it);
            const Icon = it.icon;
            return (
              <Link key={it.href} href={it.href} aria-current={active ? "page" : undefined}
                className={`flex items-center gap-3 rounded-xl px-3 py-2 font-bold ${active ? "bg-iris-soft text-iris" : "text-mist hover:bg-sky hover:text-ink"}`}>
                <Icon size={19} />{it.label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto border-t border-line px-2 pt-4">
          <p className="font-bold">{profile.display_name}</p>
          <p className="text-sm text-mist">{roleLabel}</p>
          <button type="button" onClick={() => void signOut()} className="btn btn-ghost btn-sm mt-2 -ml-2"><LogOut size={16} />Çıkış yap</button>
        </div>
      </aside>
      <div className="pb-24 md:pb-10">
        <header className="flex items-center justify-between border-b border-line bg-paper px-5 py-3 md:hidden">
          <Brand small />
          <span className="text-sm text-mist">{profile.display_name}</span>
        </header>
        <main className="mx-auto max-w-5xl px-5 pt-6 md:px-10 md:pt-10">{children}</main>
      </div>
      <BottomTabs items={[...items.filter((i) => !i.secondary), MORE]} />
    </div>
  );
}
