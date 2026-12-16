
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  CheckCircle2,
  XCircle,
  Clock3,
  BookOpen,
  RefreshCw,
  ClipboardCheck,
  GraduationCap,
} from "lucide-react";

import { supabase } from "@/lib/supabase";
import DashboardLayout from "@/app/components/dashboard/DashboardLayout";
import type { DashboardMenuGroup } from "@/app/components/dashboard/DashboardSidebar";

type TimetableEntry = {
  id: string;
  subject_id: string;
};

type ScheduledLesson = {
  id: string;
  timetable_entry_id: string;
  lesson_date: string;
  start_time: string | null;
  end_time: string | null;
};

type AttendanceRecord = {
  id: string;
  lesson_id: string;
  status: string;
  marked_at: string | null;
};

type Subject = {
  id: string;
  name: string;
};

type AttendanceStatus = "present" | "absent" | "not_marked";

type AttendanceLesson = {
  id: string;
  lesson_date: string;
  start_time: string | null;
  end_time: string | null;
  subject_name: string;
  status: AttendanceStatus;
};

type AttendanceDay = {
  date: string;
  lessons: AttendanceLesson[];
  status: AttendanceStatus;
};

const menuGroups: DashboardMenuGroup[] = [
  {
    label: "STUDENT PORTAL",
    items: [
      { label: "Dashboard", href: "/student" },
      { label: "My Profile", href: "/student/profile" },
      { label: "Timetable", href: "/student/timetable" },
      { label: "Attendance", href: "/student/attendance" },
      { label: "Results", href: "/student/results" },
      { label: "Homework", href: "/student/homework" },
      { label: "Study Materials", href: "/student/study-materials" },
      { label: "Online Tests", href: "/student/online-tests" },
      { label: "Academic Calendar", href: "/student/academic-calendar" },
      { label: "Fee Details", href: "/student/fee-details" },
      { label: "Notifications", href: "/student/notifications" },
    ],
  },
];

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function getMonthRange(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);

  const isLeapYear =
    year % 400 === 0 || (year % 4 === 0 && year % 100 !== 0);

  const daysInMonth = [
    31,
    isLeapYear ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ];

  const lastDay = daysInMonth[monthNumber - 1] || 31;

  return {
    startDate: `${month}-01`,
    endDate: `${month}-${String(lastDay).padStart(2, "0")}`,
  };
}

function getMonthLabel(month: string) {
  if (!month) return "";

  const [year, monthNumber] = month.split("-").map(Number);

  return `${MONTH_NAMES[monthNumber - 1] || ""} ${year}`;
}

function formatDate(value: string) {
  const [year, month, day] = value.slice(0, 10).split("-");

  if (!year || !month || !day) return value;

  const monthName = MONTH_NAMES[Number(month) - 1];

  if (!monthName) return value;

  return `${day} ${monthName} ${year}`;
}

function formatTime(value: string | null) {
  if (!value) return "—";

  const [hoursText, minutesText] = value.split(":");
  const hours = Number(hoursText);
  const minutes = Number(minutesText || 0);

  if (
    Number.isNaN(hours) ||
    Number.isNaN(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return value;
  }

  const period = hours >= 12 ? "PM" : "AM";
  const displayHours = hours % 12 || 12;

  return `${String(displayHours).padStart(2, "0")}:${String(
    minutes
  ).padStart(2, "0")} ${period}`;
}

function normalizeStatus(status: string | null | undefined): AttendanceStatus {
  const value = String(status || "").trim().toLowerCase();

  if (value === "present") return "present";
  if (value === "absent") return "absent";

  return "not_marked";
}

function StatusBadge({ status }: { status: AttendanceStatus }) {
  if (status === "present") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-green-50 px-3 py-1.5 text-xs font-semibold text-green-700">
        <CheckCircle2 size={14} />
        Present
      </span>
    );
  }

  if (status === "absent") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700">
        <XCircle size={14} />
        Absent
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">
      <Clock3 size={14} />
      Not Marked
    </span>
  );
}

export default function StudentAttendancePage() {
  const router = useRouter();

  const [userName, setUserName] = useState("Student");
  const [institutionName, setInstitutionName] = useState("");
  const [className, setClassName] = useState("Not assigned");
  const [sectionName, setSectionName] = useState("Not assigned");
  const [academicYearName, setAcademicYearName] = useState("");

  const [currentMonth, setCurrentMonth] = useState("");
  const [selectedMonth, setSelectedMonth] = useState("");

  const [attendanceDays, setAttendanceDays] = useState<AttendanceDay[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Get current month after mounting, never during render.
  useEffect(() => {
    const now = new Date();

    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");

    const current = `${year}-${month}`;

    setCurrentMonth(current);
    setSelectedMonth(current);
  }, []);

  const loadAttendance = useCallback(async () => {
    if (!selectedMonth) return;

    setLoading(true);
    setError("");

    try {
      // 1. Verify logged-in user.
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        router.replace("/login");
        return;
      }

      // 2. Load profile.
      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("id, full_name, must_change_password")
        .eq("id", user.id)
        .single();

      if (profileError) throw profileError;

      if (profile?.must_change_password) {
        router.replace("/change-password");
        return;
      }

      setUserName(profile?.full_name || "Student");

      // 3. Verify student membership.
      const { data: memberships, error: membershipError } = await supabase
        .from("institution_memberships")
        .select("institution_id, role")
        .eq("user_id", user.id)
        .eq("role", "college_student");

      if (membershipError) throw membershipError;

      if (!memberships || memberships.length !== 1) {
        throw new Error(
          "Your student account does not have exactly one valid institution membership."
        );
      }

      const institutionId = memberships[0].institution_id;

      // 4. Load institution.
      const { data: institution, error: institutionError } = await supabase
        .from("institutions")
        .select("name")
        .eq("id", institutionId)
        .single();

      if (institutionError) throw institutionError;

      setInstitutionName(institution.name || "");

      // 5. Load student.
      const { data: student, error: studentError } = await supabase
        .from("students")
        .select("id, full_name, is_active")
        .eq("institution_id", institutionId)
        .eq("user_id", user.id)
        .single();

      if (studentError) throw studentError;

      if (!student.is_active) {
        throw new Error("Your student account is currently inactive.");
      }

      // 6. Load current academic year.
      const { data: academicYear, error: yearError } = await supabase
        .from("academic_years")
        .select("id, name")
        .eq("institution_id", institutionId)
        .eq("is_current", true)
        .maybeSingle();

      if (yearError) throw yearError;

      if (!academicYear) {
        setAcademicYearName("");
        setAttendanceDays([]);
        setClassName("Not assigned");
        setSectionName("Not assigned");
        return;
      }

      setAcademicYearName(academicYear.name || "");

      // 7. Load active enrollment.
      const { data: enrollment, error: enrollmentError } = await supabase
        .from("enrollments")
        .select("class_id, section_id")
        .eq("institution_id", institutionId)
        .eq("student_id", student.id)
        .eq("academic_year_id", academicYear.id)
        .eq("status", "ACTIVE")
        .maybeSingle();

      if (enrollmentError) throw enrollmentError;

      if (!enrollment) {
        setAttendanceDays([]);
        setClassName("Not assigned");
        setSectionName("Not assigned");
        return;
      }

      // 8. Load class and section.
      const [classResult, sectionResult] = await Promise.all([
        supabase
          .from("classes")
          .select("name")
          .eq("id", enrollment.class_id)
          .single(),

        supabase
          .from("sections")
          .select("name")
          .eq("id", enrollment.section_id)
          .single(),
      ]);

      if (classResult.error) throw classResult.error;
      if (sectionResult.error) throw sectionResult.error;

      setClassName(classResult.data?.name || "Not assigned");
      setSectionName(sectionResult.data?.name || "Not assigned");

      // 9. Load timetable entries.
      const { data: timetableEntries, error: timetableError } =
        await supabase
          .from("timetable_entries")
          .select("id, subject_id")
          .eq("institution_id", institutionId)
          .eq("academic_year_id", academicYear.id)
          .eq("class_id", enrollment.class_id)
          .eq("section_id", enrollment.section_id);

      if (timetableError) throw timetableError;

      if (!timetableEntries || timetableEntries.length === 0) {
        setAttendanceDays([]);
        return;
      }

      const typedEntries = timetableEntries as TimetableEntry[];
      const timetableIds = typedEntries.map((entry) => entry.id);

      // 10. Selected month date range.
      const { startDate, endDate } = getMonthRange(selectedMonth);

      // 11. Load scheduled lessons.
      const { data: scheduledLessons, error: lessonsError } = await supabase
        .from("scheduled_lessons")
        .select(
          "id, timetable_entry_id, lesson_date, start_time, end_time"
        )
        .eq("institution_id", institutionId)
        .in("timetable_entry_id", timetableIds)
        .gte("lesson_date", startDate)
        .lte("lesson_date", endDate)
        .order("lesson_date", { ascending: false });

      if (lessonsError) throw lessonsError;

      if (!scheduledLessons || scheduledLessons.length === 0) {
        setAttendanceDays([]);
        return;
      }

      const typedLessons = scheduledLessons as ScheduledLesson[];
      const lessonIds = typedLessons.map((lesson) => lesson.id);

      // 12. Load this student's attendance records.
      const { data: attendanceRecords, error: attendanceError } =
        await supabase
          .from("attendance_records")
          .select("id, lesson_id, status, marked_at")
          .eq("institution_id", institutionId)
          .eq("student_id", student.id)
          .in("lesson_id", lessonIds);

      if (attendanceError) throw attendanceError;

      const records = (attendanceRecords || []) as AttendanceRecord[];

      const attendanceMap = new Map(
        records.map((record) => [
          record.lesson_id,
          normalizeStatus(record.status),
        ])
      );

      // 13. Load subjects.
      const subjectIds = [
        ...new Set(typedEntries.map((entry) => entry.subject_id)),
      ];

      const { data: subjectsData, error: subjectsError } = await supabase
        .from("subjects")
        .select("id, name")
        .in("id", subjectIds);

      if (subjectsError) throw subjectsError;

      const subjects = (subjectsData || []) as Subject[];

      const subjectMap = new Map(
        subjects.map((subject) => [subject.id, subject.name])
      );

      const timetableMap = new Map(
        typedEntries.map((entry) => [entry.id, entry])
      );

      // 14. Combine lesson and attendance information.
      const formattedLessons: AttendanceLesson[] = typedLessons.map(
        (lesson) => {
          const timetableEntry = timetableMap.get(
            lesson.timetable_entry_id
          );

          return {
            id: lesson.id,
            lesson_date: lesson.lesson_date,
            start_time: lesson.start_time,
            end_time: lesson.end_time,
            subject_name: timetableEntry
              ? subjectMap.get(timetableEntry.subject_id) || "Subject"
              : "Subject",
            status: attendanceMap.get(lesson.id) || "not_marked",
          };
        }
      );

      // 15. Group lessons by date.
      const grouped = new Map<string, AttendanceLesson[]>();

      for (const lesson of formattedLessons) {
        const date = lesson.lesson_date.slice(0, 10);
        const existing = grouped.get(date) || [];

        existing.push(lesson);
        grouped.set(date, existing);
      }

      const days: AttendanceDay[] = Array.from(grouped.entries())
        .map(([date, lessons]) => {
          const sortedLessons = [...lessons].sort((a, b) =>
            String(a.start_time || "").localeCompare(
              String(b.start_time || "")
            )
          );

          let dayStatus: AttendanceStatus = "not_marked";

          if (sortedLessons.some((lesson) => lesson.status === "absent")) {
            dayStatus = "absent";
          } else if (
            sortedLessons.length > 0 &&
            sortedLessons.every((lesson) => lesson.status === "present")
          ) {
            dayStatus = "present";
          }

          return {
            date,
            lessons: sortedLessons,
            status: dayStatus,
          };
        })
        .sort((a, b) => b.date.localeCompare(a.date));

      setAttendanceDays(days);
    } catch (err) {
      console.error("Student attendance error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to load your attendance."
      );
    } finally {
      setLoading(false);
    }
  }, [router, selectedMonth]);

  // Reload when the selected month changes.
  useEffect(() => {
    if (selectedMonth) {
      void loadAttendance();
    }
  }, [selectedMonth, loadAttendance]);

  const summary = useMemo(() => {
    const presentDays = attendanceDays.filter(
      (day) => day.status === "present"
    ).length;

    const absentDays = attendanceDays.filter(
      (day) => day.status === "absent"
    ).length;

    const notMarkedDays = attendanceDays.filter(
      (day) => day.status === "not_marked"
    ).length;

    const markedDays = presentDays + absentDays;

    const percentage =
      markedDays > 0
        ? Math.round((presentDays / markedDays) * 100)
        : 0;

    return {
      presentDays,
      absentDays,
      notMarkedDays,
      percentage,
    };
  }, [attendanceDays]);

  const monthLabel = getMonthLabel(selectedMonth);

  return (
    <DashboardLayout
      portalLabel="STUDENT PORTAL"
      userName={userName}
      schoolName={institutionName}
      groups={menuGroups}
      theme="student"
      onSignOut={async () => {
        await supabase.auth.signOut();
        router.replace("/login");
      }}
    >
      <div className="mx-auto w-full max-w-6xl space-y-6 pb-8">
        {/* Heading */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-orange-600">
              Student records
            </p>

            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              My Attendance
            </h1>

            <p className="mt-2 text-sm text-slate-500">
              View your monthly attendance and daily class records.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadAttendance()}
            disabled={loading || !selectedMonth}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-orange-200 hover:bg-orange-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw
              size={16}
              className={loading ? "animate-spin" : ""}
            />
            Refresh
          </button>
        </div>

        {error && (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Class and month selection */}
        <section className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-orange-100 p-3 text-orange-600">
              <GraduationCap size={22} />
            </div>

            <div>
              <p className="text-xs font-medium text-slate-500">
                Current Class
              </p>

              <p className="mt-1 font-bold text-slate-900">
                {className} - {sectionName}
              </p>

              <p className="mt-1 text-xs text-slate-500">
                {academicYearName || "Current academic year"}
              </p>
            </div>
          </div>

          <div className="w-full sm:w-auto">
            <label
              htmlFor="attendance-month"
              className="mb-1.5 block text-xs font-semibold text-slate-600"
            >
              Select Month
            </label>

            <input
              id="attendance-month"
              type="month"
              value={selectedMonth}
              max={currentMonth || undefined}
              disabled={!currentMonth}
              onChange={(event) => setSelectedMonth(event.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 outline-none transition focus:border-orange-400 focus:ring-2 focus:ring-orange-100 disabled:opacity-50 sm:w-52"
            />
          </div>
        </section>

        {/* Loading */}
        {!selectedMonth || loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
            <div className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-orange-100 border-t-orange-500" />

            <p className="mt-4 text-sm font-medium text-slate-500">
              {!selectedMonth
                ? "Preparing attendance..."
                : "Loading your attendance..."}
            </p>
          </div>
        ) : (
          <>
            {/* Summary cards */}
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-medium text-slate-500">
                      Attendance Percentage
                    </p>

                    <p className="mt-2 text-3xl font-bold text-slate-900">
                      {summary.percentage}%
                    </p>
                  </div>

                  <div className="rounded-xl bg-orange-100 p-3 text-orange-600">
                    <ClipboardCheck size={22} />
                  </div>
                </div>

                <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-orange-500 transition-all"
                    style={{ width: `${summary.percentage}%` }}
                  />
                </div>

                <p className="mt-2 text-xs text-slate-500">
                  Based on marked attendance days
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center gap-3">
                  <div className="rounded-xl bg-green-100 p-3 text-green-600">
                    <CheckCircle2 size={22} />
                  </div>

                  <div>
                    <p className="text-xs font-medium text-slate-500">
                      Present Days
                    </p>

                    <p className="mt-1 text-2xl font-bold text-slate-900">
                      {summary.presentDays}
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center gap-3">
                  <div className="rounded-xl bg-red-100 p-3 text-red-600">
                    <XCircle size={22} />
                  </div>

                  <div>
                    <p className="text-xs font-medium text-slate-500">
                      Absent Days
                    </p>

                    <p className="mt-1 text-2xl font-bold text-slate-900">
                      {summary.absentDays}
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center gap-3">
                  <div className="rounded-xl bg-slate-100 p-3 text-slate-600">
                    <Clock3 size={22} />
                  </div>

                  <div>
                    <p className="text-xs font-medium text-slate-500">
                      Not Marked Days
                    </p>

                    <p className="mt-1 text-2xl font-bold text-slate-900">
                      {summary.notMarkedDays}
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Daily attendance */}
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-col justify-between gap-2 border-b border-slate-100 px-5 py-5 sm:flex-row sm:items-center">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Daily Attendance
                  </h2>

                  <p className="mt-1 text-sm text-slate-500">
                    {monthLabel} attendance details
                  </p>
                </div>

                <span className="text-xs font-medium text-slate-500">
                  {attendanceDays.length} recorded class days
                </span>
              </div>

              {attendanceDays.length === 0 ? (
                <div className="px-6 py-14 text-center">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-50 text-orange-500">
                    <CalendarDays size={27} />
                  </div>

                  <h3 className="mt-4 text-lg font-bold text-slate-900">
                    No attendance records
                  </h3>

                  <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
                    No scheduled lessons were found for {monthLabel}.
                    Attendance will appear here when lessons are scheduled
                    and records are available.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {attendanceDays.map((day) => (
                    <div key={day.date} className="px-5 py-5">
                      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                        <div>
                          <p className="font-bold text-slate-900">
                            {formatDate(day.date)}
                          </p>

                          <p className="mt-1 text-xs text-slate-500">
                            {day.lessons.length}{" "}
                            {day.lessons.length === 1 ? "lesson" : "lessons"}
                          </p>
                        </div>

                        <StatusBadge status={day.status} />
                      </div>

                      <div className="mt-4 space-y-2">
                        {day.lessons.map((lesson) => (
                          <div
                            key={lesson.id}
                            className="flex flex-col justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3 sm:flex-row sm:items-center"
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <div className="rounded-lg bg-white p-2 text-orange-600">
                                <BookOpen size={18} />
                              </div>

                              <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-slate-800">
                                  {lesson.subject_name}
                                </p>

                                <p className="mt-1 text-xs text-slate-500">
                                  {formatTime(lesson.start_time)} –{" "}
                                  {formatTime(lesson.end_time)}
                                </p>
                              </div>
                            </div>

                            <StatusBadge status={lesson.status} />
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Status guide */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="text-sm font-bold text-slate-800">
                Attendance Status Guide
              </h3>

              <div className="mt-4 flex flex-wrap gap-3">
                <StatusBadge status="present" />
                <StatusBadge status="absent" />
                <StatusBadge status="not_marked" />
              </div>

              <p className="mt-4 text-xs leading-5 text-slate-500">
                Attendance percentage excludes days that are not marked.
                A day is counted as Absent if at least one scheduled lesson
                is marked Absent. A day is counted as Present only when all
                its scheduled lessons are marked Present.
              </p>
            </section>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
