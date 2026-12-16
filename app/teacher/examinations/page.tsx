
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import TeacherSidebar from "@/app/teacher/components/TeacherSidebar";
import { supabase } from "@/lib/supabase";

type Assignment = {
  assignment_id: string;
  institution_id: string;
  academic_year_id: string;
  class_id: string;
  section_id: string;
  subject_id: string;
  staff_id: string;
  class_name: string;
  section_name: string;
  subject_name: string;
};

type Examination = {
  id: string;
  institution_id: string;
  academic_year_id: string;
  name: string;
  exam_type: string;
  start_date: string;
  end_date: string;
  class_id: string | null;
  result_status: string | null;
};

type StudentMark = {
  student_id: string;
  full_name: string;
  roll_number: string;
  result_id: string | null;
  marks_obtained: string;
  remarks: string;
  saved: boolean;
};

type ExamSubject = {
  id: string;
  maximum_marks: number;
  passing_marks: number;
};

export default function TeacherExaminationsPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [saving, setSaving] = useState(false);

  const [userId, setUserId] = useState("");
  const [institutionId, setInstitutionId] = useState("");
  const [academicYearId, setAcademicYearId] = useState("");
  const [staffId, setStaffId] = useState("");

  const [teacherName, setTeacherName] = useState("");
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [examinations, setExaminations] = useState<Examination[]>([]);

  const [selectedAssignmentId, setSelectedAssignmentId] = useState("");
  const [selectedExamId, setSelectedExamId] = useState("");

  const [examSubject, setExamSubject] = useState<ExamSubject | null>(null);
  const [students, setStudents] = useState<StudentMark[]>([]);

  const [pageError, setPageError] = useState("");
  const [pageSuccess, setPageSuccess] = useState("");

  const selectedAssignment = useMemo(
    () =>
      assignments.find(
        (assignment) =>
          assignment.assignment_id === selectedAssignmentId
      ) || null,
    [assignments, selectedAssignmentId]
  );

  const selectedExam = useMemo(
    () =>
      examinations.find((exam) => exam.id === selectedExamId) || null,
    [examinations, selectedExamId]
  );

  const availableExaminations = useMemo(() => {
    if (!selectedAssignment) return [];

    return examinations.filter(
      (exam) =>
        !exam.class_id || exam.class_id === selectedAssignment.class_id
    );
  }, [examinations, selectedAssignment]);

  const isPublished =
    selectedExam?.result_status?.toUpperCase() === "PUBLISHED";

  // --------------------------------------------------
  // LOAD TEACHER AND INSTITUTION DETAILS
  // --------------------------------------------------

  const loadTeacherData = useCallback(async () => {
    setLoading(true);
    setPageError("");

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        router.replace("/login");
        return;
      }

      setUserId(user.id);

      const { data: profile } = await supabase
        .from("profiles")
        .select("must_change_password")
        .eq("id", user.id)
        .maybeSingle();

      if (profile?.must_change_password) {
        router.replace("/change-password");
        return;
      }

      const { data: membership, error: membershipError } =
        await supabase
          .from("institution_memberships")
          .select("institution_id")
          .eq("user_id", user.id)
          .eq("role", "teacher")
          .limit(1)
          .maybeSingle();

      if (membershipError || !membership) {
        throw new Error(
          "Your teacher institution membership could not be found."
        );
      }

      const currentInstitutionId = membership.institution_id;
      setInstitutionId(currentInstitutionId);

      const { data: staff, error: staffError } = await supabase
        .from("staff")
        .select("id, full_name, is_active")
        .eq("institution_id", currentInstitutionId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (staffError || !staff) {
        throw new Error("Your teacher account could not be found.");
      }

      if (!staff.is_active) {
        throw new Error(
          "Your teacher account is inactive. Please contact your administrator."
        );
      }

      setStaffId(staff.id);
      setTeacherName(staff.full_name || "Teacher");

      const { data: academicYear, error: yearError } = await supabase
        .from("academic_years")
        .select("id")
        .eq("institution_id", currentInstitutionId)
        .eq("is_current", true)
        .maybeSingle();

      if (yearError || !academicYear) {
        throw new Error("No current academic year was found.");
      }

      setAcademicYearId(academicYear.id);

      const { data: assignmentData, error: assignmentError } =
        await supabase
          .from("teacher_assignments")
          .select(
            "assignment_id, institution_id, academic_year_id, class_id, section_id, subject_id, staff_id"
          )
          .eq("institution_id", currentInstitutionId)
          .eq("academic_year_id", academicYear.id)
          .eq("staff_id", staff.id);

      if (assignmentError) {
        throw new Error(assignmentError.message);
      }

      if (!assignmentData || assignmentData.length === 0) {
        setAssignments([]);
        setExaminations([]);
        setSelectedAssignmentId("");
        setSelectedExamId("");
        return;
      }

      const classIds = [
        ...new Set(assignmentData.map((item) => item.class_id)),
      ];

      const sectionIds = [
        ...new Set(assignmentData.map((item) => item.section_id)),
      ];

      const subjectIds = [
        ...new Set(assignmentData.map((item) => item.subject_id)),
      ];

      const [
        { data: classes, error: classesError },
        { data: sections, error: sectionsError },
        { data: subjects, error: subjectsError },
      ] = await Promise.all([
        supabase
          .from("classes")
          .select("id, name")
          .eq("institution_id", currentInstitutionId)
          .in("id", classIds),

        supabase
          .from("sections")
          .select("id, name")
          .eq("institution_id", currentInstitutionId)
          .in("id", sectionIds),

        supabase
          .from("subjects")
          .select("id, name")
          .eq("institution_id", currentInstitutionId)
          .in("id", subjectIds),
      ]);

      if (classesError || sectionsError || subjectsError) {
        throw new Error(
          classesError?.message ||
            sectionsError?.message ||
            subjectsError?.message
        );
      }

      const classMap = new Map(
        (classes || []).map((item) => [item.id, item.name])
      );

      const sectionMap = new Map(
        (sections || []).map((item) => [item.id, item.name])
      );

      const subjectMap = new Map(
        (subjects || []).map((item) => [item.id, item.name])
      );

      const formattedAssignments: Assignment[] = assignmentData.map(
        (item) => ({
          ...item,
          class_name: classMap.get(item.class_id) || "Class",
          section_name: sectionMap.get(item.section_id) || "Section",
          subject_name: subjectMap.get(item.subject_id) || "Subject",
        })
      );

      setAssignments(formattedAssignments);
      setSelectedAssignmentId(
        formattedAssignments[0]?.assignment_id || ""
      );

      const { data: examData, error: examError } = await supabase
        .from("examinations")
        .select(
          "id, institution_id, academic_year_id, name, exam_type, start_date, end_date, class_id, result_status"
        )
        .eq("institution_id", currentInstitutionId)
        .eq("academic_year_id", academicYear.id)
        .order("start_date", { ascending: false });

      if (examError) {
        throw new Error(examError.message);
      }

      setExaminations((examData || []) as Examination[]);
    } catch (error: any) {
      setPageError(
        error.message || "Unable to load teacher information."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadTeacherData();
  }, [loadTeacherData]);

  // --------------------------------------------------
  // SELECT AVAILABLE EXAMINATION
  // --------------------------------------------------

  useEffect(() => {
    if (
      selectedExamId &&
      availableExaminations.some((exam) => exam.id === selectedExamId)
    ) {
      return;
    }

    setSelectedExamId(availableExaminations[0]?.id || "");
  }, [availableExaminations, selectedExamId]);

  // --------------------------------------------------
  // LOAD STUDENTS AND EXISTING RESULTS
  // --------------------------------------------------

  const loadStudentsAndMarks = useCallback(async () => {
    if (
      !selectedAssignment ||
      !selectedExam ||
      !institutionId ||
      !academicYearId
    ) {
      setStudents([]);
      setExamSubject(null);
      return;
    }

    setLoadingStudents(true);
    setPageError("");
    setPageSuccess("");
    setStudents([]);
    setExamSubject(null);

    try {
      const { data: examSubjectData, error: examSubjectError } =
        await supabase
          .from("examination_subjects")
          .select("id, maximum_marks, passing_marks")
          .eq("institution_id", institutionId)
          .eq("examination_id", selectedExam.id)
          .eq("subject_id", selectedAssignment.subject_id)
          .maybeSingle();

      if (examSubjectError) {
        throw new Error(examSubjectError.message);
      }

      if (!examSubjectData) {
        throw new Error(
          "This subject has not been added to the selected examination by your administrator."
        );
      }

      setExamSubject(examSubjectData);

      const { data: enrollmentData, error: enrollmentError } =
        await supabase
          .from("enrollments")
          .select("student_id, roll_number")
          .eq("institution_id", institutionId)
          .eq("academic_year_id", academicYearId)
          .eq("class_id", selectedAssignment.class_id)
          .eq("section_id", selectedAssignment.section_id)
          .order("roll_number", { ascending: true });

      if (enrollmentError) {
        throw new Error(enrollmentError.message);
      }

      if (!enrollmentData || enrollmentData.length === 0) {
        setStudents([]);
        return;
      }

      const studentIds = enrollmentData.map(
        (item) => item.student_id
      );

      const { data: studentData, error: studentError } = await supabase
        .from("students")
        .select("id, full_name")
        .eq("institution_id", institutionId)
        .in("id", studentIds)
        .order("full_name", { ascending: true });

      if (studentError) {
        throw new Error(studentError.message);
      }

      const { data: resultData, error: resultError } = await supabase
        .from("exam_results")
        .select(
          "id, student_id, marks_obtained, maximum_marks, remarks"
        )
        .eq("institution_id", institutionId)
        .eq("examination_id", selectedExam.id)
        .eq("subject_id", selectedAssignment.subject_id);

      if (resultError) {
        throw new Error(resultError.message);
      }

      const resultMap = new Map(
        (resultData || []).map((result) => [
          result.student_id,
          result,
        ])
      );

      const studentMap = new Map(
        (studentData || []).map((student) => [
          student.id,
          student,
        ])
      );

      const formattedStudents: StudentMark[] = enrollmentData
        .map((enrollment) => {
          const student = studentMap.get(enrollment.student_id);

          if (!student) return null;

          const existingResult = resultMap.get(enrollment.student_id);

          return {
            student_id: enrollment.student_id,
            full_name: student.full_name || "Student",
            roll_number: enrollment.roll_number || "—",
            result_id: existingResult?.id || null,
            marks_obtained:
              existingResult?.marks_obtained !== undefined
                ? String(existingResult.marks_obtained)
                : "",
            remarks: existingResult?.remarks || "",
            saved: !!existingResult,
          };
        })
        .filter((item): item is StudentMark => item !== null);

      setStudents(formattedStudents);
    } catch (error: any) {
      setPageError(
        error.message || "Unable to load students and marks."
      );
    } finally {
      setLoadingStudents(false);
    }
  }, [
    selectedAssignment,
    selectedExam,
    institutionId,
    academicYearId,
  ]);

  useEffect(() => {
    loadStudentsAndMarks();
  }, [loadStudentsAndMarks]);

  // --------------------------------------------------
  // UPDATE UNSAVED INPUTS ONLY
  // --------------------------------------------------

  function updateStudentMark(
    studentId: string,
    field: "marks_obtained" | "remarks",
    value: string
  ) {
    setStudents((current) =>
      current.map((student) => {
        if (student.student_id !== studentId || student.saved) {
          return student;
        }

        return {
          ...student,
          [field]: value,
        };
      })
    );

    setPageSuccess("");
  }

  // --------------------------------------------------
  // SAVE ONE RESULT - INSERT ONLY
  // TEACHERS CANNOT UPDATE EXISTING RESULTS
  // --------------------------------------------------

  async function saveStudentResult(student: StudentMark) {
    if (!selectedAssignment || !selectedExam || !examSubject) {
      throw new Error("Please select an examination and subject.");
    }

    if (isPublished) {
      throw new Error("Published examination results cannot be edited.");
    }

    if (student.saved || student.result_id) {
      throw new Error(
        "These marks have already been saved and are locked. Contact your administrator if a correction is required."
      );
    }

    if (student.marks_obtained.trim() === "") {
      throw new Error(`Enter marks for ${student.full_name}.`);
    }

    const marks = Number(student.marks_obtained);

    if (!Number.isFinite(marks) || marks < 0) {
      throw new Error(`Enter valid marks for ${student.full_name}.`);
    }

    if (marks > Number(examSubject.maximum_marks)) {
      throw new Error(
        `${student.full_name}: Marks cannot exceed ${examSubject.maximum_marks}.`
      );
    }

    const resultValues = {
      institution_id: institutionId,
      examination_id: selectedExam.id,
      student_id: student.student_id,
      subject_id: selectedAssignment.subject_id,
      marks_obtained: marks,
      maximum_marks: Number(examSubject.maximum_marks),
      remarks: student.remarks.trim() || null,
      entered_by: userId,
      entered_by_staff_id: staffId,
      academic_year_id: academicYearId,
      class_id: selectedAssignment.class_id,
    };

    // INSERT ONLY. Never UPDATE a saved teacher result.

    const { data, error } = await supabase
      .from("exam_results")
      .insert(resultValues)
      .select("id")
      .single();

    if (error) {
      throw new Error(error.message);
    }

    // Lock the row immediately in the interface.

    setStudents((current) =>
      current.map((item) =>
        item.student_id === student.student_id
          ? {
              ...item,
              result_id: data.id,
              saved: true,
            }
          : item
      )
    );
  }

  // --------------------------------------------------
  // SAVE ONE STUDENT
  // --------------------------------------------------

  async function handleSaveOne(student: StudentMark) {
    setPageError("");
    setPageSuccess("");

    try {
      await saveStudentResult(student);
      setPageSuccess(
        `Marks saved and locked for ${student.full_name}.`
      );
    } catch (error: any) {
      setPageError(error.message || "Unable to save marks.");
    }
  }

  // --------------------------------------------------
  // SAVE ALL UNSAVED MARKS
  // --------------------------------------------------

  async function handleSaveAll() {
    if (isPublished) {
      setPageError("Published results cannot be edited.");
      return;
    }

    const studentsToSave = students.filter(
      (student) =>
        !student.saved &&
        !student.result_id &&
        student.marks_obtained.trim() !== ""
    );

    if (studentsToSave.length === 0) {
      setPageError("Please enter marks for at least one unsaved student.");
      return;
    }

    setSaving(true);
    setPageError("");
    setPageSuccess("");

    let savedCount = 0;
    const errors: string[] = [];

    for (const student of studentsToSave) {
      try {
        await saveStudentResult(student);
        savedCount++;
      } catch (error: any) {
        errors.push(`${student.full_name}: ${error.message}`);
      }
    }

    setSaving(false);

    if (errors.length > 0) {
      setPageError(
        `${savedCount} result(s) saved and locked. Some results could not be saved:\n${errors.join("\n")}`
      );
    } else {
      setPageSuccess(
        `Marks saved and locked successfully for ${savedCount} student(s).`
      );
    }
  }

  const enteredCount = students.filter(
    (student) => student.marks_obtained.trim() !== ""
  ).length;

  const savedCount = students.filter(
    (student) => student.saved
  ).length;

  const pendingCount = students.filter(
    (student) => !student.saved
  ).length;

  // --------------------------------------------------
  // PAGE UI
  // --------------------------------------------------

  return (
    <div className="min-h-screen bg-gray-50 lg:flex">
      <TeacherSidebar />

      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl">

          {/* Page heading */}

          <div className="mb-6">
            <button
              onClick={() => router.push("/teacher")}
              className="mb-3 text-sm font-medium text-blue-600 hover:text-blue-800"
            >
              ← Back to Dashboard
            </button>

            <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl">
              Marks & Examinations
            </h1>

            <p className="mt-1 text-sm text-gray-500">
              Enter and manage examination marks for your assigned students
            </p>

            {teacherName && (
              <p className="mt-2 text-sm font-medium text-gray-700">
                Welcome, {teacherName}
              </p>
            )}
          </div>

          {/* Loading */}

          {loading && (
            <div className="rounded-xl border border-gray-200 bg-white p-10 text-center">
              <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-4 border-blue-100 border-t-blue-600" />
              <p className="text-sm text-gray-500">
                Loading your examination details...
              </p>
            </div>
          )}

          {!loading && (
            <>
              {/* Error */}

              {pageError && (
                <div className="mb-5 whitespace-pre-line rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {pageError}
                </div>
              )}

              {/* Success */}

              {pageSuccess && (
                <div className="mb-5 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
                  {pageSuccess}
                </div>
              )}

              {/* No assignments */}

              {assignments.length === 0 && (
                <div className="rounded-xl border border-gray-200 bg-white p-8 text-center">
                  <div className="mb-3 text-4xl">📚</div>
                  <h2 className="text-lg font-semibold text-gray-900">
                    No Teaching Assignments Found
                  </h2>
                  <p className="mt-2 text-sm text-gray-500">
                    Your administrator has not assigned any classes or
                    subjects to you for the current academic year.
                  </p>
                </div>
              )}

              {assignments.length > 0 && (
                <>
                  {/* Selection panel */}

                  <div className="mb-6 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
                    <h2 className="mb-4 text-base font-bold text-gray-900">
                      Select Examination Details
                    </h2>

                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <div>
                        <label className="mb-2 block text-sm font-semibold text-gray-700">
                          My Class, Section & Subject
                        </label>

                        <select
                          value={selectedAssignmentId}
                          onChange={(event) => {
                            setSelectedAssignmentId(event.target.value);
                            setStudents([]);
                            setExamSubject(null);
                            setPageError("");
                            setPageSuccess("");
                          }}
                          className="w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-sm text-gray-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                        >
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
                          Examination
                        </label>

                        <select
                          value={selectedExamId}
                          onChange={(event) => {
                            setSelectedExamId(event.target.value);
                            setStudents([]);
                            setExamSubject(null);
                            setPageError("");
                            setPageSuccess("");
                          }}
                          disabled={availableExaminations.length === 0}
                          className="w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-sm text-gray-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-gray-100"
                        >
                          {availableExaminations.length === 0 && (
                            <option value="">
                              No examinations available
                            </option>
                          )}

                          {availableExaminations.map((exam) => (
                            <option key={exam.id} value={exam.id}>
                              {exam.name} ({exam.exam_type})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {selectedAssignment && (
                      <div className="mt-4 flex flex-wrap gap-2">
                        <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                          {selectedAssignment.class_name}
                        </span>

                        <span className="rounded-full bg-purple-50 px-3 py-1 text-xs font-semibold text-purple-700">
                          Section {selectedAssignment.section_name}
                        </span>

                        <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-700">
                          {selectedAssignment.subject_name}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Examination information */}

                  {selectedExam && examSubject && (
                    <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                        <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
                          Maximum Marks
                        </p>
                        <p className="mt-2 text-2xl font-bold text-gray-900">
                          {examSubject.maximum_marks}
                        </p>
                      </div>

                      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                        <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
                          Passing Marks
                        </p>
                        <p className="mt-2 text-2xl font-bold text-gray-900">
                          {examSubject.passing_marks}
                        </p>
                      </div>

                      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                        <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
                          Total Students
                        </p>
                        <p className="mt-2 text-2xl font-bold text-gray-900">
                          {students.length}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Published notice */}

                  {isPublished && (
                    <div className="mb-5 rounded-lg border border-yellow-200 bg-yellow-50 px-4 py-3 text-sm text-yellow-800">
                      This examination's results have been published.
                      Marks are read-only.
                    </div>
                  )}

                  {/* Student marks table */}

                  {selectedExamId && (
                    <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
                      <div className="flex flex-col gap-3 border-b border-gray-100 p-5 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <h2 className="text-lg font-bold text-gray-900">
                            Student Marks Entry
                          </h2>
                          <p className="mt-1 text-sm text-gray-500">
                            Saved marks are permanently locked for teachers
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-2 text-xs">
                          <span className="rounded-full bg-green-50 px-3 py-1.5 font-semibold text-green-700">
                            Locked: {savedCount}
                          </span>

                          <span className="rounded-full bg-yellow-50 px-3 py-1.5 font-semibold text-yellow-700">
                            Pending: {pendingCount}
                          </span>
                        </div>
                      </div>

                      {loadingStudents ? (
                        <div className="p-10 text-center">
                          <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-4 border-blue-100 border-t-blue-600" />
                          <p className="text-sm text-gray-500">
                            Loading students and existing marks...
                          </p>
                        </div>
                      ) : students.length === 0 ? (
                        <div className="p-10 text-center">
                          <div className="mb-3 text-4xl">👨‍🎓</div>
                          <h3 className="font-semibold text-gray-900">
                            No Students Found
                          </h3>
                          <p className="mt-2 text-sm text-gray-500">
                            No enrolled students were found for this class
                            and section.
                          </p>
                        </div>
                      ) : (
                        <>
                          <div className="overflow-x-auto">
                            <table className="w-full min-w-[760px] text-left">
                              <thead className="bg-gray-50">
                                <tr>
                                  <th className="px-5 py-4 text-xs font-bold uppercase tracking-wide text-gray-500">
                                    Roll No.
                                  </th>

                                  <th className="px-5 py-4 text-xs font-bold uppercase tracking-wide text-gray-500">
                                    Student Name
                                  </th>

                                  <th className="px-5 py-4 text-xs font-bold uppercase tracking-wide text-gray-500">
                                    Marks Obtained
                                  </th>

                                  <th className="px-5 py-4 text-xs font-bold uppercase tracking-wide text-gray-500">
                                    Remarks
                                  </th>

                                  <th className="px-5 py-4 text-xs font-bold uppercase tracking-wide text-gray-500">
                                    Status
                                  </th>

                                  <th className="px-5 py-4 text-xs font-bold uppercase tracking-wide text-gray-500">
                                    Action
                                  </th>
                                </tr>
                              </thead>

                              <tbody className="divide-y divide-gray-100">
                                {students.map((student) => (
                                  <tr
                                    key={student.student_id}
                                    className="hover:bg-gray-50"
                                  >
                                    <td className="whitespace-nowrap px-5 py-4 text-sm font-medium text-gray-700">
                                      {student.roll_number}
                                    </td>

                                    <td className="whitespace-nowrap px-5 py-4 text-sm font-semibold text-gray-900">
                                      {student.full_name}
                                    </td>

                                    <td className="px-5 py-4">
                                      <input
                                        type="number"
                                        min="0"
                                        max={
                                          examSubject?.maximum_marks || 0
                                        }
                                        step="any"
                                        value={student.marks_obtained}
                                        disabled={
                                          student.saved ||
                                          isPublished ||
                                          saving
                                        }
                                        onChange={(event) =>
                                          updateStudentMark(
                                            student.student_id,
                                            "marks_obtained",
                                            event.target.value
                                          )
                                        }
                                        placeholder="Enter marks"
                                        className="w-32 rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-500"
                                      />
                                    </td>

                                    <td className="px-5 py-4">
                                      <input
                                        type="text"
                                        value={student.remarks}
                                        disabled={
                                          student.saved ||
                                          isPublished ||
                                          saving
                                        }
                                        onChange={(event) =>
                                          updateStudentMark(
                                            student.student_id,
                                            "remarks",
                                            event.target.value
                                          )
                                        }
                                        placeholder="Optional"
                                        className="w-40 rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-500"
                                      />
                                    </td>

                                    <td className="px-5 py-4">
                                      {student.saved ? (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-3 py-1 text-xs font-semibold text-green-700">
                                          🔒 Locked
                                        </span>
                                      ) : student.marks_obtained !== "" ? (
                                        <span className="rounded-full bg-yellow-50 px-3 py-1 text-xs font-semibold text-yellow-700">
                                          Unsaved
                                        </span>
                                      ) : (
                                        <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-600">
                                          Pending
                                        </span>
                                      )}
                                    </td>

                                    <td className="px-5 py-4">
                                      {student.saved ? (
                                        <span className="text-xs font-medium text-gray-400">
                                          Locked
                                        </span>
                                      ) : (
                                        <button
                                          onClick={() =>
                                            handleSaveOne(student)
                                          }
                                          disabled={
                                            isPublished ||
                                            saving ||
                                            student.marks_obtained.trim() === ""
                                          }
                                          className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-gray-300"
                                        >
                                          Save
                                        </button>
                                      )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>

                          {/* Save all */}

                          {!isPublished && pendingCount > 0 && (
                            <div className="flex flex-col gap-3 border-t border-gray-100 bg-gray-50 p-5 sm:flex-row sm:items-center sm:justify-between">
                              <p className="text-xs text-gray-500">
                                Only unsaved students with entered marks
                                will be saved. Saved marks cannot be changed
                                by teachers.
                              </p>

                              <button
                                onClick={handleSaveAll}
                                disabled={saving || enteredCount === savedCount}
                                className="rounded-lg bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-gray-300"
                              >
                                {saving
                                  ? "Saving Marks..."
                                  : "Save All Marks"}
                              </button>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
