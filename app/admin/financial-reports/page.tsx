
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type AcademicYear = {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
};

type Student = {
  id: string;
  full_name: string;
  student_code: string;
  is_active: boolean;
};

type SchoolClass = {
  id: string;
  name: string;
};

type Section = {
  id: string;
  class_id: string;
  name: string;
};

type Enrollment = {
  student_id: string;
  academic_year_id: string;
  class_id: string;
  section_id: string | null;
  roll_number: string | null;
  status: string | null;
};

type StudentFeeRecord = {
  student_fee_id: string;
  institution_id: string;
  academic_year_id: string;
  student_id: string;
  class_id: string;
  admission_fee: number | null;
  tuition_fee: number | null;
  annual_fee: number | null;
  exam_fee: number | null;
  other_fee: number | null;
  transport_fee: number | null;
  computer_fee: number | null;
  library_fee: number | null;
  activity_fee: number | null;
  gross_amount: number;
  discount_type: string | null;
  discount_amount: number;
  net_payable: number;
  amount_paid: number;
  balance_due: number;
  payment_status: string | null;
  created_at: string;
};

type StudentFeePayment = {
  payment_id: string;
  institution_id: string;
  student_fee_id: string;
  installment_id: string | null;
  receipt_no: string | null;
  payment_date: string;
  amount: number;
  payment_mode: string;
  reference_no: string | null;
  created_at: string;
};

type ReportRow = {
  record: StudentFeeRecord;
  student: Student | undefined;
  enrollment: Enrollment | undefined;
  className: string;
  sectionName: string;
  rollNumber: string;
  grossAmount: number;
  discountAmount: number;
  payableAmount: number;
  paidAmount: number;
  balance: number;
  status: string;
};

type PaymentRow = {
  payment: StudentFeePayment;
  record: StudentFeeRecord | undefined;
  student: Student | undefined;
  className: string;
  sectionName: string;
};

const formatINR = (value: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(value || 0));

const formatDate = (value: string | null | undefined) => {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const inputClass =
  "w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

const numberValue = (value: number | null | undefined) =>
  Number(value || 0);

const csvCell = (value: unknown) => {
  let text = String(value ?? "");

  if (/^[=+\-@]/.test(text)) {
    text = "'" + text;
  }

  return `"${text.replace(/"/g, '""')}"`;
};

const downloadCSV = (filename: string, headers: string[], rows: unknown[][]) => {
  const content = [
    headers.map(csvCell).join(","),
    ...rows.map((row) => row.map(csvCell).join(",")),
  ].join("\r\n");

  const blob = new Blob(["\uFEFF" + content], {
    type: "text/csv;charset=utf-8;",
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();

  URL.revokeObjectURL(url);
};

const xmlCell = (value: unknown, type: "String" | "Number" = "String") => {
  const safeValue = String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

  return `<Cell><Data ss:Type="${type}">${safeValue}</Data></Cell>`;
};

const downloadExcel = (
  filename: string,
  headers: string[],
  rows: unknown[][]
) => {
  const headerRow = `<Row>${headers
    .map((header) => xmlCell(header))
    .join("")}</Row>`;

  const dataRows = rows
    .map(
      (row) =>
        `<Row>${row
          .map((value) =>
            typeof value === "number"
              ? xmlCell(value, "Number")
              : xmlCell(value)
          )
          .join("")}</Row>`
    )
    .join("");

  const workbook = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook
 xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Worksheet ss:Name="Financial Report">
  <Table>
   ${headerRow}
   ${dataRows}
  </Table>
 </Worksheet>
</Workbook>`;

  const blob = new Blob([workbook], {
    type: "application/vnd.ms-excel;charset=utf-8;",
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();

  URL.revokeObjectURL(url);
};

export default function FinancialReportsPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [institutionName, setInstitutionName] = useState("");

  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [feeRecords, setFeeRecords] = useState<StudentFeeRecord[]>([]);
  const [feePayments, setFeePayments] = useState<StudentFeePayment[]>([]);

  const [selectedYear, setSelectedYear] = useState("");
  const [selectedClass, setSelectedClass] = useState("all");
  const [selectedSection, setSelectedSection] = useState("all");
  const [studentFeeStatus, setStudentFeeStatus] = useState("all");

  const [search, setSearch] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const [activeTab, setActiveTab] = useState<
    "overview" | "students" | "payments"
  >("overview");

  const loadReportData = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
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
        .eq("role", "institution_admin");

      if (membershipError) throw membershipError;

      if (!memberships || memberships.length !== 1) {
        throw new Error(
          "Your account must have exactly one institution administrator membership."
        );
      }

      const institutionId = memberships[0].institution_id;

      const { data: institution, error: institutionError } = await supabase
        .from("institutions")
        .select("name")
        .eq("id", institutionId)
        .maybeSingle();

      if (institutionError) throw institutionError;

      setInstitutionName(institution?.name || "Institution");

      const [
        yearsResult,
        studentsResult,
        classesResult,
        sectionsResult,
        enrollmentsResult,
        recordsResult,
        paymentsResult,
      ] = await Promise.all([
        supabase
          .from("academic_years")
          .select("id, name, start_date, end_date, is_current")
          .eq("institution_id", institutionId)
          .order("start_date", { ascending: false }),

        supabase
          .from("students")
          .select("id, full_name, student_code, is_active")
          .eq("institution_id", institutionId),

        supabase
          .from("classes")
          .select("id, name")
          .eq("institution_id", institutionId)
          .order("name"),

        supabase
          .from("sections")
          .select("id, class_id, name")
          .eq("institution_id", institutionId)
          .order("name"),

        supabase
          .from("enrollments")
          .select(
            "student_id, academic_year_id, class_id, section_id, roll_number, status"
          )
          .eq("institution_id", institutionId),

        supabase
          .from("student_fee_records")
          .select(
            "student_fee_id, institution_id, academic_year_id, student_id, class_id, admission_fee, tuition_fee, annual_fee, exam_fee, other_fee, transport_fee, computer_fee, library_fee, activity_fee, gross_amount, discount_type, discount_amount, net_payable, amount_paid, balance_due, payment_status, created_at"
          )
          .eq("institution_id", institutionId),

        supabase
          .from("student_fee_record_payments")
          .select(
            "payment_id, institution_id, student_fee_id, installment_id, receipt_no, payment_date, amount, payment_mode, reference_no, created_at"
          )
          .eq("institution_id", institutionId)
          .order("payment_date", { ascending: false }),
      ]);

      const results = [
        yearsResult,
        studentsResult,
        classesResult,
        sectionsResult,
        enrollmentsResult,
        recordsResult,
        paymentsResult,
      ];

      const failedResult = results.find((result) => result.error);

      if (failedResult?.error) throw failedResult.error;

      const years = (yearsResult.data || []) as AcademicYear[];

      setAcademicYears(years);
      setStudents((studentsResult.data || []) as Student[]);
      setClasses((classesResult.data || []) as SchoolClass[]);
      setSections((sectionsResult.data || []) as Section[]);
      setEnrollments((enrollmentsResult.data || []) as Enrollment[]);
      setFeeRecords((recordsResult.data || []) as StudentFeeRecord[]);
      setFeePayments((paymentsResult.data || []) as StudentFeePayment[]);

      const currentYear = years.find((year) => year.is_current);

      setSelectedYear((previous) => {
        if (previous && years.some((year) => year.id === previous)) {
          return previous;
        }

        return currentYear?.id || years[0]?.id || "";
      });
    } catch (err: unknown) {
      console.error("Financial reports loading error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to load financial reports."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadReportData();
  }, [loadReportData]);

  const studentMap = useMemo(
    () => new Map(students.map((student) => [student.id, student])),
    [students]
  );

  const classMap = useMemo(
    () => new Map(classes.map((item) => [item.id, item.name])),
    [classes]
  );

  const sectionMap = useMemo(
    () => new Map(sections.map((item) => [item.id, item.name])),
    [sections]
  );

  const enrollmentMap = useMemo(() => {
    const map = new Map<string, Enrollment>();

    enrollments.forEach((enrollment) => {
      if (enrollment.academic_year_id === selectedYear) {
        map.set(enrollment.student_id, enrollment);
      }
    });

    return map;
  }, [enrollments, selectedYear]);

  const feeRecordMap = useMemo(
    () => new Map(feeRecords.map((record) => [record.student_fee_id, record])),
    [feeRecords]
  );

  const selectedYearClasses = useMemo(() => {
    const classIds = new Set(
      feeRecords
        .filter((record) => record.academic_year_id === selectedYear)
        .map((record) => record.class_id)
    );

    return classes.filter((item) => classIds.has(item.id));
  }, [classes, feeRecords, selectedYear]);

  const availableSections = useMemo(() => {
    if (selectedClass === "all") {
      const yearSectionIds = new Set(
        enrollments
          .filter((item) => item.academic_year_id === selectedYear)
          .map((item) => item.section_id)
          .filter(Boolean)
      );

      return sections.filter((section) => yearSectionIds.has(section.id));
    }

    return sections.filter(
      (section) => section.class_id === selectedClass
    );
  }, [sections, selectedClass, enrollments, selectedYear]);

  const reportRows = useMemo<ReportRow[]>(() => {
    return feeRecords
      .filter((record) => record.academic_year_id === selectedYear)
      .map((record) => {
        const student = studentMap.get(record.student_id);
        const enrollment = enrollmentMap.get(record.student_id);

        const grossAmount = numberValue(record.gross_amount);
        const discountAmount = numberValue(record.discount_amount);
        const payableAmount = numberValue(record.net_payable);
        const paidAmount = numberValue(record.amount_paid);
        const balance = Math.max(0, numberValue(record.balance_due));

        const status =
          balance <= 0
            ? "Paid"
            : paidAmount > 0
              ? "Partially Paid"
              : "Unpaid";

        return {
          record,
          student,
          enrollment,
          className: classMap.get(record.class_id) || "—",
          sectionName: enrollment?.section_id
            ? sectionMap.get(enrollment.section_id) || "—"
            : "—",
          rollNumber: enrollment?.roll_number || "—",
          grossAmount,
          discountAmount,
          payableAmount,
          paidAmount,
          balance,
          status,
        };
      })
      .filter((row) => {
        if (!row.student) return false;

        if (
          selectedClass !== "all" &&
          row.record.class_id !== selectedClass
        ) {
          return false;
        }

        if (
          selectedSection !== "all" &&
          row.enrollment?.section_id !== selectedSection
        ) {
          return false;
        }

        const term = search.trim().toLowerCase();

        if (term) {
          const matches =
            row.student.full_name.toLowerCase().includes(term) ||
            row.student.student_code.toLowerCase().includes(term) ||
            row.rollNumber.toLowerCase().includes(term);

          if (!matches) return false;
        }

        if (studentFeeStatus === "paid" && row.status !== "Paid") {
          return false;
        }

        if (
          studentFeeStatus === "partial" &&
          row.status !== "Partially Paid"
        ) {
          return false;
        }

        if (studentFeeStatus === "unpaid" && row.status !== "Unpaid") {
          return false;
        }

        return true;
      });
  }, [
    feeRecords,
    selectedYear,
    studentMap,
    enrollmentMap,
    classMap,
    sectionMap,
    selectedClass,
    selectedSection,
    search,
    studentFeeStatus,
  ]);

  const filteredPayments = useMemo<PaymentRow[]>(() => {
    return feePayments
      .filter((payment) => {
        const record = feeRecordMap.get(payment.student_fee_id);

        if (!record || record.academic_year_id !== selectedYear) {
          return false;
        }

        const enrollment = enrollmentMap.get(record.student_id);

        if (
          selectedClass !== "all" &&
          record.class_id !== selectedClass
        ) {
          return false;
        }

        if (
          selectedSection !== "all" &&
          enrollment?.section_id !== selectedSection
        ) {
          return false;
        }

        const paymentDate = (
          payment.payment_date || payment.created_at || ""
        ).slice(0, 10);

        if (fromDate && (!paymentDate || paymentDate < fromDate)) {
          return false;
        }

        if (toDate && (!paymentDate || paymentDate > toDate)) {
          return false;
        }

        const student = studentMap.get(record.student_id);
        const term = search.trim().toLowerCase();

        if (term) {
          const matches =
            (student?.full_name || "").toLowerCase().includes(term) ||
            (student?.student_code || "").toLowerCase().includes(term) ||
            (payment.receipt_no || "").toLowerCase().includes(term) ||
            (payment.reference_no || "").toLowerCase().includes(term);

          if (!matches) return false;
        }

        return true;
      })
      .map((payment) => {
        const record = feeRecordMap.get(payment.student_fee_id);
        const student = record
          ? studentMap.get(record.student_id)
          : undefined;
        const enrollment = record
          ? enrollmentMap.get(record.student_id)
          : undefined;

        return {
          payment,
          record,
          student,
          className: record
            ? classMap.get(record.class_id) || "—"
            : "—",
          sectionName: enrollment?.section_id
            ? sectionMap.get(enrollment.section_id) || "—"
            : "—",
        };
      });
  }, [
    feePayments,
    feeRecordMap,
    selectedYear,
    enrollmentMap,
    selectedClass,
    selectedSection,
    fromDate,
    toDate,
    search,
    studentMap,
    classMap,
    sectionMap,
  ]);

  const summary = useMemo(() => {
    const totalAssigned = reportRows.reduce(
      (sum, row) => sum + row.grossAmount,
      0
    );

    const totalDiscount = reportRows.reduce(
      (sum, row) => sum + row.discountAmount,
      0
    );

    const totalPayable = reportRows.reduce(
      (sum, row) => sum + row.payableAmount,
      0
    );

    const totalCollected = reportRows.reduce(
      (sum, row) => sum + row.paidAmount,
      0
    );

    const totalOutstanding = reportRows.reduce(
      (sum, row) => sum + row.balance,
      0
    );

    const periodCollection = filteredPayments.reduce(
      (sum, row) => sum + numberValue(row.payment.amount),
      0
    );

    return {
      totalAssigned,
      totalDiscount,
      totalPayable,
      totalCollected,
      totalOutstanding,
      periodCollection,
      studentCount: new Set(
        reportRows.map((row) => row.record.student_id)
      ).size,
      fullyPaid: reportRows.filter((row) => row.status === "Paid").length,
      partiallyPaid: reportRows.filter(
        (row) => row.status === "Partially Paid"
      ).length,
      unpaid: reportRows.filter((row) => row.status === "Unpaid").length,
    };
  }, [reportRows, filteredPayments]);

  const paymentMethodSummary = useMemo(() => {
    const totals = new Map<string, number>();

    filteredPayments.forEach((row) => {
      const method = row.payment.payment_mode || "Other";

      totals.set(
        method,
        (totals.get(method) || 0) + numberValue(row.payment.amount)
      );
    });

    return Array.from(totals.entries()).sort((a, b) => b[1] - a[1]);
  }, [filteredPayments]);

  const classSummary = useMemo(() => {
    const totals = new Map<
      string,
      { payable: number; collected: number; balance: number }
    >();

    reportRows.forEach((row) => {
      const current = totals.get(row.className) || {
        payable: 0,
        collected: 0,
        balance: 0,
      };

      current.payable += row.payableAmount;
      current.collected += row.paidAmount;
      current.balance += row.balance;

      totals.set(row.className, current);
    });

    return Array.from(totals.entries()).sort((a, b) =>
      a[0].localeCompare(b[0])
    );
  }, [reportRows]);

  const exportHeaders =
    activeTab === "payments"
      ? [
          "Payment Date",
          "Student Name",
          "Admission Code",
          "Class",
          "Section",
          "Receipt Number",
          "Payment Mode",
          "Reference Number",
          "Amount",
        ]
      : [
          "Student Name",
          "Admission Code",
          "Class",
          "Section",
          "Roll Number",
          "Gross Fee",
          "Discount",
          "Net Payable",
          "Amount Paid",
          "Balance Due",
          "Fee Status",
        ];

  const exportRows: unknown[][] =
    activeTab === "payments"
      ? filteredPayments.map((row) => [
          formatDate(row.payment.payment_date),
          row.student?.full_name || "Unknown",
          row.student?.student_code || "",
          row.className,
          row.sectionName,
          row.payment.receipt_no || "",
          row.payment.payment_mode || "",
          row.payment.reference_no || "",
          numberValue(row.payment.amount),
        ])
      : reportRows.map((row) => [
          row.student?.full_name || "Unknown",
          row.student?.student_code || "",
          row.className,
          row.sectionName,
          row.rollNumber,
          row.grossAmount,
          row.discountAmount,
          row.payableAmount,
          row.paidAmount,
          row.balance,
          row.status,
        ]);

  const selectedYearName =
    academicYears.find((year) => year.id === selectedYear)?.name ||
    "Financial Report";

  const exportBaseName = `Edify_Financial_Report_${selectedYearName.replace(
    /[^a-zA-Z0-9-_]/g,
    "_"
  )}_${activeTab === "payments" ? "Payments" : "Student_Fees"}`;

  const handleExportCSV = () => {
    downloadCSV(`${exportBaseName}.csv`, exportHeaders, exportRows);
  };

  const handleExportExcel = () => {
    downloadExcel(`${exportBaseName}.xls`, exportHeaders, exportRows);
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    router.replace("/login");
  };

  const clearFilters = () => {
    setSelectedClass("all");
    setSelectedSection("all");
    setStudentFeeStatus("all");
    setSearch("");
    setFromDate("");
    setToDate("");
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          <p className="mt-4 text-sm text-gray-600">
            Loading financial reports...
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50">
        <header className="flex items-center justify-between border-b bg-white px-5 py-3 shadow-sm md:px-8">
          <Image
            src="/edify-logo.png"
            alt="Edify"
            width={150}
            height={55}
            className="h-12 w-auto object-contain"
            priority
          />
          <button
            onClick={handleSignOut}
            className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
          >
            Sign Out
          </button>
        </header>

        <main className="mx-auto max-w-5xl px-5 py-8">
          <Link
            href="/admin"
            className="text-sm font-medium text-blue-600 hover:text-blue-800"
          >
            ← Back to Dashboard
          </Link>

          <h1 className="mt-5 text-2xl font-bold text-gray-900">
            Financial Reports
          </h1>

          <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
            {error}
          </div>

          <button
            onClick={loadReportData}
            className="mt-4 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Try Again
          </button>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="flex items-center justify-between border-b bg-white px-5 py-3 shadow-sm md:px-8 print:hidden">
        <Image
          src="/edify-logo.png"
          alt="Edify"
          width={150}
          height={55}
          className="h-12 w-auto object-contain"
          priority
        />

        <button
          onClick={handleSignOut}
          className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-700"
        >
          Sign Out
        </button>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 md:px-8">
        <div className="print:hidden">
          <Link
            href="/admin"
            className="text-sm font-medium text-blue-600 hover:text-blue-800"
          >
            ← Back to Dashboard
          </Link>

          <div className="mt-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <h1 className="text-2xl font-bold text-gray-900 md:text-3xl">
                Financial Reports
              </h1>
              <p className="mt-1 text-sm text-gray-500">
                {institutionName} · Fee collection and outstanding balances
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                onClick={loadReportData}
                className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Refresh
              </button>

              <button
                onClick={handleExportCSV}
                className="rounded-lg border border-green-600 bg-white px-4 py-2 text-sm font-semibold text-green-700 hover:bg-green-50"
              >
                Export CSV
              </button>

              <button
                onClick={handleExportExcel}
                className="rounded-lg bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800"
              >
                Export Excel
              </button>

              <button
                onClick={() => window.print()}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Print / Save PDF
              </button>
            </div>
          </div>
        </div>

        <div className="mt-6 rounded-xl border border-gray-200 bg-white p-4 shadow-sm print:hidden">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-gray-600">
                Academic Year
              </label>
              <select
                className={inputClass}
                value={selectedYear}
                onChange={(event) => {
                  setSelectedYear(event.target.value);
                  setSelectedClass("all");
                  setSelectedSection("all");
                }}
              >
                {academicYears.map((year) => (
                  <option key={year.id} value={year.id}>
                    {year.name}
                    {year.is_current ? " (Current)" : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-gray-600">
                Class
              </label>
              <select
                className={inputClass}
                value={selectedClass}
                onChange={(event) => {
                  setSelectedClass(event.target.value);
                  setSelectedSection("all");
                }}
              >
                <option value="all">All Classes</option>
                {selectedYearClasses.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-gray-600">
                Section
              </label>
              <select
                className={inputClass}
                value={selectedSection}
                onChange={(event) =>
                  setSelectedSection(event.target.value)
                }
              >
                <option value="all">All Sections</option>
                {availableSections.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-gray-600">
                Student Fee Status
              </label>
              <select
                className={inputClass}
                value={studentFeeStatus}
                onChange={(event) =>
                  setStudentFeeStatus(event.target.value)
                }
              >
                <option value="all">All Students</option>
                <option value="paid">Fully Paid</option>
                <option value="partial">Partially Paid</option>
                <option value="unpaid">Unpaid</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-gray-600">
                Search Student / Admission Code / Reference
              </label>
              <input
                className={inputClass}
                placeholder="Enter student name, code, receipt or reference..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-gray-600">
                Payment From
              </label>
              <input
                type="date"
                className={inputClass}
                value={fromDate}
                onChange={(event) => setFromDate(event.target.value)}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-gray-600">
                Payment To
              </label>
              <input
                type="date"
                className={inputClass}
                value={toDate}
                onChange={(event) => setToDate(event.target.value)}
              />
            </div>
          </div>

          <div className="mt-3 flex justify-end">
            <button
              onClick={clearFilters}
              className="text-sm font-semibold text-blue-600 hover:text-blue-800"
            >
              Clear Filters
            </button>
          </div>
        </div>

        {!selectedYear ? (
          <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-800">
            No academic year is available for this institution yet.
          </div>
        ) : (
          <>
            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-medium text-gray-500">
                  Total Fee Assigned
                </p>
                <p className="mt-2 text-2xl font-bold text-gray-900">
                  {formatINR(summary.totalAssigned)}
                </p>
                <p className="mt-1 text-xs text-gray-500">
                  Before discounts
                </p>
              </div>

              <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-medium text-gray-500">
                  Total Fee Collected
                </p>
                <p className="mt-2 text-2xl font-bold text-green-700">
                  {formatINR(summary.totalCollected)}
                </p>
                <p className="mt-1 text-xs text-gray-500">
                  Recorded student fee payments
                </p>
              </div>

              <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-medium text-gray-500">
                  Outstanding Balance
                </p>
                <p className="mt-2 text-2xl font-bold text-red-600">
                  {formatINR(summary.totalOutstanding)}
                </p>
                <p className="mt-1 text-xs text-gray-500">
                  Remaining fee balance
                </p>
              </div>

              <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
                <p className="text-sm font-medium text-gray-500">
                  Total Discounts
                </p>
                <p className="mt-2 text-2xl font-bold text-amber-600">
                  {formatINR(summary.totalDiscount)}
                </p>
                <p className="mt-1 text-xs text-gray-500">
                  Discounts applied to student fees
                </p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
              <div className="rounded-xl border border-gray-200 bg-white p-4">
                <p className="text-xs text-gray-500">Students with Fees</p>
                <p className="mt-1 text-xl font-bold text-gray-900">
                  {summary.studentCount}
                </p>
              </div>

              <div className="rounded-xl border border-gray-200 bg-white p-4">
                <p className="text-xs text-gray-500">Fully Paid</p>
                <p className="mt-1 text-xl font-bold text-green-700">
                  {summary.fullyPaid}
                </p>
              </div>

              <div className="rounded-xl border border-gray-200 bg-white p-4">
                <p className="text-xs text-gray-500">Partially Paid</p>
                <p className="mt-1 text-xl font-bold text-amber-600">
                  {summary.partiallyPaid}
                </p>
              </div>

              <div className="rounded-xl border border-gray-200 bg-white p-4">
                <p className="text-xs text-gray-500">Unpaid</p>
                <p className="mt-1 text-xl font-bold text-red-600">
                  {summary.unpaid}
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-2 border-b border-gray-200 print:hidden">
              {[
                { id: "overview", label: "Overview" },
                { id: "students", label: "Student Fee Details" },
                { id: "payments", label: "Payment History" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() =>
                    setActiveTab(
                      tab.id as "overview" | "students" | "payments"
                    )
                  }
                  className={`border-b-2 px-4 py-3 text-sm font-semibold transition ${
                    activeTab === tab.id
                      ? "border-blue-600 text-blue-700"
                      : "border-transparent text-gray-500 hover:text-gray-800"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="hidden print:block">
              <h2 className="mt-6 text-xl font-bold">
                Financial Report — {selectedYearName}
              </h2>
              <p className="mt-1 text-sm text-gray-500">
                {institutionName}
              </p>
            </div>

            {activeTab === "overview" && (
              <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
                <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
                  <h2 className="text-lg font-bold text-gray-900">
                    Class-wise Fee Summary
                  </h2>
                  <p className="mt-1 text-xs text-gray-500">
                    Payable fees, collections and outstanding amounts
                  </p>

                  {classSummary.length === 0 ? (
                    <p className="py-8 text-center text-sm text-gray-500">
                      No fee records found for this academic year.
                    </p>
                  ) : (
                    <div className="mt-4 overflow-x-auto">
                      <table className="w-full min-w-[500px] text-left text-sm">
                        <thead>
                          <tr className="border-b bg-gray-50 text-xs uppercase text-gray-500">
                            <th className="px-3 py-3">Class</th>
                            <th className="px-3 py-3 text-right">Payable</th>
                            <th className="px-3 py-3 text-right">Collected</th>
                            <th className="px-3 py-3 text-right">Balance</th>
                          </tr>
                        </thead>
                        <tbody>
                          {classSummary.map(([name, values]) => (
                            <tr key={name} className="border-b last:border-0">
                              <td className="px-3 py-3 font-medium text-gray-800">
                                {name}
                              </td>
                              <td className="px-3 py-3 text-right">
                                {formatINR(values.payable)}
                              </td>
                              <td className="px-3 py-3 text-right font-medium text-green-700">
                                {formatINR(values.collected)}
                              </td>
                              <td className="px-3 py-3 text-right font-medium text-red-600">
                                {formatINR(values.balance)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
                  <h2 className="text-lg font-bold text-gray-900">
                    Collection by Payment Method
                  </h2>
                  <p className="mt-1 text-xs text-gray-500">
                    Payments received within the selected date range
                  </p>

                  {paymentMethodSummary.length === 0 ? (
                    <p className="py-8 text-center text-sm text-gray-500">
                      No payment records found for the selected filters.
                    </p>
                  ) : (
                    <div className="mt-4 space-y-4">
                      {paymentMethodSummary.map(([method, amount]) => {
                        const percentage =
                          summary.periodCollection > 0
                            ? (amount / summary.periodCollection) * 100
                            : 0;

                        return (
                          <div key={method}>
                            <div className="mb-1 flex items-center justify-between gap-3 text-sm">
                              <span className="font-medium capitalize text-gray-700">
                                {method.replaceAll("_", " ")}
                              </span>
                              <span className="font-semibold text-gray-900">
                                {formatINR(amount)}
                              </span>
                            </div>
                            <div className="h-2.5 overflow-hidden rounded-full bg-gray-100">
                              <div
                                className="h-full rounded-full bg-blue-600"
                                style={{
                                  width: `${Math.min(percentage, 100)}%`,
                                }}
                              />
                            </div>
                            <p className="mt-1 text-right text-xs text-gray-500">
                              {percentage.toFixed(1)}%
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="mt-6 border-t border-gray-100 pt-4">
                    <p className="text-sm text-gray-500">
                      Collection in selected date range
                    </p>
                    <p className="mt-1 text-xl font-bold text-green-700">
                      {formatINR(summary.periodCollection)}
                    </p>
                  </div>
                </section>
              </div>
            )}

            {activeTab === "students" && (
              <section className="mt-6 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
                <div className="flex flex-col justify-between gap-2 border-b border-gray-100 p-5 sm:flex-row sm:items-center">
                  <div>
                    <h2 className="text-lg font-bold text-gray-900">
                      Student Fee Details
                    </h2>
                    <p className="mt-1 text-xs text-gray-500">
                      {reportRows.length} fee record(s) matching your filters
                    </p>
                  </div>
                  <p className="text-sm font-semibold text-gray-700">
                    Outstanding:{" "}
                    <span className="text-red-600">
                      {formatINR(
                        reportRows.reduce((sum, row) => sum + row.balance, 0)
                      )}
                    </span>
                  </p>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1050px] text-left text-sm">
                    <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                      <tr>
                        <th className="px-4 py-3">Student</th>
                        <th className="px-4 py-3">Class / Section</th>
                        <th className="px-4 py-3 text-right">Gross Fee</th>
                        <th className="px-4 py-3 text-right">Discount</th>
                        <th className="px-4 py-3 text-right">Payable</th>
                        <th className="px-4 py-3 text-right">Paid</th>
                        <th className="px-4 py-3 text-right">Balance</th>
                        <th className="px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reportRows.map((row) => (
                        <tr
                          key={row.record.student_fee_id}
                          className="border-t border-gray-100 hover:bg-gray-50"
                        >
                          <td className="px-4 py-3">
                            <p className="font-semibold text-gray-900">
                              {row.student?.full_name || "Unknown"}
                            </p>
                            <p className="text-xs text-gray-500">
                              {row.student?.student_code || "—"}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-gray-700">
                            {row.className} / {row.sectionName}
                            <p className="text-xs text-gray-500">
                              Roll: {row.rollNumber}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right">
                            {formatINR(row.grossAmount)}
                          </td>
                          <td className="px-4 py-3 text-right text-gray-500">
                            {formatINR(row.discountAmount)}
                          </td>
                          <td className="px-4 py-3 text-right font-medium">
                            {formatINR(row.payableAmount)}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-green-700">
                            {formatINR(row.paidAmount)}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-red-600">
                            {formatINR(row.balance)}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                                row.status === "Paid"
                                  ? "bg-green-100 text-green-700"
                                  : row.status === "Partially Paid"
                                    ? "bg-amber-100 text-amber-700"
                                    : "bg-red-100 text-red-700"
                              }`}
                            >
                              {row.status}
                            </span>
                          </td>
                        </tr>
                      ))}

                      {reportRows.length === 0 && (
                        <tr>
                          <td
                            colSpan={8}
                            className="px-4 py-12 text-center text-gray-500"
                          >
                            No student fee records found for these filters.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {activeTab === "payments" && (
              <section className="mt-6 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
                <div className="border-b border-gray-100 p-5">
                  <h2 className="text-lg font-bold text-gray-900">
                    Payment History
                  </h2>
                  <p className="mt-1 text-xs text-gray-500">
                    {filteredPayments.length} payment record(s) matching your filters
                  </p>
                  <p className="mt-2 text-sm font-semibold text-green-700">
                    Total in selected date range:{" "}
                    {formatINR(summary.periodCollection)}
                  </p>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[950px] text-left text-sm">
                    <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                      <tr>
                        <th className="px-4 py-3">Payment Date</th>
                        <th className="px-4 py-3">Student</th>
                        <th className="px-4 py-3">Class / Section</th>
                        <th className="px-4 py-3">Receipt No.</th>
                        <th className="px-4 py-3">Payment Mode</th>
                        <th className="px-4 py-3">Reference</th>
                        <th className="px-4 py-3 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredPayments.map((row) => (
                        <tr
                          key={row.payment.payment_id}
                          className="border-t border-gray-100 hover:bg-gray-50"
                        >
                          <td className="px-4 py-3">
                            {formatDate(row.payment.payment_date)}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-gray-900">
                              {row.student?.full_name || "Unknown"}
                            </p>
                            <p className="text-xs text-gray-500">
                              {row.student?.student_code || "—"}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            {row.className} / {row.sectionName}
                          </td>
                          <td className="px-4 py-3">
                            {row.payment.receipt_no || "—"}
                          </td>
                          <td className="px-4 py-3 capitalize">
                            {(row.payment.payment_mode || "Other").replaceAll(
                              "_",
                              " "
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {row.payment.reference_no || "—"}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold">
                            {formatINR(numberValue(row.payment.amount))}
                          </td>
                        </tr>
                      ))}

                      {filteredPayments.length === 0 && (
                        <tr>
                          <td
                            colSpan={7}
                            className="px-4 py-12 text-center text-gray-500"
                          >
                            No payment records found for these filters.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </>
        )}
      </main>

      <style jsx global>{`
        @media print {
          body {
            background: white !important;
          }

          header,
          button,
          input,
          select,
          nav {
            display: none !important;
          }

          main {
            max-width: 100% !important;
            padding: 0 !important;
          }

          section,
          .rounded-xl {
            break-inside: avoid;
          }

          table {
            width: 100%;
            border-collapse: collapse;
          }

          th,
          td {
            border: 1px solid #ddd;
            padding: 6px !important;
            font-size: 10px !important;
          }
        }
      `}</style>
    </div>
  );
}
