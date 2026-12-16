
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  CalendarDays,
  Clock3,
  CheckCircle2,
  AlertCircle,
  FileText,
  Paperclip,
  RefreshCw,
  Search,
  GraduationCap,
  MessageSquare,
  ClipboardList,
} from "lucide-react";

import { supabase } from "@/lib/supabase";
import DashboardLayout from "@/app/components/dashboard/DashboardLayout";
import type { DashboardMenuGroup } from "@/app/components/dashboard/DashboardSidebar";

type Homework = {
  id: string;
  institution_id: string;
  class_id: string;
  section_id: string | null;
  subject_id: string;
  teacher_id: string;
  title: string;
  instructions: string | null;
  assigned_at: string;
  due_at: string | null;
  created_at: string;
};

type HomeworkAttachment = {
  id: string;
  homework_id: string;
  file_name: string;
  storage_path: string;
  mime_type: string;
  file_size: number;
};

type HomeworkSubmission = {
  id: string;
  homework_id: string;
  student_id: string;
  submission_text: string | null;
  file_path: string | null;
  submitted_at: string;
  grade: string | null;
  teacher_feedback: string | null;
};

type Subject = {
  id: string;
  name: string;
};

type HomeworkStatus = "submitted" | "overdue" | "pending";

type HomeworkItem = Homework & {
  subject_name: string;
  attachments: HomeworkAttachment[];
  submission: HomeworkSubmission | null;
  status: HomeworkStatus;
};

type FilterType = "all" | "pending" | "submitted" | "overdue";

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

function formatDate(value: string | null) {
  if (!value) return "No due date";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "Invalid date";

  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

function formatDateTime(value: string | null) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function formatFileSize(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "File";

  if (bytes < 1024) return `${bytes} B`;

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getHomeworkStatus(
  homework: Homework,
  submission: HomeworkSubmission | null,
  currentTime: number
): HomeworkStatus {
  if (submission) return "submitted";

  if (homework.due_at && currentTime > 0) {
    const dueTime = new Date(homework.due_at).getTime();

    if (!Number.isNaN(dueTime) && dueTime < currentTime) {
      return "overdue";
    }
  }

  return "pending";
}

function StatusBadge({ status }: { status: HomeworkStatus }) {
  if (status === "submitted") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-green-50 px-3 py-1.5 text-xs font-semibold text-green-700">
        <CheckCircle2 size={14} />
        Submitted
      </span>
    );
  }

  if (status === "overdue") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700">
        <AlertCircle size={14} />
        Overdue
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-50 px-3 py-1.5 text-xs font-semibold text-orange-700">
      <Clock3 size={14} />
      Pending
    </span>
  );
}

function HomeworkCard({ item }: { item: HomeworkItem }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:shadow-md">
      <div className="p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div className="flex min-w-0 gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-orange-600">
              <BookOpen size={23} />
            </div>

            <div className="min-w-0">
              <h3 className="break-words text-base font-bold text-slate-900 sm:text-lg">
                {item.title}
              </h3>

              <p className="mt-1 text-sm font-medium text-orange-700">
                {item.subject_name}
              </p>
            </div>
          </div>

          <div className="shrink-0">
            <StatusBadge status={item.status} />
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex items-center gap-2 text-sm text-slate-600">
            <CalendarDays size={16} className="shrink-0 text-slate-400" />
            <span>
              Assigned: {formatDate(item.assigned_at)}
            </span>
          </div>

          <div className="flex items-center gap-2 text-sm text-slate-600">
            <Clock3 size={16} className="shrink-0 text-slate-400" />
            <span>
              Due:{" "}
              <span
                className={
                  item.status === "overdue"
                    ? "font-semibold text-red-600"
                    : "font-medium text-slate-700"
                }
              >
                {formatDate(item.due_at)}
              </span>
            </span>
          </div>
        </div>

        {item.instructions && (
          <div className="mt-5 rounded-xl bg-slate-50 p-4">
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
              Instructions
            </p>

            <p
              className={`whitespace-pre-wrap break-words text-sm leading-6 text-slate-700 ${
                expanded ? "" : "line-clamp-3"
              }`}
            >
              {item.instructions}
            </p>

            {item.instructions.length > 160 && (
              <button
                type="button"
                onClick={() => setExpanded((value) => !value)}
                className="mt-2 text-xs font-semibold text-orange-600 hover:text-orange-700"
              >
                {expanded ? "Show less" : "Read full instructions"}
              </button>
            )}
          </div>
        )}

        {item.attachments.length > 0 && (
          <div className="mt-5">
            <p className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500">
              <Paperclip size={14} />
              Teacher Attachments ({item.attachments.length})
            </p>

            <div className="space-y-2">
              {item.attachments.map((attachment) => (
                <div
                  key={attachment.id}
                  className="flex items-center gap-3 rounded-xl border border-slate-100 px-3 py-3"
                >
                  <div className="rounded-lg bg-orange-50 p-2 text-orange-600">
                    <FileText size={18} />
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="break-all text-sm font-medium text-slate-800">
                      {attachment.file_name}
                    </p>

                    <p className="mt-1 text-xs text-slate-500">
                      {formatFileSize(Number(attachment.file_size))}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {item.submission && (
          <div className="mt-5 rounded-xl border border-green-100 bg-green-50/70 p-4">
            <div className="flex items-center gap-2">
              <CheckCircle2 size={17} className="text-green-600" />

              <h4 className="text-sm font-bold text-green-800">
                Your Submission
              </h4>
            </div>

            <p className="mt-2 text-xs text-slate-600">
              Submitted: {formatDateTime(item.submission.submitted_at)}
            </p>

            {item.submission.submission_text && (
              <div className="mt-3">
                <p className="text-xs font-semibold text-slate-500">
                  Your Answer
                </p>

                <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">
                  {item.submission.submission_text}
                </p>
              </div>
            )}

            {item.submission.file_path && (
              <div className="mt-3 flex items-center gap-2 text-sm text-slate-700">
                <Paperclip size={15} />
                <span className="break-all">
                  A file has been submitted.
                </span>
              </div>
            )}

            {item.submission.grade && (
              <div className="mt-4 rounded-lg border border-green-100 bg-white p-3">
                <p className="text-xs font-semibold text-slate-500">
                  Teacher Grade
                </p>

                <p className="mt-1 text-lg font-bold text-green-700">
                  {item.submission.grade}
                </p>
              </div>
            )}

            {item.submission.teacher_feedback && (
              <div className="mt-3">
                <p className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                  <MessageSquare size={14} />
                  Teacher Feedback
                </p>

                <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">
                  {item.submission.teacher_feedback}
                </p>
              </div>
            )}
          </div>
        )}

        {!item.submission && (
          <div className="mt-5 rounded-xl border border-orange-100 bg-orange-50/60 p-3">
            <p className="text-xs leading-5 text-orange-800">
              {item.status === "overdue"
                ? "The due date has passed. This homework does not have a submission recorded."
                : "No submission has been recorded for this homework yet."}
            </p>
          </div>
        )}
      </div>
    </article>
  );
}

export default function StudentHomeworkPage() {
  const router = useRouter();

  const [userName, setUserName] = useState("Student");
  const [institutionName, setInstitutionName] = useState("");
  const [className, setClassName] = useState("Not assigned");
  const [sectionName, setSectionName] = useState("Not assigned");

  const [homeworkItems, setHomeworkItems] = useState<HomeworkItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [filter, setFilter] = useState<FilterType>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [currentTime, setCurrentTime] = useState(0);

  useEffect(() => {
    setCurrentTime(Date.now());
  }, []);

  const loadHomework = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      // 1. Verify the logged-in student.
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        router.replace("/login");
        return;
      }

      // 2. Load profile.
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

      // 3. Verify institution membership.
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

      // 4. Load institution.
      const { data: institution, error: institutionError } = await supabase
        .from("institutions")
        .select("name")
        .eq("id", institutionId)
        .single();

      if (institutionError) throw institutionError;

      setInstitutionName(institution?.name || "");

      // 5. Load student record.
      const { data: student, error: studentError } = await supabase
        .from("students")
        .select("id, full_name, is_active")
        .eq("institution_id", institutionId)
        .eq("user_id", user.id)
        .single();

      if (studentError) throw studentError;

      if (!student.is_active) {
        throw new Error("Your student account is currently inactive.");
      }

      // 6. Load current academic year.
      const { data: academicYear, error: yearError } = await supabase
        .from("academic_years")
        .select("id, name")
        .eq("institution_id", institutionId)
        .eq("is_current", true)
        .maybeSingle();

      if (yearError) throw yearError;

      if (!academicYear) {
        setHomeworkItems([]);
        return;
      }

      // 7. Load active enrollment.
      const { data: enrollment, error: enrollmentError } = await supabase
        .from("enrollments")
        .select("class_id, section_id")
        .eq("institution_id", institutionId)
        .eq("student_id", student.id)
        .eq("academic_year_id", academicYear.id)
        .eq("status", "ACTIVE")
        .maybeSingle();

      if (enrollmentError) throw enrollmentError;

      if (!enrollment) {
        setClassName("Not assigned");
        setSectionName("Not assigned");
        setHomeworkItems([]);
        return;
      }

      // 8. Load class and section names.
      const [classResult, sectionResult] = await Promise.all([
        supabase
          .from("classes")
          .select("name")
          .eq("id", enrollment.class_id)
          .single(),

        supabase
          .from("sections")
          .select("name")
          .eq("id", enrollment.section_id)
          .single(),
      ]);

      if (classResult.error) throw classResult.error;
      if (sectionResult.error) throw sectionResult.error;

      setClassName(classResult.data?.name || "Not assigned");
      setSectionName(sectionResult.data?.name || "Not assigned");

      // 9. Load homework for this student's class and section.
      let homeworkQuery = supabase
        .from("homework")
        .select(
          "id, institution_id, class_id, section_id, subject_id, teacher_id, title, instructions, assigned_at, due_at, created_at"
        )
        .eq("institution_id", institutionId)
        .eq("class_id", enrollment.class_id);

      if (enrollment.section_id) {
        homeworkQuery = homeworkQuery.or(
          `section_id.is.null,section_id.eq.${enrollment.section_id}`
        );
      } else {
        homeworkQuery = homeworkQuery.is("section_id", null);
      }

      const { data: homeworkData, error: homeworkError } =
        await homeworkQuery.order("assigned_at", { ascending: false });

      if (homeworkError) throw homeworkError;

      const homework = (homeworkData || []) as Homework[];

      if (homework.length === 0) {
        setHomeworkItems([]);
        return;
      }

      const homeworkIds = homework.map((item) => item.id);

      const subjectIds = [
        ...new Set(homework.map((item) => item.subject_id)),
      ];

      // 10. Load subject names, attachments and this student's submissions.
      const [subjectsResult, attachmentsResult, submissionsResult] =
        await Promise.all([
          supabase
            .from("subjects")
            .select("id, name")
            .in("id", subjectIds),

          supabase
            .from("homework_attachments")
            .select(
              "id, homework_id, file_name, storage_path, mime_type, file_size"
            )
            .eq("institution_id", institutionId)
            .in("homework_id", homeworkIds),

          supabase
            .from("homework_submissions")
            .select(
              "id, homework_id, student_id, submission_text, file_path, submitted_at, grade, teacher_feedback"
            )
            .eq("institution_id", institutionId)
            .eq("student_id", student.id)
            .in("homework_id", homeworkIds),
        ]);

      if (subjectsResult.error) throw subjectsResult.error;
      if (attachmentsResult.error) throw attachmentsResult.error;
      if (submissionsResult.error) throw submissionsResult.error;

      // 11. Build lookup maps.
      const subjects = (subjectsResult.data || []) as Subject[];

      const attachments = (attachmentsResult.data ||
        []) as HomeworkAttachment[];

      const submissions = (submissionsResult.data ||
        []) as HomeworkSubmission[];

      const subjectMap = new Map(
        subjects.map((subject) => [subject.id, subject.name])
      );

      const attachmentMap = new Map<string, HomeworkAttachment[]>();

      for (const attachment of attachments) {
        const existing =
          attachmentMap.get(attachment.homework_id) || [];

        existing.push(attachment);
        attachmentMap.set(attachment.homework_id, existing);
      }

      const submissionMap = new Map(
        submissions.map((submission) => [
          submission.homework_id,
          submission,
        ])
      );

      // 12. Combine homework and submission data.
      const items: HomeworkItem[] = homework.map((item) => {
        const submission = submissionMap.get(item.id) || null;

        return {
          ...item,
          subject_name: subjectMap.get(item.subject_id) || "Subject",
          attachments: attachmentMap.get(item.id) || [],
          submission,
          status: getHomeworkStatus(item, submission, Date.now()),
        };
      });

      setHomeworkItems(items);
    } catch (err) {
      console.error("Student homework error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to load homework."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadHomework();
  }, [loadHomework]);

  // Refresh overdue status after the current time has been initialized.
  useEffect(() => {
    if (!currentTime) return;

    setHomeworkItems((previous) =>
      previous.map((item) => ({
        ...item,
        status: getHomeworkStatus(
          item,
          item.submission,
          currentTime
        ),
      }))
    );
  }, [currentTime]);

  const counts = useMemo(
    () => ({
      all: homeworkItems.length,
      pending: homeworkItems.filter(
        (item) => item.status === "pending"
      ).length,
      submitted: homeworkItems.filter(
        (item) => item.status === "submitted"
      ).length,
      overdue: homeworkItems.filter(
        (item) => item.status === "overdue"
      ).length,
    }),
    [homeworkItems]
  );

  const filteredHomework = useMemo(() => {
    const search = searchTerm.trim().toLowerCase();

    return homeworkItems.filter((item) => {
      const matchesFilter =
        filter === "all" || item.status === filter;

      const matchesSearch =
        !search ||
        item.title.toLowerCase().includes(search) ||
        item.subject_name.toLowerCase().includes(search) ||
        (item.instructions || "").toLowerCase().includes(search);

      return matchesFilter && matchesSearch;
    });
  }, [homeworkItems, filter, searchTerm]);

  const filters: {
    value: FilterType;
    label: string;
    count: number;
  }[] = [
    { value: "all", label: "All Homework", count: counts.all },
    { value: "pending", label: "Pending", count: counts.pending },
    { value: "submitted", label: "Submitted", count: counts.submitted },
    { value: "overdue", label: "Overdue", count: counts.overdue },
  ];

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
        {/* Page heading */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-orange-600">
              Learning and assignments
            </p>

            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              My Homework
            </h1>

            <p className="mt-2 text-sm text-slate-500">
              View your assigned homework, instructions and teacher feedback.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadHomework()}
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

        {/* Class information */}
        <section className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="rounded-xl bg-orange-100 p-3 text-orange-600">
            <GraduationCap size={23} />
          </div>

          <div>
            <p className="text-xs font-medium text-slate-500">
              Your Class
            </p>

            <p className="mt-1 font-bold text-slate-900">
              {className} - {sectionName}
            </p>
          </div>
        </section>

        {/* Error */}
        {error && (
          <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <AlertCircle size={19} className="mt-0.5 shrink-0" />

            <div>
              <p className="font-semibold">
                Unable to load homework
              </p>

              <p className="mt-1">{error}</p>
            </div>
          </div>
        )}

        {/* Summary cards */}
        <section className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-500">
                Total Homework
              </p>

              <ClipboardList
                size={20}
                className="text-orange-500"
              />
            </div>

            <p className="mt-3 text-2xl font-bold text-slate-900">
              {counts.all}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-500">
                Pending
              </p>

              <Clock3 size={20} className="text-orange-500" />
            </div>

            <p className="mt-3 text-2xl font-bold text-orange-600">
              {counts.pending}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-500">
                Submitted
              </p>

              <CheckCircle2 size={20} className="text-green-600" />
            </div>

            <p className="mt-3 text-2xl font-bold text-green-700">
              {counts.submitted}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-500">
                Overdue
              </p>

              <AlertCircle size={20} className="text-red-500" />
            </div>

            <p className="mt-3 text-2xl font-bold text-red-600">
              {counts.overdue}
            </p>
          </div>
        </section>

        {/* Search */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <label
            htmlFor="homework-search"
            className="mb-2 block text-xs font-semibold text-slate-600"
          >
            Search Homework
          </label>

          <div className="relative">
            <Search
              size={18}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />

            <input
              id="homework-search"
              type="text"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search by title, subject or instructions..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-4 text-sm text-slate-700 outline-none transition placeholder:text-slate-400 focus:border-orange-400 focus:bg-white focus:ring-2 focus:ring-orange-100"
            />
          </div>
        </section>

        {/* Filters */}
        <section className="flex gap-2 overflow-x-auto pb-1">
          {filters.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setFilter(item.value)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                filter === item.value
                  ? "bg-orange-500 text-white shadow-sm"
                  : "border border-slate-200 bg-white text-slate-600 hover:border-orange-200 hover:bg-orange-50"
              }`}
            >
              {item.label}

              <span
                className={`rounded-full px-2 py-0.5 text-xs ${
                  filter === item.value
                    ? "bg-white/20 text-white"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {item.count}
              </span>
            </button>
          ))}
        </section>

        {/* Homework list */}
        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
            <div className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-orange-100 border-t-orange-500" />

            <p className="mt-4 text-sm font-medium text-slate-500">
              Loading your homework...
            </p>
          </div>
        ) : filteredHomework.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center shadow-sm">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-50 text-orange-500">
              <BookOpen size={27} />
            </div>

            <h3 className="mt-4 text-lg font-bold text-slate-900">
              {homeworkItems.length === 0
                ? "No homework assigned"
                : "No matching homework"}
            </h3>

            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
              {homeworkItems.length === 0
                ? "Your teachers have not assigned any homework to your class yet. New assignments will appear here."
                : "Try changing the selected filter or search for a different homework title."}
            </p>
          </div>
        ) : (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                Homework Assignments
              </h2>

              <span className="text-xs font-medium text-slate-500">
                {filteredHomework.length}{" "}
                {filteredHomework.length === 1
                  ? "assignment"
                  : "assignments"}
              </span>
            </div>

            {filteredHomework.map((item) => (
              <HomeworkCard key={item.id} item={item} />
            ))}
          </section>
        )}
      </div>
    </DashboardLayout>
  );
}
