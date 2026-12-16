
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import DashboardLayout from "@/app/components/dashboard/DashboardLayout";
import type { DashboardMenuGroup } from "@/app/components/dashboard/DashboardSidebar";

type TimetableEntry = {
  id: string;
  day_of_week: string | number;
  start_time: string | null;
  end_time: string | null;
  period_no: number | null;
  room: string | null;
  room_no: string | null;
  class_id: string;
  section_id: string;
  subject_id: string;
};

type TimetableRow = TimetableEntry & {
  class_name: string;
  section_name: string;
  subject_name: string;
  subject_code: string;
};

const menuGroups: DashboardMenuGroup[] = [
  {
    label: "TEACHING",
    items: [
      { label: "Dashboard", href: "/teacher" },
      { label: "My Timetable", href: "/teacher/timetable" },
      { label: "Attendance", href: "/teacher/attendance" },
      { label: "Homework", href: "/teacher/homework" },
      { label: "Online Tests", href: "/teacher/quizzes" },
    ],
  },
];

const days = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

function getDayName(value: string | number) {
  if (typeof value === "number") {
    return days[value] ?? `Day ${value}`;
  }

  const normalized = value.trim();

  if (/^\d+$/.test(normalized)) {
    return days[Number(normalized)] ?? `Day ${normalized}`;
  }

  return normalized.charAt(0).toUpperCase() + normalized.slice(1).toLowerCase();
}

function dayOrder(value: string | number) {
  const day = getDayName(value).toLowerCase();
  return days.findIndex((item) => item.toLowerCase() === day);
}

function formatTime(value: string | null) {
  if (!value) return "—";

  const match = value.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return value;

  const hour = Number(match[1]);
  const minute = match[2];
  const suffix = hour >= 12 ? "PM" : "AM";
  const formattedHour = hour % 12 || 12;

  return `${formattedHour}:${minute} ${suffix}`;
}

export default function TeacherTimetablePage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [userName, setUserName] = useState("Teacher");
  const [schoolName, setSchoolName] = useState("Edify ERP");
  const [academicYear, setAcademicYear] = useState("");
  const [entries, setEntries] = useState<TimetableRow[]>([]);
  const [error, setError] = useState("");
  const [selectedDay, setSelectedDay] = useState("All");

  const loadTimetable = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      // 1. Get logged-in user
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        router.replace("/login");
        return;
      }

      // 2. Check profile and password status
      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("id, full_name, must_change_password")
        .eq("id", user.id)
        .maybeSingle();

      if (profileError) throw profileError;

      if (profile?.must_change_password) {
        router.replace("/change-password");
        return;
      }

      // 3. Find teacher's staff record
      const { data: staff, error: staffError } = await supabase
        .from("staff")
        .select("id, institution_id, full_name")
        .eq("user_id", user.id)
        .eq("is_active", true)
        .eq("is_archived", false)
        .maybeSingle();

      if (staffError) throw staffError;

      if (!staff) {
        setError(
          "Your active teacher profile could not be found. Please contact your institution administrator."
        );
        return;
      }

      setUserName(staff.full_name || profile?.full_name || "Teacher");

      // 4. Load institution name
      const { data: institution, error: institutionError } = await supabase
        .from("institutions")
        .select("name")
        .eq("id", staff.institution_id)
        .maybeSingle();

      if (!institutionError && institution?.name) {
        setSchoolName(institution.name);
      }

      // 5. Find current academic year
      const { data: year, error: yearError } = await supabase
        .from("academic_years")
        .select("id, name")
        .eq("institution_id", staff.institution_id)
        .eq("is_current", true)
        .maybeSingle();

      if (yearError) throw yearError;

      if (!year) {
        setAcademicYear("No current academic year");
        setEntries([]);
        return;
      }

      setAcademicYear(year.name);

      // 6. Load this teacher's timetable entries
      const { data: timetable, error: timetableError } = await supabase
        .from("timetable_entries")
        .select(
          "id, day_of_week, start_time, end_time, period_no, room, room_no, class_id, section_id, subject_id"
        )
        .eq("institution_id", staff.institution_id)
        .eq("academic_year_id", year.id)
        .eq("teacher_id", staff.id);

      if (timetableError) throw timetableError;

      if (!timetable || timetable.length === 0) {
        setEntries([]);
        return;
      }

      // 7. Load related class, section and subject information
      const classIds = [...new Set(timetable.map((item) => item.class_id))];
      const sectionIds = [...new Set(timetable.map((item) => item.section_id))];
      const subjectIds = [...new Set(timetable.map((item) => item.subject_id))];

      const [classesResult, sectionsResult, subjectsResult] =
        await Promise.all([
          supabase.from("classes").select("id, name").in("id", classIds),
          supabase.from("sections").select("id, name").in("id", sectionIds),
          supabase.from("subjects").select("id, name, code").in("id", subjectIds),
        ]);

      if (classesResult.error) throw classesResult.error;
      if (sectionsResult.error) throw sectionsResult.error;
      if (subjectsResult.error) throw subjectsResult.error;

      const classMap = new Map(
        (classesResult.data || []).map((item) => [item.id, item.name])
      );

      const sectionMap = new Map(
        (sectionsResult.data || []).map((item) => [item.id, item.name])
      );

      const subjectMap = new Map(
        (subjectsResult.data || []).map((item) => [item.id, item])
      );

      // 8. Combine timetable with related names
      const rows: TimetableRow[] = timetable.map((item) => {
        const subject = subjectMap.get(item.subject_id);

        return {
          ...item,
          class_name: classMap.get(item.class_id) || "Class unavailable",
          section_name: sectionMap.get(item.section_id) || "Section unavailable",
          subject_name: subject?.name || "Subject unavailable",
          subject_code: subject?.code || "",
        };
      });

      rows.sort((a, b) => {
        const dayDifference = dayOrder(a.day_of_week) - dayOrder(b.day_of_week);

        if (dayDifference !== 0) return dayDifference;

        return (
          (a.period_no ?? 999) - (b.period_no ?? 999) ||
          (a.start_time || "").localeCompare(b.start_time || "")
        );
      });

      setEntries(rows);
    } catch (err) {
      console.error("Teacher timetable error:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load your timetable. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadTimetable();
  }, [loadTimetable]);

  const availableDays = useMemo(() => {
    return days.filter((day) =>
      entries.some(
        (entry) => getDayName(entry.day_of_week).toLowerCase() === day.toLowerCase()
      )
    );
  }, [entries]);

  const filteredEntries = useMemo(() => {
    if (selectedDay === "All") return entries;

    return entries.filter(
      (entry) =>
        getDayName(entry.day_of_week).toLowerCase() ===
        selectedDay.toLowerCase()
    );
  }, [entries, selectedDay]);

  const groupedEntries = useMemo(() => {
    return days
      .map((day) => ({
        day,
        entries: filteredEntries.filter(
          (entry) =>
            getDayName(entry.day_of_week).toLowerCase() === day.toLowerCase()
        ),
      }))
      .filter((group) => group.entries.length > 0);
  }, [filteredEntries]);

  const totalPeriods = entries.length;
  const totalClasses = new Set(
    entries.map((entry) => `${entry.class_id}-${entry.section_id}`)
  ).size;
  const totalSubjects = new Set(entries.map((entry) => entry.subject_id)).size;

  return (
    <DashboardLayout
      portalLabel="TEACHER PORTAL"
      userName={userName}
      schoolName={schoolName}
      groups={menuGroups}
      theme="teacher"
      onSignOut={async () => {
        await supabase.auth.signOut();
        router.replace("/login");
      }}
    >
      <div className="mx-auto w-full max-w-7xl space-y-6">
        {/* Page heading */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.16em] text-purple-600">
              Teaching Schedule
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              My Timetable
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              View your assigned classes, subjects and teaching periods.
            </p>
            {academicYear && (
              <p className="mt-2 text-sm font-medium text-purple-700">
                Academic Year: {academicYear}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={loadTimetable}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-purple-200 bg-white px-4 py-2.5 text-sm font-semibold text-purple-700 shadow-sm transition hover:bg-purple-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span>↻</span>
            Refresh Timetable
          </button>
        </div>

        {/* Loading */}
        {loading && (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
            <div className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-purple-100 border-t-purple-600" />
            <p className="mt-4 text-sm font-medium text-slate-600">
              Loading your timetable...
            </p>
          </div>
        )}

        {/* Error */}
        {!loading && error && (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-5">
            <h2 className="font-semibold text-red-800">
              Unable to load timetable
            </h2>
            <p className="mt-2 text-sm text-red-700">{error}</p>
            <button
              type="button"
              onClick={loadTimetable}
              className="mt-4 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800"
            >
              Try Again
            </button>
          </div>
        )}

        {!loading && !error && (
          <>
            {/* Summary cards */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-purple-100 bg-white p-5 shadow-sm">
                <p className="text-sm font-medium text-slate-500">
                  Weekly Periods
                </p>
                <p className="mt-2 text-3xl font-bold text-purple-700">
                  {totalPeriods}
                </p>
              </div>

              <div className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm">
                <p className="text-sm font-medium text-slate-500">
                  Classes & Sections
                </p>
                <p className="mt-2 text-3xl font-bold text-blue-700">
                  {totalClasses}
                </p>
              </div>

              <div className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm">
                <p className="text-sm font-medium text-slate-500">
                  Subjects
                </p>
                <p className="mt-2 text-3xl font-bold text-emerald-700">
                  {totalSubjects}
                </p>
              </div>
            </div>

            {/* Day filters */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedDay("All")}
                  className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
                    selectedDay === "All"
                      ? "bg-purple-700 text-white shadow-sm"
                      : "bg-slate-100 text-slate-600 hover:bg-purple-50 hover:text-purple-700"
                  }`}
                >
                  All Days
                </button>

                {availableDays.map((day) => (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setSelectedDay(day)}
                    className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
                      selectedDay === day
                        ? "bg-purple-700 text-white shadow-sm"
                        : "bg-slate-100 text-slate-600 hover:bg-purple-50 hover:text-purple-700"
                    }`}
                  >
                    {day}
                  </button>
                ))}
              </div>
            </div>

            {/* Empty state */}
            {entries.length === 0 && (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-purple-50 text-3xl">
                  📅
                </div>
                <h2 className="mt-4 text-lg font-bold text-slate-800">
                  No timetable entries found
                </h2>
                <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
                  No timetable periods are currently assigned to your teacher
                  account for the current academic year. Please contact your
                  administrator if this is unexpected.
                </p>
              </div>
            )}

            {/* Timetable */}
            {groupedEntries.map((group) => (
              <section
                key={group.day}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
              >
                <div className="flex items-center justify-between border-b border-slate-100 bg-purple-50/70 px-5 py-4">
                  <div>
                    <h2 className="text-lg font-bold text-purple-900">
                      {group.day}
                    </h2>
                    <p className="mt-0.5 text-xs text-purple-600">
                      {group.entries.length} teaching period
                      {group.entries.length !== 1 ? "s" : ""}
                    </p>
                  </div>
                  <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-purple-700">
                    {group.entries.length} Periods
                  </span>
                </div>

                <div className="divide-y divide-slate-100">
                  {group.entries.map((entry, index) => (
                    <div
                      key={entry.id}
                      className="grid grid-cols-1 gap-3 px-5 py-4 transition hover:bg-slate-50 sm:grid-cols-[90px_1fr_auto] sm:items-center"
                    >
                      <div>
                        <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
                          Period
                        </p>
                        <p className="mt-1 text-lg font-bold text-purple-800">
                          {entry.period_no ?? index + 1}
                        </p>
                      </div>

                      <div className="min-w-0">
                        <h3 className="font-semibold text-slate-900">
                          {entry.subject_name}
                        </h3>
                        {entry.subject_code && (
                          <p className="mt-0.5 text-xs text-slate-400">
                            {entry.subject_code}
                          </p>
                        )}
                        <p className="mt-1 text-sm text-slate-600">
                          {entry.class_name} · Section {entry.section_name}
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-2 sm:justify-end">
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700">
                          <span>◷</span>
                          {formatTime(entry.start_time)} –{" "}
                          {formatTime(entry.end_time)}
                        </span>

                        {(entry.room || entry.room_no) && (
                          <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
                            <span>⌖</span>
                            {entry.room || entry.room_no}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))}

            {/* Footer note */}
            {entries.length > 0 && (
              <p className="text-center text-xs text-slate-400">
                This timetable displays the periods assigned to your teacher
                account. Contact your administrator for timetable corrections.
              </p>
            )}
          </>
        )}
      </div>
    </DashboardLayout>
  );
}