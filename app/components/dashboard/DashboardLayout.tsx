
"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { supabase } from "@/lib/supabase";
import DashboardSidebar, {
  type DashboardMenuGroup,
  type DashboardTheme,
} from "./DashboardSidebar";

type DashboardLayoutProps = {
  portalLabel: string;
  userName: string;
  schoolName?: string;
  groups: DashboardMenuGroup[];
  children: ReactNode;
  onSignOut: () => void | Promise<void>;
  theme?: DashboardTheme;
};

const themeStyles: Record<
  DashboardTheme,
  {
    avatar: string;
    profileText: string;
  }
> = {
  admin: {
    avatar: "bg-blue-100 text-[#07386B]",
    profileText: "text-[#07386B]",
  },
  teacher: {
    avatar: "bg-purple-100 text-[#50118A]",
    profileText: "text-[#50118A]",
  },
  parent: {
    avatar: "bg-green-100 text-[#086333]",
    profileText: "text-[#086333]",
  },
  student: {
    avatar: "bg-orange-100 text-[#C45108]",
    profileText: "text-[#C45108]",
  },
};

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
}

export default function DashboardLayout({
  portalLabel,
  userName,
  schoolName = "Institution Workspace",
  groups,
  children,
  onSignOut,
  theme = "admin",
}: DashboardLayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const pathname = usePathname();
  const styles = themeStyles[theme];

  // Close the mobile sidebar whenever the user navigates to another page.
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const loadUnreadCount = useCallback(async () => {
    if (theme !== "parent") return;

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        setUnreadCount(0);
        return;
      }

      const { count, error } = await supabase
        .from("announcement_recipients")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .eq("is_read", false);

      if (error) {
        console.error("Unable to load unread notifications:", error);
        return;
      }

      setUnreadCount(count ?? 0);
    } catch (error) {
      console.error("Notification count error:", error);
    }
  }, [theme]);

  useEffect(() => {
    if (theme === "parent") {
      void loadUnreadCount();
    }
  }, [theme, pathname, loadUnreadCount]);

  const handleSignOut = async () => {
    if (loggingOut) return;

    setLoggingOut(true);

    try {
      await onSignOut();
    } catch (error) {
      console.error("Sign out failed:", error);
      setLoggingOut(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F3F6FC] lg:flex">
      <DashboardSidebar
        portalLabel={portalLabel}
        schoolName={schoolName}
        groups={groups}
        mobileOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
        onSignOut={handleSignOut}
        loggingOut={loggingOut}
        theme={theme}
      />

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex h-[76px] items-center justify-between border-b border-slate-200/80 bg-white/95 px-4 shadow-[0_2px_12px_rgba(15,23,42,0.03)] backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3 sm:gap-5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileOpen}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-700 transition hover:bg-slate-50 lg:hidden"
            >
              <span className="text-xl leading-none">☰</span>
            </button>

            <Image
              src="/edify-logo.png"
              alt="Edify"
              width={180}
              height={65}
              priority
              className="h-auto max-h-[54px] w-[135px] object-contain sm:w-[155px]"
            />
          </div>

          <div className="flex shrink-0 items-center gap-3">
            {theme === "parent" && (
              <Link
                href="/parent/notifications"
                aria-label={
                  unreadCount > 0
                    ? `${unreadCount} unread notifications`
                    : "Notifications"
                }
                title="Notifications"
                className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-green-100 bg-green-50 text-[#086333] transition hover:bg-green-100"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="21"
                  height="21"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
                  <path d="M10 21h4" />
                </svg>

                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-white bg-red-500 px-1 text-[10px] font-bold leading-none text-white">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </Link>
            )}

            <div className="hidden items-center gap-3 rounded-full border border-slate-200 bg-white py-1.5 pl-1.5 pr-4 sm:flex">
              <div
                className={`flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold ${styles.avatar}`}
              >
                {getInitials(userName) || "U"}
              </div>

              <div className="min-w-0">
                <p className="max-w-[150px] truncate text-sm font-bold text-slate-800">
                  {userName}
                </p>

                <p className={`text-[11px] font-medium ${styles.profileText}`}>
                  {portalLabel}
                </p>
              </div>
            </div>
          </div>
        </header>

        <main className="mx-auto min-h-[calc(100vh-76px)] w-full max-w-[1600px] p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
