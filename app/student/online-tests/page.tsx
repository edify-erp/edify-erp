
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BookOpen,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ClipboardList,
  Clock,
  Loader2,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  XCircle,
} from "lucide-react";

import { supabase } from "@/lib/supabase";
import DashboardLayout from "@/app/components/dashboard/DashboardLayout";
import type { DashboardMenuGroup } from "@/app/components/dashboard/DashboardSidebar";

type Student = {
  id: string;
  institution_id: string;
  user_id: string | null;
  full_name: string;
  is_active: boolean;
};

type Quiz = {
  id: string;
  institution_id: string;
  academic_year_id: string;
  class_id: string;
  section_id: string;
  subject_id: string;
  title: string;
  instructions: string | null;
  duration_minutes: number;
  start_at: string | null;
  end_at: string | null;
  status: string;
  shuffle_questions: boolean;
};

type Attempt = {
  id: string;
  quiz_id: string;
  institution_id: string;
  student_id: string;
  started_at: string;
  deadline_at: string;
  submitted_at: string | null;
  status: string;
  total_marks: number;
  score: number;
  malpractice_flag: boolean;
  submission_reason: string | null;
};

type Question = {
  id: string;
  quiz_id: string;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  marks: number;
  sort_order: number;
};

type QuizWithAttempt = {
  quiz: Quiz;
  attempt: Attempt | null;
  subjectName: string;
};

type OptionKey = "A" | "B" | "C" | "D";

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
  if (!value) return "Not specified";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "Not specified";

  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatTime(seconds: number) {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const remainingSeconds = safe % 60;

  return [
    String(hours).padStart(2, "0"),
    String(minutes).padStart(2, "0"),
    String(remainingSeconds).padStart(2, "0"),
  ].join(":");
}

function getRemainingSeconds(deadline: string) {
  const deadlineTime = new Date(deadline).getTime();

  if (!Number.isFinite(deadlineTime)) return 0;

  return Math.max(0, Math.floor((deadlineTime - Date.now()) / 1000));
}

function getQuizAvailability(quiz: Quiz) {
  const now = Date.now();

  if (quiz.start_at) {
    const startTime = new Date(quiz.start_at).getTime();

    if (Number.isFinite(startTime) && now < startTime) {
      return "UPCOMING";
    }
  }

  if (quiz.end_at) {
    const endTime = new Date(quiz.end_at).getTime();

    if (Number.isFinite(endTime) && now > endTime) {
      return "ENDED";
    }
  }

  return "AVAILABLE";
}

function getOptionText(question: Question, option: OptionKey) {
  const fields: Record<OptionKey, string> = {
    A: question.option_a,
    B: question.option_b,
    C: question.option_c,
    D: question.option_d,
  };

  return fields[option];
}

export default function StudentOnlineTestsPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  const [student, setStudent] = useState<Student | null>(null);
  const [studentName, setStudentName] = useState("");
  const [institutionName, setInstitutionName] = useState("");

  const [quizzes, setQuizzes] = useState<QuizWithAttempt[]>([]);
  const [activeQuiz, setActiveQuiz] = useState<Quiz | null>(null);
  const [activeAttempt, setActiveAttempt] = useState<Attempt | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<string, OptionKey>>({});

  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [savingQuestion, setSavingQuestion] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [completedAttempt, setCompletedAttempt] = useState<Attempt | null>(
    null
  );

  const [cameraReady, setCameraReady] = useState(false);

  const cameraStreamRef = useRef<MediaStream | null>(null);
  const activeAttemptRef = useRef<Attempt | null>(null);
  const processingEventRef = useRef(false);
  const submittedRef = useRef(false);
  const loadingRef = useRef(false);
  const startingRef = useRef(false);

  const stopCamera = useCallback(() => {
    const stream = cameraStreamRef.current;

    if (stream) {
      stream.getTracks().forEach((track) => {
        track.onended = null;
        track.stop();
      });
    }

    cameraStreamRef.current = null;
    setCameraReady(false);
  }, []);

  const loadDashboard = useCallback(async () => {
    if (loadingRef.current) return;

    loadingRef.current = true;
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

      setStudent(studentData);
      setStudentName(studentData.full_name || "");

      const { data: institution, error: institutionError } = await supabase
        .from("institutions")
        .select("name")
        .eq("id", institutionId)
        .maybeSingle();

      if (institutionError) throw institutionError;

      setInstitutionName(institution?.name || "");

      const { data: academicYear, error: yearError } = await supabase
        .from("academic_years")
        .select("id")
        .eq("institution_id", institutionId)
        .eq("is_current", true)
        .maybeSingle();

      if (yearError) throw yearError;

      if (!academicYear) {
        setQuizzes([]);
        return;
      }

      const { data: enrollment, error: enrollmentError } = await supabase
        .from("enrollments")
        .select("class_id, section_id")
        .eq("institution_id", institutionId)
        .eq("student_id", studentData.id)
        .eq("academic_year_id", academicYear.id)
        .eq("status", "ACTIVE")
        .maybeSingle();

      if (enrollmentError) throw enrollmentError;

      if (!enrollment || !enrollment.section_id) {
        setQuizzes([]);
        return;
      }

      const { data: quizRows, error: quizError } = await supabase
        .from("online_quizzes")
        .select(
          "id, institution_id, academic_year_id, class_id, section_id, subject_id, title, instructions, duration_minutes, start_at, end_at, status, shuffle_questions"
        )
        .eq("institution_id", institutionId)
        .eq("academic_year_id", academicYear.id)
        .eq("class_id", enrollment.class_id)
        .eq("section_id", enrollment.section_id)
        .eq("status", "PUBLISHED")
        .order("created_at", { ascending: false });

      if (quizError) throw quizError;

      if (!quizRows || quizRows.length === 0) {
        setQuizzes([]);
        return;
      }

      const quizIds = quizRows.map((quiz) => quiz.id);
      const subjectIds = [...new Set(quizRows.map((quiz) => quiz.subject_id))];

      const { data: attempts, error: attemptsError } = await supabase
        .from("online_quiz_attempts")
        .select(
          "id, quiz_id, institution_id, student_id, started_at, deadline_at, submitted_at, status, total_marks, score, malpractice_flag, submission_reason"
        )
        .eq("institution_id", institutionId)
        .eq("student_id", studentData.id)
        .in("quiz_id", quizIds);

      if (attemptsError) throw attemptsError;

      const { data: subjects, error: subjectsError } = await supabase
        .from("subjects")
        .select("id, name")
        .eq("institution_id", institutionId)
        .in("id", subjectIds);

      if (subjectsError) throw subjectsError;

      const subjectMap = new Map(
        (subjects || []).map((subject) => [subject.id, subject.name])
      );

      const attemptMap = new Map(
        (attempts || []).map((attempt) => [attempt.quiz_id, attempt])
      );

      const result: QuizWithAttempt[] = quizRows.map((quiz) => ({
        quiz,
        attempt: attemptMap.get(quiz.id) || null,
        subjectName: subjectMap.get(quiz.subject_id) || "Subject",
      }));

      setQuizzes(result);
    } catch (err) {
      console.error("Online Tests loading error:", err);

      setError(
        err instanceof Error ? err.message : "Unable to load online tests."
      );
    } finally {
      setLoading(false);
      loadingRef.current = false;
    }
  }, [router]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  // Stop the camera if the student navigates away or the page unmounts.
  useEffect(() => {
    return () => {
      const stream = cameraStreamRef.current;

      if (stream) {
        stream.getTracks().forEach((track) => {
          track.onended = null;
          track.stop();
        });

        cameraStreamRef.current = null;
      }
    };
  }, []);

  const handleCompleted = useCallback(
    (attempt: Attempt) => {
      submittedRef.current = true;
      processingEventRef.current = true;

      activeAttemptRef.current = null;

      setActiveAttempt(null);
      setActiveQuiz(null);
      setQuestions([]);
      setAnswers({});
      setCompletedAttempt(attempt);
      setSubmitting(false);
      setSavingQuestion(null);

      stopCamera();
    },
    [stopCamera]
  );

  const submitAttempt = useCallback(
    async (reason: string) => {
      const attempt = activeAttemptRef.current;

      if (
        !attempt ||
        submittedRef.current ||
        processingEventRef.current
      ) {
        return;
      }

      submittedRef.current = true;
      setSubmitting(true);
      setError("");

      try {
        const { data, error: submitError } = await supabase.rpc(
          "submit_online_quiz",
          {
            target_attempt: attempt.id,
            reason,
          }
        );

        if (submitError) throw submitError;

        if (!data) {
          throw new Error("The submission did not return an attempt record.");
        }

        handleCompleted(data as Attempt);
      } catch (err) {
        console.error("Online quiz submission error:", err);

        submittedRef.current = false;
        setSubmitting(false);

        setError(
          err instanceof Error ? err.message : "Unable to submit the test."
        );
      }
    },
    [handleCompleted]
  );

  const recordMalpracticeEvent = useCallback(
    async (eventName: string, details: string) => {
      const attempt = activeAttemptRef.current;

      if (!attempt || submittedRef.current || processingEventRef.current) {
        return;
      }

      processingEventRef.current = true;
      submittedRef.current = true;
      setSubmitting(true);
      setError("");

      try {
        const { data, error: eventError } = await supabase.rpc(
          "record_online_quiz_event",
          {
            target_attempt: attempt.id,
            event_name: eventName,
            details,
          }
        );

        if (eventError) throw eventError;

        if (!data) {
          throw new Error("The examination event was not recorded.");
        }

        handleCompleted(data as Attempt);
      } catch (err) {
        console.error("Malpractice event error:", err);

        submittedRef.current = false;
        processingEventRef.current = false;
        setSubmitting(false);

        setError(
          err instanceof Error
            ? err.message
            : "Unable to record the examination event."
        );
      }
    },
    [handleCompleted]
  );

  useEffect(() => {
    if (!activeAttempt || !activeQuiz || completedAttempt) return;

    const updateTimer = () => {
      const seconds = getRemainingSeconds(activeAttempt.deadline_at);

      setRemainingSeconds(seconds);

      if (seconds <= 0) {
        submitAttempt("TIME_EXPIRED");
      }
    };

    updateTimer();

    const interval = window.setInterval(updateTimer, 1000);

    return () => window.clearInterval(interval);
  }, [activeAttempt, activeQuiz, completedAttempt, submitAttempt]);

  useEffect(() => {
    if (!activeAttempt || !activeQuiz || completedAttempt) return;

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        recordMalpracticeEvent(
          "PAGE_HIDDEN",
          "The examination page became hidden or the student switched tabs."
        );
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      document.removeEventListener(
        "visibilitychange",
        handleVisibilityChange
      );
    };
  }, [
    activeAttempt,
    activeQuiz,
    completedAttempt,
    recordMalpracticeEvent,
  ]);

  const startQuiz = async (quiz: Quiz) => {
    if (!student || startingRef.current || activeAttemptRef.current) return;

    startingRef.current = true;
    setStarting(true);
    setError("");

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error(
          "Camera access is not supported in this browser. Please use a supported browser."
        );
      }

      // Request camera permission directly from the student's click.
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false,
      });

      cameraStreamRef.current = stream;

      const videoTrack = stream.getVideoTracks()[0];

      if (!videoTrack) {
        throw new Error("Camera video could not be started.");
      }

      setCameraReady(true);

      videoTrack.onended = () => {
        recordMalpracticeEvent(
          "CAMERA_TRACK_ENDED",
          "The camera video track ended during the examination."
        );
      };

      const { data: attemptData, error: attemptError } =
        await supabase.rpc("start_online_quiz", {
          target_quiz: quiz.id,
          target_student: student.id,
        });

      if (attemptError) throw attemptError;

      if (!attemptData) {
        throw new Error("Unable to start this examination.");
      }

      const attempt = attemptData as Attempt;

      if (attempt.status !== "IN_PROGRESS") {
        setCompletedAttempt(attempt);
        return;
      }

      if (getRemainingSeconds(attempt.deadline_at) <= 0) {
        const { data: expired, error: expiredError } = await supabase.rpc(
          "submit_online_quiz",
          {
            target_attempt: attempt.id,
            reason: "TIME_EXPIRED",
          }
        );

        if (expiredError) throw expiredError;

        if (!expired) {
          throw new Error("Unable to submit the expired examination.");
        }

        setCompletedAttempt(expired as Attempt);
        return;
      }

      const { data: questionRows, error: questionError } = await supabase
        .from("online_quiz_questions")
        .select(
          "id, quiz_id, question_text, option_a, option_b, option_c, option_d, marks, sort_order"
        )
        .eq("quiz_id", quiz.id)
        .order("sort_order", { ascending: true });

      if (questionError) throw questionError;

      if (!questionRows || questionRows.length === 0) {
        throw new Error("This test does not contain any questions.");
      }

      let orderedQuestions = questionRows as Question[];

      if (quiz.shuffle_questions) {
        // Fisher-Yates shuffle.
        orderedQuestions = [...orderedQuestions];

        for (let i = orderedQuestions.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));

          [orderedQuestions[i], orderedQuestions[j]] = [
            orderedQuestions[j],
            orderedQuestions[i],
          ];
        }
      }

      // Load saved answers before showing the active examination.
      const { data: savedAnswers, error: savedAnswersError } =
        await supabase
          .from("online_quiz_answers")
          .select("question_id, selected_option")
          .eq("attempt_id", attempt.id);

      if (savedAnswersError) throw savedAnswersError;

      const savedMap: Record<string, OptionKey> = {};

      (savedAnswers || []).forEach((answer) => {
        if (["A", "B", "C", "D"].includes(answer.selected_option)) {
          savedMap[answer.question_id] = answer.selected_option as OptionKey;
        }
      });

      // Activate the examination only after all required data has loaded.
      activeAttemptRef.current = attempt;
      submittedRef.current = false;
      processingEventRef.current = false;

      setQuestions(orderedQuestions);
      setAnswers(savedMap);
      setActiveQuiz(quiz);
      setActiveAttempt(attempt);
      setCompletedAttempt(null);
      setRemainingSeconds(getRemainingSeconds(attempt.deadline_at));
    } catch (err) {
      console.error("Start online test error:", err);

      // Stop camera first so its track-ended handler cannot submit an event
      // while the page is recovering from a start/load error.
      stopCamera();

      activeAttemptRef.current = null;
      submittedRef.current = false;
      processingEventRef.current = false;

      setActiveAttempt(null);
      setActiveQuiz(null);
      setQuestions([]);
      setAnswers({});

      setError(
        err instanceof Error
          ? err.message
          : "Unable to start the examination."
      );
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  };

  const saveAnswer = async (question: Question, option: OptionKey) => {
    const attempt = activeAttemptRef.current;

    if (
      !attempt ||
      submittedRef.current ||
      processingEventRef.current ||
      submitting ||
      savingQuestion !== null
    ) {
      return;
    }

    const previous = answers[question.id];

    setAnswers((current) => ({
      ...current,
      [question.id]: option,
    }));

    setSavingQuestion(question.id);
    setError("");

    try {
      const { error: saveError } = await supabase.rpc(
        "save_online_quiz_answer",
        {
          target_attempt: attempt.id,
          target_question: question.id,
          chosen_option: option,
        }
      );

      if (saveError) throw saveError;
    } catch (err) {
      console.error("Save online answer error:", err);

      setAnswers((current) => {
        const updated = { ...current };

        if (previous) {
          updated[question.id] = previous;
        } else {
          delete updated[question.id];
        }

        return updated;
      });

      setError(
        err instanceof Error ? err.message : "Unable to save your answer."
      );
    } finally {
      setSavingQuestion(null);
    }
  };

  const exitActiveTest = () => {
    if (
      !window.confirm(
        "Are you sure you want to leave this test? Leaving the examination page will automatically submit your attempt."
      )
    ) {
      return;
    }

    recordMalpracticeEvent(
      "PAGE_HIDDEN",
      "Student chose to leave the examination page."
    );
  };

  const filteredQuizzes = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return quizzes;

    return quizzes.filter(
      ({ quiz, subjectName }) =>
        quiz.title.toLowerCase().includes(query) ||
        subjectName.toLowerCase().includes(query)
    );
  }, [quizzes, search]);

  const availableCount = quizzes.filter(({ quiz, attempt }) => {
    const notSubmitted = !attempt || attempt.status === "IN_PROGRESS";

    return (
      notSubmitted && getQuizAvailability(quiz) === "AVAILABLE"
    );
  }).length;

  const completedCount = quizzes.filter(
    ({ attempt }) => attempt && attempt.status !== "IN_PROGRESS"
  ).length;

  const upcomingCount = quizzes.filter(
    ({ quiz, attempt }) =>
      (!attempt || attempt.status === "IN_PROGRESS") &&
      getQuizAvailability(quiz) === "UPCOMING"
  ).length;

  const answeredCount = Object.keys(answers).length;

  const totalMarks = questions.reduce(
    (total, question) => total + Number(question.marks || 0),
    0
  );

  return (
    <DashboardLayout
      portalLabel="STUDENT PORTAL"
      userName={studentName || "Student"}
      schoolName={institutionName}
      groups={menuGroups}
      theme="student"
      onSignOut={async () => {
        const attempt = activeAttemptRef.current;

        if (attempt && !submittedRef.current) {
          if (processingEventRef.current) {
            window.alert(
              "An examination event is currently being processed. Please wait."
            );
            return;
          }

          const leave = window.confirm(
            "You have an examination in progress. Signing out will automatically submit your test. Continue?"
          );

          if (!leave) return;

          processingEventRef.current = true;
          submittedRef.current = true;

          const { error: eventError } = await supabase.rpc(
            "record_online_quiz_event",
            {
              target_attempt: attempt.id,
              event_name: "PAGE_HIDDEN",
              details: "Student signed out during the examination.",
            }
          );

          if (eventError) {
            console.error("Sign-out examination event error:", eventError);

            processingEventRef.current = false;
            submittedRef.current = false;

            window.alert(
              "The examination could not be submitted. Please try again."
            );

            return;
          }
        }

        stopCamera();
        await supabase.auth.signOut();
        router.replace("/login");
      }}
    >
      <div className="mx-auto w-full max-w-7xl space-y-6">
        {activeQuiz && activeAttempt ? (
          <div className="space-y-6">
            <div className="flex flex-col gap-4 rounded-2xl border border-orange-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-orange-600">
                  <ClipboardList size={17} />
                  Examination in progress
                </div>

                <h1 className="mt-2 text-xl font-bold text-slate-900 sm:text-2xl">
                  {activeQuiz.title}
                </h1>

                <p className="mt-1 text-sm text-slate-500">
                  {questions.length} questions · {totalMarks} total marks
                </p>
              </div>

              <div
                className={`rounded-xl border p-4 ${
                  remainingSeconds <= 60
                    ? "border-red-200 bg-red-50 text-red-700"
                    : "border-orange-200 bg-orange-50 text-orange-700"
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold uppercase">
                  <Clock size={16} />
                  Time remaining
                </div>

                <p className="mt-1 text-2xl font-bold tabular-nums">
                  {formatTime(remainingSeconds)}
                </p>
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                <AlertTriangle size={19} className="mt-0.5 shrink-0" />
                <p className="break-words">{error}</p>
              </div>
            )}

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_280px]">
              <div className="space-y-5">
                {questions.map((question, index) => (
                  <div
                    key={question.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wide text-orange-600">
                          Question {index + 1}
                        </p>

                        <h2 className="mt-3 whitespace-pre-wrap text-base font-semibold leading-7 text-slate-900">
                          {question.question_text}
                        </h2>
                      </div>

                      <span className="shrink-0 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">
                        {question.marks} marks
                      </span>
                    </div>

                    <div className="mt-5 space-y-3">
                      {(["A", "B", "C", "D"] as OptionKey[]).map(
                        (option) => {
                          const selected = answers[question.id] === option;

                          return (
                            <button
                              key={option}
                              type="button"
                              disabled={
                                submitting ||
                                savingQuestion !== null ||
                                submittedRef.current ||
                                processingEventRef.current
                              }
                              onClick={() => saveAnswer(question, option)}
                              className={`flex w-full items-start gap-3 rounded-xl border p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-70 ${
                                selected
                                  ? "border-orange-400 bg-orange-50 ring-2 ring-orange-100"
                                  : "border-slate-200 bg-white hover:border-orange-200 hover:bg-orange-50/40"
                              }`}
                            >
                              <span
                                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-bold ${
                                  selected
                                    ? "bg-orange-500 text-white"
                                    : "bg-slate-100 text-slate-600"
                                }`}
                              >
                                {option}
                              </span>

                              <span className="flex-1 pt-1 text-sm leading-6 text-slate-700">
                                {getOptionText(question, option)}
                              </span>

                              {selected && (
                                <CheckCircle2
                                  size={19}
                                  className="mt-1 shrink-0 text-orange-600"
                                />
                              )}
                            </button>
                          );
                        }
                      )}
                    </div>

                    {savingQuestion === question.id && (
                      <p className="mt-3 flex items-center gap-2 text-xs text-orange-600">
                        <Loader2 size={14} className="animate-spin" />
                        Saving answer...
                      </p>
                    )}
                  </div>
                ))}

                <div className="flex flex-col gap-3 rounded-2xl border border-orange-100 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-semibold text-slate-800">
                      Ready to submit?
                    </p>
                    <p className="mt-1 text-sm text-slate-500">
                      {answeredCount} of {questions.length} questions answered.
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={
                      submitting ||
                      savingQuestion !== null ||
                      submittedRef.current ||
                      processingEventRef.current
                    }
                    onClick={() => {
                      if (
                        window.confirm(
                          "Are you sure you want to submit this examination? You cannot change your answers after submission."
                        )
                      ) {
                        submitAttempt("STUDENT_SUBMITTED");
                      }
                    }}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-orange-500 px-5 py-3 text-sm font-bold text-white transition hover:bg-orange-600 disabled:opacity-50"
                  >
                    {submitting ? (
                      <>
                        <Loader2 size={17} className="animate-spin" />
                        Submitting...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 size={17} />
                        Submit Examination
                      </>
                    )}
                  </button>
                </div>
              </div>

              <aside className="space-y-4">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h3 className="font-bold text-slate-800">
                    Examination Status
                  </h3>

                  <div className="mt-4 space-y-3 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Total questions</span>
                      <span className="font-semibold text-slate-800">
                        {questions.length}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Answered</span>
                      <span className="font-semibold text-green-700">
                        {answeredCount}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Not answered</span>
                      <span className="font-semibold text-red-600">
                        {questions.length - answeredCount}
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-orange-500 transition-all"
                      style={{
                        width: `${
                          questions.length
                            ? (answeredCount / questions.length) * 100
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>

                <div className="rounded-2xl border border-green-200 bg-green-50 p-5">
                  <div className="flex items-center gap-2 text-sm font-bold text-green-800">
                    <Camera size={18} />
                    {cameraReady ? "Camera active" : "Camera unavailable"}
                  </div>

                  <p className="mt-2 text-xs leading-5 text-green-700">
                    Your camera permission is active for this examination.
                  </p>
                </div>

                <div className="rounded-2xl border border-red-100 bg-red-50 p-5">
                  <div className="flex items-center gap-2 text-sm font-bold text-red-700">
                    <ShieldCheck size={18} />
                    Examination rules
                  </div>

                  <p className="mt-2 text-xs leading-5 text-red-700">
                    Switching away from the examination page or interrupting
                    the camera will trigger the configured automatic
                    submission.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={exitActiveTest}
                  disabled={submitting || processingEventRef.current}
                  className="w-full rounded-xl border border-red-200 bg-white px-4 py-3 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                >
                  Leave Examination
                </button>
              </aside>
            </div>
          </div>
        ) : completedAttempt ? (
          <div className="mx-auto max-w-2xl rounded-3xl border border-slate-200 bg-white p-7 text-center shadow-sm sm:p-10">
            <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-green-50 text-green-600">
              <CheckCircle2 size={42} />
            </div>

            <h1 className="mt-5 text-2xl font-bold text-slate-900">
              Examination Submitted
            </h1>

            <p className="mt-2 text-sm text-slate-500">
              Your examination has been recorded successfully.
            </p>

            <div className="mt-7 grid grid-cols-2 gap-4">
              <div className="rounded-2xl bg-slate-50 p-5">
                <p className="text-xs font-semibold uppercase text-slate-500">
                  Score
                </p>
                <p className="mt-2 text-3xl font-bold text-slate-900">
                  {Number(completedAttempt.score || 0)}
                </p>
              </div>

              <div className="rounded-2xl bg-slate-50 p-5">
                <p className="text-xs font-semibold uppercase text-slate-500">
                  Total marks
                </p>
                <p className="mt-2 text-3xl font-bold text-slate-900">
                  {Number(completedAttempt.total_marks || 0)}
                </p>
              </div>
            </div>

            <div className="mt-5 rounded-xl border border-slate-200 p-4 text-left">
              <p className="text-sm text-slate-600">
                Submission status:{" "}
                <span className="font-bold text-slate-900">
                  {completedAttempt.status}
                </span>
              </p>

              {completedAttempt.submitted_at && (
                <p className="mt-2 text-sm text-slate-600">
                  Submitted: {formatDate(completedAttempt.submitted_at)}
                </p>
              )}

              {completedAttempt.malpractice_flag && (
                <p className="mt-3 flex items-center gap-2 text-sm font-semibold text-red-600">
                  <AlertTriangle size={17} />
                  Examination event recorded.
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setCompletedAttempt(null);
                setError("");
                loadDashboard();
              }}
              className="mt-7 inline-flex items-center justify-center gap-2 rounded-xl bg-orange-500 px-6 py-3 text-sm font-bold text-white hover:bg-orange-600"
            >
              <ChevronLeft size={17} />
              Back to Online Tests
            </button>
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-orange-600">
                  <ClipboardList size={17} />
                  Student Assessments
                </div>

                <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
                  Online Tests
                </h1>

                <p className="mt-1 text-sm text-slate-500">
                  View and take examinations assigned to your class and section.
                </p>
              </div>

              <button
                type="button"
                onClick={loadDashboard}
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

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-orange-100 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-slate-500">Available Tests</p>
                    <p className="mt-2 text-3xl font-bold text-slate-900">
                      {loading ? "—" : availableCount}
                    </p>
                  </div>
                  <div className="rounded-xl bg-orange-50 p-3 text-orange-600">
                    <ClipboardList size={23} />
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-slate-500">Upcoming Tests</p>
                    <p className="mt-2 text-3xl font-bold text-slate-900">
                      {loading ? "—" : upcomingCount}
                    </p>
                  </div>
                  <div className="rounded-xl bg-blue-50 p-3 text-blue-600">
                    <Clock size={23} />
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-green-100 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-slate-500">Completed Tests</p>
                    <p className="mt-2 text-3xl font-bold text-slate-900">
                      {loading ? "—" : completedCount}
                    </p>
                  </div>
                  <div className="rounded-xl bg-green-50 p-3 text-green-600">
                    <CheckCircle2 size={23} />
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="relative">
                <Search
                  size={18}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                />

                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search by test title or subject..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-11 pr-4 text-sm outline-none focus:border-orange-400 focus:bg-white focus:ring-4 focus:ring-orange-50"
                />
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                <AlertTriangle size={19} className="mt-0.5 shrink-0" />
                <p className="break-words">{error}</p>
              </div>
            )}

            {loading ? (
              <div className="flex min-h-64 flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white">
                <Loader2
                  size={34}
                  className="animate-spin text-orange-500"
                />
                <p className="mt-4 text-sm text-slate-500">
                  Loading online tests...
                </p>
              </div>
            ) : filteredQuizzes.length === 0 ? (
              <div className="flex min-h-72 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
                <div className="rounded-2xl bg-orange-50 p-5 text-orange-500">
                  <BookOpen size={35} />
                </div>

                <h2 className="mt-5 text-lg font-bold text-slate-800">
                  No online tests found
                </h2>

                <p className="mt-2 max-w-md text-sm text-slate-500">
                  Published tests assigned to your class and section will
                  appear here.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
                {filteredQuizzes.map(({ quiz, attempt, subjectName }) => {
                  const availability = getQuizAvailability(quiz);

                  const isSubmitted =
                    attempt && attempt.status !== "IN_PROGRESS";

                  const isInProgress = attempt?.status === "IN_PROGRESS";

                  const canStart =
                    !isSubmitted &&
                    (availability === "AVAILABLE" || isInProgress);

                  return (
                    <article
                      key={quiz.id}
                      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-orange-200 hover:shadow-md"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <span className="inline-flex rounded-full bg-orange-50 px-3 py-1 text-xs font-semibold text-orange-700">
                            {subjectName}
                          </span>

                          <h2 className="mt-3 text-lg font-bold text-slate-900">
                            {quiz.title}
                          </h2>
                        </div>

                        <span
                          className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${
                            isSubmitted
                              ? "bg-green-50 text-green-700"
                              : isInProgress
                                ? "bg-amber-50 text-amber-700"
                                : availability === "UPCOMING"
                                  ? "bg-blue-50 text-blue-700"
                                  : availability === "ENDED"
                                    ? "bg-slate-100 text-slate-600"
                                    : "bg-orange-50 text-orange-700"
                          }`}
                        >
                          {isSubmitted
                            ? "Completed"
                            : isInProgress
                              ? "In Progress"
                              : availability === "UPCOMING"
                                ? "Upcoming"
                                : availability === "ENDED"
                                  ? "Ended"
                                  : "Available"}
                        </span>
                      </div>

                      {quiz.instructions && (
                        <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-600">
                          {quiz.instructions}
                        </p>
                      )}

                      <div className="mt-5 grid grid-cols-2 gap-3">
                        <div className="rounded-xl bg-slate-50 p-3">
                          <p className="text-xs text-slate-500">Duration</p>
                          <p className="mt-1 font-bold text-slate-800">
                            {quiz.duration_minutes} minutes
                          </p>
                        </div>

                        <div className="rounded-xl bg-slate-50 p-3">
                          <p className="text-xs text-slate-500">Questions</p>
                          <p className="mt-1 font-bold text-slate-800">
                            MCQ
                          </p>
                        </div>
                      </div>

                      <div className="mt-4 space-y-2 text-xs text-slate-500">
                        {quiz.start_at && (
                          <p>Starts: {formatDate(quiz.start_at)}</p>
                        )}

                        {quiz.end_at && (
                          <p>Ends: {formatDate(quiz.end_at)}</p>
                        )}

                        {attempt?.submitted_at && (
                          <p>Submitted: {formatDate(attempt.submitted_at)}</p>
                        )}
                      </div>

                      {isSubmitted && attempt && (
                        <div className="mt-4 rounded-xl border border-green-100 bg-green-50 p-3">
                          <p className="text-sm font-semibold text-green-800">
                            Score: {attempt.score} / {attempt.total_marks}
                          </p>

                          {attempt.malpractice_flag && (
                            <p className="mt-1 text-xs text-red-600">
                              An examination event was recorded.
                            </p>
                          )}
                        </div>
                      )}

                      <div className="mt-5 border-t border-slate-100 pt-4">
                        <button
                          type="button"
                          disabled={!canStart || starting}
                          onClick={() => startQuiz(quiz)}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-orange-500 px-4 py-3 text-sm font-bold text-white transition hover:bg-orange-600 disabled:cursor-not-allowed disabled:bg-slate-300"
                        >
                          {starting ? (
                            <>
                              <Loader2
                                size={17}
                                className="animate-spin"
                              />
                              Preparing Test...
                            </>
                          ) : isInProgress ? (
                            <>
                              <Play size={17} />
                              Resume Test
                            </>
                          ) : isSubmitted ? (
                            <>
                              <CheckCircle2 size={17} />
                              Test Submitted
                            </>
                          ) : availability === "UPCOMING" ? (
                            <>
                              <Clock size={17} />
                              Not Started
                            </>
                          ) : availability === "ENDED" ? (
                            <>
                              <XCircle size={17} />
                              Test Ended
                            </>
                          ) : (
                            <>
                              <Play size={17} />
                              Start Test
                            </>
                          )}
                        </button>
                      </div>
                    </article>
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
