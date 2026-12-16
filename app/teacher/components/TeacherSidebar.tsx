
"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { supabase } from "@/lib/supabase";

const menuItems = [
  {
    title: "Dashboard",
    href: "/teacher",
    icon: "⌂",
  },
  {
    title: "My Classes & Subjects",
    href: "/teacher/classes",
    icon: "▦",
  },
  {
    title: "Student Attendance",
    href: "/teacher/attendance",
    icon: "☑",
  },
  {
    title: "Homework & Assignments",
    href: "/teacher/homework",
    icon: "▤",
  },
  {
    title: "Lesson Progress",
    href: "/teacher/lesson-progress",
    icon: "▥",
  },
  {
    title: "Marks & Examinations",
    href: "/teacher/examinations",
    icon: "✎",
  },
  {
    title: "Online Quizzes & Tests",
    href: "/teacher/quizzes",
    icon: "▣",
  },
  {
    title: "My Timetable",
    href: "/teacher/timetable",
    icon: "▦",
  },
  {
    title: "Academic Calendar",
    href: "/teacher/calendar",
    icon: "▧",
  },
  {
    title: "Notifications",
    href: "/teacher/notifications",
    icon: "♧",
  },
];

export default function TeacherSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);
    await supabase.auth.signOut();
    router.replace("/login");
  }

  return (
    <>
      {/* Mobile top bar */}
      <div className="sticky top-0 z-40 flex items-center justify-between border-b bg-white px-4 py-3 lg:hidden">
        <Image
          src="/edify-logo.png"
          alt="Edify"
          width={125}
          height={50}
          className="h-10 w-auto object-contain"
          priority
        />

        <button
          onClick={() => setMobileOpen(!mobileOpen)}
          className="rounded-lg border border-gray-200 px-3 py-2 text-xl text-gray-700"
          aria-label="Toggle navigation"
        >
          {mobileOpen ? "✕" : "☰"}
        </button>
      </div>

      {/* Mobile overlay */}
      {mobileOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-gray-200 bg-white transition-transform duration-300 lg:sticky lg:top-0 lg:z-30 lg:h-screen lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Logo */}
        <div className="flex h-20 shrink-0 items-center justify-center border-b border-gray-100 px-6">
          <Image
            src="/edify-logo.png"
            alt="Edify"
            width={160}
            height={65}
            priority
            className="h-14 w-auto object-contain"
          />
        </div>

        {/* Portal label */}
        <div className="px-6 pb-3 pt-5">
          <p className="text-xs font-bold uppercase tracking-wider text-gray-400">
            Teacher Portal
          </p>
        </div>

        {/* Navigation */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-4">
          {menuItems.map((item) => {
            const active =
              item.href === "/teacher"
                ? pathname === "/teacher"
                : pathname === item.href ||
                  pathname.startsWith(`${item.href}/`);

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 rounded-lg px-4 py-3 text-sm font-medium transition ${
                  active
                    ? "bg-blue-50 text-blue-700"
                    : "text-gray-600 hover:bg-gray-50 hover:text-blue-700"
                }`}
              >
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-md text-lg ${
                    active
                      ? "bg-blue-100 text-blue-700"
                      : "text-gray-500"
                  }`}
                >
                  {item.icon}
                </span>

                <span>{item.title}</span>

                {active && (
                  <span className="ml-auto h-2 w-2 rounded-full bg-blue-600" />
                )}
              </Link>
            );
          })}
        </nav>

        {/* Bottom section */}
        <div className="shrink-0 border-t border-gray-100 p-4">
          <div className="mb-3 rounded-lg bg-blue-50 p-3">
            <p className="text-xs font-semibold text-blue-800">
              Edify ERP
            </p>
            <p className="mt-1 text-xs text-blue-600">
              Teacher Workspace
            </p>
          </div>

          <button
            onClick={handleLogout}
            disabled={loggingOut}
            className="flex w-full items-center gap-3 rounded-lg px-4 py-3 text-sm font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
          >
            <span className="text-lg">⇥</span>
            {loggingOut ? "Signing Out..." : "Sign Out"}
          </button>
        </div>
      </aside>
    </>
  );
}
