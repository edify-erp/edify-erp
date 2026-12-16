
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type DashboardMenuItem = {
  label: string;
  href: string;
};

export type DashboardMenuGroup = {
  label: string;
  items: DashboardMenuItem[];
};

export type DashboardTheme = "admin" | "teacher" | "parent" | "student";

type DashboardSidebarProps = {
  portalLabel: string;
  schoolName: string;
  groups: DashboardMenuGroup[];
  mobileOpen: boolean;
  onClose: () => void;
  onSignOut: () => void;
  loggingOut?: boolean;
  theme?: DashboardTheme;
};

const themes: Record<
  DashboardTheme,
  {
    background: string;
    active: string;
    hover: string;
    accent: string;
    footer: string;
  }
> = {
  admin: {
    background: "bg-gradient-to-b from-[#07386B] to-[#05294F]",
    active: "bg-[#1876D2] text-white shadow-lg shadow-blue-950/20",
    hover: "hover:bg-white/10",
    accent: "text-blue-200",
    footer: "border-white/15",
  },
  teacher: {
    background: "bg-gradient-to-b from-[#50118A] to-[#31085D]",
    active: "bg-[#9148D5] text-white shadow-lg shadow-purple-950/20",
    hover: "hover:bg-white/10",
    accent: "text-purple-200",
    footer: "border-white/15",
  },
  parent: {
    background: "bg-gradient-to-b from-[#086333] to-[#034522]",
    active: "bg-[#27B85D] text-white shadow-lg shadow-green-950/20",
    hover: "hover:bg-white/10",
    accent: "text-green-200",
    footer: "border-white/15",
  },
  student: {
    background: "bg-gradient-to-b from-[#C45108] to-[#963B04]",
    active: "bg-[#F58B28] text-white shadow-lg shadow-orange-950/20",
    hover: "hover:bg-white/10",
    accent: "text-orange-200",
    footer: "border-white/15",
  },
};

function getMenuSymbol(label: string) {
  const value = label.toLowerCase();

  if (value.includes("dashboard")) return "⌂";
  if (value.includes("student") || value.includes("child")) return "♙";
  if (value.includes("teacher")) return "♟";
  if (value.includes("class")) return "▦";
  if (value.includes("attendance")) return "✓";
  if (value.includes("fee") || value.includes("payment")) return "₹";
  if (value.includes("exam") || value.includes("mark")) return "▤";
  if (value.includes("homework") || value.includes("assignment")) return "✎";
  if (value.includes("lesson")) return "▣";
  if (value.includes("timetable")) return "◷";
  if (value.includes("calendar")) return "▦";
  if (value.includes("notification")) return "♢";
  if (value.includes("communication")) return "☏";
  if (value.includes("report")) return "▥";
  if (value.includes("setting")) return "⚙";
  if (value.includes("staff") || value.includes("hr")) return "♧";
  if (value.includes("result")) return "★";
  if (value.includes("material")) return "▤";
  if (value.includes("achievement")) return "♜";

  return "•";
}

export default function DashboardSidebar({
  portalLabel,
  schoolName,
  groups,
  mobileOpen,
  onClose,
  onSignOut,
  loggingOut = false,
  theme = "admin",
}: DashboardSidebarProps) {
  const pathname = usePathname();
  const colors = themes[theme];

  function handleNavigationClick() {
    if (mobileOpen) {
      onClose();
    }
  }

  return (
    <>
      {mobileOpen && (
        <button
          type="button"
          aria-label="Close navigation menu"
          onClick={onClose}
          className="fixed inset-0 z-40 cursor-default bg-slate-950/50 backdrop-blur-[2px] lg:hidden"
        />
      )}

      <aside
        id="dashboard-sidebar"
        className={`fixed inset-y-0 left-0 z-50 flex h-screen w-[270px] flex-col overflow-hidden text-white shadow-2xl transition-transform duration-300 pointer-events-auto lg:sticky lg:top-0 lg:left-auto lg:z-30 lg:h-screen lg:shrink-0 lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        } ${colors.background}`}
      >
        <div className="pointer-events-none absolute -bottom-20 -left-16 h-64 w-64 rounded-full border-[28px] border-white/[0.06]" />
        <div className="pointer-events-none absolute bottom-10 -right-24 h-56 w-56 rounded-full border-[24px] border-white/[0.05]" />

        <div className="relative z-10 flex min-h-[125px] flex-col justify-center border-b border-white/10 px-5 py-5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="mb-2 text-[9px] font-bold uppercase tracking-[0.22em] text-white/55">
                Institution
              </p>

              <h2 className="break-words text-lg font-bold leading-snug tracking-wide text-white">
                {schoolName}
              </h2>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close navigation"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xl text-white/80 hover:bg-white/10 lg:hidden"
            >
              ×
            </button>
          </div>
        </div>

        <div className="relative z-10 px-5 pb-2 pt-5">
          <p
            className={`text-[10px] font-bold uppercase tracking-[0.2em] ${colors.accent}`}
          >
            {portalLabel}
          </p>
        </div>

        <nav
          aria-label={`${portalLabel} navigation`}
          className="relative z-10 flex min-h-0 flex-1 flex-col space-y-5 overflow-y-auto overscroll-contain px-3 pb-5 pt-2 pointer-events-auto"
        >
          {groups.map((group, groupIndex) => (
            <div key={`${group.label}-${groupIndex}`} className="relative">
              {group.label !== "Overview" && (
                <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-white/45">
                  {group.label}
                </p>
              )}

              <div className="space-y-1">
                {group.items.map((item) => {
                  const itemPath = item.href.split(/[?#]/)[0] || "/";
                  const isDashboard =
                    item.label.trim().toLowerCase() === "dashboard";

                  // Anchor links such as /teacher#today-timetable
                  // are navigation shortcuts, not separate active pages.
                  const isActive =
                    !item.href.includes("#") &&
                    (pathname === itemPath ||
                      (!isDashboard &&
                        itemPath !== "/" &&
                        pathname.startsWith(`${itemPath}/`)));

                  return (
                    <Link
                      key={`${item.label}-${item.href}`}
                      href={item.href}
                      onClick={handleNavigationClick}
                      aria-current={isActive ? "page" : undefined}
                      className={`group relative flex min-h-[44px] w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-semibold transition-colors duration-200 ${
                        isActive
                          ? colors.active
                          : `text-white/85 ${colors.hover} hover:text-white`
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-lg ${
                          isActive
                            ? "bg-white/15 text-white"
                            : "text-white/75 group-hover:bg-white/10 group-hover:text-white"
                        }`}
                      >
                        {getMenuSymbol(item.label)}
                      </span>

                      <span className="min-w-0 flex-1 truncate">
                        {item.label}
                      </span>

                      {isActive && (
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 shrink-0 rounded-full bg-white"
                        />
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className={`relative z-10 shrink-0 border-t p-4 ${colors.footer}`}>
          <button
            type="button"
            onClick={onSignOut}
            disabled={loggingOut}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold text-white/90 transition hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-lg">
              ↪
            </span>

            {loggingOut ? "Signing out..." : "Sign Out"}
          </button>

          <p className="mt-2 text-center text-[10px] tracking-wide text-white/45">
            Edify ERP · Workspace
          </p>
        </div>
      </aside>
    </>
  );
}
