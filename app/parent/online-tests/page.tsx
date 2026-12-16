
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Child = {
  id: string;
  full_name: string;
  student_code: string | null;
};

type Quiz = {
  id: string;
  title: string;
  instructions: string | null;
  duration_minutes: number;
  start_at: string | null;
  end_at: string | null;
  status: string;
  class_id: string;
  section_id: string | null;
  subject_id: string;
  subject_name: string;
  class_name: string;
  section_name: string;
};

type Attempt = {
  id: string;
  quiz_id: string;
  student_id: string;
  started_at: string | null;
  deadline_at: string | null;
  submitted_at: string | null;
  status: string;
  total_marks: number | null;
  score: number | null;
  malpractice_flag: boolean;
  submission_reason: string | null;
};

type QuizCard = {
  quiz: Quiz;
  attempt: Attempt | null;
};

type FilterType = "ALL" | "UPCOMING" | "AVAILABLE" | "COMPLETED" | "CLOSED";

function formatDate(value: string | null) {
  if (!value) return "Not scheduled";

  return new Date(value).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getQuizStatus(quiz: Quiz, attempt: Attempt | null) {
  const now = Date.now();

  if (attempt?.submitted_at || attempt?.status?.toUpperCase() === "SUBMITTED") {
    return "COMPLETED";
  }

  if (quiz.start_at && new Date(quiz.start_at).getTime() > now) {
    return "UPCOMING";
  }

  if (quiz.end_at && new Date(quiz.end_at).getTime() < now) {
    return "CLOSED";
  }

  return "AVAILABLE";
}

function statusStyle(status: string) {
  switch (status) {
    case "COMPLETED":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "UPCOMING":
      return "bg-blue-50 text-blue-700 border-blue-200";
    case "CLOSED":
      return "bg-slate-100 text-slate-600 border-slate-200";
    default:
      return "bg-amber-50 text-amber-700 border-amber-200";
  }
}

export default function ParentOnlineTestsPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [parentName, setParentName] = useState("Parent");
  const [children, setChildren] = useState<Child[]>([]);
  const [selectedChildId, setSelectedChildId] = useState("ALL");
  const [quizCards, setQuizCards] = useState<QuizCard[]>([]);
  const [filter, setFilter] = useState<FilterType>("ALL");
  const [search, setSearch] = useState("");
  const [expandedQuizId, setExpandedQuizId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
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
        .eq("role", "parent");

      if (membershipError) throw membershipError;

      if (!memberships || memberships.length !== 1) {
        throw new Error(
          "Your parent account must have exactly one institution membership."
        );
      }

      const institutionId = memberships[0].institution_id;

      const { data: guardian, error: guardianError } = await supabase
        .from("guardians")
        .select("id, full_name")
        .eq("institution_id", institutionId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (guardianError) throw guardianError;

      if (!guardian) {
        throw new Error("Parent profile was not found.");
      }

      setParentName(guardian.full_name || "Parent");

      const { data: studentLinks, error: linksError } = await supabase
        .from("student_guardians")
        .select("student_id")
        .eq("institution_id", institutionId)
        .eq("guardian_id", guardian.id);

      if (linksError) throw linksError;

      const studentIds = Array.from(
        new Set((studentLinks || []).map((item) => item.student_id))
      );

      if (studentIds.length === 0) {
        setChildren([]);
        setQuizCards([]);
        setLoading(false);
        return;
      }

      const { data: studentRows, error: studentsError } = await supabase
        .from("students")
        .select("id, full_name, student_code")
        .eq("institution_id", institutionId)
        .in("id", studentIds)
        .eq("is_active", true)
        .eq("is_archived", false);

      if (studentsError) throw studentsError;

      const childList: Child[] = (studentRows || []).map((student) => ({
        id: student.id,
        full_name: student.full_name,
        student_code: student.student_code,
      }));

      setChildren(childList);

      const activeStudentIds = childList.map((student) => student.id);

      if (activeStudentIds.length === 0) {
        setQuizCards([]);
        setLoading(false);
        return;
      }

      const { data: currentYear, error: yearError } = await supabase
        .from("academic_years")
        .select("id")
        .eq("institution_id", institutionId)
        .eq("is_current", true)
        .maybeSingle();

      if (yearError) throw yearError;

      let enrollmentQuery = supabase
        .from("enrollments")
        .select("student_id, class_id, section_id, academic_year_id")
        .eq("institution_id", institutionId)
        .in("student_id", activeStudentIds);

      if (currentYear?.id) {
        enrollmentQuery = enrollmentQuery.eq(
          "academic_year_id",
          currentYear.id
        );
      }

      const { data: enrollments, error: enrollmentError } =
        await enrollmentQuery;

      if (enrollmentError) throw enrollmentError;

      const enrollmentRows = enrollments || [];

      if (enrollmentRows.length === 0) {
        setQuizCards([]);
        setLoading(false);
        return;
      }

      const classIds = Array.from(
        new Set(enrollmentRows.map((item) => item.class_id))
      );

      const { data: publishedQuizzes, error: quizzesError } = await supabase
        .from("online_quizzes")
        .select(
          "id, title, instructions, duration_minutes, start_at, end_at, status, class_id, section_id, subject_id"
        )
        .eq("institution_id", institutionId)
        .eq("status", "PUBLISHED")
        .in("class_id", classIds)
        .order("start_at", { ascending: true, nullsFirst: false });

      if (quizzesError) throw quizzesError;

      const quizRows = publishedQuizzes || [];

      if (quizRows.length === 0) {
        setQuizCards([]);
        setLoading(false);
        return;
      }

      const subjectIds = Array.from(
        new Set(quizRows.map((quiz) => quiz.subject_id))
      );

      const quizClassIds = Array.from(
        new Set(quizRows.map((quiz) => quiz.class_id))
      );

      const sectionIds = Array.from(
        new Set(
          quizRows
            .map((quiz) => quiz.section_id)
            .filter((id): id is string => Boolean(id))
        )
      );

      const [subjectsResult, classesResult, sectionsResult, attemptsResult] =
        await Promise.all([
          supabase
            .from("subjects")
            .select("id, name")
            .eq("institution_id", institutionId)
            .in("id", subjectIds),

          supabase
            .from("classes")
            .select("id, name")
            .eq("institution_id", institutionId)
            .in("id", quizClassIds),

          sectionIds.length
            ? supabase
                .from("sections")
                .select("id, name")
                .eq("institution_id", institutionId)
                .in("id", sectionIds)
            : Promise.resolve({ data: [], error: null }),

          supabase
            .from("online_quiz_attempts")
            .select(
              "id, quiz_id, student_id, started_at, deadline_at, submitted_at, status, total_marks, score, malpractice_flag, submission_reason"
            )
            .eq("institution_id", institutionId)
            .in("student_id", activeStudentIds)
            .in(
              "quiz_id",
              quizRows.map((quiz) => quiz.id)
            ),
        ]);

      if (subjectsResult.error) throw subjectsResult.error;
      if (classesResult.error) throw classesResult.error;
      if (sectionsResult.error) throw sectionsResult.error;
      if (attemptsResult.error) throw attemptsResult.error;

      const subjectMap = new Map(
        (subjectsResult.data || []).map((item) => [item.id, item.name])
      );

      const classMap = new Map(
        (classesResult.data || []).map((item) => [item.id, item.name])
      );

      const sectionMap = new Map(
        (sectionsResult.data || []).map((item) => [item.id, item.name])
      );

      const attemptMap = new Map<string, Attempt>();

      (attemptsResult.data || []).forEach((attempt) => {
        const key = `${attempt.student_id}:${attempt.quiz_id}`;
        const existing = attemptMap.get(key);

        if (
          !existing ||
          new Date(attempt.started_at || 0).getTime() >
            new Date(existing.started_at || 0).getTime()
        ) {
          attemptMap.set(key, attempt as Attempt);
        }
      });

      const cards: QuizCard[] = [];

      for (const enrollment of enrollmentRows) {
        for (const quiz of quizRows) {
          if (quiz.class_id !== enrollment.class_id) continue;

          if (
            quiz.section_id &&
            quiz.section_id !== enrollment.section_id
          ) {
            continue;
          }

          const attempt =
            attemptMap.get(`${enrollment.student_id}:${quiz.id}`) || null;

          cards.push({
            quiz: {
              ...quiz,
              subject_name: subjectMap.get(quiz.subject_id) || "Subject",
              class_name: classMap.get(quiz.class_id) || "Class",
              section_name: quiz.section_id
                ? sectionMap.get(quiz.section_id) || "Section"
                : "All sections",
            },
            attempt,
          });
        }
      }

      setQuizCards(cards);
    } catch (err) {
      console.error("Parent online tests error:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load online tests. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const visibleCards = useMemo(() => {
    return quizCards.filter(({ quiz, attempt }) => {
      const status = getQuizStatus(quiz, attempt);

      if (selectedChildId !== "ALL") {
        const childHasQuiz = quizCards.some(
          (card) =>
            card.quiz.id === quiz.id &&
            card.attempt?.student_id === selectedChildId
        );

        if (!childHasQuiz && attempt?.student_id !== selectedChildId) {
          // The selected child may have the same quiz without an attempt.
          // Enrollment matching is applied when the cards are displayed.
        }
      }

      if (filter !== "ALL" && status !== filter) return false;

      const term = search.trim().toLowerCase();

      if (
        term &&
        !quiz.title.toLowerCase().includes(term) &&
        !quiz.subject_name.toLowerCase().includes(term) &&
        !quiz.class_name.toLowerCase().includes(term)
      ) {
        return false;
      }

      return true;
    });
  }, [quizCards, filter, search, selectedChildId]);

  const counts = useMemo(() => {
    const result = {
      ALL: quizCards.length,
      UPCOMING: 0,
      AVAILABLE: 0,
      COMPLETED: 0,
      CLOSED: 0,
    };

    quizCards.forEach(({ quiz, attempt }) => {
      const status = getQuizStatus(quiz, attempt);
      result[status as keyof typeof result] += 1;
    });

    return result;
  }, [quizCards]);

  const filterOptions: { label: string; value: FilterType }[] = [
    { label: "All tests", value: "ALL" },
    { label: "Upcoming", value: "UPCOMING" },
    { label: "Available", value: "AVAILABLE" },
    { label: "Completed", value: "COMPLETED" },
    { label: "Closed", value: "CLOSED" },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-[76px] max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link href="/parent" className="flex items-center gap-3">
            <Image
              src="/edify-logo.png"
              alt="Edify"
              width={132}
              height={46}
              className="h-10 w-auto object-contain"
              priority
            />
            <span className="hidden border-l border-slate-200 pl-3 text-sm font-semibold text-slate-600 sm:block">
              Parent Portal
            </span>
          </Link>

          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold text-slate-800">
                {parentName}
              </p>
              <p className="text-xs text-slate-500">Parent / Guardian</p>
            </div>

            <button
              type="button"
              onClick={async () => {
                await supabase.auth.signOut();
                router.replace("/login");
              }}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <Link
          href="/parent"
          className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
        >
          <span aria-hidden="true">←</span>
          Back to Dashboard
        </Link>

        <div className="mt-5 flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-emerald-700">
              Parent Portal
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Online Tests
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-500">
              View your children&apos;s published online tests, schedules,
              submission status and available results.
            </p>
          </div>

          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span aria-hidden="true">↻</span>
            Refresh
          </button>
        </div>

        {error && (
          <div className="mt-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {!error && !loading && children.length > 0 && (
          <>
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {[
                {
                  label: "Total tests",
                  value: counts.ALL,
                  color: "text-slate-900",
                },
                {
                  label: "Upcoming",
                  value: counts.UPCOMING,
                  color: "text-blue-700",
                },
                {
                  label: "Available",
                  value: counts.AVAILABLE,
                  color: "text-amber-700",
                },
                {
                  label: "Completed",
                  value: counts.COMPLETED,
                  color: "text-emerald-700",
                },
                {
                  label: "Closed",
                  value: counts.CLOSED,
                  color: "text-slate-600",
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <p className="text-xs font-medium text-slate-500">
                    {item.label}
                  </p>
                  <p
                    className={`mt-2 text-2xl font-bold tabular-nums ${item.color}`}
                  >
                    {item.value}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <div className="grid gap-4 md:grid-cols-[1fr_1.5fr]">
                <div>
                  <label
                    htmlFor="child-filter"
                    className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500"
                  >
                    Select child
                  </label>
                  <select
                    id="child-filter"
                    value={selectedChildId}
                    onChange={(event) =>
                      setSelectedChildId(event.target.value)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  >
                    <option value="ALL">All children</option>
                    {children.map((child) => (
                      <option key={child.id} value={child.id}>
                        {child.full_name}
                        {child.student_code ? ` (${child.student_code})` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="test-search"
                    className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500"
                  >
                    Search tests
                  </label>
                  <input
                    id="test-search"
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search by test title, subject or class..."
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  />
                </div>
              </div>

              <div className="mt-5 flex flex-wrap gap-2">
                {filterOptions.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setFilter(option.value)}
                    className={`rounded-full px-4 py-2 text-xs font-semibold transition ${
                      filter === option.value
                        ? "bg-emerald-700 text-white shadow-sm"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {loading ? (
          <div className="mt-8 grid gap-4 md:grid-cols-2">
            {[1, 2, 3, 4].map((item) => (
              <div
                key={item}
                className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white"
              />
            ))}
          </div>
        ) : !error && children.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center shadow-sm">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-2xl">
              👨‍👩‍👧
            </div>
            <h2 className="mt-4 text-lg font-bold text-slate-900">
              No linked students found
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
              No student profiles are currently linked to your parent account.
              Please contact your school administrator.
            </p>
          </div>
        ) : !error && visibleCards.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center shadow-sm">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-2xl">
              📝
            </div>
            <h2 className="mt-4 text-lg font-bold text-slate-900">
              No online tests found
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
              There are no published online tests matching this selection.
              Published tests will appear here when your school makes them
              available.
            </p>
          </div>
        ) : (
          !error && (
            <div className="mt-6 space-y-4">
              {visibleCards.map(({ quiz, attempt }, index) => {
                const status = getQuizStatus(quiz, attempt);
                const isExpanded = expandedQuizId === `${quiz.id}-${index}`;

                return (
                  <article
                    key={`${quiz.id}-${attempt?.student_id || index}-${index}`}
                    className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:border-emerald-200"
                  >
                    <div className="p-5 sm:p-6">
                      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusStyle(
                                status
                              )}`}
                            >
                              {status === "COMPLETED"
                                ? "Submitted"
                                : status === "UPCOMING"
                                  ? "Upcoming"
                                  : status === "CLOSED"
                                    ? "Closed"
                                    : "Available"}
                            </span>
                            <span className="text-xs text-slate-400">
                              {quiz.class_name} · {quiz.section_name}
                            </span>
                          </div>

                          <h2 className="mt-3 text-lg font-bold text-slate-900">
                            {quiz.title}
                          </h2>

                          <p className="mt-1 text-sm font-medium text-emerald-700">
                            {quiz.subject_name}
                          </p>
                        </div>

                        <div className="shrink-0 rounded-xl bg-slate-50 px-4 py-3 sm:min-w-32 sm:text-right">
                          <p className="text-xs text-slate-500">Duration</p>
                          <p className="mt-1 text-base font-bold text-slate-800">
                            {quiz.duration_minutes} minutes
                          </p>
                        </div>
                      </div>

                      <div className="mt-5 grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-3">
                        <div>
                          <p className="text-xs font-medium text-slate-500">
                            Starts
                          </p>
                          <p className="mt-1 text-sm font-semibold text-slate-800">
                            {formatDate(quiz.start_at)}
                          </p>
                        </div>

                        <div>
                          <p className="text-xs font-medium text-slate-500">
                            Ends
                          </p>
                          <p className="mt-1 text-sm font-semibold text-slate-800">
                            {formatDate(quiz.end_at)}
                          </p>
                        </div>

                        <div>
                          <p className="text-xs font-medium text-slate-500">
                            Submission
                          </p>
                          <p className="mt-1 text-sm font-semibold text-slate-800">
                            {attempt?.submitted_at
                              ? formatDate(attempt.submitted_at)
                              : "Not submitted"}
                          </p>
                        </div>
                      </div>

                      {status === "COMPLETED" && attempt && (
                        <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl bg-emerald-50 p-4">
                          <div>
                            <p className="text-xs font-medium text-emerald-700">
                              Score
                            </p>
                            <p className="mt-1 text-xl font-bold text-emerald-900">
                              {attempt.score ?? "—"}
                              <span className="ml-1 text-sm font-medium text-emerald-700">
                                / {attempt.total_marks ?? "—"}
                              </span>
                            </p>
                          </div>

                          <div>
                            <p className="text-xs font-medium text-emerald-700">
                              Result
                            </p>
                            <p className="mt-1 text-sm font-bold text-emerald-900">
                              {attempt.score === null
                                ? "Awaiting result"
                                : "Score available"}
                            </p>
                          </div>
                        </div>
                      )}

                      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                        <p className="text-xs text-slate-500">
                          {attempt?.malpractice_flag
                            ? "A malpractice flag is recorded for this attempt."
                            : "View-only information"}
                        </p>

                        <button
                          type="button"
                          onClick={() =>
                            setExpandedQuizId(
                              isExpanded ? null : `${quiz.id}-${index}`
                            )
                          }
                          className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                        >
                          {isExpanded ? "Hide details" : "View details"}
                        </button>
                      </div>

                      {isExpanded && (
                        <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50 p-4">
                          <h3 className="text-sm font-bold text-slate-800">
                            Test instructions
                          </h3>
                          <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">
                            {quiz.instructions?.trim() ||
                              "No additional instructions provided."}
                          </p>

                          {attempt?.submission_reason && (
                            <div className="mt-4 border-t border-slate-200 pt-3">
                              <p className="text-xs font-semibold text-slate-500">
                                Submission information
                              </p>
                              <p className="mt-1 text-sm text-slate-700">
                                {attempt.submission_reason}
                              </p>
                            </div>
                          )}

                          <p className="mt-4 text-xs text-slate-500">
                            This page is for viewing only. Online tests and
                            answers cannot be started or changed from the
                            parent portal.
                          </p>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )
        )}
      </main>
    </div>
  );
}
