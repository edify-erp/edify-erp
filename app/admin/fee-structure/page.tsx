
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

type SchoolClass = {
  id: string;
  name: string;
};

type FeeHead = {
  id: string;
  name: string;
  display_order: number;
  is_active: boolean;
};

type FeeStructure = {
  id: string;
  institution_id: string;
  class_id: string | null;
  name: string;
  academic_year_id: string;
  total_amount: number;
  description: string | null;
  is_active: boolean;
  created_at: string;
};

type FeeItem = {
  id: string;
  institution_id: string;
  fee_structure_id: string;
  fee_head_id: string;
  amount: number;
};

type FeeRow = {
  classId: string;
  className: string;
  academicYearId: string;
  structures: FeeStructure[];
  items: FeeItem[];
  total: number;
  isActive: boolean;
};

type BulkUpdateResult = {
  success: boolean;
  message: string;
  students_found: number;
  students_updated: number;
  total_collected: number;
  total_outstanding: number;
  fees?: Record<string, number>;
};

const CLASS_ORDER: Record<string, number> = {
  "pre-nursery": 0,
  "pre nursery": 0,
  "pre-kg": 0,
  "pre kg": 0,
  nursery: 1,
  lkg: 2,
  ukg: 3,
  "class 1": 4,
  "class 2": 5,
  "class 3": 6,
  "class 4": 7,
  "class 5": 8,
  "class 6": 9,
  "class 7": 10,
  "class 8": 11,
  "class 9": 12,
  "class 10": 13,
};

const CATEGORY_SLUGS: Record<string, string> = {
  "Admission Fee": "ADMISSION_FEE",
  "Tuition Fee": "TUITION_FEE",
  "Annual Fee": "ANNUAL_FEE",
  "Examination Fee": "EXAMINATION_FEE",
  "Computer Fee": "COMPUTER_FEE",
  "Library Fee": "LIBRARY_FEE",
  "Transport Fee": "TRANSPORT_FEE",
  "Activity Fee": "ACTIVITY_FEE",
  "Other Fee": "OTHER_FEE",
};

const formatCurrency = (amount: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(amount);

function getSupabaseErrorMessage(err: unknown): string {
  if (err && typeof err === "object") {
    const error = err as {
      message?: string;
      details?: string;
      hint?: string;
      code?: string;
    };

    return [
      error.message || "Unknown database error",
      error.code ? `Code: ${error.code}` : "",
      error.details ? `Details: ${error.details}` : "",
      error.hint ? `Hint: ${error.hint}` : "",
    ]
      .filter(Boolean)
      .join(" | ");
  }

  return err instanceof Error ? err.message : String(err);
}

export default function FeeStructurePage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [updatingStudents, setUpdatingStudents] = useState(false);

  const [institutionId, setInstitutionId] = useState("");

  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [feeHeads, setFeeHeads] = useState<FeeHead[]>([]);
  const [feeStructures, setFeeStructures] = useState<FeeStructure[]>([]);
  const [feeItems, setFeeItems] = useState<FeeItem[]>([]);

  const [yearFilter, setYearFilter] = useState("all");
  const [search, setSearch] = useState("");

  const [editingRow, setEditingRow] = useState<FeeRow | null>(null);
  const [amounts, setAmounts] = useState<Record<string, string>>({});

  const [updateTarget, setUpdateTarget] = useState<FeeRow | null>(null);
  const [updateStudentCount, setUpdateStudentCount] = useState(0);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadData = useCallback(async () => {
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

      const { data: membership, error: membershipError } =
        await supabase
          .from("institution_memberships")
          .select("institution_id")
          .eq("user_id", user.id)
          .eq("role", "institution_admin")
          .limit(1)
          .maybeSingle();

      if (membershipError || !membership) {
        throw new Error(
          membershipError
            ? getSupabaseErrorMessage(membershipError)
            : "Your institution administrator account could not be verified."
        );
      }

      const currentInstitutionId = membership.institution_id;
      setInstitutionId(currentInstitutionId);

      const [
        yearsResult,
        classesResult,
        headsResult,
        structuresResult,
        itemsResult,
      ] = await Promise.all([
        supabase
          .from("academic_years")
          .select("id, name, start_date, end_date, is_current")
          .eq("institution_id", currentInstitutionId)
          .order("start_date", { ascending: false }),

        supabase
          .from("classes")
          .select("id, name")
          .eq("institution_id", currentInstitutionId),

        supabase
          .from("fee_heads")
          .select("id, name, display_order, is_active")
          .eq("institution_id", currentInstitutionId)
          .eq("is_active", true)
          .order("display_order", { ascending: true }),

        supabase
          .from("fee_structures")
          .select(
            "id, institution_id, class_id, name, academic_year_id, total_amount, description, is_active, created_at"
          )
          .eq("institution_id", currentInstitutionId),

        supabase
          .from("fee_structure_items")
          .select(
            "id, institution_id, fee_structure_id, fee_head_id, amount"
          )
          .eq("institution_id", currentInstitutionId),
      ]);

      if (yearsResult.error) throw yearsResult.error;
      if (classesResult.error) throw classesResult.error;
      if (headsResult.error) throw headsResult.error;
      if (structuresResult.error) throw structuresResult.error;
      if (itemsResult.error) throw itemsResult.error;

      setAcademicYears(yearsResult.data || []);
      setClasses(classesResult.data || []);
      setFeeHeads(headsResult.data || []);
      setFeeStructures(structuresResult.data || []);
      setFeeItems(itemsResult.data || []);
    } catch (err) {
      console.error("Fee structure loading error:", err);
      setError(getSupabaseErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const sortedClasses = useMemo(() => {
    return [...classes].sort((a, b) => {
      const aName = a.name.toLowerCase().trim();
      const bName = b.name.toLowerCase().trim();

      const aOrder = CLASS_ORDER[aName] ?? 100;
      const bOrder = CLASS_ORDER[bName] ?? 100;

      if (aOrder !== bOrder) return aOrder - bOrder;

      return a.name.localeCompare(b.name);
    });
  }, [classes]);

  const feeRows = useMemo(() => {
    const rows: FeeRow[] = [];

    const selectedYears =
      yearFilter === "all"
        ? academicYears
        : academicYears.filter((year) => year.id === yearFilter);

    for (const year of selectedYears) {
      for (const schoolClass of sortedClasses) {
        const structures = feeStructures.filter(
          (structure) =>
            structure.class_id === schoolClass.id &&
            structure.academic_year_id === year.id
        );

        const structureIds = new Set(
          structures.map((structure) => structure.id)
        );

        const items = feeItems.filter((item) =>
          structureIds.has(item.fee_structure_id)
        );

        const total = items.reduce(
          (sum, item) => sum + Number(item.amount || 0),
          0
        );

        rows.push({
          classId: schoolClass.id,
          className: schoolClass.name,
          academicYearId: year.id,
          structures,
          items,
          total,
          isActive:
            structures.length === 0 ||
            structures.some((structure) => structure.is_active),
        });
      }
    }

    return rows.filter((row) => {
      const yearName =
        academicYears.find(
          (year) => year.id === row.academicYearId
        )?.name || "";

      return (
        row.className.toLowerCase().includes(search.toLowerCase()) ||
        yearName.toLowerCase().includes(search.toLowerCase())
      );
    });
  }, [
    academicYears,
    sortedClasses,
    feeStructures,
    feeItems,
    yearFilter,
    search,
  ]);

  const openEditModal = (row: FeeRow) => {
    const initialAmounts: Record<string, string> = {};

    for (const head of feeHeads) {
      const amount = row.items
        .filter((item) => item.fee_head_id === head.id)
        .reduce((sum, item) => sum + Number(item.amount || 0), 0);

      initialAmounts[head.id] = String(amount);
    }

    setAmounts(initialAmounts);
    setEditingRow(row);
    setError("");
    setSuccess("");
  };

  const closeEditModal = () => {
    if (saving) return;

    setEditingRow(null);
    setAmounts({});
    setError("");
  };

  const calculatedTotal = useMemo(() => {
    return feeHeads.reduce((sum, head) => {
      const value = Number(amounts[head.id] || 0);
      return sum + (Number.isFinite(value) ? value : 0);
    }, 0);
  }, [amounts, feeHeads]);

  async function saveFeeStructure() {
    if (!editingRow || !institutionId) return;

    setError("");
    setSuccess("");

    for (const head of feeHeads) {
      const value = amounts[head.id] ?? "0";
      const amount = Number(value);

      if (
        value.trim() === "" ||
        !Number.isFinite(amount) ||
        amount < 0
      ) {
        setError(`Enter a valid amount for ${head.name}.`);
        return;
      }
    }

    setSaving(true);

    try {
      for (const head of feeHeads) {
        const amount = Number(amounts[head.id] || 0);

        const matchingItems = editingRow.items.filter(
          (item) => item.fee_head_id === head.id
        );

        if (matchingItems.length > 0) {
          const primaryItem = matchingItems[0];

          const { error: updateError } = await supabase
            .from("fee_structure_items")
            .update({
              amount,
              updated_at: new Date().toISOString(),
            })
            .eq("id", primaryItem.id)
            .eq("institution_id", institutionId);

          if (updateError) throw updateError;

          for (const duplicateItem of matchingItems.slice(1)) {
            const { error: duplicateError } = await supabase
              .from("fee_structure_items")
              .update({
                amount: 0,
                updated_at: new Date().toISOString(),
              })
              .eq("id", duplicateItem.id)
              .eq("institution_id", institutionId);

            if (duplicateError) throw duplicateError;
          }
        } else {
          const existingStructure =
            editingRow.structures.find(
              (structure) =>
                structure.name.toUpperCase() ===
                  CATEGORY_SLUGS[head.name] ||
                structure.name.toLowerCase() ===
                  head.name.toLowerCase()
            ) || null;

          let structureId = existingStructure?.id || null;

          if (!structureId) {
            const { data: newStructure, error: structureError } =
              await supabase
                .from("fee_structures")
                .insert({
                  institution_id: institutionId,
                  class_id: editingRow.classId,
                  name: CATEGORY_SLUGS[head.name] || head.name,
                  academic_year_id: editingRow.academicYearId,
                  total_amount: 0,
                  description: `Class-wise fee: ${head.name}`,
                  is_active: true,
                })
                .select("id")
                .single();

            if (structureError) throw structureError;

            structureId = newStructure.id;
          }

          const { error: insertError } = await supabase
            .from("fee_structure_items")
            .insert({
              institution_id: institutionId,
              fee_structure_id: structureId,
              fee_head_id: head.id,
              amount,
            });

          if (insertError) throw insertError;
        }
      }

      setEditingRow(null);
      setAmounts({});

      setSuccess(
        `${editingRow.className} fee structure saved successfully. Existing student fees have NOT been changed.`
      );

      await loadData();
    } catch (err) {
      const detailedError = getSupabaseErrorMessage(err);

      console.error("Fee structure save error:", {
        message: detailedError,
        originalError: err,
      });

      setError(`Unable to save fee structure: ${detailedError}`);
    } finally {
      setSaving(false);
    }
  }

  // Count existing student fee records before showing confirmation.
  async function openUpdateConfirmation(row: FeeRow) {
    if (!institutionId) return;

    if (!row.structures.length || !row.isActive) {
      setError(
        "Please configure and activate the fee structure before updating existing students."
      );
      return;
    }

    setError("");
    setSuccess("");
    setLoading(true);

    try {
      const { count, error: countError } = await supabase
        .from("student_fee_records")
        .select("student_fee_id", {
          count: "exact",
          head: true,
        })
        .eq("institution_id", institutionId)
        .eq("class_id", row.classId)
        .eq("academic_year_id", row.academicYearId);

      if (countError) throw countError;

      if (!count || count === 0) {
        setError(
          `No existing student fee records were found for ${row.className} in the selected academic year.`
        );
        return;
      }

      setUpdateTarget(row);
      setUpdateStudentCount(count);
    } catch (err) {
      console.error("Student fee count error:", err);
      setError(
        `Unable to check existing student records: ${getSupabaseErrorMessage(err)}`
      );
    } finally {
      setLoading(false);
    }
  }

  function closeUpdateConfirmation() {
    if (updatingStudents) return;

    setUpdateTarget(null);
    setUpdateStudentCount(0);
  }

  // Call the protected Supabase function only after administrator confirmation.
  async function confirmUpdateExistingStudents() {
    if (!updateTarget || !institutionId) return;

    setError("");
    setSuccess("");
    setUpdatingStudents(true);

    try {
      const { data, error: rpcError } = await supabase.rpc(
        "update_existing_class_student_fees",
        {
          p_institution_id: institutionId,
          p_class_id: updateTarget.classId,
          p_academic_year_id: updateTarget.academicYearId,
        }
      );

      if (rpcError) throw rpcError;

      const result = data as BulkUpdateResult;

      if (!result || result.success !== true) {
        throw new Error(
          result?.message || "The student fee update did not complete."
        );
      }

      setUpdateTarget(null);
      setUpdateStudentCount(0);

      setSuccess(
        `${updateTarget.className}: ${result.students_updated} of ${result.students_found} student fee records updated successfully. Total collected remains ${formatCurrency(
          Number(result.total_collected || 0)
        )}; revised outstanding balance is ${formatCurrency(
          Number(result.total_outstanding || 0)
        )}. Payment transactions and receipts were not changed.`
      );

      await loadData();
    } catch (err) {
      console.error("Existing student fee update error:", err);

      setError(
        `Unable to update existing student fees: ${getSupabaseErrorMessage(err)}`
      );
    } finally {
      setUpdatingStudents(false);
    }
  }

  async function toggleClassStatus(row: FeeRow) {
    if (!row.structures.length) {
      setError("Please enter the fee amounts before changing the status.");
      return;
    }

    const newStatus = !row.isActive;

    setError("");
    setSuccess("");
    setSaving(true);

    try {
      const { error: updateError } = await supabase
        .from("fee_structures")
        .update({ is_active: newStatus })
        .eq("institution_id", institutionId)
        .eq("class_id", row.classId)
        .eq("academic_year_id", row.academicYearId);

      if (updateError) throw updateError;

      setSuccess(
        `${row.className} fee structure ${
          newStatus ? "activated" : "deactivated"
        } successfully.`
      );

      await loadData();
    } catch (err) {
      console.error("Fee status update error:", err);
      setError(getSupabaseErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  const totalClassFees = feeRows.reduce(
    (sum, row) => sum + row.total,
    0
  );

  const configuredCount = feeRows.filter(
    (row) => row.structures.length > 0
  ).length;

  const currentYear = academicYears.find((year) => year.is_current);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="flex h-20 items-center justify-between border-b border-slate-200 bg-white px-5 shadow-sm md:px-10">
        <Link href="/admin" className="flex items-center">
          <Image
            src="/edify-logo.png"
            alt="Edify"
            width={155}
            height={55}
            priority
            className="h-auto w-[130px] object-contain"
          />
        </Link>

        <button
          onClick={handleSignOut}
          className="rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-600 transition hover:bg-red-50"
        >
          Sign Out
        </button>
      </header>

      <main className="mx-auto max-w-[1600px] px-5 py-8 md:px-10">
        <Link
          href="/admin"
          className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-blue-600 hover:text-blue-800"
        >
          <span>←</span>
          Back to Dashboard
        </Link>

        <div className="mb-8">
          <h1 className="text-2xl font-bold text-slate-900 md:text-3xl">
            Fee Structure Management
          </h1>

          <p className="mt-2 text-sm text-slate-500">
            Manage class-wise fees, academic years and individual fee categories.
          </p>
        </div>

        {currentYear && (
          <div className="mb-6 rounded-xl border border-blue-200 bg-blue-50 px-5 py-4">
            <p className="text-sm font-semibold text-blue-900">
              Current Academic Year: {currentYear.name}
            </p>
            <p className="mt-1 text-xs text-blue-700">
              You can manage fee structures for current and previous academic years independently.
            </p>
          </div>
        )}

        {error && !editingRow && (
          <div className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {success && (
          <div className="mb-5 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
            {success}
          </div>
        )}

        <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">Classes</p>
            <p className="mt-2 text-3xl font-bold text-slate-900">
              {classes.length}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">
              Configured Class Fees
            </p>
            <p className="mt-2 text-3xl font-bold text-green-600">
              {configuredCount}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">
              Total of Displayed Class Fees
            </p>
            <p className="mt-2 text-2xl font-bold text-blue-700">
              {formatCurrency(totalClassFees)}
            </p>
          </div>
        </div>

        <div className="mb-5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-700">
                Search Class
              </label>

              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search class name..."
                className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-700">
                Academic Year
              </label>

              <select
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:border-blue-500"
              >
                <option value="all">All Academic Years</option>

                {academicYears.map((year) => (
                  <option key={year.id} value={year.id}>
                    {year.name}
                    {year.is_current ? " (Current)" : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="mb-4 rounded-xl border border-blue-100 bg-blue-50 p-4">
          <h3 className="text-sm font-bold text-blue-900">
            Existing Student Fee Updates
          </h3>

          <p className="mt-1 text-sm text-blue-800">
            Saving a fee structure only changes the class fee configuration.
            To apply revised fees to existing students, use the separate
            Update Students action in the relevant class row.
          </p>

          <p className="mt-2 text-xs text-blue-700">
            Student payments, payment transactions and receipt history are not
            intentionally modified by this operation.
          </p>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-2 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-bold text-slate-800">
                Class-wise Fee Details
              </h2>

              <p className="mt-1 text-xs text-slate-500">
                Each row represents one class and academic year.
              </p>
            </div>

            <span className="text-sm text-slate-500">
              {feeRows.length} records
            </span>
          </div>

          {loading ? (
            <div className="p-12 text-center text-sm text-slate-500">
              Loading fee details...
            </div>
          ) : academicYears.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">
              No academic years found. Please create an academic year first.
            </div>
          ) : classes.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">
              No classes found. Please add classes first.
            </div>
          ) : feeHeads.length === 0 ? (
            <div className="p-12 text-center text-sm text-red-600">
              No active fee categories found. Please check the fee_heads table.
            </div>
          ) : feeRows.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">
              No matching class fee records found.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1650px] text-left">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="sticky left-0 z-10 bg-slate-50 px-4 py-4 font-semibold">
                      Class
                    </th>

                    <th className="px-4 py-4 font-semibold">
                      Academic Year
                    </th>

                    {feeHeads.map((head) => (
                      <th
                        key={head.id}
                        className="px-4 py-4 text-right font-semibold"
                      >
                        {head.name}
                      </th>
                    ))}

                    <th className="bg-blue-50 px-4 py-4 text-right font-bold text-blue-800">
                      Total Fee
                    </th>

                    <th className="px-4 py-4 text-center font-semibold">
                      Status
                    </th>

                    <th className="px-4 py-4 text-right font-semibold">
                      Actions
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {feeRows.map((row) => {
                    const year = academicYears.find(
                      (item) => item.id === row.academicYearId
                    );

                    return (
                      <tr
                        key={`${row.classId}-${row.academicYearId}`}
                        className="transition hover:bg-slate-50"
                      >
                        <td className="sticky left-0 z-10 bg-white px-4 py-4 font-semibold text-slate-800">
                          {row.className}
                        </td>

                        <td className="px-4 py-4 text-sm text-slate-600">
                          {year?.name || "Unknown"}
                        </td>

                        {feeHeads.map((head) => {
                          const amount = row.items
                            .filter(
                              (item) => item.fee_head_id === head.id
                            )
                            .reduce(
                              (sum, item) =>
                                sum + Number(item.amount || 0),
                              0
                            );

                          return (
                            <td
                              key={head.id}
                              className="whitespace-nowrap px-4 py-4 text-right text-sm text-slate-700"
                            >
                              {formatCurrency(amount)}
                            </td>
                          );
                        })}

                        <td className="whitespace-nowrap bg-blue-50/50 px-4 py-4 text-right text-sm font-bold text-blue-800">
                          {formatCurrency(row.total)}
                        </td>

                        <td className="px-4 py-4 text-center">
                          {row.structures.length === 0 ? (
                            <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-700">
                              Not Set
                            </span>
                          ) : (
                            <span
                              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                                row.isActive
                                  ? "bg-green-100 text-green-700"
                                  : "bg-slate-100 text-slate-600"
                              }`}
                            >
                              {row.isActive ? "Active" : "Inactive"}
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-4">
                          <div className="flex min-w-[230px] flex-col items-end gap-2">
                            <button
                              onClick={() => openEditModal(row)}
                              disabled={saving || updatingStudents}
                              className="text-sm font-semibold text-blue-600 hover:text-blue-800 disabled:opacity-50"
                            >
                              {row.structures.length > 0
                                ? "Edit Fees"
                                : "Set Fees"}
                            </button>

                            {row.structures.length > 0 && (
                              <>
                                <button
                                  onClick={() =>
                                    openUpdateConfirmation(row)
                                  }
                                  disabled={
                                    saving ||
                                    updatingStudents ||
                                    !row.isActive ||
                                    loading
                                  }
                                  className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  Update Existing Students
                                </button>

                                <button
                                  onClick={() => toggleClassStatus(row)}
                                  disabled={saving || updatingStudents}
                                  className={`text-xs font-semibold ${
                                    row.isActive
                                      ? "text-red-600 hover:text-red-800"
                                      : "text-green-600 hover:text-green-800"
                                  }`}
                                >
                                  {row.isActive ? "Deactivate" : "Activate"}
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <p className="mt-4 text-xs text-slate-500">
          Scroll horizontally to view all fee categories. Totals are calculated
          from the individual fee amounts.
        </p>
      </main>

      {/* Edit Fee Structure Modal */}
      {editingRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4">
          <div className="my-8 w-full max-w-2xl rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-5">
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  {editingRow.structures.length > 0
                    ? "Edit Class Fees"
                    : "Add Class Fees"}
                </h2>

                <p className="mt-1 text-sm text-slate-500">
                  {editingRow.className} ·{" "}
                  {academicYears.find(
                    (year) => year.id === editingRow.academicYearId
                  )?.name || ""}
                </p>
              </div>

              <button
                onClick={closeEditModal}
                disabled={saving}
                className="rounded-lg px-3 py-2 text-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <div className="max-h-[65vh] space-y-4 overflow-y-auto p-6">
              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {error}
                </div>
              )}

              {feeHeads.map((head) => (
                <div
                  key={head.id}
                  className="grid grid-cols-1 items-center gap-2 sm:grid-cols-2"
                >
                  <label
                    htmlFor={`fee-${head.id}`}
                    className="text-sm font-semibold text-slate-700"
                  >
                    {head.name}
                  </label>

                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm text-slate-500">
                      ₹
                    </span>

                    <input
                      id={`fee-${head.id}`}
                      type="number"
                      min="0"
                      step="0.01"
                      value={amounts[head.id] ?? "0"}
                      onChange={(e) =>
                        setAmounts((previous) => ({
                          ...previous,
                          [head.id]: e.target.value,
                        }))
                      }
                      placeholder="Enter amount"
                      className="w-full rounded-lg border border-slate-300 py-3 pl-9 pr-4 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />
                  </div>
                </div>
              ))}

              <div className="mt-5 rounded-xl border border-blue-200 bg-blue-50 p-5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-blue-900">
                    Total Annual Fee
                  </span>

                  <span className="text-2xl font-bold text-blue-800">
                    {formatCurrency(calculatedTotal)}
                  </span>
                </div>

                <p className="mt-2 text-xs text-blue-700">
                  Total updates automatically as you change the fee amounts.
                </p>
              </div>
            </div>

            <div className="flex flex-col-reverse justify-end gap-3 border-t border-slate-200 px-6 py-5 sm:flex-row">
              <button
                onClick={closeEditModal}
                disabled={saving}
                className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                Cancel
              </button>

              <button
                onClick={saveFeeStructure}
                disabled={saving}
                className="rounded-lg bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {saving ? "Saving..." : "Save Fee Structure"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Existing Student Fee Update Modal */}
      {updateTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-black/60 p-4">
          <div className="my-8 w-full max-w-lg rounded-2xl bg-white shadow-2xl">
            <div className="border-b border-slate-200 px-6 py-5">
              <h2 className="text-xl font-bold text-slate-900">
                Update Existing Student Fees
              </h2>

              <p className="mt-1 text-sm text-slate-500">
                Review the update before confirming.
              </p>
            </div>

            <div className="space-y-5 p-6">
              <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
                <p className="text-sm text-blue-800">
                  Selected class
                </p>

                <p className="mt-1 text-lg font-bold text-blue-950">
                  {updateTarget.className}
                </p>

                <p className="mt-2 text-sm text-blue-800">
                  Academic year
                </p>

                <p className="font-semibold text-blue-950">
                  {academicYears.find(
                    (year) =>
                      year.id === updateTarget.academicYearId
                  )?.name || "Unknown"}
                </p>
              </div>

              <div>
                <p className="text-sm text-slate-500">
                  Existing student fee records to update
                </p>

                <p className="mt-1 text-3xl font-bold text-slate-900">
                  {updateStudentCount}
                </p>
              </div>

              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                <p className="text-sm font-bold text-amber-900">
                  Please read before confirming
                </p>

                <ul className="mt-2 list-disc space-y-2 pl-5 text-sm text-amber-800">
                  <li>
                    All existing fee records for this class and academic year
                    will be recalculated using the current nine fee heads.
                  </li>

                  <li>
                    Existing discount rules and collected amounts will be
                    preserved.
                  </li>

                  <li>
                    Existing installment due dates and recorded paid amounts
                    will be preserved. Outstanding balances will be
                    redistributed across unpaid installments.
                  </li>

                  <li>
                    Payment transactions and receipt history will not be
                    updated by this function.
                  </li>

                  <li>
                    If a record has inconsistent payment or installment
                    totals, the database function will stop and roll back
                    the entire operation.
                  </li>
                </ul>
              </div>

              <p className="text-sm font-semibold text-slate-800">
                Are you sure you want to update these {updateStudentCount} student
                fee records?
              </p>
            </div>

            <div className="flex flex-col-reverse justify-end gap-3 border-t border-slate-200 px-6 py-5 sm:flex-row">
              <button
                onClick={closeUpdateConfirmation}
                disabled={updatingStudents}
                className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                onClick={confirmUpdateExistingStudents}
                disabled={updatingStudents || updateStudentCount === 0}
                className="rounded-lg bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {updatingStudents
                  ? "Updating Student Fees..."
                  : "Confirm & Update Fees"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
