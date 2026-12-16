
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import TeacherSidebar from "../components/TeacherSidebar";
import { supabase } from "@/lib/supabase";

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
  created_at: string;
};

type CalendarDay = {
  date: Date;
  dateKey: string;
  isCurrentMonth: boolean;
};

const db = supabase as any;

const WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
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
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function formatShortDate(value: string) {
  return parseDate(value).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });
}

function formatMonth(date: Date) {
  return date.toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
  });
}

function eventColor(event: CalendarEvent) {
  if (event.is_holiday) {
    return "border-red-200 bg-red-50 text-red-700";
  }

  const type = event.event_type.toLowerCase();

  if (type.includes("exam") || type.includes("test")) {
    return "border-orange-200 bg-orange-50 text-orange-700";
  }

  if (type.includes("meeting")) {
    return "border-purple-200 bg-purple-50 text-purple-700";
  }

  if (type.includes("activity") || type.includes("sport")) {
    return "border-green-200 bg-green-50 text-green-700";
  }

  return "border-blue-200 bg-blue-50 text-blue-700";
}

function eventDotColor(event: CalendarEvent) {
  if (event.is_holiday) return "bg-red-500";

  const type = event.event_type.toLowerCase();

  if (type.includes("exam") || type.includes("test")) {
    return "bg-orange-500";
  }

  if (type.includes("meeting")) return "bg-purple-500";

  if (type.includes("activity") || type.includes("sport")) {
    return "bg-green-500";
  }

  return "bg-blue-500";
}

export default function TeacherCalendarPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [academicYearName, setAcademicYearName] = useState("");
  const [academicYearStart, setAcademicYearStart] = useState("");
  const [academicYearEnd, setAcademicYearEnd] = useState("");

  const [events, setEvents] = useState<CalendarEvent[]>([]);

  const [currentMonth, setCurrentMonth] = useState<Date | null>(null);
  const [selectedDate, setSelectedDate] = useState("");
  const [todayKey, setTodayKey] = useState("");

  useEffect(() => {
    const today = new Date();

    setTodayKey(dateKey(today));
    setSelectedDate(dateKey(today));
    setCurrentMonth(
      new Date(today.getFullYear(), today.getMonth(), 1)
    );
  }, []);

  const loadCalendar = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const {
        data: { user },
        error: authError,
      } = await db.auth.getUser();

      if (authError || !user) {
        window.location.href = "/login";
        return;
      }

      const { data: profile, error: profileError } = await db
        .from("profiles")
        .select("must_change_password")
        .eq("id", user.id)
        .maybeSingle();

      if (profileError) throw profileError;

      if (profile?.must_change_password) {
        window.location.href = "/change-password";
        return;
      }

      const { data: membership, error: membershipError } = await db
        .from("institution_memberships")
        .select("institution_id")
        .eq("user_id", user.id)
        .eq("role", "teacher")
        .limit(1)
        .maybeSingle();

      if (membershipError) throw membershipError;

      if (!membership) {
        throw new Error(
          "Your teacher institution membership could not be found."
        );
      }

      const currentInstitutionId = membership.institution_id;

      const { data: staff, error: staffError } = await db
        .from("staff")
        .select("id, is_active")
        .eq("institution_id", currentInstitutionId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (staffError) throw staffError;

      if (!staff || !staff.is_active) {
        throw new Error("Your teacher account is inactive.");
      }

      const { data: year, error: yearError } = await db
        .from("academic_years")
        .select("id, name, start_date, end_date")
        .eq("institution_id", currentInstitutionId)
        .eq("is_current", true)
        .maybeSingle();

      if (yearError) throw yearError;

      if (!year) {
        throw new Error("No current academic year was found.");
      }

      setAcademicYearName(year.name);
      setAcademicYearStart(year.start_date);
      setAcademicYearEnd(year.end_date);

      const { data: eventRows, error: eventError } = await db
        .from("academic_calendar_events")
        .select(
          "id, institution_id, academic_year_id, title, description, event_type, start_date, end_date, is_holiday, created_at"
        )
        .eq("institution_id", currentInstitutionId)
        .eq("academic_year_id", year.id)
        .order("start_date", { ascending: true });

      if (eventError) throw eventError;

      setEvents(eventRows || []);
    } catch (err: any) {
      setError(err.message || "Unable to load the academic calendar.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCalendar();
  }, [loadCalendar]);

  const calendarDays = useMemo<CalendarDay[]>(() => {
    if (!currentMonth) return [];

    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();

    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);

    const leadingDays = (firstDay.getDay() + 6) % 7;
    const totalDays = lastDay.getDate();
    const totalCells = Math.ceil((leadingDays + totalDays) / 7) * 7;

    return Array.from({ length: totalCells }, (_, index) => {
      const dayNumber = index - leadingDays + 1;
      const date = new Date(year, month, dayNumber);

      return {
        date,
        dateKey: dateKey(date),
        isCurrentMonth: date.getMonth() === month,
      };
    });
  }, [currentMonth]);

  const selectedEvents = useMemo(
    () =>
      events.filter(
        (event) =>
          event.start_date <= selectedDate &&
          event.end_date >= selectedDate
      ),
    [events, selectedDate]
  );

  const monthEvents = useMemo(() => {
    if (!currentMonth) return [];

    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();

    const monthStart = dateKey(new Date(year, month, 1));
    const monthEnd = dateKey(new Date(year, month + 1, 0));

    return events.filter(
      (event) =>
        event.start_date <= monthEnd &&
        event.end_date >= monthStart
    );
  }, [events, currentMonth]);

  const upcomingEvents = useMemo(() => {
    if (!todayKey) return [];

    return events
      .filter((event) => event.end_date >= todayKey)
      .sort((a, b) => a.start_date.localeCompare(b.start_date))
      .slice(0, 6);
  }, [events, todayKey]);

  const holidayCount = useMemo(
    () => monthEvents.filter((event) => event.is_holiday).length,
    [monthEvents]
  );

  const changeMonth = (amount: number) => {
    if (!currentMonth) return;

    const nextMonth = new Date(
      currentMonth.getFullYear(),
      currentMonth.getMonth() + amount,
      1
    );

    setCurrentMonth(nextMonth);
    setSelectedDate(dateKey(nextMonth));
  };

  const goToToday = () => {
    const today = new Date();

    setTodayKey(dateKey(today));
    setCurrentMonth(
      new Date(today.getFullYear(), today.getMonth(), 1)
    );
    setSelectedDate(dateKey(today));
  };

  const eventsForDay = (day: string) =>
    events.filter(
      (event) =>
        event.start_date <= day &&
        event.end_date >= day
    );

  return (
    <div className="min-h-screen bg-slate-50">
      <TeacherSidebar />

      {/* IMPORTANT: DESKTOP CONTENT STARTS BESIDE SIDEBAR, NOT BELOW IT */}
      <main className="min-h-screen w-full lg:fixed lg:inset-y-0 lg:left-64 lg:right-0 lg:min-h-0 lg:w-auto lg:overflow-y-auto">
        <div className="mx-auto max-w-7xl px-4 pb-6 pt-3 sm:px-6 lg:px-8 lg:pt-4">

          {/* PAGE HEADER */}
          <div className="mb-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                  Academic Calendar
                </h1>

                <p className="mt-1 text-sm text-slate-500">
                  View your institution's events, examinations and holidays.
                </p>
              </div>

              <button
                onClick={loadCalendar}
                disabled={loading}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-50"
              >
                {loading ? "Refreshing..." : "↻ Refresh"}
              </button>
            </div>
          </div>

          {error && (
            <div className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {error}
            </div>
          )}

          {loading || !currentMonth || !selectedDate ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
              <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-blue-100 border-t-blue-600" />
              <p className="mt-4 text-sm text-slate-500">
                Loading academic calendar...
              </p>
            </div>
          ) : !error ? (
            <>
              {/* SUMMARY CARDS */}
              <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <p className="text-sm font-medium text-slate-500">
                    Academic Year
                  </p>

                  <p className="mt-2 text-xl font-bold text-slate-900">
                    {academicYearName || "Current Academic Year"}
                  </p>

                  <p className="mt-1 text-xs text-slate-500">
                    {academicYearStart && academicYearEnd
                      ? `${formatShortDate(academicYearStart)} – ${formatDate(academicYearEnd)}`
                      : "Current academic year"}
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <p className="text-sm font-medium text-slate-500">
                    Events This Month
                  </p>

                  <p className="mt-2 text-3xl font-bold text-blue-600">
                    {monthEvents.length}
                  </p>

                  <p className="mt-1 text-xs text-slate-500">
                    Including multi-day events
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <p className="text-sm font-medium text-slate-500">
                    Holidays This Month
                  </p>

                  <p className="mt-2 text-3xl font-bold text-red-600">
                    {holidayCount}
                  </p>

                  <p className="mt-1 text-xs text-slate-500">
                    Holiday events in this month
                  </p>
                </div>
              </div>

              {/* CALENDAR AND UPCOMING EVENTS */}
              <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">

                {/* MONTHLY CALENDAR */}
                <section className="min-w-0 xl:col-span-8">
                  <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">

                    {/* CALENDAR HEADER */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-4 sm:px-6">
                      <div>
                        <h2 className="text-xl font-bold text-slate-900">
                          {formatMonth(currentMonth)}
                        </h2>

                        <p className="mt-1 text-xs text-slate-500">
                          Select a date to view its events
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
                          onClick={() => changeMonth(-1)}
                          aria-label="Previous month"
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-lg text-slate-700 hover:bg-slate-50"
                        >
                          ‹
                        </button>

                        <button
                          onClick={() => changeMonth(1)}
                          aria-label="Next month"
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-lg text-slate-700 hover:bg-slate-50"
                        >
                          ›
                        </button>
                      </div>
                    </div>

                    {/* LEGEND */}
                    <div className="flex flex-wrap gap-x-5 gap-y-2 border-b border-slate-100 px-4 py-3 sm:px-6">
                      <div className="flex items-center gap-2 text-xs text-slate-600">
                        <span className="h-2.5 w-2.5 rounded-full bg-blue-500" />
                        Events
                      </div>

                      <div className="flex items-center gap-2 text-xs text-slate-600">
                        <span className="h-2.5 w-2.5 rounded-full bg-orange-500" />
                        Examinations
                      </div>

                      <div className="flex items-center gap-2 text-xs text-slate-600">
                        <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
                        Holidays
                      </div>

                      <div className="flex items-center gap-2 text-xs text-slate-600">
                        <span className="h-2.5 w-2.5 rounded-full bg-purple-500" />
                        Meetings
                      </div>
                    </div>

                    {/* WEEKDAY HEADINGS */}
                    <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
                      {WEEKDAYS.map((day) => (
                        <div
                          key={day}
                          className="py-3 text-center text-[10px] font-bold uppercase tracking-wide text-slate-500 sm:text-xs"
                        >
                          <span className="hidden sm:inline">{day}</span>
                          <span className="sm:hidden">
                            {day.slice(0, 3)}
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* CALENDAR DAYS */}
                    <div className="grid grid-cols-7">
                      {calendarDays.map((day) => {
                        const dayEvents = eventsForDay(day.dateKey);
                        const isSelected = selectedDate === day.dateKey;
                        const isToday = todayKey === day.dateKey;

                        return (
                          <button
                            key={day.dateKey}
                            onClick={() => setSelectedDate(day.dateKey)}
                            className={`relative flex min-h-[92px] min-w-0 flex-col items-start border-b border-r border-slate-100 p-1.5 text-left transition sm:min-h-[112px] sm:p-2 ${
                              !day.isCurrentMonth
                                ? "bg-slate-50/70"
                                : "bg-white hover:bg-blue-50/50"
                            } ${
                              isSelected
                                ? "z-10 bg-blue-50 ring-2 ring-inset ring-blue-500"
                                : ""
                            }`}
                          >
                            <span
                              className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold sm:h-8 sm:w-8 sm:text-sm ${
                                isToday
                                  ? "bg-blue-600 text-white"
                                  : isSelected
                                    ? "bg-blue-100 text-blue-700"
                                    : day.isCurrentMonth
                                      ? "text-slate-800"
                                      : "text-slate-400"
                              }`}
                            >
                              {day.date.getDate()}
                            </span>

                            <div className="mt-1 w-full space-y-1">
                              {dayEvents.slice(0, 2).map((event) => (
                                <div
                                  key={event.id}
                                  className={`flex min-w-0 items-center gap-1 rounded px-1 py-1 text-left text-[9px] font-semibold leading-tight sm:px-1.5 sm:text-[10px] ${eventColor(event)}`}
                                >
                                  <span
                                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${eventDotColor(event)}`}
                                  />

                                  <span className="truncate">
                                    {event.title}
                                  </span>
                                </div>
                              ))}

                              {dayEvents.length > 2 && (
                                <p className="pl-1 text-[9px] font-semibold text-slate-500 sm:text-[10px]">
                                  +{dayEvents.length - 2} more
                                </p>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500 sm:px-6">
                      Calendar displays events from the current academic year.
                    </div>
                  </div>
                </section>

                {/* SELECTED DATE AND UPCOMING EVENTS */}
                <aside className="space-y-6 xl:col-span-4">

                  {/* SELECTED DATE */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-bold text-slate-900">
                        Selected Date
                      </h2>

                      {selectedDate === todayKey && (
                        <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
                          Today
                        </span>
                      )}
                    </div>

                    <p className="mt-2 text-lg font-bold text-blue-700">
                      {parseDate(selectedDate).toLocaleDateString("en-IN", {
                        weekday: "long",
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })}
                    </p>

                    <div className="mt-4 border-t border-slate-100 pt-4">
                      {selectedEvents.length === 0 ? (
                        <div className="rounded-xl bg-slate-50 p-5 text-center">
                          <p className="text-sm font-medium text-slate-700">
                            No events scheduled
                          </p>

                          <p className="mt-1 text-xs text-slate-500">
                            There are no calendar events for this date.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {selectedEvents.map((event) => (
                            <div
                              key={event.id}
                              className={`rounded-xl border p-4 ${eventColor(event)}`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-bold uppercase tracking-wide">
                                  {event.is_holiday
                                    ? "Holiday"
                                    : event.event_type.replaceAll("_", " ")}
                                </span>

                                {event.is_holiday && (
                                  <span className="rounded-full bg-white/70 px-2 py-1 text-[10px] font-bold">
                                    HOLIDAY
                                  </span>
                                )}
                              </div>

                              <h3 className="mt-2 font-bold">
                                {event.title}
                              </h3>

                              {event.description && (
                                <p className="mt-2 whitespace-pre-wrap text-sm opacity-90">
                                  {event.description}
                                </p>
                              )}

                              <div className="mt-3 border-t border-current/10 pt-2 text-xs opacity-80">
                                {event.start_date === event.end_date
                                  ? formatDate(event.start_date)
                                  : `${formatDate(event.start_date)} – ${formatDate(event.end_date)}`}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* UPCOMING EVENTS */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-bold text-slate-900">
                        Upcoming Events
                      </h2>

                      <span className="text-xs font-medium text-slate-400">
                        Next 6
                      </span>
                    </div>

                    {upcomingEvents.length === 0 ? (
                      <div className="mt-4 rounded-xl bg-slate-50 p-5 text-center">
                        <p className="text-sm text-slate-500">
                          No upcoming events.
                        </p>
                      </div>
                    ) : (
                      <div className="mt-4 space-y-4">
                        {upcomingEvents.map((event) => (
                          <button
                            key={event.id}
                            onClick={() => {
                              setSelectedDate(event.start_date);
                              const date = parseDate(event.start_date);

                              setCurrentMonth(
                                new Date(
                                  date.getFullYear(),
                                  date.getMonth(),
                                  1
                                )
                              );
                            }}
                            className="flex w-full items-start gap-3 text-left"
                          >
                            <div
                              className={`flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl ${
                                event.is_holiday
                                  ? "bg-red-50 text-red-700"
                                  : "bg-blue-50 text-blue-700"
                              }`}
                            >
                              <span className="text-sm font-bold leading-none">
                                {parseDate(event.start_date).getDate()}
                              </span>

                              <span className="mt-1 text-[9px] font-semibold uppercase">
                                {parseDate(event.start_date).toLocaleDateString(
                                  "en-IN",
                                  { month: "short" }
                                )}
                              </span>
                            </div>

                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold text-slate-800">
                                {event.title}
                              </p>

                              <p className="mt-1 text-xs text-slate-500">
                                {event.is_holiday
                                  ? "Holiday"
                                  : event.event_type.replaceAll("_", " ")}
                              </p>

                              {event.start_date !== event.end_date && (
                                <p className="mt-1 text-[11px] text-slate-400">
                                  Until {formatDate(event.end_date)}
                                </p>
                              )}
                            </div>

                            <span className="text-slate-300">›</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </aside>
              </div>

              {/* READ-ONLY NOTE */}
              <div className="mt-5 flex items-start gap-3 rounded-xl border border-blue-100 bg-blue-50 p-4">
                <span className="text-lg">ℹ️</span>

                <div>
                  <p className="text-sm font-semibold text-blue-900">
                    Calendar viewing access
                  </p>

                  <p className="mt-1 text-xs leading-relaxed text-blue-800">
                    This calendar is read-only for teachers. Academic
                    calendar events and holidays are managed by your
                    Institution Administrator.
                  </p>
                </div>
              </div>
            </>
          ) : null}
        </div>
      </main>
    </div>
  );
}
