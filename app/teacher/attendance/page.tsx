
"use client";

import Image from "next/image";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";

type TimetableEntry = {
  id: string;
  institution_id: string;
  academic_year_id: string;
  class_id: string;
  section_id: string | null;
  subject_id: string;
  teacher_id: string;
  day_of_week: number | string;
  start_time: string;
  end_time: string;
  room: string | null;
};

type Student = {
  id: string;
  full_name: string;
  student_code: string;
  roll_number: string | null;
};

type AttendanceStatus = "present" | "absent";

type AttendanceRecord = {
  id: string;
  student_id: string;
  status: string;
  locked_at: string | null;
};

type Lesson = {
  id: string;
  timetable_entry_id: string;
  section_id: string;
  lesson_date: string;
  start_time: string;
  end_time: string;
  status: string;
};

function formatTime(time: string) {
  if (!time) return "";

  const [hoursString, minutesString] = time.split(":");
  const hours = Number(hoursString);

  if (Number.isNaN(hours)) return time;

  const period = hours >= 12 ? "PM" : "AM";
  const displayHours = hours % 12 || 12;

  return `${displayHours}:${minutesString?.slice(0, 2) || "00"} ${period}`;
}

// Supports database weekday formats:
// Sunday = 0, Sunday = 7, or weekday names.
function normalizeTimetableDay(day: number | string): number {
  const value = String(day).trim().toLowerCase();

  const dayNames = [
    "sunday",
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
  ];

  const namedDay = dayNames.indexOf(value);

  if (namedDay !== -1) {
    return namedDay;
  }

  const numericDay = Number(value);

  if (!Number.isInteger(numericDay)) {
    return -1;
  }

  if (numericDay === 7) {
    return 0;
  }

  if (numericDay >= 0 && numericDay <= 6) {
    return numericDay;
  }

  return -1;
}

function TeacherAttendanceContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const entryId = searchParams.get("entry") || "";
  const selectedDate = searchParams.get("date") || "";
  const academicYearId = searchParams.get("year") || "";
  const requestedSectionId = searchParams.get("section") || "";

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [locking, setLocking] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [userId, setUserId] = useState("");
  const [institutionId, setInstitutionId] = useState("");

  const [teacherName, setTeacherName] = useState("");
  const [className, setClassName] = useState("");
  const [sectionName, setSectionName] = useState("");
  const [subjectName, setSubjectName] = useState("");

  const [timetableEntry, setTimetableEntry] =
    useState<TimetableEntry | null>(null);

  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<
    AttendanceRecord[]
  >([]);
  const [attendanceStatuses, setAttendanceStatuses] = useState<
    Record<string, AttendanceStatus>
  >({});

  const [search, setSearch] = useState("");

  const isLocked = attendanceRecords.some(
    (record) => record.locked_at !== null
  );

  const presentCount = students.filter(
    (student) => (attendanceStatuses[student.id] || "present") === "present"
  ).length;

  const absentCount = students.filter(
    (student) => attendanceStatuses[student.id] === "absent"
  ).length;

  const filteredStudents = students.filter((student) => {
    const query = search.trim().toLowerCase();

    if (!query) return true;

    return (
      student.full_name.toLowerCase().includes(query) ||
      student.student_code.toLowerCase().includes(query) ||
      (student.roll_number || "").toLowerCase().includes(query)
    );
  });

  // --------------------------------------------------
  // AUTHENTICATION AND LOAD TEACHER ATTENDANCE
  // --------------------------------------------------

  useEffect(() => {
    let active = true;

    async function initializeAttendance() {
      try {
        setLoading(true);
        setError("");
        setSuccess("");

        if (!entryId || !selectedDate || !academicYearId) {
          throw new Error(
            "Attendance details are missing. Please return to your dashboard and select a timetable period."
          );
        }

        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError || !user) {
          router.replace("/login");
          return;
        }

        if (!active) return;

        setUserId(user.id);

        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("full_name,must_change_password")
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
          .eq("role", "teacher")
          .maybeSingle();

        if (membershipError) throw membershipError;

        if (!membership?.institution_id) {
          throw new Error("Teacher account membership was not found.");
        }

        const currentInstitutionId = membership.institution_id;

        const { data: staff, error: staffError } = await supabase
          .from("staff")
          .select("id,full_name,is_active")
          .eq("institution_id", currentInstitutionId)
          .eq("user_id", user.id)
          .eq("is_active", true)
          .maybeSingle();

        if (staffError) throw staffError;

        if (!staff) {
          throw new Error(
            "Your active teacher profile could not be found. Please contact your institution administrator."
          );
        }

        if (!active) return;

        setInstitutionId(currentInstitutionId);
        setTeacherName(staff.full_name || profile?.full_name || "Teacher");

        // Only load a timetable entry assigned to this teacher.
        const { data: entry, error: entryError } = await supabase
          .from("timetable_entries")
          .select(
            "id,institution_id,academic_year_id,class_id,section_id,subject_id,teacher_id,day_of_week,start_time,end_time,room"
          )
          .eq("id", entryId)
          .eq("institution_id", currentInstitutionId)
          .eq("academic_year_id", academicYearId)
          .eq("teacher_id", staff.id)
          .maybeSingle();

        if (entryError) throw entryError;

        if (!entry) {
          throw new Error(
            "This timetable period is not assigned to your teacher account."
          );
        }

        // Verify selected date against the timetable weekday.
        // Handles Sunday stored as either 0 or 7.
        const parsedDate = new Date(`${selectedDate}T12:00:00`);

        if (Number.isNaN(parsedDate.getTime())) {
          throw new Error("The selected attendance date is invalid.");
        }

        const selectedDay = parsedDate.getDay();
        const timetableDay = normalizeTimetableDay(entry.day_of_week);

        if (timetableDay !== selectedDay) {
          throw new Error(
            "The selected date does not match this timetable period."
          );
        }

        // --------------------------------------------------
        // SECTION SELECTION
        // --------------------------------------------------

        let sectionId: string | null = entry.section_id;

        if (entry.section_id && requestedSectionId) {
          if (entry.section_id !== requestedSectionId) {
            throw new Error(
              "The selected section does not match this timetable period."
            );
          }
        }

        if (!entry.section_id) {
          if (!requestedSectionId) {
            throw new Error(
              "Please select a section from your teacher dashboard before taking attendance for an All Sections period."
            );
          }

          const { data: requestedSection, error: sectionCheckError } =
            await supabase
              .from("sections")
              .select("id,class_id,name")
              .eq("id", requestedSectionId)
              .eq("institution_id", currentInstitutionId)
              .eq("class_id", entry.class_id)
              .maybeSingle();

          if (sectionCheckError) throw sectionCheckError;

          if (!requestedSection) {
            throw new Error(
              "The selected section is not valid for this class."
            );
          }

          sectionId = requestedSection.id;
        }

        if (!sectionId) {
          throw new Error(
            "A section must be selected before attendance can be taken."
          );
        }

        if (!active) return;

        setTimetableEntry(entry as TimetableEntry);

        // --------------------------------------------------
        // LOAD CLASS, SUBJECT AND SECTION DETAILS
        // --------------------------------------------------

        const [classResult, subjectResult, sectionResult] =
          await Promise.all([
            supabase
              .from("classes")
              .select("name")
              .eq("id", entry.class_id)
              .eq("institution_id", currentInstitutionId)
              .maybeSingle(),

            supabase
              .from("subjects")
              .select("name")
              .eq("id", entry.subject_id)
              .eq("institution_id", currentInstitutionId)
              .maybeSingle(),

            supabase
              .from("sections")
              .select("name")
              .eq("id", sectionId)
              .eq("institution_id", currentInstitutionId)
              .maybeSingle(),
          ]);

        if (classResult.error) throw classResult.error;
        if (subjectResult.error) throw subjectResult.error;
        if (sectionResult.error) throw sectionResult.error;

        if (!active) return;

        setClassName(classResult.data?.name || "Class");
        setSubjectName(subjectResult.data?.name || "Subject");
        setSectionName(sectionResult.data?.name || "Section");

        // --------------------------------------------------
        // FIND OR CREATE SECTION-SPECIFIC SCHEDULED LESSON
        // --------------------------------------------------

        const lessonColumns =
          "id,timetable_entry_id,section_id,lesson_date,start_time,end_time,status";

        let { data: existingLesson, error: lessonError } = await supabase
          .from("scheduled_lessons")
          .select(lessonColumns)
          .eq("institution_id", currentInstitutionId)
          .eq("timetable_entry_id", entry.id)
          .eq("lesson_date", selectedDate)
          .eq("section_id", sectionId)
          .maybeSingle();

        if (lessonError) throw lessonError;

        if (!existingLesson) {
          const { data: newLesson, error: insertError } = await supabase
            .from("scheduled_lessons")
            .insert({
              institution_id: currentInstitutionId,
              timetable_entry_id: entry.id,
              section_id: sectionId,
              lesson_date: selectedDate,
              start_time: entry.start_time,
              end_time: entry.end_time,
              status: "scheduled",
            })
            .select(lessonColumns)
            .single();

          if (insertError) {
            if (insertError.code === "23505") {
              const retry = await supabase
                .from("scheduled_lessons")
                .select(lessonColumns)
                .eq("institution_id", currentInstitutionId)
                .eq("timetable_entry_id", entry.id)
                .eq("lesson_date", selectedDate)
                .eq("section_id", sectionId)
                .maybeSingle();

              if (retry.error) throw retry.error;

              existingLesson = retry.data;
            } else {
              throw insertError;
            }
          } else {
            existingLesson = newLesson;
          }
        }

        if (!existingLesson) {
          throw new Error(
            "Unable to create or find the scheduled lesson for this section."
          );
        }

        if (!active) return;

        setLesson(existingLesson as Lesson);

        // --------------------------------------------------
        // LOAD ACTIVE ENROLLMENTS FOR SELECTED SECTION ONLY
        // --------------------------------------------------

        const { data: enrollments, error: enrollmentError } = await supabase
          .from("enrollments")
          .select("student_id,roll_number,section_id")
          .eq("institution_id", currentInstitutionId)
          .eq("academic_year_id", academicYearId)
          .eq("class_id", entry.class_id)
          .eq("section_id", sectionId)
          .eq("status", "ACTIVE");

        if (enrollmentError) throw enrollmentError;

        const enrollmentRows = enrollments || [];
        const studentIds = enrollmentRows.map((item) => item.student_id);

        if (studentIds.length === 0) {
          if (active) {
            setStudents([]);
            setAttendanceRecords([]);
            setAttendanceStatuses({});
          }
          return;
        }

        const rollNumberMap: Record<string, string | null> = {};

        enrollmentRows.forEach((item) => {
          rollNumberMap[item.student_id] = item.roll_number;
        });

        const { data: studentData, error: studentError } = await supabase
          .from("students")
          .select("id,full_name,student_code")
          .eq("institution_id", currentInstitutionId)
          .eq("is_active", true)
          .in("id", studentIds)
          .order("full_name");

        if (studentError) throw studentError;

        const studentList: Student[] = (studentData || []).map((student) => ({
          id: student.id,
          full_name: student.full_name,
          student_code: student.student_code,
          roll_number: rollNumberMap[student.id] ?? null,
        }));

        // --------------------------------------------------
        // LOAD EXISTING ATTENDANCE FOR THIS SECTION LESSON
        // --------------------------------------------------

        const { data: savedRecords, error: attendanceError } = await supabase
          .from("attendance_records")
          .select("id,student_id,status,locked_at")
          .eq("institution_id", currentInstitutionId)
          .eq("lesson_id", existingLesson.id);

        if (attendanceError) throw attendanceError;

        const records = (savedRecords || []) as AttendanceRecord[];

        const statusMap: Record<string, AttendanceStatus> = {};

        studentList.forEach((student) => {
          statusMap[student.id] = "present";
        });

        records.forEach((record) => {
          statusMap[record.student_id] =
            String(record.status).trim().toLowerCase() === "absent"
              ? "absent"
              : "present";
        });

        if (!active) return;

        setStudents(studentList);
        setAttendanceRecords(records);
        setAttendanceStatuses(statusMap);
      } catch (err: any) {
        if (active) {
          setError(err.message || "Unable to load teacher attendance.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    initializeAttendance();

    return () => {
      active = false;
    };
  }, [
    router,
    entryId,
    selectedDate,
    academicYearId,
    requestedSectionId,
  ]);

  // --------------------------------------------------
  // CHANGE ATTENDANCE
  // --------------------------------------------------

  function updateAttendance(
    studentId: string,
    status: AttendanceStatus
  ) {
    if (isLocked || saving || locking) return;

    setAttendanceStatuses((previous) => ({
      ...previous,
      [studentId]: status,
    }));

    setSuccess("");
    setError("");
  }

  function markAllPresent() {
    if (isLocked || saving || locking) return;

    const updated: Record<string, AttendanceStatus> = {};

    students.forEach((student) => {
      updated[student.id] = "present";
    });

    setAttendanceStatuses(updated);
    setSuccess("");
    setError("");
  }

  // --------------------------------------------------
  // SAVE ATTENDANCE
  // --------------------------------------------------

  async function saveAttendance() {
    if (!institutionId || !userId || !lesson || !timetableEntry) {
      setError("Attendance details are incomplete.");
      return;
    }

    if (isLocked) {
      setError("This attendance has been locked and cannot be changed.");
      return;
    }

    if (students.length === 0) {
      setError("There are no active enrolled students to save.");
      return;
    }

    try {
      setSaving(true);
      setError("");
      setSuccess("");

      const recordsToSave = students.map((student) => ({
        institution_id: institutionId,
        lesson_id: lesson.id,
        student_id: student.id,
        status: attendanceStatuses[student.id] || "present",
        marked_by: userId,
        marked_at: new Date().toISOString(),
      }));

      const { error: saveError } = await supabase
        .from("attendance_records")
        .upsert(recordsToSave, {
          onConflict: "lesson_id,student_id",
        });

      if (saveError) throw saveError;

      const { data: refreshedRecords, error: refreshError } = await supabase
        .from("attendance_records")
        .select("id,student_id,status,locked_at")
        .eq("institution_id", institutionId)
        .eq("lesson_id", lesson.id);

      if (refreshError) throw refreshError;

      const records = (refreshedRecords || []) as AttendanceRecord[];

      if (records.length !== students.length) {
        throw new Error(
          "Attendance was saved, but the refreshed records do not match the number of students. Please refresh and check before locking."
        );
      }

      setAttendanceRecords(records);
      setSuccess("Attendance saved successfully.");
    } catch (err: any) {
      setError(err.message || "Unable to save attendance.");
    } finally {
      setSaving(false);
    }
  }

  // --------------------------------------------------
  // LOCK ATTENDANCE
  // --------------------------------------------------

  async function lockAttendance() {
    if (!institutionId || !lesson) {
      setError("Attendance details are incomplete.");
      return;
    }

    if (isLocked) {
      setError("This attendance is already locked.");
      return;
    }

    if (students.length === 0) {
      setError("There are no students in this lesson.");
      return;
    }

    const savedStudentIds = new Set(
      attendanceRecords.map((record) => record.student_id)
    );

    const allStudentsSaved = students.every((student) =>
      savedStudentIds.has(student.id)
    );

    if (!allStudentsSaved) {
      setError("Please save attendance for all students before locking.");
      return;
    }

    try {
      setLocking(true);
      setError("");
      setSuccess("");

      const { error: lockError } = await supabase
        .from("attendance_records")
        .update({
          locked_at: new Date().toISOString(),
        })
        .eq("institution_id", institutionId)
        .eq("lesson_id", lesson.id)
        .is("locked_at", null);

      if (lockError) throw lockError;

      const { data: refreshedRecords, error: refreshError } = await supabase
        .from("attendance_records")
        .select("id,student_id,status,locked_at")
        .eq("institution_id", institutionId)
        .eq("lesson_id", lesson.id);

      if (refreshError) throw refreshError;

      const finalRecords = (refreshedRecords || []) as AttendanceRecord[];

      const allLocked =
        finalRecords.length === students.length &&
        finalRecords.every((record) => record.locked_at !== null);

      if (!allLocked) {
        throw new Error(
          "Attendance could not be fully locked. Please refresh and check the records."
        );
      }

      setAttendanceRecords(finalRecords);
      setSuccess("Attendance has been locked successfully.");
    } catch (err: any) {
      setError(err.message || "Unable to lock attendance.");
    } finally {
      setLocking(false);
    }
  }

  // --------------------------------------------------
  // SIGN OUT
  // --------------------------------------------------

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  // --------------------------------------------------
  // LOADING SCREEN
  // --------------------------------------------------

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          <p className="mt-4 text-sm font-medium text-slate-600">
            Loading Teacher Attendance...
          </p>
        </div>
      </div>
    );
  }

  // --------------------------------------------------
  // PAGE UI
  // --------------------------------------------------

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link href="/teacher" className="flex items-center">
            <Image
              src="/edify-logo.png"
              alt="Edify"
              width={150}
              height={55}
              priority
              className="h-auto w-[125px] object-contain sm:w-[145px]"
            />
          </Link>

          <button
            type="button"
            onClick={handleSignOut}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            Sign Out
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-7">
          <Link
            href="/teacher"
            className="mb-3 inline-flex items-center gap-2 text-sm font-medium text-blue-600 hover:text-blue-800"
          >
            <span aria-hidden="true">←</span>
            Back to Teacher Dashboard
          </Link>

          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Take Attendance
          </h1>

          <p className="mt-1 text-sm text-slate-500">
            Mark attendance for your assigned class and lesson.
          </p>
        </div>

        {error && (
          <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {success && (
          <div className="mb-5 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
            {success}
          </div>
        )}

        {timetableEntry && (
          <>
            <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-medium text-slate-500">
                    Teacher
                  </p>
                  <h2 className="mt-1 text-lg font-bold text-slate-900">
                    {teacherName}
                  </h2>
                </div>

                <div className="rounded-xl bg-blue-50 px-4 py-3 sm:min-w-56">
                  <p className="text-xs font-semibold text-blue-600">
                    LESSON TIME
                  </p>
                  <p className="mt-1 text-sm font-bold text-blue-900">
                    {formatTime(timetableEntry.start_time)} –{" "}
                    {formatTime(timetableEntry.end_time)}
                  </p>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-3">
                <div>
                  <p className="text-xs font-medium text-slate-500">Class</p>
                  <p className="mt-1 font-semibold text-slate-900">
                    {className}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-medium text-slate-500">Section</p>
                  <p className="mt-1 font-semibold text-slate-900">
                    {sectionName}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-medium text-slate-500">Subject</p>
                  <p className="mt-1 font-semibold text-slate-900">
                    {subjectName}
                  </p>
                </div>
              </div>

              <div className="mt-4 border-t border-slate-100 pt-4">
                <p className="text-xs font-medium text-slate-500">
                  Attendance Date
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-800">
                  {selectedDate}
                </p>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Student Attendance
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Select Present or Absent for each student.
                  </p>
                </div>

                {isLocked ? (
                  <span className="inline-flex w-fit items-center gap-2 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700">
                    <span aria-hidden="true">🔒</span>
                    Attendance Locked
                  </span>
                ) : (
                  <span className="inline-flex w-fit items-center rounded-full bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-700">
                    Attendance Not Locked
                  </span>
                )}
              </div>

              {students.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-10 text-center">
                  <p className="font-semibold text-slate-700">
                    No active enrolled students found
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    Check the enrollment records for this section and academic
                    year.
                  </p>
                </div>
              ) : (
                <>
                  <div className="mb-5 grid grid-cols-3 gap-3">
                    <div className="rounded-xl bg-slate-50 p-4">
                      <p className="text-xs font-medium text-slate-500">
                        Total Students
                      </p>
                      <p className="mt-1 text-2xl font-bold text-slate-900">
                        {students.length}
                      </p>
                    </div>

                    <div className="rounded-xl bg-green-50 p-4">
                      <p className="text-xs font-medium text-green-700">
                        Present
                      </p>
                      <p className="mt-1 text-2xl font-bold text-green-700">
                        {presentCount}
                      </p>
                    </div>

                    <div className="rounded-xl bg-red-50 p-4">
                      <p className="text-xs font-medium text-red-700">
                        Absent
                      </p>
                      <p className="mt-1 text-2xl font-bold text-red-700">
                        {absentCount}
                      </p>
                    </div>
                  </div>

                  <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        type="search"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        placeholder="Search student name, ID or roll number..."
                        className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 sm:w-80"
                      />

                      <button
                        type="button"
                        onClick={markAllPresent}
                        disabled={isLocked || saving || locking}
                        className="rounded-lg border border-green-200 bg-green-50 px-4 py-2.5 text-sm font-semibold text-green-700 transition hover:bg-green-100 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Mark All Present
                      </button>
                    </div>

                    <p className="text-xs text-slate-500">
                      Showing {filteredStudents.length} of {students.length}{" "}
                      students
                    </p>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full min-w-[650px] divide-y divide-slate-200">
                      <thead className="bg-slate-50">
                        <tr>
                          <th className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wide text-slate-500">
                            Roll No.
                          </th>
                          <th className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wide text-slate-500">
                            Student
                          </th>
                          <th className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wide text-slate-500">
                            Student ID
                          </th>
                          <th className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wide text-slate-500">
                            Attendance
                          </th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-slate-100 bg-white">
                        {filteredStudents.map((student) => {
                          const currentStatus =
                            attendanceStatuses[student.id] || "present";

                          return (
                            <tr
                              key={student.id}
                              className="hover:bg-slate-50"
                            >
                              <td className="px-4 py-3 text-sm font-medium text-slate-700">
                                {student.roll_number || "—"}
                              </td>

                              <td className="px-4 py-3">
                                <p className="text-sm font-semibold text-slate-900">
                                  {student.full_name}
                                </p>
                              </td>

                              <td className="px-4 py-3 text-sm text-slate-500">
                                {student.student_code}
                              </td>

                              <td className="px-4 py-3">
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    disabled={isLocked || saving || locking}
                                    onClick={() =>
                                      updateAttendance(student.id, "present")
                                    }
                                    className={`rounded-lg border px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                                      currentStatus === "present"
                                        ? "border-green-200 bg-green-100 text-green-700"
                                        : "border-slate-200 bg-white text-slate-500 hover:bg-green-50"
                                    }`}
                                  >
                                    Present
                                  </button>

                                  <button
                                    type="button"
                                    disabled={isLocked || saving || locking}
                                    onClick={() =>
                                      updateAttendance(student.id, "absent")
                                    }
                                    className={`rounded-lg border px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                                      currentStatus === "absent"
                                        ? "border-red-200 bg-red-100 text-red-700"
                                        : "border-slate-200 bg-white text-slate-500 hover:bg-red-50"
                                    }`}
                                  >
                                    Absent
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}

                        {filteredStudents.length === 0 && (
                          <tr>
                            <td
                              colSpan={4}
                              className="px-4 py-10 text-center text-sm text-slate-500"
                            >
                              No students match your search.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  <div className="mt-6 flex flex-col gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm text-slate-500">
                      {isLocked
                        ? "This attendance is locked and cannot be edited."
                        : "Save attendance for all students before locking this lesson."}
                    </p>

                    <div className="flex flex-col gap-2 sm:flex-row">
                      <button
                        type="button"
                        onClick={saveAttendance}
                        disabled={isLocked || saving || locking}
                        className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                      >
                        {saving ? "Saving..." : "Save Attendance"}
                      </button>

                      <button
                        type="button"
                        onClick={lockAttendance}
                        disabled={
                          isLocked ||
                          saving ||
                          locking ||
                          students.length === 0 ||
                          !students.every((student) =>
                            attendanceRecords.some(
                              (record) => record.student_id === student.id
                            )
                          )
                        }
                        className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-300"
                      >
                        {locking
                          ? "Locking..."
                          : isLocked
                            ? "Attendance Locked"
                            : "Lock Attendance"}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}

export default function TeacherAttendancePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50">
          <p className="text-sm font-medium text-slate-600">
            Loading Attendance...
          </p>
        </div>
      }
    >
      <TeacherAttendanceContent />
    </Suspense>
  );
}
