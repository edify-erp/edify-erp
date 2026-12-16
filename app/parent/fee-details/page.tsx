
"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Row = Record<string, any>;

type Student = {
  id: string;
  name: string;
  code: string;
  className: string;
};

type FeeRecord = Row & {
  student_fee_id: string;
};

type Payment = Row & {
  payment_id: string;
  student_fee_id: string;
};

type Instalment = Row & {
  installment_id: string;
  student_fee_id: string;
};

const money = (value: unknown) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(value ?? 0));

const formatDate = (value: unknown) => {
  if (!value) return "—";

  const date = new Date(String(value));

  if (Number.isNaN(date.getTime())) return String(value);

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const getStudentName = (student: Row) =>
  student.full_name ||
  student.student_name ||
  student.name ||
  "Student";

const getStudentCode = (student: Row) =>
  student.admission_number ||
  student.student_code ||
  student.admission_no ||
  "";

const getAcademicYearName = (year: Row) =>
  year.name ||
  year.academic_year ||
  year.year_name ||
  year.title ||
  "Academic Year";

const getStatusStyle = (status: unknown) => {
  const value = String(status ?? "").toLowerCase().trim();

  if (
    value.includes("unpaid") ||
    value.includes("pending") ||
    value.includes("overdue")
  ) {
    return "bg-rose-50 text-rose-700";
  }

  if (value.includes("partial")) {
    return "bg-amber-50 text-amber-700";
  }

  if (value === "paid" || value === "fully paid") {
    return "bg-emerald-50 text-emerald-700";
  }

  return "bg-slate-100 text-slate-700";
};

const feeHeads = [
  { key: "admission_fee", label: "Admission Fee" },
  { key: "tuition_fee", label: "Tuition Fee" },
  { key: "annual_fee", label: "Annual Fee" },
  { key: "exam_fee", label: "Examination Fee" },
  { key: "computer_fee", label: "Computer Fee" },
  { key: "library_fee", label: "Library Fee" },
  { key: "activity_fee", label: "Activity Fee" },
  { key: "transport_fee", label: "Transport Fee" },
  { key: "other_fee", label: "Other Fee" },
];

export default function ParentFeeDetailsPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [parentName, setParentName] = useState("Parent");

  const [students, setStudents] = useState<Student[]>([]);
  const [academicYears, setAcademicYears] = useState<Row[]>([]);
  const [feeRecords, setFeeRecords] = useState<FeeRecord[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [instalments, setInstalments] = useState<Instalment[]>([]);

  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [selectedYearId, setSelectedYearId] = useState("");

  // Demo checkout state only. This flow deliberately does not write to Supabase.
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [paymentTargetId, setPaymentTargetId] = useState("");
  const [demoInstallmentId, setDemoInstallmentId] = useState("");
  const [demoAmount, setDemoAmount] = useState("");
  const [demoPaymentMode, setDemoPaymentMode] = useState("UPI");
  const [demoPaymentStatus, setDemoPaymentStatus] = useState<
    "idle" | "success" | "cancelled"
  >("idle");
  const [demoReference, setDemoReference] = useState("");

  const loadFeeDetails = useCallback(async () => {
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
        .select("*")
        .eq("id", user.id)
        .maybeSingle();

      if (profileError) throw profileError;

      if (profile?.must_change_password) {
        router.replace("/change-password");
        return;
      }

      setParentName(
        profile?.full_name ||
          profile?.name ||
          user.email ||
          "Parent"
      );

      const { data: memberships, error: membershipError } =
        await supabase
          .from("institution_memberships")
          .select("institution_id")
          .eq("user_id", user.id)
          .eq("role", "parent");

      if (membershipError) throw membershipError;

      if (!memberships || memberships.length !== 1) {
        throw new Error(
          "Your parent account must have exactly one institution membership."
        );
      }

      const institutionId = memberships[0].institution_id;

      const { data: guardianRows, error: guardianError } =
        await supabase
          .from("guardians")
          .select("id")
          .eq("institution_id", institutionId)
          .eq("user_id", user.id);

      if (guardianError) throw guardianError;

      const guardianIds = (guardianRows ?? []).map(
        (guardian: Row) => guardian.id
      );

      if (guardianIds.length === 0) {
        setStudents([]);
        setAcademicYears([]);
        setFeeRecords([]);
        setPayments([]);
        setInstalments([]);
        setSelectedStudentId("");
        setSelectedYearId("");
        return;
      }

      const { data: guardianLinks, error: linksError } =
        await supabase
          .from("student_guardians")
          .select("student_id")
          .eq("institution_id", institutionId)
          .in("guardian_id", guardianIds);

      if (linksError) throw linksError;

      const studentIds = [
        ...new Set(
          (guardianLinks ?? [])
            .map((link: Row) => link.student_id)
            .filter(Boolean)
        ),
      ];

      if (studentIds.length === 0) {
        setStudents([]);
        setAcademicYears([]);
        setFeeRecords([]);
        setPayments([]);
        setInstalments([]);
        setSelectedStudentId("");
        setSelectedYearId("");
        return;
      }

      const [studentsResult, yearsResult, feeRecordsResult] =
        await Promise.all([
          supabase
            .from("students")
            .select("*")
            .eq("institution_id", institutionId)
            .in("id", studentIds),

          supabase
            .from("academic_years")
            .select("*")
            .eq("institution_id", institutionId),

          supabase
            .from("student_fee_records")
            .select("*")
            .eq("institution_id", institutionId)
            .in("student_id", studentIds)
            .order("created_at", { ascending: false }),
        ]);

      if (studentsResult.error) throw studentsResult.error;
      if (yearsResult.error) throw yearsResult.error;
      if (feeRecordsResult.error) throw feeRecordsResult.error;

      const studentRows = studentsResult.data ?? [];
      const yearRows = yearsResult.data ?? [];
      const feeRows = (feeRecordsResult.data ?? []) as FeeRecord[];

      // Use the actual students column: current_class_id.
      const classIds = [
        ...new Set(
          studentRows
            .map((student: Row) => student.current_class_id)
            .filter(Boolean)
        ),
      ];

      let classRows: Row[] = [];

      if (classIds.length > 0) {
        const { data, error: classesError } = await supabase
          .from("classes")
          .select("id, name")
          .eq("institution_id", institutionId)
          .in("id", classIds);

        if (classesError) throw classesError;
        classRows = data ?? [];
      }

      const classMap = new Map(
        classRows.map((item: Row) => [
          item.id,
          item.name || "",
        ])
      );

      const formattedStudents: Student[] = studentRows.map(
        (student: Row) => ({
          id: student.id,
          name: getStudentName(student),
          code: getStudentCode(student),
          className:
            classMap.get(student.current_class_id) || "",
        })
      );

      const feeIds = feeRows
        .map((record) => record.student_fee_id)
        .filter(Boolean);

      let paymentRows: Payment[] = [];
      let instalmentRows: Instalment[] = [];

      if (feeIds.length > 0) {
        const [paymentsResult, instalmentsResult] =
          await Promise.all([
            supabase
              .from("student_fee_record_payments")
              .select("*")
              .eq("institution_id", institutionId)
              .in("student_fee_id", feeIds)
              .order("payment_date", { ascending: false }),

            supabase
              .from("student_fee_record_installments")
              .select("*")
              .eq("institution_id", institutionId)
              .in("student_fee_id", feeIds)
              .order("installment_no", { ascending: true }),
          ]);

        if (paymentsResult.error) throw paymentsResult.error;
        if (instalmentsResult.error) throw instalmentsResult.error;

        paymentRows = (paymentsResult.data ?? []) as Payment[];
        instalmentRows = (instalmentsResult.data ?? []) as Instalment[];
      }

      setStudents(formattedStudents);
      setAcademicYears(yearRows);
      setFeeRecords(feeRows);
      setPayments(paymentRows);
      setInstalments(instalmentRows);

      const params = new URLSearchParams(window.location.search);
      const requestedStudent = params.get("student");

      const initialStudent =
        requestedStudent &&
        formattedStudents.some(
          (student) => student.id === requestedStudent
        )
          ? requestedStudent
          : formattedStudents[0]?.id || "";

      setSelectedStudentId(initialStudent);

      const currentYear =
        yearRows.find(
          (year: Row) =>
            year.is_current === true ||
            year.is_active === true ||
            year.status === "CURRENT"
        ) || yearRows[0];

      setSelectedYearId(currentYear?.id || "");
    } catch (err: unknown) {
      console.error("Parent fee details error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to load fee details. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadFeeDetails();
  }, [loadFeeDetails]);

  const selectedStudent = students.find(
    (student) => student.id === selectedStudentId
  );

  const filteredRecords = useMemo(
    () =>
      feeRecords.filter(
        (record) =>
          record.student_id === selectedStudentId &&
          (!selectedYearId ||
            record.academic_year_id === selectedYearId)
      ),
    [feeRecords, selectedStudentId, selectedYearId]
  );

  const totalGross = filteredRecords.reduce(
    (sum, record) => sum + Number(record.gross_amount ?? 0),
    0
  );

  const totalDiscount = filteredRecords.reduce(
    (sum, record) => sum + Number(record.discount_amount ?? 0),
    0
  );

  const totalPayable = filteredRecords.reduce(
    (sum, record) => sum + Number(record.net_payable ?? 0),
    0
  );

  const totalPaid = filteredRecords.reduce(
    (sum, record) => sum + Number(record.amount_paid ?? 0),
    0
  );

  const totalBalance = filteredRecords.reduce(
    (sum, record) => sum + Number(record.balance_due ?? 0),
    0
  );

  const selectedFeeIds = filteredRecords.map(
    (record) => record.student_fee_id
  );

  const visiblePayments = payments.filter((payment) =>
    selectedFeeIds.includes(payment.student_fee_id)
  );

  const visibleInstalments = instalments.filter((instalment) =>
    selectedFeeIds.includes(instalment.student_fee_id)
  );

  const paymentTarget = filteredRecords.find(
    (record) => record.student_fee_id === paymentTargetId
  );

  const paymentTargetInstalments = visibleInstalments.filter(
    (item) => item.student_fee_id === paymentTargetId
  );

  const selectedDemoInstallment = paymentTargetInstalments.find(
    (item) => item.installment_id === demoInstallmentId
  );

  const demoPaymentLimit = selectedDemoInstallment
    ? Number(selectedDemoInstallment.balance ?? 0)
    : Number(paymentTarget?.balance_due ?? 0);

  const paidPercentage =
    totalPayable > 0
      ? Math.min(100, (totalPaid / totalPayable) * 100)
      : 0;

  const selectedYear = academicYears.find(
    (year) => year.id === selectedYearId
  );

  const handleDownloadPdf = () => {
    if (!selectedStudent || filteredRecords.length === 0) return;

    window.print();
  };

  const openDemoCheckout = (record: FeeRecord) => {
    const balance = Number(record.balance_due ?? 0);

    if (balance <= 0) return;

    const firstOutstandingInstallment = visibleInstalments.find(
      (item) =>
        item.student_fee_id === record.student_fee_id &&
        Number(item.balance ?? 0) > 0
    );

    setPaymentTargetId(record.student_fee_id);
    setDemoInstallmentId(firstOutstandingInstallment?.installment_id || "");
    setDemoAmount(
      String(
        firstOutstandingInstallment
          ? Number(firstOutstandingInstallment.balance ?? 0)
          : balance
      )
    );
    setDemoPaymentMode("UPI");
    setDemoPaymentStatus("idle");
    setDemoReference("");
    setPayModalOpen(true);
  };

  const closeDemoCheckout = () => {
    setPayModalOpen(false);
    setDemoPaymentStatus("idle");
    setDemoReference("");
  };

  const handleDemoPayment = () => {
    const amount = Number(demoAmount);

    if (
      !paymentTarget ||
      !Number.isFinite(amount) ||
      amount <= 0 ||
      amount > demoPaymentLimit
    ) {
      return;
    }

    // Simulate a gateway response for UI testing only.
    // No fee, installment, payment, or receipt data is changed or saved.
    setDemoReference(
      `EDIFY-DEMO-${Date.now().toString().slice(-8)}`
    );
    setDemoPaymentStatus("success");
  };

  const goBack = () => router.push("/parent");

  const signOut = async () => {
    await supabase.auth.signOut();
    router.replace("/login");
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 print:bg-white">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white print:static print:border-b-2">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8 print:px-0">
          <div className="flex min-w-0 items-center gap-3">
            <Image
              src="/edify-logo.png"
              alt="Edify"
              width={130}
              height={42}
              priority
              className="h-9 w-auto object-contain"
            />
            <div className="hidden border-l border-slate-200 pl-3 sm:block">
              <p className="text-sm font-semibold text-slate-800">
                Parent Portal
              </p>
              <p className="text-xs text-slate-500">Fee Details</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold text-slate-800">
                {parentName}
              </p>
              <p className="text-xs text-slate-500">Parent Account</p>
            </div>

            <button
              onClick={signOut}
              className="print:hidden rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 print:max-w-none print:px-0 print:py-3">
        <button
          onClick={goBack}
          className="print:hidden mb-5 inline-flex items-center gap-2 rounded-lg text-sm font-semibold text-emerald-700 hover:text-emerald-800"
        >
          <span aria-hidden="true">←</span>
          Back to Dashboard
        </button>

        <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end print:mb-3">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-emerald-700">
              Parent Services
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Fee Details
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              View fee payments, outstanding balances and instalments.
            </p>
          </div>

          <div className="print:hidden flex flex-wrap gap-2">
            <button
              onClick={loadFeeDetails}
              disabled={loading}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-50"
            >
              {loading ? "Refreshing..." : "↻ Refresh"}
            </button>

            <button
              onClick={handleDownloadPdf}
              disabled={loading || filteredRecords.length === 0}
              className="rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              ↓ Download PDF
            </button>
          </div>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
            <div className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-emerald-100 border-t-emerald-600" />
            <p className="mt-4 text-sm font-medium text-slate-500">
              Loading fee details...
            </p>
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-rose-200 bg-white p-6">
            <p className="font-semibold text-rose-700">
              Unable to load fee details
            </p>
            <p className="mt-2 text-sm text-slate-600">{error}</p>
            <button
              onClick={loadFeeDetails}
              className="print:hidden mt-4 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              Try Again
            </button>
          </div>
        ) : students.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-2xl">
              ₹
            </div>
            <h2 className="mt-4 text-lg font-bold text-slate-800">
              No linked student found
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
              No student is currently linked to this parent account.
              Please contact your school administrator.
            </p>
          </div>
        ) : (
          <>
            <section className="hidden print:block mb-5 border-b border-slate-300 pb-4">
              <h2 className="text-xl font-bold text-slate-900">
                Fee Statement
              </h2>
              <p className="mt-2 text-sm text-slate-700">
                Student: {selectedStudent?.name || "—"}
              </p>
              <p className="text-sm text-slate-700">
                Student ID: {selectedStudent?.code || "—"}
              </p>
              <p className="text-sm text-slate-700">
                Class: {selectedStudent?.className || "—"}
              </p>
              <p className="text-sm text-slate-700">
                Academic Year:{" "}
                {selectedYear
                  ? getAcademicYearName(selectedYear)
                  : "All Academic Years"}
              </p>
            </section>

            <section className="print:hidden mb-6 grid gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-500">
                  Select Child
                </label>
                <select
                  value={selectedStudentId}
                  onChange={(event) => {
                    setSelectedStudentId(event.target.value);
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm font-semibold text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                >
                  {students.map((student) => (
                    <option key={student.id} value={student.id}>
                      {student.name}
                      {student.className
                        ? ` — ${student.className}`
                        : ""}
                    </option>
                  ))}
                </select>
                {selectedStudent && (
                  <p className="mt-2 text-xs text-slate-500">
                    {selectedStudent.code
                      ? `Student ID: ${selectedStudent.code}`
                      : selectedStudent.className}
                  </p>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-500">
                  Academic Year
                </label>
                <select
                  value={selectedYearId}
                  onChange={(event) => {
                    setSelectedYearId(event.target.value);
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm font-semibold text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                >
                  <option value="">All Academic Years</option>
                  {academicYears.map((year) => (
                    <option key={year.id} value={year.id}>
                      {getAcademicYearName(year)}
                    </option>
                  ))}
                </select>
                {selectedYear && (
                  <p className="mt-2 text-xs text-slate-500">
                    Showing fees for {getAcademicYearName(selectedYear)}
                  </p>
                )}
              </div>
            </section>

            {filteredRecords.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-2xl">
                  ₹
                </div>
                <h2 className="mt-4 text-lg font-bold text-slate-800">
                  No fee records found
                </h2>
                <p className="mt-2 text-sm text-slate-500">
                  There are no fee records for this child and academic year.
                </p>
              </div>
            ) : (
              <>
                <section className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4 print:grid-cols-4 print:gap-2 print:mb-3">
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm print:shadow-none print:p-3">
                    <p className="text-sm font-medium text-slate-500">
                      Total Payable
                    </p>
                    <p className="mt-2 text-2xl font-bold text-slate-900 print:text-lg">
                      {money(totalPayable)}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      After discount
                    </p>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm print:shadow-none print:p-3">
                    <p className="text-sm font-medium text-slate-500">
                      Amount Paid
                    </p>
                    <p className="mt-2 text-2xl font-bold text-emerald-700 print:text-lg">
                      {money(totalPaid)}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Payments recorded
                    </p>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm print:shadow-none print:p-3">
                    <p className="text-sm font-medium text-slate-500">
                      Balance Due
                    </p>
                    <p className="mt-2 text-2xl font-bold text-rose-600 print:text-lg">
                      {money(totalBalance)}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Outstanding amount
                    </p>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm print:shadow-none print:p-3">
                    <p className="text-sm font-medium text-slate-500">
                      Total Discount
                    </p>
                    <p className="mt-2 text-2xl font-bold text-indigo-700 print:text-lg">
                      {money(totalDiscount)}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Discount applied
                    </p>
                  </div>
                </section>

                <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm print:shadow-none print:p-3 print:mb-3">
                  <div className="flex justify-between gap-2">
                    <div>
                      <h2 className="font-bold text-slate-900">
                        Payment Progress
                      </h2>
                      <p className="mt-1 text-xs text-slate-500">
                        Amount paid against total payable
                      </p>
                    </div>
                    <p className="text-lg font-bold text-emerald-700">
                      {paidPercentage.toFixed(1)}%
                    </p>
                  </div>
                  <div className="mt-4 h-3 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-emerald-600"
                      style={{ width: `${paidPercentage}%` }}
                    />
                  </div>
                  <div className="mt-3 flex justify-between gap-3 text-xs text-slate-500">
                    <span>Paid: {money(totalPaid)}</span>
                    <span>Payable: {money(totalPayable)}</span>
                  </div>
                </section>

                <section className="mb-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm print:shadow-none print:mb-3">
                  <div className="border-b border-slate-100 px-5 py-4 print:px-3 print:py-2">
                    <h2 className="font-bold text-slate-900">
                      Fee Breakdown
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      Fee components and assigned amounts
                    </p>
                  </div>

                  <div className="overflow-x-auto print:overflow-visible">
                    <table className="w-full min-w-[520px] text-sm print:min-w-0">
                      <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-5 py-3 font-semibold print:px-3 print:py-2">
                            Fee Component
                          </th>
                          <th className="px-5 py-3 text-right font-semibold print:px-3 print:py-2">
                            Amount
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {feeHeads.map((head) => {
                          const amount = filteredRecords.reduce(
                            (sum, record) =>
                              sum + Number(record[head.key] ?? 0),
                            0
                          );

                          if (amount === 0) return null;

                          return (
                            <tr key={head.key}>
                              <td className="px-5 py-3 font-medium text-slate-700 print:px-3 print:py-2">
                                {head.label}
                              </td>
                              <td className="px-5 py-3 text-right font-semibold text-slate-800 print:px-3 print:py-2">
                                {money(amount)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot className="bg-slate-50">
                        <tr>
                          <td className="px-5 py-3 font-bold text-slate-800 print:px-3 print:py-2">
                            Gross Amount
                          </td>
                          <td className="px-5 py-3 text-right font-bold text-slate-900 print:px-3 print:py-2">
                            {money(totalGross)}
                          </td>
                        </tr>
                        <tr>
                          <td className="px-5 py-3 font-semibold text-indigo-700 print:px-3 print:py-2">
                            Discount
                          </td>
                          <td className="px-5 py-3 text-right font-semibold text-indigo-700 print:px-3 print:py-2">
                            − {money(totalDiscount)}
                          </td>
                        </tr>
                        <tr>
                          <td className="px-5 py-3 font-bold text-emerald-800 print:px-3 print:py-2">
                            Net Payable
                          </td>
                          <td className="px-5 py-3 text-right font-bold text-emerald-800 print:px-3 print:py-2">
                            {money(totalPayable)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </section>

                <section className="mb-6 overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-sm print:hidden">
                  <div className="flex flex-col gap-2 border-b border-emerald-100 bg-emerald-50/70 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h2 className="font-bold text-slate-900">Pay Fees</h2>
                      <p className="mt-1 text-xs text-slate-600">
                        Choose an outstanding fee record to test the payment flow.
                      </p>
                    </div>
                    <span className="w-fit rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
                      DEMO MODE
                    </span>
                  </div>

                  {filteredRecords.every(
                    (record) => Number(record.balance_due ?? 0) <= 0
                  ) ? (
                    <div className="px-5 py-7 text-center">
                      <p className="font-semibold text-emerald-700">
                        No outstanding fees
                      </p>
                      <p className="mt-1 text-sm text-slate-500">
                        There is no balance available to pay for this academic year.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {filteredRecords
                        .filter((record) => Number(record.balance_due ?? 0) > 0)
                        .map((record, index) => (
                          <div
                            key={record.student_fee_id}
                            className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div>
                              <p className="font-semibold text-slate-800">
                                Fee Record {index + 1}
                              </p>
                              <p className="mt-1 text-xs text-slate-500">
                                Outstanding balance
                              </p>
                              <p className="mt-1 text-lg font-bold text-rose-600">
                                {money(record.balance_due)}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => openDemoCheckout(record)}
                              className="rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-800"
                            >
                              Pay Now
                            </button>
                          </div>
                        ))}
                    </div>
                  )}

                  <div className="border-t border-amber-100 bg-amber-50 px-5 py-3">
                    <p className="text-xs leading-5 text-amber-900">
                      Demo only: no real money is collected. Completing this
                      test will not create a payment entry or change the fee
                      balance. Razorpay will be connected later.
                    </p>
                  </div>
                </section>

                <section className="mb-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm print:shadow-none print:mb-3">
                  <div className="border-b border-slate-100 px-5 py-4 print:px-3 print:py-2">
                    <h2 className="font-bold text-slate-900">
                      Fee Records
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      Fee records for the selected child and academic year
                    </p>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {filteredRecords.map((record) => (
                      <div
                        key={record.student_fee_id}
                        className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between print:px-3 print:py-2"
                      >
                        <div>
                          <p className="font-semibold text-slate-800">
                            Fee Record
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            Created: {formatDate(record.created_at)}
                            {record.discount_type
                              ? ` · ${record.discount_type} discount`
                              : ""}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-4 sm:justify-end">
                          <div>
                            <p className="text-xs text-slate-500">
                              Payable
                            </p>
                            <p className="font-bold text-slate-800">
                              {money(record.net_payable)}
                            </p>
                          </div>
                          <div>
                            <p className="text-xs text-slate-500">
                              Balance
                            </p>
                            <p className="font-bold text-rose-600">
                              {money(record.balance_due)}
                            </p>
                          </div>
                          <span
                            className={`rounded-full px-3 py-1 text-xs font-bold ${getStatusStyle(
                              record.payment_status
                            )}`}
                          >
                            {record.payment_status || "Not Updated"}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="mb-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm print:shadow-none print:mb-3">
                  <div className="border-b border-slate-100 px-5 py-4 print:px-3 print:py-2">
                    <h2 className="font-bold text-slate-900">
                      Instalment History
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      All instalments for the selected child and academic year
                    </p>
                  </div>

                  {visibleInstalments.length === 0 ? (
                    <p className="px-5 py-8 text-center text-sm text-slate-500">
                      No instalment schedule is available.
                    </p>
                  ) : (
                    <div className="overflow-x-auto print:overflow-visible">
                      <table className="w-full min-w-[620px] text-sm print:min-w-0">
                        <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                          <tr>
                            <th className="px-5 py-3 print:px-2 print:py-2">
                              Instalment
                            </th>
                            <th className="px-5 py-3 print:px-2 print:py-2">
                              Due Date
                            </th>
                            <th className="px-5 py-3 text-right print:px-2 print:py-2">
                              Due
                            </th>
                            <th className="px-5 py-3 text-right print:px-2 print:py-2">
                              Paid
                            </th>
                            <th className="px-5 py-3 text-right print:px-2 print:py-2">
                              Balance
                            </th>
                            <th className="px-5 py-3 print:px-2 print:py-2">
                              Status
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {visibleInstalments.map((item) => (
                            <tr key={item.installment_id}>
                              <td className="px-5 py-3 font-medium text-slate-700 print:px-2 print:py-2">
                                {item.installment_no}
                              </td>
                              <td className="px-5 py-3 text-slate-600 print:px-2 print:py-2">
                                {formatDate(item.due_date)}
                              </td>
                              <td className="px-5 py-3 text-right print:px-2 print:py-2">
                                {money(item.amount_due)}
                              </td>
                              <td className="px-5 py-3 text-right font-semibold text-emerald-700 print:px-2 print:py-2">
                                {money(item.amount_paid)}
                              </td>
                              <td className="px-5 py-3 text-right font-semibold text-rose-600 print:px-2 print:py-2">
                                {money(item.balance)}
                              </td>
                              <td className="px-5 py-3 print:px-2 print:py-2">
                                <span
                                  className={`rounded-full px-2.5 py-1 text-xs font-bold ${getStatusStyle(
                                    item.status
                                  )}`}
                                >
                                  {item.status || "Not Updated"}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm print:shadow-none">
                  <div className="border-b border-slate-100 px-5 py-4 print:px-3 print:py-2">
                    <h2 className="font-bold text-slate-900">
                      Complete Payment History
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      Payments recorded against this child's fee records
                    </p>
                  </div>

                  {visiblePayments.length === 0 ? (
                    <div className="px-5 py-10 text-center">
                      <p className="font-semibold text-slate-700">
                        No payments recorded
                      </p>
                      <p className="mt-1 text-sm text-slate-500">
                        Payment entries will appear here when recorded by the school.
                      </p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto print:overflow-visible">
                      <table className="w-full min-w-[650px] text-sm print:min-w-0">
                        <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                          <tr>
                            <th className="px-5 py-3 print:px-2 print:py-2">
                              Payment Date
                            </th>
                            <th className="px-5 py-3 print:px-2 print:py-2">
                              Receipt No.
                            </th>
                            <th className="px-5 py-3 print:px-2 print:py-2">
                              Payment Mode
                            </th>
                            <th className="px-5 py-3 print:px-2 print:py-2">
                              Reference
                            </th>
                            <th className="px-5 py-3 text-right print:px-2 print:py-2">
                              Amount
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {visiblePayments.map((payment) => (
                            <tr key={payment.payment_id}>
                              <td className="px-5 py-3 text-slate-600 print:px-2 print:py-2">
                                {formatDate(payment.payment_date)}
                              </td>
                              <td className="px-5 py-3 font-semibold text-slate-800 print:px-2 print:py-2">
                                {payment.receipt_no || "—"}
                              </td>
                              <td className="px-5 py-3 text-slate-600 print:px-2 print:py-2">
                                {payment.payment_mode || "—"}
                              </td>
                              <td className="px-5 py-3 text-slate-600 print:px-2 print:py-2">
                                {payment.reference_no || "—"}
                              </td>
                              <td className="px-5 py-3 text-right font-bold text-emerald-700 print:px-2 print:py-2">
                                {money(payment.amount)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="bg-slate-50">
                          <tr>
                            <td
                              colSpan={4}
                              className="px-5 py-3 font-bold text-slate-800 print:px-2 print:py-2"
                            >
                              Total Payments
                            </td>
                            <td className="px-5 py-3 text-right font-bold text-emerald-800 print:px-2 print:py-2">
                              {money(
                                visiblePayments.reduce(
                                  (sum, payment) =>
                                    sum + Number(payment.amount ?? 0),
                                  0
                                )
                              )}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
                </section>
              </>
            )}
          </>
        )}

        {payModalOpen && (
          <div
            className="print:hidden fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="demo-payment-title"
          >
            <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white shadow-2xl">
              {demoPaymentStatus === "success" ? (
                <div className="p-6 sm:p-8">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-2xl text-emerald-700">
                    ✓
                  </div>
                  <h2
                    id="demo-payment-title"
                    className="mt-4 text-center text-xl font-bold text-slate-900"
                  >
                    Demo checkout completed
                  </h2>
                  <p className="mt-2 text-center text-sm text-slate-600">
                    The test payment flow reached its success screen.
                  </p>

                  <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <div className="flex justify-between gap-3 py-2 text-sm">
                      <span className="text-slate-500">Student</span>
                      <span className="text-right font-semibold text-slate-800">
                        {selectedStudent?.name || "—"}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3 border-t border-slate-200 py-2 text-sm">
                      <span className="text-slate-500">Demo amount</span>
                      <span className="font-bold text-slate-900">
                        {money(demoAmount)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3 border-t border-slate-200 py-2 text-sm">
                      <span className="text-slate-500">Payment method</span>
                      <span className="font-semibold text-slate-800">
                        {demoPaymentMode}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3 border-t border-slate-200 py-2 text-sm">
                      <span className="text-slate-500">Demo reference</span>
                      <span className="break-all text-right font-semibold text-slate-800">
                        {demoReference}
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3">
                    <p className="text-xs leading-5 text-amber-900">
                      This is a simulated payment only. No money was collected,
                      no payment history entry was created, and your actual fee
                      balance remains unchanged.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={closeDemoCheckout}
                    className="mt-6 w-full rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-800"
                  >
                    Close
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-5">
                    <div>
                      <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-bold tracking-wider text-amber-800">
                        DEMO CHECKOUT
                      </span>
                      <h2
                        id="demo-payment-title"
                        className="mt-3 text-xl font-bold text-slate-900"
                      >
                        Pay Fee
                      </h2>
                      <p className="mt-1 text-sm text-slate-500">
                        {selectedStudent?.name || "Selected student"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={closeDemoCheckout}
                      aria-label="Close payment window"
                      className="rounded-lg px-2 py-1 text-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      ×
                    </button>
                  </div>

                  <div className="space-y-5 p-6">
                    {demoPaymentStatus === "cancelled" && (
                      <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
                        Demo checkout cancelled. No payment was made.
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="demo-installment"
                        className="mb-2 block text-sm font-semibold text-slate-700"
                      >
                        Fee / Instalment
                      </label>
                      <select
                        id="demo-installment"
                        value={demoInstallmentId}
                        onChange={(event) => {
                          const nextId = event.target.value;
                          setDemoInstallmentId(nextId);
                          const nextInstallment = paymentTargetInstalments.find(
                            (item) => item.installment_id === nextId
                          );
                          setDemoAmount(
                            String(
                              nextInstallment
                                ? Number(nextInstallment.balance ?? 0)
                                : Number(paymentTarget?.balance_due ?? 0)
                            )
                          );
                          setDemoPaymentStatus("idle");
                        }}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                      >
                        <option value="">General fee payment</option>
                        {paymentTargetInstalments
                          .filter((item) => Number(item.balance ?? 0) > 0)
                          .map((item) => (
                            <option
                              key={item.installment_id}
                              value={item.installment_id}
                            >
                              Instalment {item.installment_no} — Balance{" "}
                              {money(item.balance)}
                            </option>
                          ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="demo-payment-amount"
                        className="mb-2 block text-sm font-semibold text-slate-700"
                      >
                        Amount to Pay (INR)
                      </label>
                      <input
                        id="demo-payment-amount"
                        type="number"
                        min="1"
                        max={demoPaymentLimit}
                        step="1"
                        value={demoAmount}
                        onChange={(event) => {
                          setDemoAmount(event.target.value);
                          setDemoPaymentStatus("idle");
                        }}
                        className="w-full rounded-xl border border-slate-200 px-3 py-3 text-lg font-bold text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                      />
                      <p className="mt-1 text-xs text-slate-500">
                        Maximum for this selection: {money(demoPaymentLimit)}
                      </p>
                    </div>

                    <div>
                      <p className="mb-2 block text-sm font-semibold text-slate-700">
                        Payment Method
                      </p>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {["UPI", "Card", "Net Banking", "Demo"].map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => setDemoPaymentMode(mode)}
                            className={`rounded-xl border px-2 py-3 text-xs font-bold transition ${
                              demoPaymentMode === mode
                                ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            {mode}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                      <p className="text-xs leading-5 text-amber-900">
                        Testing only. This button simulates a successful
                        checkout screen. It does not process money or save a
                        payment to your account.
                      </p>
                    </div>

                    <div className="flex flex-col-reverse gap-2 sm:flex-row">
                      <button
                        type="button"
                        onClick={() => setDemoPaymentStatus("cancelled")}
                        className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleDemoPayment}
                        disabled={
                          !paymentTarget ||
                          !Number.isFinite(Number(demoAmount)) ||
                          Number(demoAmount) <= 0 ||
                          Number(demoAmount) > demoPaymentLimit ||
                          demoPaymentLimit <= 0
                        }
                        className="flex-1 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Simulate Payment
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        <footer className="mt-8 pb-4 text-center text-xs text-slate-400">
          Edify Parent Portal
        </footer>
      </main>
    </div>
  );
}
