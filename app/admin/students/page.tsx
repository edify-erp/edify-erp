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

type Student = {
  id: string;
  student_code: string;
  full_name: string;
  date_of_birth: string | null;
  admission_date: string | null;
  email: string | null;
  phone: string | null;
  is_active: boolean;
  is_withdrawn: boolean;
  withdrawn_at: string | null;
  withdrawal_reason: string | null;
  withdrawal_remarks: string | null;
  user_id: string | null;
  class_id: string;
  section_id: string | null;
  class_name: string;
  section_name: string;
  enrollment_id: string | null;
  roll_number: string;
  withdrawn_roll_number: string | null;
  enrollment_status: string | null;
  fee_record_id: string | null;
  admission_fee: number;
  tuition_fee: number;
  annual_fee: number;
  exam_fee: number;
  other_fee: number;
  transport_fee: number;
  discount_type: string;
  total_fee: number;
  paid_fee: number;
  balance_fee: number;
};

type StudentForm = {
  student_code: string;
  full_name: string;
  date_of_birth: string;
  admission_date: string;
  email: string;
  phone: string;
  is_active: boolean;
  class_id: string;
  section_id: string;
  roll_number: string;
  admission_fee: string;
  tuition_fee: string;
  annual_fee: string;
  exam_fee: string;
  other_fee: string;
  transport_fee: string;
  discount_type: string;
};

type CreatedAccount = {
  studentName: string;
  email: string;
  temporaryPassword: string;
  heading: string;
};

type Enrollment = {
  id: string;
  student_id: string;
  class_id: string;
  section_id: string | null;
  roll_number: string | null;
  withdrawn_roll_number: string | null;
  status: string | null;
};

type ClassRecord = {
  id: string;
  name: string;
};

type SectionRecord = {
  id: string;
  name: string;
  class_id: string;
};

type FeeRecord = {
  student_fee_id: string;
  student_id: string;
  admission_fee: number | string;
  tuition_fee: number | string;
  annual_fee: number | string;
  exam_fee: number | string;
  other_fee: number | string;
  transport_fee: number | string;
  discount_type: string | null;
  net_payable: number | string;
  amount_paid: number | string;
  balance_due: number | string;
};

type FeePreview = {
  admission_fee: number;
  tuition_fee: number;
  annual_fee: number;
  exam_fee: number;
  other_fee: number;
  total_fee: number;
};

type Installment = {
  installment_id: string;
  installment_no: number;
  due_date: string;
  amount_due: number | string;
  amount_paid: number | string;
  balance: number | string;
  status: string | null;
};

type Payment = {
  payment_id: string;
  installment_id: string | null;
  receipt_no: string | null;
  payment_date: string;
  amount: number | string;
  payment_mode: string;
  reference_no: string | null;
};

type PaymentMode =
  | "CASH"
  | "UPI"
  | "BANK_TRANSFER"
  | "CARD"
  | "CHEQUE";

type InstallmentForm = {
  installment_id: string;
  installment_no: number;
  due_date: string;
  amount_due: string;
  amount_paid: string;
};

type PaymentForm = {
  installment_id: string;
  amount: string;
  payment_mode: PaymentMode;
  payment_date: string;
  reference_no: string;
};

function getToday() {
  const date = new Date();
  const offset = date.getTimezoneOffset();

  return new Date(date.getTime() - offset * 60000)
    .toISOString()
    .slice(0, 10);
}

function money(value: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value || 0);
}

function numberValue(value: string | number | null | undefined) {
  return Number(value ?? 0) || 0;
}

function emptyForm(): StudentForm {
  return {
    student_code: "",
    full_name: "",
    date_of_birth: "",
    admission_date: "",
    email: "",
    phone: "",
    is_active: true,
    class_id: "",
    section_id: "",
    roll_number: "",
    admission_fee: "0",
    tuition_fee: "0",
    annual_fee: "0",
    exam_fee: "0",
    other_fee: "0",
    transport_fee: "0",
    discount_type: "NONE",
  };
}

const inputClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-600";

const labelClass =
  "mb-1.5 block text-sm font-medium text-slate-700";

export default function StudentManagementPage() {
  const router = useRouter();

  const [institutionId, setInstitutionId] = useState("");
  const [institutionName, setInstitutionName] = useState("");
  const [academicYearId, setAcademicYearId] = useState("");
  const [academicYearName, setAcademicYearName] = useState("");

  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [sections, setSections] = useState<SectionRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [archivingStudentId, setArchivingStudentId] = useState("");
  const [creatingAccountId, setCreatingAccountId] = useState("");
  const [resettingAccountId, setResettingAccountId] = useState("");

  const [withdrawingStudentId, setWithdrawingStudentId] = useState("");
  const [reactivatingStudentId, setReactivatingStudentId] = useState("");

  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [feeFilter, setFeeFilter] = useState("all");

  const [showForm, setShowForm] = useState(false);
  const [editingStudent, setEditingStudent] =
    useState<Student | null>(null);
  const [form, setForm] = useState<StudentForm>(emptyForm());

  const [withdrawalStudent, setWithdrawalStudent] =
    useState<Student | null>(null);
  const [today, setToday] = useState("");
  const [withdrawalDate, setWithdrawalDate] = useState("");
  const [withdrawalReason, setWithdrawalReason] = useState("");
  const [withdrawalRemarks, setWithdrawalRemarks] = useState("");

  const [feePreview, setFeePreview] = useState<FeePreview | null>(null);
  const [feePreviewLoading, setFeePreviewLoading] = useState(false);
  const [feePreviewError, setFeePreviewError] = useState("");

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [createdAccount, setCreatedAccount] =
    useState<CreatedAccount | null>(null);

  const [installmentStudent, setInstallmentStudent] =
    useState<Student | null>(null);
  const [installments, setInstallments] = useState<Installment[]>([]);
  const [installmentForms, setInstallmentForms] =
    useState<InstallmentForm[]>([]);
  const [installmentsLoading, setInstallmentsLoading] = useState(false);
  const [installmentsSaving, setInstallmentsSaving] = useState(false);

  const [paymentStudent, setPaymentStudent] =
    useState<Student | null>(null);
  const [paymentInstallments, setPaymentInstallments] = useState<Installment[]>([]);

  const [paymentForm, setPaymentForm] = useState<PaymentForm>({
    installment_id: "",
    amount: "",
    payment_mode: "CASH",
    payment_date: "",
    reference_no: "",
  });

  const [paymentSaving, setPaymentSaving] = useState(false);

  const [historyStudent, setHistoryStudent] =
    useState<Student | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const [receiptPayment, setReceiptPayment] = useState<Payment | null>(null);

  // Read the current date only after the component has mounted.
  // This avoids using a time-dependent value during Next.js prerendering.
  useEffect(() => {
    const currentDate = getToday();
    setToday(currentDate);
    setWithdrawalDate((current) => current || currentDate);
  }, []);

  const loadStudents = useCallback(async (id: string) => {
    const { data: academicYear, error: yearError } =
      await supabase
        .from("academic_years")
        .select("id, name")
        .eq("institution_id", id)
        .eq("is_current", true)
        .limit(1)
        .maybeSingle();

    if (yearError) throw yearError;

    setAcademicYearId(academicYear?.id ?? "");
    setAcademicYearName(
      academicYear?.name ?? "No current academic year"
    );

    const { data: classData, error: classError } =
      await supabase
        .from("classes")
        .select("id, name")
        .eq("institution_id", id)
        .order("name");

    if (classError) throw classError;

    setClasses((classData ?? []) as ClassRecord[]);

    const { data: sectionData, error: sectionError } =
      await supabase
        .from("sections")
        .select("id, name, class_id")
        .eq("institution_id", id)
        .order("name");

    if (sectionError) throw sectionError;

    setSections((sectionData ?? []) as SectionRecord[]);

    const { data: studentData, error: studentError } =
      await supabase
        .from("students")
        .select(
          "id, student_code, full_name, date_of_birth, admission_date, email, phone, is_active, is_withdrawn, withdrawn_at, withdrawal_reason, withdrawal_remarks, user_id, is_archived"
        )
        .eq("institution_id", id)
        .eq("is_archived", false)
        .order("created_at", { ascending: false });

    if (studentError) throw studentError;

    const baseStudents = studentData ?? [];

    if (baseStudents.length === 0) {
      setStudents([]);
      return;
    }

    const studentIds = baseStudents.map((student) => student.id);

    const enrollmentMap = new Map<string, Enrollment>();
    const classMap = new Map<string, string>();
    const sectionMap = new Map<string, string>();
    const feeMap = new Map<string, FeeRecord>();

    for (const item of (classData ?? []) as ClassRecord[]) {
      classMap.set(item.id, item.name);
    }

    for (const item of (sectionData ?? []) as SectionRecord[]) {
      sectionMap.set(item.id, item.name);
    }

    if (academicYear) {
      const { data: enrollmentData, error: enrollmentError } =
        await supabase
          .from("enrollments")
          .select(
            "id, student_id, class_id, section_id, roll_number, withdrawn_roll_number, status"
          )
          .eq("institution_id", id)
          .eq("academic_year_id", academicYear.id)
          .in("student_id", studentIds)
          .order("created_at", { ascending: false });

      if (enrollmentError) throw enrollmentError;

      for (const enrollment of (enrollmentData ?? []) as Enrollment[]) {
        if (!enrollmentMap.has(enrollment.student_id)) {
          enrollmentMap.set(enrollment.student_id, enrollment);
        }
      }

      const { data: feeData, error: feeError } = await supabase
        .from("student_fee_records")
        .select(
          "student_fee_id, student_id, admission_fee, tuition_fee, annual_fee, exam_fee, other_fee, transport_fee, discount_type, net_payable, amount_paid, balance_due"
        )
        .eq("institution_id", id)
        .eq("academic_year_id", academicYear.id)
        .in("student_id", studentIds);

      if (feeError) throw feeError;

      for (const fee of (feeData ?? []) as FeeRecord[]) {
        feeMap.set(fee.student_id, fee);
      }
    }

    const combinedStudents: Student[] = baseStudents.map((student) => {
      const enrollment = enrollmentMap.get(student.id);
      const fee = feeMap.get(student.id);

      const isWithdrawn = student.is_withdrawn === true;

      return {
        ...student,
        is_withdrawn: isWithdrawn,
        withdrawn_at: student.withdrawn_at ?? null,
        withdrawal_reason: student.withdrawal_reason ?? null,
        withdrawal_remarks: student.withdrawal_remarks ?? null,
        enrollment_id: enrollment?.id ?? null,
        class_id: enrollment?.class_id ?? "",
        section_id: enrollment?.section_id ?? null,
        class_name: enrollment
          ? classMap.get(enrollment.class_id) ?? "Class unavailable"
          : "Not assigned",
        section_name: enrollment?.section_id
          ? sectionMap.get(enrollment.section_id) ?? "Section unavailable"
          : "Not assigned",
        roll_number: isWithdrawn
          ? enrollment?.withdrawn_roll_number ??
            enrollment?.roll_number ??
            "—"
          : enrollment?.roll_number ?? "—",
        withdrawn_roll_number: enrollment?.withdrawn_roll_number ?? null,
        enrollment_status: enrollment?.status ?? null,
        fee_record_id: fee?.student_fee_id ?? null,
        admission_fee: numberValue(fee?.admission_fee),
        tuition_fee: numberValue(fee?.tuition_fee),
        annual_fee: numberValue(fee?.annual_fee),
        exam_fee: numberValue(fee?.exam_fee),
        other_fee: numberValue(fee?.other_fee),
        transport_fee: numberValue(fee?.transport_fee),
        discount_type: fee?.discount_type ?? "NONE",
        total_fee: numberValue(fee?.net_payable),
        paid_fee: numberValue(fee?.amount_paid),
        balance_fee: numberValue(fee?.balance_due),
      };
    });

    setStudents(combinedStudents);
  }, []);

  useEffect(() => {
    let cancelled = false;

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

        const { data: profile, error: profileError } =
          await supabase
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
            "An administrator membership for exactly one institution is required."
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

        if (cancelled) return;

        setInstitutionId(id);
        setInstitutionName(institution.name);

        await loadStudents(id);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load student management."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void initialize();

    return () => {
      cancelled = true;
    };
  }, [router, loadStudents]);

  useEffect(() => {
    let cancelled = false;

    async function loadFeePreview() {
      if (
        !showForm ||
        editingStudent ||
        !form.class_id ||
        !academicYearId ||
        !institutionId
      ) {
        setFeePreview(null);
        setFeePreviewError("");
        setFeePreviewLoading(false);
        return;
      }

      setFeePreviewLoading(true);
      setFeePreview(null);
      setFeePreviewError("");

      try {
        const { data, error: queryError } = await supabase
          .from("fee_structures")
          .select("fee_head, total_amount, applicable_to")
          .eq("institution_id", institutionId)
          .eq("academic_year_id", academicYearId)
          .eq("class_id", form.class_id)
          .eq("is_active", true)
          .in("fee_head", [
            "ADMISSION_FEE",
            "TUITION_FEE",
            "ANNUAL_FEE",
            "EXAMINATION_FEE",
            "ACTIVITY_AND_OTHER_FEE",
          ]);

        if (queryError) throw queryError;

        const rows = data ?? [];

        const getHeadAmount = (head: string, applicableTo: string) => {
          const matching = rows.filter(
            (row) =>
              row.fee_head === head &&
              row.applicable_to === applicableTo
          );

          if (matching.length !== 1) {
            throw new Error(
              `The ${head.replace(/_/g, " ").toLowerCase()} fee is missing or duplicated in Fee Management.`
            );
          }

          return numberValue(matching[0].total_amount);
        };

        const admissionFee = getHeadAmount(
          "ADMISSION_FEE",
          "NEW_ADMISSIONS"
        );

        const tuitionFee = getHeadAmount("TUITION_FEE", "ALL");
        const annualFee = getHeadAmount("ANNUAL_FEE", "ALL");
        const examFee = getHeadAmount("EXAMINATION_FEE", "ALL");
        const otherFee = getHeadAmount(
          "ACTIVITY_AND_OTHER_FEE",
          "ALL"
        );

        const preview: FeePreview = {
          admission_fee: admissionFee,
          tuition_fee: tuitionFee,
          annual_fee: annualFee,
          exam_fee: examFee,
          other_fee: otherFee,
          total_fee:
            admissionFee +
            tuitionFee +
            annualFee +
            examFee +
            otherFee,
        };

        if (!cancelled) {
          setFeePreview(preview);
        }
      } catch (err) {
        if (!cancelled) {
          setFeePreviewError(
            err instanceof Error
              ? err.message
              : "Unable to load this class's fee structure."
          );
        }
      } finally {
        if (!cancelled) {
          setFeePreviewLoading(false);
        }
      }
    }

    void loadFeePreview();

    return () => {
      cancelled = true;
    };
  }, [
    showForm,
    editingStudent,
    form.class_id,
    academicYearId,
    institutionId,
  ]);

  const classOptions = useMemo(
    () =>
      [...new Set(students.map((student) => student.class_name))]
        .filter((name) => name !== "Not assigned")
        .sort(),
    [students]
  );

  const filteredStudents = useMemo(() => {
    return students.filter((student) => {
      const searchText = search.toLowerCase().trim();

      const matchesSearch =
        !searchText ||
        [
          student.full_name,
          student.student_code,
          student.email ?? "",
          student.phone ?? "",
          student.roll_number,
          student.class_name,
          student.section_name,
        ].some((value) => value.toLowerCase().includes(searchText));

      const matchesClass =
        classFilter === "all" || student.class_name === classFilter;

      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "active" &&
          !student.is_withdrawn &&
          student.is_active) ||
        (statusFilter === "inactive" &&
          !student.is_withdrawn &&
          !student.is_active) ||
        (statusFilter === "withdrawn" && student.is_withdrawn);

      const matchesFee =
        feeFilter === "all" ||
        (feeFilter === "pending" && student.balance_fee > 0) ||
        (feeFilter === "clear" &&
          student.total_fee > 0 &&
          student.balance_fee <= 0) ||
        (feeFilter === "no_record" && student.total_fee === 0);

      return matchesSearch && matchesClass && matchesStatus && matchesFee;
    });
  }, [students, search, classFilter, statusFilter, feeFilter]);

  const totalOutstanding = students.reduce(
    (sum, student) => sum + student.balance_fee,
    0
  );

  const activeCount = students.filter(
    (student) => !student.is_withdrawn && student.is_active
  ).length;

  const inactiveCount = students.filter(
    (student) => !student.is_withdrawn && !student.is_active
  ).length;

  const withdrawnCount = students.filter(
    (student) => student.is_withdrawn
  ).length;

  const availableSections = sections.filter(
    (section) => section.class_id === form.class_id
  );

  const selectedPaymentInstallment = paymentInstallments.find(
    (item) => item.installment_id === paymentForm.installment_id
  );

  function openAddForm() {
    setEditingStudent(null);
    setForm({
      ...emptyForm(),
      admission_date: getToday(),
    });
    setFeePreview(null);
    setFeePreviewError("");
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  function openEditForm(student: Student) {
    if (student.is_withdrawn) {
      setError("Withdrawn students cannot be edited. Reactivate the student first.");
      return;
    }

    setEditingStudent(student);

    setForm({
      student_code: student.student_code,
      full_name: student.full_name,
      date_of_birth: student.date_of_birth ?? "",
      admission_date: student.admission_date ?? "",
      email: student.email ?? "",
      phone: student.phone ?? "",
      is_active: student.is_active,
      class_id: student.class_id,
      section_id: student.section_id ?? "",
      roll_number: student.roll_number === "—" ? "" : student.roll_number,
      admission_fee: String(student.admission_fee),
      tuition_fee: String(student.tuition_fee),
      annual_fee: String(student.annual_fee),
      exam_fee: String(student.exam_fee),
      other_fee: String(student.other_fee),
      transport_fee: String(student.transport_fee),
      discount_type: student.discount_type,
    });

    setError("");
    setSuccess("");
    setShowForm(true);
  }

  function closeForm() {
    setShowForm(false);
    setEditingStudent(null);
    setForm(emptyForm());
    setFeePreview(null);
    setFeePreviewError("");
  }

  function openWithdrawalModal(student: Student) {
    if (student.is_withdrawn) return;

    setWithdrawalStudent(student);
    setWithdrawalDate(getToday());
    setWithdrawalReason("");
    setWithdrawalRemarks("");
    setError("");
    setSuccess("");
  }

  function closeWithdrawalModal() {
    if (withdrawingStudentId) return;

    setWithdrawalStudent(null);
    setWithdrawalDate(getToday());
    setWithdrawalReason("");
    setWithdrawalRemarks("");
  }

  async function handleWithdrawStudent(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!institutionId || !withdrawalStudent) {
      setError("Student or institution information is missing.");
      return;
    }

    if (!withdrawalDate) {
      setError("Please select the student's leaving date.");
      return;
    }

    if (today && withdrawalDate > today) {
      setError("Withdrawal date cannot be in the future.");
      return;
    }

    const confirmed = window.confirm(
      `Withdraw ${withdrawalStudent.full_name} (${withdrawalStudent.student_code})?\n\nThis will preserve the student's academic and fee history. The active students' Roll Numbers in the same class and section will be renumbered.`
    );

    if (!confirmed) return;

    setWithdrawingStudentId(withdrawalStudent.id);
    setError("");
    setSuccess("");

    try {
      const { data, error: rpcError } = await supabase.rpc(
        "withdraw_institution_student",
        {
          p_institution_id: institutionId,
          p_student_id: withdrawalStudent.id,
          p_withdrawn_at: withdrawalDate,
          p_withdrawal_reason: withdrawalReason.trim() || null,
          p_withdrawal_remarks: withdrawalRemarks.trim() || null,
        }
      );

      if (rpcError) throw rpcError;

      const result = data as {
        success?: boolean;
        message?: string;
      } | null;

      if (!result?.success) {
        throw new Error(
          result?.message || "The student withdrawal was not completed."
        );
      }

      setWithdrawalStudent(null);
      setWithdrawalReason("");
      setWithdrawalRemarks("");
      setWithdrawalDate(getToday());

      await loadStudents(institutionId);

      setStatusFilter("withdrawn");
      setSuccess(
        `${withdrawalStudent.full_name} has been withdrawn successfully. The active Roll Numbers have been updated.`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to withdraw this student."
      );
    } finally {
      setWithdrawingStudentId("");
    }
  }

  async function handleReactivateStudent(student: Student) {
    if (!institutionId) {
      setError("Institution information is missing.");
      return;
    }

    if (!student.is_withdrawn) {
      setError("This student is not withdrawn.");
      return;
    }

    const confirmed = window.confirm(
      `Reactivate ${student.full_name} (${student.student_code})?\n\nThe student will receive a fresh available Roll Number in the current academic year. Other students' Roll Numbers will not change.`
    );

    if (!confirmed) return;

    setReactivatingStudentId(student.id);
    setError("");
    setSuccess("");

    try {
      const { data, error: rpcError } = await supabase.rpc(
        "reactivate_institution_student",
        {
          p_institution_id: institutionId,
          p_student_id: student.id,
        }
      );

      if (rpcError) throw rpcError;

      const result = data as {
        success?: boolean;
        new_roll_number?: string | null;
        message?: string;
      } | null;

      if (!result?.success) {
        throw new Error(
          result?.message || "Student reactivation was not completed."
        );
      }

      await loadStudents(institutionId);

      setStatusFilter("active");

      setSuccess(
        result.new_roll_number
          ? `${student.full_name} has been reactivated successfully. New Roll Number: ${result.new_roll_number}.`
          : `${student.full_name} has been reactivated successfully. No current-year enrollment was found, so no new Roll Number was assigned.`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to reactivate this student."
      );
    } finally {
      setReactivatingStudentId("");
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!institutionId) {
      setError("Institution information is missing.");
      return;
    }

    if (!form.full_name.trim()) {
      setError("Student full name is required.");
      return;
    }

    if (editingStudent && !form.student_code.trim()) {
      setError("Student code is required.");
      return;
    }

    if (!editingStudent) {
      if (!academicYearId) {
        setError("No current academic year is configured.");
        return;
      }

      if (!form.class_id) {
        setError("Please select a class for this student.");
        return;
      }

      if (!feePreview) {
        setError(
          feePreviewError ||
            "The selected class fee structure is not available. Please check Fee Management."
        );
        return;
      }
    }

    setSaving(true);
    setError("");
    setSuccess("");
    setCreatedAccount(null);

    try {
      let registrationSuccessMessage = "";

      if (editingStudent) {
        const { error: updateError } = await supabase.rpc(
          "update_institution_student",
          {
            p_institution_id: institutionId,
            p_student_id: editingStudent.id,
            p_student_code: form.student_code.trim(),
            p_full_name: form.full_name.trim(),
            p_date_of_birth: form.date_of_birth || null,
            p_admission_date: form.admission_date || null,
            p_email: form.email.trim() || null,
            p_phone: form.phone.trim() || null,
            p_is_active: form.is_active,
          }
        );

        if (updateError) throw updateError;

        if (academicYearId && editingStudent.enrollment_id) {
          if (!form.class_id) {
            throw new Error("Select a class for this student.");
          }

          const { error: enrollmentError } = await supabase.rpc(
            "update_student_enrollment",
            {
              p_institution_id: institutionId,
              p_student_id: editingStudent.id,
              p_class_id: form.class_id,
              p_section_id: form.section_id || null,
              p_academic_year_id: academicYearId,
              p_roll_number: form.roll_number.trim() || null,
            }
          );

          if (enrollmentError) throw enrollmentError;
        }

        if (editingStudent.fee_record_id) {
          const feeValues = [
            form.admission_fee,
            form.tuition_fee,
            form.annual_fee,
            form.exam_fee,
            form.other_fee,
            form.transport_fee,
          ];

          if (
            feeValues.some(
              (value) =>
                value.trim() === "" ||
                !Number.isFinite(Number(value)) ||
                Number(value) < 0
            )
          ) {
            throw new Error(
              "Enter valid non-negative amounts for all fee fields."
            );
          }

          const { error: feeError } = await supabase.rpc(
            "update_student_fee_structure",
            {
              p_institution_id: institutionId,
              p_student_fee_id: editingStudent.fee_record_id,
              p_admission_fee: Number(form.admission_fee),
              p_tuition_fee: Number(form.tuition_fee),
              p_annual_fee: Number(form.annual_fee),
              p_exam_fee: Number(form.exam_fee),
              p_other_fee: Number(form.other_fee),
              p_transport_fee: Number(form.transport_fee),
              p_discount_type: form.discount_type,
            }
          );

          if (feeError) throw feeError;
        }
      } else {
        const { data, error: createError } = await supabase.rpc(
          "register_student_with_fees",
          {
            p_institution_id: institutionId,
            p_student_code: "AUTO",
            p_full_name: form.full_name.trim(),
            p_date_of_birth: form.date_of_birth || null,
            p_admission_date: form.admission_date || getToday(),
            p_email: form.email.trim() || null,
            p_phone: form.phone.trim() || null,
            p_class_id: form.class_id,
            p_section_id: form.section_id || null,
            p_roll_number: "AUTO",
          }
        );

        if (createError) throw createError;

        const result = data as {
          success?: boolean;
          message?: string;
          gross_amount?: number;
          student_id?: string;
          enrollment_id?: string;
        } | null;

        if (!result?.success) {
          throw new Error(
            result?.message || "Student registration was not completed."
          );
        }

        let generatedStudentCode = "";
        let generatedRollNumber = "";

        if (result.student_id) {
          const { data: generatedStudent, error: generatedStudentError } =
            await supabase
              .from("students")
              .select("student_code")
              .eq("id", result.student_id)
              .maybeSingle();

          if (!generatedStudentError && generatedStudent) {
            generatedStudentCode = generatedStudent.student_code ?? "";
          } else if (generatedStudentError) {
            console.error(
              "Unable to retrieve generated student code:",
              generatedStudentError
            );
          }
        }

        if (result.enrollment_id) {
          const {
            data: generatedEnrollment,
            error: generatedEnrollmentError,
          } = await supabase
            .from("enrollments")
            .select("roll_number")
            .eq("id", result.enrollment_id)
            .maybeSingle();

          if (!generatedEnrollmentError && generatedEnrollment) {
            generatedRollNumber =
              generatedEnrollment.roll_number ?? "";
          } else if (generatedEnrollmentError) {
            console.error(
              "Unable to retrieve generated roll number:",
              generatedEnrollmentError
            );
          }
        }

        registrationSuccessMessage =
          `Student registered successfully. ` +
          `Student Code: ${generatedStudentCode || "Check student records"}. ` +
          `Roll Number: ${generatedRollNumber || "Check student records"}. ` +
          `Class fee of ${money(feePreview?.total_fee ?? 0)} ` +
          `and four installments have been assigned.`;
      }

      await loadStudents(institutionId);

      setSuccess(
        editingStudent
          ? "Student, enrollment and available fee details updated successfully."
          : registrationSuccessMessage
      );

      closeForm();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to save student information."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleArchiveStudent(student: Student) {
    if (!institutionId) {
      setError("Institution information is missing.");
      return;
    }

    if (!student.is_withdrawn) {
      setError("Only withdrawn students can be archived.");
      return;
    }

    const confirmed = window.confirm(
      `Move ${student.full_name} (${student.student_code}) to Student History?\n\nThe student will disappear from Student Management, but all enrollment, fee, payment, attendance, examination and guardian records will be preserved. You can review the archived record in Student History.`
    );

    if (!confirmed) return;

    setArchivingStudentId(student.id);
    setError("");
    setSuccess("");

    try {
      const { data, error: archiveError } = await supabase.rpc(
        "archive_institution_student",
        {
          p_institution_id: institutionId,
          p_student_id: student.id,
        }
      );

      if (archiveError) throw archiveError;

      if (data !== true) {
        throw new Error("Unable to archive this student.");
      }

      await loadStudents(institutionId);
      setStatusFilter("all");
      setSuccess(
        `${student.full_name} has been moved to Student History. All records have been preserved.`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to archive this student."
      );
    } finally {
      setArchivingStudentId("");
    }
  }

  async function handleAccountAction(
    student: Student,
    action: "create" | "reset"
  ) {
    if (!institutionId) {
      setError("Institution information is missing.");
      return;
    }

    if (student.is_withdrawn) {
      setError("Withdrawn students cannot have login accounts created or reset.");
      return;
    }

    if (action === "create") {
      if (!student.email?.trim()) {
        setError("Add an email address to this student record first.");
        return;
      }

      if (!student.is_active) {
        setError("Activate this student before creating a login account.");
        return;
      }

      if (student.user_id) {
        setError("This student already has a login account.");
        return;
      }
    } else if (!student.user_id) {
      setError("This student does not have a linked login account.");
      return;
    }

    const confirmed = window.confirm(
      action === "create"
        ? `Create a College Student login account for ${student.full_name} (${student.email})?`
        : `Reset the login password for ${student.full_name}? The previous password will stop working.`
    );

    if (!confirmed) return;

    if (action === "create") {
      setCreatingAccountId(student.id);
    } else {
      setResettingAccountId(student.id);
    }

    setError("");
    setSuccess("");
    setCreatedAccount(null);

    try {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError) throw sessionError;

      if (!session) {
        router.replace("/login");
        return;
      }

      const response = await fetch(
        action === "create"
          ? "/api/admin/students/create"
          : "/api/admin/students/reset-password",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({
            student_id: student.id,
            institution_id: institutionId,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.error ||
            (action === "create"
              ? "Unable to create student login account."
              : "Unable to reset student password.")
        );
      }

      setCreatedAccount({
        studentName: result.student_name,
        email: result.email,
        temporaryPassword: result.temporary_password,
        heading:
          action === "create"
            ? "Student Login Created Successfully"
            : "Student Password Reset Successfully",
      });

      setSuccess(
        action === "create"
          ? `Login account created for ${result.student_name}.`
          : `Login password reset for ${result.student_name}.`
      );

      await loadStudents(institutionId);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to complete the account action."
      );
    } finally {
      setCreatingAccountId("");
      setResettingAccountId("");
    }
  }

  async function handleCopyPassword() {
    if (!createdAccount) return;

    try {
      await navigator.clipboard.writeText(
        createdAccount.temporaryPassword
      );
      setSuccess("Temporary password copied successfully.");
    } catch {
      setError("Unable to copy password. Please copy it manually.");
    }
  }

  async function openInstallments(student: Student) {
    if (!student.fee_record_id) {
      setError("This student has no fee record for the current academic year.");
      return;
    }

    setInstallmentStudent(student);
    setInstallments([]);
    setInstallmentForms([]);
    setInstallmentsLoading(true);
    setError("");

    try {
      const { data, error: queryError } = await supabase
        .from("student_fee_record_installments")
        .select(
          "installment_id, installment_no, due_date, amount_due, amount_paid, balance, status"
        )
        .eq("institution_id", institutionId)
        .eq("student_fee_id", student.fee_record_id)
        .order("installment_no");

      if (queryError) throw queryError;

      const rows = (data ?? []) as Installment[];
      setInstallments(rows);

      setInstallmentForms(
        rows.map((item) => ({
          installment_id: item.installment_id,
          installment_no: item.installment_no,
          due_date: item.due_date,
          amount_due: String(item.amount_due),
          amount_paid: String(item.amount_paid),
        }))
      );
    } catch (err) {
      setInstallmentStudent(null);
      setError(
        err instanceof Error ? err.message : "Unable to load installments."
      );
    } finally {
      setInstallmentsLoading(false);
    }
  }

  async function saveInstallments() {
    if (!installmentStudent?.fee_record_id) return;

    setInstallmentsSaving(true);
    setError("");
    setSuccess("");

    try {
      const payload = installmentForms.map((item) => ({
        installment_id: item.installment_id,
        due_date: item.due_date,
        amount_due: Number(item.amount_due),
      }));

      if (
        payload.some(
          (item) =>
            !item.due_date ||
            !Number.isFinite(item.amount_due) ||
            item.amount_due < 0
        )
      ) {
        throw new Error("Enter valid due dates and non-negative amounts.");
      }

      const { error: updateError } = await supabase.rpc(
        "update_student_fee_installments",
        {
          p_institution_id: institutionId,
          p_student_fee_id: installmentStudent.fee_record_id,
          p_installments: payload,
        }
      );

      if (updateError) throw updateError;

      setSuccess("Installment schedule updated successfully.");

      await loadStudents(institutionId);
      await openInstallments(installmentStudent);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to update installment schedule."
      );
    } finally {
      setInstallmentsSaving(false);
    }
  }

  async function openPayment(student: Student) {
    if (!student.fee_record_id || student.balance_fee <= 0) {
      setError("This student has no outstanding fee balance.");
      return;
    }

    setPaymentStudent(student);
    setPaymentInstallments([]);

    setPaymentForm({
      installment_id: "",
      amount: "",
      payment_mode: "CASH",
      payment_date: getToday(),
      reference_no: "",
    });

    setError("");

    try {
      const { data, error: queryError } = await supabase
        .from("student_fee_record_installments")
        .select(
          "installment_id, installment_no, due_date, amount_due, amount_paid, balance, status"
        )
        .eq("institution_id", institutionId)
        .eq("student_fee_id", student.fee_record_id)
        .gt("balance", 0)
        .order("installment_no");

      if (queryError) throw queryError;

      setPaymentInstallments((data ?? []) as Installment[]);
    } catch (err) {
      setPaymentStudent(null);
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load outstanding installments."
      );
    }
  }

  async function submitPayment(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!paymentStudent?.fee_record_id) return;

    const amount = Number(paymentForm.amount);

    const installment = paymentInstallments.find(
      (item) => item.installment_id === paymentForm.installment_id
    );

    if (!installment) {
      setError("Select an installment before collecting payment.");
      return;
    }

    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Enter a valid payment amount.");
      return;
    }

    if (amount > numberValue(installment.balance)) {
      setError("Payment cannot exceed the selected installment balance.");
      return;
    }

    if (!paymentForm.payment_date) {
      setError("Select a payment date.");
      return;
    }

    setPaymentSaving(true);
    setError("");
    setSuccess("");

    try {
      const { data, error: paymentError } = await supabase.rpc(
        "record_student_fee_payment",
        {
          p_institution_id: institutionId,
          p_student_fee_id: paymentStudent.fee_record_id,
          p_amount: amount,
          p_payment_mode: paymentForm.payment_mode,
          p_installment_id: paymentForm.installment_id,
          p_reference_no: paymentForm.reference_no.trim() || null,
          p_payment_date: paymentForm.payment_date,
        }
      );

      if (paymentError) throw paymentError;

      const result = data as { receipt_no?: string } | null;

      setPaymentStudent(null);

      setSuccess(
        `Payment recorded successfully. ${
          result?.receipt_no
            ? `Receipt: ${result.receipt_no}`
            : "You can view the receipt in Payment History."
        }`
      );

      await loadStudents(institutionId);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to record payment."
      );
    } finally {
      setPaymentSaving(false);
    }
  }

  async function openPaymentHistory(student: Student) {
    if (!student.fee_record_id) {
      setError("This student has no fee record for the current academic year.");
      return;
    }

    setHistoryStudent(student);
    setPayments([]);
    setHistoryLoading(true);
    setError("");

    try {
      const { data, error: queryError } = await supabase
        .from("student_fee_record_payments")
        .select(
          "payment_id, installment_id, receipt_no, payment_date, amount, payment_mode, reference_no"
        )
        .eq("institution_id", institutionId)
        .eq("student_fee_id", student.fee_record_id)
        .order("payment_date", { ascending: false });

      if (queryError) throw queryError;

      setPayments((data ?? []) as Payment[]);
    } catch (err) {
      setHistoryStudent(null);
      setError(
        err instanceof Error ? err.message : "Unable to load payment history."
      );
    } finally {
      setHistoryLoading(false);
    }
  }

  function handleLogout() {
    void supabase.auth.signOut().then(() => router.replace("/login"));
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100">
        <p className="text-slate-600">Loading students...</p>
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
          className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white"
        >
          Sign Out
        </button>
      </header>

      <div className="mx-auto max-w-[1800px] space-y-6 p-5 md:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <a
              href="/admin"
              className="text-sm font-medium text-blue-700 hover:underline"
            >
              ← Back to Dashboard
            </a>

            <h2 className="mt-3 text-2xl font-bold text-slate-800">
              Student Management
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              {institutionName} · {academicYearName}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <a
              href="/admin/student-history"
              className="rounded-lg border border-purple-200 bg-purple-50 px-5 py-3 text-sm font-semibold text-purple-800 hover:bg-purple-100"
            >
              Student History
            </a>
            <button
              onClick={openAddForm}
              className="rounded-lg bg-blue-800 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-900"
            >
              + Add New Student
            </button>
          </div>
        </div>

        {error && (
          <div className="whitespace-pre-wrap rounded-lg bg-red-50 p-4 text-sm text-red-700">
            {error}
            <button
              onClick={() => setError("")}
              className="ml-3 font-bold underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {success && (
          <div
            role="status"
            aria-live="polite"
            className="fixed right-5 top-5 z-[100] flex max-w-md items-start gap-3 rounded-xl border border-green-200 bg-green-50 p-4 text-sm font-medium text-green-800 shadow-xl"
          >
            <span className="text-xl">✓</span>

            <div className="flex-1">
              <p className="font-bold">Success</p>
              <p className="mt-1">{success}</p>
            </div>

            <button
              type="button"
              onClick={() => setSuccess("")}
              aria-label="Dismiss success message"
              className="ml-2 font-bold text-green-800 hover:text-green-950"
            >
              ×
            </button>
          </div>
        )}

        {/* TEMPORARY PASSWORD POP-UP */}
        {createdAccount && (
          <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/60 p-4">
            <section className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
              <div className="flex items-center justify-between border-b pb-4">
                <div>
                  <h3 className="text-xl font-bold text-green-800">
                    {createdAccount.heading}
                  </h3>

                  <p className="mt-1 text-sm text-slate-500">
                    Student login details
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setCreatedAccount(null)}
                  className="text-2xl text-slate-500 hover:text-red-600"
                  aria-label="Close password details"
                >
                  ×
                </button>
              </div>

              <div className="mt-5 rounded-lg bg-green-50 p-4 text-sm text-green-800">
                Save this temporary password securely. The student must
                change it after the next login.
              </div>

              <div className="mt-5 space-y-4">
                <div>
                  <p className="text-xs font-semibold uppercase text-slate-500">
                    Student
                  </p>
                  <p className="mt-1 font-semibold text-slate-800">
                    {createdAccount.studentName}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase text-slate-500">
                    Login Email
                  </p>
                  <p className="mt-1 font-semibold text-slate-800">
                    {createdAccount.email}
                  </p>
                </div>

                <div>
                  <label className="mb-2 block text-xs font-semibold uppercase text-slate-500">
                    Temporary Password
                  </label>

                  <input
                    readOnly
                    value={createdAccount.temporaryPassword}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-4 py-3 font-mono text-lg font-bold"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleCopyPassword}
                  className="w-full rounded-lg bg-blue-800 px-5 py-3 font-semibold text-white hover:bg-blue-900"
                >
                  Copy Password
                </button>
              </div>

              <div className="mt-6 border-t pt-4">
                <button
                  type="button"
                  onClick={() => setCreatedAccount(null)}
                  className="w-full rounded-lg bg-green-700 px-5 py-3 font-semibold text-white hover:bg-green-800"
                >
                  Done
                </button>
              </div>
            </section>
          </div>
        )}

        {/* STUDENT STATISTICS */}
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-xl bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Total Students</p>
            <p className="mt-2 text-3xl font-bold text-slate-800">
              {students.length}
            </p>
          </div>

          <div className="rounded-xl bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Active Students</p>
            <p className="mt-2 text-3xl font-bold text-green-600">
              {activeCount}
            </p>
          </div>

          <div className="rounded-xl bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Inactive Students</p>
            <p className="mt-2 text-3xl font-bold text-red-600">
              {inactiveCount}
            </p>
          </div>

          <div className="rounded-xl bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Withdrawn Students</p>
            <p className="mt-2 text-3xl font-bold text-orange-600">
              {withdrawnCount}
            </p>
          </div>

          <div className="rounded-xl bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Outstanding Fees</p>
            <p className="mt-2 text-2xl font-bold text-orange-600">
              {money(totalOutstanding)}
            </p>
          </div>
        </section>

        {/* STUDENT RECORDS */}
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="space-y-4 border-b p-5">
            <h3 className="font-bold text-slate-800">Student Records</h3>

            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search name, code, email, phone, class or roll number..."
              className={inputClass}
            />

            <div className="grid gap-3 sm:grid-cols-3">
              <select
                value={classFilter}
                onChange={(event) => setClassFilter(event.target.value)}
                className={inputClass}
              >
                <option value="all">All Classes</option>
                {classOptions.map((className) => (
                  <option key={className} value={className}>
                    {className}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                className={inputClass}
              >
                <option value="all">All Student Statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="withdrawn">Withdrawn Students</option>
              </select>

              <select
                value={feeFilter}
                onChange={(event) => setFeeFilter(event.target.value)}
                className={inputClass}
              >
                <option value="all">All Fee Statuses</option>
                <option value="pending">Pending Balance</option>
                <option value="clear">Fees Fully Paid</option>
                <option value="no_record">No Fee Record</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[2200px] text-left text-sm">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-4">Student</th>
                  <th className="px-4 py-4">Class</th>
                  <th className="px-4 py-4">Section</th>
                  <th className="px-4 py-4">Roll No.</th>
                  <th className="px-4 py-4">Total Fee</th>
                  <th className="px-4 py-4">Paid Fee</th>
                  <th className="px-4 py-4">Balance</th>
                  <th className="px-4 py-4">Status</th>
                  <th className="px-4 py-4">Login</th>
                  <th className="px-4 py-4">Student Actions</th>
                  <th className="px-4 py-4">Fee Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {filteredStudents.map((student) => (
                  <tr key={student.id} className="hover:bg-slate-50">
                    <td className="px-4 py-4">
                      <p className="font-semibold text-slate-800">
                        {student.full_name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {student.student_code}
                      </p>
                      <p className="text-xs text-slate-500">
                        {student.email || "No email"}
                      </p>

                      {student.is_withdrawn && student.withdrawn_at && (
                        <p className="mt-1 text-xs text-orange-700">
                          Leaving date: {student.withdrawn_at}
                        </p>
                      )}
                    </td>

                    <td className="px-4 py-4">{student.class_name}</td>
                    <td className="px-4 py-4">{student.section_name}</td>
                    <td className="px-4 py-4">
                      {student.roll_number}
                      {student.is_withdrawn && (
                        <span className="ml-2 text-xs text-orange-700">
                          (Original)
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-4 font-medium">
                      {student.total_fee > 0 ? money(student.total_fee) : "—"}
                    </td>

                    <td className="px-4 py-4 font-medium text-green-700">
                      {student.total_fee > 0 ? money(student.paid_fee) : "—"}
                    </td>

                    <td className="px-4 py-4 font-semibold text-orange-700">
                      {student.total_fee > 0 ? money(student.balance_fee) : "—"}
                    </td>

                    <td className="px-4 py-4">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${
                          student.is_withdrawn
                            ? "bg-orange-100 text-orange-700"
                            : student.is_active
                              ? "bg-green-100 text-green-700"
                              : "bg-red-100 text-red-700"
                        }`}
                      >
                        {student.is_withdrawn
                          ? "Withdrawn"
                          : student.is_active
                            ? "Active"
                            : "Inactive"}
                      </span>
                    </td>

                    <td className="px-4 py-4">
                      {student.is_withdrawn ? (
                        <span className="rounded-full bg-orange-100 px-3 py-1 text-xs font-semibold text-orange-700">
                          Withdrawn
                        </span>
                      ) : student.user_id ? (
                        <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-700">
                          Linked
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleAccountAction(student, "create")}
                          disabled={
                            creatingAccountId === student.id ||
                            !student.is_active
                          }
                          className="whitespace-nowrap rounded-lg bg-blue-800 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40"
                        >
                          {creatingAccountId === student.id
                            ? "Creating..."
                            : "Create Login"}
                        </button>
                      )}
                    </td>

                    <td className="px-4 py-4">
                      <div className="flex flex-wrap gap-3">
                        {student.is_withdrawn ? (
                          <button
                            type="button"
                            onClick={() => handleReactivateStudent(student)}
                            disabled={reactivatingStudentId === student.id}
                            className="font-semibold text-green-700 hover:underline disabled:opacity-40"
                          >
                            {reactivatingStudentId === student.id
                              ? "Reactivating..."
                              : "Reactivate"}
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditForm(student)}
                              className="font-semibold text-blue-700 hover:underline"
                            >
                              Edit
                            </button>

                            {student.user_id && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleAccountAction(student, "reset")
                                }
                                disabled={resettingAccountId === student.id}
                                className="font-semibold text-orange-700 hover:underline disabled:opacity-40"
                              >
                                {resettingAccountId === student.id
                                  ? "Resetting..."
                                  : "Reset Password"}
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => openWithdrawalModal(student)}
                              className="font-semibold text-orange-700 hover:underline"
                            >
                              Withdraw
                            </button>
                          </>
                        )}

                        {student.is_withdrawn && (
                          <button
                            type="button"
                            onClick={() => handleArchiveStudent(student)}
                            disabled={archivingStudentId === student.id}
                            className="font-semibold text-purple-700 hover:underline disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            {archivingStudentId === student.id
                              ? "Archiving..."
                              : "Archive"}
                          </button>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-4">
                      <div className="flex min-w-[150px] flex-col items-start gap-2">
                        <button
                          type="button"
                          onClick={() => openPayment(student)}
                          disabled={
                            !student.fee_record_id ||
                            student.balance_fee <= 0
                          }
                          title={
                            !student.fee_record_id
                              ? "No fee record available"
                              : student.balance_fee <= 0
                                ? "No outstanding balance"
                                : "Collect fee payment"
                          }
                          className="rounded-lg bg-green-700 px-4 py-2 text-xs font-bold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
                        >
                          Pay Fee
                        </button>

                        <button
                          type="button"
                          onClick={() => openInstallments(student)}
                          disabled={!student.fee_record_id}
                          className="font-semibold text-blue-700 hover:underline disabled:text-slate-400"
                        >
                          Installments
                        </button>

                        <button
                          type="button"
                          onClick={() => openPaymentHistory(student)}
                          disabled={!student.fee_record_id}
                          className="font-semibold text-purple-700 hover:underline disabled:text-slate-400"
                        >
                          Payment History
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}

                {filteredStudents.length === 0 && (
                  <tr>
                    <td
                      colSpan={11}
                      className="px-5 py-12 text-center text-slate-500"
                    >
                      No matching student records found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="border-t px-5 py-4 text-sm text-slate-500">
            Showing {filteredStudents.length} of {students.length} students
          </div>
        </section>
      </div>

      {/* WITHDRAW STUDENT MODAL */}
      {withdrawalStudent && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4">
          <section className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-4">
              <div>
                <h3 className="text-xl font-bold text-slate-800">
                  Withdraw Student
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  {withdrawalStudent.full_name} ·{" "}
                  {withdrawalStudent.student_code}
                </p>
              </div>

              <button
                type="button"
                onClick={closeWithdrawalModal}
                disabled={!!withdrawingStudentId}
                className="text-2xl text-slate-500 hover:text-red-600"
              >
                ×
              </button>
            </div>

            <div className="mt-5 rounded-lg bg-orange-50 p-4 text-sm text-orange-800">
              Withdrawing this student will preserve their existing academic
              and fee history. The student's current-year enrollment will be
              marked as withdrawn, and the remaining active students in the
              same class and section will receive consecutive Roll Numbers.
            </div>

            <div className="mt-5 rounded-lg border border-slate-200 p-4">
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-slate-500">Class</p>
                  <p className="mt-1 font-semibold text-slate-800">
                    {withdrawalStudent.class_name}
                  </p>
                </div>

                <div>
                  <p className="text-slate-500">Section</p>
                  <p className="mt-1 font-semibold text-slate-800">
                    {withdrawalStudent.section_name}
                  </p>
                </div>

                <div>
                  <p className="text-slate-500">Current Roll Number</p>
                  <p className="mt-1 font-semibold text-slate-800">
                    {withdrawalStudent.roll_number}
                  </p>
                </div>

                <div>
                  <p className="text-slate-500">Outstanding Fee</p>
                  <p className="mt-1 font-semibold text-orange-700">
                    {money(withdrawalStudent.balance_fee)}
                  </p>
                </div>
              </div>
            </div>

            <form onSubmit={handleWithdrawStudent} className="mt-5 space-y-4">
              <div>
                <label className={labelClass}>Leaving Date *</label>
                <input
                  required
                  type="date"
                  max={today}
                  value={withdrawalDate}
                  onChange={(event) => setWithdrawalDate(event.target.value)}
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>Withdrawal Reason</label>
                <select
                  value={withdrawalReason}
                  onChange={(event) => setWithdrawalReason(event.target.value)}
                  className={inputClass}
                >
                  <option value="">Select reason (optional)</option>
                  <option value="Parent Request">Parent Request</option>
                  <option value="Transfer to Another Institution">
                    Transfer to Another Institution
                  </option>
                  <option value="Relocation">Relocation</option>
                  <option value="Course Completed">Course Completed</option>
                  <option value="Personal Reasons">Personal Reasons</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div>
                <label className={labelClass}>Remarks (Optional)</label>
                <textarea
                  rows={3}
                  value={withdrawalRemarks}
                  onChange={(event) => setWithdrawalRemarks(event.target.value)}
                  placeholder="Enter any additional withdrawal details..."
                  className={inputClass}
                />
              </div>

              <div className="flex flex-wrap gap-3 border-t pt-4">
                <button
                  type="submit"
                  disabled={!!withdrawingStudentId}
                  className="rounded-lg bg-orange-700 px-5 py-3 font-semibold text-white hover:bg-orange-800 disabled:opacity-50"
                >
                  {withdrawingStudentId
                    ? "Processing Withdrawal..."
                    : "Confirm Withdrawal"}
                </button>

                <button
                  type="button"
                  onClick={closeWithdrawalModal}
                  disabled={!!withdrawingStudentId}
                  className="rounded-lg border border-slate-300 px-5 py-3 font-medium text-slate-700"
                >
                  Cancel
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* ADD / EDIT STUDENT */}
      {showForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) closeForm();
          }}
        >
          <section className="max-h-[94vh] w-full max-w-5xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h3 className="text-xl font-bold text-slate-800">
                  {editingStudent ? "Edit Student" : "Register New Student"}
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  Manage personal, enrollment and fee information.
                </p>
              </div>

              <button
                onClick={closeForm}
                type="button"
                disabled={saving}
                className="text-2xl text-slate-500 hover:text-red-600"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-6">
              <div>
                <h4 className="mb-3 font-bold text-slate-800">
                  Personal Information
                </h4>

                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <label className={labelClass}>Student Code</label>

                    {editingStudent ? (
                      <input
                        required
                        value={form.student_code}
                        onChange={(event) =>
                          setForm({ ...form, student_code: event.target.value })
                        }
                        className={inputClass}
                      />
                    ) : (
                      <>
                        <input
                          readOnly
                          value="Generated automatically on save"
                          className={`${inputClass} cursor-not-allowed bg-slate-100 text-slate-500`}
                        />
                        <p className="mt-1 text-xs text-slate-500">
                          Student Code will be assigned automatically when
                          you register this student.
                        </p>
                      </>
                    )}
                  </div>

                  <div>
                    <label className={labelClass}>Full Name *</label>
                    <input
                      required
                      value={form.full_name}
                      onChange={(event) =>
                        setForm({ ...form, full_name: event.target.value })
                      }
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className={labelClass}>Date of Birth</label>
                    <input
                      type="date"
                      value={form.date_of_birth}
                      onChange={(event) =>
                        setForm({ ...form, date_of_birth: event.target.value })
                      }
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className={labelClass}>Admission Date *</label>
                    <input
                      required
                      type="date"
                      value={form.admission_date}
                      onChange={(event) =>
                        setForm({ ...form, admission_date: event.target.value })
                      }
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className={labelClass}>Email Address</label>
                    <input
                      type="email"
                      value={form.email}
                      onChange={(event) =>
                        setForm({ ...form, email: event.target.value })
                      }
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className={labelClass}>Phone Number</label>
                    <input
                      type="tel"
                      value={form.phone}
                      onChange={(event) =>
                        setForm({ ...form, phone: event.target.value })
                      }
                      className={inputClass}
                    />
                  </div>
                </div>
              </div>

              {!editingStudent && (
                <div className="border-t pt-5">
                  <h4 className="mb-3 font-bold text-slate-800">
                    Enrollment Information
                  </h4>

                  {!academicYearId ? (
                    <p className="text-sm text-orange-700">
                      No current academic year is configured. Please configure
                      the current academic year before registering students.
                    </p>
                  ) : (
                    <div className="grid gap-4 md:grid-cols-3">
                      <div>
                        <label className={labelClass}>Class *</label>
                        <select
                          required
                          value={form.class_id}
                          onChange={(event) =>
                            setForm({
                              ...form,
                              class_id: event.target.value,
                              section_id: "",
                            })
                          }
                          className={inputClass}
                        >
                          <option value="">Select Class</option>
                          {classes.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className={labelClass}>Section</label>
                        <select
                          value={form.section_id}
                          onChange={(event) =>
                            setForm({
                              ...form,
                              section_id: event.target.value,
                            })
                          }
                          className={inputClass}
                        >
                          <option value="">No Section</option>
                          {availableSections.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className={labelClass}>Roll Number</label>
                        <input
                          readOnly
                          value="Generated automatically on save"
                          className={`${inputClass} cursor-not-allowed bg-slate-100 text-slate-500`}
                        />
                        <p className="mt-1 text-xs text-slate-500">
                          Roll Number will be assigned automatically for the
                          selected class and section.
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {!editingStudent && (
                <div className="border-t pt-5">
                  <h4 className="mb-3 font-bold text-slate-800">
                    Automatic Class Fee Assignment
                  </h4>

                  <p className="mb-4 text-sm text-slate-500">
                    The fee amounts below are loaded from Fee Management for
                    the selected class and current academic year. They are
                    automatically assigned when you register the student.
                  </p>

                  {!form.class_id ? (
                    <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">
                      Select a class to view its fee structure.
                    </p>
                  ) : feePreviewLoading ? (
                    <p className="rounded-lg bg-blue-50 p-4 text-sm text-blue-700">
                      Loading class fee structure...
                    </p>
                  ) : feePreviewError ? (
                    <p className="rounded-lg bg-red-50 p-4 text-sm text-red-700">
                      {feePreviewError}
                    </p>
                  ) : feePreview ? (
                    <>
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {[
                          ["Admission Fee", feePreview.admission_fee],
                          ["Tuition Fee", feePreview.tuition_fee],
                          ["Annual Fee", feePreview.annual_fee],
                          ["Examination Fee", feePreview.exam_fee],
                          ["Activity & Other Fee", feePreview.other_fee],
                          ["Transport Fee", 0],
                        ].map(([label, amount]) => (
                          <div
                            key={String(label)}
                            className="rounded-lg border border-slate-200 bg-slate-50 p-4"
                          >
                            <p className="text-xs text-slate-500">
                              {label}
                            </p>
                            <p className="mt-1 font-bold text-slate-800">
                              {money(Number(amount))}
                            </p>
                          </div>
                        ))}
                      </div>

                      <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <p className="text-sm font-semibold text-blue-800">
                              Total Annual Fee
                            </p>
                            <p className="mt-1 text-xs text-blue-700">
                              Four fresh installments will be created from
                              the admission date. No old overdue installments
                              will be applied.
                            </p>
                          </div>

                          <p className="text-2xl font-bold text-blue-900">
                            {money(feePreview.total_fee)}
                          </p>
                        </div>
                      </div>
                    </>
                  ) : null}
                </div>
              )}

              {editingStudent && (
                <>
                  <div className="border-t pt-5">
                    <h4 className="mb-3 font-bold text-slate-800">
                      Enrollment Information
                    </h4>

                    {!academicYearId ? (
                      <p className="text-sm text-orange-700">
                        No current academic year is configured. Enrollment
                        cannot be edited.
                      </p>
                    ) : !editingStudent.enrollment_id ? (
                      <p className="text-sm text-orange-700">
                        This student has no enrollment for the current academic
                        year. Enrollment editing is unavailable here.
                      </p>
                    ) : (
                      <div className="grid gap-4 md:grid-cols-3">
                        <div>
                          <label className={labelClass}>Class</label>
                          <select
                            value={form.class_id}
                            onChange={(event) =>
                              setForm({
                                ...form,
                                class_id: event.target.value,
                                section_id: "",
                              })
                            }
                            className={inputClass}
                          >
                            <option value="">Select Class</option>
                            {classes.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className={labelClass}>Section</label>
                          <select
                            value={form.section_id}
                            onChange={(event) =>
                              setForm({
                                ...form,
                                section_id: event.target.value,
                              })
                            }
                            className={inputClass}
                          >
                            <option value="">No Section</option>
                            {availableSections.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className={labelClass}>Roll Number</label>
                          <input
                            value={form.roll_number}
                            onChange={(event) =>
                              setForm({
                                ...form,
                                roll_number: event.target.value,
                              })
                            }
                            className={inputClass}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="border-t pt-5">
                    <h4 className="mb-3 font-bold text-slate-800">
                      Fee Structure
                    </h4>

                    {!editingStudent.fee_record_id ? (
                      <p className="text-sm text-orange-700">
                        No current-year fee record is available for this
                        student.
                      </p>
                    ) : (
                      <>
                        <div className="grid gap-4 md:grid-cols-3">
                          {(
                            [
                              ["Admission Fee", "admission_fee"],
                              ["Tuition Fee", "tuition_fee"],
                              ["Annual Fee", "annual_fee"],
                              ["Exam Fee", "exam_fee"],
                              ["Other Fee", "other_fee"],
                              ["Transport Fee", "transport_fee"],
                            ] as const
                          ).map(([label, key]) => (
                            <div key={key}>
                              <label className={labelClass}>
                                {label} (₹)
                              </label>

                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={form[key]}
                                onChange={(event) =>
                                  setForm({
                                    ...form,
                                    [key]: event.target.value,
                                  })
                                }
                                className={inputClass}
                              />
                            </div>
                          ))}
                        </div>

                        <div className="mt-4 max-w-md">
                          <label className={labelClass}>Discount</label>
                          <select
                            value={form.discount_type}
                            onChange={(event) =>
                              setForm({
                                ...form,
                                discount_type: event.target.value,
                              })
                            }
                            className={inputClass}
                          >
                            <option value="NONE">No Discount</option>
                            <option value="MERIT_SCHOLARSHIP_15PCT">
                              Merit Scholarship (15% of tuition)
                            </option>
                            <option value="SIBLING_DISCOUNT_10PCT">
                              Sibling Discount (10% of tuition)
                            </option>
                          </select>
                        </div>

                        <div className="mt-4 rounded-lg bg-blue-50 p-3 text-sm text-blue-800">
                          Current fee: {money(editingStudent.total_fee)} ·
                          Paid: {money(editingStudent.paid_fee)} · Balance:{" "}
                          {money(editingStudent.balance_fee)}

                          <p className="mt-1 text-xs">
                            Saving a fee change automatically redistributes
                            the outstanding balance across existing unpaid
                            installments.
                          </p>
                        </div>
                      </>
                    )}
                  </div>

                  <div className="border-t pt-5">
                    <label className={labelClass}>Student Status</label>
                    <select
                      value={form.is_active ? "active" : "inactive"}
                      onChange={(event) =>
                        setForm({
                          ...form,
                          is_active: event.target.value === "active",
                        })
                      }
                      className="max-w-sm rounded-lg border border-slate-300 px-4 py-3"
                    >
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                    </select>
                  </div>
                </>
              )}

              <div className="flex flex-wrap gap-3 border-t pt-5">
                <button
                  type="submit"
                  disabled={
                    saving ||
                    (!editingStudent &&
                      (!feePreview || feePreviewLoading || !!feePreviewError))
                  }
                  className="rounded-lg bg-blue-800 px-6 py-3 font-semibold text-white hover:bg-blue-900 disabled:opacity-50"
                >
                  {saving
                    ? "Saving..."
                    : editingStudent
                      ? "Save All Changes"
                      : "Register Student"}
                </button>

                <button
                  type="button"
                  onClick={closeForm}
                  disabled={saving}
                  className="rounded-lg border border-slate-300 px-6 py-3 font-medium text-slate-700"
                >
                  Cancel
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* INSTALLMENT EDITOR */}
      {installmentStudent && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4">
          <section className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xl font-bold text-slate-800">
                  Installment Management
                </h3>
                <p className="text-sm text-slate-500">
                  {installmentStudent.full_name} ·{" "}
                  {installmentStudent.student_code}
                </p>
              </div>

              <button
                onClick={() => setInstallmentStudent(null)}
                className="text-2xl text-slate-500"
              >
                ×
              </button>
            </div>

            {installmentsLoading ? (
              <p className="py-10 text-center text-slate-500">
                Loading installments...
              </p>
            ) : installments.length === 0 ? (
              <p className="py-10 text-center text-slate-500">
                No installments found.
              </p>
            ) : (
              <>
                <div className="mt-5 overflow-x-auto">
                  <table className="w-full min-w-[700px] text-sm">
                    <thead className="bg-slate-50 text-left text-slate-600">
                      <tr>
                        <th className="p-3">Installment</th>
                        <th className="p-3">Due Date</th>
                        <th className="p-3">Amount Due</th>
                        <th className="p-3">Already Paid</th>
                        <th className="p-3">Balance</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y">
                      {installmentForms.map((item, index) => {
                        const original = installments.find(
                          (row) =>
                            row.installment_id === item.installment_id
                        );

                        const paid = numberValue(original?.amount_paid);
                        const due = Number(item.amount_due) || 0;

                        return (
                          <tr key={item.installment_id}>
                            <td className="p-3 font-medium">
                              {item.installment_no}
                            </td>

                            <td className="p-3">
                              <input
                                type="date"
                                value={item.due_date}
                                onChange={(event) =>
                                  setInstallmentForms((current) =>
                                    current.map((row, i) =>
                                      i === index
                                        ? {
                                            ...row,
                                            due_date: event.target.value,
                                          }
                                        : row
                                    )
                                  )
                                }
                                className={inputClass}
                              />
                            </td>

                            <td className="p-3">
                              <input
                                type="number"
                                min={paid}
                                step="0.01"
                                value={item.amount_due}
                                onChange={(event) =>
                                  setInstallmentForms((current) =>
                                    current.map((row, i) =>
                                      i === index
                                        ? {
                                            ...row,
                                            amount_due: event.target.value,
                                          }
                                        : row
                                    )
                                  )
                                }
                                className={inputClass}
                              />
                            </td>

                            <td className="p-3 text-green-700">
                              {money(paid)}
                            </td>

                            <td className="p-3 font-semibold text-orange-700">
                              {money(Math.max(0, due - paid))}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <p className="mt-3 text-xs text-slate-500">
                  You can edit existing installment dates and amounts. The
                  total installment amount and paid amount must still match
                  the student's fee record. Installments cannot be added or
                  deleted from this screen.
                </p>

                <div className="mt-5 flex flex-wrap gap-3">
                  <button
                    onClick={saveInstallments}
                    disabled={installmentsSaving}
                    className="rounded-lg bg-blue-800 px-5 py-3 font-semibold text-white disabled:opacity-50"
                  >
                    {installmentsSaving
                      ? "Saving..."
                      : "Save Installments"}
                  </button>

                  <button
                    onClick={() => setInstallmentStudent(null)}
                    className="rounded-lg border px-5 py-3"
                  >
                    Close
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* COLLECT PAYMENT */}
      {paymentStudent && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4">
          <section className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xl font-bold text-slate-800">
                  Collect Fee Payment
                </h3>
                <p className="text-sm text-slate-500">
                  {paymentStudent.full_name} · {paymentStudent.student_code}
                </p>
              </div>

              <button
                onClick={() => setPaymentStudent(null)}
                className="text-2xl text-slate-500"
              >
                ×
              </button>
            </div>

            <div className="mt-4 rounded-lg bg-orange-50 p-4">
              <p className="text-sm text-orange-800">
                Total Outstanding Balance
              </p>
              <p className="mt-1 text-2xl font-bold text-orange-800">
                {money(paymentStudent.balance_fee)}
              </p>
            </div>

            <form onSubmit={submitPayment} className="mt-5 space-y-4">
              <div>
                <label className={labelClass}>Select Installment *</label>

                <select
                  required
                  value={paymentForm.installment_id}
                  onChange={(event) =>
                    setPaymentForm({
                      ...paymentForm,
                      installment_id: event.target.value,
                      amount: "",
                    })
                  }
                  className={inputClass}
                >
                  <option value="">Choose outstanding installment</option>

                  {paymentInstallments.map((item) => (
                    <option
                      key={item.installment_id}
                      value={item.installment_id}
                    >
                      Installment {item.installment_no} · Due {item.due_date} ·
                      Balance {money(numberValue(item.balance))}
                    </option>
                  ))}
                </select>
              </div>

              {selectedPaymentInstallment && (
                <div className="rounded-lg bg-slate-50 p-3 text-sm">
                  <p>
                    Installment balance:{" "}
                    <strong>
                      {money(numberValue(selectedPaymentInstallment.balance))}
                    </strong>
                  </p>

                  <p className="mt-1 text-xs text-slate-500">
                    Due date: {selectedPaymentInstallment.due_date}
                  </p>
                </div>
              )}

              <div>
                <label className={labelClass}>Payment Amount (₹) *</label>

                <input
                  required
                  type="number"
                  min="0.01"
                  max={
                    selectedPaymentInstallment
                      ? numberValue(selectedPaymentInstallment.balance)
                      : undefined
                  }
                  step="0.01"
                  value={paymentForm.amount}
                  onChange={(event) =>
                    setPaymentForm({
                      ...paymentForm,
                      amount: event.target.value,
                    })
                  }
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>Payment Mode *</label>

                <select
                  value={paymentForm.payment_mode}
                  onChange={(event) =>
                    setPaymentForm({
                      ...paymentForm,
                      payment_mode: event.target.value as PaymentMode,
                    })
                  }
                  className={inputClass}
                >
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="CARD">Card</option>
                  <option value="CHEQUE">Cheque</option>
                </select>
              </div>

              <div>
                <label className={labelClass}>Payment Date *</label>

                <input
                  required
                  type="date"
                  value={paymentForm.payment_date}
                  onChange={(event) =>
                    setPaymentForm({
                      ...paymentForm,
                      payment_date: event.target.value,
                    })
                  }
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>
                  Transaction / Reference Number
                </label>

                <input
                  value={paymentForm.reference_no}
                  onChange={(event) =>
                    setPaymentForm({
                      ...paymentForm,
                      reference_no: event.target.value,
                    })
                  }
                  placeholder="Optional"
                  className={inputClass}
                />
              </div>

              <div className="flex flex-wrap gap-3 border-t pt-4">
                <button
                  type="submit"
                  disabled={
                    paymentSaving || paymentInstallments.length === 0
                  }
                  className="rounded-lg bg-green-700 px-5 py-3 font-semibold text-white disabled:opacity-50"
                >
                  {paymentSaving ? "Recording..." : "Record Payment"}
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentStudent(null)}
                  className="rounded-lg border px-5 py-3"
                >
                  Cancel
                </button>
              </div>

              {paymentInstallments.length === 0 && (
                <p className="text-sm text-orange-700">
                  No installment with an outstanding balance is available.
                </p>
              )}
            </form>
          </section>
        </div>
      )}

      {/* PAYMENT HISTORY */}
      {historyStudent && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4">
          <section className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xl font-bold text-slate-800">
                  Payment History
                </h3>
                <p className="text-sm text-slate-500">
                  {historyStudent.full_name} · {historyStudent.student_code}
                </p>
              </div>

              <button
                onClick={() => setHistoryStudent(null)}
                className="text-2xl text-slate-500"
              >
                ×
              </button>
            </div>

            {historyLoading ? (
              <p className="py-10 text-center text-slate-500">
                Loading payment history...
              </p>
            ) : (
              <div className="mt-5 overflow-x-auto">
                <table className="w-full min-w-[650px] text-left text-sm">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="p-3">Receipt No.</th>
                      <th className="p-3">Date</th>
                      <th className="p-3">Amount</th>
                      <th className="p-3">Mode</th>
                      <th className="p-3">Reference</th>
                      <th className="p-3">Receipt</th>
                    </tr>
                  </thead>

                  <tbody className="divide-y">
                    {payments.map((payment) => (
                      <tr key={payment.payment_id}>
                        <td className="p-3 font-semibold">
                          {payment.receipt_no || "—"}
                        </td>

                        <td className="p-3">{payment.payment_date}</td>

                        <td className="p-3 font-semibold text-green-700">
                          {money(numberValue(payment.amount))}
                        </td>

                        <td className="p-3">
                          {payment.payment_mode.replace(/_/g, " ")}
                        </td>

                        <td className="p-3">
                          {payment.reference_no || "—"}
                        </td>

                        <td className="p-3">
                          <button
                            onClick={() => setReceiptPayment(payment)}
                            className="font-semibold text-blue-700 hover:underline"
                          >
                            Print Receipt
                          </button>
                        </td>
                      </tr>
                    ))}

                    {payments.length === 0 && (
                      <tr>
                        <td
                          colSpan={6}
                          className="p-8 text-center text-slate-500"
                        >
                          No payment records found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* PRINTABLE RECEIPT */}
      {receiptPayment && historyStudent && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4">
          <section className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-2xl">
            <div className="print-receipt">
              <div className="border-b pb-4 text-center">
                <Image
                  src="/edify-logo.png"
                  alt="Edify"
                  width={130}
                  height={55}
                  className="mx-auto h-12 w-auto object-contain"
                />

                <h2 className="mt-3 text-xl font-bold text-slate-800">
                  FEE PAYMENT RECEIPT
                </h2>

                <p className="mt-1 text-sm text-slate-500">
                  {institutionName}
                </p>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-xs text-slate-500">Receipt Number</p>
                  <p className="mt-1 font-bold">
                    {receiptPayment.receipt_no || "—"}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-slate-500">Payment Date</p>
                  <p className="mt-1 font-semibold">
                    {receiptPayment.payment_date}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-slate-500">Student Name</p>
                  <p className="mt-1 font-semibold">
                    {historyStudent.full_name}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-slate-500">Admission Number</p>
                  <p className="mt-1 font-semibold">
                    {historyStudent.student_code}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-slate-500">Class / Section</p>
                  <p className="mt-1 font-semibold">
                    {historyStudent.class_name} / {historyStudent.section_name}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-slate-500">Payment Mode</p>
                  <p className="mt-1 font-semibold">
                    {receiptPayment.payment_mode.replace(/_/g, " ")}
                  </p>
                </div>
              </div>

              <div className="mt-6 rounded-lg border p-4">
                <p className="text-sm text-slate-500">Amount Received</p>

                <p className="mt-1 text-3xl font-bold text-green-700">
                  {money(numberValue(receiptPayment.amount))}
                </p>

                {receiptPayment.reference_no && (
                  <p className="mt-2 text-xs text-slate-500">
                    Reference: {receiptPayment.reference_no}
                  </p>
                )}
              </div>

              <p className="mt-8 text-center text-xs text-slate-500">
                This is a computer-generated fee receipt.
              </p>
            </div>

            <div className="mt-5 flex flex-wrap gap-3 border-t pt-4 print:hidden">
              <button
                onClick={() => window.print()}
                className="rounded-lg bg-blue-800 px-5 py-3 font-semibold text-white"
              >
                Print Receipt
              </button>

              <button
                onClick={() => setReceiptPayment(null)}
                className="rounded-lg border px-5 py-3"
              >
                Close
              </button>
            </div>
          </section>
        </div>
      )}

      <style jsx global>{`
        @media print {
          body * {
            visibility: hidden !important;
          }

          .print-receipt,
          .print-receipt * {
            visibility: visible !important;
          }

          .print-receipt {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            padding: 24px !important;
            background: white !important;
            color: black !important;
          }

          @page {
            size: A4;
            margin: 15mm;
          }
        }
      `}</style>
    </main>
  );
}
