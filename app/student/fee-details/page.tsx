
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDownToLine,
  CalendarDays,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  IndianRupee,
  Loader2,
  Receipt,
  RefreshCw,
  Wallet,
} from "lucide-react";
import DashboardLayout from "@/app/components/dashboard/DashboardLayout";
import type { DashboardMenuGroup } from "@/app/components/dashboard/DashboardSidebar";
import { supabase } from "@/lib/supabase";

type FeeRecord = {
  student_fee_id: string;
  institution_id: string;
  academic_year_id: string;
  student_id: string;
  class_id: string;
  admission_fee: number;
  tuition_fee: number;
  annual_fee: number;
  exam_fee: number;
  other_fee: number;
  transport_fee: number;
  computer_fee: number;
  library_fee: number;
  activity_fee: number;
  gross_amount: number;
  discount_type: string | null;
  discount_amount: number;
  net_payable: number;
  amount_paid: number;
  balance_due: number;
  payment_status: string | null;
};

type Installment = {
  installment_id: string;
  student_fee_id: string;
  installment_no: number;
  due_date: string;
  amount_due: number;
  amount_paid: number;
  balance: number;
  status: string | null;
};

type Payment = {
  payment_id: string;
  student_fee_id: string;
  installment_id: string | null;
  receipt_no: string | null;
  payment_date: string;
  amount: number;
  payment_mode: string | null;
  reference_no: string | null;
};

type AcademicYear = {
  id: string;
  name: string;
};

type DemoPayment = {
  id: string;
  receiptNo: string;
  feeId: string;
  amount: number;
  mode: string;
  reference: string;
  date: string;
};

const menuGroups: DashboardMenuGroup[] = [
  {
    label: "STUDENT",
    items: [
      { label: "Dashboard", href: "/student" },
      { label: "My Profile", href: "/student/profile" },
      { label: "Timetable", href: "/student/timetable" },
      { label: "Attendance", href: "/student/attendance" },
      { label: "Results", href: "/student/results" },
    ],
  },
  {
    label: "LEARNING",
    items: [
      { label: "Homework", href: "/student/homework" },
      { label: "Study Materials", href: "/student/study-materials" },
      { label: "Online Tests", href: "/student/online-tests" },
    ],
  },
  {
    label: "CAMPUS",
    items: [
      { label: "Academic Calendar", href: "/student/academic-calendar" },
      { label: "Fee Details", href: "/student/fee-details" },
      { label: "Notifications", href: "/student/notifications" },
    ],
  },
];

function money(value: number | string | null | undefined) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(value || 0));
}

function formatDate(value: string | null | undefined) {
  if (!value) return "—";

  const parts = value.slice(0, 10).split("-");
  if (parts.length !== 3) return value;

  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function dateForInput() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function statusLabel(status: string | null | undefined) {
  const value = (status || "PENDING").replaceAll("_", " ");
  return value.toUpperCase();
}

function statusClass(status: string | null | undefined) {
  const value = (status || "").toUpperCase();

  if (value === "PAID") {
    return "bg-emerald-50 text-emerald-700";
  }

  if (value.includes("OVERDUE")) {
    return "bg-red-50 text-red-700";
  }

  if (value === "PARTIAL" || value === "PARTIAL_OVERDUE") {
    return "bg-amber-50 text-amber-700";
  }

  return "bg-slate-100 text-slate-600";
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

export default function StudentFeeDetailsPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [userName, setUserName] = useState("Student");
  const [schoolName, setSchoolName] = useState("ABC INTERNATIONAL SCHOOL");
  const [institutionId, setInstitutionId] = useState("");
  const [studentId, setStudentId] = useState("");

  const [feeRecords, setFeeRecords] = useState<FeeRecord[]>([]);
  const [installments, setInstallments] = useState<Installment[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);

  const [selectedFeeId, setSelectedFeeId] = useState("");
  const [selectedInstallmentId, setSelectedInstallmentId] = useState("");
  const [selectedTab, setSelectedTab] = useState<"overview" | "history">(
    "overview"
  );

  const [demoPayments, setDemoPayments] = useState<DemoPayment[]>([]);
  const [demoAmount, setDemoAmount] = useState("");
  const [demoMode, setDemoMode] = useState("UPI");
  const [demoReference, setDemoReference] = useState("");

  const loadFeeDetails = useCallback(async () => {
    setLoading(true);
    setError("");
    setSuccess("");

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
        .select("full_name, must_change_password")
        .eq("id", user.id)
        .maybeSingle();

      if (profileError) throw profileError;

      if (profile?.must_change_password) {
        router.replace("/change-password");
        return;
      }

      setUserName(profile?.full_name || user.email || "Student");

      const { data: memberships, error: membershipError } = await supabase
        .from("institution_memberships")
        .select("institution_id, role")
        .eq("user_id", user.id)
        .eq("role", "college_student");

      if (membershipError) throw membershipError;

      if (!memberships || memberships.length !== 1) {
        throw new Error(
          "Your student account does not have exactly one active institution membership."
        );
      }

      const currentInstitutionId = memberships[0].institution_id;
      setInstitutionId(currentInstitutionId);

      const { data: student, error: studentError } = await supabase
        .from("students")
        .select("id, is_active")
        .eq("institution_id", currentInstitutionId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (studentError) throw studentError;

      if (!student) {
        throw new Error("Student record was not found.");
      }

      if (student.is_active === false) {
        throw new Error("This student account is inactive.");
      }

      setStudentId(student.id);

      const { data: institution, error: institutionError } = await supabase
        .from("institutions")
        .select("name")
        .eq("id", currentInstitutionId)
        .maybeSingle();

      if (!institutionError && institution?.name) {
        setSchoolName(institution.name);
      }

      const { data: fees, error: feeError } = await supabase
        .from("student_fee_records")
        .select("*")
        .eq("institution_id", currentInstitutionId)
        .eq("student_id", student.id)
        .order("created_at", { ascending: false });

      if (feeError) throw feeError;

      const feeList = (fees || []) as FeeRecord[];
      setFeeRecords(feeList);

      const feeIds = feeList.map((fee) => fee.student_fee_id);

      if (feeIds.length === 0) {
        setInstallments([]);
        setPayments([]);
        setAcademicYears([]);
        setSelectedFeeId("");
        return;
      }

      const [
        installmentResult,
        paymentResult,
        yearResult,
      ] = await Promise.all([
        supabase
          .from("student_fee_record_installments")
          .select("*")
          .eq("institution_id", currentInstitutionId)
          .in("student_fee_id", feeIds)
          .order("installment_no", { ascending: true }),

        supabase
          .from("student_fee_record_payments")
          .select("*")
          .eq("institution_id", currentInstitutionId)
          .in("student_fee_id", feeIds)
          .order("payment_date", { ascending: false }),

        supabase
          .from("academic_years")
          .select("id, name")
          .eq("institution_id", currentInstitutionId),
      ]);

      if (installmentResult.error) throw installmentResult.error;
      if (paymentResult.error) throw paymentResult.error;
      if (yearResult.error) throw yearResult.error;

      setInstallments((installmentResult.data || []) as Installment[]);
      setPayments((paymentResult.data || []) as Payment[]);
      setAcademicYears((yearResult.data || []) as AcademicYear[]);

      setSelectedFeeId((previous) => {
        if (previous && feeList.some((fee) => fee.student_fee_id === previous)) {
          return previous;
        }

        return feeList[0].student_fee_id;
      });
    } catch (err) {
      console.error("Student fee page error:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load fee information."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadFeeDetails();
  }, [loadFeeDetails]);

  const selectedFee = useMemo(
    () =>
      feeRecords.find((fee) => fee.student_fee_id === selectedFeeId) || null,
    [feeRecords, selectedFeeId]
  );

  const selectedInstallments = useMemo(
    () =>
      installments.filter(
        (item) => item.student_fee_id === selectedFeeId
      ),
    [installments, selectedFeeId]
  );

  const selectedPayments = useMemo(
    () =>
      payments.filter((item) => item.student_fee_id === selectedFeeId),
    [payments, selectedFeeId]
  );

  const selectedYearName = useMemo(() => {
    if (!selectedFee) return "Academic Year";

    return (
      academicYears.find((year) => year.id === selectedFee.academic_year_id)
        ?.name || "Academic Year"
    );
  }, [academicYears, selectedFee]);

  const totals = useMemo(() => {
    return feeRecords.reduce(
      (result, fee) => ({
        gross: result.gross + Number(fee.gross_amount || 0),
        discount: result.discount + Number(fee.discount_amount || 0),
        payable: result.payable + Number(fee.net_payable || 0),
        paid: result.paid + Number(fee.amount_paid || 0),
        balance: result.balance + Number(fee.balance_due || 0),
      }),
      {
        gross: 0,
        discount: 0,
        payable: 0,
        paid: 0,
        balance: 0,
      }
    );
  }, [feeRecords]);

  const selectedInstallment = selectedInstallments.find(
    (item) => item.installment_id === selectedInstallmentId
  );

  const startDemoPayment = () => {
    setError("");
    setSuccess("");

    if (!selectedFee) {
      setError("Select a fee record first.");
      return;
    }

    const amount = Number(demoAmount);

    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Enter a valid payment amount.");
      return;
    }

    if (amount > Number(selectedFee.balance_due)) {
      setError("Demo amount cannot exceed the outstanding balance.");
      return;
    }

    if (
      selectedInstallment &&
      amount > Number(selectedInstallment.balance)
    ) {
      setError("Demo amount cannot exceed this installment's balance.");
      return;
    }

    setProcessing(true);

    // This is only a browser-side demonstration.
    // No Supabase payment RPC or database insert is performed.
    const now = new Date();
    const receiptNo = `DEMO-${now.getFullYear()}-${String(
      Math.floor(Math.random() * 999999)
    ).padStart(6, "0")}`;

    const payment: DemoPayment = {
      id: `demo-${Date.now()}`,
      receiptNo,
      feeId: selectedFee.student_fee_id,
      amount,
      mode: demoMode,
      reference: demoReference.trim() || "DEMO-TRANSACTION",
      date: dateForInput(),
    };

    setDemoPayments((previous) => [payment, ...previous]);
    setDemoAmount("");
    setDemoReference("");
    setSelectedInstallmentId("");
    setSuccess(
      `Demo payment simulated successfully. Receipt number: ${receiptNo}. Your actual fee balance has not changed.`
    );
    setProcessing(false);
  };

  const downloadReceipt = (payment: Payment | DemoPayment) => {
    const isDemo = "receiptNo" in payment;
    const receiptNo = isDemo
      ? payment.receiptNo
      : payment.receipt_no || "Receipt";

    const amount = Number(payment.amount || 0);
    const paymentDate = isDemo
      ? payment.date
      : payment.payment_date;

    const mode = isDemo
      ? payment.mode
      : payment.payment_mode || "—";

    const reference = isDemo
      ? payment.reference
      : payment.reference_no || "—";

    const feeId =
      "feeId" in payment
        ? payment.feeId
        : payment.student_fee_id;

    const fee = feeRecords.find(
      (item) => item.student_fee_id === feeId
    );

    const yearName = fee
      ? academicYears.find((year) => year.id === fee.academic_year_id)?.name ||
        "—"
      : "—";

    const popup = window.open("", "_blank", "width=900,height=750");

    if (!popup) {
      setError("Please allow pop-ups to print or download the receipt.");
      return;
    }

    const school = escapeHtml(schoolName);
    const student = escapeHtml(userName);
    const receipt = escapeHtml(receiptNo);
    const referenceText = escapeHtml(reference);
    const modeText = escapeHtml(mode);
    const year = escapeHtml(yearName);
    const date = escapeHtml(formatDate(paymentDate));

    popup.document.open();
    popup.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>${receipt}</title>
        <meta charset="UTF-8" />
        <style>
          * { box-sizing: border-box; }
          body {
            margin: 0;
            padding: 30px;
            color: #172033;
            background: #fff;
            font-family: Arial, Helvetica, sans-serif;
          }
          .receipt {
            width: 100%;
            max-width: 780px;
            margin: 0 auto;
            border: 1px solid #d9e0ea;
            padding: 36px;
          }
          .demo {
            text-align: center;
            border: 2px dashed #d97706;
            color: #b45309;
            padding: 10px;
            font-weight: bold;
            margin-bottom: 25px;
            letter-spacing: 1px;
          }
          .school {
            text-align: center;
            border-bottom: 2px solid #1e3a8a;
            padding-bottom: 20px;
          }
          .school h1 {
            margin: 0 0 8px;
            color: #1e3a8a;
            font-size: 24px;
          }
          .school p { margin: 4px 0; font-size: 12px; }
          .heading {
            text-align: center;
            font-size: 19px;
            margin: 25px 0;
            font-weight: bold;
          }
          .row {
            display: flex;
            justify-content: space-between;
            gap: 20px;
            padding: 12px 0;
            border-bottom: 1px solid #e5e7eb;
            font-size: 14px;
          }
          .row strong { text-align: right; }
          .amount {
            font-size: 22px;
            color: #166534;
          }
          .note {
            margin-top: 30px;
            font-size: 11px;
            color: #64748b;
            text-align: center;
          }
          @page { size: A4 portrait; margin: 15mm; }
          @media print {
            body { padding: 0; }
            .receipt { border: 1px solid #cbd5e1; }
          }
        </style>
      </head>
      <body>
        <div class="receipt">
          ${
            isDemo
              ? '<div class="demo">DEMO PAYMENT — NOT VALID FOR ACTUAL PAYMENT</div>'
              : ""
          }
          <div class="school">
            <h1>${school}</h1>
            <p>CBSE Affiliated School</p>
            <p>Doddaballapur, Bengaluru – 561203</p>
            <p>Karnataka, India</p>
          </div>
          <div class="heading">FEE PAYMENT RECEIPT</div>
          <div class="row"><span>Receipt Number</span><strong>${receipt}</strong></div>
          <div class="row"><span>Student Name</span><strong>${student}</strong></div>
          <div class="row"><span>Academic Year</span><strong>${year}</strong></div>
          <div class="row"><span>Payment Date</span><strong>${date}</strong></div>
          <div class="row"><span>Payment Mode</span><strong>${modeText}</strong></div>
          <div class="row"><span>Reference Number</span><strong>${referenceText}</strong></div>
          <div class="row"><span>Amount Received</span><strong class="amount">${money(amount)}</strong></div>
          <div class="note">
            ${
              isDemo
                ? "This is a simulated demonstration receipt. No actual payment was collected and no fee balance was updated."
                : "This receipt reflects a payment recorded in the school fee system."
            }
            <br /><br />
            This is a computer-generated receipt.
          </div>
        </div>
        <script>
          window.onload = function() {
            window.print();
          };
        </script>
      </body>
      </html>
    `);
    popup.document.close();
  };

  const allHistory = [
    ...payments.map((payment) => ({
      ...payment,
      isDemo: false as const,
      feeId: payment.student_fee_id,
      receiptNo: payment.receipt_no || "—",
      mode: payment.payment_mode || "—",
      reference: payment.reference_no || "—",
      date: payment.payment_date,
    })),
    ...demoPayments.map((payment) => ({
      ...payment,
      isDemo: true as const,
      student_fee_id: payment.feeId,
      payment_id: payment.id,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  if (loading) {
    return (
      <DashboardLayout
        portalLabel="Student Portal"
        userName={userName}
        schoolName={schoolName}
        groups={menuGroups}
        onSignOut={async () => {
          await supabase.auth.signOut();
          router.replace("/login");
        }}
        theme="student"
      >
        <div className="flex min-h-[60vh] items-center justify-center">
          <div className="text-center">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-orange-600" />
            <p className="mt-3 text-sm text-slate-500">
              Loading fee details...
            </p>
          </div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout
      portalLabel="Student Portal"
      userName={userName}
      schoolName={schoolName}
      groups={menuGroups}
      onSignOut={async () => {
        await supabase.auth.signOut();
        router.replace("/login");
      }}
      theme="student"
    >
      <div className="mx-auto max-w-7xl space-y-6 pb-10">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm font-medium text-orange-600">
              Student Finance
            </p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">
              Fee Details
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              View your fees, installments, payment history and receipts.
            </p>
          </div>

          <button
            onClick={() => void loadFeeDetails()}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {success && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
              <p>{success}</p>
            </div>
          </div>
        )}

        {feeRecords.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
            <Wallet className="mx-auto h-10 w-10 text-slate-300" />
            <h2 className="mt-4 text-lg font-semibold text-slate-800">
              No fee records found
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              Your fee details will appear here once they are added by your
              institution.
            </p>
          </div>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex items-center justify-between">
                  <p className="text-sm text-slate-500">Total Payable</p>
                  <IndianRupee className="h-5 w-5 text-blue-600" />
                </div>
                <p className="mt-3 text-2xl font-bold text-slate-900">
                  {money(totals.payable)}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  After discounts
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex items-center justify-between">
                  <p className="text-sm text-slate-500">Total Paid</p>
                  <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                </div>
                <p className="mt-3 text-2xl font-bold text-emerald-700">
                  {money(totals.paid)}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Recorded payments
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex items-center justify-between">
                  <p className="text-sm text-slate-500">Outstanding</p>
                  <Clock className="h-5 w-5 text-amber-600" />
                </div>
                <p className="mt-3 text-2xl font-bold text-amber-700">
                  {money(totals.balance)}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Remaining balance
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex items-center justify-between">
                  <p className="text-sm text-slate-500">Total Discount</p>
                  <Wallet className="h-5 w-5 text-purple-600" />
                </div>
                <p className="mt-3 text-2xl font-bold text-purple-700">
                  {money(totals.discount)}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Discount applied
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <h2 className="font-bold text-slate-900">
                    Academic Fee Record
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Select an academic year to view its fee details.
                  </p>
                </div>

                <select
                  value={selectedFeeId}
                  onChange={(event) => {
                    setSelectedFeeId(event.target.value);
                    setSelectedInstallmentId("");
                    setSuccess("");
                    setError("");
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-orange-400 sm:max-w-xs"
                >
                  {feeRecords.map((fee) => {
                    const year =
                      academicYears.find(
                        (item) => item.id === fee.academic_year_id
                      )?.name || "Academic Year";

                    return (
                      <option
                        key={fee.student_fee_id}
                        value={fee.student_fee_id}
                      >
                        {year} — {statusLabel(fee.payment_status)}
                      </option>
                    );
                  })}
                </select>
              </div>

              {selectedFee && (
                <>
                  <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-xl bg-slate-50 p-4">
                      <p className="text-xs text-slate-500">Academic Year</p>
                      <p className="mt-1 font-semibold text-slate-800">
                        {selectedYearName}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-4">
                      <p className="text-xs text-slate-500">Gross Fee</p>
                      <p className="mt-1 font-semibold text-slate-800">
                        {money(selectedFee.gross_amount)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-4">
                      <p className="text-xs text-slate-500">Discount</p>
                      <p className="mt-1 font-semibold text-purple-700">
                        {money(selectedFee.discount_amount)}
                      </p>
                      <p className="mt-1 text-xs text-slate-400">
                        {selectedFee.discount_type || "No discount type"}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-4">
                      <p className="text-xs text-slate-500">Payment Status</p>
                      <span
                        className={`mt-2 inline-flex rounded-full px-3 py-1 text-xs font-bold ${statusClass(
                          selectedFee.payment_status
                        )}`}
                      >
                        {statusLabel(selectedFee.payment_status)}
                      </span>
                    </div>
                  </div>

                  <div className="mt-6 overflow-x-auto">
                    <table className="w-full min-w-[540px] text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                          <th className="py-3 pr-4 font-semibold">
                            Fee Component
                          </th>
                          <th className="py-3 text-right font-semibold">
                            Amount
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {[
                          ["Admission Fee", selectedFee.admission_fee],
                          ["Tuition Fee", selectedFee.tuition_fee],
                          ["Annual Fee", selectedFee.annual_fee],
                          ["Examination Fee", selectedFee.exam_fee],
                          ["Computer Fee", selectedFee.computer_fee],
                          ["Library Fee", selectedFee.library_fee],
                          ["Transport Fee", selectedFee.transport_fee],
                          ["Activity Fee", selectedFee.activity_fee],
                          ["Other Fee", selectedFee.other_fee],
                        ].map(([label, amount]) => (
                          <tr
                            key={String(label)}
                            className="border-b border-slate-100"
                          >
                            <td className="py-3 pr-4 text-slate-700">
                              {label}
                            </td>
                            <td className="py-3 text-right font-medium text-slate-800">
                              {money(Number(amount))}
                            </td>
                          </tr>
                        ))}
                        <tr className="border-b border-slate-100">
                          <td className="py-3 font-semibold text-slate-800">
                            Gross Amount
                          </td>
                          <td className="py-3 text-right font-semibold">
                            {money(selectedFee.gross_amount)}
                          </td>
                        </tr>
                        <tr className="border-b border-slate-100">
                          <td className="py-3 font-semibold text-purple-700">
                            Discount
                          </td>
                          <td className="py-3 text-right font-semibold text-purple-700">
                            - {money(selectedFee.discount_amount)}
                          </td>
                        </tr>
                        <tr className="border-b border-slate-100">
                          <td className="py-3 font-bold text-slate-900">
                            Net Payable
                          </td>
                          <td className="py-3 text-right font-bold text-slate-900">
                            {money(selectedFee.net_payable)}
                          </td>
                        </tr>
                        <tr className="border-b border-slate-100">
                          <td className="py-3 font-semibold text-emerald-700">
                            Amount Paid
                          </td>
                          <td className="py-3 text-right font-semibold text-emerald-700">
                            {money(selectedFee.amount_paid)}
                          </td>
                        </tr>
                        <tr>
                          <td className="py-3 font-bold text-amber-700">
                            Balance Due
                          </td>
                          <td className="py-3 text-right font-bold text-amber-700">
                            {money(selectedFee.balance_due)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>

            {selectedFee && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex items-center gap-2">
                  <CalendarDays className="h-5 w-5 text-orange-600" />
                  <h2 className="font-bold text-slate-900">
                    Installment Schedule
                  </h2>
                </div>

                {selectedInstallments.length === 0 ? (
                  <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
                    No installment schedule is available for this fee record.
                  </p>
                ) : (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[650px] text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                          <th className="py-3 pr-3">Installment</th>
                          <th className="py-3 pr-3">Due Date</th>
                          <th className="py-3 pr-3 text-right">Due</th>
                          <th className="py-3 pr-3 text-right">Paid</th>
                          <th className="py-3 pr-3 text-right">Balance</th>
                          <th className="py-3">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedInstallments.map((item) => (
                          <tr
                            key={item.installment_id}
                            className="border-b border-slate-100"
                          >
                            <td className="py-3 pr-3 font-medium">
                              Installment {item.installment_no}
                            </td>
                            <td className="py-3 pr-3">
                              {formatDate(item.due_date)}
                            </td>
                            <td className="py-3 pr-3 text-right">
                              {money(item.amount_due)}
                            </td>
                            <td className="py-3 pr-3 text-right text-emerald-700">
                              {money(item.amount_paid)}
                            </td>
                            <td className="py-3 pr-3 text-right font-semibold">
                              {money(item.balance)}
                            </td>
                            <td className="py-3">
                              <span
                                className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass(
                                  item.status
                                )}`}
                              >
                                {statusLabel(item.status)}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            <div className="rounded-2xl border border-orange-200 bg-orange-50/60 p-5">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <div className="flex items-center gap-2">
                    <CreditCard className="h-5 w-5 text-orange-700" />
                    <h2 className="font-bold text-slate-900">
                      Demo Payment
                    </h2>
                  </div>
                  <p className="mt-1 text-sm text-slate-600">
                    Try the payment experience without collecting real money.
                  </p>
                </div>
                <span className="w-fit rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
                  DEMO ONLY
                </span>
              </div>

              {selectedFee && Number(selectedFee.balance_due) > 0 ? (
                <div className="mt-5 grid gap-4 md:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700">
                      Select installment (optional)
                    </label>
                    <select
                      value={selectedInstallmentId}
                      onChange={(event) => {
                        const id = event.target.value;
                        setSelectedInstallmentId(id);

                        const installment = selectedInstallments.find(
                          (item) => item.installment_id === id
                        );

                        if (installment && Number(installment.balance) > 0) {
                          setDemoAmount(String(installment.balance));
                        }
                      }}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm outline-none focus:border-orange-400"
                    >
                      <option value="">General fee payment</option>
                      {selectedInstallments
                        .filter((item) => Number(item.balance) > 0)
                        .map((item) => (
                          <option
                            key={item.installment_id}
                            value={item.installment_id}
                          >
                            Installment {item.installment_no} — Balance{" "}
                            {money(item.balance)}
                          </option>
                        ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700">
                      Demo payment amount (₹)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max={
                        selectedInstallment
                          ? selectedInstallment.balance
                          : selectedFee.balance_due
                      }
                      step="0.01"
                      value={demoAmount}
                      onChange={(event) => setDemoAmount(event.target.value)}
                      placeholder="Enter amount"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm outline-none focus:border-orange-400"
                    />
                    <p className="mt-1 text-xs text-slate-500">
                      Maximum outstanding balance:{" "}
                      {money(
                        selectedInstallment
                          ? selectedInstallment.balance
                          : selectedFee.balance_due
                      )}
                    </p>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700">
                      Payment method
                    </label>
                    <select
                      value={demoMode}
                      onChange={(event) => setDemoMode(event.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm outline-none focus:border-orange-400"
                    >
                      <option value="UPI">UPI</option>
                      <option value="CARD">Debit / Credit Card</option>
                      <option value="BANK_TRANSFER">Net Banking</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-slate-700">
                      Demo reference (optional)
                    </label>
                    <input
                      type="text"
                      value={demoReference}
                      onChange={(event) =>
                        setDemoReference(event.target.value)
                      }
                      placeholder="Example: DEMO-UPI-001"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm outline-none focus:border-orange-400"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <button
                      type="button"
                      onClick={startDemoPayment}
                      disabled={processing}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 py-3 font-semibold text-white transition hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                    >
                      {processing ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <CreditCard className="h-4 w-4" />
                      )}
                      Simulate Demo Payment
                    </button>
                    <p className="mt-3 text-xs leading-5 text-slate-500">
                      This is a simulated payment only. No money is collected,
                      no payment gateway is contacted, and your actual fee
                      balance and database payment records are not changed.
                    </p>
                  </div>
                </div>
              ) : (
                <p className="mt-4 rounded-xl bg-white p-4 text-sm text-emerald-700">
                  No outstanding balance is available for this fee record.
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <h2 className="font-bold text-slate-900">
                    Payment History
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Recorded payments and demo transactions.
                  </p>
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={() => setSelectedTab("overview")}
                    className={`rounded-lg px-3 py-2 text-sm font-semibold ${
                      selectedTab === "overview"
                        ? "bg-orange-100 text-orange-700"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    Selected Year
                  </button>
                  <button
                    onClick={() => setSelectedTab("history")}
                    className={`rounded-lg px-3 py-2 text-sm font-semibold ${
                      selectedTab === "history"
                        ? "bg-orange-100 text-orange-700"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    All Years
                  </button>
                </div>
              </div>

              {(() => {
                const history =
                  selectedTab === "history"
                    ? allHistory
                    : allHistory.filter(
                        (item) =>
                          item.feeId === selectedFeeId ||
                          item.student_fee_id === selectedFeeId
                      );

                return history.length === 0 ? (
                  <div className="mt-5 rounded-xl bg-slate-50 p-8 text-center">
                    <Receipt className="mx-auto h-8 w-8 text-slate-300" />
                    <p className="mt-3 text-sm font-medium text-slate-700">
                      No payments found
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Your payment receipts will appear here.
                    </p>
                  </div>
                ) : (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[720px] text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                          <th className="py-3 pr-3">Receipt Number</th>
                          <th className="py-3 pr-3">Date</th>
                          <th className="py-3 pr-3">Payment Mode</th>
                          <th className="py-3 pr-3">Reference</th>
                          <th className="py-3 pr-3 text-right">Amount</th>
                          <th className="py-3 pr-3">Type</th>
                          <th className="py-3">Receipt</th>
                        </tr>
                      </thead>
                      <tbody>
                        {history.map((payment) => (
                          <tr
                            key={payment.payment_id}
                            className="border-b border-slate-100"
                          >
                            <td className="py-3 pr-3 font-semibold text-slate-800">
                              {payment.receiptNo}
                            </td>
                            <td className="py-3 pr-3">
                              {formatDate(payment.date)}
                            </td>
                            <td className="py-3 pr-3">{payment.mode}</td>
                            <td className="py-3 pr-3 text-slate-500">
                              {payment.reference}
                            </td>
                            <td className="py-3 pr-3 text-right font-semibold">
                              {money(payment.amount)}
                            </td>
                            <td className="py-3 pr-3">
                              {payment.isDemo ? (
                                <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800">
                                  DEMO
                                </span>
                              ) : (
                                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                                  RECORDED
                                </span>
                              )}
                            </td>
                            <td className="py-3">
                              <button
                                onClick={() => downloadReceipt(payment)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                <ArrowDownToLine className="h-3.5 w-3.5" />
                                Receipt
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })()}
            </div>

            <div className="rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-800">
              <div className="flex items-start gap-2">
                <FileText className="mt-0.5 h-5 w-5 shrink-0" />
                <p>
                  Recorded receipts are based on payments already stored in
                  the school system. Demo receipts are only for preview and
                  testing; they are not proof of payment.
                </p>
              </div>
            </div>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
