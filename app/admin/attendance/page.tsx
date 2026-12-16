
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ExcelJS from "exceljs";
import { supabase } from "@/lib/supabase";

type AcademicYear = {
  id: string;
  name: string;
  is_current?: boolean;
};

type ClassItem = {
  id: string;
  name: string;
  academic_year_id?: string | null;
};

type Section = {
  id: string;
  name: string;
  class_id: string;
};

type TimetableEntry = {
  id: string;
  class_id: string;
  section_id: string | null;
  subject_id: string | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
};

type ScheduledLesson = {
  id: string;
  timetable_entry_id: string;
  section_id: string | null;
  lesson_date: string;
  start_time: string;
  end_time: string;
};

type Enrollment = {
  student_id: string;
  class_id: string;
  section_id: string;
  roll_number: string | null;
};

type Student = {
  id: string;
  full_name: string;
  student_code: string | null;
};

type AttendanceRecord = {
  id: string;
  lesson_id: string;
  student_id: string;
  status: string;
};

type ReportStudent = {
  id: string;
  name: string;
  rollNumber: string;
  sectionId: string;
};

type DailyStatus = "Present" | "Absent" | "Not Marked" | "No Classes";

type StudentDayReport = {
  status: DailyStatus;
  present: number;
  absent: number;
  notMarked: number;
  total: number;
};

type StudentReport = {
  student: ReportStudent;
  days: Record<string, StudentDayReport>;
  percentage: number | null;
};

function getLocalMonth() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function formatDate(date: string) {
  if (!date) return "";

  const [year, month, day] = date.split("-");
  return `${day}/${month}/${year}`;
}

function formatMonth(month: string) {
  if (!month) return "";

  const [year, monthNumber] = month.split("-").map(Number);

  return new Date(year, monthNumber - 1, 1).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
  });
}

async function fetchAllRows<T>(
  queryFactory: (from: number, to: number) => any
): Promise<T[]> {
  const allRows: T[] = [];
  const pageSize = 1000;
  let from = 0;

  while (true) {
    const { data, error } = await queryFactory(from, from + pageSize - 1);

    if (error) throw error;

    const rows = (data || []) as T[];
    allRows.push(...rows);

    if (rows.length < pageSize) break;

    from += pageSize;
  }

  return allRows;
}

function getStatusClass(status: DailyStatus) {
  switch (status) {
    case "Present":
      return "bg-green-100 text-green-700";
    case "Absent":
      return "bg-red-100 text-red-700";
    case "Not Marked":
      return "bg-yellow-100 text-yellow-800";
    default:
      return "bg-gray-100 text-gray-600";
  }
}

function getExcelStatusColor(status: DailyStatus) {
  switch (status) {
    case "Present":
      return { fill: "FFDCFCE7", font: "FF15803D" };
    case "Absent":
      return { fill: "FFFEE2E2", font: "FFB91C1C" };
    case "Not Marked":
      return { fill: "FFFEF3C7", font: "FF92400E" };
    default:
      return { fill: "FFF3F4F6", font: "FF4B5563" };
  }
}

export default function AttendancePage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [reportLoading, setReportLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const [institutionId, setInstitutionId] = useState("");

  const [selectedMonth, setSelectedMonth] = useState("");
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [sections, setSections] = useState<Section[]>([]);

  const [selectedAcademicYear, setSelectedAcademicYear] = useState("");
  const [selectedClass, setSelectedClass] = useState("");
  const [selectedSection, setSelectedSection] = useState("all");

  const [studentReports, setStudentReports] = useState<StudentReport[]>([]);
  const [reportDates, setReportDates] = useState<string[]>([]);
  const [reportReady, setReportReady] = useState(false);

  const [summary, setSummary] = useState({
    totalStudents: 0,
    presentEntries: 0,
    absentEntries: 0,
    notMarkedEntries: 0,
    scheduledEntries: 0,
  });

  useEffect(() => {
    setSelectedMonth(getLocalMonth());
  }, []);

  const initializePage = useCallback(async () => {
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

      const { data: membership, error: membershipError } = await supabase
        .from("institution_memberships")
        .select("institution_id")
        .eq("user_id", user.id)
        .eq("role", "institution_admin")
        .maybeSingle();

      if (membershipError) throw membershipError;

      if (!membership?.institution_id) {
        router.replace("/login");
        return;
      }

      const currentInstitutionId = membership.institution_id;
      setInstitutionId(currentInstitutionId);

      const [yearRows, classRows, sectionRows] = await Promise.all([
        fetchAllRows<AcademicYear>((from, to) =>
          supabase
            .from("academic_years")
            .select("id, name, is_current")
            .eq("institution_id", currentInstitutionId)
            .order("name", { ascending: false })
            .range(from, to)
        ),

        fetchAllRows<ClassItem>((from, to) =>
          supabase
            .from("classes")
            .select("id, name, academic_year_id")
            .eq("institution_id", currentInstitutionId)
            .order("display_order", { ascending: true })
            .range(from, to)
        ),

        fetchAllRows<Section>((from, to) =>
          supabase
            .from("sections")
            .select("id, name, class_id")
            .eq("institution_id", currentInstitutionId)
            .order("name", { ascending: true })
            .range(from, to)
        ),
      ]);

      setAcademicYears(yearRows);
      setClasses(classRows);
      setSections(sectionRows);

      const currentYear = yearRows.find((year) => year.is_current);

      if (currentYear) {
        setSelectedAcademicYear(currentYear.id);
      } else if (yearRows.length > 0) {
        setSelectedAcademicYear(yearRows[0].id);
      }
    } catch (err: any) {
      console.error("Attendance report initialization error:", err);
      setError(err.message || "Unable to load attendance report.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    initializePage();
  }, [initializePage]);

  const availableClasses = useMemo(() => {
    if (!selectedAcademicYear) return classes;

    return classes.filter(
      (item) =>
        !item.academic_year_id ||
        item.academic_year_id === selectedAcademicYear
    );
  }, [classes, selectedAcademicYear]);

  const availableSections = useMemo(() => {
    if (!selectedClass) return [];

    return sections.filter((section) => section.class_id === selectedClass);
  }, [sections, selectedClass]);

  const buildReport = useCallback(async () => {
    if (
      !institutionId ||
      !selectedMonth ||
      !selectedAcademicYear ||
      !selectedClass
    ) {
      setStudentReports([]);
      setReportDates([]);
      setReportReady(false);
      setSummary({
        totalStudents: 0,
        presentEntries: 0,
        absentEntries: 0,
        notMarkedEntries: 0,
        scheduledEntries: 0,
      });
      return;
    }

    setReportLoading(true);
    setError("");
    setReportReady(false);

    try {
      const [year, month] = selectedMonth.split("-").map(Number);
      const firstDate = `${selectedMonth}-01`;
      const lastDay = new Date(year, month, 0).getDate();
      const lastDate = `${selectedMonth}-${String(lastDay).padStart(2, "0")}`;

      const [timetableRows, enrollmentRows] = await Promise.all([
        fetchAllRows<TimetableEntry>((from, to) =>
          supabase
            .from("timetable_entries")
            .select(
              "id, class_id, section_id, subject_id, day_of_week, start_time, end_time"
            )
            .eq("institution_id", institutionId)
            .eq("academic_year_id", selectedAcademicYear)
            .eq("class_id", selectedClass)
            .range(from, to)
        ),

        fetchAllRows<Enrollment>((from, to) =>
          supabase
            .from("enrollments")
            .select("student_id, class_id, section_id, roll_number")
            .eq("institution_id", institutionId)
            .eq("academic_year_id", selectedAcademicYear)
            .eq("class_id", selectedClass)
            .eq("status", "ACTIVE")
            .range(from, to)
        ),
      ]);

      const selectedTimetable = timetableRows.filter((entry) => {
        if (selectedSection === "all") return true;

        return (
          entry.section_id === null ||
          entry.section_id === selectedSection
        );
      });

      const selectedEnrollments = enrollmentRows.filter((enrollment) => {
        if (selectedSection === "all") return true;

        return enrollment.section_id === selectedSection;
      });

      if (selectedTimetable.length === 0 || selectedEnrollments.length === 0) {
        setStudentReports([]);
        setReportDates([]);
        setSummary({
          totalStudents: 0,
          presentEntries: 0,
          absentEntries: 0,
          notMarkedEntries: 0,
          scheduledEntries: 0,
        });
        setReportReady(true);
        return;
      }

      const timetableIds = selectedTimetable.map((entry) => entry.id);
      const studentIds = selectedEnrollments.map(
        (enrollment) => enrollment.student_id
      );

      const [lessonRows, studentRows] = await Promise.all([
        fetchAllRows<ScheduledLesson>((from, to) =>
          supabase
            .from("scheduled_lessons")
            .select(
              "id, timetable_entry_id, section_id, lesson_date, start_time, end_time"
            )
            .eq("institution_id", institutionId)
            .in("timetable_entry_id", timetableIds)
            .gte("lesson_date", firstDate)
            .lte("lesson_date", lastDate)
            .order("lesson_date", { ascending: true })
            .range(from, to)
        ),

        fetchAllRows<Student>((from, to) =>
          supabase
            .from("students")
            .select("id, full_name, student_code")
            .eq("institution_id", institutionId)
            .eq("is_active", true)
            .in("id", studentIds)
            .order("full_name", { ascending: true })
            .range(from, to)
        ),
      ]);

      const activeStudentIds = new Set(studentRows.map((student) => student.id));

      const validEnrollments = selectedEnrollments.filter((enrollment) =>
        activeStudentIds.has(enrollment.student_id)
      );

      const studentMap = new Map(
        studentRows.map((student) => [student.id, student])
      );

      const reportStudents: ReportStudent[] = validEnrollments
        .map((enrollment) => {
          const student = studentMap.get(enrollment.student_id);

          if (!student) return null;

          return {
            id: student.id,
            name: student.full_name,
            rollNumber: enrollment.roll_number || student.student_code || "—",
            sectionId: enrollment.section_id,
          };
        })
        .filter((student): student is ReportStudent => student !== null)
        .sort((a, b) =>
          a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
        );

      const timetableMap = new Map(
        selectedTimetable.map((entry) => [entry.id, entry])
      );

      /*
       * IMPORTANT SECTION FILTER:
       *
       * New teacher attendance records always have scheduled_lessons.section_id.
       *
       * A lesson is included only when:
       * 1. It has a section_id; or
       * 2. It is an older lesson for a timetable entry assigned to one
       *    specific section.
       *
       * Old lessons with NULL section_id on an All Sections timetable
       * are intentionally excluded. They cannot safely be assigned to
       * every section because the teacher marks one selected section at a time.
       */
      const validLessonRows = lessonRows.filter((lesson) => {
        const timetable = timetableMap.get(lesson.timetable_entry_id);

        if (!timetable) return false;

        // A fixed-section timetable lesson must belong to that same section.
        if (
          timetable.section_id !== null &&
          lesson.section_id !== timetable.section_id
        ) {
          return false;
        }

        // New section-specific lesson.
        if (lesson.section_id !== null) {
          if (
            selectedSection !== "all" &&
            lesson.section_id !== selectedSection
          ) {
            return false;
          }

          return true;
        }

        // Legacy lesson with no section: allow only fixed-section timetable data.
        // Never apply a NULL-section All Sections lesson to every student.
        return timetable.section_id !== null;
      });

      const lessonIds = validLessonRows.map((lesson) => lesson.id);

      let attendanceRows: AttendanceRecord[] = [];

      if (lessonIds.length > 0 && studentIds.length > 0) {
        attendanceRows = await fetchAllRows<AttendanceRecord>(
          (from, to) =>
            supabase
              .from("attendance_records")
              .select("id, lesson_id, student_id, status")
              .eq("institution_id", institutionId)
              .in("lesson_id", lessonIds)
              .in("student_id", studentIds)
              .range(from, to)
        );
      }

      const attendanceMap = new Map<string, string>();

      attendanceRows.forEach((record) => {
        attendanceMap.set(
          `${record.lesson_id}_${record.student_id}`,
          record.status.trim().toLowerCase()
        );
      });

      // Only dates containing section-assigned lessons are displayed.
      const datesWithLessons = Array.from(
        new Set(validLessonRows.map((lesson) => lesson.lesson_date))
      ).sort();

      const reports: StudentReport[] = reportStudents.map((student) => {
        const studentDays: Record<string, StudentDayReport> = {};

        let confirmedPresentDays = 0;
        let confirmedAbsentDays = 0;

        datesWithLessons.forEach((date) => {
          const applicableLessons = validLessonRows.filter((lesson) => {
            if (lesson.lesson_date !== date) return false;

            const timetable = timetableMap.get(lesson.timetable_entry_id);

            if (!timetable) return false;

            // Section-specific lessons are matched to the student's enrollment section.
            if (lesson.section_id !== null) {
              return lesson.section_id === student.sectionId;
            }

            // Legacy fixed-section lessons are matched only to their fixed section.
            return (
              timetable.section_id !== null &&
              timetable.section_id === student.sectionId
            );
          });

          if (applicableLessons.length === 0) {
            studentDays[date] = {
              status: "No Classes",
              present: 0,
              absent: 0,
              notMarked: 0,
              total: 0,
            };
            return;
          }

          let present = 0;
          let absent = 0;
          let notMarked = 0;

          applicableLessons.forEach((lesson) => {
            const status = attendanceMap.get(
              `${lesson.id}_${student.id}`
            );

            if (status === "present") {
              present += 1;
            } else if (status === "absent") {
              absent += 1;
            } else {
              notMarked += 1;
            }
          });

          let dailyStatus: DailyStatus;

          if (absent > 0) {
            dailyStatus = "Absent";
            confirmedAbsentDays += 1;
          } else if (notMarked > 0) {
            dailyStatus = "Not Marked";
          } else {
            dailyStatus = "Present";
            confirmedPresentDays += 1;
          }

          studentDays[date] = {
            status: dailyStatus,
            present,
            absent,
            notMarked,
            total: applicableLessons.length,
          };
        });

        const confirmedDays = confirmedPresentDays + confirmedAbsentDays;

        const percentage =
          confirmedDays > 0
            ? (confirmedPresentDays / confirmedDays) * 100
            : null;

        return {
          student,
          days: studentDays,
          percentage,
        };
      });

      let presentEntries = 0;
      let absentEntries = 0;
      let notMarkedEntries = 0;
      let scheduledEntries = 0;

      reports.forEach((report) => {
        Object.values(report.days).forEach((day) => {
          presentEntries += day.present;
          absentEntries += day.absent;
          notMarkedEntries += day.notMarked;
          scheduledEntries += day.total;
        });
      });

      setStudentReports(reports);
      setReportDates(datesWithLessons);
      setSummary({
        totalStudents: reportStudents.length,
        presentEntries,
        absentEntries,
        notMarkedEntries,
        scheduledEntries,
      });

      setReportReady(true);
    } catch (err: any) {
      console.error("Monthly attendance report error:", err);
      setError(err.message || "Unable to generate attendance report.");
      setStudentReports([]);
      setReportDates([]);
    } finally {
      setReportLoading(false);
    }
  }, [
    institutionId,
    selectedMonth,
    selectedAcademicYear,
    selectedClass,
    selectedSection,
  ]);

  useEffect(() => {
    if (
      institutionId &&
      selectedMonth &&
      selectedAcademicYear &&
      selectedClass
    ) {
      buildReport();
    } else {
      setStudentReports([]);
      setReportDates([]);
      setReportReady(false);
    }
  }, [
    buildReport,
    institutionId,
    selectedMonth,
    selectedAcademicYear,
    selectedClass,
    selectedSection,
  ]);

  const exportExcel = async () => {
    if (studentReports.length === 0 || exporting) return;

    setExporting(true);
    setError("");

    try {
      const workbook = new ExcelJS.Workbook();

      workbook.creator = "Edify ERP";
      workbook.subject = "Monthly Student Attendance Report";
      workbook.title = `Attendance Report - ${formatMonth(selectedMonth)}`;
      workbook.created = new Date();

      const worksheet = workbook.addWorksheet("Attendance Report", {
        views: [{ state: "frozen", xSplit: 2, ySplit: 5 }],
        pageSetup: {
          orientation: "landscape",
          fitToPage: true,
          fitToWidth: 1,
          fitToHeight: 0,
          paperSize: 9,
          margins: {
            left: 0.25,
            right: 0.25,
            top: 0.5,
            bottom: 0.5,
            header: 0.2,
            footer: 0.2,
          },
        },
      });

      const totalColumns = reportDates.length + 3;

      worksheet.mergeCells(1, 1, 1, totalColumns);
      const titleCell = worksheet.getCell(1, 1);
      titleCell.value = "EDIFY - MONTHLY ATTENDANCE REPORT";
      titleCell.font = {
        name: "Arial",
        size: 16,
        bold: true,
        color: { argb: "FFFFFFFF" },
      };
      titleCell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF1D4ED8" },
      };
      titleCell.alignment = {
        horizontal: "center",
        vertical: "middle",
      };
      worksheet.getRow(1).height = 32;

      worksheet.mergeCells(2, 1, 2, totalColumns);
      const subtitleCell = worksheet.getCell(2, 1);
      subtitleCell.value = `${formatMonth(selectedMonth)} | ${
        availableClasses.find((item) => item.id === selectedClass)?.name || ""
      } | ${
        selectedSection === "all"
          ? "All Sections"
          : availableSections.find((item) => item.id === selectedSection)
              ?.name || ""
      }`;
      subtitleCell.font = {
        name: "Arial",
        size: 11,
        bold: true,
        color: { argb: "FF374151" },
      };
      subtitleCell.alignment = {
        horizontal: "center",
        vertical: "middle",
      };
      worksheet.getRow(2).height = 24;

      worksheet.mergeCells(3, 1, 3, totalColumns);
      const legendCell = worksheet.getCell(3, 1);
      legendCell.value =
        "Present = Green   |   Absent = Red   |   Not Marked = Yellow   |   No Classes = Grey";
      legendCell.font = {
        name: "Arial",
        size: 10,
        italic: true,
        color: { argb: "FF4B5563" },
      };
      legendCell.alignment = {
        horizontal: "center",
        vertical: "middle",
      };
      worksheet.getRow(3).height = 22;

      const headerRowNumber = 5;
      const headers = [
        "Student Name",
        "Roll Number",
        ...reportDates.map(formatDate),
        "Attendance %",
      ];

      const headerRow = worksheet.getRow(headerRowNumber);
      headerRow.values = headers;
      headerRow.height = 34;

      headerRow.eachCell((cell) => {
        cell.font = {
          name: "Arial",
          size: 10,
          bold: true,
          color: { argb: "FFFFFFFF" },
        };
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FF1D4ED8" },
        };
        cell.alignment = {
          horizontal: "center",
          vertical: "middle",
          wrapText: true,
        };
        cell.border = {
          top: { style: "thin", color: { argb: "FFCBD5E1" } },
          bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
          left: { style: "thin", color: { argb: "FFCBD5E1" } },
          right: { style: "thin", color: { argb: "FFCBD5E1" } },
        };
      });

      worksheet.getColumn(1).width = 28;
      worksheet.getColumn(2).width = 14;

      reportDates.forEach((_, index) => {
        worksheet.getColumn(index + 3).width = 14;
      });

      worksheet.getColumn(totalColumns).width = 17;

      studentReports.forEach((report, index) => {
        const rowNumber = headerRowNumber + index + 1;
        const row = worksheet.getRow(rowNumber);

        const values: (string | number)[] = [
          report.student.name,
          report.student.rollNumber,
        ];

        reportDates.forEach((date) => {
          values.push(report.days[date]?.status || "No Classes");
        });

        values.push(
          report.percentage === null
            ? "N/A"
            : `${report.percentage.toFixed(1)}%`
        );

        row.values = values;
        row.height = 25;

        row.eachCell((cell, columnNumber) => {
          cell.font = {
            name: "Arial",
            size: 10,
            color: { argb: "FF374151" },
          };
          cell.alignment = {
            horizontal: columnNumber <= 2 ? "left" : "center",
            vertical: "middle",
          };
          cell.border = {
            top: { style: "thin", color: { argb: "FFE5E7EB" } },
            bottom: { style: "thin", color: { argb: "FFE5E7EB" } },
            left: { style: "thin", color: { argb: "FFE5E7EB" } },
            right: { style: "thin", color: { argb: "FFE5E7EB" } },
          };
        });

        reportDates.forEach((date, dateIndex) => {
          const status = report.days[date]?.status || "No Classes";
          const colors = getExcelStatusColor(status);
          const cell = row.getCell(dateIndex + 3);

          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: colors.fill },
          };
          cell.font = {
            name: "Arial",
            size: 9,
            bold: true,
            color: { argb: colors.font },
          };
          cell.alignment = {
            horizontal: "center",
            vertical: "middle",
          };
        });

        const percentageCell = row.getCell(totalColumns);
        percentageCell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFEFF6FF" },
        };
        percentageCell.font = {
          name: "Arial",
          size: 10,
          bold: true,
          color: { argb: "FF1E40AF" },
        };
        percentageCell.alignment = {
          horizontal: "center",
          vertical: "middle",
        };
      });

      const footerRowNumber = headerRowNumber + studentReports.length + 2;
      worksheet.mergeCells(footerRowNumber, 1, footerRowNumber, totalColumns);

      const footerCell = worksheet.getCell(footerRowNumber, 1);
      footerCell.value =
        "Attendance percentage = Present days ÷ (Present days + Absent days). Not Marked and No Classes days are excluded.";
      footerCell.font = {
        name: "Arial",
        size: 9,
        italic: true,
        color: { argb: "FF6B7280" },
      };
      footerCell.alignment = {
        horizontal: "left",
        vertical: "middle",
        wrapText: true,
      };
      worksheet.getRow(footerRowNumber).height = 28;

      worksheet.autoFilter = {
        from: { row: headerRowNumber, column: 1 },
        to: {
          row: headerRowNumber + studentReports.length,
          column: totalColumns,
        },
      };

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = url;
      link.download = `Edify-Attendance-${selectedMonth}.xlsx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      console.error("Excel export error:", err);
      setError(err.message || "Unable to export Excel file.");
    } finally {
      setExporting(false);
    }
  };

  const selectedClassName =
    availableClasses.find((item) => item.id === selectedClass)?.name || "";

  const selectedSectionName =
    selectedSection === "all"
      ? "All Sections"
      : availableSections.find((item) => item.id === selectedSection)?.name ||
        "";

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <p className="text-sm text-gray-500">Loading attendance report...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="flex h-20 items-center justify-between border-b border-gray-200 bg-white px-6 md:px-10">
        <Link href="/admin" className="flex items-center">
          <Image
            src="/edify-logo.png"
            alt="Edify"
            width={150}
            height={55}
            priority
            className="h-auto w-[130px] object-contain"
          />
        </Link>

        <button
          onClick={async () => {
            await supabase.auth.signOut();
            router.replace("/login");
          }}
          className="rounded-lg bg-red-50 px-4 py-2 text-sm font-semibold text-red-600 transition hover:bg-red-100"
        >
          Sign Out
        </button>
      </header>

      <main className="mx-auto max-w-[1600px] px-5 py-8 md:px-10">
        <Link
          href="/admin"
          className="inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:text-blue-800"
        >
          <span aria-hidden="true">←</span>
          Back to Dashboard
        </Link>

        <div className="mt-5 flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">
              Monthly Attendance Report
            </h1>
            <p className="mt-1 text-sm text-gray-500">
              View student attendance date-wise for the selected month.
            </p>
          </div>

          <button
            onClick={exportExcel}
            disabled={
              !reportReady || studentReports.length === 0 || exporting
            }
            className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-gray-300"
          >
            {exporting ? "Exporting Excel..." : "Export Excel (.xlsx)"}
          </button>
        </div>

        {error && (
          <div className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <section className="mt-7 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-base font-semibold text-gray-800">
            Report Filters
          </h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-700">
                Month
              </label>
              <input
                type="month"
                value={selectedMonth}
                onChange={(event) => setSelectedMonth(event.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-700">
                Academic Year
              </label>
              <select
                value={selectedAcademicYear}
                onChange={(event) => {
                  setSelectedAcademicYear(event.target.value);
                  setSelectedClass("");
                  setSelectedSection("all");
                }}
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500"
              >
                <option value="">Select Academic Year</option>
                {academicYears.map((year) => (
                  <option key={year.id} value={year.id}>
                    {year.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-700">
                Class
              </label>
              <select
                value={selectedClass}
                onChange={(event) => {
                  setSelectedClass(event.target.value);
                  setSelectedSection("all");
                }}
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500"
              >
                <option value="">Select Class</option>
                {availableClasses.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-700">
                Section
              </label>
              <select
                value={selectedSection}
                onChange={(event) => setSelectedSection(event.target.value)}
                disabled={!selectedClass}
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 disabled:bg-gray-100"
              >
                <option value="all">All Sections</option>
                {availableSections.map((section) => (
                  <option key={section.id} value={section.id}>
                    {section.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {selectedClass && selectedMonth && (
          <section className="mt-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-gray-800">
                Monthly Summary
              </h2>
              <p className="text-sm text-gray-500">
                {formatMonth(selectedMonth)} · {selectedClassName} ·{" "}
                {selectedSectionName}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
              <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                <p className="text-sm text-gray-500">Students</p>
                <p className="mt-2 text-2xl font-bold text-gray-900">
                  {summary.totalStudents}
                </p>
              </div>

              <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                <p className="text-sm text-gray-500">Present Entries</p>
                <p className="mt-2 text-2xl font-bold text-green-600">
                  {summary.presentEntries}
                </p>
              </div>

              <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                <p className="text-sm text-gray-500">Absent Entries</p>
                <p className="mt-2 text-2xl font-bold text-red-600">
                  {summary.absentEntries}
                </p>
              </div>

              <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                <p className="text-sm text-gray-500">Not Marked Entries</p>
                <p className="mt-2 text-2xl font-bold text-yellow-600">
                  {summary.notMarkedEntries}
                </p>
              </div>

              <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                <p className="text-sm text-gray-500">Scheduled Entries</p>
                <p className="mt-2 text-2xl font-bold text-gray-900">
                  {summary.scheduledEntries}
                </p>
              </div>
            </div>
          </section>
        )}

        <section className="mt-7 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="flex flex-col gap-2 border-b border-gray-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-semibold text-gray-900">
                Student-wise Attendance
              </h2>
              <p className="mt-1 text-xs text-gray-500">
                Each date shows the student's combined attendance for all
                scheduled lessons that day.
              </p>
            </div>

            <div className="flex flex-wrap gap-2 text-xs">
              <span className="rounded-full bg-green-100 px-3 py-1 font-medium text-green-700">
                Present
              </span>
              <span className="rounded-full bg-red-100 px-3 py-1 font-medium text-red-700">
                Absent
              </span>
              <span className="rounded-full bg-yellow-100 px-3 py-1 font-medium text-yellow-800">
                Not Marked
              </span>
              <span className="rounded-full bg-gray-100 px-3 py-1 font-medium text-gray-600">
                No Classes
              </span>
            </div>
          </div>

          {!selectedClass || !selectedAcademicYear || !selectedMonth ? (
            <div className="px-5 py-14 text-center text-sm text-gray-500">
              Select an academic year, month, and class to view the report.
            </div>
          ) : reportLoading ? (
            <div className="px-5 py-14 text-center text-sm text-gray-500">
              Generating monthly attendance report...
            </div>
          ) : reportReady && studentReports.length === 0 ? (
            <div className="px-5 py-14 text-center text-sm text-gray-500">
              No active enrolled students or scheduled lessons were found for
              the selected filters.
            </div>
          ) : (
            <div className="max-h-[650px] overflow-auto">
              <table className="min-w-full border-collapse text-sm">
                <thead className="sticky top-0 z-20 bg-gray-50">
                  <tr>
                    <th className="sticky left-0 z-30 min-w-[220px] border-b border-r border-gray-200 bg-gray-50 px-4 py-3 text-left font-semibold text-gray-700">
                      Student
                    </th>

                    <th className="sticky left-[220px] z-30 min-w-[90px] border-b border-r border-gray-200 bg-gray-50 px-3 py-3 text-left font-semibold text-gray-700">
                      Roll No.
                    </th>

                    {reportDates.map((date) => (
                      <th
                        key={date}
                        className="min-w-[105px] border-b border-r border-gray-200 px-3 py-3 text-center font-semibold text-gray-700"
                      >
                        {formatDate(date)}
                      </th>
                    ))}

                    <th className="min-w-[110px] border-b border-gray-200 bg-blue-50 px-3 py-3 text-center font-semibold text-blue-800">
                      Attendance %
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {studentReports.map((report) => (
                    <tr
                      key={report.student.id}
                      className="transition hover:bg-gray-50"
                    >
                      <td className="sticky left-0 z-10 border-b border-r border-gray-100 bg-white px-4 py-3 font-medium text-gray-800">
                        {report.student.name}
                      </td>

                      <td className="sticky left-[220px] z-10 border-b border-r border-gray-100 bg-white px-3 py-3 text-gray-600">
                        {report.student.rollNumber}
                      </td>

                      {reportDates.map((date) => {
                        const day = report.days[date];
                        const status = day?.status || "No Classes";

                        return (
                          <td
                            key={`${report.student.id}_${date}`}
                            className="border-b border-r border-gray-100 px-2 py-2 text-center"
                            title={
                              day?.total
                                ? `${day.present} Present, ${day.absent} Absent, ${day.notMarked} Not Marked out of ${day.total} lessons`
                                : "No scheduled classes"
                            }
                          >
                            <span
                              className={`inline-block min-w-[82px] rounded-full px-2 py-1 text-xs font-semibold ${getStatusClass(
                                status
                              )}`}
                            >
                              {status}
                            </span>
                          </td>
                        );
                      })}

                      <td className="border-b border-gray-100 bg-blue-50/50 px-3 py-3 text-center font-semibold text-gray-800">
                        {report.percentage === null
                          ? "—"
                          : `${report.percentage.toFixed(1)}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="border-t border-gray-200 bg-gray-50 px-5 py-3">
            <p className="text-xs leading-5 text-gray-500">
              Attendance percentage is calculated using confirmed student-days
              only: Present days divided by Present plus Absent days. Not
              Marked days and No Classes days are excluded. This report is
              view-only; attendance cannot be changed from the Admin portal.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
