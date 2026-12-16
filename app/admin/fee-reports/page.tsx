
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type AcademicYear = {
  id: string;
  name: string;
  is_current: boolean;
};

type ClassItem = {
  id: string;
  name: string;
};

type FeeRecord = {
  student_fee_id: string;
  institution_id: string;
  student_id: string;
  class_id: string | null;
  academic_year_id: string;
  admission_fee: number | null;
  tuition_fee: number | null;
  annual_fee: number | null;
  exam_fee: number | null;
  computer_fee: number | null;
  library_fee: number | null;
  transport_fee: number | null;
  activity_fee: number | null;
  other_fee: number | null;
  gross_amount: number | null;
  discount_type: string | null;
  discount_amount: number | null;
  net_payable: number | null;
  amount_paid: number | null;
  balance_due: number | null;
  payment_status: string | null;
};

type Payment = {
  payment_id: string;
  institution_id: string;
  student_fee_id: string;
  amount: number | null;
  payment_mode: string | null;
  payment_date: string;
  receipt_no: string | null;
  reference_no: string | null;
};

type Student = {
  id: string;
  full_name: string;
};

type ClassSummary = {
  classId: string;
  className: string;
  students: number;
  demand: number;
  collected: number;
  pending: number;
  discount: number;
};

const feeHeads = [
  { key: "admission_fee", label: "Admission Fee" },
  { key: "tuition_fee", label: "Tuition Fee" },
  { key: "annual_fee", label: "Annual Fee" },
  { key: "exam_fee", label: "Examination Fee" },
  { key: "computer_fee", label: "Computer Fee" },
  { key: "library_fee", label: "Library Fee" },
  { key: "transport_fee", label: "Transport Fee" },
  { key: "activity_fee", label: "Activity Fee" },
  { key: "other_fee", label: "Other Fee" },
] as const;

const money = (value: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value || 0);

const numberValue = (value: number | null | undefined) =>
  Number(value || 0);

const dateLabel = (value: string) => {
  if (!value) return "—";
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

export default function FeeReportsPage() {
  const router = useRouter();

  const [institutionId, setInstitutionId] = useState("");
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [selectedYear, setSelectedYear] = useState("");
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [selectedClass, setSelectedClass] = useState("all");

  const [feeRecords, setFeeRecords] = useState<FeeRecord[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [students, setStudents] = useState<Student[]>([]);

  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);

  const loadReport = useCallback(
    async (currentInstitutionId: string, academicYearId: string) => {
      if (!currentInstitutionId || !academicYearId) return;

      setLoading(true);
      setError("");

      try {
        // Load fee records in pages to avoid silently truncating results.
        const allRecords: FeeRecord[] = [];
        const pageSize = 1000;
        let start = 0;

        while (true) {
          const { data, error: recordsError } = await supabase
            .from("student_fee_records")
            .select(
              `
                student_fee_id,
                institution_id,
                student_id,
                class_id,
                academic_year_id,
                admission_fee,
                tuition_fee,
                annual_fee,
                exam_fee,
                computer_fee,
                library_fee,
                transport_fee,
                activity_fee,
                other_fee,
                gross_amount,
                discount_type,
                discount_amount,
                net_payable,
                amount_paid,
                balance_due,
                payment_status
              `
            )
            .eq("institution_id", currentInstitutionId)
            .eq("academic_year_id", academicYearId)
            .order("student_fee_id")
            .range(start, start + pageSize - 1);

          if (recordsError) throw recordsError;

          const batch = (data || []) as FeeRecord[];
          allRecords.push(...batch);

          if (batch.length < pageSize) break;
          start += pageSize;
        }

        setFeeRecords(allRecords);

        const recordIds = allRecords.map((record) => record.student_fee_id);
        const studentIds = [
          ...new Set(allRecords.map((record) => record.student_id)),
        ];

        // Fetch payment transactions for these fee records.
        const allPayments: Payment[] = [];

        for (let i = 0; i < recordIds.length; i += 100) {
          const idBatch = recordIds.slice(i, i + 100);
          let paymentStart = 0;

          while (true) {
            const { data, error: paymentsError } = await supabase
              .from("student_fee_record_payments")
              .select(
                "payment_id, institution_id, student_fee_id, amount, payment_mode, payment_date, receipt_no, reference_no"
              )
              .eq("institution_id", currentInstitutionId)
              .in("student_fee_id", idBatch)
              .order("payment_date", { ascending: false })
              .range(paymentStart, paymentStart + pageSize - 1);

            if (paymentsError) throw paymentsError;

            const batch = (data || []) as Payment[];
            allPayments.push(...batch);

            if (batch.length < pageSize) break;
            paymentStart += pageSize;
          }
        }

        setPayments(allPayments);

        // Fetch student names for the report.
        const allStudents: Student[] = [];

        for (let i = 0; i < studentIds.length; i += 100) {
          const idBatch = studentIds.slice(i, i + 100);

          const { data, error: studentsError } = await supabase
            .from("students")
            .select("id, full_name")
            .eq("institution_id", currentInstitutionId)
            .in("id", idBatch);

          if (studentsError) throw studentsError;

          allStudents.push(...((data || []) as Student[]));
        }

        setStudents(allStudents);

        // Load classes for this institution.
        const { data: classData, error: classesError } = await supabase
          .from("classes")
          .select("id, name")
          .eq("institution_id", currentInstitutionId)
          .order("display_order", { ascending: true });

        if (classesError) throw classesError;

        setClasses((classData || []) as ClassItem[]);
      } catch (err: any) {
        console.error("Fee reports loading error:", err);
        setError(err.message || "Unable to load fee reports.");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  // Authenticate and load the institution and academic years.
  useEffect(() => {
    let active = true;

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

        const { data: membership, error: membershipError } = await supabase
          .from("institution_memberships")
          .select("institution_id")
          .eq("user_id", user.id)
          .eq("role", "institution_admin")
          .limit(1)
          .maybeSingle();

        if (membershipError) throw membershipError;

        if (!membership?.institution_id) {
          throw new Error(
            "No institution administrator account was found for this login."
          );
        }

        const currentInstitutionId = membership.institution_id;

        const { data: years, error: yearsError } = await supabase
          .from("academic_years")
          .select("id, name, is_current")
          .eq("institution_id", currentInstitutionId)
          .order("start_date", { ascending: false });

        if (yearsError) throw yearsError;

        if (!active) return;

        setInstitutionId(currentInstitutionId);

        const yearList = (years || []) as AcademicYear[];
        setAcademicYears(yearList);

        const current = yearList.find((year) => year.is_current);
        const defaultYear = current?.id || yearList[0]?.id || "";

        setSelectedYear(defaultYear);

        if (!defaultYear) {
          setLoading(false);
        }
      } catch (err: any) {
        console.error("Fee reports initialization error:", err);
        if (active) {
          setError(err.message || "Unable to initialize fee reports.");
          setLoading(false);
        }
      }
    }

    initialize();

    return () => {
      active = false;
    };
  }, [router]);

  // Reload report when the selected academic year changes.
  useEffect(() => {
    if (institutionId && selectedYear) {
      loadReport(institutionId, selectedYear);
    }
  }, [institutionId, selectedYear, loadReport]);

  const classMap = useMemo(
    () => new Map(classes.map((item) => [item.id, item.name])),
    [classes]
  );

  const studentMap = useMemo(
    () => new Map(students.map((item) => [item.id, item.full_name])),
    [students]
  );

  const filteredRecords = useMemo(() => {
    return feeRecords.filter(
      (record) =>
        selectedClass === "all" || record.class_id === selectedClass
    );
  }, [feeRecords, selectedClass]);

  const filteredRecordIds = useMemo(
    () => new Set(filteredRecords.map((record) => record.student_fee_id)),
    [filteredRecords]
  );

  // Date filters apply to collected payments, not to the original fee demand
  // or current outstanding balance.
  const filteredPayments = useMemo(() => {
    return payments.filter((payment) => {
      if (!filteredRecordIds.has(payment.student_fee_id)) return false;

      const paymentDate = payment.payment_date?.slice(0, 10) || "";

      if (fromDate && paymentDate < fromDate) return false;
      if (toDate && paymentDate > toDate) return false;

      return true;
    });
  }, [payments, filteredRecordIds, fromDate, toDate]);

  const totalDemand = useMemo(
    () =>
      filteredRecords.reduce(
        (sum, record) => sum + numberValue(record.net_payable),
        0
      ),
    [filteredRecords]
  );

  const totalPending = useMemo(
    () =>
      filteredRecords.reduce(
        (sum, record) => sum + numberValue(record.balance_due),
        0
      ),
    [filteredRecords]
  );

  const totalDiscount = useMemo(
    () =>
      filteredRecords.reduce(
        (sum, record) => sum + numberValue(record.discount_amount),
        0
      ),
    [filteredRecords]
  );

  const totalCollected = useMemo(
    () =>
      filteredPayments.reduce(
        (sum, payment) => sum + numberValue(payment.amount),
        0
      ),
    [filteredPayments]
  );

  const collectionRate =
    totalDemand > 0
      ? Math.min(100, (totalCollected / totalDemand) * 100)
      : 0;

  const classSummaries = useMemo(() => {
    const grouped = new Map<string, ClassSummary>();

    filteredRecords.forEach((record) => {
      const classId = record.class_id || "unassigned";
      const className = record.class_id
        ? classMap.get(record.class_id) || "Unknown Class"
        : "Unassigned";

      if (!grouped.has(classId)) {
        grouped.set(classId, {
          classId,
          className,
          students: 0,
          demand: 0,
          collected: 0,
          pending: 0,
          discount: 0,
        });
      }

      const item = grouped.get(classId)!;
      item.students += 1;
      item.demand += numberValue(record.net_payable);
      item.pending += numberValue(record.balance_due);
      item.discount += numberValue(record.discount_amount);
    });

    const collectedByRecord = new Map<string, number>();

    filteredPayments.forEach((payment) => {
      collectedByRecord.set(
        payment.student_fee_id,
        (collectedByRecord.get(payment.student_fee_id) || 0) +
          numberValue(payment.amount)
      );
    });

    filteredRecords.forEach((record) => {
      const classId = record.class_id || "unassigned";
      const item = grouped.get(classId);

      if (item) {
        item.collected += collectedByRecord.get(record.student_fee_id) || 0;
      }
    });

    return Array.from(grouped.values()).sort((a, b) =>
      a.className.localeCompare(b.className, undefined, {
        numeric: true,
        sensitivity: "base",
      })
    );
  }, [filteredRecords, filteredPayments, classMap]);

  const feeHeadSummary = useMemo(() => {
    return feeHeads.map((head) => ({
      label: head.label,
      amount: filteredRecords.reduce(
        (sum, record) =>
          sum + numberValue(record[head.key as keyof FeeRecord] as number),
        0
      ),
    }));
  }, [filteredRecords]);

  const monthlyCollections = useMemo(() => {
    const grouped = new Map<string, number>();

    filteredPayments.forEach((payment) => {
      const month = payment.payment_date?.slice(0, 7);
      if (!month) return;

      grouped.set(
        month,
        (grouped.get(month) || 0) + numberValue(payment.amount)
      );
    });

    return Array.from(grouped.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-12)
      .map(([month, amount]) => ({
        month,
        label: new Date(`${month}-01T00:00:00`).toLocaleDateString("en-IN", {
          month: "short",
          year: "2-digit",
        }),
        amount,
      }));
  }, [filteredPayments]);

  const paymentModeSummary = useMemo(() => {
    const grouped = new Map<string, number>();

    filteredPayments.forEach((payment) => {
      const mode = payment.payment_mode?.trim() || "Not specified";
      grouped.set(
        mode,
        (grouped.get(mode) || 0) + numberValue(payment.amount)
      );
    });

    return Array.from(grouped.entries())
      .map(([mode, amount]) => ({ mode, amount }))
      .sort((a, b) => b.amount - a.amount);
  }, [filteredPayments]);

  const outstandingStudents = useMemo(() => {
    return filteredRecords
      .filter((record) => numberValue(record.balance_due) > 0)
      .sort(
        (a, b) =>
          numberValue(b.balance_due) - numberValue(a.balance_due)
      )
      .slice(0, 10);
  }, [filteredRecords]);

  function exportCsv() {
    if (classSummaries.length === 0) {
      setError("There is no report data to export.");
      return;
    }

    setExporting(true);

    try {
      const rows = [
        [
          "Class",
          "Students",
          "Total Fee Demand",
          "Collected",
          "Outstanding",
          "Discount",
        ],
        ...classSummaries.map((item) => [
          item.className,
          item.students,
          item.demand,
          item.collected,
          item.pending,
          item.discount,
        ]),
        [],
        ["Summary"],
        ["Total Fee Demand", totalDemand],
        ["Total Collected (selected date range)", totalCollected],
        ["Current Outstanding Balance", totalPending],
        ["Total Discounts", totalDiscount],
        ["Collection Rate", `${collectionRate.toFixed(2)}%`],
      ];

      const csv = rows
        .map((row) =>
          row
            .map((value) => {
              const text = String(value ?? "");
              return `"${text.replace(/"/g, '""')}"`;
            })
            .join(",")
        )
        .join("\r\n");

      const blob = new Blob(["\uFEFF" + csv], {
        type: "text/csv;charset=utf-8;",
      });

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = url;
      link.download = `Edify-Fee-Report-${selectedYear || "report"}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  const maxMonthlyAmount = Math.max(
    ...monthlyCollections.map((item) => item.amount),
    1
  );

  const selectedYearName =
    academicYears.find((year) => year.id === selectedYear)?.name || "";

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Standard Edify header */}
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4 sm:px-8">
        <Link href="/admin" className="flex items-center">
          <Image
            src="/edify-logo.png"
            alt="Edify"
            width={150}
            height={55}
            priority
            className="h-auto w-[125px] object-contain sm:w-[150px]"
          />
        </Link>

        <button
          onClick={handleSignOut}
          className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700"
        >
          Sign Out
        </button>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-8">
        <Link
          href="/admin"
          className="inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:text-blue-800"
        >
          <span>←</span>
          <span>Back to Dashboard</span>
        </Link>

        <div className="mt-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-bold text-slate-800 sm:text-3xl">
              Fee Reports
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              Review fee demand, collections, outstanding balances and
              class-wise financial performance.
            </p>
          </div>

          <button
            onClick={exportCsv}
            disabled={loading || exporting || feeRecords.length === 0}
            className="rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {exporting ? "Preparing..." : "Export Class Report CSV"}
          </button>
        </div>

        {error && (
          <div className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Filters */}
        <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-bold text-slate-800">Report Filters</h2>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-700">
                Academic Year
              </label>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              >
                {academicYears.length === 0 && (
                  <option value="">No academic years found</option>
                )}

                {academicYears.map((year) => (
                  <option key={year.id} value={year.id}>
                    {year.name}
                    {year.is_current ? " (Current)" : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-700">
                Class
              </label>
              <select
                value={selectedClass}
                onChange={(e) => setSelectedClass(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              >
                <option value="all">All Classes</option>
                {classes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-700">
                Payment From Date
              </label>
              <input
                type="date"
                value={fromDate}
                max={toDate || undefined}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-700">
                Payment To Date
              </label>
              <input
                type="date"
                value={toDate}
                min={fromDate || undefined}
                onChange={(e) => setToDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500">
              Date filters apply to payment collections. Fee demand and
              outstanding balances show the current figures for the selected
              academic year.
            </p>

            <button
              onClick={() => {
                setSelectedClass("all");
                setFromDate("");
                setToDate("");
              }}
              className="text-sm font-semibold text-blue-600 hover:text-blue-800"
            >
              Clear Filters
            </button>
          </div>
        </section>

        {loading ? (
          <div className="mt-8 rounded-xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
            Loading fee reports...
          </div>
        ) : !selectedYear ? (
          <div className="mt-8 rounded-xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
            Create an academic year before viewing fee reports.
          </div>
        ) : (
          <>
            {/* Summary cards */}
            <section className="mt-6">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-bold text-slate-800">
                  Financial Overview
                </h2>
                <span className="text-sm text-slate-500">
                  Academic Year: {selectedYearName}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                  <p className="text-sm font-medium text-slate-500">
                    Total Fee Demand
                  </p>
                  <p className="mt-2 text-2xl font-bold text-slate-800">
                    {money(totalDemand)}
                  </p>
                  <p className="mt-2 text-xs text-slate-500">
                    {filteredRecords.length} student fee records
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                  <p className="text-sm font-medium text-slate-500">
                    Total Collected
                  </p>
                  <p className="mt-2 text-2xl font-bold text-green-700">
                    {money(totalCollected)}
                  </p>
                  <p className="mt-2 text-xs text-slate-500">
                    {filteredPayments.length} payment transactions
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                  <p className="text-sm font-medium text-slate-500">
                    Outstanding Balance
                  </p>
                  <p className="mt-2 text-2xl font-bold text-red-600">
                    {money(totalPending)}
                  </p>
                  <p className="mt-2 text-xs text-slate-500">
                    Current unpaid balance
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                  <p className="text-sm font-medium text-slate-500">
                    Collection Rate
                  </p>
                  <p className="mt-2 text-2xl font-bold text-blue-700">
                    {collectionRate.toFixed(1)}%
                  </p>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-blue-600"
                      style={{ width: `${collectionRate}%` }}
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* Monthly collections */}
            <section className="mt-7 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-bold text-slate-800">
                    Monthly Collection
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Collections grouped by payment date
                  </p>
                </div>
                <span className="text-sm font-semibold text-slate-700">
                  {money(totalCollected)}
                </span>
              </div>

              {monthlyCollections.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">
                  No payment collections found for these filters.
                </p>
              ) : (
                <div className="mt-6 space-y-4">
                  {monthlyCollections.map((item) => (
                    <div
                      key={item.month}
                      className="grid grid-cols-[75px_1fr_110px] items-center gap-3"
                    >
                      <span className="text-xs font-medium text-slate-600">
                        {item.label}
                      </span>
                      <div className="h-3 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-blue-600"
                          style={{
                            width: `${(item.amount / maxMonthlyAmount) * 100}%`,
                          }}
                        />
                      </div>
                      <span className="text-right text-xs font-semibold tabular-nums text-slate-700">
                        {money(item.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Class-wise report */}
            <section className="mt-7 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="font-bold text-slate-800">
                  Class-wise Fee Report
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Fee demand, collection and current outstanding by class
                </p>
              </div>

              {classSummaries.length === 0 ? (
                <p className="p-10 text-center text-sm text-slate-500">
                  No fee records found for this academic year and class.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[750px] text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                      <tr>
                        <th className="px-5 py-4 font-semibold">Class</th>
                        <th className="px-5 py-4 text-right font-semibold">
                          Students
                        </th>
                        <th className="px-5 py-4 text-right font-semibold">
                          Fee Demand
                        </th>
                        <th className="px-5 py-4 text-right font-semibold">
                          Collected
                        </th>
                        <th className="px-5 py-4 text-right font-semibold">
                          Outstanding
                        </th>
                        <th className="px-5 py-4 text-right font-semibold">
                          Discount
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {classSummaries.map((item) => (
                        <tr key={item.classId} className="hover:bg-slate-50">
                          <td className="px-5 py-4 font-semibold text-slate-800">
                            {item.className}
                          </td>
                          <td className="px-5 py-4 text-right text-slate-600">
                            {item.students}
                          </td>
                          <td className="px-5 py-4 text-right text-slate-700">
                            {money(item.demand)}
                          </td>
                          <td className="px-5 py-4 text-right font-semibold text-green-700">
                            {money(item.collected)}
                          </td>
                          <td className="px-5 py-4 text-right font-semibold text-red-600">
                            {money(item.pending)}
                          </td>
                          <td className="px-5 py-4 text-right text-slate-600">
                            {money(item.discount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-bold text-slate-800">
                      <tr>
                        <td className="px-5 py-4">Total</td>
                        <td className="px-5 py-4 text-right">
                          {filteredRecords.length}
                        </td>
                        <td className="px-5 py-4 text-right">
                          {money(totalDemand)}
                        </td>
                        <td className="px-5 py-4 text-right text-green-700">
                          {money(totalCollected)}
                        </td>
                        <td className="px-5 py-4 text-right text-red-600">
                          {money(totalPending)}
                        </td>
                        <td className="px-5 py-4 text-right">
                          {money(totalDiscount)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </section>

            {/* Fee head report and payment modes */}
            <div className="mt-7 grid grid-cols-1 gap-6 lg:grid-cols-2">
              <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="font-bold text-slate-800">
                  Fee Head-wise Demand
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Breakdown of assigned fees
                </p>

                <div className="mt-5 space-y-4">
                  {feeHeadSummary.map((item) => (
                    <div
                      key={item.label}
                      className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3 last:border-0"
                    >
                      <span className="text-sm text-slate-600">
                        {item.label}
                      </span>
                      <span className="text-sm font-semibold text-slate-800">
                        {money(item.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="font-bold text-slate-800">
                  Payment Mode Summary
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Actual transactions grouped by payment mode
                </p>

                {paymentModeSummary.length === 0 ? (
                  <p className="py-10 text-center text-sm text-slate-500">
                    No payment transactions found.
                  </p>
                ) : (
                  <div className="mt-5 space-y-4">
                    {paymentModeSummary.map((item) => (
                      <div
                        key={item.mode}
                        className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3 last:border-0"
                      >
                        <span className="text-sm text-slate-600">
                          {item.mode}
                        </span>
                        <span className="text-sm font-semibold text-slate-800">
                          {money(item.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Outstanding students */}
            <section className="mt-7 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-200 px-5 py-4">
                <h2 className="font-bold text-slate-800">
                  Students with Outstanding Fees
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Top 10 highest outstanding balances
                </p>
              </div>

              {outstandingStudents.length === 0 ? (
                <p className="p-10 text-center text-sm text-slate-500">
                  No outstanding balances found.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[600px] text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                      <tr>
                        <th className="px-5 py-4 font-semibold">Student</th>
                        <th className="px-5 py-4 font-semibold">Class</th>
                        <th className="px-5 py-4 text-right font-semibold">
                          Total Fee
                        </th>
                        <th className="px-5 py-4 text-right font-semibold">
                          Paid
                        </th>
                        <th className="px-5 py-4 text-right font-semibold">
                          Balance Due
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {outstandingStudents.map((record) => (
                        <tr
                          key={record.student_fee_id}
                          className="hover:bg-slate-50"
                        >
                          <td className="px-5 py-4 font-semibold text-slate-800">
                            {studentMap.get(record.student_id) ||
                              "Unknown Student"}
                          </td>
                          <td className="px-5 py-4 text-slate-600">
                            {record.class_id
                              ? classMap.get(record.class_id) || "Unknown"
                              : "Unassigned"}
                          </td>
                          <td className="px-5 py-4 text-right text-slate-700">
                            {money(numberValue(record.net_payable))}
                          </td>
                          <td className="px-5 py-4 text-right text-green-700">
                            {money(numberValue(record.amount_paid))}
                          </td>
                          <td className="px-5 py-4 text-right font-semibold text-red-600">
                            {money(numberValue(record.balance_due))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <p className="mt-5 text-xs leading-5 text-slate-500">
              Reports are calculated from student fee records and recorded
              payment transactions. Date filters affect collections only;
              outstanding balances show the current balances. No payment or
              receipt records are modified by this page.
            </p>
          </>
        )}
      </main>
    </div>
  );
}
