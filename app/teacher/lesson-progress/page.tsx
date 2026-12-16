
"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type TimetableEntry = {
  id: string;
  institution_id: string;
  academic_year_id: string;
  class_id: string;
  section_id: string | null;
  subject_id: string;
  teacher_id: string;
};

type ScheduledLesson = {
  id: string;
  institution_id: string;
  timetable_entry_id: string;
  lesson_date: string;
  start_time: string;
  end_time: string;
  status: string | null;
  section_id: string | null;
};

type LessonProgress = {
  id: string;
  institution_id: string;
  lesson_id: string;
  teacher_id: string;
  topic: string;
  syllabus_notes: string | null;
  completed_at: string | null;
  created_at: string;
};

type LessonItem = {
  lesson: ScheduledLesson;
  timetable: TimetableEntry;
  className: string;
  sectionName: string;
  subjectName: string;
  progress: LessonProgress | null;
};

function formatDate(value: string) {
  if (!value) return "Not set";

  const date = new Date(`${value.slice(0, 10)}T00:00:00`);

  if (Number.isNaN(date.getTime())) return "Not set";

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatTime(value: string) {
  if (!value) return "";

  const parts = value.split(":");
  const hour = Number(parts[0]);
  const minute = parts[1] || "00";

  if (Number.isNaN(hour)) return value;

  const date = new Date();
  date.setHours(hour, Number(minute), 0, 0);

  return date.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDateTime(value?: string | null) {
  if (!value) return "Not recorded";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "Not recorded";

  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function TeacherLessonProgressPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [teacherName, setTeacherName] = useState("");
  const [institutionId, setInstitutionId] = useState("");
  const [teacherId, setTeacherId] = useState("");

  const [lessons, setLessons] = useState<LessonItem[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");

  const [selectedLesson, setSelectedLesson] =
    useState<LessonItem | null>(null);

  const [topic, setTopic] = useState("");
  const [syllabusNotes, setSyllabusNotes] = useState("");

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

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
        .select("full_name,must_change_password")
        .eq("id", user.id)
        .maybeSingle();

      if (profileError) throw profileError;

      if (profile?.must_change_password) {
        router.replace("/change-password");
        return;
      }

      const { data: membership, error: membershipError } = await supabase
        .from("institution_memberships")
        .select("institution_id")
        .eq("user_id", user.id)
        .eq("role", "teacher")
        .maybeSingle();

      if (membershipError) throw membershipError;

      if (!membership?.institution_id) {
        throw new Error("Teacher institution membership was not found.");
      }

      const institution = membership.institution_id;

      const { data: staff, error: staffError } = await supabase
        .from("staff")
        .select("id,full_name,is_active")
        .eq("institution_id", institution)
        .eq("user_id", user.id)
        .eq("is_active", true)
        .maybeSingle();

      if (staffError) throw staffError;

      if (!staff) {
        throw new Error(
          "Your active teacher profile could not be found. Please contact your administrator."
        );
      }

      setInstitutionId(institution);
      setTeacherId(staff.id);
      setTeacherName(staff.full_name || profile?.full_name || "Teacher");

      // Get the current academic year.
      const { data: years, error: yearsError } = await supabase
        .from("academic_years")
        .select("id,is_current")
        .eq("institution_id", institution);

      if (yearsError) throw yearsError;

      const currentYear = (years || []).find((year) => year.is_current);

      // Get timetable entries assigned to this teacher.
      let timetableQuery = supabase
        .from("timetable_entries")
        .select(
          "id,institution_id,academic_year_id,class_id,section_id,subject_id,teacher_id"
        )
        .eq("institution_id", institution)
        .eq("teacher_id", staff.id);

      if (currentYear) {
        timetableQuery = timetableQuery.eq(
          "academic_year_id",
          currentYear.id
        );
      }

      const { data: timetableRows, error: timetableError } =
        await timetableQuery;

      if (timetableError) throw timetableError;

      const timetableEntries = (timetableRows || []) as TimetableEntry[];

      if (timetableEntries.length === 0) {
        setLessons([]);
        return;
      }

      const timetableIds = timetableEntries.map((item) => item.id);

      const classIds = [
        ...new Set(timetableEntries.map((item) => item.class_id)),
      ];

      const subjectIds = [
        ...new Set(timetableEntries.map((item) => item.subject_id)),
      ];

      // Load scheduled lessons and academic information.
      const [
        scheduledResult,
        classesResult,
        sectionsResult,
        subjectsResult,
      ] = await Promise.all([
        supabase
          .from("scheduled_lessons")
          .select(
            "id,institution_id,timetable_entry_id,lesson_date,start_time,end_time,status,section_id"
          )
          .eq("institution_id", institution)
          .in("timetable_entry_id", timetableIds)
          .order("lesson_date", { ascending: false })
          .order("start_time", { ascending: false }),

        supabase
          .from("classes")
          .select("id,name")
          .eq("institution_id", institution)
          .in("id", classIds),

        supabase
          .from("sections")
          .select("id,name,class_id")
          .eq("institution_id", institution),

        supabase
          .from("subjects")
          .select("id,name")
          .eq("institution_id", institution)
          .in("id", subjectIds),
      ]);

      if (scheduledResult.error) throw scheduledResult.error;
      if (classesResult.error) throw classesResult.error;
      if (sectionsResult.error) throw sectionsResult.error;
      if (subjectsResult.error) throw subjectsResult.error;

      const scheduledRows = (scheduledResult.data || []) as ScheduledLesson[];

      if (scheduledRows.length === 0) {
        setLessons([]);
        return;
      }

      // FIX: Fetch progress using teacher_id and institution_id.
      // Do not send hundreds of lesson IDs in the request URL.
      const { data: progressRows, error: progressError } = await supabase
        .from("lesson_progress")
        .select(
          "id,institution_id,lesson_id,teacher_id,topic,syllabus_notes,completed_at,created_at"
        )
        .eq("institution_id", institution)
        .eq("teacher_id", staff.id);

      if (progressError) throw progressError;

      const classMap = new Map(
        (classesResult.data || []).map((item) => [item.id, item.name])
      );

      const subjectMap = new Map(
        (subjectsResult.data || []).map((item) => [item.id, item.name])
      );

      const sectionMap = new Map(
        (sectionsResult.data || []).map((item) => [item.id, item.name])
      );

      const progressMap = new Map(
        ((progressRows || []) as LessonProgress[]).map((item) => [
          item.lesson_id,
          item,
        ])
      );

      const timetableMap = new Map(
        timetableEntries.map((item) => [item.id, item])
      );

      const mappedLessons: LessonItem[] = scheduledRows
        .map((lesson) => {
          const timetable = timetableMap.get(lesson.timetable_entry_id);

          if (!timetable) return null;

          const sectionId = lesson.section_id || timetable.section_id;

          return {
            lesson,
            timetable,
            className: classMap.get(timetable.class_id) || "Class",
            sectionName: sectionId
              ? sectionMap.get(sectionId) || "Section"
              : "All Sections",
            subjectName:
              subjectMap.get(timetable.subject_id) || "Subject",
            progress: progressMap.get(lesson.id) || null,
          };
        })
        .filter((item): item is LessonItem => item !== null);

      setLessons(mappedLessons);
    } catch (err: unknown) {
      console.error("Lesson Progress loading error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to load Lesson Progress."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredLessons = useMemo(() => {
    const query = search.trim().toLowerCase();

    return lessons.filter((item) => {
      const matchesSearch =
        !query ||
        [
          item.className,
          item.sectionName,
          item.subjectName,
          item.progress?.topic || "",
          item.progress?.syllabus_notes || "",
        ]
          .join(" ")
          .toLowerCase()
          .includes(query);

      const matchesFilter =
        filter === "all" ||
        (filter === "completed" && Boolean(item.progress)) ||
        (filter === "pending" && !item.progress);

      return matchesSearch && matchesFilter;
    });
  }, [lessons, search, filter]);

  const completedCount = lessons.filter((item) => item.progress).length;
  const pendingCount = lessons.length - completedCount;

  function openProgressForm(item: LessonItem) {
    if (item.progress) return;

    setError("");
    setSuccess("");
    setTopic("");
    setSyllabusNotes("");
    setSelectedLesson(item);

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function closeProgressForm() {
    if (saving) return;

    setSelectedLesson(null);
    setTopic("");
    setSyllabusNotes("");
  }

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError("");
    setSuccess("");

    if (!selectedLesson) {
      setError("Please select a scheduled lesson.");
      return;
    }

    if (!topic.trim()) {
      setError("Please enter the completed topic.");
      return;
    }

    if (!institutionId || !teacherId) {
      setError("Teacher account information is missing. Please sign in again.");
      return;
    }

    if (selectedLesson.progress) {
      setError("Progress has already been saved for this lesson.");
      setSelectedLesson(null);
      return;
    }

    try {
      setSaving(true);

      const { error: insertError } = await supabase
        .from("lesson_progress")
        .insert({
          institution_id: institutionId,
          lesson_id: selectedLesson.lesson.id,
          teacher_id: teacherId,
          topic: topic.trim(),
          syllabus_notes: syllabusNotes.trim() || null,
          completed_at: new Date().toISOString(),
        });

      if (insertError) {
        if (
          insertError.code === "23505" ||
          insertError.message.toLowerCase().includes("duplicate")
        ) {
          throw new Error(
            "Progress has already been saved for this lesson. Saved progress cannot be changed by teachers."
          );
        }

        throw insertError;
      }

      setSuccess("Lesson progress saved successfully.");

      setSelectedLesson(null);
      setTopic("");
      setSyllabusNotes("");

      await loadData();
    } catch (err: unknown) {
      console.error("Lesson Progress save error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to save lesson progress."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          <p className="mt-4 text-sm font-medium text-slate-600">
            Loading Lesson Progress...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link href="/teacher" className="flex items-center">
            <Image
              src="/edify-logo.png"
              alt="Edify"
              width={150}
              height={55}
              priority
              className="h-auto w-[125px] object-contain sm:w-[145px]"
            />
          </Link>

          <button
            type="button"
            onClick={handleSignOut}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            Sign Out
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-7">
          <Link
            href="/teacher"
            className="mb-3 inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:text-blue-800"
          >
            <span aria-hidden="true">←</span>
            Back to Teacher Dashboard
          </Link>

          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Lesson Progress
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Record completed topics and syllabus progress for your scheduled lessons.
            </p>
          </div>
        </div>

        {error && (
          <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {success && (
          <div className="mb-5 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
            {success}
          </div>
        )}

        <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Teacher
              </p>
              <h2 className="mt-1 text-xl font-bold text-slate-900">
                {teacherName}
              </h2>
            </div>

            <div className="grid grid-cols-3 gap-3 sm:min-w-[390px]">
              <div className="rounded-xl bg-blue-50 px-3 py-3">
                <p className="text-xs font-semibold text-blue-600">
                  Total Lessons
                </p>
                <p className="mt-1 text-2xl font-bold text-blue-900">
                  {lessons.length}
                </p>
              </div>

              <div className="rounded-xl bg-green-50 px-3 py-3">
                <p className="text-xs font-semibold text-green-600">
                  Recorded
                </p>
                <p className="mt-1 text-2xl font-bold text-green-900">
                  {completedCount}
                </p>
              </div>

              <div className="rounded-xl bg-amber-50 px-3 py-3">
                <p className="text-xs font-semibold text-amber-600">
                  Pending
                </p>
                <p className="mt-1 text-2xl font-bold text-amber-900">
                  {pendingCount}
                </p>
              </div>
            </div>
          </div>
        </section>

        {selectedLesson && (
          <section className="mb-7 rounded-2xl border border-blue-200 bg-white p-5 shadow-sm sm:p-7">
            <div className="mb-6 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  Record Lesson Progress
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Enter the topic completed in this scheduled lesson.
                </p>
              </div>

              <button
                type="button"
                onClick={closeProgressForm}
                disabled={saving}
                className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-500 hover:bg-slate-100 disabled:opacity-50"
              >
                Close
              </button>
            </div>

            <div className="mb-5 rounded-xl bg-blue-50 p-4">
              <p className="font-semibold text-slate-900">
                {selectedLesson.className} · {selectedLesson.sectionName}
              </p>
              <p className="mt-1 text-sm text-blue-800">
                {selectedLesson.subjectName}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                {formatDate(selectedLesson.lesson.lesson_date)} ·{" "}
                {formatTime(selectedLesson.lesson.start_time)} –{" "}
                {formatTime(selectedLesson.lesson.end_time)}
              </p>
            </div>

            <form onSubmit={handleSave} className="space-y-5">
              <div>
                <label className="mb-2 block text-sm font-semibold text-slate-700">
                  Completed Topic *
                </label>
                <input
                  required
                  maxLength={300}
                  value={topic}
                  onChange={(event) => setTopic(event.target.value)}
                  placeholder="Example: Introduction to Algebra"
                  className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-semibold text-slate-700">
                  Syllabus Notes
                </label>
                <textarea
                  rows={5}
                  maxLength={10000}
                  value={syllabusNotes}
                  onChange={(event) => setSyllabusNotes(event.target.value)}
                  placeholder="Add details about what was covered in this lesson..."
                  className="w-full resize-y rounded-xl border border-slate-300 px-3 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                Once saved, this lesson progress becomes read-only for teachers.
                Contact your Institution Administrator if a correction is needed.
              </div>

              <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeProgressForm}
                  disabled={saving}
                  className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saving ? "Saving..." : "Save Lesson Progress"}
                </button>
              </div>
            </form>
          </section>
        )}

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-5">
            <h2 className="text-lg font-bold text-slate-900">
              My Scheduled Lessons
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              View your scheduled lessons and record completed syllabus topics.
            </p>
          </div>

          <div className="mb-5 flex flex-col gap-3 sm:flex-row">
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search class, subject or topic..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />

            <select
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 sm:w-48"
            >
              <option value="all">All Lessons</option>
              <option value="completed">Progress Recorded</option>
              <option value="pending">Not Recorded</option>
            </select>
          </div>

          {lessons.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-14 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-blue-50 text-2xl">
                📚
              </div>
              <h3 className="mt-4 font-semibold text-slate-800">
                No scheduled lessons found
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                Scheduled lessons assigned to you will appear here.
              </p>
            </div>
          ) : filteredLessons.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-10 text-center">
              <p className="font-semibold text-slate-700">
                No matching lessons found
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Try changing your search or filter.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredLessons.map((item) => (
                <article
                  key={item.lesson.id}
                  className="rounded-xl border border-slate-200 p-4 transition hover:border-blue-200 sm:p-5"
                >
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-lg font-bold text-slate-900">
                          {item.subjectName}
                        </h3>

                        {item.progress ? (
                          <span className="rounded-full bg-green-50 px-3 py-1 text-xs font-semibold text-green-700">
                            Progress Recorded
                          </span>
                        ) : (
                          <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700">
                            Not Recorded
                          </span>
                        )}
                      </div>

                      <p className="mt-2 text-sm font-medium text-slate-700">
                        {item.className} · {item.sectionName}
                      </p>

                      <div className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
                        <div>
                          <p className="font-semibold text-slate-500">
                            Lesson Date
                          </p>
                          <p className="mt-1 text-sm text-slate-800">
                            {formatDate(item.lesson.lesson_date)}
                          </p>
                        </div>

                        <div>
                          <p className="font-semibold text-slate-500">
                            Scheduled Time
                          </p>
                          <p className="mt-1 text-sm text-slate-800">
                            {formatTime(item.lesson.start_time)} –{" "}
                            {formatTime(item.lesson.end_time)}
                          </p>
                        </div>
                      </div>

                      {item.progress && (
                        <div className="mt-5 rounded-xl bg-slate-50 p-4">
                          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                            Completed Topic
                          </p>
                          <p className="mt-2 font-semibold text-slate-900">
                            {item.progress.topic}
                          </p>

                          {item.progress.syllabus_notes && (
                            <div className="mt-4">
                              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                                Syllabus Notes
                              </p>
                              <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                                {item.progress.syllabus_notes}
                              </p>
                            </div>
                          )}

                          <p className="mt-4 text-xs text-slate-500">
                            Saved: {formatDateTime(item.progress.created_at)}
                          </p>

                          <div className="mt-3 inline-flex items-center gap-2 text-xs font-semibold text-green-700">
                            <span>🔒</span>
                            Saved progress is read-only
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 lg:flex-col">
                      {item.progress ? (
                        <span className="rounded-lg bg-slate-100 px-4 py-2 text-center text-sm font-semibold text-slate-500">
                          Read Only
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openProgressForm(item)}
                          className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700"
                        >
                          + Record Progress
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
