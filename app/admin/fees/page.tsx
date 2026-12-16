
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

type StudentFee = {
  student_fee_id: string;
  student_id: string;
  class_id: string | null;
  admission_fee: number | string;
  tuition_fee: number | string;
  annual_fee: number | string;
  exam_fee: number | string;
  other_fee: number | string;
  transport_fee: number | string;
  gross_amount: number | string;
  discount_amount: number | string;
  net_payable: number | string;
  amount_paid: number | string;
  balance_due: number | string;
  payment_status: string | null;
};

type Student = {
  id: string;
  student_code: string;
  full_name: string;
  is_active: boolean;
};

type FeeRow = {
  fee: StudentFee;
  student: Student;
  className: string;
  sectionName: string;
  rollNumber: string;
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

type ClassItem = {
  id: string;
  name: string;
};

type SectionItem = {
  id: string;
  name: string;
  class_id: string;
};

type PaymentForm = {
  installment_id: string;
  amount: string;
  payment_mode: PaymentMode;
  payment_date: string;
  reference_no: string;
};

function numberValue(value: number | string | null | undefined) {
  const result = Number(value ?? 0);
  return Number.isFinite(result) ? result : 0;
}

function currency(value: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value);
}

function today(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dateLabel(value: string) {
  if (!value) return "—";

  return new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function getFeeStatus(fee: StudentFee) {
  const payable = numberValue(fee.net_payable);
  const paid = numberValue(fee.amount_paid);
  const balance = numberValue(fee.balance_due);

  if (payable <= 0) return "No Fee";
  if (balance <= 0) return "Paid";
  if (paid > 0) return "Partial";
  return "Pending";
}

function statusStyle(status: string) {
  switch (status) {
    case "Paid":
      return "bg-emerald-50 text-emerald-700";
    case "Partial":
      return "bg-amber-50 text-amber-700";
    case "Pending":
      return "bg-red-50 text-red-700";
    default:
      return "bg-slate-100 text-slate-600";
  }
}

function escapeHtml(value: string | number | null | undefined) {
  return String(value ?? "—")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export default function FeeManagementPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [institutionId, setInstitutionId] = useState("");
  const [institutionName, setInstitutionName] = useState("");
  const [academicYearName, setAcademicYearName] = useState(
    "Loading academic year..."
  );

  const [rows, setRows] = useState<FeeRow[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [sections, setSections] = useState<SectionItem[]>([]);

  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("ALL");
  const [sectionFilter, setSectionFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [paymentRow, setPaymentRow] = useState<FeeRow | null>(null);
  const [installments, setInstallments] = useState<Installment[]>([]);
  const [paymentLoading, setPaymentLoading] = useState(false);

  const [paymentForm, setPaymentForm] = useState<PaymentForm>({
    installment_id: "",
    amount: "",
    payment_mode: "CASH",
    payment_date: "",
    reference_no: "",
  });

  const [historyRow, setHistoryRow] = useState<FeeRow | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [receiptPayment, setReceiptPayment] = useState<Payment | null>(null);

  const loadFees = useCallback(async (id: string) => {
    const { data: year, error: yearError } = await supabase
      .from("academic_years")
      .select("id, name")
      .eq("institution_id", id)
      .eq("is_current", true)
      .limit(1)
      .maybeSingle();

    if (yearError) throw yearError;

    setAcademicYearName(year?.name ?? "No current academic year");

    if (!year) {
      setRows([]);
      setClasses([]);
      setSections([]);
      return;
    }

    const [
      studentResult,
      feeResult,
      enrollmentResult,
      classResult,
      sectionResult,
    ] = await Promise.all([
      supabase
        .from("students")
        .select("id, student_code, full_name, is_active")
        .eq("institution_id", id)
        .order("full_name"),

      supabase
        .from("student_fee_records")
        .select(
          "student_fee_id, student_id, class_id, admission_fee, tuition_fee, annual_fee, exam_fee, other_fee, transport_fee, gross_amount, discount_amount, net_payable, amount_paid, balance_due, payment_status"
        )
        .eq("institution_id", id)
        .eq("academic_year_id", year.id),

      supabase
        .from("enrollments")
        .select("student_id, class_id, section_id, roll_number")
        .eq("institution_id", id)
        .eq("academic_year_id", year.id),

      supabase
        .from("classes")
        .select("id, name")
        .eq("institution_id", id)
        .order("name"),

      supabase
        .from("sections")
        .select("id, name, class_id")
        .eq("institution_id", id)
        .order("name"),
    ]);

    if (studentResult.error) throw studentResult.error;
    if (feeResult.error) throw feeResult.error;
    if (enrollmentResult.error) throw enrollmentResult.error;
    if (classResult.error) throw classResult.error;
    if (sectionResult.error) throw sectionResult.error;

    const students = (studentResult.data ?? []) as Student[];
    const feeRecords = (feeResult.data ?? []) as StudentFee[];
    const classData = (classResult.data ?? []) as ClassItem[];
    const sectionData = (sectionResult.data ?? []) as SectionItem[];

    setClasses(classData);
    setSections(sectionData);

    const studentMap = new Map(
      students.map((student) => [student.id, student])
    );

    const classMap = new Map(
      classData.map((item) => [item.id, item.name])
    );

    const sectionMap = new Map(
      sectionData.map((item) => [item.id, item.name])
    );

    const enrollmentMap = new Map<
      string,
      {
        class_id: string;
        section_id: string | null;
        roll_number: string | null;
      }
    >();

    for (const enrollment of enrollmentResult.data ?? []) {
      if (!enrollmentMap.has(enrollment.student_id)) {
        enrollmentMap.set(enrollment.student_id, enrollment);
      }
    }

    const combined: FeeRow[] = feeRecords.flatMap((fee) => {
      const student = studentMap.get(fee.student_id);
      if (!student) return [];

      const enrollment = enrollmentMap.get(fee.student_id);
      const classId = enrollment?.class_id ?? fee.class_id ?? "";

      return [
        {
          fee,
          student,
          className: classMap.get(classId) ?? "Not assigned",
          sectionName: enrollment?.section_id
            ? sectionMap.get(enrollment.section_id) ?? "Not assigned"
            : "Not assigned",
          rollNumber: enrollment?.roll_number ?? "—",
        },
      ];
    });

    setRows(combined);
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

        await loadFees(id);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load Fee Management."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void initialize();

    return () => {
      cancelled = true;
    };
  }, [router, loadFees]);

  const filteredRows = useMemo(() => {
    const term = search.trim().toLowerCase();

    return rows.filter((row) => {
      const matchesSearch =
        !term ||
        row.student.full_name.toLowerCase().includes(term) ||
        row.student.student_code.toLowerCase().includes(term);

      const matchesClass =
        classFilter === "ALL" || row.className === classFilter;

      const matchesSection =
        sectionFilter === "ALL" || row.sectionName === sectionFilter;

      const matchesStatus =
        statusFilter === "ALL" ||
        getFeeStatus(row.fee) === statusFilter;

      return (
        matchesSearch &&
        matchesClass &&
        matchesSection &&
        matchesStatus
      );
    });
  }, [rows, search, classFilter, sectionFilter, statusFilter]);

  const totals = useMemo(() => {
    return rows.reduce(
      (result, row) => {
        result.payable += numberValue(row.fee.net_payable);
        result.paid += numberValue(row.fee.amount_paid);
        result.balance += numberValue(row.fee.balance_due);
        return result;
      },
      { payable: 0, paid: 0, balance: 0 }
    );
  }, [rows]);

  const paidCount = rows.filter(
    (row) => getFeeStatus(row.fee) === "Paid"
  ).length;

  const pendingCount = rows.filter(
    (row) => getFeeStatus(row.fee) === "Pending"
  ).length;

  const partialCount = rows.filter(
    (row) => getFeeStatus(row.fee) === "Partial"
  ).length;

  const filteredSections =
    classFilter === "ALL"
      ? sections
      : sections.filter((section) =>
          rows.some(
            (row) =>
              row.className === classFilter &&
              row.sectionName === section.name
          )
        );

  function handleLogout() {
    void supabase.auth.signOut().then(() => router.replace("/login"));
  }

  async function openPayment(row: FeeRow) {
    setError("");
    setSuccess("");
    setPaymentRow(row);
    setInstallments([]);

    setPaymentForm({
      installment_id: "",
      amount: "",
      payment_mode: "CASH",
      payment_date: today(),
      reference_no: "",
    });

    setPaymentLoading(true);

    try {
      const { data, error: queryError } = await supabase
        .from("student_fee_record_installments")
        .select(
          "installment_id, installment_no, due_date, amount_due, amount_paid, balance, status"
        )
        .eq("institution_id", institutionId)
        .eq("student_fee_id", row.fee.student_fee_id)
        .gt("balance", 0)
        .order("installment_no");

      if (queryError) throw queryError;

      setInstallments((data ?? []) as Installment[]);
    } catch (err) {
      setPaymentRow(null);
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load outstanding installments."
      );
    } finally {
      setPaymentLoading(false);
    }
  }

  async function submitPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!paymentRow) return;

    const amount = Number(paymentForm.amount);

    const installment = installments.find(
      (item) =>
        item.installment_id === paymentForm.installment_id
    );

    if (!installment) {
      setError("Please select an outstanding installment.");
      return;
    }

    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Enter a valid payment amount.");
      return;
    }

    if (amount > numberValue(installment.balance)) {
      setError("Payment cannot exceed the installment balance.");
      return;
    }

    if (!paymentForm.payment_date) {
      setError("Select a payment date.");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const { data, error: paymentError } = await supabase.rpc(
        "record_student_fee_payment",
        {
          p_institution_id: institutionId,
          p_student_fee_id: paymentRow.fee.student_fee_id,
          p_amount: amount,
          p_payment_mode: paymentForm.payment_mode,
          p_installment_id: paymentForm.installment_id,
          p_reference_no: paymentForm.reference_no.trim() || null,
          p_payment_date: paymentForm.payment_date,
        }
      );

      if (paymentError) throw paymentError;

      const result = data as { receipt_no?: string } | null;

      setPaymentRow(null);

      setSuccess(
        `Payment recorded successfully.${
          result?.receipt_no
            ? ` Receipt: ${result.receipt_no}`
            : ""
        }`
      );

      await loadFees(institutionId);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to record payment."
      );
    } finally {
      setSaving(false);
    }
  }

  async function openHistory(row: FeeRow) {
    setHistoryRow(row);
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
        .eq("student_fee_id", row.fee.student_fee_id)
        .order("payment_date", { ascending: false });

      if (queryError) throw queryError;

      setPayments((data ?? []) as Payment[]);
    } catch (err) {
      setHistoryRow(null);
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load payment history."
      );
    } finally {
      setHistoryLoading(false);
    }
  }

  function handlePrintReceipt() {
    if (!receiptPayment || !historyRow) return;

    const printWindow = window.open("", "_blank");

    if (!printWindow) {
      setError(
        "The receipt print window was blocked. Please allow pop-ups for this site and try again."
      );
      return;
    }

    const payment = receiptPayment;
    const student = historyRow.student;

    const logoUrl = `${window.location.origin}/edify-logo.png`;

    const receiptHtml = `
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>Fee Receipt - ${escapeHtml(payment.receipt_no || "Receipt")}</title>

        <style>
          @page {
            size: A4 portrait;
            margin: 12mm;
          }

          * {
            box-sizing: border-box;
          }

          html,
          body {
            margin: 0;
            padding: 0;
            width: 100%;
            background: #ffffff;
            color: #111827;
            font-family: Arial, Helvetica, sans-serif;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }

          .receipt {
            width: 100%;
            min-height: 265mm;
            padding: 10mm;
            border: 1px solid #cbd5e1;
            background: #ffffff;
            position: relative;
          }

          .header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 20px;
            padding-bottom: 18px;
            border-bottom: 2px solid #334155;
          }

          .logo {
            display: block;
            width: 165px;
            height: auto;
            max-height: 65px;
            object-fit: contain;
          }

          .institution {
            flex: 1;
            text-align: right;
          }

          .institution h1 {
            margin: 0;
            font-size: 21px;
            font-weight: 700;
            overflow-wrap: anywhere;
          }

          .institution p {
            margin: 7px 0 0;
            font-size: 12px;
            font-weight: 700;
            letter-spacing: 2px;
            color: #475569;
          }

          .receipt-title {
            margin: 28px 0 22px;
            text-align: center;
            font-size: 20px;
            font-weight: 700;
            letter-spacing: 1.5px;
          }

          .receipt-meta {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 20px;
            padding: 18px;
            background: #f8fafc;
            border: 1px solid #e2e8f0;
          }

          .right {
            text-align: right;
          }

          .label {
            color: #64748b;
            font-size: 12px;
            margin-bottom: 7px;
          }

          .value {
            color: #111827;
            font-size: 14px;
            font-weight: 700;
            overflow-wrap: anywhere;
          }

          .section {
            margin-top: 30px;
          }

          .section-title {
            margin: 0 0 16px;
            padding-bottom: 10px;
            border-bottom: 1px solid #cbd5e1;
            font-size: 13px;
            font-weight: 700;
            letter-spacing: 1px;
            text-transform: uppercase;
          }

          .details-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            column-gap: 35px;
            row-gap: 23px;
          }

          .amount-box {
            margin-top: 38px;
            padding: 28px 20px;
            text-align: center;
            border: 2px solid #334155;
            background: #f8fafc;
          }

          .amount-label {
            font-size: 13px;
            font-weight: 700;
            letter-spacing: 1.5px;
            color: #475569;
            text-transform: uppercase;
          }

          .amount {
            margin-top: 12px;
            font-size: 32px;
            font-weight: 700;
            color: #111827;
          }

          .thank-you {
            margin-top: 25px;
            text-align: center;
            font-size: 14px;
            color: #475569;
          }

          .signatures {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 80px;
            margin-top: 85px;
            text-align: center;
          }

          .signature-line {
            padding-top: 10px;
            border-top: 1px solid #64748b;
            font-size: 12px;
            font-weight: 600;
          }

          .footer {
            position: absolute;
            right: 10mm;
            bottom: 10mm;
            left: 10mm;
            padding-top: 12px;
            border-top: 1px solid #e2e8f0;
            text-align: center;
            color: #64748b;
            font-size: 10px;
          }

          @media print {
            html,
            body {
              width: 100%;
              min-height: 0;
            }

            .receipt {
              min-height: 265mm;
              page-break-inside: avoid;
              break-inside: avoid;
            }
          }
        </style>
      </head>

      <body>
        <div class="receipt">
          <div class="header">
            <img
              id="receipt-logo"
              class="logo"
              src="${escapeHtml(logoUrl)}"
              alt="Edify Logo"
            />

            <div class="institution">
              <h1>${escapeHtml(institutionName)}</h1>
              <p>FEE PAYMENT RECEIPT</p>
            </div>
          </div>

          <h2 class="receipt-title">PAYMENT RECEIPT</h2>

          <div class="receipt-meta">
            <div>
              <div class="label">Receipt Number</div>
              <div class="value">${escapeHtml(payment.receipt_no || "—")}</div>
            </div>

            <div class="right">
              <div class="label">Payment Date</div>
              <div class="value">${escapeHtml(dateLabel(payment.payment_date))}</div>
            </div>
          </div>

          <div class="section">
            <h3 class="section-title">Student Details</h3>

            <div class="details-grid">
              <div>
                <div class="label">Student Name</div>
                <div class="value">${escapeHtml(student.full_name)}</div>
              </div>

              <div>
                <div class="label">Student Code</div>
                <div class="value">${escapeHtml(student.student_code)}</div>
              </div>

              <div>
                <div class="label">Class</div>
                <div class="value">${escapeHtml(historyRow.className)}</div>
              </div>

              <div>
                <div class="label">Section</div>
                <div class="value">${escapeHtml(historyRow.sectionName)}</div>
              </div>

              <div>
                <div class="label">Roll Number</div>
                <div class="value">${escapeHtml(historyRow.rollNumber)}</div>
              </div>

              <div>
                <div class="label">Academic Year</div>
                <div class="value">${escapeHtml(academicYearName)}</div>
              </div>
            </div>
          </div>

          <div class="section">
            <h3 class="section-title">Payment Details</h3>

            <div class="details-grid">
              <div>
                <div class="label">Payment Mode</div>
                <div class="value">${escapeHtml(payment.payment_mode.replace(/_/g, " "))}</div>
              </div>

              <div>
                <div class="label">Reference Number</div>
                <div class="value">${escapeHtml(payment.reference_no || "—")}</div>
              </div>
            </div>
          </div>

          <div class="amount-box">
            <div class="amount-label">Amount Received</div>
            <div class="amount">${escapeHtml(currency(numberValue(payment.amount)))}</div>
          </div>

          <p class="thank-you">
            Payment received with thanks.
          </p>

          <div class="signatures">
            <div class="signature-line">Parent / Guardian</div>
            <div class="signature-line">Authorised Signatory</div>
          </div>

          <div class="footer">
            This is a computer-generated fee receipt.
          </div>
        </div>

        <script>
          (function () {
            function printReceipt() {
              window.focus();
              window.print();
            }

            var logo = document.getElementById("receipt-logo");

            if (!logo) {
              printReceipt();
              return;
            }

            if (logo.complete && logo.naturalWidth > 0) {
              printReceipt();
              return;
            }

            logo.onload = printReceipt;
            logo.onerror = printReceipt;

            window.setTimeout(printReceipt, 2500);
          })();
        </script>
      </body>
      </html>
    `;

    printWindow.document.open();
    printWindow.document.write(receiptHtml);
    printWindow.document.close();
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50">
        <p className="text-sm font-medium text-slate-600">
          Loading Fee Management...
        </p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 text-slate-800">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-4">
            <button
              type="button"
              onClick={() => router.push("/admin")}
              className="shrink-0"
              aria-label="Go to Admin Dashboard"
            >
              <Image
                src="/edify-logo.png"
                alt="Edify"
                width={125}
                height={45}
                priority
                className="h-10 w-auto object-contain"
              />
            </button>

            <div className="hidden min-w-0 border-l border-slate-200 pl-4 sm:block">
              <p className="truncate text-sm font-semibold text-slate-800">
                {institutionName}
              </p>
              <p className="text-xs text-slate-500">
                Institution Administrator
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            Sign Out
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <button
              type="button"
              onClick={() => router.push("/admin")}
              className="mb-2 text-sm font-medium text-indigo-600 hover:text-indigo-800"
            >
              ← Admin Dashboard
            </button>

            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Fee Management
            </h1>

            <p className="mt-1 text-sm text-slate-500">
              Manage student fees, outstanding balances and payments.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Academic Year
            </p>
            <p className="mt-1 text-sm font-bold text-slate-800">
              {academicYearName}
            </p>
          </div>
        </div>

        {error && (
          <div className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError("")}
              className="font-bold"
            >
              ×
            </button>
          </div>
        )}

        {success && (
          <div className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            <span>{success}</span>
            <button
              type="button"
              onClick={() => setSuccess("")}
              className="font-bold"
            >
              ×
            </button>
          </div>
        )}

        <section className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">
              Total Payable
            </p>
            <p className="mt-3 text-2xl font-bold text-slate-900">
              {currency(totals.payable)}
            </p>
            <p className="mt-2 text-xs text-slate-500">
              {rows.length} student fee records
            </p>
          </div>

          <div className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">
              Total Collected
            </p>
            <p className="mt-3 text-2xl font-bold text-emerald-700">
              {currency(totals.paid)}
            </p>
            <p className="mt-2 text-xs text-slate-500">
              {paidCount} fully paid records
            </p>
          </div>

          <div className="rounded-2xl border border-red-100 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">
              Outstanding Balance
            </p>
            <p className="mt-3 text-2xl font-bold text-red-600">
              {currency(totals.balance)}
            </p>
            <p className="mt-2 text-xs text-slate-500">
              {pendingCount + partialCount} students with dues
            </p>
          </div>

          <div className="rounded-2xl border border-indigo-100 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">
              Payment Status
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                Paid: {paidCount}
              </span>
              <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700">
                Partial: {partialCount}
              </span>
              <span className="rounded-full bg-red-50 px-3 py-1 text-xs font-semibold text-red-700">
                Pending: {pendingCount}
              </span>
            </div>
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-5 sm:px-6">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Student Fee Records
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  View balances, collect fees and access payment history.
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (institutionId) {
                    void loadFees(institutionId).catch((err: unknown) => {
                      setError(
                        err instanceof Error
                          ? err.message
                          : "Unable to refresh fee records."
                      );
                    });
                  }
                }}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Refresh Records
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 border-b border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2 xl:grid-cols-4">
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search student name or code..."
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            />

            <select
              value={classFilter}
              onChange={(event) => {
                setClassFilter(event.target.value);
                setSectionFilter("ALL");
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500"
            >
              <option value="ALL">All Classes</option>
              {classes.map((item) => (
                <option key={item.id} value={item.name}>
                  {item.name}
                </option>
              ))}
            </select>

            <select
              value={sectionFilter}
              onChange={(event) => setSectionFilter(event.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500"
            >
              <option value="ALL">All Sections</option>
              {filteredSections.map((item) => (
                <option key={item.id} value={item.name}>
                  {item.name}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500"
            >
              <option value="ALL">All Payment Statuses</option>
              <option value="Paid">Paid</option>
              <option value="Partial">Partially Paid</option>
              <option value="Pending">Pending</option>
              <option value="No Fee">No Fee</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs text-slate-500 sm:px-6">
            <span>
              Showing {filteredRows.length} of {rows.length} fee records
            </span>
            <span>Outstanding: {currency(totals.balance)}</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[1050px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-4 font-semibold">Student</th>
                  <th className="px-4 py-4 font-semibold">Class / Section</th>
                  <th className="px-4 py-4 text-right font-semibold">
                    Total Fee
                  </th>
                  <th className="px-4 py-4 text-right font-semibold">
                    Paid
                  </th>
                  <th className="px-4 py-4 text-right font-semibold">
                    Balance
                  </th>
                  <th className="px-4 py-4 font-semibold">Status</th>
                  <th className="px-5 py-4 text-right font-semibold">
                    Actions
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {filteredRows.map((row) => {
                  const status = getFeeStatus(row.fee);
                  const balance = numberValue(row.fee.balance_due);

                  return (
                    <tr
                      key={row.fee.student_fee_id}
                      className="transition hover:bg-slate-50"
                    >
                      <td className="px-5 py-4">
                        <p className="font-semibold text-slate-900">
                          {row.student.full_name}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {row.student.student_code}
                          {" · Roll "}
                          {row.rollNumber}
                        </p>
                      </td>

                      <td className="px-4 py-4">
                        <p className="font-medium text-slate-700">
                          {row.className}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          Section {row.sectionName}
                        </p>
                      </td>

                      <td className="px-4 py-4 text-right font-medium text-slate-700">
                        {currency(numberValue(row.fee.net_payable))}
                      </td>

                      <td className="px-4 py-4 text-right font-semibold text-emerald-700">
                        {currency(numberValue(row.fee.amount_paid))}
                      </td>

                      <td className="px-4 py-4 text-right font-semibold text-red-600">
                        {currency(balance)}
                      </td>

                      <td className="px-4 py-4">
                        <span
                          className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${statusStyle(status)}`}
                        >
                          {status}
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => void openHistory(row)}
                            className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            History
                          </button>

                          <button
                            type="button"
                            disabled={balance <= 0}
                            onClick={() => void openPayment(row)}
                            className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                          >
                            Collect Fee
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {filteredRows.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-5 py-14 text-center">
                      <p className="font-semibold text-slate-700">
                        No fee records found
                      </p>
                      <p className="mt-1 text-sm text-slate-500">
                        Try changing your search or filters, or check whether
                        fee records exist for the current academic year.
                      </p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <p className="mt-5 text-center text-xs text-slate-400">
          Edify ERP · Fee Management · {institutionName}
        </p>
      </div>

      {paymentRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4">
          <div className="my-auto w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Collect Student Fee
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {paymentRow.student.full_name} ·{" "}
                  {paymentRow.student.student_code}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setPaymentRow(null)}
                className="rounded-lg px-2 py-1 text-xl text-slate-400 hover:bg-slate-100"
              >
                ×
              </button>
            </div>

            <form onSubmit={submitPayment} className="space-y-4 p-5">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">Total Fee</p>
                  <p className="mt-1 font-bold text-slate-900">
                    {currency(numberValue(paymentRow.fee.net_payable))}
                  </p>
                </div>

                <div className="rounded-xl bg-red-50 p-3">
                  <p className="text-xs text-red-600">Balance Due</p>
                  <p className="mt-1 font-bold text-red-700">
                    {currency(numberValue(paymentRow.fee.balance_due))}
                  </p>
                </div>
              </div>

              {paymentLoading ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  Loading outstanding installments...
                </p>
              ) : installments.length === 0 ? (
                <p className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-700">
                  No outstanding installments are available for this student.
                </p>
              ) : (
                <>
                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                      Select Installment *
                    </label>
                    <select
                      required
                      value={paymentForm.installment_id}
                      onChange={(event) => {
                        const selected = installments.find(
                          (item) =>
                            item.installment_id === event.target.value
                        );

                        setPaymentForm((previous) => ({
                          ...previous,
                          installment_id: event.target.value,
                          amount: selected
                            ? String(numberValue(selected.balance))
                            : "",
                        }));
                      }}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-500"
                    >
                      <option value="">Select installment</option>
                      {installments.map((item) => (
                        <option
                          key={item.installment_id}
                          value={item.installment_id}
                        >
                          Installment {item.installment_no} · Due{" "}
                          {dateLabel(item.due_date)} · Balance{" "}
                          {currency(numberValue(item.balance))}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                      Payment Amount *
                    </label>
                    <input
                      type="number"
                      required
                      min="0.01"
                      step="0.01"
                      value={paymentForm.amount}
                      onChange={(event) =>
                        setPaymentForm((previous) => ({
                          ...previous,
                          amount: event.target.value,
                        }))
                      }
                      className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-500"
                      placeholder="Enter amount"
                    />
                    {paymentForm.installment_id && (
                      <p className="mt-1 text-xs text-slate-500">
                        Maximum payable:{" "}
                        {currency(
                          numberValue(
                            installments.find(
                              (item) =>
                                item.installment_id ===
                                paymentForm.installment_id
                            )?.balance
                          )
                        )}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                        Payment Mode *
                      </label>
                      <select
                        value={paymentForm.payment_mode}
                        onChange={(event) =>
                          setPaymentForm((previous) => ({
                            ...previous,
                            payment_mode: event.target.value as PaymentMode,
                          }))
                        }
                        className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-500"
                      >
                        <option value="CASH">Cash</option>
                        <option value="UPI">UPI</option>
                        <option value="BANK_TRANSFER">Bank Transfer</option>
                        <option value="CARD">Card</option>
                        <option value="CHEQUE">Cheque</option>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                        Payment Date *
                      </label>
                      <input
                        type="date"
                        required
                        value={paymentForm.payment_date}
                        onChange={(event) =>
                          setPaymentForm((previous) => ({
                            ...previous,
                            payment_date: event.target.value,
                          }))
                        }
                        className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-slate-700">
                      Reference Number
                    </label>
                    <input
                      type="text"
                      value={paymentForm.reference_no}
                      onChange={(event) =>
                        setPaymentForm((previous) => ({
                          ...previous,
                          reference_no: event.target.value,
                        }))
                      }
                      placeholder="UPI transaction ID / cheque number (optional)"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
                    <button
                      type="button"
                      onClick={() => setPaymentRow(null)}
                      className="rounded-lg border border-slate-200 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Cancel
                    </button>

                    <button
                      type="submit"
                      disabled={saving}
                      className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {saving ? "Recording Payment..." : "Record Payment"}
                    </button>
                  </div>
                </>
              )}
            </form>
          </div>
        </div>
      )}

      {historyRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4">
          <div className="my-auto w-full max-w-3xl overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Payment History
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {historyRow.student.full_name} ·{" "}
                  {historyRow.student.student_code}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setHistoryRow(null)}
                className="rounded-lg px-2 py-1 text-xl text-slate-400 hover:bg-slate-100"
              >
                ×
              </button>
            </div>

            <div className="p-5">
              {historyLoading ? (
                <p className="py-10 text-center text-sm text-slate-500">
                  Loading payment history...
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[550px] text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                      <tr>
                        <th className="px-3 py-3">Receipt</th>
                        <th className="px-3 py-3">Date</th>
                        <th className="px-3 py-3">Mode</th>
                        <th className="px-3 py-3 text-right">Amount</th>
                        <th className="px-3 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {payments.map((payment) => (
                        <tr key={payment.payment_id}>
                          <td className="px-3 py-3 font-medium text-slate-800">
                            {payment.receipt_no || "—"}
                          </td>
                          <td className="px-3 py-3 text-slate-600">
                            {dateLabel(payment.payment_date)}
                          </td>
                          <td className="px-3 py-3 text-slate-600">
                            {payment.payment_mode.replace(/_/g, " ")}
                          </td>
                          <td className="px-3 py-3 text-right font-semibold text-emerald-700">
                            {currency(numberValue(payment.amount))}
                          </td>
                          <td className="px-3 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => setReceiptPayment(payment)}
                              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-indigo-600 hover:bg-indigo-50"
                            >
                              View Receipt
                            </button>
                          </td>
                        </tr>
                      ))}

                      {payments.length === 0 && (
                        <tr>
                          <td
                            colSpan={5}
                            className="px-3 py-10 text-center text-slate-500"
                          >
                            No payments recorded for this student.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="mt-5 flex justify-end">
                <button
                  type="button"
                  onClick={() => setHistoryRow(null)}
                  className="rounded-lg border border-slate-200 px-5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {receiptPayment && historyRow && (
        <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-slate-950/60 p-4">
          <div className="my-4 w-full max-w-[794px]">
            {/* A4 receipt preview */}
            <div className="mx-auto min-h-[1123px] w-full bg-white p-8 shadow-2xl sm:p-12">
              <div className="mx-auto min-h-[1000px] w-full border border-slate-300 bg-white p-6 text-slate-900 sm:p-8">
                <div className="flex items-center justify-between gap-4 border-b border-slate-300 pb-4">
                  <Image
                    src="/edify-logo.png"
                    alt="Edify"
                    width={165}
                    height={65}
                    priority
                    unoptimized
                    className="block h-14 w-auto object-contain"
                  />

                  <div className="text-right">
                    <h2 className="text-lg font-bold text-slate-900">
                      {institutionName}
                    </h2>
                    <p className="mt-1 text-xs font-semibold tracking-widest text-slate-500">
                      FEE PAYMENT RECEIPT
                    </p>
                  </div>
                </div>

                <h2 className="mt-8 text-center text-xl font-bold tracking-wider text-slate-900">
                  PAYMENT RECEIPT
                </h2>

                <div className="mt-6 grid grid-cols-2 gap-3 border border-slate-200 bg-slate-50 p-4 text-sm">
                  <div>
                    <p className="text-xs text-slate-500">Receipt Number</p>
                    <p className="mt-1 font-bold text-slate-900">
                      {receiptPayment.receipt_no || "—"}
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="text-xs text-slate-500">Payment Date</p>
                    <p className="mt-1 font-bold text-slate-900">
                      {dateLabel(receiptPayment.payment_date)}
                    </p>
                  </div>
                </div>

                <div className="mt-8">
                  <h3 className="border-b border-slate-300 pb-2 text-sm font-bold uppercase tracking-wide text-slate-800">
                    Student Details
                  </h3>

                  <div className="mt-5 grid grid-cols-2 gap-x-8 gap-y-6 text-sm">
                    <div>
                      <p className="text-xs text-slate-500">Student Name</p>
                      <p className="mt-1 font-semibold">
                        {historyRow.student.full_name}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-slate-500">Student Code</p>
                      <p className="mt-1 font-semibold">
                        {historyRow.student.student_code}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-slate-500">Class</p>
                      <p className="mt-1 font-semibold">
                        {historyRow.className}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-slate-500">Section</p>
                      <p className="mt-1 font-semibold">
                        {historyRow.sectionName}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-slate-500">Roll Number</p>
                      <p className="mt-1 font-semibold">
                        {historyRow.rollNumber}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-slate-500">Academic Year</p>
                      <p className="mt-1 font-semibold">
                        {academicYearName}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-8">
                  <h3 className="border-b border-slate-300 pb-2 text-sm font-bold uppercase tracking-wide text-slate-800">
                    Payment Details
                  </h3>

                  <div className="mt-5 grid grid-cols-2 gap-6 text-sm">
                    <div>
                      <p className="text-xs text-slate-500">Payment Mode</p>
                      <p className="mt-1 font-semibold uppercase">
                        {receiptPayment.payment_mode.replace(/_/g, " ")}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-slate-500">Reference Number</p>
                      <p className="mt-1 break-all font-semibold">
                        {receiptPayment.reference_no || "—"}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-10 border-2 border-slate-700 bg-slate-50 px-4 py-8 text-center">
                  <p className="text-xs font-bold uppercase tracking-widest text-slate-600">
                    Amount Received
                  </p>
                  <p className="mt-3 text-3xl font-bold text-slate-900">
                    {currency(numberValue(receiptPayment.amount))}
                  </p>
                </div>

                <p className="mt-6 text-center text-sm text-slate-600">
                  Payment received with thanks.
                </p>

                <div className="mt-24 grid grid-cols-2 gap-12 text-center text-xs">
                  <div className="border-t border-slate-500 pt-3 font-semibold">
                    Parent / Guardian
                  </div>
                  <div className="border-t border-slate-500 pt-3 font-semibold">
                    Authorised Signatory
                  </div>
                </div>

                <div className="mt-12 border-t border-slate-200 pt-3 text-center text-xs text-slate-500">
                  This is a computer-generated fee receipt.
                </div>
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-3">
              <button
                type="button"
                onClick={handlePrintReceipt}
                className="rounded-lg bg-indigo-600 px-6 py-3 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                Print A4 Receipt
              </button>

              <button
                type="button"
                onClick={() => setReceiptPayment(null)}
                className="rounded-lg border border-slate-200 bg-white px-6 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
