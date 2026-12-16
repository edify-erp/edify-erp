
"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Staff = {
  id: string;
  institution_id: string;
  user_id: string | null;
  employee_code: string;
  full_name: string;
  designation: string;
  email: string | null;
  phone: string | null;
  is_active: boolean;
  is_archived: boolean;
};

type AcademicYear = {
  id: string;
  name: string;
  is_current: boolean;
};

type ClassOption = {
  id: string;
  name: string;
};

type SectionOption = {
  id: string;
  class_id: string;
  name: string;
};

type SubjectOption = {
  id: string;
  name: string;
};

type TimetableEntry = {
  id: string;
  academic_year_id: string;
  class_id: string;
  section_id: string | null;
  subject_id: string;
  teacher_id: string;
  day_of_week: string | number;
  start_time: string;
  end_time: string;
  room: string | number | null;
  room_no: string | number | null;
};

type TimetableSortOption =
  | "time"
  | "subject"
  | "class"
  | "section"
  | "room";

const DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

const DAY_TO_NUMBER: Record<string, number> = {
  Monday: 1,
  Tuesday: 2,
  Wednesday: 3,
  Thursday: 4,
  Friday: 5,
  Saturday: 6,
  Sunday: 7,
};

const EMPTY_FORM = {
  id: "",
  academicYearId: "",
  classId: "",
  sectionId: "",
  subjectId: "",
  dayOfWeek: "Monday",
  startTime: "",
  endTime: "",
  room: "",
};

function getDayNumber(day: string | number): number {
  if (typeof day === "number") return day;

  const trimmedDay = day.trim();

  if (/^[1-7]$/.test(trimmedDay)) {
    return Number(trimmedDay);
  }

  return DAY_TO_NUMBER[trimmedDay] ?? -1;
}

function getDayName(day: string | number): string {
  const dayNumber = getDayNumber(day);
  return DAYS[dayNumber - 1] || "";
}

function formatTime(time: string) {
  const [hourText, minuteText] = time.split(":");
  const hour = Number(hourText);

  if (Number.isNaN(hour)) return time;

  const period = hour >= 12 ? "PM" : "AM";
  const displayHour = hour % 12 || 12;

  return `${displayHour}:${minuteText || "00"} ${period}`;
}

function timeOverlaps(
  startA: string,
  endA: string,
  startB: string,
  endB: string
) {
  return startA < endB && endA > startB;
}

export default function TeacherAccountsPage() {
  const router = useRouter();

  const [staff, setStaff] = useState<Staff[]>([]);
  const [institutionId, setInstitutionId] = useState("");

  const [loading, setLoading] = useState(true);
  const [creatingId, setCreatingId] = useState("");
  const [withdrawingId, setWithdrawingId] = useState("");
  const [archivingId, setArchivingId] = useState("");

  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [createdEmail, setCreatedEmail] = useState("");

  const [resetPassword, setResetPassword] = useState("");
  const [resetMessage, setResetMessage] = useState("");

  // Timetable popup state
  const [showTimetable, setShowTimetable] = useState(false);
  const [selectedTeacher, setSelectedTeacher] =
    useState<Staff | null>(null);

  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [sections, setSections] = useState<SectionOption[]>([]);
  const [subjects, setSubjects] = useState<SubjectOption[]>([]);

  const [selectedAcademicYear, setSelectedAcademicYear] = useState("");
  const [timetableEntries, setTimetableEntries] =
    useState<TimetableEntry[]>([]);

  const [timetableLoading, setTimetableLoading] = useState(false);
  const [timetableSaving, setTimetableSaving] = useState(false);
  const [deletingId, setDeletingId] = useState("");

  const [timetableError, setTimetableError] = useState("");
  const [timetableSuccess, setTimetableSuccess] = useState("");

  const [form, setForm] = useState(EMPTY_FORM);

  const [timetableSearch, setTimetableSearch] = useState("");
  const [timetableSort, setTimetableSort] =
    useState<TimetableSortOption>("time");

  const loadStaff = useCallback(async () => {
    setError("");

    const { data: authData, error: authError } =
      await supabase.auth.getUser();

    if (authError || !authData.user) {
      router.replace("/login");
      return;
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("must_change_password")
      .eq("id", authData.user.id)
      .single();

    if (profileError) throw profileError;

    if (profile?.must_change_password) {
      router.replace("/change-password");
      return;
    }

    const { data: memberships, error: membershipError } =
      await supabase
        .from("institution_memberships")
        .select("institution_id, role")
        .eq("user_id", authData.user.id)
        .eq("role", "institution_admin");

    if (membershipError) throw membershipError;

    if (!memberships || memberships.length !== 1) {
      throw new Error(
        "Your account must have exactly one Institution Admin membership."
      );
    }

    const currentInstitutionId = memberships[0].institution_id;
    setInstitutionId(currentInstitutionId);

    const { data, error: staffError } = await supabase
      .from("staff")
      .select(
        "id, institution_id, user_id, employee_code, full_name, designation, email, phone, is_active, is_archived"
      )
      .eq("institution_id", currentInstitutionId)
      .eq("is_archived", false)
      .order("full_name", { ascending: true });

    if (staffError) throw staffError;

    setStaff((data ?? []) as Staff[]);
  }, [router]);

  useEffect(() => {
    async function initialize() {
      try {
        await loadStaff();
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load teacher accounts."
        );
      } finally {
        setLoading(false);
      }
    }

    initialize();
  }, [loadStaff]);

  async function handleLogout() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  async function createAccount(member: Staff) {
    if (!member.email?.trim()) {
      setError(
        `Add an email address for ${member.full_name} in Staff Management first.`
      );
      return;
    }

    if (!member.is_active) {
      setError(
        `Activate ${member.full_name} in Staff Management before creating an account.`
      );
      return;
    }

    const confirmed = window.confirm(
      `Create a teacher login account for ${member.full_name} using ${member.email}?`
    );

    if (!confirmed) return;

    setCreatingId(member.id);
    setError("");
    setSuccess("");
    setTemporaryPassword("");
    setCreatedEmail("");
    setResetPassword("");
    setResetMessage("");

    try {
      const { data: sessionData, error: sessionError } =
        await supabase.auth.getSession();

      if (sessionError) throw sessionError;

      const token = sessionData.session?.access_token;

      if (!token) {
        throw new Error(
          "Your login session has expired. Please log in again."
        );
      }

      const response = await fetch("/api/admin/teachers/create", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ staffId: member.id }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "Unable to create teacher account."
        );
      }

      setSuccess(result.message || "");
      setCreatedEmail(result.email || member.email || "");

      const password =
        result.temporaryPassword || result.temporary_password || "";

      if (!password) {
        throw new Error(
          "The account was created, but the API did not return a temporary password. Check the teacher create API response."
        );
      }

      setTemporaryPassword(password);

      await loadStaff();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to create teacher account."
      );
    } finally {
      setCreatingId("");
    }
  }

  async function handleResetPassword(member: Staff) {
    if (!member.user_id) {
      setError("This staff member does not have a linked login account.");
      return;
    }

    if (!member.is_active) {
      setError(
        `Activate ${member.full_name} in Staff Management before resetting the password.`
      );
      return;
    }

    const confirmed = window.confirm(
      `Reset the password for ${member.full_name}? The old password will stop working.`
    );

    if (!confirmed) return;

    setCreatingId(member.id);
    setError("");
    setSuccess("");
    setTemporaryPassword("");
    setCreatedEmail("");
    setResetPassword("");
    setResetMessage("");

    try {
      const { data: sessionData, error: sessionError } =
        await supabase.auth.getSession();

      if (sessionError) throw sessionError;

      const token = sessionData.session?.access_token;

      if (!token) {
        throw new Error(
          "Your login session has expired. Please log in again."
        );
      }

      const response = await fetch(
        "/api/admin/teachers/reset-password",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ staffId: member.id }),
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "Unable to reset teacher password."
        );
      }

      const password =
        result.temporaryPassword || result.temporary_password || "";

      if (!password) {
        throw new Error(
          "The password was reset, but the API did not return the temporary password. Check the teacher reset API response."
        );
      }

      setResetMessage(result.message || "");
      setResetPassword(password);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to reset teacher password."
      );
    } finally {
      setCreatingId("");
    }
  }

  // Withdraw an active teacher without deleting their records.
  async function handleWithdraw(member: Staff) {
    if (!member.is_active) {
      setError(`${member.full_name} is already withdrawn.`);
      return;
    }

    const confirmed = window.confirm(
      `Are you sure you want to withdraw ${member.full_name}?\n\n` +
        "Their teacher access will be disabled. Their timetable and historical academic records will be preserved.\n\n" +
        "This action does not permanently delete the teacher."
    );

    if (!confirmed) return;

    setWithdrawingId(member.id);
    setError("");
    setSuccess("");
    setTemporaryPassword("");
    setCreatedEmail("");
    setResetPassword("");
    setResetMessage("");

    try {
      const { data: sessionData, error: sessionError } =
        await supabase.auth.getSession();

      if (sessionError) throw sessionError;

      const token = sessionData.session?.access_token;

      if (!token) {
        throw new Error(
          "Your login session has expired. Please log in again."
        );
      }

      const response = await fetch(
        "/api/admin/teachers/withdraw",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ staffId: member.id }),
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "Unable to withdraw this teacher."
        );
      }

      setSuccess(
        result.message ||
          `${member.full_name} has been withdrawn successfully.`
      );

      await loadStaff();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to withdraw this teacher."
      );
    } finally {
      setWithdrawingId("");
    }
  }

  // Archive a withdrawn teacher without deleting historical records.
  async function handleArchive(member: Staff) {
    if (member.is_active) {
      setError("Withdraw the teacher before archiving.");
      return;
    }

    const confirmed = window.confirm(
      `Move ${member.full_name} to Archived Teachers?\n\nTheir historical timetable and academic records will be preserved. You can restore this teacher later.`
    );

    if (!confirmed) return;

    setArchivingId(member.id);
    setError("");
    setSuccess("");

    try {
      const { data, error: archiveError } = await supabase.rpc(
        "archive_institution_staff",
        { target_staff: member.id }
      );

      if (archiveError) throw archiveError;

      if (data !== true) {
        throw new Error("Unable to archive this teacher.");
      }

      setSuccess(
        `${member.full_name} has been moved to Archived Teachers.`
      );

      await loadStaff();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to archive this teacher."
      );
    } finally {
      setArchivingId("");
    }
  }

  // Load timetable options and open the selected teacher's timetable.
  async function openTeacherTimetable(member: Staff) {
    setSelectedTeacher(member);
    setShowTimetable(true);
    setTimetableError("");
    setTimetableSuccess("");
    setTimetableEntries([]);
    setAcademicYears([]);
    setClasses([]);
    setSections([]);
    setSubjects([]);
    setSelectedAcademicYear("");
    setForm(EMPTY_FORM);

    setTimetableSearch("");
    setTimetableSort("time");

    setTimetableLoading(true);

    try {
      const [
        { data: years, error: yearsError },
        { data: classData, error: classError },
        { data: sectionData, error: sectionError },
        { data: subjectData, error: subjectError },
      ] = await Promise.all([
        supabase
          .from("academic_years")
          .select("id, name, is_current")
          .eq("institution_id", member.institution_id)
          .order("start_date", { ascending: false }),

        supabase
          .from("classes")
          .select("id, name")
          .eq("institution_id", member.institution_id)
          .order("name"),

        supabase
          .from("sections")
          .select("id, class_id, name")
          .eq("institution_id", member.institution_id)
          .order("name"),

        supabase
          .from("subjects")
          .select("id, name")
          .eq("institution_id", member.institution_id)
          .order("name"),
      ]);

      if (yearsError) throw yearsError;
      if (classError) throw classError;
      if (sectionError) throw sectionError;
      if (subjectError) throw subjectError;

      const yearList = (years ?? []) as AcademicYear[];

      setAcademicYears(yearList);
      setClasses((classData ?? []) as ClassOption[]);
      setSections((sectionData ?? []) as SectionOption[]);
      setSubjects((subjectData ?? []) as SubjectOption[]);

      const currentYear =
        yearList.find((year) => year.is_current) || yearList[0];

      if (currentYear) {
        setSelectedAcademicYear(currentYear.id);
        setForm({
          ...EMPTY_FORM,
          academicYearId: currentYear.id,
        });

        await loadTeacherTimetable(member, currentYear.id);
      } else {
        setSelectedAcademicYear("");
        setTimetableEntries([]);
      }
    } catch (err) {
      setTimetableError(
        err instanceof Error
          ? err.message
          : "Unable to load timetable information."
      );
    } finally {
      setTimetableLoading(false);
    }
  }

  async function loadTeacherTimetable(
    member: Staff,
    academicYearId: string
  ) {
    const { data, error: timetableError } = await supabase
      .from("timetable_entries")
      .select(
        "id, academic_year_id, class_id, section_id, subject_id, teacher_id, day_of_week, start_time, end_time, room, room_no"
      )
      .eq("institution_id", member.institution_id)
      .eq("academic_year_id", academicYearId)
      .eq("teacher_id", member.id);

    if (timetableError) throw timetableError;

    const sortedEntries = ((data ?? []) as TimetableEntry[]).sort(
      (a, b) => {
        const dayA = getDayNumber(a.day_of_week);
        const dayB = getDayNumber(b.day_of_week);

        if (dayA !== dayB) return dayA - dayB;

        return a.start_time.localeCompare(b.start_time);
      }
    );

    setTimetableEntries(sortedEntries);
  }

  async function handleAcademicYearChange(yearId: string) {
    setSelectedAcademicYear(yearId);
    setForm({
      ...EMPTY_FORM,
      academicYearId: yearId,
    });
    setTimetableError("");
    setTimetableSuccess("");
    setTimetableSearch("");

    if (!selectedTeacher || !yearId) {
      setTimetableEntries([]);
      return;
    }

    setTimetableLoading(true);

    try {
      await loadTeacherTimetable(selectedTeacher, yearId);
    } catch (err) {
      setTimetableError(
        err instanceof Error
          ? err.message
          : "Unable to load timetable."
      );
    } finally {
      setTimetableLoading(false);
    }
  }

  function startEditing(entry: TimetableEntry) {
    setForm({
      id: entry.id,
      academicYearId: entry.academic_year_id,
      classId: entry.class_id,
      sectionId: entry.section_id || "",
      subjectId: entry.subject_id,
      dayOfWeek: getDayName(entry.day_of_week) || "Monday",
      startTime: entry.start_time.slice(0, 5),
      endTime: entry.end_time.slice(0, 5),
      room: String(entry.room_no ?? entry.room ?? ""),
    });

    setTimetableError("");
    setTimetableSuccess("");
  }

  function resetTimetableForm() {
    setForm({
      ...EMPTY_FORM,
      academicYearId: selectedAcademicYear,
    });
    setTimetableError("");
    setTimetableSuccess("");
  }

  async function saveTimetableEntry() {
    if (!selectedTeacher || !institutionId) return;

    setTimetableError("");
    setTimetableSuccess("");

    if (
      !form.academicYearId ||
      !form.classId ||
      !form.subjectId ||
      !form.dayOfWeek ||
      !form.startTime ||
      !form.endTime
    ) {
      setTimetableError("Please complete all required timetable fields.");
      return;
    }

    if (form.endTime <= form.startTime) {
      setTimetableError("End time must be later than start time.");
      return;
    }

    const selectedSection = sections.find(
      (section) => section.id === form.sectionId
    );

    if (
      form.sectionId &&
      (!selectedSection || selectedSection.class_id !== form.classId)
    ) {
      setTimetableError(
        "The selected section does not belong to the selected class."
      );
      return;
    }

    const selectedDayNumber = DAY_TO_NUMBER[form.dayOfWeek];

    if (!selectedDayNumber) {
      setTimetableError("Please select a valid day.");
      return;
    }

    setTimetableSaving(true);

    try {
      const { data: existingEntries, error: conflictQueryError } =
        await supabase
          .from("timetable_entries")
          .select(
            "id, class_id, section_id, teacher_id, start_time, end_time"
          )
          .eq("institution_id", selectedTeacher.institution_id)
          .eq("academic_year_id", form.academicYearId)
          .eq("day_of_week", selectedDayNumber);

      if (conflictQueryError) throw conflictQueryError;

      const otherEntries = (existingEntries ?? []).filter(
        (entry) => entry.id !== form.id
      );

      const overlappingEntries = otherEntries.filter((entry) =>
        timeOverlaps(
          form.startTime,
          form.endTime,
          entry.start_time.slice(0, 5),
          entry.end_time.slice(0, 5)
        )
      );

      const teacherConflict = overlappingEntries.some(
        (entry) => entry.teacher_id === selectedTeacher.id
      );

      if (teacherConflict) {
        throw new Error(
          "This teacher already has another timetable period during the selected time."
        );
      }

      const classConflict = overlappingEntries.some((entry) => {
        if (entry.class_id !== form.classId) return false;

        return (
          entry.section_id === null ||
          form.sectionId === "" ||
          entry.section_id === form.sectionId
        );
      });

      if (classConflict) {
        throw new Error(
          "This class or section already has another timetable period during the selected time."
        );
      }

      const payload = {
        institution_id: selectedTeacher.institution_id,
        academic_year_id: form.academicYearId,
        class_id: form.classId,
        section_id: form.sectionId || null,
        subject_id: form.subjectId,
        teacher_id: selectedTeacher.id,
        day_of_week: selectedDayNumber,
        start_time: form.startTime,
        end_time: form.endTime,
        room: form.room.trim() || null,
      };

      if (form.id) {
        const { error: updateError } = await supabase
          .from("timetable_entries")
          .update(payload)
          .eq("id", form.id)
          .eq("institution_id", selectedTeacher.institution_id);

        if (updateError) throw updateError;

        setTimetableSuccess("Timetable entry updated successfully.");
      } else {
        const { error: insertError } = await supabase
          .from("timetable_entries")
          .insert(payload);

        if (insertError) throw insertError;

        setTimetableSuccess("Timetable entry added successfully.");
      }

      await loadTeacherTimetable(
        selectedTeacher,
        form.academicYearId
      );

      setForm({
        ...EMPTY_FORM,
        academicYearId: form.academicYearId,
      });
    } catch (err) {
      setTimetableError(
        err instanceof Error
          ? err.message
          : "Unable to save timetable entry."
      );
    } finally {
      setTimetableSaving(false);
    }
  }

  async function deleteTimetableEntry(entry: TimetableEntry) {
    if (!selectedTeacher) return;

    const confirmed = window.confirm(
      "Are you sure you want to delete this timetable entry?"
    );

    if (!confirmed) return;

    setDeletingId(entry.id);
    setTimetableError("");
    setTimetableSuccess("");

    try {
      const { error: deleteError } = await supabase
        .from("timetable_entries")
        .delete()
        .eq("id", entry.id)
        .eq("institution_id", selectedTeacher.institution_id);

      if (deleteError) throw deleteError;

      await loadTeacherTimetable(
        selectedTeacher,
        selectedAcademicYear
      );

      if (form.id === entry.id) {
        resetTimetableForm();
      }

      setTimetableSuccess("Timetable entry deleted successfully.");
    } catch (err) {
      setTimetableError(
        err instanceof Error
          ? err.message
          : "Unable to delete timetable entry."
      );
    } finally {
      setDeletingId("");
    }
  }

  function closeTimetablePopup() {
    setShowTimetable(false);
    setSelectedTeacher(null);
    setTimetableEntries([]);
    setForm(EMPTY_FORM);
    setTimetableError("");
    setTimetableSuccess("");
    setTimetableSearch("");
    setTimetableSort("time");
  }

  const filteredStaff = staff.filter((member) => {
    const term = search.trim().toLowerCase();

    if (!term) return true;

    return [
      member.employee_code,
      member.full_name,
      member.designation,
      member.email ?? "",
      member.is_active ? "active" : "withdrawn",
    ].some((value) => value.toLowerCase().includes(term));
  });

  const linkedCount = staff.filter((member) => member.user_id).length;
  const unlinkedCount = staff.length - linkedCount;

  const filteredSections = sections.filter(
    (section) => section.class_id === form.classId
  );

  const className = (id: string) =>
    classes.find((item) => item.id === id)?.name || "Unknown Class";

  const sectionName = (id: string | null) =>
    id
      ? sections.find((item) => item.id === id)?.name || "Unknown Section"
      : "All Sections";

  const subjectName = (id: string) =>
    subjects.find((item) => item.id === id)?.name || "Unknown Subject";

  const visibleTimetableEntries = timetableEntries.filter((entry) => {
    const term = timetableSearch.trim().toLowerCase();

    if (!term) return true;

    const room = String(entry.room_no ?? entry.room ?? "");
    const searchableValues = [
      subjectName(entry.subject_id),
      className(entry.class_id),
      sectionName(entry.section_id),
      room,
      getDayName(entry.day_of_week),
      entry.start_time,
      entry.end_time,
      formatTime(entry.start_time),
      formatTime(entry.end_time),
    ];

    return searchableValues.some((value) =>
      value.toLowerCase().includes(term)
    );
  });

  function sortTimetableCellEntries(entries: TimetableEntry[]) {
    return [...entries].sort((a, b) => {
      switch (timetableSort) {
        case "subject":
          return subjectName(a.subject_id).localeCompare(
            subjectName(b.subject_id)
          );

        case "class":
          return className(a.class_id).localeCompare(
            className(b.class_id)
          );

        case "section":
          return sectionName(a.section_id).localeCompare(
            sectionName(b.section_id)
          );

        case "room":
          return String(a.room_no ?? a.room ?? "").localeCompare(
            String(b.room_no ?? b.room ?? ""),
            undefined,
            { numeric: true, sensitivity: "base" }
          );

        case "time":
        default:
          return a.start_time.localeCompare(b.start_time);
      }
    });
  }

  const timetableSlots = Array.from(
    new Map(
      visibleTimetableEntries.map((entry) => [
        `${entry.start_time.slice(0, 5)}-${entry.end_time.slice(0, 5)}`,
        {
          startTime: entry.start_time.slice(0, 5),
          endTime: entry.end_time.slice(0, 5),
        },
      ])
    ).values()
  ).sort((a, b) => {
    const startComparison = a.startTime.localeCompare(b.startTime);

    if (startComparison !== 0) return startComparison;

    return a.endTime.localeCompare(b.endTime);
  });

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-gray-50">
        <p className="text-gray-600">
          Loading Teacher Account Management...
        </p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-gray-50">
      {/* Top Header */}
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

      <div className="mx-auto max-w-7xl px-5 py-8">
        {/* Back Button and Page Heading */}
        <div className="mb-8">
          <button
            type="button"
            onClick={() => router.push("/admin")}
            className="mb-5 inline-flex items-center text-base font-medium text-blue-600 hover:text-blue-800"
          >
            ← Back to Dashboard
          </button>

          <h1 className="text-2xl font-bold text-gray-900">
            Teacher Account Management
          </h1>

          <p className="mt-1 text-sm text-gray-500">
            Create and manage login account links for your staff members.
          </p>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {success && !temporaryPassword && !resetPassword && (
          <div className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">
            {success}
          </div>
        )}

        {/* CREATE ACCOUNT PASSWORD POPUP */}
        {temporaryPassword && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="teacher-created-title"
              className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
            >
              <div className="text-center">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-green-100 text-3xl font-bold text-green-600">
                  ✓
                </div>

                <h2
                  id="teacher-created-title"
                  className="mt-4 text-xl font-bold text-gray-900"
                >
                  Teacher Account Created!
                </h2>

                <p className="mt-2 text-sm text-gray-600">
                  Login email
                </p>

                <p className="mt-1 break-all font-semibold text-gray-900">
                  {createdEmail}
                </p>

                <p className="mt-5 text-sm font-medium text-gray-600">
                  Temporary Password
                </p>

                <div className="mt-2 rounded-xl border-2 border-dashed border-blue-300 bg-blue-50 px-4 py-4">
                  <p className="break-all text-2xl font-bold tracking-widest text-blue-800">
                    {temporaryPassword}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(
                        temporaryPassword
                      );
                      setSuccess("Temporary password copied.");
                    } catch {
                      setError(
                        "Unable to copy password. Please copy it manually."
                      );
                    }
                  }}
                  className="mt-4 w-full rounded-lg bg-blue-600 px-4 py-3 font-semibold text-white hover:bg-blue-700"
                >
                  Copy Password
                </button>

                <p className="mt-3 text-xs text-gray-500">
                  Share this temporary password securely with the teacher.
                  The teacher must change it at the next login.
                </p>

                <button
                  type="button"
                  onClick={() => {
                    setTemporaryPassword("");
                    setCreatedEmail("");
                    setSuccess("");
                    setError("");
                  }}
                  className="mt-5 w-full rounded-lg border border-gray-300 bg-white px-4 py-3 font-semibold text-gray-700 hover:bg-gray-100"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        )}

        {/* RESET PASSWORD POPUP */}
        {resetPassword && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="teacher-reset-title"
              className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
            >
              <div className="text-center">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-orange-100 text-3xl font-bold text-orange-600">
                  ✓
                </div>

                <h2
                  id="teacher-reset-title"
                  className="mt-4 text-xl font-bold text-gray-900"
                >
                  Password Reset Successful!
                </h2>

                <p className="mt-2 text-sm text-gray-600">
                  {resetMessage}
                </p>

                <p className="mt-5 text-sm font-medium text-gray-600">
                  New Temporary Password
                </p>

                <div className="mt-2 rounded-xl border-2 border-dashed border-orange-300 bg-orange-50 px-4 py-4">
                  <p className="break-all text-2xl font-bold tracking-widest text-orange-800">
                    {resetPassword}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(resetPassword);
                      setSuccess("Temporary password copied.");
                    } catch {
                      setError(
                        "Unable to copy password. Please copy it manually."
                      );
                    }
                  }}
                  className="mt-4 w-full rounded-lg bg-orange-600 px-4 py-3 font-semibold text-white hover:bg-orange-700"
                >
                  Copy Password
                </button>

                <p className="mt-3 text-xs text-gray-500">
                  Share this temporary password securely with the teacher.
                  The teacher must change it at the next login.
                </p>

                <button
                  type="button"
                  onClick={() => {
                    setResetPassword("");
                    setResetMessage("");
                    setSuccess("");
                    setError("");
                  }}
                  className="mt-5 w-full rounded-lg border border-gray-300 bg-white px-4 py-3 font-semibold text-gray-700 hover:bg-gray-100"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Summary Cards */}
        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border bg-white p-5 shadow-sm">
            <p className="text-sm text-gray-500">Total Staff</p>
            <p className="mt-2 text-3xl font-bold text-gray-900">
              {staff.length}
            </p>
          </div>

          <div className="rounded-xl border bg-white p-5 shadow-sm">
            <p className="text-sm text-gray-500">Accounts Linked</p>
            <p className="mt-2 text-3xl font-bold text-green-600">
              {linkedCount}
            </p>
          </div>

          <div className="rounded-xl border bg-white p-5 shadow-sm">
            <p className="text-sm text-gray-500">Accounts Not Linked</p>
            <p className="mt-2 text-3xl font-bold text-orange-600">
              {unlinkedCount}
            </p>
          </div>
        </div>

        {/* Staff Records */}
        <div className="rounded-xl border bg-white p-5 shadow-sm">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-lg font-semibold text-gray-900">
                Staff Login Accounts
              </h2>

              <button
                type="button"
                onClick={() => router.push("/admin/teachers/archived")}
                className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100"
              >
                Archived Teachers
              </button>
            </div>

            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search staff..."
              className="w-full rounded-lg border px-4 py-2 text-sm outline-none focus:border-blue-500 sm:w-72"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[1200px] text-left text-sm">
              <thead className="bg-gray-50 text-gray-600">
                <tr>
                  <th className="px-4 py-3">Employee Code</th>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Designation</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Staff Status</th>
                  <th className="px-4 py-3">Account Status</th>
                  <th className="px-4 py-3">Account Action</th>
                  <th className="px-4 py-3">Timetable</th>
                </tr>
              </thead>

              <tbody className="divide-y">
                {filteredStaff.map((member) => (
                  <tr key={member.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-medium text-gray-900">
                      {member.employee_code}
                    </td>

                    <td className="px-4 py-3">
                      {member.full_name}
                    </td>

                    <td className="px-4 py-3">
                      {member.designation}
                    </td>

                    <td className="px-4 py-3">
                      {member.email || "Email required"}
                    </td>

                    <td className="px-4 py-3">
                      {member.is_active ? (
                        <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-700">
                          Active
                        </span>
                      ) : (
                        <span className="rounded-full bg-red-100 px-3 py-1 text-xs font-semibold text-red-700">
                          Withdrawn
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      {member.user_id ? (
                        <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-700">
                          Linked
                        </span>
                      ) : (
                        <span className="rounded-full bg-orange-100 px-3 py-1 text-xs font-semibold text-orange-700">
                          Not Linked
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      <div className="flex flex-col items-start gap-2">
                        {member.user_id ? (
                          <>
                            <span className="text-sm text-gray-500">
                              Account linked
                            </span>

                            <button
                              disabled={
                                creatingId === member.id ||
                                withdrawingId === member.id ||
                                archivingId === member.id ||
                                !member.is_active
                              }
                              onClick={() =>
                                handleResetPassword(member)
                              }
                              className="rounded-lg bg-orange-600 px-3 py-2 text-xs font-semibold text-white hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              {creatingId === member.id
                                ? "Processing..."
                                : "Reset Password"}
                            </button>
                          </>
                        ) : (
                          <button
                            disabled={
                              creatingId === member.id ||
                              withdrawingId === member.id ||
                              archivingId === member.id ||
                              !member.email ||
                              !member.is_active
                            }
                            onClick={() => createAccount(member)}
                            className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            {creatingId === member.id
                              ? "Creating..."
                              : "Create Account"}
                          </button>
                        )}

                        {member.is_active ? (
                          <button
                            type="button"
                            disabled={
                              withdrawingId === member.id ||
                              creatingId === member.id ||
                              archivingId === member.id
                            }
                            onClick={() => handleWithdraw(member)}
                            className="rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            {withdrawingId === member.id
                              ? "Withdrawing..."
                              : "Withdraw"}
                          </button>
                        ) : (
                          <>
                            <span className="text-xs font-semibold text-red-600">
                              Teacher Withdrawn
                            </span>

                            <button
                              type="button"
                              disabled={
                                archivingId === member.id ||
                                withdrawingId === member.id ||
                                creatingId === member.id
                              }
                              onClick={() => handleArchive(member)}
                              className="rounded-lg bg-gray-700 px-3 py-2 text-xs font-semibold text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              {archivingId === member.id
                                ? "Archiving..."
                                : "Archive"}
                            </button>
                          </>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-3">
                      <button
                        onClick={() => openTeacherTimetable(member)}
                        className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                      >
                        View / Edit Timetable
                      </button>
                    </td>
                  </tr>
                ))}

                {filteredStaff.length === 0 && (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-4 py-10 text-center text-gray-500"
                    >
                      No matching staff records found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Teacher Timetable Popup */}
      {showTimetable && selectedTeacher && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-3 sm:p-6">
          <div className="my-4 w-full max-w-6xl rounded-2xl bg-white shadow-2xl">
            <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-t-2xl border-b bg-white px-5 py-4">
              <div>
                <h2 className="text-xl font-bold text-gray-900">
                  Teacher Timetable
                </h2>
                <p className="mt-1 text-sm text-gray-500">
                  {selectedTeacher.full_name} ·{" "}
                  {selectedTeacher.employee_code}
                </p>
              </div>

              <button
                onClick={closeTimetablePopup}
                className="rounded-lg border px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100"
              >
                Close
              </button>
            </div>

            <div className="space-y-6 p-5">
              {timetableError && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                  {timetableError}
                </div>
              )}

              {timetableSuccess && (
                <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">
                  {timetableSuccess}
                </div>
              )}

              {timetableLoading ? (
                <div className="py-12 text-center text-gray-500">
                  Loading timetable...
                </div>
              ) : (
                <>
                  {/* Academic Year */}
                  <div className="max-w-sm">
                    <label className="mb-2 block text-sm font-medium text-gray-700">
                      Academic Year
                    </label>

                    <select
                      value={selectedAcademicYear}
                      onChange={(event) =>
                        handleAcademicYearChange(event.target.value)
                      }
                      className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                    >
                      <option value="">Select academic year</option>
                      {academicYears.map((year) => (
                        <option key={year.id} value={year.id}>
                          {year.name}
                          {year.is_current ? " (Current)" : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  {!selectedAcademicYear ? (
                    <div className="rounded-lg border border-dashed p-8 text-center text-sm text-gray-500">
                      No academic year is available for this institution.
                    </div>
                  ) : (
                    <>
                      {/* Add / Edit Form */}
                      <section className="rounded-xl border bg-gray-50 p-5">
                        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                          <h3 className="font-semibold text-gray-900">
                            {form.id
                              ? "Edit Timetable Entry"
                              : "Add Timetable Entry"}
                          </h3>

                          {form.id && (
                            <button
                              onClick={resetTimetableForm}
                              className="text-sm font-semibold text-gray-600 underline"
                            >
                              Cancel Edit
                            </button>
                          )}
                        </div>

                        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                          <div>
                            <label className="mb-1.5 block text-sm font-medium text-gray-700">
                              Class *
                            </label>
                            <select
                              value={form.classId}
                              onChange={(event) =>
                                setForm((current) => ({
                                  ...current,
                                  classId: event.target.value,
                                  sectionId: "",
                                }))
                              }
                              className="w-full rounded-lg border bg-white px-3 py-2.5 text-sm"
                            >
                              <option value="">Select class</option>
                              {classes.map((item) => (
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
                              value={form.sectionId}
                              onChange={(event) =>
                                setForm((current) => ({
                                  ...current,
                                  sectionId: event.target.value,
                                }))
                              }
                              disabled={!form.classId}
                              className="w-full rounded-lg border bg-white px-3 py-2.5 text-sm disabled:bg-gray-100"
                            >
                              <option value="">All Sections</option>
                              {filteredSections.map((item) => (
                                <option key={item.id} value={item.id}>
                                  {item.name}
                                </option>
                              ))}
                            </select>
                            <p className="mt-1 text-xs text-gray-500">
                              Leave blank if the period applies to all sections.
                            </p>
                          </div>

                          <div>
                            <label className="mb-1.5 block text-sm font-medium text-gray-700">
                              Subject *
                            </label>
                            <select
                              value={form.subjectId}
                              onChange={(event) =>
                                setForm((current) => ({
                                  ...current,
                                  subjectId: event.target.value,
                                }))
                              }
                              className="w-full rounded-lg border bg-white px-3 py-2.5 text-sm"
                            >
                              <option value="">Select subject</option>
                              {subjects.map((item) => (
                                <option key={item.id} value={item.id}>
                                  {item.name}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="mb-1.5 block text-sm font-medium text-gray-700">
                              Day *
                            </label>
                            <select
                              value={form.dayOfWeek}
                              onChange={(event) =>
                                setForm((current) => ({
                                  ...current,
                                  dayOfWeek: event.target.value,
                                }))
                              }
                              className="w-full rounded-lg border bg-white px-3 py-2.5 text-sm"
                            >
                              {DAYS.map((day) => (
                                <option key={day} value={day}>
                                  {day}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="mb-1.5 block text-sm font-medium text-gray-700">
                              Start Time *
                            </label>
                            <input
                              type="time"
                              value={form.startTime}
                              onChange={(event) =>
                                setForm((current) => ({
                                  ...current,
                                  startTime: event.target.value,
                                }))
                              }
                              className="w-full rounded-lg border bg-white px-3 py-2.5 text-sm"
                            />
                          </div>

                          <div>
                            <label className="mb-1.5 block text-sm font-medium text-gray-700">
                              End Time *
                            </label>
                            <input
                              type="time"
                              value={form.endTime}
                              onChange={(event) =>
                                setForm((current) => ({
                                  ...current,
                                  endTime: event.target.value,
                                }))
                              }
                              className="w-full rounded-lg border bg-white px-3 py-2.5 text-sm"
                            />
                          </div>

                          <div>
                            <label className="mb-1.5 block text-sm font-medium text-gray-700">
                              Room Number
                            </label>
                            <input
                              type="text"
                              value={form.room}
                              onChange={(event) =>
                                setForm((current) => ({
                                  ...current,
                                  room: event.target.value,
                                }))
                              }
                              placeholder="e.g. 301"
                              className="w-full rounded-lg border bg-white px-3 py-2.5 text-sm"
                            />
                          </div>
                        </div>

                        <div className="mt-5 flex flex-wrap gap-3">
                          <button
                            onClick={saveTimetableEntry}
                            disabled={timetableSaving}
                            className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                          >
                            {timetableSaving
                              ? "Saving..."
                              : form.id
                                ? "Update Timetable"
                                : "Add to Timetable"}
                          </button>

                          {form.id && (
                            <button
                              onClick={resetTimetableForm}
                              disabled={timetableSaving}
                              className="rounded-lg border px-5 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-100"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      </section>

                      {/* Existing Timetable - Search, Sort and Weekly Grid */}
                      <section>
                        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <h3 className="font-semibold text-gray-900">
                              Existing Timetable
                            </h3>
                            <p className="mt-1 text-xs text-gray-500">
                              Weekly timetable for {selectedTeacher.full_name}
                            </p>
                          </div>

                          <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
                            {visibleTimetableEntries.length} of{" "}
                            {timetableEntries.length} period(s)
                          </span>
                        </div>

                        {/* Search and Sort Controls */}
                        <div className="mb-5 grid gap-3 rounded-xl border bg-gray-50 p-4 sm:grid-cols-2">
                          <div>
                            <label className="mb-1.5 block text-sm font-medium text-gray-700">
                              Search Timetable
                            </label>

                            <div className="relative">
                              <input
                                type="search"
                                value={timetableSearch}
                                onChange={(event) =>
                                  setTimetableSearch(event.target.value)
                                }
                                placeholder="Search subject, class, section, room, day..."
                                className="w-full rounded-lg border bg-white px-4 py-2.5 text-sm outline-none focus:border-blue-500"
                              />

                              {timetableSearch && (
                                <button
                                  type="button"
                                  onClick={() => setTimetableSearch("")}
                                  className="absolute right-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-gray-500 hover:text-gray-800"
                                  aria-label="Clear timetable search"
                                >
                                  ✕
                                </button>
                              )}
                            </div>

                            <p className="mt-1 text-xs text-gray-500">
                              Search by subject, class, section, room, day or time.
                            </p>
                          </div>

                          <div>
                            <label className="mb-1.5 block text-sm font-medium text-gray-700">
                              Sort Timetable Entries By
                            </label>

                            <select
                              value={timetableSort}
                              onChange={(event) =>
                                setTimetableSort(
                                  event.target.value as TimetableSortOption
                                )
                              }
                              className="w-full rounded-lg border bg-white px-4 py-2.5 text-sm outline-none focus:border-blue-500"
                            >
                              <option value="time">Start Time</option>
                              <option value="subject">Subject Name</option>
                              <option value="class">Class Name</option>
                              <option value="section">Section Name</option>
                              <option value="room">Room Number</option>
                            </select>

                            <p className="mt-1 text-xs text-gray-500">
                              Sorts entries within each day and time slot.
                            </p>
                          </div>
                        </div>

                        {timetableEntries.length === 0 ? (
                          <div className="rounded-lg border border-dashed p-8 text-center">
                            <p className="text-2xl">🗓️</p>
                            <p className="mt-2 font-medium text-gray-800">
                              No timetable entries found
                            </p>
                            <p className="mt-1 text-sm text-gray-500">
                              Add the teacher's first timetable period using the form above.
                            </p>
                          </div>
                        ) : visibleTimetableEntries.length === 0 ? (
                          <div className="rounded-lg border border-dashed p-8 text-center">
                            <p className="text-2xl">🔎</p>
                            <p className="mt-2 font-medium text-gray-800">
                              No matching timetable entries
                            </p>
                            <p className="mt-1 text-sm text-gray-500">
                              Try another search term or clear the search.
                            </p>

                            <button
                              type="button"
                              onClick={() => setTimetableSearch("")}
                              className="mt-4 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100"
                            >
                              Clear Search
                            </button>
                          </div>
                        ) : (
                          <div className="overflow-x-auto rounded-xl border">
                            <table className="w-full min-w-[1250px] border-collapse text-left text-sm">
                              <thead>
                                <tr className="bg-gray-100">
                                  <th className="sticky left-0 z-20 min-w-[135px] border-b border-r bg-gray-100 px-3 py-4 text-gray-700">
                                    Time
                                  </th>

                                  {DAYS.map((day) => (
                                    <th
                                      key={day}
                                      className="min-w-[155px] border-b border-r px-3 py-4 text-center font-semibold text-gray-800"
                                    >
                                      {day}
                                    </th>
                                  ))}
                                </tr>
                              </thead>

                              <tbody className="divide-y">
                                {timetableSlots.map((slot) => (
                                  <tr
                                    key={`${slot.startTime}-${slot.endTime}`}
                                    className="align-top hover:bg-gray-50"
                                  >
                                    <td className="sticky left-0 z-10 whitespace-nowrap border-r bg-gray-50 px-3 py-4 align-top font-semibold text-gray-800">
                                      {formatTime(slot.startTime)}
                                      <span className="mt-1 block text-xs font-normal text-gray-500">
                                        to {formatTime(slot.endTime)}
                                      </span>
                                    </td>

                                    {DAYS.map((day) => {
                                      const entries =
                                        visibleTimetableEntries.filter(
                                          (entry) =>
                                            getDayNumber(entry.day_of_week) ===
                                              DAY_TO_NUMBER[day] &&
                                            entry.start_time.slice(0, 5) ===
                                              slot.startTime &&
                                            entry.end_time.slice(0, 5) ===
                                              slot.endTime
                                        );

                                      const sortedCellEntries =
                                        sortTimetableCellEntries(entries);

                                      return (
                                        <td
                                          key={`${day}-${slot.startTime}-${slot.endTime}`}
                                          className="min-w-[155px] border-r p-2 align-top"
                                        >
                                          {sortedCellEntries.length === 0 ? (
                                            <div className="flex min-h-[105px] items-center justify-center text-gray-300">
                                              —
                                            </div>
                                          ) : (
                                            <div className="space-y-2">
                                              {sortedCellEntries.map((entry) => (
                                                <div
                                                  key={entry.id}
                                                  className="rounded-lg border border-blue-200 bg-blue-50 p-3"
                                                >
                                                  <p className="font-semibold text-blue-900">
                                                    {subjectName(entry.subject_id)}
                                                  </p>

                                                  <div className="mt-2 space-y-1 text-xs text-gray-700">
                                                    <p>
                                                      <span className="font-semibold">
                                                        Class:
                                                      </span>{" "}
                                                      {className(entry.class_id)}
                                                    </p>

                                                    <p>
                                                      <span className="font-semibold">
                                                        Section:
                                                      </span>{" "}
                                                      {sectionName(entry.section_id)}
                                                    </p>

                                                    <p>
                                                      <span className="font-semibold">
                                                        Room:
                                                      </span>{" "}
                                                      {String(
                                                        entry.room_no ??
                                                          entry.room ??
                                                          "Not assigned"
                                                      )}
                                                    </p>
                                                  </div>

                                                  <div className="mt-3 flex flex-wrap gap-2">
                                                    <button
                                                      onClick={() =>
                                                        startEditing(entry)
                                                      }
                                                      className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                                                    >
                                                      Edit
                                                    </button>

                                                    <button
                                                      onClick={() =>
                                                        deleteTimetableEntry(entry)
                                                      }
                                                      disabled={
                                                        deletingId === entry.id
                                                      }
                                                      className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                                                    >
                                                      {deletingId === entry.id
                                                        ? "Deleting..."
                                                        : "Delete"}
                                                    </button>
                                                  </div>
                                                </div>
                                              ))}
                                            </div>
                                          )}
                                        </td>
                                      );
                                    })}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}

                        {visibleTimetableEntries.length > 0 && (
                          <p className="mt-2 text-xs text-gray-500">
                            Scroll horizontally to view all days. Search filters
                            the displayed periods. Sorting changes the order of
                            entries within each timetable cell.
                          </p>
                        )}
                      </section>
                    </>
                  )}
                </>
              )}
            </div>

            <div className="flex justify-end border-t bg-gray-50 px-5 py-4">
              <button
                onClick={closeTimetablePopup}
                className="rounded-lg border bg-white px-5 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-100"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
