
"use client";

import Image from "next/image";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type ResultStatus =
  | "DRAFT"
  | "UNDER_REVIEW"
  | "VERIFIED"
  | "PUBLISHED";

type AcademicYear = {
  id: string;
  name: string;
  is_current: boolean;
};

type ClassRecord = {
  id: string;
  name: string;
  academic_year_id: string | null;
};

type SectionRecord = {
  id: string;
  class_id: string;
  academic_year_id: string | null;
  name: string;
};

type Examination = {
  id: string;
  institution_id: string;
  academic_year_id: string;
  class_id: string | null;
  subject_id: string | null;
  name: string;
  exam_type: string;
  start_date: string;
  end_date: string;
  status: string | null;
  result_status: ResultStatus | null;
  max_marks: number | null;
  passing_marks: number | null;
};

type SubjectRecord = {
  id: string;
  name: string;
  code: string | null;
};

type SubjectSetup = {
  id?: string;
  subject_id: string;
  name: string;
  code: string | null;
  is_compulsory: boolean;
  maximum_marks: number;
  passing_marks: number;
  start_date: string | null;
  end_date: string | null;
  start_time: string | null;
  duration_minutes: number | null;
  status: string | null;
};

type EnrollmentRecord = {
  student_id: string;
  section_id: string | null;
};

type StudentRecord = {
  id: string;
  full_name: string;
  student_code: string;
  admission_no: string | null;
  section_id: string | null;
  section_name: string;
};

type ResultRecord = {
  student_id: string;
  subject_id: string;
  marks_obtained: number;
  maximum_marks: number;
  grade: string | null;
};

const RESULT_STATUSES: ResultStatus[] = [
  "DRAFT",
  "UNDER_REVIEW",
  "VERIFIED",
  "PUBLISHED",
];

function getGrade(percentage: number) {
  if (percentage >= 90) return "A+";
  if (percentage >= 80) return "A";
  if (percentage >= 70) return "B";
  if (percentage >= 60) return "C";
  if (percentage >= 50) return "D";
  if (percentage >= 35) return "E";
  return "F";
}

function getStatusClasses(status: string) {
  switch (status) {
    case "PUBLISHED":
      return "bg-green-100 text-green-800";
    case "VERIFIED":
      return "bg-blue-100 text-blue-800";
    case "UNDER_REVIEW":
      return "bg-amber-100 text-amber-800";
    default:
      return "bg-gray-100 text-gray-700";
  }
}

function getMarkKey(studentId: string, subjectId: string) {
  return `${studentId}:${subjectId}`;
}

function isStandardExamination(name: string) {
  const normalized = name.trim().toLowerCase();

  return (
    normalized === "unit test 1" ||
    normalized === "unit test 2" ||
    normalized === "unit test 3" ||
    normalized === "unit test 4" ||
    normalized === "mid-term" ||
    normalized === "end-term"
  );
}

function formatDate(value: string | null) {
  if (!value) return "Not scheduled";

  const date = new Date(`${value}T00:00:00`);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatTime(value: string | null) {
  if (!value) return "Not set";

  const parts = value.split(":");
  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);

  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) {
    return value;
  }

  const date = new Date();
  date.setHours(hours, minutes, 0, 0);

  return date.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

export default function ResultsManagementPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [institutionId, setInstitutionId] = useState("");
  const [userId, setUserId] = useState("");

  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [sections, setSections] = useState<SectionRecord[]>([]);
  const [examinations, setExaminations] = useState<Examination[]>([]);

  const [selectedYearId, setSelectedYearId] = useState("");
  const [selectedClassId, setSelectedClassId] = useState("");
  const [selectedSectionId, setSelectedSectionId] = useState("");
  const [selectedExamId, setSelectedExamId] = useState("");

  const [subjects, setSubjects] = useState<SubjectSetup[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [marks, setMarks] = useState<Record<string, string>>({});
  const [activeSubjectId, setActiveSubjectId] = useState("");

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const selectedExam = useMemo(
    () => examinations.find((exam) => exam.id === selectedExamId) || null,
    [examinations, selectedExamId]
  );

  const isStandardExam = selectedExam
    ? isStandardExamination(selectedExam.name) &&
      selectedExam.subject_id === null
    : false;

  const filteredClasses = useMemo(
    () =>
      classes.filter(
        (item) =>
          !item.academic_year_id ||
          item.academic_year_id === selectedYearId
      ),
    [classes, selectedYearId]
  );

  const filteredSections = useMemo(
    () =>
      sections.filter(
        (item) =>
          item.class_id === selectedClassId &&
          (!item.academic_year_id ||
            item.academic_year_id === selectedYearId)
      ),
    [sections, selectedClassId, selectedYearId]
  );

  const filteredExaminations = useMemo(
    () =>
      examinations.filter(
        (exam) =>
          exam.academic_year_id === selectedYearId &&
          exam.class_id === selectedClassId
      ),
    [examinations, selectedYearId, selectedClassId]
  );

  const visibleStudents = useMemo(
    () =>
      selectedSectionId
        ? students.filter(
            (student) => student.section_id === selectedSectionId
          )
        : students,
    [students, selectedSectionId]
  );

  const activeSubject = useMemo(
    () =>
      subjects.find(
        (subject) => subject.subject_id === activeSubjectId
      ) || null,
    [subjects, activeSubjectId]
  );

  const currentStatus = selectedExam?.result_status || "DRAFT";

  // Admins can edit until the examination is published.
  const isEditable = Boolean(
    selectedExam && currentStatus !== "PUBLISHED"
  );

  const loadExaminations = useCallback(
    async (currentInstitutionId: string) => {
      const [
        yearsResponse,
        classesResponse,
        sectionsResponse,
        examsResponse,
      ] = await Promise.all([
        supabase
          .from("academic_years")
          .select("id, name, is_current")
          .eq("institution_id", currentInstitutionId)
          .order("start_date", { ascending: false }),

        supabase
          .from("classes")
          .select("id, name, academic_year_id")
          .eq("institution_id", currentInstitutionId)
          .order("display_order", { ascending: true }),

        supabase
          .from("sections")
          .select("id, class_id, academic_year_id, name")
          .eq("institution_id", currentInstitutionId)
          .order("name", { ascending: true }),

        supabase
          .from("examinations")
          .select(
            "id, institution_id, academic_year_id, class_id, subject_id, name, exam_type, start_date, end_date, status, result_status, max_marks, passing_marks"
          )
          .eq("institution_id", currentInstitutionId)
          .order("start_date", { ascending: false }),
      ]);

      if (yearsResponse.error) throw yearsResponse.error;
      if (classesResponse.error) throw classesResponse.error;
      if (sectionsResponse.error) throw sectionsResponse.error;
      if (examsResponse.error) throw examsResponse.error;

      const years = (yearsResponse.data || []) as AcademicYear[];

      setAcademicYears(years);
      setClasses((classesResponse.data || []) as ClassRecord[]);
      setSections((sectionsResponse.data || []) as SectionRecord[]);
      setExaminations((examsResponse.data || []) as Examination[]);

      const currentYear = years.find((year) => year.is_current);

      if (currentYear) {
        setSelectedYearId(currentYear.id);
      } else if (years.length > 0) {
        setSelectedYearId(years[0].id);
      }
    },
    []
  );

  const loadExamDetails = useCallback(async (exam: Examination) => {
    setDetailsLoading(true);
    setError("");
    setSuccess("");

    try {
      if (!exam.class_id) {
        setSubjects([]);
        setStudents([]);
        setMarks({});
        setActiveSubjectId("");

        throw new Error(
          "This examination has no class assigned. Please assign a class first."
        );
      }

      const [
        classSubjectsResponse,
        enrollmentsResponse,
        setupResponse,
        resultsResponse,
      ] = await Promise.all([
        supabase
          .from("class_subjects")
          .select("subject_id, is_compulsory")
          .eq("institution_id", exam.institution_id)
          .eq("academic_year_id", exam.academic_year_id)
          .eq("class_id", exam.class_id),

        supabase
          .from("enrollments")
          .select("student_id, section_id")
          .eq("institution_id", exam.institution_id)
          .eq("academic_year_id", exam.academic_year_id)
          .eq("class_id", exam.class_id)
          .or("status.eq.ACTIVE,status.is.null"),

        supabase
          .from("examination_subjects")
          .select(
            "id, subject_id, maximum_marks, passing_marks, start_date, end_date, start_time, duration_minutes, status"
          )
          .eq("institution_id", exam.institution_id)
          .eq("examination_id", exam.id),

        supabase
          .from("exam_results")
          .select(
            "student_id, subject_id, marks_obtained, maximum_marks, grade"
          )
          .eq("institution_id", exam.institution_id)
          .eq("examination_id", exam.id),
      ]);

      if (classSubjectsResponse.error) throw classSubjectsResponse.error;
      if (enrollmentsResponse.error) throw enrollmentsResponse.error;
      if (setupResponse.error) throw setupResponse.error;
      if (resultsResponse.error) throw resultsResponse.error;

      const classSubjectRows = classSubjectsResponse.data || [];

      const enrollmentRows =
        (enrollmentsResponse.data || []) as EnrollmentRecord[];

      const setupRows = setupResponse.data || [];

      const subjectIds = exam.subject_id
        ? [exam.subject_id]
        : [
            ...new Set(
              classSubjectRows.map((row) => row.subject_id)
            ),
          ];

      const studentIds = [
        ...new Set(enrollmentRows.map((row) => row.student_id)),
      ];

      const sectionIds = [
        ...new Set(
          enrollmentRows
            .map((row) => row.section_id)
            .filter((id): id is string => Boolean(id))
        ),
      ];

      let subjectRows: SubjectRecord[] = [];

      let studentRows: {
        id: string;
        full_name: string;
        student_code: string;
        admission_no: string | null;
      }[] = [];

      if (subjectIds.length > 0) {
        const response = await supabase
          .from("subjects")
          .select("id, name, code")
          .eq("institution_id", exam.institution_id)
          .in("id", subjectIds);

        if (response.error) throw response.error;

        subjectRows = (response.data || []) as SubjectRecord[];
      }

      if (studentIds.length > 0) {
        const response = await supabase
          .from("students")
          .select("id, full_name, student_code, admission_no")
          .eq("institution_id", exam.institution_id)
          .in("id", studentIds)
          .eq("is_active", true)
          .order("full_name", { ascending: true });

        if (response.error) throw response.error;

        studentRows = response.data || [];
      }

      let sectionRows: SectionRecord[] = [];

      if (sectionIds.length > 0) {
        const response = await supabase
          .from("sections")
          .select("id, class_id, academic_year_id, name")
          .eq("institution_id", exam.institution_id)
          .in("id", sectionIds);

        if (response.error) throw response.error;

        sectionRows = (response.data || []) as SectionRecord[];
      }

      const newSubjects: SubjectSetup[] = subjectRows.map((subject) => {
        const classSubject = classSubjectRows.find(
          (row) => row.subject_id === subject.id
        );

        const existingSetup = setupRows.find(
          (row) => row.subject_id === subject.id
        );

        return {
          id: existingSetup?.id,
          subject_id: subject.id,
          name: subject.name,
          code: subject.code,
          is_compulsory: exam.subject_id
            ? true
            : Boolean(classSubject?.is_compulsory),
          maximum_marks: Number(
            existingSetup?.maximum_marks ?? exam.max_marks ?? 100
          ),
          passing_marks: Number(
            existingSetup?.passing_marks ?? exam.passing_marks ?? 35
          ),
          start_date: existingSetup?.start_date ?? null,
          end_date: existingSetup?.end_date ?? null,
          start_time: existingSetup?.start_time ?? null,
          duration_minutes: existingSetup?.duration_minutes ?? null,
          status: existingSetup?.status ?? null,
        };
      });

      const sectionMap = new Map(
        sectionRows.map((section) => [section.id, section.name])
      );

      const enrollmentSectionMap = new Map(
        enrollmentRows.map((enrollment) => [
          enrollment.student_id,
          enrollment.section_id,
        ])
      );

      const newStudents: StudentRecord[] = studentRows.map((student) => {
        const sectionId =
          enrollmentSectionMap.get(student.id) || null;

        return {
          ...student,
          section_id: sectionId,
          section_name: sectionId
            ? sectionMap.get(sectionId) || "Section not found"
            : "No section assigned",
        };
      });

      const newMarks: Record<string, string> = {};

      (resultsResponse.data || []).forEach((result: ResultRecord) => {
        newMarks[getMarkKey(result.student_id, result.subject_id)] =
          String(result.marks_obtained);
      });

      setSubjects(newSubjects);
      setStudents(newStudents);
      setMarks(newMarks);

      setActiveSubjectId((current) => {
        if (
          current &&
          newSubjects.some(
            (subject) => subject.subject_id === current
          )
        ) {
          return current;
        }

        return newSubjects[0]?.subject_id || "";
      });

      if (newSubjects.length === 0) {
        setError(
          "No subjects were found for this examination. Please check the class subject setup."
        );
      } else if (newStudents.length === 0) {
        setError(
          "No active students were found for this class and academic year."
        );
      }
    } catch (err: unknown) {
      console.error("Results loading error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to load examination details."
      );
    } finally {
      setDetailsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function initialize() {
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

        if (cancelled) return;

        setUserId(user.id);

        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("must_change_password")
          .eq("id", user.id)
          .maybeSingle();

        if (profileError) throw profileError;

        if (profile?.must_change_password) {
          router.replace("/admin");
          return;
        }

        const { data: memberships, error: membershipError } =
          await supabase
            .from("institution_memberships")
            .select("institution_id, role")
            .eq("user_id", user.id)
            .eq("role", "institution_admin")
            .limit(2);

        if (membershipError) throw membershipError;

        if (!memberships || memberships.length !== 1) {
          setError(
            "Your account must have exactly one Institution Administrator membership to access this page."
          );
          return;
        }

        const currentInstitutionId = memberships[0].institution_id;

        if (cancelled) return;

        setInstitutionId(currentInstitutionId);

        await loadExaminations(currentInstitutionId);
      } catch (err: unknown) {
        console.error("Results page initialization error:", err);

        setError(
          err instanceof Error
            ? err.message
            : "Unable to initialize Results Management."
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    initialize();

    return () => {
      cancelled = true;
    };
  }, [router, loadExaminations]);

  useEffect(() => {
    if (!selectedExamId) {
      setSubjects([]);
      setStudents([]);
      setMarks({});
      setActiveSubjectId("");
      return;
    }

    const exam = examinations.find(
      (item) => item.id === selectedExamId
    );

    if (exam) {
      loadExamDetails(exam);
    }
  }, [selectedExamId, examinations, loadExamDetails]);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    router.replace("/login");
  };

  const handleYearChange = (yearId: string) => {
    setSelectedYearId(yearId);
    setSelectedClassId("");
    setSelectedSectionId("");
    setSelectedExamId("");
    setError("");
    setSuccess("");
  };

  const handleClassChange = (classId: string) => {
    setSelectedClassId(classId);
    setSelectedSectionId("");
    setSelectedExamId("");
    setError("");
    setSuccess("");
  };

  const handleSectionChange = (sectionId: string) => {
    setSelectedSectionId(sectionId);
    setError("");
    setSuccess("");
  };

  const handleExamChange = (examId: string) => {
    setSelectedExamId(examId);
    setError("");
    setSuccess("");
  };

  const updateMark = (
    studentId: string,
    subjectId: string,
    value: string
  ) => {
    if (!isEditable || !/^\d*\.?\d*$/.test(value)) return;

    setMarks((current) => ({
      ...current,
      [getMarkKey(studentId, subjectId)]: value,
    }));
  };

  const updateSubjectSetup = (
    subjectId: string,
    field: "maximum_marks" | "passing_marks",
    value: string
  ) => {
    if (!isEditable) return;

    const numericValue = value === "" ? 0 : Number(value);

    setSubjects((current) =>
      current.map((subject) =>
        subject.subject_id === subjectId
          ? { ...subject, [field]: numericValue }
          : subject
      )
    );
  };

  const saveSubjectSetup = async () => {
    if (!selectedExam || !isEditable) return;

    if (isStandardExam) {
      setError(
        "The marks settings for the six standard examinations are fixed and cannot be changed here."
      );
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      if (subjects.length === 0) {
        throw new Error("There are no subjects to configure.");
      }

      for (const subject of subjects) {
        if (
          !Number.isFinite(subject.maximum_marks) ||
          subject.maximum_marks <= 0
        ) {
          throw new Error(
            `Enter valid maximum marks for ${subject.name}.`
          );
        }

        if (
          !Number.isFinite(subject.passing_marks) ||
          subject.passing_marks < 0 ||
          subject.passing_marks > subject.maximum_marks
        ) {
          throw new Error(
            `Passing marks for ${subject.name} must be between 0 and maximum marks.`
          );
        }
      }

      const rows = subjects.map((subject) => ({
        institution_id: institutionId,
        examination_id: selectedExam.id,
        subject_id: subject.subject_id,
        maximum_marks: subject.maximum_marks,
        passing_marks: subject.passing_marks,
      }));

      const { error: saveError } = await supabase
        .from("examination_subjects")
        .upsert(rows, {
          onConflict: "examination_id,subject_id",
        });

      if (saveError) throw saveError;

      await loadExamDetails(selectedExam);
      setSuccess("Subject marks configuration saved successfully.");
    } catch (err: unknown) {
      console.error("Subject setup error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to save subject configuration."
      );
    } finally {
      setSaving(false);
    }
  };

  const saveAllMarks = async (): Promise<boolean> => {
    if (!selectedExam || !isEditable) {
      setError("Published results cannot be edited.");
      return false;
    }

    if (subjects.length === 0 || students.length === 0) {
      setError("Subjects and students must be available before saving.");
      return false;
    }

    for (const subject of subjects) {
      if (
        !Number.isFinite(subject.maximum_marks) ||
        subject.maximum_marks <= 0
      ) {
        setError(`Invalid maximum marks for ${subject.name}.`);
        return false;
      }

      if (
        !Number.isFinite(subject.passing_marks) ||
        subject.passing_marks < 0 ||
        subject.passing_marks > subject.maximum_marks
      ) {
        setError(`Invalid passing marks for ${subject.name}.`);
        return false;
      }
    }

    const rows = [];

    // Always save every student in the class, not only the visible section.
    for (const student of students) {
      for (const subject of subjects) {
        const rawValue =
          marks[getMarkKey(student.id, subject.subject_id)];

        if (rawValue === undefined || rawValue.trim() === "") {
          continue;
        }

        const value = Number(rawValue);

        if (
          !Number.isFinite(value) ||
          value < 0 ||
          value > subject.maximum_marks
        ) {
          setError(
            `Invalid marks for ${student.full_name} in ${subject.name}. Enter a value between 0 and ${subject.maximum_marks}.`
          );
          return false;
        }

        rows.push({
          institution_id: institutionId,
          examination_id: selectedExam.id,
          student_id: student.id,
          subject_id: subject.subject_id,
          marks_obtained: value,
          maximum_marks: subject.maximum_marks,
          academic_year_id: selectedExam.academic_year_id,
          class_id: selectedExam.class_id,
          grade: getGrade(
            (value / subject.maximum_marks) * 100
          ),
          entered_by: userId,
        });
      }
    }

    if (rows.length === 0) {
      setError("Enter at least one student's marks before saving.");
      return false;
    }

    const { error: saveError } = await supabase
      .from("exam_results")
      .upsert(rows, {
        onConflict: "examination_id,student_id,subject_id",
      });

    if (saveError) {
      console.error("Marks save error:", saveError);
      setError(saveError.message);
      return false;
    }

    return true;
  };

  const handleSaveMarks = async () => {
    if (!selectedExam || !isEditable) return;

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const saved = await saveAllMarks();

      if (!saved) return;

      await loadExamDetails(selectedExam);
      setSuccess("Student marks saved successfully.");
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to save student marks."
      );
    } finally {
      setSaving(false);
    }
  };

  const completion = useMemo(() => {
    const total = students.length * subjects.length;
    let completed = 0;

    students.forEach((student) => {
      subjects.forEach((subject) => {
        const value = marks[getMarkKey(student.id, subject.subject_id)];

        if (value !== undefined && value.trim() !== "") {
          completed++;
        }
      });
    });

    return {
      completed,
      total,
      percentage: total > 0 ? (completed / total) * 100 : 0,
    };
  }, [students, subjects, marks]);

  const subjectSummary = useMemo(
    () =>
      subjects.map((subject) => {
        let entered = 0;
        let passed = 0;
        let failed = 0;

        students.forEach((student) => {
          const raw = marks[getMarkKey(student.id, subject.subject_id)];

          if (raw === undefined || raw.trim() === "") return;

          entered++;

          if (Number(raw) >= subject.passing_marks) {
            passed++;
          } else {
            failed++;
          }
        });

        const total = students.length;

        const subjectStatus =
          currentStatus === "PUBLISHED"
            ? "PUBLISHED"
            : entered === 0
              ? "NOT_STARTED"
              : entered === total && total > 0
                ? "COMPLETED"
                : "IN_PROGRESS";

        return {
          ...subject,
          entered,
          passed,
          failed,
          total,
          subjectStatus,
        };
      }),
    [subjects, students, marks, currentStatus]
  );

  const getSubjectTabClasses = (subjectStatus: string, isActive: boolean) => {
    const base =
      "rounded-lg border px-4 py-2.5 text-sm font-semibold transition";

    if (subjectStatus === "PUBLISHED") {
      return `${base} ${
        isActive
          ? "border-red-700 bg-red-600 text-white"
          : "border-red-200 bg-red-50 text-red-800 hover:bg-red-100"
      }`;
    }

    if (subjectStatus === "COMPLETED") {
      return `${base} ${
        isActive
          ? "border-green-700 bg-green-600 text-white"
          : "border-green-200 bg-green-50 text-green-800 hover:bg-green-100"
      }`;
    }

    if (subjectStatus === "IN_PROGRESS") {
      return `${base} ${
        isActive
          ? "border-amber-700 bg-amber-500 text-white"
          : "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
      }`;
    }

    return `${base} ${
      isActive
        ? "border-blue-700 bg-blue-600 text-white"
        : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
    }`;
  };

  const studentSummaries = useMemo(
    () =>
      visibleStudents.map((student) => {
        let totalMarks = 0;
        let maximumMarks = 0;
        let completedSubjects = 0;
        let failedSubjects = 0;

        subjects.forEach((subject) => {
          maximumMarks += subject.maximum_marks;

          const raw = marks[getMarkKey(student.id, subject.subject_id)];

          if (raw === undefined || raw.trim() === "") return;

          const value = Number(raw);

          completedSubjects++;
          totalMarks += value;

          if (value < subject.passing_marks) {
            failedSubjects++;
          }
        });

        const percentage =
          maximumMarks > 0
            ? (totalMarks / maximumMarks) * 100
            : 0;

        return {
          student,
          totalMarks,
          maximumMarks,
          completedSubjects,
          percentage,
          grade:
            completedSubjects > 0 ? getGrade(percentage) : "-",
          result:
            completedSubjects !== subjects.length
              ? "Incomplete"
              : failedSubjects > 0
                ? "Fail"
                : "Pass",
        };
      }),
    [visibleStudents, subjects, marks]
  );

  const handleWorkflow = async (
    action: "submit" | "verify" | "publish"
  ) => {
    if (!selectedExam) return;

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const currentStatus = selectedExam.result_status || "DRAFT";

      if (action === "submit") {
        if (currentStatus !== "DRAFT") {
          throw new Error("Only Draft results can be submitted.");
        }

        if (
          completion.total === 0 ||
          completion.completed !== completion.total
        ) {
          throw new Error(
            `All marks for the entire class must be entered before submission. Currently ${completion.completed} of ${completion.total} marks are entered.`
          );
        }

        const saved = await saveAllMarks();

        if (!saved) return;

        const { error: updateError } = await supabase
          .from("examinations")
          .update({ result_status: "UNDER_REVIEW" })
          .eq("id", selectedExam.id)
          .eq("institution_id", institutionId);

        if (updateError) throw updateError;

        setSuccess("Results submitted for review.");
      }

      if (action === "verify") {
        if (currentStatus !== "UNDER_REVIEW") {
          throw new Error(
            "Only results under review can be verified."
          );
        }

        const { error: updateError } = await supabase
          .from("examinations")
          .update({
            result_status: "VERIFIED",
            results_verified_by: userId,
            results_verified_at: new Date().toISOString(),
          })
          .eq("id", selectedExam.id)
          .eq("institution_id", institutionId);

        if (updateError) throw updateError;

        setSuccess("Results verified successfully.");
      }

      if (action === "publish") {
        if (currentStatus !== "VERIFIED") {
          throw new Error(
            "Only verified results can be published."
          );
        }

        const { error: updateError } = await supabase
          .from("examinations")
          .update({
            result_status: "PUBLISHED",
            results_published_by: userId,
            results_published_at: new Date().toISOString(),
          })
          .eq("id", selectedExam.id)
          .eq("institution_id", institutionId);

        if (updateError) throw updateError;

        setSuccess(
          "Results published successfully. Parents and students can now view the published results, subject to their access permissions."
        );
      }

      await loadExaminations(institutionId);
    } catch (err: unknown) {
      console.error("Result workflow error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to update result status."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="min-h-screen bg-gray-50">
      <header className="flex items-center justify-between border-b bg-white px-5 py-4 shadow-sm md:px-8">
        <Image
          src="/edify-logo.png"
          alt="Edify"
          width={150}
          height={55}
          priority
          className="h-auto w-[125px] object-contain"
        />

        <button
          type="button"
          onClick={handleSignOut}
          className="rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-600 transition hover:bg-red-50 sm:px-4"
        >
          Sign Out
        </button>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-7 md:px-8">
        <button
          type="button"
          onClick={() => router.push("/admin")}
          className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-blue-600 transition hover:text-blue-800"
        >
          <span aria-hidden="true">←</span>
          Back to Dashboard
        </button>

        <div className="mb-7">
          <p className="text-sm font-medium text-gray-500">
            Administration
          </p>
          <h1 className="mt-1 text-2xl font-bold text-gray-900 md:text-3xl">
            Results Management
          </h1>
          <p className="mt-2 text-sm text-gray-600">
            Select the academic year, class, section and examination to
            manage student results.
          </p>
        </div>

        {error && (
          <div className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {success && (
          <div className="mb-5 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
            {success}
          </div>
        )}

        {loading ? (
          <div className="rounded-xl border bg-white p-10 text-center text-gray-500">
            Loading Results Management...
          </div>
        ) : (
          <>
            <section className="mb-6 rounded-xl border bg-white p-5 shadow-sm md:p-6">
              <div className="mb-5">
                <h2 className="text-lg font-semibold text-gray-900">
                  Select Examination Details
                </h2>
                <p className="mt-1 text-sm text-gray-500">
                  Select each item separately. The next dropdown will
                  show options based on your previous selection.
                </p>
              </div>

              <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
                <div>
                  <label
                    htmlFor="academicYear"
                    className="mb-2 block text-sm font-semibold text-gray-700"
                  >
                    1. Academic Year
                  </label>
                  <select
                    id="academicYear"
                    value={selectedYearId}
                    onChange={(event) =>
                      handleYearChange(event.target.value)
                    }
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  >
                    <option value="">Select Academic Year</option>
                    {academicYears.map((year) => (
                      <option key={year.id} value={year.id}>
                        {year.name}
                        {year.is_current ? " (Current)" : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="classSelect"
                    className="mb-2 block text-sm font-semibold text-gray-700"
                  >
                    2. Class
                  </label>
                  <select
                    id="classSelect"
                    value={selectedClassId}
                    onChange={(event) =>
                      handleClassChange(event.target.value)
                    }
                    disabled={!selectedYearId}
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-gray-100"
                  >
                    <option value="">Select Class</option>
                    {filteredClasses.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="sectionSelect"
                    className="mb-2 block text-sm font-semibold text-gray-700"
                  >
                    3. Section
                  </label>
                  <select
                    id="sectionSelect"
                    value={selectedSectionId}
                    onChange={(event) =>
                      handleSectionChange(event.target.value)
                    }
                    disabled={!selectedClassId}
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-gray-100"
                  >
                    <option value="">All Sections</option>
                    {filteredSections.map((section) => (
                      <option key={section.id} value={section.id}>
                        Section {section.name}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-xs text-gray-500">
                    Choose All Sections to view the entire class.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="examSelect"
                    className="mb-2 block text-sm font-semibold text-gray-700"
                  >
                    4. Examination
                  </label>
                  <select
                    id="examSelect"
                    value={selectedExamId}
                    onChange={(event) =>
                      handleExamChange(event.target.value)
                    }
                    disabled={!selectedClassId}
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-gray-100"
                  >
                    <option value="">Select Examination</option>
                    {filteredExaminations.map((exam) => (
                      <option key={exam.id} value={exam.id}>
                        {exam.name} — {exam.exam_type.replace("_", " ")}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {selectedExam && (
                <div className="mt-5 rounded-lg border border-blue-100 bg-blue-50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium uppercase text-blue-600">
                        Selected examination
                      </p>
                      <h3 className="mt-1 text-lg font-bold text-blue-950">
                        {selectedExam.name}
                      </h3>
                      <p className="mt-1 text-xs text-blue-700">
                        {isStandardExam
                          ? "Standard class-wide examination"
                          : selectedExam.subject_id
                            ? "Additional subject-specific assessment"
                            : "Additional class-wide assessment"}
                      </p>
                    </div>

                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${getStatusClasses(
                        currentStatus
                      )}`}
                    >
                      {currentStatus.replace("_", " ")}
                    </span>
                  </div>

                  <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <p className="text-blue-600">Academic Year</p>
                      <p className="font-semibold text-blue-950">
                        {academicYears.find(
                          (year) => year.id === selectedYearId
                        )?.name || "-"}
                      </p>
                    </div>
                    <div>
                      <p className="text-blue-600">Class</p>
                      <p className="font-semibold text-blue-950">
                        {classes.find(
                          (item) => item.id === selectedClassId
                        )?.name || "-"}
                      </p>
                    </div>
                    <div>
                      <p className="text-blue-600">Section filter</p>
                      <p className="font-semibold text-blue-950">
                        {selectedSectionId
                          ? `Section ${
                              filteredSections.find(
                                (item) => item.id === selectedSectionId
                              )?.name || ""
                            }`
                          : "All Sections"}
                      </p>
                    </div>
                    <div>
                      <p className="text-blue-600">
                        Examination date range
                      </p>
                      <p className="font-semibold text-blue-950">
                        {formatDate(selectedExam.start_date)} –{" "}
                        {formatDate(selectedExam.end_date)}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </section>

            {!selectedExam && (
              <div className="rounded-xl border bg-white px-5 py-12 text-center shadow-sm">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-blue-50 text-blue-600">
                  <span className="text-2xl font-bold">4</span>
                </div>
                <h2 className="mt-4 text-lg font-semibold text-gray-800">
                  Select all four examination details
                </h2>
                <p className="mt-2 text-sm text-gray-500">
                  First select the academic year, then class, section and
                  examination. Your students and subjects will appear here.
                </p>
                {selectedClassId &&
                  filteredExaminations.length === 0 && (
                    <p className="mt-4 text-sm text-amber-700">
                      No examinations are available for this class and
                      academic year.
                    </p>
                  )}
              </div>
            )}

            {selectedExam && (
              <>
                {detailsLoading ? (
                  <div className="rounded-xl border bg-white p-10 text-center text-gray-500">
                    Loading subjects and students...
                  </div>
                ) : (
                  <>
                    <section className="mb-6 rounded-xl border bg-white p-5 shadow-sm">
                      <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                        <div>
                          <h2 className="text-lg font-semibold text-gray-900">
                            Subject Configuration & Examination Schedule
                          </h2>
                          <p className="mt-1 text-sm text-gray-500">
                            Review each subject's maximum marks, passing
                            marks and examination timetable.
                          </p>
                        </div>

                        {!isStandardExam &&
                          isEditable &&
                          subjects.length > 0 && (
                            <button
                              type="button"
                              onClick={saveSubjectSetup}
                              disabled={saving}
                              className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                            >
                              {saving
                                ? "Saving..."
                                : "Save Subject Setup"}
                            </button>
                          )}
                      </div>

                      {isStandardExam && (
                        <div className="mb-4 rounded-lg border border-blue-100 bg-blue-50 p-3 text-sm text-blue-800">
                          Standard examination marks are fixed:
                          Unit Tests 25/9, Mid-Term 50/18 and End-Term
                          100/35. These values cannot be changed from
                          Results Management.
                        </div>
                      )}

                      {!isStandardExam && (
                        <div className="mb-4 rounded-lg border border-amber-100 bg-amber-50 p-3 text-sm text-amber-800">
                          This is an additional assessment. Its marks
                          settings are maintained separately from the six
                          standard examinations.
                        </div>
                      )}

                      {subjects.length === 0 ? (
                        <p className="rounded-lg bg-amber-50 p-4 text-sm text-amber-800">
                          No subjects are assigned to this examination.
                        </p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full min-w-[950px] text-left text-sm">
                            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                              <tr>
                                <th className="px-4 py-3">Subject</th>
                                <th className="px-4 py-3">Type</th>
                                <th className="px-4 py-3">Maximum</th>
                                <th className="px-4 py-3">Passing</th>
                                <th className="px-4 py-3">Exam Date</th>
                                <th className="px-4 py-3">Time</th>
                                <th className="px-4 py-3">Duration</th>
                                <th className="px-4 py-3">
                                  Schedule Status
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y">
                              {subjects.map((subject) => (
                                <tr key={subject.subject_id}>
                                  <td className="px-4 py-3 font-medium text-gray-800">
                                    {subject.name}
                                    {subject.code && (
                                      <span className="ml-2 text-xs text-gray-400">
                                        ({subject.code})
                                      </span>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 text-gray-600">
                                    {subject.is_compulsory
                                      ? "Compulsory"
                                      : "Optional"}
                                  </td>
                                  <td className="px-4 py-3">
                                    {!isStandardExam && isEditable ? (
                                      <input
                                        type="number"
                                        min="1"
                                        step="0.01"
                                        disabled={saving}
                                        value={subject.maximum_marks}
                                        onChange={(event) =>
                                          updateSubjectSetup(
                                            subject.subject_id,
                                            "maximum_marks",
                                            event.target.value
                                          )
                                        }
                                        className="w-24 rounded-lg border px-3 py-2 outline-none focus:border-blue-500 disabled:bg-gray-100"
                                      />
                                    ) : (
                                      <span className="font-semibold">
                                        {subject.maximum_marks}
                                      </span>
                                    )}
                                  </td>
                                  <td className="px-4 py-3">
                                    {!isStandardExam && isEditable ? (
                                      <input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        disabled={saving}
                                        value={subject.passing_marks}
                                        onChange={(event) =>
                                          updateSubjectSetup(
                                            subject.subject_id,
                                            "passing_marks",
                                            event.target.value
                                          )
                                        }
                                        className="w-24 rounded-lg border px-3 py-2 outline-none focus:border-blue-500 disabled:bg-gray-100"
                                      />
                                    ) : (
                                      <span className="font-semibold">
                                        {subject.passing_marks}
                                      </span>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 text-gray-700">
                                    {formatDate(subject.start_date)}
                                    {subject.end_date &&
                                      subject.end_date !==
                                        subject.start_date && (
                                        <span className="block text-xs text-gray-500">
                                          to {formatDate(subject.end_date)}
                                        </span>
                                      )}
                                  </td>
                                  <td className="px-4 py-3 text-gray-700">
                                    {formatTime(subject.start_time)}
                                  </td>
                                  <td className="px-4 py-3 text-gray-700">
                                    {subject.duration_minutes
                                      ? `${subject.duration_minutes} minutes`
                                      : "Not set"}
                                  </td>
                                  <td className="px-4 py-3">
                                    <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-700">
                                      {subject.status || "Not set"}
                                    </span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </section>

                    <section className="mb-6 rounded-xl border bg-white p-5 shadow-sm">
                      <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                        <div>
                          <h2 className="text-lg font-semibold text-gray-900">
                            Student Marks Entry
                          </h2>
                          <p className="mt-1 text-sm text-gray-500">
                            Enter and review marks subject by subject.
                            Subject colours show class-wide completion.
                          </p>
                        </div>

                        {isEditable && (
                          <button
                            type="button"
                            onClick={handleSaveMarks}
                            disabled={saving || subjects.length === 0}
                            className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                          >
                            {saving ? "Saving..." : "Save All Marks"}
                          </button>
                        )}
                      </div>

                      <div className="mb-4 rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
                        <strong>Currently showing:</strong>{" "}
                        {selectedSectionId
                          ? `Section ${
                              filteredSections.find(
                                (item) => item.id === selectedSectionId
                              )?.name || ""
                            }`
                          : "All Sections"}
                        <span className="ml-2 text-gray-500">
                          ({visibleStudents.length} students)
                        </span>
                      </div>

                      <div className="mb-4 flex flex-wrap items-center gap-3 text-xs text-gray-600">
                        <span className="font-semibold">
                          Subject status:
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-3 w-3 rounded border border-gray-300 bg-white" />
                          Not started
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-3 w-3 rounded bg-amber-400" />
                          In progress
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-3 w-3 rounded bg-green-500" />
                          Completed
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-3 w-3 rounded bg-red-500" />
                          Published
                        </span>
                      </div>

                      {subjects.length > 0 && (
                        <div className="mb-5 flex flex-wrap gap-2">
                          {subjectSummary.map((subject) => {
                            const isActive =
                              activeSubjectId === subject.subject_id;

                            return (
                              <button
                                key={subject.subject_id}
                                type="button"
                                onClick={() =>
                                  setActiveSubjectId(subject.subject_id)
                                }
                                className={getSubjectTabClasses(
                                  subject.subjectStatus,
                                  isActive
                                )}
                              >
                                <span>{subject.name}</span>
                                <span className="ml-2 text-xs opacity-80">
                                  {subject.entered}/{subject.total}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {activeSubject && (
                        <>
                          <div className="mb-4 flex flex-wrap gap-4 rounded-lg bg-blue-50 p-4 text-sm">
                            <div>
                              <span className="text-blue-700">
                                Subject:{" "}
                              </span>
                              <strong className="text-blue-950">
                                {activeSubject.name}
                              </strong>
                            </div>
                            <div>
                              <span className="text-blue-700">
                                Maximum:{" "}
                              </span>
                              <strong className="text-blue-950">
                                {activeSubject.maximum_marks}
                              </strong>
                            </div>
                            <div>
                              <span className="text-blue-700">
                                Passing:{" "}
                              </span>
                              <strong className="text-blue-950">
                                {activeSubject.passing_marks}
                              </strong>
                            </div>
                          </div>

                          {visibleStudents.length === 0 ? (
                            <p className="rounded-lg bg-amber-50 p-4 text-sm text-amber-800">
                              No active students were found in this
                              section for the selected academic year.
                            </p>
                          ) : (
                            <div className="overflow-x-auto">
                              <table className="w-full min-w-[750px] text-left text-sm">
                                <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                                  <tr>
                                    <th className="px-4 py-3">No.</th>
                                    <th className="px-4 py-3">
                                      Student Name
                                    </th>
                                    <th className="px-4 py-3">Student ID</th>
                                    <th className="px-4 py-3">Section</th>
                                    <th className="px-4 py-3">Marks</th>
                                    <th className="px-4 py-3">Grade</th>
                                    <th className="px-4 py-3">Result</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y">
                                  {visibleStudents.map((student, index) => {
                                    const rawValue =
                                      marks[
                                        getMarkKey(
                                          student.id,
                                          activeSubject.subject_id
                                        )
                                      ] ?? "";

                                    const value =
                                      rawValue.trim() === ""
                                        ? null
                                        : Number(rawValue);

                                    const validValue =
                                      value !== null &&
                                      Number.isFinite(value) &&
                                      value >= 0 &&
                                      value <= activeSubject.maximum_marks;

                                    const grade =
                                      validValue && value !== null
                                        ? getGrade(
                                            (value /
                                              activeSubject.maximum_marks) *
                                              100
                                          )
                                        : "-";

                                    const result =
                                      !validValue || value === null
                                        ? "Pending"
                                        : value >= activeSubject.passing_marks
                                          ? "Pass"
                                          : "Fail";

                                    return (
                                      <tr
                                        key={student.id}
                                        className="hover:bg-gray-50"
                                      >
                                        <td className="px-4 py-3 text-gray-500">
                                          {index + 1}
                                        </td>
                                        <td className="px-4 py-3 font-medium text-gray-800">
                                          {student.full_name}
                                        </td>
                                        <td className="px-4 py-3 text-gray-600">
                                          {student.admission_no ||
                                            student.student_code}
                                        </td>
                                        <td className="px-4 py-3 text-gray-600">
                                          {student.section_name}
                                        </td>
                                        <td className="px-4 py-3">
                                          <input
                                            type="number"
                                            min="0"
                                            max={activeSubject.maximum_marks}
                                            step="0.01"
                                            disabled={!isEditable || saving}
                                            value={rawValue}
                                            onChange={(event) =>
                                              updateMark(
                                                student.id,
                                                activeSubject.subject_id,
                                                event.target.value
                                              )
                                            }
                                            placeholder="Enter marks"
                                            className="w-32 rounded-lg border px-3 py-2 outline-none focus:border-blue-500 disabled:bg-gray-100 disabled:text-gray-500"
                                          />
                                        </td>
                                        <td className="px-4 py-3 font-semibold text-gray-700">
                                          {grade}
                                        </td>
                                        <td className="px-4 py-3">
                                          <span
                                            className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                                              result === "Pass"
                                                ? "bg-green-100 text-green-700"
                                                : result === "Fail"
                                                  ? "bg-red-100 text-red-700"
                                                  : "bg-gray-100 text-gray-600"
                                            }`}
                                          >
                                            {result}
                                          </span>
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </>
                      )}

                      {!isEditable && (
                        <p className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                          This examination has been published. Marks and
                          subject settings are locked in Results Management.
                        </p>
                      )}

                      {isEditable && currentStatus !== "DRAFT" && (
                        <p className="mt-4 rounded-lg border border-blue-100 bg-blue-50 p-3 text-sm text-blue-800">
                          Admin editing is available while results are
                          under review or verified. Any corrections should
                          be completed before publication.
                        </p>
                      )}
                    </section>

                    <section className="mb-6 rounded-xl border bg-white p-5 shadow-sm">
                      <h2 className="text-lg font-semibold text-gray-900">
                        Results Overview
                      </h2>
                      <p className="mt-1 text-sm text-gray-500">
                        Completion and approval cover the entire class,
                        regardless of the selected section filter.
                      </p>

                      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <div className="rounded-lg bg-gray-50 p-4">
                          <p className="text-sm text-gray-500">
                            Students in Class
                          </p>
                          <p className="mt-1 text-2xl font-bold text-gray-900">
                            {students.length}
                          </p>
                        </div>
                        <div className="rounded-lg bg-gray-50 p-4">
                          <p className="text-sm text-gray-500">Subjects</p>
                          <p className="mt-1 text-2xl font-bold text-gray-900">
                            {subjects.length}
                          </p>
                        </div>
                        <div className="rounded-lg bg-gray-50 p-4">
                          <p className="text-sm text-gray-500">
                            Marks Entered
                          </p>
                          <p className="mt-1 text-2xl font-bold text-gray-900">
                            {completion.completed} / {completion.total}
                          </p>
                        </div>
                        <div className="rounded-lg bg-gray-50 p-4">
                          <p className="text-sm text-gray-500">Completion</p>
                          <p className="mt-1 text-2xl font-bold text-gray-900">
                            {completion.percentage.toFixed(0)}%
                          </p>
                        </div>
                      </div>

                      <div className="mt-4 h-3 overflow-hidden rounded-full bg-gray-100">
                        <div
                          className="h-full rounded-full bg-blue-600 transition-all"
                          style={{
                            width: `${completion.percentage}%`,
                          }}
                        />
                      </div>

                      <div className="mt-6">
                        <h3 className="mb-3 font-semibold text-gray-800">
                          Subject-wise Summary
                        </h3>
                        <div className="overflow-x-auto">
                          <table className="w-full min-w-[650px] text-left text-sm">
                            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                              <tr>
                                <th className="px-4 py-3">Subject</th>
                                <th className="px-4 py-3">Status</th>
                                <th className="px-4 py-3">Entered</th>
                                <th className="px-4 py-3">Passed</th>
                                <th className="px-4 py-3">Failed</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y">
                              {subjectSummary.map((subject) => (
                                <tr key={subject.subject_id}>
                                  <td className="px-4 py-3 font-medium">
                                    {subject.name}
                                  </td>
                                  <td className="px-4 py-3">
                                    <span
                                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                                        subject.subjectStatus === "PUBLISHED"
                                          ? "bg-red-100 text-red-800"
                                          : subject.subjectStatus === "COMPLETED"
                                            ? "bg-green-100 text-green-800"
                                            : subject.subjectStatus === "IN_PROGRESS"
                                              ? "bg-amber-100 text-amber-800"
                                              : "bg-gray-100 text-gray-700"
                                      }`}
                                    >
                                      {subject.subjectStatus === "NOT_STARTED"
                                        ? "Not Started"
                                        : subject.subjectStatus === "IN_PROGRESS"
                                          ? "In Progress"
                                          : subject.subjectStatus === "COMPLETED"
                                            ? "Completed"
                                            : "Published"}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3">
                                    {subject.entered} / {students.length}
                                  </td>
                                  <td className="px-4 py-3 text-green-700">
                                    {subject.passed}
                                  </td>
                                  <td className="px-4 py-3 text-red-700">
                                    {subject.failed}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      <div className="mt-7">
                        <h3 className="mb-3 font-semibold text-gray-800">
                          Student-wise Overall Results
                        </h3>
                        <div className="overflow-x-auto">
                          <table className="w-full min-w-[750px] text-left text-sm">
                            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                              <tr>
                                <th className="px-4 py-3">Student</th>
                                <th className="px-4 py-3">Section</th>
                                <th className="px-4 py-3">Marks Obtained</th>
                                <th className="px-4 py-3">Maximum Marks</th>
                                <th className="px-4 py-3">Percentage</th>
                                <th className="px-4 py-3">Grade</th>
                                <th className="px-4 py-3">Result</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y">
                              {studentSummaries.map((summary) => (
                                <tr key={summary.student.id}>
                                  <td className="px-4 py-3 font-medium text-gray-800">
                                    {summary.student.full_name}
                                  </td>
                                  <td className="px-4 py-3 text-gray-600">
                                    {summary.student.section_name}
                                  </td>
                                  <td className="px-4 py-3">
                                    {summary.totalMarks.toFixed(2)}
                                  </td>
                                  <td className="px-4 py-3">
                                    {summary.maximumMarks.toFixed(2)}
                                  </td>
                                  <td className="px-4 py-3">
                                    {summary.completedSubjects > 0
                                      ? `${summary.percentage.toFixed(2)}%`
                                      : "-"}
                                  </td>
                                  <td className="px-4 py-3 font-semibold">
                                    {summary.grade}
                                  </td>
                                  <td className="px-4 py-3">
                                    <span
                                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                                        summary.result === "Pass"
                                          ? "bg-green-100 text-green-700"
                                          : summary.result === "Fail"
                                            ? "bg-red-100 text-red-700"
                                            : "bg-amber-100 text-amber-700"
                                      }`}
                                    >
                                      {summary.result}
                                    </span>
                                  </td>
                                </tr>
                              ))}
                              {visibleStudents.length === 0 && (
                                <tr>
                                  <td
                                    colSpan={7}
                                    className="px-4 py-8 text-center text-gray-500"
                                  >
                                    No students available.
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </section>

                    <section className="rounded-xl border bg-white p-5 shadow-sm">
                      <h2 className="text-lg font-semibold text-gray-900">
                        Result Verification & Publication
                      </h2>
                      <p className="mt-1 text-sm text-gray-500">
                        Results are managed for the entire class, not
                        separately for each section.
                      </p>

                      <div className="mt-5 grid gap-3 sm:grid-cols-4">
                        {RESULT_STATUSES.map((status, index) => {
                          const currentIndex =
                            RESULT_STATUSES.indexOf(currentStatus);

                          const isComplete = index <= currentIndex;

                          return (
                            <div
                              key={status}
                              className={`rounded-lg border p-3 ${
                                isComplete
                                  ? "border-blue-200 bg-blue-50"
                                  : "border-gray-200 bg-gray-50"
                              }`}
                            >
                              <p className="text-xs text-gray-500">
                                Step {index + 1}
                              </p>
                              <p
                                className={`mt-1 text-sm font-semibold ${
                                  isComplete
                                    ? "text-blue-800"
                                    : "text-gray-600"
                                }`}
                              >
                                {status.replace("_", " ")}
                              </p>
                            </div>
                          );
                        })}
                      </div>

                      <div className="mt-6 flex flex-wrap gap-3">
                        {currentStatus === "DRAFT" && (
                          <>
                            <button
                              type="button"
                              onClick={handleSaveMarks}
                              disabled={saving}
                              className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                            >
                              Save Marks
                            </button>
                            <button
                              type="button"
                              onClick={() => handleWorkflow("submit")}
                              disabled={
                                saving ||
                                completion.total === 0 ||
                                completion.completed !== completion.total
                              }
                              className="rounded-lg bg-amber-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {saving
                                ? "Processing..."
                                : "Submit for Review"}
                            </button>
                          </>
                        )}

                        {currentStatus === "UNDER_REVIEW" && (
                          <button
                            type="button"
                            onClick={() => handleWorkflow("verify")}
                            disabled={saving}
                            className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                          >
                            {saving
                              ? "Processing..."
                              : "Verify Results"}
                          </button>
                        )}

                        {currentStatus === "VERIFIED" && (
                          <button
                            type="button"
                            onClick={() => handleWorkflow("publish")}
                            disabled={saving}
                            className="rounded-lg bg-green-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50"
                          >
                            {saving
                              ? "Processing..."
                              : "Publish Results"}
                          </button>
                        )}

                        {currentStatus === "PUBLISHED" && (
                          <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-800">
                            These results have been published. Marks are
                            locked in this interface.
                          </div>
                        )}
                      </div>

                      {currentStatus === "DRAFT" && (
                        <p className="mt-4 text-xs text-gray-500">
                          All student-subject marks across every section
                          must be entered before submission. Selecting one
                          section only filters the screen; it does not
                          change the class-wide approval process.
                        </p>
                      )}

                      {currentStatus === "UNDER_REVIEW" && (
                        <p className="mt-4 text-xs text-gray-500">
                          Admins can continue correcting marks before
                          verification and publication.
                        </p>
                      )}

                      {currentStatus === "VERIFIED" && (
                        <p className="mt-4 text-xs text-gray-500">
                          Results are verified. Admins can make final
                          corrections before publishing. Publishing makes
                          the results visible to parents according to
                          existing access permissions.
                        </p>
                      )}
                    </section>
                  </>
                )}
              </>
            )}
          </>
        )}
      </div>
    </main>
  );
}
