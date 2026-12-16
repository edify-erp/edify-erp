"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock3,
  GraduationCap,
  ShieldCheck,
  BookOpen,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import DashboardLayout from "../components/dashboard/DashboardLayout";
import type { DashboardMenuGroup } from "../components/dashboard/DashboardSidebar";

type Student = {
  id: string;
  student_code: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  date_of_birth: string | null;
  admission_date: string | null;
  is_active: boolean;
};

type TimetableItem = {
  id: string;
  day_of_week: string;
  start_time: string;
  end_time: string;
  room: string | null;
  className: string;
  sectionName: string;
  subjectName: string;
  attendance: "present" | "absent" | "not_marked";
};

const DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

const studentMenuGroups: DashboardMenuGroup[] = [
  {
    label: "Overview",
    items: [
      { label: "Dashboard", href: "/student" },
      { label: "My Profile", href: "/student/profile" },
    ],
  },
  {
    label: "Academics",
    items: [
      { label: "My Timetable", href: "/student/timetable" },
      { label: "Attendance", href: "/student/attendance" },
      { label: "Marks & Results", href: "/student/results" },
      { label: "Homework", href: "/student/homework" },
      { label: "Study Materials", href: "/student/study-materials" },
      { label: "Online Tests", href: "/student/online-tests" },
    ],
  },
  {
    label: "School Services",
    items: [
      { label: "Academic Calendar", href: "/student/academic-calendar" },
      { label: "Fee Details", href: "/student/fee-details" },
      { label: "Notifications", href: "/student/notifications" },
    ],
  },
];

/**
 * Safely normalizes the weekday returned by Supabase.
 * Supports weekday names and numeric weekday values.
 */
function normalizeDay(day: unknown): string {
  if (day === null || day === undefined) return "";

  const normalized = String(day).trim().toLowerCase();

  if (!normalized) return "";

  const numericDay = Number(normalized);

  if (Number.isInteger(numericDay)) {
    const numericDays: Record<number, string> = {
      0: "Monday",
      1: "Tuesday",
      2: "Wednesday",
      3: "Thursday",
      4: "Friday",
      5: "Saturday",
      6: "Sunday",
    };

    return numericDays[numericDay] || "";
  }

  return (
    DAYS.find((item) => item.toLowerCase() === normalized) ||
    String(day).trim()
  );
}

function formatTime(value: string) {
  if (!value) return "";

  const [hourText, minuteText = "00"] = value.split(":");
  const hour = Number(hourText);

  if (Number.isNaN(hour)) return value;

  const period = hour >= 12 ? "PM" : "AM";
  const displayHour = hour % 12 || 12;

  return `${displayHour}:${minuteText.slice(0, 2)} ${period}`;
}

function formatDate(value: string | null) {
  if (!value) return "Not provided";

  const date = new Date(`${value}T00:00:00`);

  if (Number.isNaN(date.getTime())) return "Not provided";

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function getAttendanceStyle(status: TimetableItem["attendance"]) {
  if (status === "present") {
    return "border-green-200 bg-green-50 text-green-700";
  }

  if (status === "absent") {
    return "border-red-200 bg-red-50 text-red-700";
  }

  return "border-slate-200 bg-slate-50 text-slate-500";
}

function getAttendanceLabel(status: TimetableItem["attendance"]) {
  if (status === "present") return "Present";
  if (status === "absent") return "Absent";
  return "Not Marked";
}

export default function StudentDashboard() {
  const router = useRouter();

  const [student, setStudent] = useState<Student | null>(null);
  const [institutionName, setInstitutionName] = useState("");

  const [timetable, setTimetable] = useState<TimetableItem[]>([]);
  const [timetableLoading, setTimetableLoading] = useState(false);
  const [timetableError, setTimetableError] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // These values are deliberately populated after mounting.
  // This prevents Next.js from evaluating the current date during prerendering.
  const [todayName, setTodayName] = useState("");
  const [todayDate, setTodayDate] = useState("");
  const [todayDisplayDate, setTodayDisplayDate] = useState("");

  useEffect(() => {
    const now = new Date();

    const dayIndex = (now.getDay() + 6) % 7;

    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");

    setTodayName(DAYS[dayIndex] ?? "");
    setTodayDate(`${year}-${month}-${day}`);

    setTodayDisplayDate(
      now.toLocaleDateString("en-IN", {
        weekday: "long",
        day: "2-digit",
        month: "long",
        year: "numeric",
      })
    );
  }, []);

  const loadTodayTimetable = useCallback(
    async (
      institutionId: string,
      studentId: string,
      academicYearId: string
    ) => {
      setTimetableLoading(true);
      setTimetableError("");
      setTimetable([]);

      try {
        // 1. Get the student's current enrollment.
        const { data: enrollment, error: enrollmentError } = await supabase
          .from("enrollments")
          .select("class_id, section_id, roll_number")
          .eq("institution_id", institutionId)
          .eq("student_id", studentId)
          .eq("academic_year_id", academicYearId)
          .eq("status", "ACTIVE")
          .maybeSingle();

        if (enrollmentError) throw enrollmentError;

        if (!enrollment) {
          setTimetable([]);
          return;
        }

        // 2. Get timetable entries for the student's class.
        let timetableQuery = supabase
          .from("timetable_entries")
          .select(
            "id, day_of_week, start_time, end_time, room, class_id, section_id, subject_id"
          )
          .eq("institution_id", institutionId)
          .eq("academic_year_id", academicYearId)
          .eq("class_id", enrollment.class_id);

        if (enrollment.section_id) {
          timetableQuery = timetableQuery.or(
            `section_id.eq.${enrollment.section_id},section_id.is.null`
          );
        } else {
          timetableQuery = timetableQuery.is("section_id", null);
        }

        const { data: entries, error: timetableError } =
          await timetableQuery;

        if (timetableError) throw timetableError;

        // 3. Keep only today's timetable entries.
        const todaysEntries = (entries || [])
          .filter(
            (entry) => normalizeDay(entry.day_of_week) === todayName
          )
          .sort((a, b) =>
            a.start_time.localeCompare(b.start_time)
          );

        if (todaysEntries.length === 0) {
          setTimetable([]);
          return;
        }

        // 4. Collect the IDs needed for class, section and subject names.
        const classIds = [
          ...new Set(todaysEntries.map((entry) => entry.class_id)),
        ];

        const sectionIds = [
          ...new Set(
            todaysEntries
              .map((entry) => entry.section_id)
              .filter((id): id is string => Boolean(id))
          ),
        ];

        const subjectIds = [
          ...new Set(todaysEntries.map((entry) => entry.subject_id)),
        ];

        // 5. Load class, section and subject names.
        const [
          { data: classes, error: classesError },
          { data: sections, error: sectionsError },
          { data: subjects, error: subjectsError },
        ] = await Promise.all([
          supabase
            .from("classes")
            .select("id, name")
            .eq("institution_id", institutionId)
            .in("id", classIds),

          sectionIds.length > 0
            ? supabase
                .from("sections")
                .select("id, name")
                .eq("institution_id", institutionId)
                .in("id", sectionIds)
            : Promise.resolve({ data: [], error: null }),

          supabase
            .from("subjects")
            .select("id, name")
            .eq("institution_id", institutionId)
            .in("id", subjectIds),
        ]);

        if (classesError) throw classesError;
        if (sectionsError) throw sectionsError;
        if (subjectsError) throw subjectsError;

        const classMap = new Map(
          (classes || []).map((item) => [item.id, item.name])
        );

        const sectionMap = new Map(
          (sections || []).map((item) => [item.id, item.name])
        );

        const subjectMap = new Map(
          (subjects || []).map((item) => [item.id, item.name])
        );

        // 6. Find today's scheduled lessons.
        const todayEntryIds = todaysEntries.map((entry) => entry.id);

        const { data: lessons, error: lessonsError } = await supabase
          .from("scheduled_lessons")
          .select("id, timetable_entry_id")
          .eq("institution_id", institutionId)
          .eq("lesson_date", todayDate)
          .in("timetable_entry_id", todayEntryIds);

        if (lessonsError) throw lessonsError;

        const lessonIds = (lessons || []).map((lesson) => lesson.id);

        // 7. Load attendance records for this student.
        let attendanceRecords: {
          lesson_id: string;
          status: string;
        }[] = [];

        if (lessonIds.length > 0) {
          const { data: records, error: attendanceError } = await supabase
            .from("attendance_records")
            .select("lesson_id, status")
            .eq("institution_id", institutionId)
            .eq("student_id", studentId)
            .in("lesson_id", lessonIds);

          if (attendanceError) throw attendanceError;

          attendanceRecords = records || [];
        }

        // 8. Map lessons and attendance records.
        const lessonByEntry = new Map(
          (lessons || []).map((lesson) => [
            lesson.timetable_entry_id,
            lesson.id,
          ])
        );

        const attendanceByLesson = new Map(
          attendanceRecords.map((record) => [
            record.lesson_id,
            String(record.status ?? "").toLowerCase(),
          ])
        );

        // 9. Prepare the final timetable.
        const formatted: TimetableItem[] = todaysEntries.map((entry) => {
          const lessonId = lessonByEntry.get(entry.id);

          const status = lessonId
            ? attendanceByLesson.get(lessonId)
            : undefined;

          let attendance: TimetableItem["attendance"] = "not_marked";

          if (status === "present") attendance = "present";
          if (status === "absent") attendance = "absent";

          return {
            id: entry.id,
            day_of_week: String(entry.day_of_week ?? ""),
            start_time: entry.start_time,
            end_time: entry.end_time,
            room: entry.room,
            className: classMap.get(entry.class_id) || "Class",
            sectionName: entry.section_id
              ? sectionMap.get(entry.section_id) || "Section"
              : "All Sections",
            subjectName: subjectMap.get(entry.subject_id) || "Subject",
            attendance,
          };
        });

        setTimetable(formatted);
      } catch (err) {
        setTimetableError(
          err instanceof Error
            ? err.message
            : "Unable to load today's timetable."
        );
      } finally {
        setTimetableLoading(false);
      }
    },
    [todayDate, todayName]
  );

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      // 1. Check authentication.
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        router.replace("/login");
        return;
      }

      // 2. Check whether the user must change their password.
      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("must_change_password")
        .eq("id", user.id)
        .maybeSingle();

      if (profileError) throw profileError;

      if (profile?.must_change_password) {
        router.replace("/change-password");
        return;
      }

      // 3. Verify student membership.
      const { data: memberships, error: membershipError } = await supabase
        .from("institution_memberships")
        .select("institution_id, role")
        .eq("user_id", user.id);

      if (membershipError) throw membershipError;

      if (
        !memberships ||
        memberships.length !== 1 ||
        memberships[0].role !== "college_student"
      ) {
        setError(
          "A student membership for exactly one institution is required."
        );
        return;
      }

      const institutionId = memberships[0].institution_id;

      // 4. Load institution information.
      const { data: institution, error: institutionError } = await supabase
        .from("institutions")
        .select("name")
        .eq("id", institutionId)
        .maybeSingle();

      if (institutionError) throw institutionError;

      // 5. Load the student profile.
      const { data: studentRecord, error: studentError } = await supabase
        .from("students")
        .select(
          "id, student_code, full_name, email, phone, date_of_birth, admission_date, is_active"
        )
        .eq("institution_id", institutionId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (studentError) throw studentError;

      if (!studentRecord) {
        setError(
          "Your student profile could not be found. Please contact your institution administrator."
        );
        return;
      }

      if (!studentRecord.is_active) {
        setError(
          "Your student account is inactive. Please contact your institution administrator."
        );
        return;
      }

      setInstitutionName(institution?.name || "Your Institution");
      setStudent(studentRecord);

      // 6. Load the current academic year.
      const { data: academicYear, error: academicYearError } =
        await supabase
          .from("academic_years")
          .select("id")
          .eq("institution_id", institutionId)
          .eq("is_current", true)
          .maybeSingle();

      if (academicYearError) throw academicYearError;

      // 7. Load today's timetable.
      if (academicYear) {
        await loadTodayTimetable(
          institutionId,
          studentRecord.id,
          academicYear.id
        );
      } else {
        setTimetable([]);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load your dashboard."
      );
    } finally {
      setLoading(false);
    }
  }, [router, loadTodayTimetable]);

  // Load the dashboard only after today's date has been calculated.
  useEffect(() => {
    if (!todayDate || !todayName) return;

    void loadDashboard();
  }, [loadDashboard, todayDate, todayName]);

  async function handleLogout() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F3F6FC]">
        <div className="text-center">
          <Image
            src="/edify-logo.png"
            alt="Edify"
            width={160}
            height={65}
            className="mx-auto mb-6 h-12 w-auto object-contain"
          />

          <div className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-orange-100 border-t-orange-600" />

          <p className="mt-4 text-sm font-medium text-slate-500">
            Loading your student dashboard...
          </p>
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F3F6FC] px-4">
        <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-lg">
          <Image
            src="/edify-logo.png"
            alt="Edify"
            width={160}
            height={65}
            className="mx-auto mb-6 h-12 w-auto object-contain"
          />

          <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-50">
            <ShieldCheck className="h-7 w-7 text-orange-600" />
          </div>

          <h1 className="text-xl font-bold text-slate-900">
            Unable to Open Student Dashboard
          </h1>

          <p className="mt-3 text-sm leading-6 text-rose-600">{error}</p>

          <button
            type="button"
            onClick={handleLogout}
            className="mt-7 rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Sign Out
          </button>
        </div>
      </main>
    );
  }

  if (!student) return null;

  const firstName = student.full_name.trim().split(/\s+/)[0] || "Student";

  const presentCount = timetable.filter(
    (item) => item.attendance === "present"
  ).length;

  const absentCount = timetable.filter(
    (item) => item.attendance === "absent"
  ).length;

  return (
    <DashboardLayout
      portalLabel="Student Portal"
      userName={student.full_name}
      schoolName={institutionName}
      groups={studentMenuGroups}
      onSignOut={handleLogout}
      theme="student"
    >
      <div className="mx-auto max-w-[1500px] space-y-7">
        {/* Welcome and student account */}
        <section className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-orange-800 via-orange-700 to-amber-600 p-6 text-white shadow-lg sm:p-8">
            <div className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full border-[35px] border-white/[0.08]" />
            <div className="pointer-events-none absolute -bottom-28 right-1/4 h-64 w-64 rounded-full bg-white/[0.07]" />

            <div className="relative">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-orange-100">
                <span className="h-2 w-2 rounded-full bg-orange-200" />
                Student workspace
              </div>

              <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
                Welcome, {firstName}
              </h1>

              <p className="mt-3 max-w-2xl text-sm leading-6 text-orange-50/90">
                Your learning journey starts here. Stay connected with your
                classes, attendance and school updates.
              </p>

              <div className="mt-6 flex flex-wrap gap-2">
                <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-white">
                  {institutionName}
                </span>

                <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-white">
                  Student ID: {student.student_code}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-3xl border border-orange-100 bg-white p-6 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-orange-700">
              Student account
            </p>

            <div className="mt-5 flex items-center gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-orange-100 text-xl font-bold text-orange-800">
                {student.full_name.charAt(0).toUpperCase()}
              </div>

              <div className="min-w-0">
                <h2 className="truncate font-bold text-slate-900">
                  {student.full_name}
                </h2>

                <p className="mt-1 text-xs text-slate-500">Student</p>
              </div>
            </div>

            <div className="mt-5 space-y-3 border-t border-slate-100 pt-4">
              <ProfileInfo
                label="Student Code"
                value={student.student_code}
              />

              <ProfileInfo
                label="Email"
                value={student.email || "Not provided"}
              />

              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Account status
                </p>

                <p className="mt-1 flex items-center gap-2 text-sm font-semibold text-emerald-700">
                  <CheckCircle2 size={15} />
                  Active Student
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Overview cards */}
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <OverviewCard
            title="Student Code"
            value={student.student_code}
            description="Your registered student ID"
            icon={GraduationCap}
            color="orange"
          />

          <OverviewCard
            title="Admission Date"
            value={formatDate(student.admission_date)}
            description="Date of admission"
            icon={Clock3}
            color="blue"
          />

          <OverviewCard
            title="Institution"
            value={institutionName}
            description="Your registered institution"
            icon={ShieldCheck}
            color="green"
          />
        </section>

        {/* Today's timetable */}
        <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-orange-700">
                Daily schedule
              </p>

              <h2 className="mt-1 text-xl font-bold tracking-tight text-slate-900">
                Today&apos;s Timetable
              </h2>

              <p className="mt-1 text-sm text-slate-500">
                {todayDisplayDate || "Loading date..."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-green-50 px-3 py-1.5 text-xs font-semibold text-green-700">
                Present: {presentCount}
              </span>

              <span className="rounded-full bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700">
                Absent: {absentCount}
              </span>
            </div>
          </div>

          {/* Attendance legend */}
          <div className="mt-6 flex flex-wrap items-center gap-4 border-b border-slate-100 pb-4 text-xs font-medium">
            <span className="flex items-center gap-2 text-green-700">
              <span className="h-2.5 w-2.5 rounded-full bg-green-500" />
              Present
            </span>

            <span className="flex items-center gap-2 text-red-700">
              <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
              Absent
            </span>

            <span className="flex items-center gap-2 text-slate-500">
              <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
              Not Marked
            </span>
          </div>

          {timetableLoading ? (
            <div className="py-14 text-center">
              <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-orange-100 border-t-orange-600" />

              <p className="mt-3 text-sm text-slate-500">
                Loading today&apos;s timetable...
              </p>
            </div>
          ) : timetableError ? (
            <div className="mt-5 rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
              {timetableError}
            </div>
          ) : timetable.length === 0 ? (
            <div className="py-14 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-50 text-orange-600">
                <CalendarDays size={27} />
              </div>

              <h3 className="mt-4 font-bold text-slate-800">
                No Classes Scheduled Today
              </h3>

              <p className="mt-2 text-sm text-slate-500">
                There are no timetable entries for your class today.
              </p>
            </div>
          ) : (
            <div className="mt-5 space-y-3">
              {timetable.map((item, index) => (
                <div
                  key={item.id}
                  className="flex flex-col gap-4 rounded-2xl border border-slate-200 p-4 transition hover:border-orange-200 hover:bg-orange-50/30 sm:flex-row sm:items-center"
                >
                  <div className="flex shrink-0 items-center gap-3 sm:w-40">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-orange-50 text-orange-700">
                      <BookOpen size={21} />
                    </div>

                    <div>
                      <p className="text-xs font-semibold text-slate-400">
                        PERIOD {index + 1}
                      </p>

                      <p className="mt-1 text-sm font-bold text-slate-800">
                        {formatTime(item.start_time)}
                      </p>

                      <p className="text-xs text-slate-500">
                        to {formatTime(item.end_time)}
                      </p>
                    </div>
                  </div>

                  <div className="min-w-0 flex-1">
                    <h3 className="font-bold text-slate-900">
                      {item.subjectName}
                    </h3>

                    <p className="mt-1 text-xs text-slate-500">
                      {item.className} · {item.sectionName}
                      {item.room ? ` · Room ${item.room}` : ""}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:justify-end">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-bold ${getAttendanceStyle(
                        item.attendance
                      )}`}
                    >
                      {item.attendance === "present" && (
                        <CheckCircle2 size={14} />
                      )}

                      {getAttendanceLabel(item.attendance)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="mt-5 flex justify-end">
            <Link
              href="/student/timetable"
              className="inline-flex items-center gap-2 text-sm font-semibold text-orange-700 transition hover:text-orange-800"
            >
              View Full Timetable
              <ArrowRight size={16} />
            </Link>
          </div>
        </section>

        {/* Student profile */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-orange-700">
                Personal information
              </p>

              <h2 className="mt-1 text-lg font-bold text-slate-900">
                My Profile
              </h2>
            </div>

            <Link
              href="/student/profile"
              className="text-sm font-semibold text-orange-700 hover:text-orange-800"
            >
              View Profile <span aria-hidden="true">→</span>
            </Link>
          </div>

          <div className="mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            <ProfileInfo label="Full Name" value={student.full_name} />

            <ProfileInfo
              label="Student Code"
              value={student.student_code}
            />

            <ProfileInfo
              label="Email Address"
              value={student.email || "Not provided"}
            />

            <ProfileInfo
              label="Phone Number"
              value={student.phone || "Not provided"}
            />

            <ProfileInfo
              label="Date of Birth"
              value={formatDate(student.date_of_birth)}
            />

            <ProfileInfo
              label="Admission Date"
              value={formatDate(student.admission_date)}
            />
          </div>
        </section>

        <footer className="border-t border-slate-200/80 pt-5 text-center">
          <p className="text-xs text-slate-400">
            Edify ERP · Student Portal
          </p>
        </footer>
      </div>
    </DashboardLayout>
  );
}

function ProfileInfo({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
        {label}
      </p>

      <p className="mt-2 break-words text-sm font-semibold text-slate-800">
        {value}
      </p>
    </div>
  );
}

function OverviewCard({
  title,
  value,
  description,
  icon: Icon,
  color,
}: {
  title: string;
  value: string;
  description: string;
  icon: typeof GraduationCap;
  color: "orange" | "blue" | "green";
}) {
  const styles = {
    orange: "bg-orange-50 text-orange-700",
    blue: "bg-blue-50 text-blue-700",
    green: "bg-green-50 text-green-700",
  };

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-slate-500">{title}</p>

        <span
          className={`flex h-10 w-10 items-center justify-center rounded-xl ${styles[color]}`}
        >
          <Icon size={21} />
        </span>
      </div>

      <p className="mt-4 truncate text-xl font-bold text-slate-900">
        {value}
      </p>

      <p className="mt-1 text-xs text-slate-500">{description}</p>
    </div>
  );
}