
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import DashboardLayout from "@/app/components/dashboard/DashboardLayout";
import type { DashboardMenuGroup } from "@/app/components/dashboard/DashboardSidebar";

type Teacher = {
  id: string;
  institution_id: string;
  user_id: string | null;
  employee_code: string;
  full_name: string;
  designation: string;
  email: string | null;
  phone: string | null;
  is_active: boolean;
};

type Institution = {
  name: string;
  institution_type: string;
};

type TimetableEntry = {
  id: string;
  day_of_week: string | number;
  start_time: string;
  end_time: string;
  room: string | null;
  class_id: string;
  section_id: string | null;
  subject_id: string;
};

type TimetableSectionOption = {
  id: string;
  name: string;
};

type TimetableItem = TimetableEntry & {
  className: string;
  sectionName: string;
  subjectName: string;
  sectionOptions: TimetableSectionOption[];
};

type AttendanceState = "taken" | "missed" | "should_take";

const DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

const teacherMenuGroups: DashboardMenuGroup[] = [
  {
    label: "Overview",
    items: [{ label: "Dashboard", href: "/teacher" }],
  },
  {
    label: "Teaching",
    items: [
      { label: "My Classes & Subjects", href: "/teacher/classes" },
      { label: "Student Attendance", href: "/teacher#today-timetable" },
      { label: "Homework & Assignments", href: "/teacher/homework" },
      { label: "Lesson Progress", href: "/teacher/lesson-progress" },
    ],
  },
  {
    label: "Academics",
    items: [
      { label: "Marks & Examinations", href: "/teacher/examinations" },
      { label: "Online Quizzes & Tests", href: "/teacher/quizzes" },
      { label: "My Timetable", href: "/teacher/timetable" },
      { label: "Academic Calendar", href: "/teacher/calendar" },
    ],
  },
  {
    label: "Communication",
    items: [{ label: "Notifications", href: "/teacher/notifications" }],
  },
];

function normalizeDay(day: unknown): string {
  if (typeof day === "number" && Number.isInteger(day)) {
    if (day === 0 || day === 7) return "Sunday";
    if (day >= 1 && day <= 6) return DAYS[day - 1];
    return String(day);
  }

  if (typeof day === "string") {
    const normalized = day.trim().toLowerCase();
    const numericDay = Number(normalized);

    if (normalized !== "" && Number.isInteger(numericDay)) {
      return normalizeDay(numericDay);
    }

    return DAYS.find((item) => item.toLowerCase() === normalized) || day.trim();
  }

  return "";
}

function formatTime(time: string) {
  const parts = time.split(":");
  const hour = Number(parts[0]);
  const minute = parts[1] || "00";

  if (Number.isNaN(hour)) return time;

  const period = hour >= 12 ? "PM" : "AM";
  const displayHour = hour % 12 || 12;

  return `${displayHour}:${minute.slice(0, 2)} ${period}`;
}

function getLocalDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function getCurrentLocalTime() {
  const now = new Date();
  const hours = String(now.getHours()).padStart(2, "0");
  const minutes = String(now.getMinutes()).padStart(2, "0");

  return `${hours}:${minutes}:00`;
}

function getAttendanceLabel(status: AttendanceState) {
  if (status === "taken") return "Taken";
  if (status === "missed") return "Missed";
  return "Should Take";
}

function getAttendanceColor(status: AttendanceState) {
  if (status === "taken") {
    return "border-green-200 bg-green-50 text-green-700";
  }

  if (status === "missed") {
    return "border-red-200 bg-red-50 text-red-700";
  }

  return "border-yellow-200 bg-yellow-50 text-yellow-800";
}

export default function TeacherDashboardPage() {
  const router = useRouter();

  const [teacher, setTeacher] = useState<Teacher | null>(null);
  const [institution, setInstitution] = useState<Institution | null>(null);

  const [timetable, setTimetable] = useState<TimetableItem[]>([]);
  const [academicYearId, setAcademicYearId] = useState("");
  const [academicYearName, setAcademicYearName] = useState("");

  const [todayName, setTodayName] = useState("");
  const [todayDate, setTodayDate] = useState("");
  const [attendanceStates, setAttendanceStates] = useState<
    Record<string, AttendanceState>
  >({});
  const [selectedSections, setSelectedSections] = useState<Record<string, string>>({});

  const [loading, setLoading] = useState(true);
  const [timetableLoading, setTimetableLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const now = new Date();
    const dayIndex = (now.getDay() + 6) % 7;

    setTodayName(DAYS[dayIndex]);
    setTodayDate(getLocalDate());
  }, []);

  const todayTimetable = useMemo(
    () =>
      timetable
        .filter((entry) => normalizeDay(entry.day_of_week) === todayName)
        .sort((a, b) => a.start_time.localeCompare(b.start_time)),
    [timetable, todayName]
  );

  const assignedClassCount = useMemo(
    () =>
      new Set(
        timetable.map(
          (entry) => `${entry.class_id}-${entry.section_id || "all"}`
        )
      ).size,
    [timetable]
  );

  const assignedSubjectCount = useMemo(
    () => new Set(timetable.map((entry) => entry.subject_id)).size,
    [timetable]
  );

  const openAttendance = useCallback(
    (entry: TimetableItem) => {
      if (!academicYearId || !todayDate) return;

      const sectionId = entry.section_id || selectedSections[entry.id] || "";

      if (!sectionId) {
        setError(`Please select a section for ${entry.className} before opening attendance.`);
        return;
      }

      const params = new URLSearchParams({
        entry: entry.id,
        date: todayDate,
        year: academicYearId,
        section: sectionId,
      });

      router.push(`/teacher/attendance?${params.toString()}`);
    },
    [academicYearId, todayDate, selectedSections, router]
  );

  const handleSignOut = useCallback(async () => {
    const { error: signOutError } = await supabase.auth.signOut();

    if (signOutError) {
      throw signOutError;
    }

    router.replace("/login");
  }, [router]);

  const loadDashboard = useCallback(async () => {
    setError("");

    const {
      data: authData,
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !authData.user) {
      router.replace("/login");
      return;
    }

    const user = authData.user;

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("must_change_password")
      .eq("id", user.id)
      .single();

    if (profileError) throw profileError;

    if (profile.must_change_password) {
      router.replace("/change-password");
      return;
    }

    const { data: memberships, error: membershipError } = await supabase
      .from("institution_memberships")
      .select("institution_id, role")
      .eq("user_id", user.id)
      .eq("role", "teacher");

    if (membershipError) throw membershipError;

    if (!memberships || memberships.length !== 1) {
      throw new Error(
        "Your account must have exactly one Teacher membership."
      );
    }

    const institutionId = memberships[0].institution_id;

    const { data: teacherData, error: teacherError } = await supabase
      .from("staff")
      .select(
        "id, institution_id, user_id, employee_code, full_name, designation, email, phone, is_active"
      )
      .eq("institution_id", institutionId)
      .eq("user_id", user.id)
      .single();

    if (teacherError) throw teacherError;

    if (!teacherData.is_active) {
      throw new Error(
        "Your teacher account is currently inactive. Please contact your administrator."
      );
    }

    const { data: institutionData, error: institutionError } =
      await supabase
        .from("institutions")
        .select("name, institution_type")
        .eq("id", institutionId)
        .single();

    if (institutionError) throw institutionError;

    setTeacher(teacherData as Teacher);
    setInstitution(institutionData as Institution);

    setTimetableLoading(true);

    const { data: academicYear, error: academicYearError } =
      await supabase
        .from("academic_years")
        .select("id, name")
        .eq("institution_id", institutionId)
        .eq("is_current", true)
        .maybeSingle();

    if (academicYearError) throw academicYearError;

    if (!academicYear) {
      setAcademicYearId("");
      setAcademicYearName("");
      setTimetable([]);
      setAttendanceStates({});
      return;
    }

    setAcademicYearId(academicYear.id);
    setAcademicYearName(academicYear.name);

    const { data: timetableEntries, error: timetableError } =
      await supabase
        .from("timetable_entries")
        .select(
          "id, day_of_week, start_time, end_time, room, class_id, section_id, subject_id"
        )
        .eq("institution_id", institutionId)
        .eq("academic_year_id", academicYear.id)
        .eq("teacher_id", teacherData.id);

    if (timetableError) throw timetableError;

    if (!timetableEntries || timetableEntries.length === 0) {
      setTimetable([]);
      setAttendanceStates({});
      return;
    }

    const classIds = [
      ...new Set(timetableEntries.map((entry) => entry.class_id)),
    ];

    const subjectIds = [
      ...new Set(timetableEntries.map((entry) => entry.subject_id)),
    ];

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

      supabase
        .from("sections")
        .select("id, name, class_id")
        .eq("institution_id", institutionId)
        .in("class_id", classIds),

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

    const formattedTimetable: TimetableItem[] = timetableEntries.map(
      (entry) => ({
        ...entry,
        className: classMap.get(entry.class_id) || "Class",
        sectionName: entry.section_id
          ? sectionMap.get(entry.section_id) || "Section"
          : "All Sections",
        subjectName: subjectMap.get(entry.subject_id) || "Subject",
        sectionOptions: (sections || [])
          .filter((section) => section.class_id === entry.class_id)
          .map((section) => ({ id: section.id, name: section.name }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      })
    );

    formattedTimetable.sort((a, b) => {
      const dayA = DAYS.indexOf(normalizeDay(a.day_of_week));
      const dayB = DAYS.indexOf(normalizeDay(b.day_of_week));

      if (dayA !== dayB) {
        return (dayA === -1 ? 99 : dayA) - (dayB === -1 ? 99 : dayB);
      }

      return a.start_time.localeCompare(b.start_time);
    });

    setTimetable(formattedTimetable);

    const currentDate = getLocalDate();
    const currentDay = DAYS[(new Date().getDay() + 6) % 7];
    const currentTime = getCurrentLocalTime();

    const todaysEntries = formattedTimetable.filter(
      (entry) => normalizeDay(entry.day_of_week) === currentDay
    );

    if (todaysEntries.length === 0) {
      setAttendanceStates({});
      return;
    }

    const todayEntryIds = todaysEntries.map((entry) => entry.id);

    const { data: scheduledLessons, error: lessonsError } = await supabase
      .from("scheduled_lessons")
      .select("id, timetable_entry_id, start_time, end_time")
      .eq("institution_id", institutionId)
      .eq("lesson_date", currentDate)
      .in("timetable_entry_id", todayEntryIds);

    if (lessonsError) throw lessonsError;

    const lessons = scheduledLessons || [];
    const lessonIds = lessons.map((item) => item.id);

    let savedRecords: { lesson_id: string }[] = [];

    if (lessonIds.length > 0) {
      const { data: records, error: recordsError } = await supabase
        .from("attendance_records")
        .select("lesson_id")
        .eq("institution_id", institutionId)
        .in("lesson_id", lessonIds);

      if (recordsError) throw recordsError;

      savedRecords = records || [];
    }

    const savedLessonIds = new Set(
      savedRecords.map((record) => record.lesson_id)
    );

    const lessonMap = new Map(
      lessons.map((lesson) => [lesson.timetable_entry_id, lesson])
    );

    const nextAttendanceStates: Record<string, AttendanceState> = {};

    todaysEntries.forEach((entry) => {
      const lesson = lessonMap.get(entry.id);

      if (lesson && savedLessonIds.has(lesson.id)) {
        nextAttendanceStates[entry.id] = "taken";
      } else if (entry.end_time <= currentTime) {
        nextAttendanceStates[entry.id] = "missed";
      } else {
        nextAttendanceStates[entry.id] = "should_take";
      }
    });

    setAttendanceStates(nextAttendanceStates);
  }, [router]);

  useEffect(() => {
    async function initialize() {
      try {
        await loadDashboard();
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load Teacher Dashboard."
        );
      } finally {
        setLoading(false);
        setTimetableLoading(false);
      }
    }

    initialize();
  }, [loadDashboard]);

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F5F7FA]">
        <div className="text-center">
          <div className="mx-auto mb-3 h-9 w-9 animate-spin rounded-full border-4 border-blue-100 border-t-blue-700" />
          <p className="text-sm font-medium text-gray-600">
            Loading Teacher Dashboard...
          </p>
        </div>
      </main>
    );
  }

  return (
    <DashboardLayout
      portalLabel="Teacher Portal"
      userName={teacher?.full_name || "Teacher"}
      schoolName={institution?.name || "Institution Workspace"}
      groups={teacherMenuGroups}
      onSignOut={handleSignOut}
      theme="teacher"
    >
      <div className="mx-auto w-full max-w-[1600px]">
        <div className="mb-7">
          <h1 className="text-2xl font-bold text-gray-900">
            Teacher Dashboard
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Your teaching overview and today's classes.
          </p>
        </div>

        {error && (
          <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {teacher && institution && (
          <>
            {/* Welcome */}
            <section className="relative mb-7 overflow-hidden rounded-2xl bg-gradient-to-r from-[#0B4778] to-[#0B8790] p-6 text-white shadow-sm sm:p-8">
              <div className="relative z-10">
                <p className="text-sm text-blue-100">Welcome back,</p>
                <h2 className="mt-1 text-2xl font-bold sm:text-3xl">
                  {teacher.full_name}
                </h2>
                <p className="mt-2 text-sm text-blue-100">
                  {teacher.designation} · {teacher.employee_code}
                </p>

                <div className="mt-5 border-t border-white/20 pt-4">
                  <p className="font-semibold">{institution.name}</p>
                  <p className="mt-1 text-xs text-blue-100">
                    {institution.institution_type}
                    {academicYearName ? ` · ${academicYearName}` : ""}
                  </p>
                </div>
              </div>

              <div className="pointer-events-none absolute -right-10 -top-16 h-64 w-64 rounded-full border-[35px] border-white/10" />
              <div className="pointer-events-none absolute -bottom-24 right-28 h-48 w-48 rounded-full bg-white/5" />
            </section>

            {/* Teaching summary */}
            <section className="mb-8">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-slate-500">
                      Assigned Classes
                    </p>
                    <span className="text-2xl">🏫</span>
                  </div>
                  <p className="mt-3 text-3xl font-bold text-slate-900">
                    {timetableLoading ? "—" : assignedClassCount}
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-slate-500">
                      My Subjects
                    </p>
                    <span className="text-2xl">📚</span>
                  </div>
                  <p className="mt-3 text-3xl font-bold text-slate-900">
                    {timetableLoading ? "—" : assignedSubjectCount}
                  </p>
                </div>
              </div>
            </section>

            {/* Today's timetable */}
            <section
              id="today-timetable"
              className="mb-8 scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
            >
              <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Today's Timetable
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Select a class to open its attendance.
                  </p>
                </div>

                {todayDate && (
                  <span className="rounded-lg bg-blue-50 px-3 py-2 text-sm font-medium text-blue-700">
                    {todayDate}
                  </span>
                )}
              </div>

              {/* Attendance colour key */}
              <div className="mb-5 flex flex-wrap gap-3 text-xs font-semibold">
                <span className="inline-flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-green-500" />
                  Taken
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
                  Missed
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-yellow-400" />
                  Should Take
                </span>
              </div>

              {timetableLoading ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  Loading today's timetable...
                </p>
              ) : todayTimetable.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 p-7 text-center">
                  <p className="text-3xl">🎉</p>
                  <p className="mt-3 font-semibold text-slate-800">
                    No classes scheduled today
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    You don't have any timetable entries for today.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {todayTimetable.map((entry, index) => {
                    const attendanceStatus =
                      attendanceStates[entry.id] || "should_take";
                    const selectedSectionId =
                      entry.section_id || selectedSections[entry.id] || "";

                    return (
                      <div key={entry.id} className="space-y-2">
                        {!entry.section_id && (
                          <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center sm:justify-between">
                            <label
                              htmlFor={`section-${entry.id}`}
                              className="text-sm font-semibold text-slate-700"
                            >
                              Select section for attendance
                            </label>
                            <select
                              id={`section-${entry.id}`}
                              value={selectedSections[entry.id] || ""}
                              onChange={(event) => {
                                setSelectedSections((previous) => ({
                                  ...previous,
                                  [entry.id]: event.target.value,
                                }));
                                setError("");
                              }}
                              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 sm:max-w-xs"
                            >
                              <option value="">Choose a section</option>
                              {entry.sectionOptions.map((section) => (
                                <option key={section.id} value={section.id}>
                                  {section.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => openAttendance(entry)}
                          disabled={
                            !academicYearId ||
                            !todayDate ||
                            !selectedSectionId
                          }
                          className={`flex w-full flex-col gap-3 rounded-xl border p-4 text-left transition hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-300 disabled:cursor-not-allowed disabled:opacity-60 sm:flex-row sm:items-center sm:justify-between ${getAttendanceColor(
                            attendanceStatus
                          )}`}
                        >
                          <div className="flex items-start gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/80 font-bold">
                              {index + 1}
                            </div>

                            <div>
                              <p className="font-bold">{entry.subjectName}</p>
                              <p className="mt-1 text-sm opacity-90">
                                {entry.className} · {entry.section_id
                                  ? entry.sectionName
                                  : selectedSectionId
                                    ? entry.sectionOptions.find((section) => section.id === selectedSectionId)?.name || "Selected Section"
                                    : "Select a section above"}
                              </p>
                              <p className="mt-1 text-xs opacity-80">
                                Room: {entry.room || "Not assigned"}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-3 sm:justify-end">
                            <div className="sm:text-right">
                              <p className="text-sm font-bold">
                                {formatTime(entry.start_time)} –{" "}
                                {formatTime(entry.end_time)}
                              </p>
                              <span className="mt-1 inline-flex rounded-full bg-white/80 px-3 py-1 text-xs font-bold">
                                {getAttendanceLabel(attendanceStatus)}
                              </span>
                            </div>

                            <span className="text-lg font-bold">→</span>
                          </div>
                        </button>

                        {!entry.section_id && entry.sectionOptions.length === 0 && (
                          <p className="px-1 text-xs text-red-600">
                            No sections were found for this class. Please contact your administrator.
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <footer className="border-t border-slate-200 py-5 text-center text-xs text-slate-400">
              Edify ERP · Teacher Portal
            </footer>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
