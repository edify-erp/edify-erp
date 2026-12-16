
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import TeacherSidebar from "../components/TeacherSidebar";
import { supabase } from "@/lib/supabase";

type Assignment = {
  assignment_id: string;
  class_id: string;
  section_id: string;
  subject_id: string;
  class_name: string;
  section_name: string;
  subject_name: string;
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
  status: "DRAFT" | "PUBLISHED" | "CLOSED";
  created_at: string;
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
  correct_option?: string;
};

type Attempt = {
  id: string;
  student_id: string;
  started_at: string;
  deadline_at: string;
  submitted_at: string | null;
  status: string;
  score: number;
  total_marks: number;
  malpractice_flag: boolean;
  submission_reason: string | null;
  student_name?: string;
  student_code?: string;
};

type MalpracticeEvent = {
  id: string;
  attempt_id: string;
  event_type: string;
  event_details: string | null;
  occurred_at: string;
};

const db = supabase as any;

function formatDate(value: string | null) {
  if (!value) return "Not scheduled";

  return new Date(value).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function toLocalDateTime(value: string | null) {
  if (!value) return "";

  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60000;

  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

export default function TeacherQuizzesPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [institutionId, setInstitutionId] = useState("");
  const [academicYearId, setAcademicYearId] = useState("");
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);

  const [selectedAssignmentId, setSelectedAssignmentId] = useState("");
  const [selectedQuiz, setSelectedQuiz] = useState<Quiz | null>(null);

  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [duration, setDuration] = useState("30");
  const [startAt, setStartAt] = useState("");
  const [endAt, setEndAt] = useState("");

  const [questions, setQuestions] = useState<Question[]>([]);
  const [questionText, setQuestionText] = useState("");
  const [optionA, setOptionA] = useState("");
  const [optionB, setOptionB] = useState("");
  const [optionC, setOptionC] = useState("");
  const [optionD, setOptionD] = useState("");
  const [correctOption, setCorrectOption] = useState("A");
  const [questionMarks, setQuestionMarks] = useState("1");

  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [events, setEvents] = useState<MalpracticeEvent[]>([]);
  const [activeTab, setActiveTab] = useState<"questions" | "results">(
    "questions"
  );

  const selectedAssignment = useMemo(
    () =>
      assignments.find(
        (assignment) => assignment.assignment_id === selectedAssignmentId
      ) || null,
    [assignments, selectedAssignmentId]
  );

  const totalMarks = useMemo(
    () =>
      questions.reduce(
        (total, question) => total + Number(question.marks || 0),
        0
      ),
    [questions]
  );

  const loadQuizzes = useCallback(async (currentInstitutionId: string) => {
    const { data, error: queryError } = await db
      .from("online_quizzes")
      .select("*")
      .eq("institution_id", currentInstitutionId)
      .order("created_at", { ascending: false });

    if (queryError) throw queryError;

    setQuizzes(data || []);
  }, []);

  const loadQuestions = useCallback(async (quizId: string) => {
    const { data, error: queryError } = await db
      .from("online_quiz_questions")
      .select("*")
      .eq("quiz_id", quizId)
      .order("sort_order", { ascending: true });

    if (queryError) throw queryError;

    const questionRows = data || [];

    if (questionRows.length > 0) {
      const questionIds = questionRows.map(
        (question: Question) => question.id
      );

      const { data: keys, error: keyError } = await db
        .from("online_quiz_answer_keys")
        .select("question_id, correct_option")
        .in("question_id", questionIds);

      if (keyError) throw keyError;

      const keyMap = new Map(
        (keys || []).map((key: any) => [
          key.question_id,
          key.correct_option,
        ])
      );

      setQuestions(
        questionRows.map((question: Question) => ({
          ...question,
          correct_option: keyMap.get(question.id) || "",
        }))
      );
    } else {
      setQuestions([]);
    }
  }, []);

  const loadAttempts = useCallback(async (quizId: string) => {
    const { data, error: attemptError } = await db
      .from("online_quiz_attempts")
      .select("*")
      .eq("quiz_id", quizId)
      .order("started_at", { ascending: false });

    if (attemptError) throw attemptError;

    const attemptRows = data || [];

    if (attemptRows.length > 0) {
      const studentIds = [
        ...new Set(
          attemptRows.map((attempt: Attempt) => attempt.student_id)
        ),
      ];

      const { data: students, error: studentError } = await db
        .from("students")
        .select("id, full_name, student_code")
        .in("id", studentIds);

      if (studentError) throw studentError;

      const studentMap = new Map(
        (students || []).map((student: any) => [student.id, student])
      );

      setAttempts(
        attemptRows.map((attempt: Attempt) => {
          const student: any = studentMap.get(attempt.student_id);

          return {
            ...attempt,
            student_name: student?.full_name || "Student",
            student_code: student?.student_code || "",
          };
        })
      );

      const attemptIds = attemptRows.map(
        (attempt: Attempt) => attempt.id
      );

      const { data: eventRows, error: eventError } = await db
        .from("online_quiz_malpractice_events")
        .select("*")
        .in("attempt_id", attemptIds)
        .order("occurred_at", { ascending: false });

      if (eventError) throw eventError;

      setEvents(eventRows || []);
    } else {
      setAttempts([]);
      setEvents([]);
    }
  }, []);

  const loadPage = useCallback(async () => {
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

      const { data: profile } = await db
        .from("profiles")
        .select("must_change_password")
        .eq("id", user.id)
        .maybeSingle();

      if (profile?.must_change_password) {
        window.location.href = "/change-password";
        return;
      }

      const { data: membership, error: membershipError } = await db
        .from("institution_memberships")
        .select("institution_id, role")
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
      setInstitutionId(currentInstitutionId);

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
        .select("id")
        .eq("institution_id", currentInstitutionId)
        .eq("is_current", true)
        .maybeSingle();

      if (yearError) throw yearError;

      if (!year) {
        throw new Error("No current academic year was found.");
      }

      setAcademicYearId(year.id);

      const { data: assignmentRows, error: assignmentError } = await db
        .from("teacher_assignments")
        .select("assignment_id, class_id, section_id, subject_id")
        .eq("institution_id", currentInstitutionId)
        .eq("academic_year_id", year.id)
        .eq("staff_id", staff.id);

      if (assignmentError) throw assignmentError;

      const classIds = [
        ...new Set((assignmentRows || []).map((item: any) => item.class_id)),
      ];

      const sectionIds = [
        ...new Set((assignmentRows || []).map((item: any) => item.section_id)),
      ];

      const subjectIds = [
        ...new Set((assignmentRows || []).map((item: any) => item.subject_id)),
      ];

      const [classResult, sectionResult, subjectResult] = await Promise.all([
        classIds.length
          ? db.from("classes").select("id, name").in("id", classIds)
          : Promise.resolve({ data: [], error: null }),

        sectionIds.length
          ? db.from("sections").select("id, name").in("id", sectionIds)
          : Promise.resolve({ data: [], error: null }),

        subjectIds.length
          ? db.from("subjects").select("id, name").in("id", subjectIds)
          : Promise.resolve({ data: [], error: null }),
      ]);

      if (classResult.error) throw classResult.error;
      if (sectionResult.error) throw sectionResult.error;
      if (subjectResult.error) throw subjectResult.error;

      const classMap = new Map(
        (classResult.data || []).map((item: any) => [item.id, item.name])
      );

      const sectionMap = new Map(
        (sectionResult.data || []).map((item: any) => [item.id, item.name])
      );

      const subjectMap = new Map(
        (subjectResult.data || []).map((item: any) => [item.id, item.name])
      );

      const mappedAssignments: Assignment[] = (assignmentRows || []).map(
        (item: any) => ({
          ...item,
          class_name: classMap.get(item.class_id) || "Class",
          section_name: sectionMap.get(item.section_id) || "Section",
          subject_name: subjectMap.get(item.subject_id) || "Subject",
        })
      );

      setAssignments(mappedAssignments);

      if (mappedAssignments.length > 0) {
        setSelectedAssignmentId(mappedAssignments[0].assignment_id);
      }

      await loadQuizzes(currentInstitutionId);
    } catch (err: any) {
      setError(err.message || "Unable to load the quiz page.");
    } finally {
      setLoading(false);
    }
  }, [loadQuizzes]);

  useEffect(() => {
    loadPage();
  }, [loadPage]);

  const resetForm = () => {
    setTitle("");
    setInstructions("");
    setDuration("30");
    setStartAt("");
    setEndAt("");
    setSelectedQuiz(null);
    setQuestions([]);
    setAttempts([]);
    setEvents([]);
    setQuestionText("");
    setOptionA("");
    setOptionB("");
    setOptionC("");
    setOptionD("");
    setCorrectOption("A");
    setQuestionMarks("1");
    setActiveTab("questions");
  };

  const createQuiz = async () => {
    setError("");
    setSuccess("");

    if (!selectedAssignment) {
      setError("Please select a class, section and subject.");
      return;
    }

    if (!title.trim()) {
      setError("Please enter a quiz title.");
      return;
    }

    const durationNumber = Number(duration);

    if (
      !Number.isInteger(durationNumber) ||
      durationNumber < 1 ||
      durationNumber > 300
    ) {
      setError("Duration must be between 1 and 300 minutes.");
      return;
    }

    if (startAt && endAt && new Date(endAt) <= new Date(startAt)) {
      setError("The end date must be after the start date.");
      return;
    }

    setSaving(true);

    try {
      const {
        data: { user },
      } = await db.auth.getUser();

      if (!user) throw new Error("Please log in again.");

      const { data, error: insertError } = await db
        .from("online_quizzes")
        .insert({
          institution_id: institutionId,
          academic_year_id: academicYearId,
          class_id: selectedAssignment.class_id,
          section_id: selectedAssignment.section_id,
          subject_id: selectedAssignment.subject_id,
          created_by: user.id,
          title: title.trim(),
          instructions: instructions.trim() || null,
          duration_minutes: durationNumber,
          start_at: startAt ? new Date(startAt).toISOString() : null,
          end_at: endAt ? new Date(endAt).toISOString() : null,
          status: "DRAFT",
        })
        .select("*")
        .single();

      if (insertError) throw insertError;

      setSelectedQuiz(data);
      setQuestions([]);
      setAttempts([]);
      setEvents([]);
      setSuccess("Quiz created. Now add your MCQ questions.");

      await loadQuizzes(institutionId);
    } catch (err: any) {
      setError(err.message || "Unable to create quiz.");
    } finally {
      setSaving(false);
    }
  };

  const openQuiz = async (quiz: Quiz) => {
    setError("");
    setSuccess("");
    setSelectedQuiz(quiz);
    setTitle(quiz.title);
    setInstructions(quiz.instructions || "");
    setDuration(String(quiz.duration_minutes));
    setStartAt(toLocalDateTime(quiz.start_at));
    setEndAt(toLocalDateTime(quiz.end_at));
    setActiveTab("questions");

    setLoading(true);

    try {
      await Promise.all([
        loadQuestions(quiz.id),
        loadAttempts(quiz.id),
      ]);
    } catch (err: any) {
      setError(err.message || "Unable to load quiz details.");
    } finally {
      setLoading(false);
    }
  };

  const updateQuiz = async () => {
    if (!selectedQuiz) return;

    setError("");
    setSuccess("");

    if (!title.trim()) {
      setError("Please enter a quiz title.");
      return;
    }

    const durationNumber = Number(duration);

    if (
      !Number.isInteger(durationNumber) ||
      durationNumber < 1 ||
      durationNumber > 300
    ) {
      setError("Duration must be between 1 and 300 minutes.");
      return;
    }

    if (startAt && endAt && new Date(endAt) <= new Date(startAt)) {
      setError("The end date must be after the start date.");
      return;
    }

    setSaving(true);

    try {
      const { error: updateError } = await db
        .from("online_quizzes")
        .update({
          title: title.trim(),
          instructions: instructions.trim() || null,
          duration_minutes: durationNumber,
          start_at: startAt ? new Date(startAt).toISOString() : null,
          end_at: endAt ? new Date(endAt).toISOString() : null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", selectedQuiz.id);

      if (updateError) throw updateError;

      setSuccess("Quiz details updated.");

      await loadQuizzes(institutionId);

      const { data } = await db
        .from("online_quizzes")
        .select("*")
        .eq("id", selectedQuiz.id)
        .single();

      if (data) setSelectedQuiz(data);
    } catch (err: any) {
      setError(err.message || "Unable to update quiz.");
    } finally {
      setSaving(false);
    }
  };

  const addQuestion = async () => {
    if (!selectedQuiz) return;

    setError("");
    setSuccess("");

    if (selectedQuiz.status !== "DRAFT") {
      setError("Questions can only be changed while the quiz is a draft.");
      return;
    }

    if (
      !questionText.trim() ||
      !optionA.trim() ||
      !optionB.trim() ||
      !optionC.trim() ||
      !optionD.trim()
    ) {
      setError("Please enter the question and all four options.");
      return;
    }

    const marks = Number(questionMarks);

    if (!Number.isFinite(marks) || marks <= 0) {
      setError("Question marks must be greater than zero.");
      return;
    }

    setSaving(true);

    try {
      const { data: question, error: questionError } = await db
        .from("online_quiz_questions")
        .insert({
          quiz_id: selectedQuiz.id,
          question_text: questionText.trim(),
          option_a: optionA.trim(),
          option_b: optionB.trim(),
          option_c: optionC.trim(),
          option_d: optionD.trim(),
          marks,
          sort_order: questions.length + 1,
        })
        .select("*")
        .single();

      if (questionError) throw questionError;

      const { error: keyError } = await db
        .from("online_quiz_answer_keys")
        .insert({
          question_id: question.id,
          correct_option: correctOption,
        });

      if (keyError) {
        await db
          .from("online_quiz_questions")
          .delete()
          .eq("id", question.id);

        throw keyError;
      }

      setQuestionText("");
      setOptionA("");
      setOptionB("");
      setOptionC("");
      setOptionD("");
      setCorrectOption("A");
      setQuestionMarks("1");

      await loadQuestions(selectedQuiz.id);

      setSuccess("Question added successfully.");
    } catch (err: any) {
      setError(err.message || "Unable to add question.");
    } finally {
      setSaving(false);
    }
  };

  const deleteQuestion = async (questionId: string) => {
    if (!selectedQuiz) return;

    if (selectedQuiz.status !== "DRAFT") {
      setError("You can only remove questions from a draft quiz.");
      return;
    }

    if (!window.confirm("Delete this question permanently?")) return;

    setError("");
    setSuccess("");

    try {
      const { error: deleteError } = await db
        .from("online_quiz_questions")
        .delete()
        .eq("id", questionId);

      if (deleteError) throw deleteError;

      await loadQuestions(selectedQuiz.id);

      setSuccess("Question deleted.");
    } catch (err: any) {
      setError(err.message || "Unable to delete question.");
    }
  };

  const changeQuizStatus = async (status: "PUBLISHED" | "CLOSED") => {
    if (!selectedQuiz) return;

    setError("");
    setSuccess("");

    if (status === "PUBLISHED" && questions.length === 0) {
      setError("Add at least one question before publishing.");
      return;
    }

    if (
      status === "CLOSED" &&
      !window.confirm("Are you sure you want to close this quiz?")
    ) {
      return;
    }

    setSaving(true);

    try {
      const { error: updateError } = await db
        .from("online_quizzes")
        .update({
          status,
          updated_at: new Date().toISOString(),
        })
        .eq("id", selectedQuiz.id);

      if (updateError) throw updateError;

      const updatedQuiz = { ...selectedQuiz, status };

      setSelectedQuiz(updatedQuiz);
      setSuccess(
        status === "PUBLISHED"
          ? "Quiz published successfully."
          : "Quiz closed successfully."
      );

      await loadQuizzes(institutionId);
    } catch (err: any) {
      setError(err.message || "Unable to change quiz status.");
    } finally {
      setSaving(false);
    }
  };

  const deleteQuiz = async () => {
    if (!selectedQuiz) return;

    if (selectedQuiz.status !== "DRAFT") {
      setError("Only draft quizzes can be deleted.");
      return;
    }

    if (
      !window.confirm("Delete this quiz and all its questions permanently?")
    ) {
      return;
    }

    setSaving(true);
    setError("");

    try {
      const { error: deleteError } = await db
        .from("online_quizzes")
        .delete()
        .eq("id", selectedQuiz.id);

      if (deleteError) throw deleteError;

      resetForm();
      await loadQuizzes(institutionId);

      setSuccess("Quiz deleted.");
    } catch (err: any) {
      setError(err.message || "Unable to delete quiz.");
    } finally {
      setSaving(false);
    }
  };

  const statusStyle = (status: string) => {
    if (status === "PUBLISHED") {
      return "bg-green-100 text-green-700";
    }

    if (status === "CLOSED") {
      return "bg-gray-100 text-gray-700";
    }

    return "bg-yellow-100 text-yellow-800";
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <TeacherSidebar />

      {/* Keep the quiz workspace at the top of the screen.
          The sidebar is rendered separately and must not push this
          page content down vertically. */}
      <main className="min-h-screen lg:fixed lg:inset-y-0 lg:left-64 lg:right-0 lg:overflow-y-auto">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          <div className="mb-7">
            <p className="text-sm font-medium text-blue-600">
              Teacher Portal
            </p>

            <h1 className="mt-1 text-2xl font-bold text-gray-900 sm:text-3xl">
              Online Quizzes & Tests
            </h1>

            <p className="mt-2 text-sm text-gray-500">
              Create MCQ quizzes, manage exam schedules and review student
              performance.
            </p>
          </div>

          {error && (
            <div className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {error}
            </div>
          )}

          {success && (
            <div className="mb-5 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-700">
              {success}
            </div>
          )}

          {loading && (
            <div className="rounded-xl border border-gray-200 bg-white p-8 text-center text-gray-500">
              Loading quizzes...
            </div>
          )}

          {!loading && (
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
              <section className="xl:col-span-4">
                <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                  <div className="mb-5 flex items-center justify-between gap-3">
                    <h2 className="text-lg font-bold text-gray-900">
                      My Quizzes
                    </h2>

                    <button
                      onClick={resetForm}
                      className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                    >
                      + New Quiz
                    </button>
                  </div>

                  {quizzes.length === 0 ? (
                    <div className="rounded-xl bg-gray-50 p-6 text-center">
                      <p className="font-medium text-gray-700">
                        No quizzes created yet
                      </p>
                      <p className="mt-1 text-sm text-gray-500">
                        Create your first MCQ quiz.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {quizzes.map((quiz) => {
                        const assignment = assignments.find(
                          (item) =>
                            item.class_id === quiz.class_id &&
                            item.section_id === quiz.section_id &&
                            item.subject_id === quiz.subject_id
                        );

                        return (
                          <button
                            key={quiz.id}
                            onClick={() => openQuiz(quiz)}
                            className={`w-full rounded-xl border p-4 text-left transition ${
                              selectedQuiz?.id === quiz.id
                                ? "border-blue-500 bg-blue-50"
                                : "border-gray-200 hover:border-blue-300 hover:bg-gray-50"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="font-semibold text-gray-900">
                                {quiz.title}
                              </p>

                              <span
                                className={`shrink-0 rounded-full px-2 py-1 text-xs font-semibold ${statusStyle(
                                  quiz.status
                                )}`}
                              >
                                {quiz.status}
                              </span>
                            </div>

                            <p className="mt-2 text-xs text-gray-500">
                              {assignment
                                ? `${assignment.class_name} • ${assignment.section_name} • ${assignment.subject_name}`
                                : "Assigned class and subject"}
                            </p>

                            <p className="mt-2 text-xs text-gray-500">
                              {quiz.duration_minutes} minutes
                            </p>

                            <p className="mt-1 text-xs text-gray-400">
                              Created {formatDate(quiz.created_at)}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>

              <section className="xl:col-span-8">
                <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
                  {!selectedQuiz ? (
                    <>
                      <h2 className="text-xl font-bold text-gray-900">
                        Create New Quiz
                      </h2>

                      <p className="mt-1 text-sm text-gray-500">
                        Set up the quiz details first. You can add questions
                        after creating it.
                      </p>

                      <div className="mt-6 space-y-5">
                        <div>
                          <label className="mb-2 block text-sm font-semibold text-gray-700">
                            Class, Section and Subject
                          </label>

                          <select
                            value={selectedAssignmentId}
                            onChange={(event) =>
                              setSelectedAssignmentId(event.target.value)
                            }
                            className="w-full rounded-xl border border-gray-300 px-4 py-3 text-sm outline-none focus:border-blue-500"
                          >
                            {assignments.length === 0 && (
                              <option value="">
                                No assigned classes found
                              </option>
                            )}

                            {assignments.map((assignment) => (
                              <option
                                key={assignment.assignment_id}
                                value={assignment.assignment_id}
                              >
                                {assignment.class_name} -{" "}
                                {assignment.section_name} -{" "}
                                {assignment.subject_name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="mb-2 block text-sm font-semibold text-gray-700">
                            Quiz Title
                          </label>

                          <input
                            value={title}
                            onChange={(event) => setTitle(event.target.value)}
                            placeholder="Example: Mathematics Chapter 1 Test"
                            className="w-full rounded-xl border border-gray-300 px-4 py-3 text-sm outline-none focus:border-blue-500"
                          />
                        </div>

                        <div>
                          <label className="mb-2 block text-sm font-semibold text-gray-700">
                            Instructions (Optional)
                          </label>

                          <textarea
                            value={instructions}
                            onChange={(event) =>
                              setInstructions(event.target.value)
                            }
                            rows={3}
                            placeholder="Enter instructions for students..."
                            className="w-full rounded-xl border border-gray-300 px-4 py-3 text-sm outline-none focus:border-blue-500"
                          />
                        </div>

                        <div>
                          <label className="mb-2 block text-sm font-semibold text-gray-700">
                            Exam Duration (Minutes)
                          </label>

                          <input
                            type="number"
                            min="1"
                            max="300"
                            value={duration}
                            onChange={(event) =>
                              setDuration(event.target.value)
                            }
                            className="w-full rounded-xl border border-gray-300 px-4 py-3 text-sm outline-none focus:border-blue-500"
                          />

                          <p className="mt-1 text-xs text-gray-500">
                            The countdown starts when the student starts the
                            exam.
                          </p>
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                          <div>
                            <label className="mb-2 block text-sm font-semibold text-gray-700">
                              Available From
                            </label>

                            <input
                              type="datetime-local"
                              value={startAt}
                              onChange={(event) =>
                                setStartAt(event.target.value)
                              }
                              className="w-full rounded-xl border border-gray-300 px-3 py-3 text-sm outline-none focus:border-blue-500"
                            />
                          </div>

                          <div>
                            <label className="mb-2 block text-sm font-semibold text-gray-700">
                              Available Until
                            </label>

                            <input
                              type="datetime-local"
                              value={endAt}
                              onChange={(event) =>
                                setEndAt(event.target.value)
                              }
                              className="w-full rounded-xl border border-gray-300 px-3 py-3 text-sm outline-none focus:border-blue-500"
                            />
                          </div>
                        </div>

                        <button
                          onClick={createQuiz}
                          disabled={saving || assignments.length === 0}
                          className="w-full rounded-xl bg-blue-600 px-5 py-3 font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {saving ? "Creating..." : "Create Quiz"}
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h2 className="text-xl font-bold text-gray-900">
                            {selectedQuiz.title}
                          </h2>

                          <p className="mt-1 text-sm text-gray-500">
                            {questions.length} questions • {totalMarks} marks
                            {" • "}
                            {selectedQuiz.duration_minutes} minutes
                          </p>
                        </div>

                        <span
                          className={`rounded-full px-3 py-1.5 text-xs font-bold ${statusStyle(
                            selectedQuiz.status
                          )}`}
                        >
                          {selectedQuiz.status}
                        </span>
                      </div>

                      <div className="mt-5 flex flex-wrap gap-2 border-b border-gray-200 pb-4">
                        <button
                          onClick={() => setActiveTab("questions")}
                          className={`rounded-lg px-4 py-2 text-sm font-semibold ${
                            activeTab === "questions"
                              ? "bg-blue-600 text-white"
                              : "bg-gray-100 text-gray-600"
                          }`}
                        >
                          Quiz Questions
                        </button>

                        <button
                          onClick={() => setActiveTab("results")}
                          className={`rounded-lg px-4 py-2 text-sm font-semibold ${
                            activeTab === "results"
                              ? "bg-blue-600 text-white"
                              : "bg-gray-100 text-gray-600"
                          }`}
                        >
                          Student Results ({attempts.length})
                        </button>
                      </div>

                      {activeTab === "questions" && (
                        <div className="mt-5 space-y-6">
                          <div className="rounded-xl bg-gray-50 p-4">
                            <h3 className="font-bold text-gray-900">
                              Quiz Settings
                            </h3>

                            <div className="mt-4 space-y-4">
                              <div>
                                <label className="mb-1 block text-sm font-semibold text-gray-700">
                                  Quiz Title
                                </label>

                                <input
                                  value={title}
                                  disabled={selectedQuiz.status !== "DRAFT"}
                                  onChange={(event) =>
                                    setTitle(event.target.value)
                                  }
                                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm disabled:bg-gray-100"
                                />
                              </div>

                              <div>
                                <label className="mb-1 block text-sm font-semibold text-gray-700">
                                  Instructions
                                </label>

                                <textarea
                                  value={instructions}
                                  disabled={selectedQuiz.status !== "DRAFT"}
                                  onChange={(event) =>
                                    setInstructions(event.target.value)
                                  }
                                  rows={2}
                                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm disabled:bg-gray-100"
                                />
                              </div>

                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                <div>
                                  <label className="mb-1 block text-xs font-semibold text-gray-600">
                                    Duration (Minutes)
                                  </label>

                                  <input
                                    type="number"
                                    min="1"
                                    max="300"
                                    value={duration}
                                    disabled={selectedQuiz.status !== "DRAFT"}
                                    onChange={(event) =>
                                      setDuration(event.target.value)
                                    }
                                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm disabled:bg-gray-100"
                                  />
                                </div>

                                <div>
                                  <label className="mb-1 block text-xs font-semibold text-gray-600">
                                    Available From
                                  </label>

                                  <input
                                    type="datetime-local"
                                    value={startAt}
                                    disabled={selectedQuiz.status !== "DRAFT"}
                                    onChange={(event) =>
                                      setStartAt(event.target.value)
                                    }
                                    className="w-full rounded-lg border border-gray-300 bg-white px-2 py-2.5 text-xs disabled:bg-gray-100"
                                  />
                                </div>

                                <div>
                                  <label className="mb-1 block text-xs font-semibold text-gray-600">
                                    Available Until
                                  </label>

                                  <input
                                    type="datetime-local"
                                    value={endAt}
                                    disabled={selectedQuiz.status !== "DRAFT"}
                                    onChange={(event) =>
                                      setEndAt(event.target.value)
                                    }
                                    className="w-full rounded-lg border border-gray-300 bg-white px-2 py-2.5 text-xs disabled:bg-gray-100"
                                  />
                                </div>
                              </div>

                              {selectedQuiz.status === "DRAFT" && (
                                <button
                                  onClick={updateQuiz}
                                  disabled={saving}
                                  className="rounded-lg bg-gray-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-gray-900 disabled:opacity-50"
                                >
                                  {saving ? "Saving..." : "Save Settings"}
                                </button>
                              )}
                            </div>
                          </div>

                          {selectedQuiz.status === "DRAFT" && (
                            <div>
                              <h3 className="mb-4 text-lg font-bold text-gray-900">
                                Add MCQ Question
                              </h3>

                              <div className="space-y-4">
                                <div>
                                  <label className="mb-1 block text-sm font-semibold text-gray-700">
                                    Question
                                  </label>

                                  <textarea
                                    value={questionText}
                                    onChange={(event) =>
                                      setQuestionText(event.target.value)
                                    }
                                    rows={3}
                                    placeholder="Enter your question..."
                                    className="w-full rounded-xl border border-gray-300 px-3 py-3 text-sm outline-none focus:border-blue-500"
                                  />
                                </div>

                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                  {[
                                    {
                                      label: "Option A",
                                      value: optionA,
                                      set: setOptionA,
                                    },
                                    {
                                      label: "Option B",
                                      value: optionB,
                                      set: setOptionB,
                                    },
                                    {
                                      label: "Option C",
                                      value: optionC,
                                      set: setOptionC,
                                    },
                                    {
                                      label: "Option D",
                                      value: optionD,
                                      set: setOptionD,
                                    },
                                  ].map((option) => (
                                    <div key={option.label}>
                                      <label className="mb-1 block text-sm font-semibold text-gray-700">
                                        {option.label}
                                      </label>

                                      <input
                                        value={option.value}
                                        onChange={(event) =>
                                          option.set(event.target.value)
                                        }
                                        placeholder={`Enter ${option.label}`}
                                        className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                                      />
                                    </div>
                                  ))}
                                </div>

                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                  <div>
                                    <label className="mb-1 block text-sm font-semibold text-gray-700">
                                      Correct Answer
                                    </label>

                                    <select
                                      value={correctOption}
                                      onChange={(event) =>
                                        setCorrectOption(event.target.value)
                                      }
                                      className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
                                    >
                                      <option value="A">Option A</option>
                                      <option value="B">Option B</option>
                                      <option value="C">Option C</option>
                                      <option value="D">Option D</option>
                                    </select>
                                  </div>

                                  <div>
                                    <label className="mb-1 block text-sm font-semibold text-gray-700">
                                      Marks
                                    </label>

                                    <input
                                      type="number"
                                      min="0.5"
                                      step="0.5"
                                      value={questionMarks}
                                      onChange={(event) =>
                                        setQuestionMarks(event.target.value)
                                      }
                                      className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
                                    />
                                  </div>
                                </div>

                                <button
                                  onClick={addQuestion}
                                  disabled={saving}
                                  className="w-full rounded-xl bg-blue-600 px-4 py-3 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                                >
                                  {saving ? "Adding..." : "+ Add Question"}
                                </button>
                              </div>
                            </div>
                          )}

                          <div>
                            <div className="mb-4 flex items-center justify-between">
                              <h3 className="text-lg font-bold text-gray-900">
                                Questions ({questions.length})
                              </h3>

                              <span className="text-sm font-semibold text-gray-600">
                                Total: {totalMarks} marks
                              </span>
                            </div>

                            {questions.length === 0 ? (
                              <div className="rounded-xl border border-dashed border-gray-300 p-7 text-center text-sm text-gray-500">
                                No questions added yet.
                              </div>
                            ) : (
                              <div className="space-y-3">
                                {questions.map((question, index) => (
                                  <div
                                    key={question.id}
                                    className="rounded-xl border border-gray-200 p-4"
                                  >
                                    <div className="flex items-start justify-between gap-3">
                                      <div>
                                        <p className="text-xs font-bold text-blue-600">
                                          QUESTION {index + 1}
                                        </p>

                                        <p className="mt-1 font-semibold text-gray-900">
                                          {question.question_text}
                                        </p>
                                      </div>

                                      <span className="shrink-0 rounded-lg bg-gray-100 px-2 py-1 text-xs font-semibold text-gray-700">
                                        {question.marks} marks
                                      </span>
                                    </div>

                                    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                                      {[
                                        ["A", question.option_a],
                                        ["B", question.option_b],
                                        ["C", question.option_c],
                                        ["D", question.option_d],
                                      ].map(([letter, option]) => (
                                        <div
                                          key={letter}
                                          className={`rounded-lg border px-3 py-2 text-sm ${
                                            question.correct_option === letter
                                              ? "border-green-300 bg-green-50 text-green-800"
                                              : "border-gray-100 bg-gray-50 text-gray-700"
                                          }`}
                                        >
                                          <span className="mr-2 font-bold">
                                            {letter}.
                                          </span>
                                          {option}
                                          {question.correct_option === letter &&
                                            " ✓"}
                                        </div>
                                      ))}
                                    </div>

                                    {selectedQuiz.status === "DRAFT" && (
                                      <button
                                        onClick={() =>
                                          deleteQuestion(question.id)
                                        }
                                        className="mt-3 text-xs font-semibold text-red-600 hover:text-red-800"
                                      >
                                        Delete question
                                      </button>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap gap-3 border-t border-gray-200 pt-5">
                            {selectedQuiz.status === "DRAFT" && (
                              <>
                                <button
                                  onClick={() =>
                                    changeQuizStatus("PUBLISHED")
                                  }
                                  disabled={saving || questions.length === 0}
                                  className="rounded-xl bg-green-600 px-5 py-3 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50"
                                >
                                  Publish Quiz
                                </button>

                                <button
                                  onClick={deleteQuiz}
                                  disabled={saving}
                                  className="rounded-xl border border-red-200 px-5 py-3 text-sm font-semibold text-red-600 hover:bg-red-50"
                                >
                                  Delete Draft
                                </button>
                              </>
                            )}

                            {selectedQuiz.status === "PUBLISHED" && (
                              <button
                                onClick={() => changeQuizStatus("CLOSED")}
                                disabled={saving}
                                className="rounded-xl bg-gray-800 px-5 py-3 text-sm font-semibold text-white hover:bg-gray-900"
                              >
                                Close Quiz
                              </button>
                            )}

                            {selectedQuiz.status === "CLOSED" && (
                              <p className="rounded-lg bg-gray-100 px-4 py-3 text-sm text-gray-600">
                                This quiz is closed. Students cannot start new
                                attempts.
                              </p>
                            )}
                          </div>
                        </div>
                      )}

                      {activeTab === "results" && (
                        <div className="mt-5">
                          <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                            <div className="rounded-xl bg-gray-50 p-4">
                              <p className="text-xs text-gray-500">
                                Total Attempts
                              </p>
                              <p className="mt-1 text-2xl font-bold text-gray-900">
                                {attempts.length}
                              </p>
                            </div>

                            <div className="rounded-xl bg-gray-50 p-4">
                              <p className="text-xs text-gray-500">
                                Submitted
                              </p>
                              <p className="mt-1 text-2xl font-bold text-green-600">
                                {
                                  attempts.filter(
                                    (attempt) =>
                                      attempt.status !== "IN_PROGRESS"
                                  ).length
                                }
                              </p>
                            </div>

                            <div className="rounded-xl bg-gray-50 p-4">
                              <p className="text-xs text-gray-500">
                                In Progress
                              </p>
                              <p className="mt-1 text-2xl font-bold text-blue-600">
                                {
                                  attempts.filter(
                                    (attempt) =>
                                      attempt.status === "IN_PROGRESS"
                                  ).length
                                }
                              </p>
                            </div>

                            <div className="rounded-xl bg-gray-50 p-4">
                              <p className="text-xs text-gray-500">
                                Malpractice Flags
                              </p>
                              <p className="mt-1 text-2xl font-bold text-red-600">
                                {
                                  attempts.filter(
                                    (attempt) => attempt.malpractice_flag
                                  ).length
                                }
                              </p>
                            </div>
                          </div>

                          {attempts.length === 0 ? (
                            <div className="rounded-xl border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500">
                              No students have attempted this quiz yet.
                            </div>
                          ) : (
                            <div className="overflow-x-auto rounded-xl border border-gray-200">
                              <table className="w-full min-w-[650px] text-left text-sm">
                                <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                                  <tr>
                                    <th className="px-4 py-3">Student</th>
                                    <th className="px-4 py-3">Score</th>
                                    <th className="px-4 py-3">Status</th>
                                    <th className="px-4 py-3">Started</th>
                                    <th className="px-4 py-3">Monitoring</th>
                                  </tr>
                                </thead>

                                <tbody className="divide-y divide-gray-100">
                                  {attempts.map((attempt) => (
                                    <tr key={attempt.id}>
                                      <td className="px-4 py-3">
                                        <p className="font-semibold text-gray-900">
                                          {attempt.student_name}
                                        </p>
                                        <p className="text-xs text-gray-500">
                                          {attempt.student_code}
                                        </p>
                                      </td>

                                      <td className="px-4 py-3 font-semibold text-gray-900">
                                        {attempt.status === "IN_PROGRESS"
                                          ? "—"
                                          : `${attempt.score} / ${attempt.total_marks}`}
                                      </td>

                                      <td className="px-4 py-3">
                                        <span
                                          className={`rounded-full px-2 py-1 text-xs font-semibold ${
                                            attempt.status === "IN_PROGRESS"
                                              ? "bg-blue-100 text-blue-700"
                                              : attempt.status ===
                                                  "AUTO_SUBMITTED"
                                                ? "bg-orange-100 text-orange-700"
                                                : "bg-green-100 text-green-700"
                                          }`}
                                        >
                                          {attempt.status.replaceAll("_", " ")}
                                        </span>
                                      </td>

                                      <td className="px-4 py-3 text-xs text-gray-600">
                                        {formatDate(attempt.started_at)}
                                      </td>

                                      <td className="px-4 py-3">
                                        {attempt.malpractice_flag ? (
                                          <span className="font-semibold text-red-600">
                                            Flagged
                                          </span>
                                        ) : (
                                          <span className="text-green-700">
                                            No flags
                                          </span>
                                        )}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}

                          <div className="mt-7">
                            <h3 className="mb-3 text-lg font-bold text-gray-900">
                              Malpractice Activity
                            </h3>

                            {events.length === 0 ? (
                              <p className="rounded-xl bg-gray-50 p-5 text-sm text-gray-500">
                                No malpractice events recorded.
                              </p>
                            ) : (
                              <div className="space-y-2">
                                {events.map((event) => {
                                  const attempt = attempts.find(
                                    (item) => item.id === event.attempt_id
                                  );

                                  return (
                                    <div
                                      key={event.id}
                                      className="rounded-xl border border-red-100 bg-red-50 p-4"
                                    >
                                      <div className="flex flex-wrap justify-between gap-2">
                                        <p className="font-semibold text-red-800">
                                          {event.event_type.replaceAll(
                                            "_",
                                            " "
                                          )}
                                        </p>

                                        <p className="text-xs text-red-700">
                                          {formatDate(event.occurred_at)}
                                        </p>
                                      </div>

                                      <p className="mt-1 text-sm text-gray-700">
                                        Student: {attempt?.student_name || "Student"}
                                      </p>

                                      {event.event_details && (
                                        <p className="mt-1 text-xs text-gray-600">
                                          {event.event_details}
                                        </p>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </section>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
