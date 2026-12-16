
"use client";

import Image from "next/image";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type AcademicYear = {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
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

type EventForm = {
  title: string;
  description: string;
  event_type: string;
  start_date: string;
  end_date: string;
  is_holiday: boolean;
};

type UpcomingItem =
  | {
      kind: "event";
      date: string;
      event: CalendarEvent;
    }
  | {
      kind: "sunday";
      date: string;
    };

const EVENT_TYPES = [
  "Holiday",
  "Examination",
  "Academic",
  "Meeting",
  "Sports",
  "Cultural",
  "Activity",
  "Other",
];

const EMPTY_FORM: EventForm = {
  title: "",
  description: "",
  event_type: "Academic",
  start_date: "",
  end_date: "",
  is_holiday: false,
};

function dateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function dateFromKey(value: string) {
  const [year, month, day] = value.split("-").map(Number);

  return new Date(year, month - 1, day);
}

function formatDate(value: string) {
  if (!value) return "";

  return dateFromKey(value).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatDay(value: string) {
  return dateFromKey(value).toLocaleDateString("en-IN", {
    weekday: "long",
  });
}

function isSunday(value: string) {
  return dateFromKey(value).getDay() === 0;
}

function isWithinAcademicYear(
  value: string,
  year: AcademicYear | undefined
) {
  if (!year) return false;

  return value >= year.start_date && value <= year.end_date;
}

function countSundays(year: AcademicYear | undefined) {
  if (!year) return 0;

  let count = 0;
  const current = dateFromKey(year.start_date);
  const end = dateFromKey(year.end_date);

  while (current <= end) {
    if (current.getDay() === 0) {
      count++;
    }

    current.setDate(current.getDate() + 1);
  }

  return count;
}

function getEventColor(event: CalendarEvent) {
  if (event.is_holiday || event.event_type === "Holiday") {
    return "bg-red-100 text-red-700 border-red-200";
  }

  switch (event.event_type) {
    case "Examination":
      return "bg-purple-100 text-purple-700 border-purple-200";
    case "Meeting":
      return "bg-amber-100 text-amber-700 border-amber-200";
    case "Sports":
      return "bg-green-100 text-green-700 border-green-200";
    case "Cultural":
      return "bg-pink-100 text-pink-700 border-pink-200";
    case "Activity":
      return "bg-cyan-100 text-cyan-700 border-cyan-200";
    default:
      return "bg-blue-100 text-blue-700 border-blue-200";
  }
}

export default function AdminCalendarPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [institutionId, setInstitutionId] = useState("");
  const [institutionName, setInstitutionName] = useState("");

  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [selectedYearId, setSelectedYearId] = useState("");

  const [events, setEvents] = useState<CalendarEvent[]>([]);

  // Stable initial values prevent the Next.js prerender date warning.
  const [currentMonth, setCurrentMonth] = useState(
    () => new Date(2000, 0, 1)
  );

  const [todayKey, setTodayKey] = useState("2000-01-01");

  const [showForm, setShowForm] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);

  const [form, setForm] = useState<EventForm>(EMPTY_FORM);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const selectedYear = academicYears.find(
    (year) => year.id === selectedYearId
  );

  // Set the actual date after the component mounts.
  useEffect(() => {
    const today = new Date();

    setTodayKey(dateKey(today));
    setCurrentMonth(
      new Date(today.getFullYear(), today.getMonth(), 1)
    );
  }, []);

  // Load calendar events for the selected institution and academic year.
  const loadEvents = useCallback(
    async (yearId: string) => {
      if (!institutionId || !yearId) {
        setEvents([]);
        return;
      }

      const { data, error: queryError } = await supabase
        .from("academic_calendar_events")
        .select(
          "id, institution_id, academic_year_id, title, description, event_type, start_date, end_date, is_holiday"
        )
        .eq("institution_id", institutionId)
        .eq("academic_year_id", yearId)
        .order("start_date", { ascending: true });

      if (queryError) {
        setError(
          `Unable to load calendar events: ${queryError.message}`
        );
        setEvents([]);
        return;
      }

      setEvents((data || []) as CalendarEvent[]);
    },
    [institutionId]
  );

  // Authentication and institution initialization.
  useEffect(() => {
    let cancelled = false;

    async function initialize() {
      setLoading(true);
      setError("");

      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (cancelled) return;

      if (authError || !user) {
        router.replace("/login");
        return;
      }

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("must_change_password")
        .eq("id", user.id)
        .maybeSingle();

      if (cancelled) return;

      if (profileError) {
        setError(
          `Unable to verify your profile: ${profileError.message}`
        );
        setLoading(false);
        return;
      }

      if (profile?.must_change_password) {
        router.replace("/admin");
        return;
      }

      const { data: memberships, error: membershipError } =
        await supabase
          .from("institution_memberships")
          .select("institution_id, role")
          .eq("user_id", user.id)
          .eq("role", "institution_admin");

      if (cancelled) return;

      if (membershipError) {
        setError(
          `Unable to verify institution access: ${membershipError.message}`
        );
        setLoading(false);
        return;
      }

      if (!memberships || memberships.length !== 1) {
        router.replace("/login");
        return;
      }

      const currentInstitutionId = memberships[0].institution_id;

      const { data: institution, error: institutionError } =
        await supabase
          .from("institutions")
          .select("name")
          .eq("id", currentInstitutionId)
          .maybeSingle();

      if (cancelled) return;

      if (institutionError) {
        setError(
          `Unable to load institution: ${institutionError.message}`
        );
        setLoading(false);
        return;
      }

      const { data: years, error: yearsError } = await supabase
        .from("academic_years")
        .select("id, name, start_date, end_date, is_current")
        .eq("institution_id", currentInstitutionId)
        .order("start_date", { ascending: false });

      if (cancelled) return;

      if (yearsError) {
        setError(
          `Unable to load academic years: ${yearsError.message}`
        );
        setLoading(false);
        return;
      }

      const yearList = (years || []) as AcademicYear[];

      const defaultYear =
        yearList.find((year) => year.is_current) || yearList[0];

      setInstitutionId(currentInstitutionId);
      setInstitutionName(institution?.name || "");
      setAcademicYears(yearList);

      if (defaultYear) {
        setSelectedYearId(defaultYear.id);

        const today = new Date();
        const start = dateFromKey(defaultYear.start_date);
        const end = dateFromKey(defaultYear.end_date);

        if (today >= start && today <= end) {
          setCurrentMonth(
            new Date(today.getFullYear(), today.getMonth(), 1)
          );
        } else {
          setCurrentMonth(
            new Date(start.getFullYear(), start.getMonth(), 1)
          );
        }
      }

      setLoading(false);
    }

    initialize();

    return () => {
      cancelled = true;
    };
  }, [router]);

  // Reload events whenever the selected academic year changes.
  useEffect(() => {
    if (institutionId && selectedYearId) {
      loadEvents(selectedYearId);
    } else {
      setEvents([]);
    }
  }, [institutionId, selectedYearId, loadEvents]);

  // Generate the visible six-week calendar.
  const calendarDays = useMemo(() => {
    const firstDay = new Date(
      currentMonth.getFullYear(),
      currentMonth.getMonth(),
      1
    );

    const start = new Date(
      firstDay.getFullYear(),
      firstDay.getMonth(),
      1 - firstDay.getDay()
    );

    return Array.from({ length: 42 }, (_, index) => {
      return new Date(
        start.getFullYear(),
        start.getMonth(),
        start.getDate() + index
      );
    });
  }, [currentMonth]);

  // Count Sundays automatically within the selected academic year.
  const weeklySundayCount = useMemo(
    () => countSundays(selectedYear),
    [selectedYear]
  );

  // Upcoming saved events and automatically generated Sundays.
  const upcomingItems = useMemo(() => {
    if (!selectedYear) return [];

    const items: UpcomingItem[] = [];

    // Add saved events.
    events.forEach((event) => {
      if (event.end_date >= todayKey) {
        items.push({
          kind: "event",
          date: event.start_date,
          event,
        });
      }
    });

    // Generate Sundays without inserting database records.
    const current = dateFromKey(
      selectedYear.start_date > todayKey
        ? selectedYear.start_date
        : todayKey
    );

    const end = dateFromKey(selectedYear.end_date);

    while (current <= end) {
      if (current.getDay() === 0) {
        const sundayDate = dateKey(current);

        items.push({
          kind: "sunday",
          date: sundayDate,
        });
      }

      current.setDate(current.getDate() + 1);
    }

    return items
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 12);
  }, [events, todayKey, selectedYear]);

  function eventsForDay(day: Date) {
    const key = dateKey(day);

    return events.filter(
      (event) => event.start_date <= key && event.end_date >= key
    );
  }

  function openAddForm(date?: string) {
    setEditingEventId(null);

    setForm({
      ...EMPTY_FORM,
      start_date: date || "",
      end_date: date || "",
    });

    setError("");
    setSuccess("");
    setShowForm(true);
  }

  function openEditForm(event: CalendarEvent) {
    setEditingEventId(event.id);

    setForm({
      title: event.title,
      description: event.description || "",
      event_type: event.event_type,
      start_date: event.start_date,
      end_date: event.end_date,
      is_holiday: event.is_holiday,
    });

    setError("");
    setSuccess("");
    setShowForm(true);
  }

  function closeForm() {
    setShowForm(false);
    setEditingEventId(null);
    setForm(EMPTY_FORM);
  }

  async function handleSaveEvent(
    e: React.FormEvent<HTMLFormElement>
  ) {
    e.preventDefault();

    setError("");
    setSuccess("");

    if (!institutionId || !selectedYearId) {
      setError("Please select an academic year first.");
      return;
    }

    if (!form.title.trim()) {
      setError("Please enter an event title.");
      return;
    }

    if (!form.start_date || !form.end_date) {
      setError("Please select both the start date and end date.");
      return;
    }

    if (form.end_date < form.start_date) {
      setError("The end date cannot be earlier than the start date.");
      return;
    }

    if (selectedYear) {
      if (
        form.start_date < selectedYear.start_date ||
        form.end_date > selectedYear.end_date
      ) {
        setError(
          `Event dates must be within the selected academic year (${formatDate(
            selectedYear.start_date
          )} – ${formatDate(selectedYear.end_date)}).`
        );
        return;
      }
    }

    setSaving(true);

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      setSaving(false);
      setError(
        userError
          ? `Unable to verify your login: ${userError.message}`
          : "Your login session could not be verified. Please sign in again."
      );
      return;
    }

    const eventData = {
      institution_id: institutionId,
      academic_year_id: selectedYearId,
      title: form.title.trim(),
      description: form.description.trim() || null,
      event_type: form.is_holiday ? "Holiday" : form.event_type,
      start_date: form.start_date,
      end_date: form.end_date,
      is_holiday: form.is_holiday,
      updated_at: new Date().toISOString(),
    };

    let saveError;

    if (editingEventId) {
      const result = await supabase
        .from("academic_calendar_events")
        .update(eventData)
        .eq("id", editingEventId)
        .eq("institution_id", institutionId)
        .eq("academic_year_id", selectedYearId);

      saveError = result.error;
    } else {
      const result = await supabase
        .from("academic_calendar_events")
        .insert({
          ...eventData,
          created_by: user.id,
        });

      saveError = result.error;
    }

    setSaving(false);

    if (saveError) {
      setError(`Unable to save event: ${saveError.message}`);
      return;
    }

    const wasEditing = Boolean(editingEventId);

    closeForm();

    setSuccess(
      wasEditing
        ? "Calendar event updated successfully."
        : "Calendar event added successfully."
    );

    await loadEvents(selectedYearId);
  }

  async function handleDeleteEvent(event: CalendarEvent) {
    const confirmed = window.confirm(
      `Are you sure you want to delete "${event.title}"? This action cannot be undone.`
    );

    if (!confirmed) return;

    setError("");
    setSuccess("");

    const { error: deleteError } = await supabase
      .from("academic_calendar_events")
      .delete()
      .eq("id", event.id)
      .eq("institution_id", institutionId)
      .eq("academic_year_id", selectedYearId);

    if (deleteError) {
      setError(`Unable to delete event: ${deleteError.message}`);
      return;
    }

    setSuccess("Calendar event deleted successfully.");

    await loadEvents(selectedYearId);
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  function changeMonth(direction: number) {
    setCurrentMonth(
      new Date(
        currentMonth.getFullYear(),
        currentMonth.getMonth() + direction,
        1
      )
    );
  }

  function goToToday() {
    const today = new Date();

    setTodayKey(dateKey(today));

    setCurrentMonth(
      new Date(today.getFullYear(), today.getMonth(), 1)
    );
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          <p className="mt-4 text-sm text-slate-600">
            Loading academic calendar...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3 sm:px-8">
        <Link href="/admin" className="flex items-center">
          <Image
            src="/edify-logo.png"
            alt="Edify"
            width={150}
            height={52}
            priority
            className="h-11 w-auto object-contain"
          />
        </Link>

        <button
          onClick={handleSignOut}
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
        >
          Sign Out
        </button>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {/* Back link */}
        <Link
          href="/admin"
          className="inline-flex items-center text-sm font-semibold text-blue-600 hover:text-blue-800"
        >
          ← Back to Dashboard
        </Link>

        {/* Page title */}
        <div className="mt-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
              Academic Calendar
            </h1>

            <p className="mt-1 text-sm text-slate-500">
              {institutionName ||
                "Manage your institution's academic events"}
            </p>
          </div>

          <button
            onClick={() => openAddForm()}
            disabled={!selectedYearId}
            className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            + Add Calendar Event
          </button>
        </div>

        {/* Alerts */}
        {error && (
          <div className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {success && (
          <div className="mt-5 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
            {success}
          </div>
        )}

        {/* No academic year */}
        {academicYears.length === 0 ? (
          <div className="mt-8 rounded-xl border border-amber-200 bg-amber-50 p-6">
            <h2 className="font-semibold text-amber-900">
              No Academic Year Found
            </h2>

            <p className="mt-2 text-sm text-amber-800">
              Please create an academic year in Class and Section Management
              before adding calendar events.
            </p>

            <Link
              href="/admin/classes"
              className="mt-4 inline-block font-semibold text-blue-700 hover:underline"
            >
              Go to Class and Section Management →
            </Link>
          </div>
        ) : (
          <>
            {/* Academic year selector */}
            <section className="mt-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <label
                    htmlFor="academic-year"
                    className="mb-1 block text-sm font-semibold text-slate-700"
                  >
                    Academic Year
                  </label>

                  <select
                    id="academic-year"
                    value={selectedYearId}
                    onChange={(e) => {
                      const yearId = e.target.value;
                      setSelectedYearId(yearId);

                      const year = academicYears.find(
                        (item) => item.id === yearId
                      );

                      if (year) {
                        const today = new Date();
                        const start = dateFromKey(year.start_date);
                        const end = dateFromKey(year.end_date);

                        if (today >= start && today <= end) {
                          setCurrentMonth(
                            new Date(
                              today.getFullYear(),
                              today.getMonth(),
                              1
                            )
                          );
                        } else {
                          setCurrentMonth(
                            new Date(
                              start.getFullYear(),
                              start.getMonth(),
                              1
                            )
                          );
                        }
                      }

                      closeForm();
                      setError("");
                      setSuccess("");
                    }}
                    className="w-full min-w-56 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 sm:w-auto"
                  >
                    {academicYears.map((year) => (
                      <option key={year.id} value={year.id}>
                        {year.name}
                        {year.is_current ? " (Current)" : ""}
                      </option>
                    ))}
                  </select>
                </div>

                {selectedYear && (
                  <div className="text-sm text-slate-500">
                    <p>
                      {formatDate(selectedYear.start_date)} –{" "}
                      {formatDate(selectedYear.end_date)}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      {selectedYear.name}
                    </p>
                  </div>
                )}
              </div>
            </section>

            {/* Summary cards */}
            <section className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-medium text-slate-500">
                  Total Events
                </p>
                <p className="mt-2 text-3xl font-bold text-slate-900">
                  {events.length}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Saved calendar events
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-medium text-slate-500">
                  Saved Holidays
                </p>
                <p className="mt-2 text-3xl font-bold text-red-600">
                  {events.filter((event) => event.is_holiday).length}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Holidays added by admin
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-medium text-slate-500">
                  Weekly Sundays
                </p>
                <p className="mt-2 text-3xl font-bold text-red-600">
                  {weeklySundayCount}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Automatically marked holidays
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-medium text-slate-500">
                  Examinations
                </p>
                <p className="mt-2 text-3xl font-bold text-purple-600">
                  {events.filter(
                    (event) => event.event_type === "Examination"
                  ).length}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Saved examination events
                </p>
              </div>
            </section>

            {/* Add / Edit Event Form */}
            {showForm && (
              <section className="mt-6 rounded-xl border border-blue-200 bg-white p-5 shadow-sm">
                <div className="mb-5 flex items-center justify-between gap-3">
                  <h2 className="text-lg font-bold text-slate-900">
                    {editingEventId
                      ? "Edit Calendar Event"
                      : "Add Calendar Event"}
                  </h2>

                  <button
                    type="button"
                    onClick={closeForm}
                    className="rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                  >
                    Close
                  </button>
                </div>

                <form onSubmit={handleSaveEvent} className="space-y-4">
                  <div>
                    <label className="mb-1 block text-sm font-semibold text-slate-700">
                      Event Title *
                    </label>

                    <input
                      type="text"
                      required
                      maxLength={150}
                      value={form.title}
                      onChange={(e) =>
                        setForm({ ...form, title: e.target.value })
                      }
                      placeholder="Example: Annual Examination"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-sm font-semibold text-slate-700">
                        Event Type *
                      </label>

                      <select
                        value={form.event_type}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            event_type: e.target.value,
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                      >
                        {EVENT_TYPES.map((type) => (
                          <option key={type} value={type}>
                            {type}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-end pb-2">
                      <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
                        <input
                          type="checkbox"
                          checked={form.is_holiday}
                          onChange={(e) => {
                            const checked = e.target.checked;

                            setForm({
                              ...form,
                              is_holiday: checked,
                              event_type: checked
                                ? "Holiday"
                                : form.event_type === "Holiday"
                                  ? "Academic"
                                  : form.event_type,
                            });
                          }}
                          className="h-4 w-4 rounded border-slate-300 text-blue-600"
                        />
                        Mark this event as a holiday
                      </label>
                    </div>

                    <div>
                      <label className="mb-1 block text-sm font-semibold text-slate-700">
                        Start Date *
                      </label>

                      <input
                        type="date"
                        required
                        min={selectedYear?.start_date}
                        max={selectedYear?.end_date}
                        value={form.start_date}
                        onChange={(e) => {
                          const value = e.target.value;

                          setForm({
                            ...form,
                            start_date: value,
                            end_date:
                              form.end_date && form.end_date < value
                                ? value
                                : form.end_date,
                          });
                        }}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-sm font-semibold text-slate-700">
                        End Date *
                      </label>

                      <input
                        type="date"
                        required
                        min={
                          form.start_date ||
                          selectedYear?.start_date
                        }
                        max={selectedYear?.end_date}
                        value={form.end_date}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            end_date: e.target.value,
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-sm font-semibold text-slate-700">
                      Description
                    </label>

                    <textarea
                      rows={3}
                      maxLength={1000}
                      value={form.description}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          description: e.target.value,
                        })
                      }
                      placeholder="Add event details (optional)"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                    />
                  </div>

                  <div className="flex flex-wrap gap-3 pt-2">
                    <button
                      type="submit"
                      disabled={saving}
                      className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                    >
                      {saving
                        ? "Saving..."
                        : editingEventId
                          ? "Update Event"
                          : "Save Event"}
                    </button>

                    <button
                      type="button"
                      onClick={closeForm}
                      disabled={saving}
                      className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </section>
            )}

            {/* Calendar */}
            <section className="mt-6 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {currentMonth.toLocaleDateString("en-IN", {
                      month: "long",
                      year: "numeric",
                    })}
                  </h2>

                  <p className="text-xs text-slate-500">
                    Sundays are automatically marked as weekly holidays.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={goToToday}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Today
                  </button>

                  <button
                    onClick={() => changeMonth(-1)}
                    aria-label="Previous month"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    ←
                  </button>

                  <button
                    onClick={() => changeMonth(1)}
                    aria-label="Next month"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    →
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(
                  (day) => (
                    <div
                      key={day}
                      className={`py-3 text-center text-xs font-bold uppercase tracking-wide ${
                        day === "Sun"
                          ? "text-red-600"
                          : "text-slate-500"
                      }`}
                    >
                      {day}
                    </div>
                  )
                )}
              </div>

              <div className="grid grid-cols-7">
                {calendarDays.map((day) => {
                  const key = dateKey(day);

                  const isCurrentMonth =
                    day.getMonth() === currentMonth.getMonth();

                  const isToday = key === todayKey;
                  const isWeeklySunday = isSunday(key);
                  const isInAcademicYear = isWithinAcademicYear(
                    key,
                    selectedYear
                  );

                  const dayEvents = eventsForDay(day);

                  return (
                    <div
                      key={key}
                      className={`min-h-28 border-b border-r border-slate-100 p-1.5 sm:min-h-36 sm:p-2 ${
                        !isCurrentMonth
                          ? "bg-slate-50/70"
                          : isWeeklySunday && isInAcademicYear
                            ? "bg-red-50"
                            : "bg-white"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold ${
                            isToday
                              ? "bg-blue-600 text-white"
                              : isWeeklySunday && isInAcademicYear
                                ? "text-red-600"
                                : isCurrentMonth
                                  ? "text-slate-800"
                                  : "text-slate-400"
                          }`}
                        >
                          {day.getDate()}
                        </span>

                        {isCurrentMonth && isInAcademicYear && (
                          <button
                            onClick={() => openAddForm(key)}
                            title="Add event on this date"
                            className="rounded px-1.5 text-lg leading-none text-slate-400 hover:bg-blue-50 hover:text-blue-600"
                          >
                            +
                          </button>
                        )}
                      </div>

                      <div className="mt-1 space-y-1">
                        {isWeeklySunday && isInAcademicYear && (
                          <div
                            title={`Weekly Holiday — ${formatDate(key)}`}
                            className="block w-full truncate rounded border border-red-200 bg-red-100 px-1.5 py-1 text-[10px] font-bold text-red-700 sm:text-xs"
                          >
                            Weekly Holiday
                          </div>
                        )}

                        {dayEvents.slice(0, 3).map((event) => (
                          <button
                            key={event.id}
                            onClick={() => openEditForm(event)}
                            title={`${event.title} — ${formatDate(
                              event.start_date
                            )} to ${formatDate(event.end_date)}`}
                            className={`block w-full truncate rounded border px-1.5 py-1 text-left text-[10px] font-semibold sm:text-xs ${getEventColor(
                              event
                            )}`}
                          >
                            {event.title}
                          </button>
                        ))}

                        {dayEvents.length > 3 && (
                          <p className="px-1 text-[10px] font-medium text-slate-500">
                            +{dayEvents.length - 3} more
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Upcoming Events and Weekly Holidays */}
            <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-bold text-slate-900">
                Upcoming Events & Weekly Holidays
              </h2>

              <p className="mt-1 text-sm text-slate-500">
                Your upcoming saved events and automatically generated Sundays.
              </p>

              {upcomingItems.length === 0 ? (
                <div className="mt-5 rounded-lg bg-slate-50 px-4 py-8 text-center">
                  <p className="font-medium text-slate-700">
                    No upcoming events
                  </p>

                  <p className="mt-1 text-sm text-slate-500">
                    Add an event to start building your academic calendar.
                  </p>
                </div>
              ) : (
                <div className="mt-4 divide-y divide-slate-100">
                  {upcomingItems.map((item) => {
                    if (item.kind === "sunday") {
                      return (
                        <div
                          key={`sunday-${item.date}`}
                          className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-red-700">
                                Sunday – Weekly Holiday
                              </span>

                              <span className="rounded-full border border-red-200 bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700">
                                Automatic Holiday
                              </span>
                            </div>

                            <p className="mt-1 text-sm text-slate-500">
                              {formatDay(item.date)}, {formatDate(item.date)}
                            </p>
                          </div>
                        </div>
                      );
                    }

                    const event = item.event;

                    return (
                      <div
                        key={`event-${event.id}`}
                        className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <button
                          onClick={() => openEditForm(event)}
                          className="min-w-0 text-left"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-slate-900">
                              {event.title}
                            </span>

                            <span
                              className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${getEventColor(
                                event
                              )}`}
                            >
                              {event.is_holiday
                                ? "Holiday"
                                : event.event_type}
                            </span>
                          </div>

                          <p className="mt-1 text-sm text-slate-500">
                            {formatDay(event.start_date)},{" "}
                            {formatDate(event.start_date)}
                            {event.end_date !== event.start_date &&
                              ` – ${formatDate(event.end_date)}`}
                          </p>

                          {event.description && (
                            <p className="mt-1 text-sm text-slate-500">
                              {event.description}
                            </p>
                          )}
                        </button>

                        <div className="flex shrink-0 gap-2">
                          <button
                            onClick={() => openEditForm(event)}
                            className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Edit
                          </button>

                          <button
                            onClick={() => handleDeleteEvent(event)}
                            className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Calendar Legend */}
            <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-sm font-bold text-slate-800">
                Calendar Legend
              </h2>

              <div className="mt-3 flex flex-wrap gap-3">
                {[
                  ["Weekly Holiday (Sunday)", "bg-red-100 text-red-700"],
                  ["Holiday", "bg-red-100 text-red-700"],
                  ["Examination", "bg-purple-100 text-purple-700"],
                  ["Meeting", "bg-amber-100 text-amber-700"],
                  ["Sports", "bg-green-100 text-green-700"],
                  ["Cultural", "bg-pink-100 text-pink-700"],
                  ["Academic / Other", "bg-blue-100 text-blue-700"],
                ].map(([label, color]) => (
                  <span
                    key={label}
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${color}`}
                  >
                    {label}
                  </span>
                ))}
              </div>

              <p className="mt-4 text-xs text-slate-500">
                Sundays are automatically generated as weekly holidays.
                They do not need to be added or deleted manually.
              </p>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
