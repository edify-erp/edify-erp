
"use client";

import Image from "next/image";
import Link from "next/link";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Student = {
  id: string;
  full_name: string;
  current_class_id: string | null;
};

type AcademicYear = {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
};

type CalendarEvent = {
  id: string;
  title: string;
  description: string | null;
  event_type: string;
  start_date: string;
  end_date: string;
  is_holiday: boolean;
};

type Examination = {
  id: string;
  name: string;
  exam_type: string | null;
  start_date: string;
  end_date: string;
  start_time: string | null;
  class_id: string | null;
  status: string | null;
};

type CalendarItem = {
  id: string;
  title: string;
  description: string;
  type: "event" | "holiday" | "exam";
  start_date: string;
  end_date: string;
  start_time?: string | null;
};

const MONTHS = [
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

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function formatDate(date: string) {
  if (!date) return "";
  return new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function dateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isDateBetween(date: string, start: string, end: string) {
  return date >= start && date <= end;
}

function CalendarLoading() {
  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-7xl animate-pulse">
        <div className="h-20 rounded-2xl bg-white" />
        <div className="mt-6 h-96 rounded-2xl bg-white" />
      </div>
    </main>
  );
}

function ParentAcademicCalendarContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [userName, setUserName] = useState("Parent");

  const [students, setStudents] = useState<Student[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState("");

  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [selectedYearId, setSelectedYearId] = useState("");

  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [examinations, setExaminations] = useState<Examination[]>([]);

  const [currentMonth, setCurrentMonth] = useState(
    new Date(2000, 0, 1)
  );
  const [selectedDate, setSelectedDate] = useState("");

  const [showEvents, setShowEvents] = useState(true);
  const [showHolidays, setShowHolidays] = useState(true);
  const [showExams, setShowExams] = useState(true);

  const selectedStudent = useMemo(
    () => students.find((student) => student.id === selectedStudentId) ?? null,
    [students, selectedStudentId]
  );

  const selectedYear = useMemo(
    () =>
      academicYears.find((year) => year.id === selectedYearId) ?? null,
    [academicYears, selectedYearId]
  );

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
        .select("full_name, must_change_password")
        .eq("id", user.id)
        .maybeSingle();

      if (profileError) throw profileError;

      if (profile?.must_change_password) {
        router.replace("/change-password");
        return;
      }

      setUserName(profile?.full_name || "Parent");

      const { data: memberships, error: membershipError } = await supabase
        .from("institution_memberships")
        .select("institution_id, role")
        .eq("user_id", user.id)
        .eq("role", "parent");

      if (membershipError) throw membershipError;

      if (!memberships || memberships.length !== 1) {
        throw new Error(
          "Your parent account must have exactly one institution membership."
        );
      }

      const institutionId = memberships[0].institution_id;

      const { data: guardians, error: guardianError } = await supabase
        .from("guardians")
        .select("id")
        .eq("institution_id", institutionId)
        .eq("user_id", user.id);

      if (guardianError) throw guardianError;

      const guardianIds = (guardians || []).map((guardian) => guardian.id);

      if (guardianIds.length === 0) {
        setStudents([]);
        setAcademicYears([]);
        setEvents([]);
        setExaminations([]);
        setLoading(false);
        return;
      }

      const { data: links, error: linksError } = await supabase
        .from("student_guardians")
        .select("student_id")
        .eq("institution_id", institutionId)
        .in("guardian_id", guardianIds);

      if (linksError) throw linksError;

      const studentIds = [
        ...new Set((links || []).map((link) => link.student_id)),
      ];

      if (studentIds.length === 0) {
        setStudents([]);
        setAcademicYears([]);
        setEvents([]);
        setExaminations([]);
        setLoading(false);
        return;
      }

      const { data: studentRows, error: studentError } = await supabase
        .from("students")
        .select("id, full_name, current_class_id")
        .eq("institution_id", institutionId)
        .in("id", studentIds)
        .order("full_name");

      if (studentError) throw studentError;

      const childList = (studentRows || []) as Student[];
      setStudents(childList);

      const requestedStudentId = searchParams.get("student");
      const initialStudent =
        childList.find((student) => student.id === requestedStudentId) ||
        childList[0];

      if (initialStudent) {
        setSelectedStudentId(initialStudent.id);
      }

      const { data: years, error: yearsError } = await supabase
        .from("academic_years")
        .select("id, name, start_date, end_date, is_current")
        .eq("institution_id", institutionId)
        .order("start_date", { ascending: false });

      if (yearsError) throw yearsError;

      const yearList = (years || []) as AcademicYear[];
      setAcademicYears(yearList);

      const requestedYear = yearList.find((year) => year.is_current);
      const initialYear = requestedYear || yearList[0];

      if (initialYear) {
        setSelectedYearId(initialYear.id);
      }
    } catch (err) {
      console.error("Parent calendar loading error:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load the academic calendar."
      );
    } finally {
      setLoading(false);
    }
  }, [router, searchParams]);

  useEffect(() => {
    void loadParentData();
  }, [loadParentData]);

  useEffect(() => {
    setCurrentMonth(new Date());
    setSelectedDate(dateKey(new Date()));
  }, []);

  const loadCalendarItems = useCallback(async () => {
    if (!selectedYearId || students.length === 0) {
      setEvents([]);
      setExaminations([]);
      return;
    }

    const student = students.find(
      (item) => item.id === selectedStudentId
    );

    if (!student) return;

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return;

    const { data: memberships, error: membershipError } = await supabase
      .from("institution_memberships")
      .select("institution_id")
      .eq("user_id", user.id)
      .eq("role", "parent");

    if (membershipError) {
      setError(membershipError.message);
      return;
    }

    if (!memberships || memberships.length !== 1) return;

    const institutionId = memberships[0].institution_id;

    const [eventResult, examResult] = await Promise.all([
      supabase
        .from("academic_calendar_events")
        .select(
          "id, title, description, event_type, start_date, end_date, is_holiday"
        )
        .eq("institution_id", institutionId)
        .eq("academic_year_id", selectedYearId)
        .order("start_date"),

      supabase
        .from("examinations")
        .select(
          "id, name, exam_type, start_date, end_date, start_time, class_id, status"
        )
        .eq("institution_id", institutionId)
        .eq("academic_year_id", selectedYearId)
        .or(
          student.current_class_id
            ? `class_id.is.null,class_id.eq.${student.current_class_id}`
            : "class_id.is.null"
        )
        .order("start_date"),
    ]);

    if (eventResult.error) {
      setError(eventResult.error.message);
      return;
    }

    if (examResult.error) {
      setError(examResult.error.message);
      return;
    }

    setEvents((eventResult.data || []) as CalendarEvent[]);

    setExaminations(
      ((examResult.data || []) as Examination[]).filter(
        (exam) => exam.status?.toLowerCase() !== "draft"
      )
    );
  }, [selectedYearId, selectedStudentId, students]);

  useEffect(() => {
    void loadCalendarItems();
  }, [loadCalendarItems]);

  const calendarItems = useMemo(() => {
    const items: CalendarItem[] = [];

    if (showEvents) {
      events
        .filter((event) => !event.is_holiday)
        .forEach((event) => {
          items.push({
            id: event.id,
            title: event.title,
            description: event.description || event.event_type || "School event",
            type: "event",
            start_date: event.start_date,
            end_date: event.end_date,
          });
        });
    }

    if (showHolidays) {
      events
        .filter((event) => event.is_holiday)
        .forEach((event) => {
          items.push({
            id: event.id,
            title: event.title,
            description: event.description || "School holiday",
            type: "holiday",
            start_date: event.start_date,
            end_date: event.end_date,
          });
        });
    }

    if (showExams) {
      examinations.forEach((exam) => {
        items.push({
          id: exam.id,
          title: exam.name,
          description: exam.exam_type || "Examination",
          type: "exam",
          start_date: exam.start_date,
          end_date: exam.end_date,
          start_time: exam.start_time,
        });
      });
    }

    return items.sort((a, b) =>
      a.start_date.localeCompare(b.start_date)
    );
  }, [events, examinations, showEvents, showHolidays, showExams]);

  const monthDays = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();

    const firstDay = new Date(year, month, 1);
    const startOffset = firstDay.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: (Date | null)[] = [];

    for (let index = 0; index < startOffset; index++) {
      cells.push(null);
    }

    for (let day = 1; day <= daysInMonth; day++) {
      cells.push(new Date(year, month, day));
    }

    while (cells.length % 7 !== 0) {
      cells.push(null);
    }

    return cells;
  }, [currentMonth]);

  const selectedDayItems = useMemo(
    () =>
      calendarItems.filter((item) =>
        isDateBetween(selectedDate, item.start_date, item.end_date)
      ),
    [calendarItems, selectedDate]
  );

  const upcomingItems = useMemo(() => {
    const today = dateKey(new Date());

    return calendarItems
      .filter((item) => item.end_date >= today)
      .sort((a, b) => a.start_date.localeCompare(b.start_date))
      .slice(0, 6);
  }, [calendarItems]);

  const previousMonth = () => {
    setCurrentMonth(
      new Date(
        currentMonth.getFullYear(),
        currentMonth.getMonth() - 1,
        1
      )
    );
  };

  const nextMonth = () => {
    setCurrentMonth(
      new Date(
        currentMonth.getFullYear(),
        currentMonth.getMonth() + 1,
        1
      )
    );
  };

  const goToToday = () => {
    const today = new Date();
    setCurrentMonth(today);
    setSelectedDate(dateKey(today));
  };

  const changeStudent = (studentId: string) => {
    setSelectedStudentId(studentId);

    const params = new URLSearchParams(searchParams.toString());
    params.set("student", studentId);
    router.replace(`/parent/academic-calendar?${params.toString()}`);
  };

  const itemColor = (type: CalendarItem["type"]) => {
    if (type === "holiday") return "bg-rose-100 text-rose-700";
    if (type === "exam") return "bg-amber-100 text-amber-800";
    return "bg-emerald-100 text-emerald-800";
  };

  if (loading) return <CalendarLoading />;

  return (
    <main className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Image
              src="/edify-logo.png"
              alt="Edify"
              width={145}
              height={48}
              className="h-10 w-auto object-contain"
              priority
            />
            <div className="hidden border-l border-slate-200 pl-3 sm:block">
              <p className="text-sm font-semibold text-slate-800">
                Parent Portal
              </p>
              <p className="text-xs text-slate-500">{userName}</p>
            </div>
          </div>

          <button
            onClick={async () => {
              await supabase.auth.signOut();
              router.replace("/login");
            }}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            Sign Out
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <Link
          href="/parent"
          className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-700 hover:text-emerald-900"
        >
          ← Back to Dashboard
        </Link>

        <div className="mt-5 flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-emerald-700">
              Parent Portal
            </p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl">
              Academic Calendar
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              View school events, holidays and examination schedules.
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            {students.length > 1 && (
              <select
                value={selectedStudentId}
                onChange={(event) => changeStudent(event.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-700 outline-none focus:border-emerald-500"
              >
                {students.map((student) => (
                  <option key={student.id} value={student.id}>
                    {student.full_name}
                  </option>
                ))}
              </select>
            )}

            <select
              value={selectedYearId}
              onChange={(event) => setSelectedYearId(event.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-700 outline-none focus:border-emerald-500"
            >
              {academicYears.map((year) => (
                <option key={year.id} value={year.id}>
                  {year.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {error && (
          <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
            {error}
          </div>
        )}

        {students.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-10 text-center">
            <h2 className="text-lg font-bold text-slate-800">
              No linked students found
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              No student is currently linked to this parent account.
            </p>
          </div>
        ) : academicYears.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-10 text-center">
            <h2 className="text-lg font-bold text-slate-800">
              No academic year found
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              The school has not configured an academic year yet.
            </p>
          </div>
        ) : (
          <>
            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <p className="text-sm text-slate-500">School Events</p>
                <p className="mt-2 text-2xl font-bold text-emerald-700">
                  {events.filter((event) => !event.is_holiday).length}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <p className="text-sm text-slate-500">Holidays</p>
                <p className="mt-2 text-2xl font-bold text-rose-600">
                  {events.filter((event) => event.is_holiday).length}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <p className="text-sm text-slate-500">Examinations</p>
                <p className="mt-2 text-2xl font-bold text-amber-600">
                  {examinations.length}
                </p>
              </div>
            </div>

            <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
              <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4 sm:p-5">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">
                      {MONTHS[currentMonth.getMonth()]}{" "}
                      {currentMonth.getFullYear()}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      {selectedStudent?.full_name || "Student calendar"}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={goToToday}
                      className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Today
                    </button>
                    <button
                      onClick={previousMonth}
                      aria-label="Previous month"
                      className="h-9 w-9 rounded-lg border border-slate-200 text-lg text-slate-700 hover:bg-slate-50"
                    >
                      ‹
                    </button>
                    <button
                      onClick={nextMonth}
                      aria-label="Next month"
                      className="h-9 w-9 rounded-lg border border-slate-200 text-lg text-slate-700 hover:bg-slate-50"
                    >
                      ›
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-4 border-b border-slate-100 px-4 py-3">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                    <input
                      type="checkbox"
                      checked={showEvents}
                      onChange={(event) => setShowEvents(event.target.checked)}
                      className="accent-emerald-600"
                    />
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                    Events
                  </label>

                  <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                    <input
                      type="checkbox"
                      checked={showHolidays}
                      onChange={(event) => setShowHolidays(event.target.checked)}
                      className="accent-rose-600"
                    />
                    <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
                    Holidays
                  </label>

                  <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
                    <input
                      type="checkbox"
                      checked={showExams}
                      onChange={(event) => setShowExams(event.target.checked)}
                      className="accent-amber-600"
                    />
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                    Exams
                  </label>
                </div>

                <div className="grid grid-cols-7 border-b border-slate-100 bg-slate-50">
                  {WEEKDAYS.map((day) => (
                    <div
                      key={day}
                      className="py-3 text-center text-xs font-bold text-slate-500"
                    >
                      {day}
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-7">
                  {monthDays.map((day, index) => {
                    if (!day) {
                      return (
                        <div
                          key={`empty-${index}`}
                          className="min-h-24 border-b border-r border-slate-100 bg-slate-50/50 sm:min-h-28"
                        />
                      );
                    }

                    const key = dateKey(day);
                    const isToday = key === dateKey(new Date());
                    const isSelected = key === selectedDate;

                    const dayItems = calendarItems.filter((item) =>
                      isDateBetween(key, item.start_date, item.end_date)
                    );

                    return (
                      <button
                        key={key}
                        onClick={() => setSelectedDate(key)}
                        className={`min-h-24 border-b border-r border-slate-100 p-1.5 text-left transition hover:bg-emerald-50/50 sm:min-h-28 sm:p-2 ${
                          isSelected ? "bg-emerald-50" : "bg-white"
                        }`}
                      >
                        <span
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold ${
                            isSelected
                              ? "bg-emerald-600 text-white"
                              : isToday
                                ? "border border-emerald-600 text-emerald-700"
                                : "text-slate-700"
                          }`}
                        >
                          {day.getDate()}
                        </span>

                        <div className="mt-1 space-y-1">
                          {dayItems.slice(0, 2).map((item) => (
                            <div
                              key={`${item.type}-${item.id}`}
                              className={`truncate rounded px-1 py-1 text-[9px] font-semibold sm:text-[10px] ${itemColor(
                                item.type
                              )}`}
                              title={item.title}
                            >
                              {item.title}
                            </div>
                          ))}

                          {dayItems.length > 2 && (
                            <p className="px-1 text-[9px] font-semibold text-slate-500">
                              +{dayItems.length - 2} more
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              <aside className="space-y-6">
                <section className="rounded-2xl border border-slate-200 bg-white p-5">
                  <h2 className="font-bold text-slate-900">
                    Selected Date
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {selectedDate ? formatDate(selectedDate) : "Select a date"}
                  </p>

                  <div className="mt-4 space-y-3">
                    {selectedDayItems.length === 0 ? (
                      <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
                        No events scheduled for this date.
                      </p>
                    ) : (
                      selectedDayItems.map((item) => (
                        <div
                          key={`${item.type}-${item.id}`}
                          className="rounded-xl border border-slate-100 p-3"
                        >
                          <span
                            className={`inline-block rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${itemColor(
                              item.type
                            )}`}
                          >
                            {item.type}
                          </span>
                          <h3 className="mt-2 text-sm font-bold text-slate-800">
                            {item.title}
                          </h3>
                          <p className="mt-1 text-xs text-slate-500">
                            {item.description}
                          </p>
                          {item.start_time && (
                            <p className="mt-2 text-xs font-semibold text-slate-600">
                              Time: {item.start_time}
                            </p>
                          )}
                          {item.start_date !== item.end_date && (
                            <p className="mt-2 text-xs text-slate-500">
                              {formatDate(item.start_date)} –{" "}
                              {formatDate(item.end_date)}
                            </p>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </section>

                <section className="rounded-2xl border border-slate-200 bg-white p-5">
                  <h2 className="font-bold text-slate-900">
                    Upcoming Activities
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Next scheduled events and examinations
                  </p>

                  <div className="mt-4 space-y-4">
                    {upcomingItems.length === 0 ? (
                      <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
                        No upcoming activities.
                      </p>
                    ) : (
                      upcomingItems.map((item) => (
                        <div
                          key={`${item.type}-${item.id}`}
                          className="flex gap-3"
                        >
                          <div
                            className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${
                              item.type === "holiday"
                                ? "bg-rose-500"
                                : item.type === "exam"
                                  ? "bg-amber-500"
                                  : "bg-emerald-500"
                            }`}
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-800">
                              {item.title}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {formatDate(item.start_date)}
                              {item.start_date !== item.end_date
                                ? ` – ${formatDate(item.end_date)}`
                                : ""}
                            </p>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              </aside>
            </div>
          </>
        )}
      </div>
    </main>
  );
}

export default function ParentAcademicCalendarPage() {
  return (
    <Suspense fallback={<CalendarLoading />}>
      <ParentAcademicCalendarContent />
    </Suspense>
  );
}
