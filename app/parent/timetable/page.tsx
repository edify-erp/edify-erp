
"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Guardian = {
  id: string;
  full_name: string;
};

type Student = {
  id: string;
  student_code: string;
  full_name: string;
  is_active: boolean;
};

type AcademicYear = {
  id: string;
  name: string;
  start_date: string | null;
  end_date: string | null;
  is_current: boolean;
  status: string | null;
};

type TimetableEntry = {
  day_of_week: number;
  period_no: number | null;
  start_time: string;
  end_time: string;
  room: string | null;
  room_no: string | null;
  subject_id: string | null;
  teacher_id: string | null;
};

type Subject = {
  id: string;
  name: string;
  code: string | null;
};

type Teacher = {
  id: string;
  full_name: string;
};

type TimetableItem = TimetableEntry & {
  subject_name: string;
  subject_code: string;
  teacher_name: string;
};

type PeriodColumn = {
  key: string;
  label: string;
  start_time: string;
  end_time: string;
  sort_order: number;
};

const DAYS = [
  { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" },
  { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" },
  { value: 7, label: "Sunday" },
];

function formatTime(time: string) {
  if (!time) return "";

  const [hours, minutes] = time.split(":");
  const date = new Date();
  date.setHours(Number(hours), Number(minutes), 0, 0);

  return date.toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function getPeriodKey(item: TimetableEntry) {
  if (item.period_no !== null) {
    return `period-${item.period_no}`;
  }

  return `time-${item.start_time}-${item.end_time}`;
}

export default function ParentTimetablePage() {
  const router = useRouter();

  const [guardian, setGuardian] = useState<Guardian | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [institutionId, setInstitutionId] = useState("");
  const [institutionName, setInstitutionName] = useState("School");

  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [selectedAcademicYearId, setSelectedAcademicYearId] = useState("");

  const [timetable, setTimetable] = useState<TimetableItem[]>([]);
  const [className, setClassName] = useState("");
  const [sectionName, setSectionName] = useState("");

  const [loading, setLoading] = useState(true);
  const [timetableLoading, setTimetableLoading] = useState(false);
  const [error, setError] = useState("");
  const [timetableError, setTimetableError] = useState("");

  const selectedStudent =
    students.find((student) => student.id === selectedStudentId) || null;

  const selectedAcademicYear =
    academicYears.find((year) => year.id === selectedAcademicYearId) || null;

  const periodColumns = useMemo<PeriodColumn[]>(() => {
    const columns = new Map<string, PeriodColumn>();

    timetable.forEach((item) => {
      const key = getPeriodKey(item);

      if (!columns.has(key)) {
        columns.set(key, {
          key,
          label:
            item.period_no !== null
              ? `Period ${item.period_no}`
              : "Period",
          start_time: item.start_time,
          end_time: item.end_time,
          sort_order: item.period_no ?? 999,
        });
      }
    });

    return Array.from(columns.values()).sort((a, b) => {
      const timeComparison = a.start_time.localeCompare(b.start_time);

      if (timeComparison !== 0) return timeComparison;

      return a.sort_order - b.sort_order;
    });
  }, [timetable]);

  const totalPeriods = timetable.length;

  const loadParentData = useCallback(async () => {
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
        .select("must_change_password")
        .eq("id", user.id)
        .maybeSingle();

      if (profileError) throw profileError;

      if (profile?.must_change_password) {
        router.replace("/change-password");
        return;
      }

      const { data: memberships, error: membershipError } = await supabase
        .from("institution_memberships")
        .select("institution_id")
        .eq("user_id", user.id)
        .eq("role", "parent")
        .limit(2);

      if (membershipError) throw membershipError;

      if (!memberships || memberships.length !== 1) {
        throw new Error(
          "Your parent account must have exactly one active school membership."
        );
      }

      const currentInstitutionId = memberships[0].institution_id;

      setInstitutionId(currentInstitutionId);

      const { data: institution, error: institutionError } = await supabase
        .from("institutions")
        .select("name")
        .eq("id", currentInstitutionId)
        .maybeSingle();

      if (institutionError) throw institutionError;

      setInstitutionName(institution?.name || "School");

      const { data: guardianData, error: guardianError } = await supabase
        .from("guardians")
        .select("id, full_name")
        .eq("institution_id", currentInstitutionId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (guardianError) throw guardianError;

      if (!guardianData) {
        throw new Error("No parent profile was found for this account.");
      }

      setGuardian(guardianData);

      const { data: guardianLinks, error: linksError } = await supabase
        .from("student_guardians")
        .select("student_id")
        .eq("institution_id", currentInstitutionId)
        .eq("guardian_id", guardianData.id);

      if (linksError) throw linksError;

      const studentIds = [
        ...new Set((guardianLinks || []).map((link) => link.student_id)),
      ];

      if (studentIds.length === 0) {
        setStudents([]);
        setSelectedStudentId("");
        setAcademicYears([]);
        setSelectedAcademicYearId("");
        return;
      }

      const { data: studentData, error: studentsError } = await supabase
        .from("students")
        .select("id, student_code, full_name, is_active")
        .eq("institution_id", currentInstitutionId)
        .in("id", studentIds)
        .order("full_name");

      if (studentsError) throw studentsError;

      const activeStudents = (studentData || []).filter(
        (student) => student.is_active !== false
      );

      setStudents(activeStudents);

      const searchParams = new URLSearchParams(window.location.search);
      const requestedStudentId = searchParams.get("student");

      const initialStudent =
        activeStudents.find(
          (student) => student.id === requestedStudentId
        ) || activeStudents[0];

      setSelectedStudentId(initialStudent?.id || "");

      const { data: yearData, error: yearsError } = await supabase
        .from("academic_years")
        .select("id, name, start_date, end_date, is_current, status")
        .eq("institution_id", currentInstitutionId)
        .order("start_date", { ascending: false });

      if (yearsError) throw yearsError;

      const years = yearData || [];
      setAcademicYears(years);

      const currentYear =
        years.find((year) => year.is_current) || years[0];

      setSelectedAcademicYearId(currentYear?.id || "");
    } catch (err) {
      console.error("Parent timetable page error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to load your parent account details."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadParentData();
  }, [loadParentData]);

  useEffect(() => {
    let cancelled = false;

    async function loadTimetable() {
      if (
        !institutionId ||
        !selectedStudentId ||
        !selectedAcademicYearId
      ) {
        setTimetable([]);
        setClassName("");
        setSectionName("");
        return;
      }

      setTimetableLoading(true);
      setTimetableError("");
      setTimetable([]);
      setClassName("");
      setSectionName("");

      try {
        const { data: enrollment, error: enrollmentError } =
          await supabase
            .from("enrollments")
            .select("class_id, section_id")
            .eq("institution_id", institutionId)
            .eq("student_id", selectedStudentId)
            .eq("academic_year_id", selectedAcademicYearId)
            .limit(1)
            .maybeSingle();

        if (enrollmentError) throw enrollmentError;

        if (!enrollment) {
          if (!cancelled) {
            setTimetable([]);
            setTimetableError(
              "No class enrollment was found for this student in the selected academic year."
            );
          }
          return;
        }

        const [classResult, sectionResult] = await Promise.all([
          supabase
            .from("classes")
            .select("name")
            .eq("id", enrollment.class_id)
            .maybeSingle(),

          supabase
            .from("sections")
            .select("name")
            .eq("id", enrollment.section_id)
            .maybeSingle(),
        ]);

        if (classResult.error) throw classResult.error;
        if (sectionResult.error) throw sectionResult.error;

        const { data: timetableRows, error: timetableQueryError } =
          await supabase
            .from("timetable_entries")
            .select(
              "day_of_week, period_no, start_time, end_time, room, room_no, subject_id, teacher_id"
            )
            .eq("institution_id", institutionId)
            .eq("academic_year_id", selectedAcademicYearId)
            .eq("class_id", enrollment.class_id)
            .eq("section_id", enrollment.section_id)
            .order("day_of_week", { ascending: true })
            .order("start_time", { ascending: true });

        if (timetableQueryError) throw timetableQueryError;

        const rows = (timetableRows || []) as TimetableEntry[];

        const subjectIds = [
          ...new Set(
            rows
              .map((item) => item.subject_id)
              .filter((id): id is string => Boolean(id))
          ),
        ];

        const teacherIds = [
          ...new Set(
            rows
              .map((item) => item.teacher_id)
              .filter((id): id is string => Boolean(id))
          ),
        ];

        const [subjectsResult, teachersResult] = await Promise.all([
          subjectIds.length > 0
            ? supabase
                .from("subjects")
                .select("id, name, code")
                .in("id", subjectIds)
            : Promise.resolve({ data: [], error: null }),

          teacherIds.length > 0
            ? supabase
                .from("staff")
                .select("id, full_name")
                .in("id", teacherIds)
            : Promise.resolve({ data: [], error: null }),
        ]);

        if (subjectsResult.error) throw subjectsResult.error;
        if (teachersResult.error) throw teachersResult.error;

        const subjectMap = new Map<string, Subject>(
          ((subjectsResult.data || []) as Subject[]).map((subject) => [
            subject.id,
            subject,
          ])
        );

        const teacherMap = new Map<string, Teacher>(
          ((teachersResult.data || []) as Teacher[]).map((teacher) => [
            teacher.id,
            teacher,
          ])
        );

        const mappedTimetable: TimetableItem[] = rows.map((item) => {
          const subject = item.subject_id
            ? subjectMap.get(item.subject_id)
            : null;

          const teacher = item.teacher_id
            ? teacherMap.get(item.teacher_id)
            : null;

          return {
            ...item,
            subject_name: subject?.name || "Subject not assigned",
            subject_code: subject?.code || "",
            teacher_name: teacher?.full_name || "Teacher not assigned",
          };
        });

        if (!cancelled) {
          setClassName(classResult.data?.name || "");
          setSectionName(sectionResult.data?.name || "");
          setTimetable(mappedTimetable);
        }
      } catch (err) {
        console.error("Timetable loading error:", err);

        if (!cancelled) {
          setTimetableError(
            err instanceof Error
              ? err.message
              : "Unable to load the timetable."
          );
        }
      } finally {
        if (!cancelled) {
          setTimetableLoading(false);
        }
      }
    }

    loadTimetable();

    return () => {
      cancelled = true;
    };
  }, [institutionId, selectedStudentId, selectedAcademicYearId]);

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-emerald-100 border-t-emerald-600" />
          <p className="mt-4 text-sm font-medium text-slate-500">
            Loading parent portal...
          </p>
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 p-5">
        <div className="w-full max-w-md rounded-2xl border border-red-100 bg-white p-7 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-xl text-red-600">
            !
          </div>
          <h1 className="mt-4 text-lg font-bold text-slate-900">
            Unable to load parent portal
          </h1>
          <p className="mt-2 text-sm text-slate-500">{error}</p>
          <button
            onClick={() => loadParentData()}
            className="mt-5 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Try Again
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50">
      {/* Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Image
              src="/edify-logo.png"
              alt="Edify"
              width={150}
              height={48}
              priority
              className="h-10 w-auto object-contain"
            />

            <div className="hidden min-w-0 border-l border-slate-200 pl-3 sm:block">
              <p className="truncate text-sm font-semibold text-slate-800">
                {institutionName}
              </p>
              <p className="text-xs text-slate-500">Parent Portal</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold text-slate-800">
                {guardian?.full_name || "Parent"}
              </p>
              <p className="text-xs text-slate-500">Guardian Account</p>
            </div>

            <button
              onClick={handleSignOut}
              className="rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-semibold text-slate-600 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {/* Back button */}
        <button
          onClick={() => router.push("/parent")}
          className="mb-5 inline-flex items-center gap-2 rounded-lg text-sm font-semibold text-emerald-700 transition hover:text-emerald-900"
        >
          <span aria-hidden="true">←</span>
          Back to Dashboard
        </button>

        {/* Page heading */}
        <div className="mb-6">
          <p className="text-sm font-semibold uppercase tracking-wider text-emerald-700">
            Parent Portal
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Class Timetable
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            View your child&apos;s weekly class schedule and period timings.
          </p>
        </div>

        {/* Selection panel */}
        <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="student"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Select Child
              </label>

              <select
                id="student"
                value={selectedStudentId}
                onChange={(event) =>
                  setSelectedStudentId(event.target.value)
                }
                disabled={students.length === 0}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-800 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-100"
              >
                {students.length === 0 ? (
                  <option value="">No linked students</option>
                ) : (
                  students.map((student) => (
                    <option key={student.id} value={student.id}>
                      {student.full_name} ({student.student_code})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label
                htmlFor="academicYear"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Academic Year
              </label>

              <select
                id="academicYear"
                value={selectedAcademicYearId}
                onChange={(event) =>
                  setSelectedAcademicYearId(event.target.value)
                }
                disabled={academicYears.length === 0}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-800 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-100"
              >
                {academicYears.length === 0 ? (
                  <option value="">No academic year available</option>
                ) : (
                  academicYears.map((year) => (
                    <option key={year.id} value={year.id}>
                      {year.name}
                      {year.is_current ? " (Current)" : ""}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>
        </section>

        {/* Selected student details */}
        {selectedStudent && (
          <section className="mb-6 rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                  Student
                </p>
                <h2 className="mt-1 text-lg font-bold text-slate-900">
                  {selectedStudent.full_name}
                </h2>
                <p className="mt-0.5 text-sm text-slate-600">
                  Admission No: {selectedStudent.student_code}
                </p>
              </div>

              <div className="text-left sm:text-right">
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                  Class & Section
                </p>
                <p className="mt-1 text-base font-bold text-slate-900">
                  {className || "—"}
                  {sectionName ? ` - ${sectionName}` : ""}
                </p>
                <p className="mt-0.5 text-sm text-slate-600">
                  {selectedAcademicYear?.name || ""}
                </p>
              </div>
            </div>
          </section>
        )}

        {/* Summary */}
        <section className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium text-slate-500">
              Total Periods
            </p>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {timetableLoading ? "—" : totalPeriods}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium text-slate-500">
              School Days
            </p>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {timetableLoading
                ? "—"
                : new Set(timetable.map((item) => item.day_of_week)).size}
            </p>
          </div>

          <div className="col-span-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:col-span-1">
            <p className="text-xs font-medium text-slate-500">
              Academic Year
            </p>
            <p className="mt-2 truncate text-lg font-bold text-slate-900">
              {selectedAcademicYear?.name || "—"}
            </p>
          </div>
        </section>

        {/* Weekly timetable */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="mb-4">
            <h2 className="text-lg font-bold text-slate-900">
              Weekly Schedule
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              All days and period timings are shown in one table.
            </p>
          </div>

          {timetableLoading ? (
            <div className="flex items-center justify-center py-16">
              <div className="text-center">
                <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-emerald-100 border-t-emerald-600" />
                <p className="mt-3 text-sm text-slate-500">
                  Loading weekly timetable...
                </p>
              </div>
            </div>
          ) : timetableError ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-5 text-center">
              <p className="text-sm font-semibold text-amber-800">
                Timetable not available
              </p>
              <p className="mt-1 text-sm text-amber-700">
                {timetableError}
              </p>
            </div>
          ) : timetable.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-12 text-center">
              <div className="text-3xl">📅</div>
              <h3 className="mt-3 text-sm font-bold text-slate-800">
                No timetable entries
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                No periods have been scheduled for this class and academic
                year.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[850px] border-collapse text-left">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="sticky left-0 z-10 min-w-[115px] border-b border-r border-slate-200 bg-slate-100 px-3 py-3 text-xs font-bold uppercase tracking-wide text-slate-600">
                      Day
                    </th>

                    {periodColumns.map((period) => (
                      <th
                        key={period.key}
                        className="min-w-[145px] border-b border-r border-slate-200 px-3 py-2.5 text-center last:border-r-0"
                      >
                        <p className="text-xs font-bold text-slate-800">
                          {period.label}
                        </p>
                        <p className="mt-1 whitespace-nowrap text-[10px] font-medium text-slate-500">
                          {formatTime(period.start_time)} –{" "}
                          {formatTime(period.end_time)}
                        </p>
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {DAYS.map((day, dayIndex) => {
                    const dayPeriods = timetable
                      .filter((item) => item.day_of_week === day.value)
                      .sort((a, b) => {
                        if (
                          a.period_no !== null &&
                          b.period_no !== null
                        ) {
                          return a.period_no - b.period_no;
                        }

                        return a.start_time.localeCompare(b.start_time);
                      });

                    return (
                      <tr
                        key={day.value}
                        className={
                          dayIndex % 2 === 0 ? "bg-white" : "bg-slate-50/70"
                        }
                      >
                        <th className="sticky left-0 z-10 border-b border-r border-slate-200 bg-inherit px-3 py-3 text-xs font-bold text-slate-700">
                          {day.label}
                        </th>

                        {periodColumns.map((period) => {
                          const entry = dayPeriods.find(
                            (item) => getPeriodKey(item) === period.key
                          );

                          return (
                            <td
                              key={`${day.value}-${period.key}`}
                              className="border-b border-r border-slate-200 px-2 py-2.5 align-top last:border-r-0"
                            >
                              {entry ? (
                                <div className="min-h-[54px]">
                                  <p className="text-xs font-bold leading-4 text-slate-800">
                                    {entry.subject_name}
                                  </p>

                                  {entry.subject_code && (
                                    <p className="mt-0.5 text-[10px] text-slate-400">
                                      {entry.subject_code}
                                    </p>
                                  )}

                                  <p className="mt-1 text-[10px] leading-4 text-slate-500">
                                    {entry.teacher_name}
                                  </p>

                                  {(entry.room || entry.room_no) && (
                                    <p className="mt-1 text-[10px] text-emerald-700">
                                      Room: {entry.room || entry.room_no}
                                    </p>
                                  )}
                                </div>
                              ) : (
                                <span className="block py-2 text-center text-xs text-slate-300">
                                  —
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {timetable.length > 0 && !timetableLoading && (
            <p className="mt-3 text-[11px] text-slate-400">
              On smaller screens, swipe horizontally to view all periods.
            </p>
          )}
        </section>

        <footer className="py-6 text-center">
          <p className="text-xs text-slate-400">
            {institutionName} · Powered by Edify
          </p>
        </footer>
      </div>
    </main>
  );
}

