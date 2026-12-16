
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  Clock3,
  GraduationCap,
  BookOpen,
  RefreshCw,
  MapPin,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import DashboardLayout from "@/app/components/dashboard/DashboardLayout";
import type { DashboardMenuGroup } from "@/app/components/dashboard/DashboardSidebar";

type Student = {
  id: string;
  institution_id: string;
  full_name: string;
};

type Enrollment = {
  class_id: string;
  section_id: string;
  roll_number: string | null;
};

type TimetableEntry = {
  id: string;
  class_id: string;
  section_id: string;
  subject_id: string;
  day_of_week: string | number;
  start_time: string;
  end_time: string;
};

type Subject = {
  id: string;
  name: string;
};

type TimetableItem = TimetableEntry & {
  subject_name: string;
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

const weekdays = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

function normalizeDay(value: string | number): string {
  const numericDays: Record<number, string> = {
    0: "Monday",
    1: "Tuesday",
    2: "Wednesday",
    3: "Thursday",
    4: "Friday",
    5: "Saturday",
    6: "Sunday",
  };

  if (typeof value === "number" || /^\d+$/.test(String(value).trim())) {
    const number = Number(value);
    return numericDays[number] || String(value);
  }

  const normalized = String(value ?? "").trim().toLowerCase();

  return (
    weekdays.find((day) => day.toLowerCase() === normalized) ||
    weekdays.find((day) => day.toLowerCase().startsWith(normalized)) ||
    String(value)
  );
}

function formatTime(value: string): string {
  if (!value) return "—";

  const parts = value.split(":");
  const hours = Number(parts[0]);
  const minutes = Number(parts[1] || 0);

  if (Number.isNaN(hours) || Number.isNaN(minutes)) {
    return value;
  }

  const date = new Date();
  date.setHours(hours, minutes, 0, 0);

  return date.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

export default function StudentTimetablePage() {
  const router = useRouter();

  const [userName, setUserName] = useState("Student");
  const [institutionName, setInstitutionName] = useState("");
  const [className, setClassName] = useState("Not assigned");
  const [sectionName, setSectionName] = useState("Not assigned");
  const [rollNumber, setRollNumber] = useState("Not assigned");
  const [academicYearName, setAcademicYearName] = useState("");
  const [timetable, setTimetable] = useState<TimetableItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [todayName, setTodayName] = useState("");

  const loadTimetable = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        router.replace("/login");
        return;
      }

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

      const { data: institution, error: institutionError } = await supabase
        .from("institutions")
        .select("name")
        .eq("id", institutionId)
        .single();

      if (institutionError) throw institutionError;

      setInstitutionName(institution.name || "");

      const { data: studentData, error: studentError } = await supabase
        .from("students")
        .select("id, institution_id, full_name, is_active")
        .eq("institution_id", institutionId)
        .eq("user_id", user.id)
        .single();

      if (studentError) throw studentError;

      const student = studentData as Student & { is_active: boolean };

      if (!student.is_active) {
        throw new Error("Your student account is currently inactive.");
      }

      const { data: academicYear, error: yearError } = await supabase
        .from("academic_years")
        .select("id, name")
        .eq("institution_id", institutionId)
        .eq("is_current", true)
        .maybeSingle();

      if (yearError) throw yearError;

      if (!academicYear) {
        setTimetable([]);
        setAcademicYearName("");
        setClassName("Not assigned");
        setSectionName("Not assigned");
        setRollNumber("Not assigned");
        return;
      }

      setAcademicYearName(academicYear.name || "");

      const { data: enrollment, error: enrollmentError } = await supabase
        .from("enrollments")
        .select("class_id, section_id, roll_number")
        .eq("institution_id", institutionId)
        .eq("student_id", student.id)
        .eq("academic_year_id", academicYear.id)
        .eq("status", "ACTIVE")
        .maybeSingle();

      if (enrollmentError) throw enrollmentError;

      if (!enrollment) {
        setTimetable([]);
        setClassName("Not assigned");
        setSectionName("Not assigned");
        setRollNumber("Not assigned");
        return;
      }

      const enrollmentData = enrollment as Enrollment;

      setRollNumber(enrollmentData.roll_number || "Not assigned");

      const [classResult, sectionResult] = await Promise.all([
        supabase
          .from("classes")
          .select("name")
          .eq("id", enrollmentData.class_id)
          .single(),

        supabase
          .from("sections")
          .select("name")
          .eq("id", enrollmentData.section_id)
          .single(),
      ]);

      if (classResult.error) throw classResult.error;
      if (sectionResult.error) throw sectionResult.error;

      setClassName(classResult.data?.name || "Not assigned");
      setSectionName(sectionResult.data?.name || "Not assigned");

      const { data: timetableData, error: timetableError } = await supabase
        .from("timetable_entries")
        .select(
          "id, class_id, section_id, subject_id, day_of_week, start_time, end_time"
        )
        .eq("institution_id", institutionId)
        .eq("academic_year_id", academicYear.id)
        .eq("class_id", enrollmentData.class_id)
        .eq("section_id", enrollmentData.section_id)
        .order("start_time", { ascending: true });

      if (timetableError) throw timetableError;

      if (!timetableData || timetableData.length === 0) {
        setTimetable([]);
        return;
      }

      const subjectIds = [
        ...new Set(
          timetableData.map((entry) => entry.subject_id).filter(Boolean)
        ),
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

      const formattedTimetable: TimetableItem[] = timetableData.map(
        (entry) => ({
          ...(entry as TimetableEntry),
          subject_name: subjectMap.get(entry.subject_id) || "Subject",
        })
      );

      setTimetable(formattedTimetable);
    } catch (err) {
      console.error("Student timetable error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to load your timetable."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    const today = new Date();

    setTodayName(
      today.toLocaleDateString("en-IN", { weekday: "long" })
    );

    void loadTimetable();
  }, [loadTimetable]);

  const groupedTimetable = useMemo(() => {
    return weekdays.map((day) => ({
      day,
      lessons: timetable
        .filter((entry) => normalizeDay(entry.day_of_week) === day)
        .sort((a, b) => a.start_time.localeCompare(b.start_time)),
    }));
  }, [timetable]);

  const totalClasses = timetable.length;
  const teachingDays = groupedTimetable.filter(
    (group) => group.lessons.length > 0
  ).length;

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
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-orange-600">
              Academic schedule
            </p>

            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              My Timetable
            </h1>

            <p className="mt-2 text-sm text-slate-500">
              View your weekly class schedule and subject timings.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadTimetable()}
            disabled={loading}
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

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
            <div className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-orange-100 border-t-orange-500" />
            <p className="mt-4 text-sm font-medium text-slate-500">
              Loading your timetable...
            </p>
          </div>
        ) : (
          <>
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center gap-3">
                  <div className="rounded-xl bg-orange-100 p-3 text-orange-600">
                    <GraduationCap size={21} />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-slate-500">
                      Class & Section
                    </p>
                    <p className="mt-1 font-bold text-slate-900">
                      {className} - {sectionName}
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center gap-3">
                  <div className="rounded-xl bg-orange-100 p-3 text-orange-600">
                    <BookOpen size={21} />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-slate-500">
                      Weekly Classes
                    </p>
                    <p className="mt-1 font-bold text-slate-900">
                      {totalClasses} periods
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center gap-3">
                  <div className="rounded-xl bg-orange-100 p-3 text-orange-600">
                    <CalendarDays size={21} />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-slate-500">
                      Teaching Days
                    </p>
                    <p className="mt-1 font-bold text-slate-900">
                      {teachingDays} days
                    </p>
                  </div>
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Weekly Schedule
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {academicYearName
                      ? `Academic Year: ${academicYearName}`
                      : "Current academic year"}
                  </p>
                </div>

                <span className="inline-flex w-fit items-center gap-2 rounded-full bg-orange-50 px-3 py-1.5 text-xs font-semibold text-orange-700">
                  <CalendarDays size={14} />
                  Today: {todayName || "—"}
                </span>
              </div>
            </section>

            {timetable.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center shadow-sm">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-50 text-orange-500">
                  <CalendarDays size={27} />
                </div>

                <h2 className="mt-4 text-lg font-bold text-slate-900">
                  No timetable available
                </h2>

                <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
                  No timetable entries were found for your current class and
                  section. Please contact your institution if you think this
                  is incorrect.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                {groupedTimetable.map(({ day, lessons }) => {
                  if (lessons.length === 0) return null;

                  const isToday = todayName === day;

                  return (
                    <section
                      key={day}
                      className={`overflow-hidden rounded-2xl border bg-white shadow-sm ${
                        isToday
                          ? "border-orange-300 ring-1 ring-orange-100"
                          : "border-slate-200"
                      }`}
                    >
                      <div
                        className={`flex items-center justify-between px-5 py-4 ${
                          isToday ? "bg-orange-50" : "bg-slate-50"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                              isToday
                                ? "bg-orange-500 text-white"
                                : "bg-white text-slate-600"
                            }`}
                          >
                            <CalendarDays size={19} />
                          </div>

                          <div>
                            <h3 className="font-bold text-slate-900">
                              {day}
                            </h3>
                            <p className="text-xs text-slate-500">
                              {lessons.length}{" "}
                              {lessons.length === 1 ? "class" : "classes"}
                            </p>
                          </div>
                        </div>

                        {isToday && (
                          <span className="rounded-full bg-orange-500 px-3 py-1 text-xs font-semibold text-white">
                            Today
                          </span>
                        )}
                      </div>

                      <div className="divide-y divide-slate-100">
                        {lessons.map((lesson, index) => (
                          <div
                            key={lesson.id}
                            className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center"
                          >
                            <div className="flex min-w-36 items-center gap-2 text-sm font-semibold text-slate-700">
                              <Clock3
                                size={17}
                                className="shrink-0 text-orange-500"
                              />
                              <span>
                                {formatTime(lesson.start_time)}
                                <span className="mx-1 text-slate-400">
                                  –
                                </span>
                                {formatTime(lesson.end_time)}
                              </span>
                            </div>

                            <div className="flex min-w-0 flex-1 items-center gap-3">
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
                                <BookOpen size={19} />
                              </div>

                              <div className="min-w-0">
                                <p className="font-semibold text-slate-900">
                                  {lesson.subject_name}
                                </p>
                                <p className="mt-1 text-xs text-slate-500">
                                  Period {index + 1}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 text-xs text-slate-400">
                              <MapPin size={14} />
                              <span>Classroom</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
