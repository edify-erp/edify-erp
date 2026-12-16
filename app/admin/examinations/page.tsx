
"use client";

import Image from "next/image";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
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

type ClassRecord = {
  id: string;
  name: string;
  academic_year_id: string | null;
};

type SubjectRecord = {
  id: string;
  name: string;
  code: string | null;
};

type Examination = {
  id: string;
  academic_year_id: string;
  name: string;
  exam_type: string;
  start_date: string;
  end_date: string;
  class_id: string | null;
  subject_id: string | null;
  start_time: string | null;
  duration_minutes: number | null;
  max_marks: number | null;
  passing_marks: number | null;
  status: string | null;
};

type EligibilityRule = {
  id: string;
  examination_id: string;
  minimum_attendance_percentage: number | null;
  minimum_fee_percentage: number | null;
  require_full_fee_payment: boolean;
  allow_admin_override: boolean;
};

type Panel = "examination" | null;

const EXAM_TYPES = [
  { value: "unit_test", label: "Unit Test" },
  { value: "midterm", label: "Mid Term" },
  { value: "endterm", label: "End Term" },
];

const EXAM_STATUSES = [
  { value: "SCHEDULED", label: "Scheduled" },
  { value: "COMPLETED", label: "Completed" },
];

const inputClass =
  "w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-100";

function formatDate(value: string) {
  if (!value) return "—";

  return new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatTime(value: string | null) {
  if (!value) return "Not set";

  const [hours, minutes] = value.split(":");
  const date = new Date();
  date.setHours(Number(hours), Number(minutes), 0, 0);

  return date.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function displayExamType(value: string) {
  return (
    EXAM_TYPES.find((item) => item.value === value)?.label ??
    value.replaceAll("_", " ")
  );
}

function statusClasses(status: string | null) {
  if (status === "COMPLETED") {
    return "bg-green-100 text-green-700";
  }

  return "bg-blue-100 text-blue-700";
}

export default function ExaminationsManagementPage() {
  const router = useRouter();

  const [institutionId, setInstitutionId] = useState("");
  const [institutionName, setInstitutionName] = useState("");

  const [examinations, setExaminations] = useState<Examination[]>([]);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [subjects, setSubjects] = useState<SubjectRecord[]>([]);
  const [eligibilityRules, setEligibilityRules] = useState<
    EligibilityRule[]
  >([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [panel, setPanel] = useState<Panel>(null);

  const [search, setSearch] = useState("");
  const [filterYear, setFilterYear] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");

  // Examination form
  const [examinationId, setExaminationId] = useState("");
  const [examName, setExamName] = useState("");
  const [examType, setExamType] = useState("unit_test");
  const [academicYearId, setAcademicYearId] = useState("");
  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [startTime, setStartTime] = useState("");
  const [duration, setDuration] = useState("");
  const [maximumMarks, setMaximumMarks] = useState("");
  const [passingMarks, setPassingMarks] = useState("");
  const [examStatus, setExamStatus] = useState("SCHEDULED");

  // Eligibility settings
  const [minimumAttendance, setMinimumAttendance] = useState("");
  const [minimumFeePercentage, setMinimumFeePercentage] = useState("");
  const [requireFullFee, setRequireFullFee] = useState(false);
  const [allowAdminOverride, setAllowAdminOverride] = useState(false);

  const loadData = useCallback(async (id: string) => {
    const [
      examinationResult,
      yearResult,
      classResult,
      subjectResult,
      ruleResult,
    ] = await Promise.all([
      supabase
        .from("examinations")
        .select(
          "id, academic_year_id, name, exam_type, start_date, end_date, class_id, subject_id, start_time, duration_minutes, max_marks, passing_marks, status"
        )
        .eq("institution_id", id)
        .order("start_date", { ascending: false }),

      supabase
        .from("academic_years")
        .select("id, name, start_date, end_date, is_current")
        .eq("institution_id", id)
        .order("start_date", { ascending: false }),

      supabase
        .from("classes")
        .select("id, name, academic_year_id")
        .eq("institution_id", id)
        .order("name"),

      supabase
        .from("subjects")
        .select("id, name, code")
        .eq("institution_id", id)
        .order("name"),

      supabase
        .from("exam_eligibility_rules")
        .select(
          "id, examination_id, minimum_attendance_percentage, minimum_fee_percentage, require_full_fee_payment, allow_admin_override"
        )
        .eq("institution_id", id),
    ]);

    if (examinationResult.error) throw examinationResult.error;
    if (yearResult.error) throw yearResult.error;
    if (classResult.error) throw classResult.error;
    if (subjectResult.error) throw subjectResult.error;
    if (ruleResult.error) throw ruleResult.error;

    setExaminations(examinationResult.data ?? []);
    setYears(yearResult.data ?? []);
    setClasses(classResult.data ?? []);
    setSubjects(subjectResult.data ?? []);
    setEligibilityRules(ruleResult.data ?? []);
  }, []);

  useEffect(() => {
    async function initialize() {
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
          .single();

        if (profileError) throw profileError;

        if (profile.must_change_password) {
          router.replace("/admin");
          return;
        }

        const { data: memberships, error: membershipError } =
          await supabase
            .from("institution_memberships")
            .select("institution_id, role")
            .eq("user_id", user.id)
            .eq("role", "institution_admin");

        if (membershipError) throw membershipError;

        if (!memberships || memberships.length !== 1) {
          throw new Error(
            "Administrator access for exactly one institution is required."
          );
        }

        const id = memberships[0].institution_id;

        const { data: institution, error: institutionError } =
          await supabase
            .from("institutions")
            .select("name")
            .eq("id", id)
            .single();

        if (institutionError) throw institutionError;

        setInstitutionId(id);
        setInstitutionName(institution.name);

        await loadData(id);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load examination records."
        );
      } finally {
        setLoading(false);
      }
    }

    initialize();
  }, [router, loadData]);

  const filteredExaminations = useMemo(() => {
    const searchValue = search.trim().toLowerCase();

    return examinations.filter((exam) => {
      const matchesSearch =
        !searchValue ||
        exam.name.toLowerCase().includes(searchValue) ||
        displayExamType(exam.exam_type).toLowerCase().includes(searchValue) ||
        (classes
          .find((item) => item.id === exam.class_id)
          ?.name.toLowerCase()
          .includes(searchValue) ??
          false) ||
        (subjects
          .find((item) => item.id === exam.subject_id)
          ?.name.toLowerCase()
          .includes(searchValue) ??
          false);

      const matchesYear =
        filterYear === "all" || exam.academic_year_id === filterYear;

      const matchesStatus =
        filterStatus === "all" || (exam.status ?? "SCHEDULED") === filterStatus;

      return matchesSearch && matchesYear && matchesStatus;
    });
  }, [examinations, search, filterYear, filterStatus, classes, subjects]);

  function resetForm() {
    setExaminationId("");
    setExamName("");
    setExamType("unit_test");
    setAcademicYearId(
      years.find((year) => year.is_current)?.id ?? years[0]?.id ?? ""
    );
    setClassId("");
    setSubjectId("");
    setStartDate("");
    setEndDate("");
    setStartTime("");
    setDuration("");
    setMaximumMarks("");
    setPassingMarks("");
    setExamStatus("SCHEDULED");

    setMinimumAttendance("");
    setMinimumFeePercentage("");
    setRequireFullFee(false);
    setAllowAdminOverride(false);
  }

  function closePanel() {
    if (saving) return;

    setPanel(null);
    resetForm();
    setError("");
  }

  function openCreateForm() {
    setError("");
    setSuccess("");
    resetForm();
    setPanel("examination");
  }

  function openEditForm(item: Examination) {
    const rule = eligibilityRules.find(
      (entry) => entry.examination_id === item.id
    );

    setError("");
    setSuccess("");

    setExaminationId(item.id);
    setExamName(item.name);
    setExamType(item.exam_type);
    setAcademicYearId(item.academic_year_id);
    setClassId(item.class_id ?? "");
    setSubjectId(item.subject_id ?? "");
    setStartDate(item.start_date);
    setEndDate(item.end_date);
    setStartTime(item.start_time?.slice(0, 5) ?? "");
    setDuration(item.duration_minutes?.toString() ?? "");
    setMaximumMarks(item.max_marks?.toString() ?? "");
    setPassingMarks(item.passing_marks?.toString() ?? "");
    setExamStatus(item.status ?? "SCHEDULED");

    setMinimumAttendance(
      rule?.minimum_attendance_percentage?.toString() ?? ""
    );
    setMinimumFeePercentage(
      rule?.minimum_fee_percentage?.toString() ?? ""
    );
    setRequireFullFee(rule?.require_full_fee_payment ?? false);
    setAllowAdminOverride(rule?.allow_admin_override ?? false);

    setPanel("examination");
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!institutionId) {
      setError("Institution information is missing. Please reload the page.");
      return;
    }

    if (!academicYearId) {
      setError("Please select an academic year.");
      return;
    }

    if (!examName.trim()) {
      setError("Please enter the examination name.");
      return;
    }

    if (!startDate || !endDate || endDate < startDate) {
      setError("Please enter valid examination dates.");
      return;
    }

    const maxValue =
      maximumMarks.trim() === "" ? null : Number(maximumMarks);

    const passValue =
      passingMarks.trim() === "" ? null : Number(passingMarks);

    const durationValue =
      duration.trim() === "" ? null : Number(duration);

    const attendanceValue =
      minimumAttendance.trim() === ""
        ? null
        : Number(minimumAttendance);

    const feeValue =
      minimumFeePercentage.trim() === ""
        ? null
        : Number(minimumFeePercentage);

    if (
      maxValue !== null &&
      (!Number.isFinite(maxValue) || maxValue <= 0)
    ) {
      setError("Maximum marks must be greater than zero.");
      return;
    }

    if (
      passValue !== null &&
      (!Number.isFinite(passValue) || passValue < 0)
    ) {
      setError("Passing marks cannot be negative.");
      return;
    }

    if (
      maxValue !== null &&
      passValue !== null &&
      passValue > maxValue
    ) {
      setError("Passing marks cannot exceed maximum marks.");
      return;
    }

    if (
      durationValue !== null &&
      (!Number.isInteger(durationValue) || durationValue <= 0)
    ) {
      setError("Duration must be a positive whole number of minutes.");
      return;
    }

    if (
      attendanceValue !== null &&
      (!Number.isFinite(attendanceValue) ||
        attendanceValue < 0 ||
        attendanceValue > 100)
    ) {
      setError("Minimum attendance must be between 0 and 100.");
      return;
    }

    if (
      feeValue !== null &&
      (!Number.isFinite(feeValue) || feeValue < 0 || feeValue > 100)
    ) {
      setError("Minimum fee payment must be between 0 and 100.");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    let savedExaminationId = examinationId;

    try {
      const examinationPayload = {
        institution_id: institutionId,
        academic_year_id: academicYearId,
        name: examName.trim(),
        exam_type: examType,
        start_date: startDate,
        end_date: endDate,
        class_id: classId || null,
        subject_id: subjectId || null,
        start_time: startTime || null,
        duration_minutes: durationValue,
        max_marks: maxValue,
        passing_marks: passValue,
        status: examStatus,
      };

      if (examinationId) {
        const { error: updateError } = await supabase
          .from("examinations")
          .update(examinationPayload)
          .eq("id", examinationId)
          .eq("institution_id", institutionId);

        if (updateError) throw updateError;
      } else {
        const { data, error: insertError } = await supabase
          .from("examinations")
          .insert(examinationPayload)
          .select("id")
          .single();

        if (insertError) throw insertError;

        savedExaminationId = data.id;
      }

      const eligibilityPayload = {
        institution_id: institutionId,
        examination_id: savedExaminationId,
        minimum_attendance_percentage: attendanceValue,
        minimum_fee_percentage: feeValue,
        require_full_fee_payment: requireFullFee,
        allow_admin_override: allowAdminOverride,
      };

      const { error: ruleError } = await supabase
        .from("exam_eligibility_rules")
        .upsert(eligibilityPayload, {
          onConflict: "institution_id,examination_id",
        });

      if (ruleError) {
        throw new Error(
          `The examination was saved, but its eligibility settings could not be saved: ${ruleError.message}`
        );
      }

      await loadData(institutionId);

      setPanel(null);
      resetForm();

      setSuccess(
        examinationId
          ? "Examination and eligibility settings updated successfully."
          : "Examination and eligibility settings created successfully."
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to save examination."
      );
    } finally {
      setSaving(false);
    }
  }

  function academicYearName(id: string) {
    return years.find((year) => year.id === id)?.name ?? "Unknown year";
  }

  function classNameFor(id: string | null) {
    if (!id) return "All classes";

    return classes.find((item) => item.id === id)?.name ?? "Unknown class";
  }

  function subjectNameFor(id: string | null) {
    if (!id) return "All subjects";

    const subject = subjects.find((item) => item.id === id);

    return subject
      ? subject.code
        ? `${subject.name} (${subject.code})`
        : subject.name
      : "Unknown subject";
  }

  function eligibilitySummary(examinationIdValue: string) {
    const rule = eligibilityRules.find(
      (item) => item.examination_id === examinationIdValue
    );

    if (!rule) return "No eligibility restrictions configured";

    const parts: string[] = [];

    if (rule.minimum_attendance_percentage !== null) {
      parts.push(`Attendance ${rule.minimum_attendance_percentage}%`);
    }

    if (rule.minimum_fee_percentage !== null) {
      parts.push(`Fee ${rule.minimum_fee_percentage}%`);
    }

    if (rule.require_full_fee_payment) {
      parts.push("Full fee required");
    }

    if (rule.allow_admin_override) {
      parts.push("Admin override allowed");
    }

    return parts.length > 0
      ? parts.join(" · ")
      : "No minimum eligibility percentages";
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100">
        <p className="text-slate-600">
          Loading examinations management...
        </p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-100">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b bg-white px-5 py-4">
        <Image
          src="/edify-logo.png"
          alt="Edify"
          width={160}
          height={65}
          priority
          className="h-14 w-auto object-contain"
        />

        <button
          onClick={handleLogout}
          className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
        >
          Sign Out
        </button>
      </header>

      <div className="mx-auto max-w-7xl space-y-7 p-5 md:p-8">
        <div>
          <a
            href="/admin"
            className="text-sm font-medium text-blue-700 hover:underline"
          >
            ← Back to Dashboard
          </a>

          <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold text-slate-800">
                Examinations Management
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                {institutionName}
              </p>
            </div>

            <button
              onClick={openCreateForm}
              disabled={years.length === 0}
              className="rounded-lg bg-blue-800 px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-50"
            >
              + Create Examination
            </button>
          </div>
        </div>

        {error && !panel && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {success && (
          <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-700">
            {success}
          </div>
        )}

        {years.length === 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800">
            No academic year is available. Please create an academic year
            before creating examinations.
            <a
              href="/admin/classes"
              className="ml-1 font-semibold underline"
            >
              Go to Class & Section Management
            </a>
          </div>
        )}

        {/* CREATE / EDIT EXAMINATION POPUP */}
        {panel === "examination" && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-sm sm:p-6"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) closePanel();
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="examination-modal-title"
              className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
            >
              {/* Popup Header */}
              <div className="flex shrink-0 items-center justify-between border-b bg-white px-5 py-4 sm:px-7">
                <div>
                  <h3
                    id="examination-modal-title"
                    className="text-lg font-bold text-slate-800 sm:text-xl"
                  >
                    {examinationId
                      ? "Edit Examination"
                      : "Create New Examination"}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 sm:text-sm">
                    Enter examination details and eligibility requirements.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={closePanel}
                  disabled={saving}
                  aria-label="Close popup"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xl text-slate-600 hover:bg-slate-200 disabled:opacity-50"
                >
                  ×
                </button>
              </div>

              {/* Popup Scrollable Content */}
              <div className="overflow-y-auto px-5 py-5 sm:px-7 sm:py-6">
                {error && (
                  <div className="mb-5 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                    {error}
                  </div>
                )}

                <form
                  id="examination-form"
                  onSubmit={handleSubmit}
                  className="space-y-7"
                >
                  {/* Examination Details */}
                  <div>
                    <h4 className="mb-4 border-b pb-2 text-sm font-bold uppercase tracking-wide text-slate-600">
                      Examination Details
                    </h4>

                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="md:col-span-2">
                        <label className="mb-2 block text-sm font-medium text-slate-700">
                          Examination Name *
                        </label>
                        <input
                          required
                          value={examName}
                          onChange={(e) => setExamName(e.target.value)}
                          placeholder="Example: First Unit Test"
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label className="mb-2 block text-sm font-medium text-slate-700">
                          Examination Type *
                        </label>
                        <select
                          required
                          value={examType}
                          onChange={(e) => setExamType(e.target.value)}
                          className={inputClass}
                        >
                          {EXAM_TYPES.map((item) => (
                            <option key={item.value} value={item.value}>
                              {item.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="mb-2 block text-sm font-medium text-slate-700">
                          Academic Year *
                        </label>
                        <select
                          required
                          value={academicYearId}
                          onChange={(e) => setAcademicYearId(e.target.value)}
                          className={inputClass}
                        >
                          <option value="">Select academic year</option>
                          {years.map((year) => (
                            <option key={year.id} value={year.id}>
                              {year.name}
                              {year.is_current ? " (Current)" : ""}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="mb-2 block text-sm font-medium text-slate-700">
                          Class
                        </label>
                        <select
                          value={classId}
                          onChange={(e) => setClassId(e.target.value)}
                          className={inputClass}
                        >
                          <option value="">All classes</option>
                          {classes
                            .filter(
                              (item) =>
                                !item.academic_year_id ||
                                item.academic_year_id === academicYearId
                            )
                            .map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.name}
                              </option>
                            ))}
                        </select>
                        <p className="mt-1 text-xs text-slate-500">
                          Leave blank if the examination applies to all classes.
                        </p>
                      </div>

                      <div>
                        <label className="mb-2 block text-sm font-medium text-slate-700">
                          Subject
                        </label>
                        <select
                          value={subjectId}
                          onChange={(e) => setSubjectId(e.target.value)}
                          className={inputClass}
                        >
                          <option value="">All subjects</option>
                          {subjects.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name}
                              {item.code ? ` (${item.code})` : ""}
                            </option>
                          ))}
                        </select>
                        <p className="mt-1 text-xs text-slate-500">
                          Leave blank if this is a multi-subject examination.
                        </p>
                      </div>

                      <div>
                        <label className="mb-2 block text-sm font-medium text-slate-700">
                          Examination Status *
                        </label>
                        <select
                          required
                          value={examStatus}
                          onChange={(e) => setExamStatus(e.target.value)}
                          className={inputClass}
                        >
                          {EXAM_STATUSES.map((item) => (
                            <option key={item.value} value={item.value}>
                              {item.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Examination Schedule */}
                  <div>
                    <h4 className="mb-4 border-b pb-2 text-sm font-bold uppercase tracking-wide text-slate-600">
                      Examination Schedule
                    </h4>

                    <div className="grid gap-4 md:grid-cols-2">
                      <div>
                        <label className="mb-2 block text-sm font-medium text-slate-700">
                          Start Date *
                        </label>
                        <input
                          type="date"
                          required
                          value={startDate}
                          onChange={(e) => {
                            setStartDate(e.target.value);
                            if (endDate && e.target.value > endDate) {
                              setEndDate(e.target.value);
                            }
                          }}
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label className="mb-2 block text-sm font-medium text-slate-700">
                          End Date *
                        </label>
                        <input
                          type="date"
                          required
                          min={startDate || undefined}
                          value={endDate}
                          onChange={(e) => setEndDate(e.target.value)}
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label className="mb-2 block text-sm font-medium text-slate-700">
                          Start Time
                        </label>
                        <input
                          type="time"
                          value={startTime}
                          onChange={(e) => setStartTime(e.target.value)}
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label className="mb-2 block text-sm font-medium text-slate-700">
                          Duration (Minutes)
                        </label>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={duration}
                          onChange={(e) => setDuration(e.target.value)}
                          placeholder="Example: 120"
                          className={inputClass}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Marks Configuration */}
                  <div>
                    <h4 className="mb-4 border-b pb-2 text-sm font-bold uppercase tracking-wide text-slate-600">
                      Marks Configuration
                    </h4>

                    <div className="grid gap-4 md:grid-cols-2">
                      <div>
                        <label className="mb-2 block text-sm font-medium text-slate-700">
                          Maximum Marks
                        </label>
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={maximumMarks}
                          onChange={(e) => setMaximumMarks(e.target.value)}
                          placeholder="Example: 100"
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label className="mb-2 block text-sm font-medium text-slate-700">
                          Passing Marks
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={passingMarks}
                          onChange={(e) => setPassingMarks(e.target.value)}
                          placeholder="Example: 35"
                          className={inputClass}
                        />
                      </div>
                    </div>

                    <p className="mt-2 text-xs text-slate-500">
                      Marks are optional at the examination creation stage.
                      They can also be managed later when entering results.
                    </p>
                  </div>

                  {/* Eligibility Settings */}
                  <div>
                    <h4 className="mb-2 border-b pb-2 text-sm font-bold uppercase tracking-wide text-slate-600">
                      Student Examination Eligibility
                    </h4>

                    <p className="mb-4 text-sm text-slate-500">
                      Configure the minimum requirements students must meet
                      before appearing for this examination.
                    </p>

                    <div className="grid gap-4 md:grid-cols-2">
                      <div>
                        <label className="mb-2 block text-sm font-medium text-slate-700">
                          Minimum Attendance Percentage
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            value={minimumAttendance}
                            onChange={(e) =>
                              setMinimumAttendance(e.target.value)
                            }
                            placeholder="Example: 75"
                            className={`${inputClass} pr-10`}
                          />
                          <span className="absolute right-4 top-3 text-slate-400">
                            %
                          </span>
                        </div>
                      </div>

                      <div>
                        <label className="mb-2 block text-sm font-medium text-slate-700">
                          Minimum Fee Payment Percentage
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            value={minimumFeePercentage}
                            onChange={(e) =>
                              setMinimumFeePercentage(e.target.value)
                            }
                            placeholder="Example: 80"
                            className={`${inputClass} pr-10`}
                          />
                          <span className="absolute right-4 top-3 text-slate-400">
                            %
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-5 space-y-4 rounded-lg bg-slate-50 p-4">
                      <label className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={requireFullFee}
                          onChange={(e) =>
                            setRequireFullFee(e.target.checked)
                          }
                          className="mt-1 h-4 w-4"
                        />
                        <span>
                          <span className="block text-sm font-semibold text-slate-800">
                            Require Full Fee Payment
                          </span>
                          <span className="text-xs text-slate-500">
                            Students must have paid 100% of their applicable fees.
                          </span>
                        </span>
                      </label>

                      <label className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={allowAdminOverride}
                          onChange={(e) =>
                            setAllowAdminOverride(e.target.checked)
                          }
                          className="mt-1 h-4 w-4"
                        />
                        <span>
                          <span className="block text-sm font-semibold text-slate-800">
                            Allow Administrator Override
                          </span>
                          <span className="text-xs text-slate-500">
                            Allow an authorized administrator to override an
                            eligibility decision with a recorded reason.
                          </span>
                        </span>
                      </label>
                    </div>

                    <p className="mt-3 text-xs text-amber-700">
                      These settings configure eligibility rules. Student
                      eligibility decisions will be evaluated separately;
                      saving these rules does not automatically calculate
                      eligibility.
                    </p>
                  </div>
                </form>
              </div>

              {/* Popup Footer */}
              <div className="flex shrink-0 flex-wrap justify-end gap-3 border-t bg-white px-5 py-4 sm:px-7">
                <button
                  type="button"
                  onClick={closePanel}
                  disabled={saving}
                  className="rounded-lg border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  form="examination-form"
                  disabled={saving}
                  className="rounded-lg bg-blue-800 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving
                    ? "Saving..."
                    : examinationId
                      ? "Save Changes"
                      : "Create Examination"}
                </button>
              </div>
            </section>
          </div>
        )}

        {/* SUMMARY CARDS */}
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Total Examinations</p>
            <p className="mt-2 text-3xl font-bold text-slate-800">
              {examinations.length}
            </p>
          </div>

          <div className="rounded-xl bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Scheduled</p>
            <p className="mt-2 text-3xl font-bold text-blue-700">
              {
                examinations.filter(
                  (item) => (item.status ?? "SCHEDULED") === "SCHEDULED"
                ).length
              }
            </p>
          </div>

          <div className="rounded-xl bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Completed</p>
            <p className="mt-2 text-3xl font-bold text-green-700">
              {
                examinations.filter(
                  (item) => item.status === "COMPLETED"
                ).length
              }
            </p>
          </div>

          <div className="rounded-xl bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Eligibility Rules</p>
            <p className="mt-2 text-3xl font-bold text-indigo-700">
              {eligibilityRules.length}
            </p>
          </div>
        </section>

        {/* EXAMINATION RECORDS */}
        <section className="rounded-xl bg-white p-5 shadow-sm">
          <div className="mb-5">
            <h3 className="font-bold text-slate-800">
              Examination Records
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              View and manage examinations created for your institution.
            </p>
          </div>

          <div className="mb-5 grid gap-3 md:grid-cols-3">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search examination, class or subject..."
              className={inputClass}
            />

            <select
              value={filterYear}
              onChange={(e) => setFilterYear(e.target.value)}
              className={inputClass}
            >
              <option value="all">All Academic Years</option>
              {years.map((year) => (
                <option key={year.id} value={year.id}>
                  {year.name}
                </option>
              ))}
            </select>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className={inputClass}
            >
              <option value="all">All Statuses</option>
              {EXAM_STATUSES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>

          {filteredExaminations.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 p-10 text-center">
              <div className="text-4xl">📝</div>
              <h4 className="mt-3 font-semibold text-slate-700">
                No examinations found
              </h4>
              <p className="mt-1 text-sm text-slate-500">
                {examinations.length === 0
                  ? "Create your first examination to get started."
                  : "Try changing your search or filters."}
              </p>

              {examinations.length === 0 && years.length > 0 && (
                <button
                  onClick={openCreateForm}
                  className="mt-4 rounded-lg bg-blue-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-900"
                >
                  + Create Examination
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {filteredExaminations.map((exam) => (
                <div
                  key={exam.id}
                  className="rounded-xl border border-slate-200 p-5 transition hover:border-blue-300"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-lg font-bold text-slate-800">
                          {exam.name}
                        </h4>

                        <span
                          className={`rounded-full px-3 py-1 text-xs font-semibold ${statusClasses(
                            exam.status
                          )}`}
                        >
                          {exam.status ?? "SCHEDULED"}
                        </span>
                      </div>

                      <p className="mt-1 text-sm font-medium capitalize text-blue-700">
                        {displayExamType(exam.exam_type)}
                      </p>

                      <p className="mt-2 text-sm text-slate-500">
                        {academicYearName(exam.academic_year_id)}
                      </p>
                    </div>

                    <button
                      onClick={() => openEditForm(exam)}
                      className="rounded-lg border border-blue-200 px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50"
                    >
                      Edit Examination
                    </button>
                  </div>

                  <div className="mt-5 grid gap-4 border-t pt-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <p className="text-xs text-slate-400">Class</p>
                      <p className="mt-1 text-sm font-medium text-slate-700">
                        {classNameFor(exam.class_id)}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-slate-400">Subject</p>
                      <p className="mt-1 text-sm font-medium text-slate-700">
                        {subjectNameFor(exam.subject_id)}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-slate-400">
                        Examination Dates
                      </p>
                      <p className="mt-1 text-sm font-medium text-slate-700">
                        {formatDate(exam.start_date)}
                      </p>
                      <p className="text-xs text-slate-500">
                        to {formatDate(exam.end_date)}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-slate-400">
                        Timing & Duration
                      </p>
                      <p className="mt-1 text-sm font-medium text-slate-700">
                        {formatTime(exam.start_time)}
                      </p>
                      <p className="text-xs text-slate-500">
                        {exam.duration_minutes
                          ? `${exam.duration_minutes} minutes`
                          : "Duration not set"}
                      </p>
                    </div>
                  </div>

                  {(exam.max_marks !== null ||
                    exam.passing_marks !== null) && (
                    <div className="mt-4 flex flex-wrap gap-5 border-t pt-4">
                      <p className="text-sm text-slate-600">
                        Maximum Marks:{" "}
                        <span className="font-semibold text-slate-800">
                          {exam.max_marks ?? "Not set"}
                        </span>
                      </p>

                      <p className="text-sm text-slate-600">
                        Passing Marks:{" "}
                        <span className="font-semibold text-slate-800">
                          {exam.passing_marks ?? "Not set"}
                        </span>
                      </p>
                    </div>
                  )}

                  <div className="mt-4 rounded-lg bg-slate-50 p-3">
                    <p className="text-xs font-semibold text-slate-500">
                      ELIGIBILITY SETTINGS
                    </p>
                    <p className="mt-1 text-sm text-slate-700">
                      {eligibilitySummary(exam.id)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="mt-5 border-t pt-4 text-xs text-slate-500">
            Showing {filteredExaminations.length} of {examinations.length}{" "}
            examinations
          </div>
        </section>

        <footer className="border-t py-5 text-center text-xs text-slate-500">
          © {new Date().getFullYear()} Edify ERP
        </footer>
      </div>
    </main>
  );
}
