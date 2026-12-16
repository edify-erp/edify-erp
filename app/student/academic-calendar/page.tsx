
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  CalendarCheck,
  PartyPopper,
  Sun,
  X,
} from "lucide-react";

import { supabase } from "@/lib/supabase";
import DashboardLayout from "@/app/components/dashboard/DashboardLayout";
import type { DashboardMenuGroup } from "@/app/components/dashboard/DashboardSidebar";

type AcademicYear = {
  id: string;
  institution_id: string;
  name: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
  status: string | null;
};

type CalendarEvent = {
  id: string;
  institution_id: string;
  academic_year_id: string;
  title: string;
  description: string | null;
  event_type: string;
  start_date: string;
  end_date: string;
  is_holiday: boolean;
};

type Student = {
  id: string;
  institution_id: string;
  user_id: string | null;
  full_name: string;
  is_active: boolean;
};

type CalendarDay = {
  date: string;
  day: number;
  isCurrentMonth: boolean;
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

function dateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function parseDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function formatDate(value: string) {
  return parseDate(value).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatMonth(date: Date) {
  return date.toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
  });
}

function getMonthDays(date: Date): CalendarDay[] {
  const year = date.getFullYear();
  const month = date.getMonth();

  const firstDay = new Date(year, month, 1);
  const startOffset = (firstDay.getDay() + 6) % 7;

  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

  const result: CalendarDay[] = [];

  for (let index = 0; index < totalCells; index++) {
    const currentDate = new Date(year, month, index - startOffset + 1);

    result.push({
      date: dateKey(currentDate),
      day: currentDate.getDate(),
      isCurrentMonth: currentDate.getMonth() === month,
    });
  }

  return result;
}

function isDateInRange(
  date: string,
  startDate: string,
  endDate: string
) {
  return date >= startDate && date <= endDate;
}

function getEventColor(event: CalendarEvent) {
  if (event.is_holiday) {
    return "border-red-200 bg-red-50 text-red-700";
  }

  const type = event.event_type.toLowerCase();

  if (type.includes("exam") || type.includes("test")) {
    return "border-purple-200 bg-purple-50 text-purple-700";
  }

  if (type.includes("meeting")) {
    return "border-blue-200 bg-blue-50 text-blue-700";
  }

  if (type.includes("sport")) {
    return "border-green-200 bg-green-50 text-green-700";
  }

  return "border-orange-200 bg-orange-50 text-orange-700";
}

export default function StudentAcademicCalendarPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [studentName, setStudentName] = useState("");
  const [institutionName, setInstitutionName] = useState("");

  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [selectedYearId, setSelectedYearId] = useState("");

  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [calendarMonth, setCalendarMonth] = useState<Date | null>(null);

  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(
    null
  );

  const [search, setSearch] = useState("");

  const loadCalendar = useCallback(async () => {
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
        .select("institution_id, role")
        .eq("user_id", user.id)
        .eq("role", "college_student");

      if (membershipError) throw membershipError;

      if (!memberships || memberships.length !== 1) {
        throw new Error(
          "Your account does not have exactly one student institution membership."
        );
      }

      const institutionId = memberships[0].institution_id;

      const { data: studentData, error: studentError } = await supabase
        .from("students")
        .select("id, institution_id, user_id, full_name, is_active")
        .eq("institution_id", institutionId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (studentError) throw studentError;

      if (!studentData) {
        throw new Error("Student record not found.");
      }

      if (!studentData.is_active) {
        throw new Error("Your student account is inactive.");
      }

      setStudentName(studentData.full_name || "");

      const { data: institution, error: institutionError } = await supabase
        .from("institutions")
        .select("name")
        .eq("id", institutionId)
        .maybeSingle();

      if (institutionError) throw institutionError;

      setInstitutionName(institution?.name || "");

      const { data: years, error: yearsError } = await supabase
        .from("academic_years")
        .select(
          "id, institution_id, name, start_date, end_date, is_current, status"
        )
        .eq("institution_id", institutionId)
        .order("start_date", { ascending: false });

      if (yearsError) throw yearsError;

      const yearRows = (years || []) as AcademicYear[];

      setAcademicYears(yearRows);

      if (yearRows.length === 0) {
        setSelectedYearId("");
        setEvents([]);
        return;
      }

      const currentYear =
        yearRows.find((year) => year.is_current) || yearRows[0];

      setSelectedYearId((previous) =>
        yearRows.some((year) => year.id === previous)
          ? previous
          : currentYear.id
      );

      const { data: eventRows, error: eventsError } = await supabase
        .from("academic_calendar_events")
        .select(
          "id, institution_id, academic_year_id, title, description, event_type, start_date, end_date, is_holiday"
        )
        .eq("institution_id", institutionId)
        .order("start_date", { ascending: true });

      if (eventsError) throw eventsError;

      setEvents((eventRows || []) as CalendarEvent[]);
    } catch (err) {
      console.error("Academic calendar error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to load the academic calendar."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadCalendar();
  }, [loadCalendar]);

  const selectedYear = academicYears.find(
    (year) => year.id === selectedYearId
  );

  const yearEvents = useMemo(() => {
    return events.filter((event) => event.academic_year_id === selectedYearId);
  }, [events, selectedYearId]);

  const filteredEvents = useMemo(() => {
    const query = search.trim().toLowerCase();

    return yearEvents.filter((event) => {
      if (!query) return true;

      return (
        event.title.toLowerCase().includes(query) ||
        event.event_type.toLowerCase().includes(query) ||
        (event.description || "").toLowerCase().includes(query)
      );
    });
  }, [yearEvents, search]);

  const monthDays = useMemo(
    () => (calendarMonth ? getMonthDays(calendarMonth) : []),
    [calendarMonth]
  );

  const currentMonthEvents = useMemo(() => {
    if (!calendarMonth) return [];

    const monthStart = dateKey(
      new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1)
    );

    const monthEnd = dateKey(
      new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 0)
    );

    return filteredEvents.filter(
      (event) =>
        event.start_date <= monthEnd && event.end_date >= monthStart
    );
  }, [calendarMonth, filteredEvents]);

  const holidayCount = yearEvents.filter(
    (event) => event.is_holiday
  ).length;

  const eventCount = yearEvents.length;

  const moveMonth = (amount: number) => {
    setCalendarMonth((previous) => {
      if (!previous) return previous;

      return new Date(
        previous.getFullYear(),
        previous.getMonth() + amount,
        1
      );
    });
  };

  const goToToday = () => {
    setCalendarMonth(new Date());
  };

  const changeAcademicYear = (yearId: string) => {
    setSelectedYearId(yearId);

    const year = academicYears.find((item) => item.id === yearId);

    if (year) {
      setCalendarMonth(parseDate(year.start_date));
    }

    setSelectedEvent(null);
  };

  useEffect(() => {
  if (!selectedYear) return;

  setCalendarMonth(new Date());
}, [selectedYearId]);

  const selectedYearEvents = useMemo(() => {
    if (!selectedYear) return [];

    return filteredEvents.filter((event) =>
      isDateInRange(
        event.start_date,
        selectedYear.start_date,
        selectedYear.end_date
      )
    );
  }, [filteredEvents, selectedYear]);

  const todayKey = calendarMonth ? dateKey(new Date()) : "";

  return (
    <DashboardLayout
      portalLabel="STUDENT PORTAL"
      userName={studentName || "Student"}
      schoolName={institutionName}
      groups={menuGroups}
      theme="student"
      onSignOut={async () => {
        await supabase.auth.signOut();
        router.replace("/login");
      }}
    >
      <div className="mx-auto w-full max-w-7xl space-y-6">
        {/* HEADER */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-orange-600">
              <CalendarDays size={17} />
              Academic Schedule
            </div>

            <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
              Academic Calendar
            </h1>

            <p className="mt-1 text-sm text-slate-500">
              View school holidays, examinations and academic events.
            </p>
          </div>

          <button
            type="button"
            onClick={loadCalendar}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw
              size={16}
              className={loading ? "animate-spin" : ""}
            />
            Refresh
          </button>
        </div>

        {/* ERROR */}
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex min-h-64 flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white">
            <Loader2 size={34} className="animate-spin text-orange-500" />
            <p className="mt-4 text-sm text-slate-500">
              Loading academic calendar...
            </p>
          </div>
        ) : academicYears.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <CalendarDays
              size={40}
              className="mx-auto text-slate-400"
            />
            <h2 className="mt-4 font-bold text-slate-800">
              No academic year found
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              Your institution has not configured an academic year.
            </p>
          </div>
        ) : (
          <>
            {/* YEAR SELECTOR */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <label className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-500">
                Select Academic Year
              </label>

              <select
                value={selectedYearId}
                onChange={(event) => changeAcademicYear(event.target.value)}
                className="w-full max-w-sm rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-800 outline-none focus:border-orange-400 focus:ring-4 focus:ring-orange-50"
              >
                {academicYears.map((year) => (
                  <option key={year.id} value={year.id}>
                    {year.name}
                    {year.is_current ? " (Current)" : ""}
                  </option>
                ))}
              </select>

              {selectedYear && (
                <p className="mt-3 text-xs text-slate-500">
                  Academic period: {formatDate(selectedYear.start_date)} –{" "}
                  {formatDate(selectedYear.end_date)}
                </p>
              )}
            </div>

            {/* SUMMARY */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-orange-100 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-slate-500">
                      Total Events
                    </p>
                    <p className="mt-2 text-3xl font-bold text-slate-900">
                      {eventCount}
                    </p>
                  </div>
                  <div className="rounded-xl bg-orange-50 p-3 text-orange-600">
                    <CalendarDays size={23} />
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-red-100 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-slate-500">
                      Holiday Events
                    </p>
                    <p className="mt-2 text-3xl font-bold text-slate-900">
                      {holidayCount}
                    </p>
                  </div>
                  <div className="rounded-xl bg-red-50 p-3 text-red-600">
                    <Sun size={23} />
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-green-100 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-slate-500">
                      Academic Year
                    </p>
                    <p className="mt-2 text-lg font-bold text-slate-900">
                      {selectedYear?.name || "—"}
                    </p>
                  </div>
                  <div className="rounded-xl bg-green-50 p-3 text-green-600">
                    <CalendarCheck size={23} />
                  </div>
                </div>
              </div>
            </div>

            {/* CALENDAR */}
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-col gap-4 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    {calendarMonth ? formatMonth(calendarMonth) : "Calendar"}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Sundays are marked as weekly holidays.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={goToToday}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Today
                  </button>

                  <button
                    type="button"
                    onClick={() => moveMonth(-1)}
                    className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                    aria-label="Previous month"
                  >
                    <ChevronLeft size={19} />
                  </button>

                  <button
                    type="button"
                    onClick={() => moveMonth(1)}
                    className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                    aria-label="Next month"
                  >
                    <ChevronRight size={19} />
                  </button>
                </div>
              </div>

              {/* LEGEND */}
              <div className="flex flex-wrap gap-4 border-b border-slate-100 px-5 py-3 text-xs text-slate-600">
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
                  Holiday
                </span>
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-purple-500" />
                  Examination
                </span>
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-orange-500" />
                  Event
                </span>
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-slate-400" />
                  Sunday
                </span>
              </div>

              {/* WEEKDAYS */}
              <div className="grid grid-cols-7 border-b border-slate-100 bg-slate-50">
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(
                  (day) => (
                    <div
                      key={day}
                      className={`py-3 text-center text-xs font-bold ${
                        day === "Sun"
                          ? "text-red-500"
                          : "text-slate-500"
                      }`}
                    >
                      {day}
                    </div>
                  )
                )}
              </div>

              {/* MONTH DAYS */}
              <div className="grid grid-cols-7">
                {monthDays.map((day) => {
                  const isSunday =
                    parseDate(day.date).getDay() === 0;

                  const dayEvents = filteredEvents.filter(
                    (event) =>
                      day.date >= event.start_date &&
                      day.date <= event.end_date
                  );

                  const isToday = day.date === todayKey;

                  return (
                    <div
                      key={day.date}
                      className={`min-h-24 border-b border-r border-slate-100 p-1.5 sm:min-h-32 sm:p-2 ${
                        !day.isCurrentMonth
                          ? "bg-slate-50/70"
                          : "bg-white"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold ${
                            isToday
                              ? "bg-orange-500 text-white"
                              : isSunday && day.isCurrentMonth
                                ? "text-red-500"
                                : day.isCurrentMonth
                                  ? "text-slate-700"
                                  : "text-slate-300"
                          }`}
                        >
                          {day.day}
                        </span>

                        {isSunday && day.isCurrentMonth && (
                          <span className="hidden text-[9px] font-semibold text-red-400 sm:inline">
                            SUN
                          </span>
                        )}
                      </div>

                      <div className="mt-1 space-y-1">
                        {dayEvents.slice(0, 2).map((event) => (
                          <button
                            key={event.id}
                            type="button"
                            onClick={() => setSelectedEvent(event)}
                            title={event.title}
                            className={`block w-full truncate rounded-md border px-1.5 py-1 text-left text-[9px] font-semibold sm:text-[11px] ${getEventColor(
                              event
                            )}`}
                          >
                            {event.title}
                          </button>
                        ))}

                        {dayEvents.length > 2 && (
                          <p className="px-1 text-[9px] font-semibold text-slate-500">
                            +{dayEvents.length - 2} more
                          </p>
                        )}

                        {isSunday &&
                          day.isCurrentMonth &&
                          dayEvents.length === 0 && (
                            <span className="hidden rounded-md bg-red-50 px-1.5 py-1 text-[10px] text-red-500 sm:block">
                              Sunday
                            </span>
                          )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* EVENT LIST */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Academic Events
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Events for the selected month
                  </p>
                </div>

                <div className="relative w-full sm:max-w-xs">
                  <Search
                    size={16}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search events..."
                    className="w-full rounded-lg border border-slate-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-orange-400"
                  />
                </div>
              </div>

              <div className="mt-5 space-y-3">
                {currentMonthEvents.length === 0 ? (
                  <div className="rounded-xl bg-slate-50 p-8 text-center">
                    <PartyPopper
                      size={30}
                      className="mx-auto text-slate-400"
                    />
                    <p className="mt-3 text-sm font-semibold text-slate-700">
                      No events for this month
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      School events and holidays will appear here.
                    </p>
                  </div>
                ) : (
                  currentMonthEvents.map((event) => (
                    <button
                      key={event.id}
                      type="button"
                      onClick={() => setSelectedEvent(event)}
                      className="flex w-full flex-col gap-3 rounded-xl border border-slate-200 p-4 text-left transition hover:border-orange-200 hover:bg-orange-50/30 sm:flex-row sm:items-center"
                    >
                      <div
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                          event.is_holiday
                            ? "bg-red-50 text-red-600"
                            : "bg-orange-50 text-orange-600"
                        }`}
                      >
                        {event.is_holiday ? (
                          <Sun size={21} />
                        ) : (
                          <CalendarDays size={21} />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-slate-800">
                          {event.title}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {formatDate(event.start_date)}
                          {event.end_date !== event.start_date &&
                            ` – ${formatDate(event.end_date)}`}
                        </p>
                      </div>

                      <span
                        className={`w-fit rounded-full border px-3 py-1 text-xs font-semibold ${getEventColor(
                          event
                        )}`}
                      >
                        {event.is_holiday ? "Holiday" : event.event_type}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* FULL YEAR EVENT LIST */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-bold text-slate-900">
                All Events in {selectedYear?.name}
              </h2>

              <div className="mt-4 space-y-3">
                {selectedYearEvents.length === 0 ? (
                  <p className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">
                    No academic events have been added for this year.
                  </p>
                ) : (
                  selectedYearEvents.map((event) => (
                    <button
                      key={event.id}
                      type="button"
                      onClick={() => setSelectedEvent(event)}
                      className="flex w-full items-center gap-3 rounded-xl border border-slate-100 p-3 text-left hover:bg-slate-50"
                    >
                      <div className="rounded-lg bg-slate-100 p-2 text-slate-600">
                        <CalendarDays size={18} />
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-800">
                          {event.title}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {formatDate(event.start_date)}
                          {event.end_date !== event.start_date &&
                            ` – ${formatDate(event.end_date)}`}
                        </p>
                      </div>

                      <span
                        className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold ${getEventColor(
                          event
                        )}`}
                      >
                        {event.is_holiday ? "Holiday" : event.event_type}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </>
        )}

        {/* EVENT DETAILS MODAL */}
        {selectedEvent && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
            onClick={() => setSelectedEvent(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="event-title"
              className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span
                    className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${getEventColor(
                      selectedEvent
                    )}`}
                  >
                    {selectedEvent.is_holiday
                      ? "Holiday"
                      : selectedEvent.event_type}
                  </span>

                  <h2
                    id="event-title"
                    className="mt-3 text-xl font-bold text-slate-900"
                  >
                    {selectedEvent.title}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedEvent(null)}
                  className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  aria-label="Close event details"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="mt-5 space-y-4">
                <div className="flex items-start gap-3 text-sm text-slate-600">
                  <Clock size={18} className="mt-0.5 shrink-0 text-orange-500" />
                  <div>
                    <p className="font-semibold text-slate-800">
                      Event Date
                    </p>
                    <p className="mt-1">
                      {formatDate(selectedEvent.start_date)}
                      {selectedEvent.end_date !== selectedEvent.start_date &&
                        ` – ${formatDate(selectedEvent.end_date)}`}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 text-sm text-slate-600">
                  <MapPin
                    size={18}
                    className="mt-0.5 shrink-0 text-orange-500"
                  />
                  <div>
                    <p className="font-semibold text-slate-800">
                      Event Type
                    </p>
                    <p className="mt-1">
                      {selectedEvent.is_holiday
                        ? "Holiday"
                        : selectedEvent.event_type}
                    </p>
                  </div>
                </div>

                {selectedEvent.description && (
                  <div className="rounded-xl bg-slate-50 p-4">
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                      Description
                    </p>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                      {selectedEvent.description}
                    </p>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="mt-6 w-full rounded-xl bg-orange-500 px-4 py-3 text-sm font-bold text-white hover:bg-orange-600"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
