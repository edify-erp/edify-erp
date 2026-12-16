
"use client";

import Image from "next/image";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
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

type Section = {
  id: string;
  class_id: string;
  name: string;
};

type Subject = {
  id: string;
  name: string;
  code: string | null;
};

type Teacher = {
  id: string;
  full_name: string;
  employee_code: string;
};

type TimetableEntry = {
  id: string;
  academic_year_id: string;
  class_id: string;
  section_id: string | null;
  subject_id: string;
  teacher_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  room: string | null;
};

type Period = {
  start_time: string;
  end_time: string;
};

type SuggestedSlot = {
  day: number;
  period: Period;
};

type ClassFreeSlot = {
  classId: string;
  sectionId: string | null;
  day: number;
  period: Period;
  availableTeachers: number;
};

type ViewType = "class" | "teacher" | "free";

const days = [
  { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" },
  { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" },
  { value: 7, label: "Sunday" },
];

const emptyForm = {
  academic_year_id: "",
  class_id: "",
  section_id: "",
  subject_id: "",
  teacher_id: "",
  day_of_week: "1",
  start_time: "09:00",
  end_time: "09:45",
  room: "",
};

function timeLabel(value: string) {
  return value?.slice(0, 5) || "";
}

function formatTimeRange(period: Period) {
  return `${timeLabel(period.start_time)} – ${timeLabel(period.end_time)}`;
}

function overlaps(
  startA: string,
  endA: string,
  startB: string,
  endB: string
) {
  return (
    timeLabel(startA) < timeLabel(endB) &&
    timeLabel(endA) > timeLabel(startB)
  );
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;

  if (error && typeof error === "object") {
    const item = error as {
      message?: string;
      details?: string;
      hint?: string;
      code?: string;
    };

    return [
      item.message || "An unexpected error occurred.",
      item.details,
      item.hint,
      item.code ? `Error code: ${item.code}` : "",
    ]
      .filter(Boolean)
      .join(" ");
  }

  return String(error || "An unexpected error occurred.");
}

export default function TimetableManagementPage() {
  const router = useRouter();

  const [institutionId, setInstitutionId] = useState("");
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [entries, setEntries] = useState<TimetableEntry[]>([]);

  const [selectedYear, setSelectedYear] = useState("");
  const [activeView, setActiveView] = useState<ViewType>("class");
  const [selectedClass, setSelectedClass] = useState("");
  const [selectedSection, setSelectedSection] = useState("");
  const [selectedTeacher, setSelectedTeacher] = useState("");

  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<TimetableEntry | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [freeClassFilter, setFreeClassFilter] = useState("");
  const [freeSectionFilter, setFreeSectionFilter] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [modalError, setModalError] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [conflictMessage, setConflictMessage] = useState("");
  const [suggestedSlots, setSuggestedSlots] = useState<SuggestedSlot[]>([]);
  const [suggestionType, setSuggestionType] = useState<
    "teacher" | "class" | ""
  >("");

  const selectedClassSections = useMemo(
    () => sections.filter((section) => section.class_id === form.class_id),
    [sections, form.class_id]
  );

  const classViewSections = useMemo(
    () => sections.filter((section) => section.class_id === selectedClass),
    [sections, selectedClass]
  );

  // Periods are inferred from the time ranges already used in this timetable.
  // A separate period configuration table is not currently being used.
  const periods = useMemo<Period[]>(() => {
    const unique = new Map<string, Period>();

    entries.forEach((entry) => {
      const start = timeLabel(entry.start_time);
      const end = timeLabel(entry.end_time);
      const key = `${start}-${end}`;

      unique.set(key, {
        start_time: start,
        end_time: end,
      });
    });

    return Array.from(unique.values()).sort((a, b) =>
      a.start_time.localeCompare(b.start_time)
    );
  }, [entries]);

  // Search affects only the All Timetable Entries list.
  // It does not hide allocations from the timetable grids.
  const matchingEntries = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    if (!query) return entries;

    return entries.filter((entry) => {
      const text = [
        days.find((day) => day.value === entry.day_of_week)?.label || "",
        entry.start_time,
        entry.end_time,
        classes.find((item) => item.id === entry.class_id)?.name || "",
        sections.find((item) => item.id === entry.section_id)?.name || "",
        subjects.find((item) => item.id === entry.subject_id)?.name || "",
        teachers.find((item) => item.id === entry.teacher_id)?.full_name || "",
        entry.room || "",
      ]
        .join(" ")
        .toLowerCase();

      return text.includes(query);
    });
  }, [entries, searchQuery, classes, sections, subjects, teachers]);

  useEffect(() => {
    async function initialize() {
      setLoading(true);
      setError("");

      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError) throw authError;

        if (!user) {
          router.replace("/login");
          return;
        }

        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("must_change_password")
          .eq("id", user.id)
          .maybeSingle();

        if (profileError) throw profileError;
        if (!profile) throw new Error("Administrator profile not found.");

        if (profile.must_change_password) {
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
            "Exactly one administrator institution membership is required."
          );
        }

        const institution = memberships[0].institution_id;
        setInstitutionId(institution);

        const [
          yearsResult,
          classesResult,
          sectionsResult,
          subjectsResult,
          teachersResult,
        ] = await Promise.all([
          supabase
            .from("academic_years")
            .select("id, name, is_current")
            .eq("institution_id", institution)
            .order("start_date", { ascending: false }),

          supabase
            .from("classes")
            .select("id, name")
            .eq("institution_id", institution)
            .order("name"),

          supabase
            .from("sections")
            .select("id, class_id, name")
            .eq("institution_id", institution)
            .order("name"),

          supabase
            .from("subjects")
            .select("id, name, code")
            .eq("institution_id", institution)
            .order("name"),

          supabase
            .from("staff")
            .select("id, full_name, employee_code")
            .eq("institution_id", institution)
            .eq("is_active", true)
            .order("full_name"),
        ]);

        if (yearsResult.error) throw yearsResult.error;
        if (classesResult.error) throw classesResult.error;
        if (sectionsResult.error) throw sectionsResult.error;
        if (subjectsResult.error) throw subjectsResult.error;
        if (teachersResult.error) throw teachersResult.error;

        const years = (yearsResult.data || []) as AcademicYear[];
        const loadedClasses = (classesResult.data || []) as ClassItem[];
        const loadedSections = (sectionsResult.data || []) as Section[];
        const loadedSubjects = (subjectsResult.data || []) as Subject[];
        const loadedTeachers = (teachersResult.data || []) as Teacher[];

        setAcademicYears(years);
        setClasses(loadedClasses);
        setSections(loadedSections);
        setSubjects(loadedSubjects);
        setTeachers(loadedTeachers);

        setSelectedClass(loadedClasses[0]?.id || "");
        setSelectedTeacher(loadedTeachers[0]?.id || "");

        const currentYear = years.find((year) => year.is_current);
        const defaultYear = currentYear?.id || years[0]?.id || "";

        setSelectedYear(defaultYear);
        setForm((previous) => ({
          ...previous,
          academic_year_id: defaultYear,
        }));
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setLoading(false);
      }
    }

    initialize();
  }, [router]);

  const loadEntries = useCallback(async () => {
    if (!institutionId || !selectedYear) {
      setEntries([]);
      return;
    }

    const { data, error: entriesError } = await supabase
      .from("timetable_entries")
      .select(
        "id, academic_year_id, class_id, section_id, subject_id, teacher_id, day_of_week, start_time, end_time, room"
      )
      .eq("institution_id", institutionId)
      .eq("academic_year_id", selectedYear)
      .order("day_of_week")
      .order("start_time");

    if (entriesError) throw entriesError;

    setEntries((data || []) as TimetableEntry[]);
  }, [institutionId, selectedYear]);

  useEffect(() => {
    if (!institutionId || !selectedYear) return;

    loadEntries().catch((err) => {
      setError("Unable to load timetable: " + getErrorMessage(err));
    });
  }, [institutionId, selectedYear, loadEntries]);

  function getClassName(id: string) {
    return classes.find((item) => item.id === id)?.name || "Unknown class";
  }

  function getSectionName(id: string | null) {
    if (!id) return "All sections";
    return sections.find((item) => item.id === id)?.name || "Unknown section";
  }

  function getSubjectName(id: string) {
    return subjects.find((item) => item.id === id)?.name || "Unknown subject";
  }

  function getTeacherName(id: string) {
    return (
      teachers.find((item) => item.id === id)?.full_name || "Unknown teacher"
    );
  }

  function getDayName(day: number) {
    return days.find((item) => item.value === day)?.label || "Unknown day";
  }

  function getEntriesForClassSlot(day: number, period: Period) {
    return entries.filter(
      (entry) =>
        entry.class_id === selectedClass &&
        entry.day_of_week === day &&
        timeLabel(entry.start_time) === timeLabel(period.start_time) &&
        timeLabel(entry.end_time) === timeLabel(period.end_time) &&
        (selectedSection ? entry.section_id === selectedSection : true)
    );
  }

  function getTeacherSlot(day: number, period: Period) {
    return entries.find(
      (entry) =>
        entry.teacher_id === selectedTeacher &&
        entry.day_of_week === day &&
        overlaps(
          entry.start_time,
          entry.end_time,
          period.start_time,
          period.end_time
        )
    );
  }

  function isTeacherFree(
    teacherId: string,
    day: number,
    period: Period,
    excludedEntryId: string | null = null
  ) {
    return !entries.some(
      (entry) =>
        entry.id !== excludedEntryId &&
        entry.teacher_id === teacherId &&
        entry.day_of_week === day &&
        overlaps(
          entry.start_time,
          entry.end_time,
          period.start_time,
          period.end_time
        )
    );
  }

  function isClassFree(
    classId: string,
    sectionId: string | null,
    day: number,
    period: Period,
    excludedEntryId: string | null = null
  ) {
    return !entries.some((entry) => {
      if (
        entry.id === excludedEntryId ||
        entry.class_id !== classId ||
        entry.day_of_week !== day
      ) {
        return false;
      }

      // An entry without a section applies to all sections.
      const sameSection =
        !entry.section_id ||
        !sectionId ||
        entry.section_id === sectionId;

      return (
        sameSection &&
        overlaps(
          entry.start_time,
          entry.end_time,
          period.start_time,
          period.end_time
        )
      );
    });
  }

  function getAvailableTeachers(
    day: number,
    period: Period,
    excludedEntryId: string | null = null
  ) {
    return teachers.filter((teacher) =>
      isTeacherFree(teacher.id, day, period, excludedEntryId)
    );
  }

  const classOverview = useMemo(() => {
    return classes.map((classItem) => {
      const classSections = sections.filter(
        (section) => section.class_id === classItem.id
      );

      const classEntries = entries.filter(
        (entry) => entry.class_id === classItem.id
      );

      const occupiedSections = new Set(
        classEntries.map((entry) => entry.section_id || "all")
      );

      return {
        ...classItem,
        sections: classSections,
        entryCount: classEntries.length,
        sectionCount: classSections.length,
        occupiedSections: occupiedSections.size,
      };
    });
  }, [classes, sections, entries]);

  const classFreeSlots = useMemo<ClassFreeSlot[]>(() => {
    const result: ClassFreeSlot[] = [];

    if (periods.length === 0) return result;

    classes.forEach((classItem) => {
      const classSections = sections.filter(
        (section) => section.class_id === classItem.id
      );

      const sectionTargets: (string | null)[] =
        classSections.length > 0
          ? classSections.map((section) => section.id)
          : [null];

      sectionTargets.forEach((sectionId) => {
        days.forEach((day) => {
          periods.forEach((period) => {
            const classIsFree = isClassFree(
              classItem.id,
              sectionId,
              day.value,
              period
            );

            if (!classIsFree) return;

            const availableTeachers = teachers.filter((teacher) =>
              isTeacherFree(teacher.id, day.value, period)
            ).length;

            result.push({
              classId: classItem.id,
              sectionId,
              day: day.value,
              period,
              availableTeachers,
            });
          });
        });
      });
    });

    return result;
  }, [classes, sections, periods, entries, teachers]);

  const filteredClassFreeSlots = useMemo(() => {
    return classFreeSlots.filter((slot) => {
      if (freeClassFilter && slot.classId !== freeClassFilter) return false;
      if (freeSectionFilter && slot.sectionId !== freeSectionFilter) {
        return false;
      }
      return true;
    });
  }, [classFreeSlots, freeClassFilter, freeSectionFilter]);

  const freeTeacherSlots = useMemo(() => {
    const result: {
      teacher: Teacher;
      day: number;
      period: Period;
    }[] = [];

    teachers.forEach((teacher) => {
      days.forEach((day) => {
        periods.forEach((period) => {
          if (isTeacherFree(teacher.id, day.value, period)) {
            result.push({
              teacher,
              day: day.value,
              period,
            });
          }
        });
      });
    });

    return result;
  }, [teachers, periods, entries]);

  function clearConflict() {
    setModalError("");
    setConflictMessage("");
    setSuggestedSlots([]);
    setSuggestionType("");
  }

  function openNewEntry(values?: Partial<typeof emptyForm>) {
    setEditingId(null);
    setError("");
    setSuccess("");
    clearConflict();

    setForm({
      ...emptyForm,
      academic_year_id: selectedYear,
      ...values,
    });

    setModalOpen(true);
  }

  function editEntry(entry: TimetableEntry) {
    setEditingId(entry.id);
    setError("");
    setSuccess("");
    clearConflict();

    setForm({
      academic_year_id: entry.academic_year_id,
      class_id: entry.class_id,
      section_id: entry.section_id || "",
      subject_id: entry.subject_id,
      teacher_id: entry.teacher_id,
      day_of_week: String(entry.day_of_week),
      start_time: timeLabel(entry.start_time),
      end_time: timeLabel(entry.end_time),
      room: entry.room || "",
    });

    setModalOpen(true);
  }

  function closeModal() {
    if (saving) return;

    setModalOpen(false);
    setEditingId(null);
    setForm({
      ...emptyForm,
      academic_year_id: selectedYear,
    });
    clearConflict();
  }

  function allocateClassSlot(
    classId: string,
    sectionId: string | null,
    day: number,
    period: Period
  ) {
    setSelectedClass(classId);
    setSelectedSection(sectionId || "");

    openNewEntry({
      class_id: classId,
      section_id: sectionId || "",
      day_of_week: String(day),
      start_time: timeLabel(period.start_time),
      end_time: timeLabel(period.end_time),
    });
  }

  function allocateTeacherSlot(
    teacherId: string,
    day: number,
    period: Period
  ) {
    setSelectedTeacher(teacherId);

    openNewEntry({
      teacher_id: teacherId,
      day_of_week: String(day),
      start_time: timeLabel(period.start_time),
      end_time: timeLabel(period.end_time),
    });
  }

  function getTeacherFreeSuggestions(
    teacherId: string,
    excludedEntryId: string | null
  ): SuggestedSlot[] {
    const result: SuggestedSlot[] = [];

    periods.forEach((period) => {
      days.forEach((day) => {
        const free = isTeacherFree(
          teacherId,
          day.value,
          period,
          excludedEntryId
        );

        if (free) {
          result.push({
            day: day.value,
            period,
          });
        }
      });
    });

    return result;
  }

  function getClassFreeSuggestions(
    classId: string,
    sectionId: string,
    excludedEntryId: string | null
  ): SuggestedSlot[] {
    const result: SuggestedSlot[] = [];

    periods.forEach((period) => {
      days.forEach((day) => {
        if (
          isClassFree(
            classId,
            sectionId || null,
            day.value,
            period,
            excludedEntryId
          )
        ) {
          result.push({
            day: day.value,
            period,
          });
        }
      });
    });

    return result;
  }

  function chooseSuggestedSlot(slot: SuggestedSlot) {
    setForm((previous) => ({
      ...previous,
      day_of_week: String(slot.day),
      start_time: timeLabel(slot.period.start_time),
      end_time: timeLabel(slot.period.end_time),
    }));

    clearConflict();
  }

  const formPeriod: Period = {
    start_time: form.start_time,
    end_time: form.end_time,
  };

  const availableTeachersForForm = useMemo(() => {
    if (
      !form.day_of_week ||
      !form.start_time ||
      !form.end_time ||
      form.end_time <= form.start_time
    ) {
      return [];
    }

    return getAvailableTeachers(
      Number(form.day_of_week),
      formPeriod,
      editingId
    );
  }, [
    teachers,
    entries,
    form.day_of_week,
    form.start_time,
    form.end_time,
    editingId,
  ]);

  const selectedTeacherIsFree = form.teacher_id
    ? isTeacherFree(
        form.teacher_id,
        Number(form.day_of_week),
        formPeriod,
        editingId
      )
    : false;

  async function saveEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearConflict();

    if (
      !institutionId ||
      !form.academic_year_id ||
      !form.class_id ||
      !form.subject_id ||
      !form.teacher_id ||
      !form.start_time ||
      !form.end_time
    ) {
      setModalError("Please fill in all required fields.");
      return;
    }

    if (form.end_time <= form.start_time) {
      setModalError("End time must be later than start time.");
      return;
    }

    if (!days.some((day) => day.value === Number(form.day_of_week))) {
      setModalError("Please select a valid day.");
      return;
    }

    if (
      !classes.some((item) => item.id === form.class_id) ||
      !subjects.some((item) => item.id === form.subject_id) ||
      !teachers.some((item) => item.id === form.teacher_id)
    ) {
      setModalError(
        "One of the selected class, subject or teacher is not available. Please refresh the page and try again."
      );
      return;
    }

    if (
      form.section_id &&
      !sections.some(
        (section) =>
          section.id === form.section_id &&
          section.class_id === form.class_id
      )
    ) {
      setModalError("The selected section does not belong to this class.");
      return;
    }

    setSaving(true);

    const wasEditing = Boolean(editingId);

    try {
      const day = Number(form.day_of_week);

      const { data: existingEntries, error: conflictQueryError } =
        await supabase
          .from("timetable_entries")
          .select(
            "id, class_id, section_id, subject_id, teacher_id, day_of_week, start_time, end_time"
          )
          .eq("institution_id", institutionId)
          .eq("academic_year_id", form.academic_year_id)
          .eq("day_of_week", day);

      if (conflictQueryError) throw conflictQueryError;

      const overlapping = (existingEntries || []).filter((entry) => {
        if (entry.id === editingId) return false;

        return overlaps(
          form.start_time,
          form.end_time,
          entry.start_time,
          entry.end_time
        );
      });

      const teacherConflict = overlapping.find(
        (entry) => entry.teacher_id === form.teacher_id
      );

      const classConflict = overlapping.find((entry) => {
        if (entry.class_id !== form.class_id) return false;

        return (
          !entry.section_id ||
          !form.section_id ||
          entry.section_id === form.section_id
        );
      });

      if (teacherConflict || classConflict) {
        const messages: string[] = [];

        if (teacherConflict) {
          messages.push(
            `${getTeacherName(form.teacher_id)} is already teaching ` +
              `${getClassName(teacherConflict.class_id)} – ` +
              `${getSectionName(teacherConflict.section_id)}, ` +
              `${getSubjectName(teacherConflict.subject_id)} on ` +
              `${getDayName(teacherConflict.day_of_week)} ` +
              `${timeLabel(teacherConflict.start_time)}–${timeLabel(teacherConflict.end_time)}.`
          );
        }

        if (classConflict) {
          messages.push(
            `${getClassName(classConflict.class_id)} – ` +
              `${getSectionName(classConflict.section_id)} is already allocated to ` +
              `${getTeacherName(classConflict.teacher_id)} for ` +
              `${getSubjectName(classConflict.subject_id)} on ` +
              `${getDayName(classConflict.day_of_week)} ` +
              `${timeLabel(classConflict.start_time)}–${timeLabel(classConflict.end_time)}.`
          );
        }

        setConflictMessage(messages.join(" "));
        setModalError(
          "This allocation conflicts with an existing timetable entry."
        );

        if (teacherConflict) {
          setSuggestionType("teacher");
          setSuggestedSlots(
            getTeacherFreeSuggestions(form.teacher_id, editingId)
          );
        } else if (classConflict) {
          setSuggestionType("class");
          setSuggestedSlots(
            getClassFreeSuggestions(
              form.class_id,
              form.section_id,
              editingId
            )
          );
        }

        return;
      }

      const payload = {
        institution_id: institutionId,
        academic_year_id: form.academic_year_id,
        class_id: form.class_id,
        section_id: form.section_id || null,
        subject_id: form.subject_id,
        teacher_id: form.teacher_id,
        day_of_week: day,
        start_time: form.start_time,
        end_time: form.end_time,
        room: form.room.trim() || null,
      };

      if (editingId) {
        const { error: updateError } = await supabase
          .from("timetable_entries")
          .update(payload)
          .eq("id", editingId)
          .eq("institution_id", institutionId)
          .eq("academic_year_id", form.academic_year_id);

        if (updateError) throw updateError;
      } else {
        const { error: insertError } = await supabase
          .from("timetable_entries")
          .insert(payload);

        if (insertError) throw insertError;
      }

      await loadEntries();

      setModalOpen(false);
      setEditingId(null);
      setForm({
        ...emptyForm,
        academic_year_id: selectedYear,
      });
      clearConflict();

      setSuccess(
        wasEditing
          ? "Timetable entry updated successfully."
          : "Timetable entry allocated successfully."
      );
      setError("");
    } catch (err) {
      setModalError(
        "Unable to save timetable entry: " + getErrorMessage(err)
      );
    } finally {
      setSaving(false);
    }
  }

  // Safely delete a timetable entry only when no scheduled lessons reference it.
  async function confirmDelete() {
    if (!deleteTarget || !institutionId || !selectedYear) return;

    setDeleting(true);
    setDeleteError("");
    setError("");
    setSuccess("");

    try {
      // First check whether scheduled lessons are linked to this timetable entry.
      const {
        count: scheduledLessonCount,
        error: scheduledLessonCheckError,
      } = await supabase
        .from("scheduled_lessons")
        .select("id", { count: "exact", head: true })
        .eq("timetable_entry_id", deleteTarget.id)
        .eq("institution_id", institutionId);

      if (scheduledLessonCheckError) {
        throw new Error(
          "Unable to check linked scheduled lessons. Deletion has been stopped to protect your records. " +
            getErrorMessage(scheduledLessonCheckError)
        );
      }

      if ((scheduledLessonCount || 0) > 0) {
        setDeleteError(
          `This timetable entry cannot be deleted because ${scheduledLessonCount} scheduled lesson(s) are linked to it. Please handle or reschedule those lessons before deleting this timetable entry. Your scheduled lesson records have not been changed.`
        );
        return;
      }

      // Delete only the selected institution's entry in the selected year.
      const { error: timetableDeleteError } = await supabase
        .from("timetable_entries")
        .delete()
        .eq("id", deleteTarget.id)
        .eq("institution_id", institutionId)
        .eq("academic_year_id", selectedYear);

      if (timetableDeleteError) {
        if (timetableDeleteError.code === "23503") {
          throw new Error(
            "The database prevented deletion because this timetable entry is still linked to another record, such as a scheduled lesson. The timetable entry has not been deleted. Please refresh and check the linked records."
          );
        }

        throw timetableDeleteError;
      }

      // Close the popup only after the database confirms deletion.
      setDeleteTarget(null);
      setDeleteError("");

      try {
        await loadEntries();
        setSuccess("Timetable entry deleted successfully.");
      } catch (refreshError) {
        setSuccess(
          "The timetable entry was deleted successfully, but the timetable could not refresh. Please refresh the page."
        );
        setError("Unable to refresh timetable: " + getErrorMessage(refreshError));
      }
    } catch (err) {
      setDeleteError(
        "Unable to delete timetable entry: " + getErrorMessage(err)
      );
    } finally {
      setDeleting(false);
    }
  }

  function getSectionCountLabel(classId: string) {
    const count = sections.filter(
      (section) => section.class_id === classId
    ).length;

    return `${count} ${count === 1 ? "section" : "sections"}`;
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100">
        <p className="text-slate-600">Loading Timetable Management...</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-100">
      <header className="flex items-center justify-between border-b bg-white px-5 py-4">
        <Image
          src="/edify-logo.png"
          alt="Edify"
          width={160}
          height={65}
          priority
          className="h-14 w-auto object-contain"
        />

        <button
          type="button"
          onClick={async () => {
            await supabase.auth.signOut();
            router.replace("/login");
          }}
          className="rounded-lg bg-red-600 px-5 py-3 text-sm font-semibold text-white hover:bg-red-700"
        >
          Sign Out
        </button>
      </header>

      <div className="mx-auto max-w-7xl space-y-7 p-5 md:p-8">
        <div>
          <Link
            href="/admin"
            className="mb-3 inline-block text-sm font-semibold text-blue-700 hover:underline"
          >
            ← Back to Dashboard
          </Link>

          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold text-slate-800">
                Timetable Management
              </h1>
              <p className="mt-2 text-sm text-slate-600">
                Manage class schedules, section-wise allocations, teacher
                availability and free periods.
              </p>
            </div>

            <button
              type="button"
              onClick={() => openNewEntry()}
              className="rounded-lg bg-blue-700 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-800"
            >
              + Add Timetable Entry
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {success && (
          <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-700">
            {success}
          </div>
        )}

        <section className="rounded-xl bg-white p-5 shadow-sm">
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-700">
                Academic Year
              </label>
              <select
                value={selectedYear}
                onChange={(e) => {
                  setSelectedYear(e.target.value);
                  setForm({
                    ...emptyForm,
                    academic_year_id: e.target.value,
                  });
                  setEditingId(null);
                  setModalOpen(false);
                  setSuccess("");
                  setError("");
                }}
                className="w-full rounded-lg border border-slate-300 p-3"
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
              <label className="mb-2 block text-sm font-semibold text-slate-700">
                Search Timetable Entries
              </label>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search class, section, teacher, subject..."
                className="w-full rounded-lg border border-slate-300 p-3"
              />
            </div>
          </div>
        </section>

        {academicYears.length === 0 ? (
          <div className="rounded-xl bg-white p-6 shadow-sm">
            No academic year found. Please create an academic year first.
          </div>
        ) : (
          <>
            {/* CLASS OVERVIEW */}
            <section className="rounded-xl bg-white p-6 shadow-sm">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-slate-800">
                    Class Overview
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Select a class to view its sections, timetable and free
                    periods.
                  </p>
                </div>
                <span className="rounded-full bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-800">
                  {classes.length} classes
                </span>
              </div>

              {classes.length === 0 ? (
                <p className="rounded-lg bg-slate-50 p-6 text-center text-slate-500">
                  No classes found. Create classes before preparing the
                  timetable.
                </p>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {classOverview.map((classItem) => {
                    const isSelected = selectedClass === classItem.id;

                    return (
                      <button
                        key={classItem.id}
                        type="button"
                        onClick={() => {
                          setSelectedClass(classItem.id);
                          setSelectedSection("");
                          setActiveView("class");
                        }}
                        className={`rounded-xl border p-5 text-left transition hover:-translate-y-0.5 hover:shadow-md ${
                          isSelected
                            ? "border-blue-600 bg-blue-50 ring-2 ring-blue-100"
                            : "border-slate-200 bg-white hover:border-blue-300"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-lg font-bold text-slate-800">
                            {classItem.name}
                          </h3>
                          <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-600">
                            {getSectionCountLabel(classItem.id)}
                          </span>
                        </div>

                        <div className="mt-4 flex flex-wrap gap-2">
                          {classItem.sections.length > 0 ? (
                            classItem.sections.map((section) => (
                              <span
                                key={section.id}
                                className="rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-slate-700"
                              >
                                Section {section.name}
                              </span>
                            ))
                          ) : (
                            <span className="text-xs text-slate-500">
                              No sections created
                            </span>
                          )}
                        </div>

                        <div className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-200 pt-4">
                          <div>
                            <p className="text-xs text-slate-500">
                              Allocations
                            </p>
                            <p className="mt-1 text-xl font-bold text-slate-800">
                              {classItem.entryCount}
                            </p>
                          </div>
                          <div>
                            <p className="text-xs text-slate-500">
                              Sections
                            </p>
                            <p className="mt-1 text-xl font-bold text-slate-800">
                              {classItem.sectionCount}
                            </p>
                          </div>
                        </div>

                        <p className="mt-4 text-sm font-semibold text-blue-700">
                          View class timetable →
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* VIEW TABS */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[
                {
                  id: "class" as const,
                  title: "Class & Section",
                  description: "View class schedules and allocations",
                },
                {
                  id: "teacher" as const,
                  title: "Teacher Timetable",
                  description: "View teacher schedules and free periods",
                },
                {
                  id: "free" as const,
                  title: "Free Periods",
                  description: "Find free classes, sections and teachers",
                },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveView(tab.id)}
                  className={`rounded-xl border p-4 text-left transition ${
                    activeView === tab.id
                      ? "border-blue-700 bg-blue-50 text-blue-800"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <span className="block text-lg font-bold">{tab.title}</span>
                  <span className="mt-1 block text-sm">
                    {tab.description}
                  </span>
                </button>
              ))}
            </div>

            {/* CLASS TIMETABLE */}
            {activeView === "class" && (
              <section className="rounded-xl bg-white p-6 shadow-sm">
                <div className="mb-5">
                  <h2 className="text-xl font-bold text-slate-800">
                    Class & Section Timetable
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Select a class and section. Allocated periods show the
                    subject and teacher. Select an unallocated period to add
                    an entry.
                  </p>
                </div>

                <div className="mb-6 grid gap-4 md:grid-cols-2">
                  <div>
                    <label className="mb-2 block text-sm font-semibold text-slate-700">
                      Class
                    </label>
                    <select
                      value={selectedClass}
                      onChange={(e) => {
                        setSelectedClass(e.target.value);
                        setSelectedSection("");
                      }}
                      className="w-full rounded-lg border border-slate-300 p-3"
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
                    <label className="mb-2 block text-sm font-semibold text-slate-700">
                      Section
                    </label>
                    <select
                      value={selectedSection}
                      onChange={(e) => setSelectedSection(e.target.value)}
                      disabled={!selectedClass}
                      className="w-full rounded-lg border border-slate-300 p-3 disabled:bg-slate-100"
                    >
                      <option value="">All sections</option>
                      {classViewSections.map((section) => (
                        <option key={section.id} value={section.id}>
                          {section.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {!selectedClass ? (
                  <p className="rounded-lg bg-slate-50 p-6 text-center text-slate-500">
                    Please select a class to view its timetable.
                  </p>
                ) : periods.length === 0 ? (
                  <p className="rounded-lg bg-slate-50 p-6 text-center text-slate-500">
                    No timetable periods exist yet. Add the first timetable
                    entry to establish the time periods.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[1000px] border-collapse text-left text-sm">
                      <thead>
                        <tr className="bg-slate-100 text-slate-700">
                          <th className="border p-3">Period</th>
                          {days.map((day) => (
                            <th key={day.value} className="border p-3">
                              {day.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {periods.map((period) => (
                          <tr
                            key={`${period.start_time}-${period.end_time}`}
                          >
                            <td className="whitespace-nowrap border bg-slate-50 p-3 font-semibold">
                              {formatTimeRange(period)}
                            </td>

                            {days.map((day) => {
                              const slotEntries = getEntriesForClassSlot(
                                day.value,
                                period
                              );

                              const classIsFree = isClassFree(
                                selectedClass,
                                selectedSection || null,
                                day.value,
                                period
                              );

                              return (
                                <td
                                  key={day.value}
                                  className="min-w-[145px] border p-2 align-top"
                                >
                                  {slotEntries.length > 0 ? (
                                    <div className="space-y-2">
                                      {slotEntries.map((entry) => (
                                        <div
                                          key={entry.id}
                                          className="rounded-lg border border-blue-100 bg-blue-50 p-2"
                                        >
                                          <p className="font-bold text-blue-900">
                                            {getSubjectName(entry.subject_id)}
                                          </p>
                                          <p className="mt-1 text-xs text-slate-700">
                                            {getTeacherName(entry.teacher_id)}
                                          </p>
                                          <p className="text-xs text-slate-500">
                                            {getSectionName(entry.section_id)}
                                          </p>
                                          {entry.room && (
                                            <p className="text-xs text-slate-500">
                                              Room: {entry.room}
                                            </p>
                                          )}
                                          <div className="mt-2 flex flex-wrap gap-3">
                                            <button
                                              type="button"
                                              onClick={() => editEntry(entry)}
                                              className="text-xs font-bold text-blue-700 hover:underline"
                                            >
                                              Edit
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setDeleteTarget(entry);
                                                setDeleteError("");
                                                setError("");
                                                setSuccess("");
                                              }}
                                              className="text-xs font-bold text-red-600 hover:underline"
                                            >
                                              Delete
                                            </button>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  ) : classIsFree ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        allocateClassSlot(
                                          selectedClass,
                                          selectedSection || null,
                                          day.value,
                                          period
                                        )
                                      }
                                      className="flex min-h-24 w-full flex-col items-center justify-center rounded-lg border border-dashed border-green-300 bg-green-50 p-2 text-center text-xs text-green-800 hover:border-green-500 hover:bg-green-100"
                                    >
                                      <span className="text-lg font-bold">
                                        +
                                      </span>
                                      <span className="font-bold">FREE</span>
                                      <span>Allocate this period</span>
                                    </button>
                                  ) : (
                                    <div className="flex min-h-24 flex-col items-center justify-center rounded-lg bg-slate-100 p-2 text-center text-xs text-slate-500">
                                      <span className="font-semibold">
                                        Section occupied
                                      </span>
                                      <span>Check the section timetable</span>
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
              </section>
            )}

            {/* TEACHER TIMETABLE */}
            {activeView === "teacher" && (
              <section className="rounded-xl bg-white p-6 shadow-sm">
                <div className="mb-5">
                  <h2 className="text-xl font-bold text-slate-800">
                    Teacher Timetable
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    See the classes, sections and subjects assigned to a
                    teacher, and identify the teacher's free periods.
                  </p>
                </div>

                <div className="mb-6 max-w-xl">
                  <label className="mb-2 block text-sm font-semibold text-slate-700">
                    Select Teacher
                  </label>
                  <select
                    value={selectedTeacher}
                    onChange={(e) => setSelectedTeacher(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 p-3"
                  >
                    <option value="">Select teacher</option>
                    {teachers.map((teacher) => (
                      <option key={teacher.id} value={teacher.id}>
                        {teacher.full_name} ({teacher.employee_code})
                      </option>
                    ))}
                  </select>
                </div>

                {!selectedTeacher ? (
                  <p className="rounded-lg bg-slate-50 p-6 text-center text-slate-500">
                    Please select a teacher.
                  </p>
                ) : periods.length === 0 ? (
                  <p className="rounded-lg bg-slate-50 p-6 text-center text-slate-500">
                    No timetable periods exist yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[1000px] border-collapse text-left text-sm">
                      <thead>
                        <tr className="bg-slate-100 text-slate-700">
                          <th className="border p-3">Period</th>
                          {days.map((day) => (
                            <th key={day.value} className="border p-3">
                              {day.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {periods.map((period) => (
                          <tr
                            key={`${period.start_time}-${period.end_time}`}
                          >
                            <td className="whitespace-nowrap border bg-slate-50 p-3 font-semibold">
                              {formatTimeRange(period)}
                            </td>

                            {days.map((day) => {
                              const entry = getTeacherSlot(day.value, period);

                              return (
                                <td
                                  key={day.value}
                                  className="min-w-[145px] border p-2 align-top"
                                >
                                  {entry ? (
                                    <div className="rounded-lg border border-blue-100 bg-blue-50 p-2">
                                      <p className="font-bold text-blue-900">
                                        {getSubjectName(entry.subject_id)}
                                      </p>
                                      <p className="mt-1 text-xs text-slate-700">
                                        {getClassName(entry.class_id)}
                                      </p>
                                      <p className="text-xs text-slate-500">
                                        {getSectionName(entry.section_id)}
                                      </p>
                                      <div className="mt-2 flex gap-3">
                                        <button
                                          type="button"
                                          onClick={() => editEntry(entry)}
                                          className="text-xs font-bold text-blue-700 hover:underline"
                                        >
                                          Edit
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setDeleteTarget(entry);
                                            setDeleteError("");
                                            setError("");
                                            setSuccess("");
                                          }}
                                          className="text-xs font-bold text-red-600 hover:underline"
                                        >
                                          Delete
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        allocateTeacherSlot(
                                          selectedTeacher,
                                          day.value,
                                          period
                                        )
                                      }
                                      className="flex min-h-24 w-full flex-col items-center justify-center rounded-lg border border-dashed border-green-300 bg-green-50 p-2 text-center text-xs text-green-700 hover:bg-green-100"
                                    >
                                      <span className="font-bold">FREE</span>
                                      <span>Click to allocate</span>
                                    </button>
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
              </section>
            )}

            {/* CLASS AND SECTION FREE PERIODS */}
            {activeView === "free" && (
              <section className="space-y-6">
                <div className="rounded-xl bg-white p-6 shadow-sm">
                  <div className="mb-5">
                    <h2 className="text-xl font-bold text-slate-800">
                      Class & Section Free Periods
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      Find exactly which class and section is free, on which
                      day and at what time. Allocate a subject and an available
                      teacher to that specific class and section.
                    </p>
                  </div>

                  <div className="mb-5 grid gap-4 md:grid-cols-2">
                    <div>
                      <label className="mb-2 block text-sm font-semibold text-slate-700">
                        Filter by Class
                      </label>
                      <select
                        value={freeClassFilter}
                        onChange={(e) => {
                          setFreeClassFilter(e.target.value);
                          setFreeSectionFilter("");
                        }}
                        className="w-full rounded-lg border border-slate-300 p-3"
                      >
                        <option value="">All classes</option>
                        {classes.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-2 block text-sm font-semibold text-slate-700">
                        Filter by Section
                      </label>
                      <select
                        value={freeSectionFilter}
                        onChange={(e) => setFreeSectionFilter(e.target.value)}
                        disabled={!freeClassFilter}
                        className="w-full rounded-lg border border-slate-300 p-3 disabled:bg-slate-100"
                      >
                        <option value="">All sections</option>
                        {sections
                          .filter(
                            (section) =>
                              section.class_id === freeClassFilter
                          )
                          .map((section) => (
                            <option key={section.id} value={section.id}>
                              {section.name}
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>

                  <div className="mb-4 flex flex-wrap gap-3">
                    <span className="rounded-lg bg-green-50 px-3 py-2 text-sm font-semibold text-green-800">
                      {filteredClassFreeSlots.length} free class periods
                    </span>
                    <span className="rounded-lg bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-800">
                      {classes.length} classes checked
                    </span>
                  </div>

                  {periods.length === 0 ? (
                    <p className="rounded-lg bg-slate-50 p-6 text-center text-slate-500">
                      No timetable periods exist yet. Add timetable entries
                      first to establish the available time periods.
                    </p>
                  ) : filteredClassFreeSlots.length === 0 ? (
                    <p className="rounded-lg bg-slate-50 p-6 text-center text-slate-500">
                      No free class periods were found for this selection.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[850px] border-collapse text-left text-sm">
                        <thead>
                          <tr className="bg-slate-100 text-slate-700">
                            <th className="border p-3">Class</th>
                            <th className="border p-3">Section</th>
                            <th className="border p-3">Day</th>
                            <th className="border p-3">Free Period</th>
                            <th className="border p-3">Free Teachers</th>
                            <th className="border p-3">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredClassFreeSlots.map((slot) => (
                            <tr
                              key={`${slot.classId}-${slot.sectionId || "all"}-${slot.day}-${slot.period.start_time}-${slot.period.end_time}`}
                              className="border-b hover:bg-slate-50"
                            >
                              <td className="border p-3 font-semibold text-slate-800">
                                {getClassName(slot.classId)}
                              </td>
                              <td className="border p-3">
                                {getSectionName(slot.sectionId)}
                              </td>
                              <td className="border p-3">
                                {getDayName(slot.day)}
                              </td>
                              <td className="border p-3 font-medium">
                                {formatTimeRange(slot.period)}
                              </td>
                              <td className="border p-3">
                                <span
                                  className={`rounded-full px-3 py-1 text-xs font-semibold ${
                                    slot.availableTeachers > 0
                                      ? "bg-green-50 text-green-700"
                                      : "bg-amber-50 text-amber-700"
                                  }`}
                                >
                                  {slot.availableTeachers} available
                                </span>
                              </td>
                              <td className="border p-3">
                                <button
                                  type="button"
                                  onClick={() =>
                                    allocateClassSlot(
                                      slot.classId,
                                      slot.sectionId,
                                      slot.day,
                                      slot.period
                                    )
                                  }
                                  className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                                >
                                  Allocate Subject
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* TEACHER AVAILABILITY */}
                <div className="rounded-xl bg-white p-6 shadow-sm">
                  <div className="mb-5">
                    <h2 className="text-xl font-bold text-slate-800">
                      Teacher Free Periods
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      Check which teachers are available during the timetable
                      periods already in use.
                    </p>
                  </div>

                  {periods.length === 0 ? (
                    <p className="rounded-lg bg-slate-50 p-6 text-center text-slate-500">
                      No timetable periods are available yet.
                    </p>
                  ) : freeTeacherSlots.length === 0 ? (
                    <p className="rounded-lg bg-slate-50 p-6 text-center text-slate-500">
                      No free teacher periods were found.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[750px] border-collapse text-left text-sm">
                        <thead>
                          <tr className="bg-slate-100 text-slate-700">
                            <th className="border p-3">Teacher</th>
                            <th className="border p-3">Day</th>
                            <th className="border p-3">Available Period</th>
                            <th className="border p-3">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {freeTeacherSlots.map((slot) => (
                            <tr
                              key={`${slot.teacher.id}-${slot.day}-${slot.period.start_time}-${slot.period.end_time}`}
                              className="border-b hover:bg-slate-50"
                            >
                              <td className="border p-3 font-semibold">
                                {slot.teacher.full_name}
                                <span className="mt-1 block text-xs font-normal text-slate-500">
                                  {slot.teacher.employee_code}
                                </span>
                              </td>
                              <td className="border p-3">
                                {getDayName(slot.day)}
                              </td>
                              <td className="border p-3">
                                {formatTimeRange(slot.period)}
                              </td>
                              <td className="border p-3">
                                <button
                                  type="button"
                                  onClick={() =>
                                    allocateTeacherSlot(
                                      slot.teacher.id,
                                      slot.day,
                                      slot.period
                                    )
                                  }
                                  className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                                >
                                  Allocate Class
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* ALL TIMETABLE ENTRIES */}
            <section className="rounded-xl bg-white p-6 shadow-sm">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-slate-800">
                    All Timetable Entries
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Review, edit or delete existing timetable assignments.
                  </p>
                </div>

                <span className="rounded-full bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-800">
                  {matchingEntries.length} entries
                </span>
              </div>

              {matchingEntries.length === 0 ? (
                <p className="rounded-lg bg-slate-50 p-6 text-center text-slate-500">
                  No timetable entries found.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[950px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700">
                        <th className="p-3">Day</th>
                        <th className="p-3">Time</th>
                        <th className="p-3">Class</th>
                        <th className="p-3">Section</th>
                        <th className="p-3">Subject</th>
                        <th className="p-3">Teacher</th>
                        <th className="p-3">Room</th>
                        <th className="p-3">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {matchingEntries.map((entry) => (
                        <tr
                          key={entry.id}
                          className="border-b hover:bg-slate-50"
                        >
                          <td className="p-3">
                            {getDayName(entry.day_of_week)}
                          </td>
                          <td className="whitespace-nowrap p-3">
                            {timeLabel(entry.start_time)} –{" "}
                            {timeLabel(entry.end_time)}
                          </td>
                          <td className="p-3">
                            {getClassName(entry.class_id)}
                          </td>
                          <td className="p-3">
                            {getSectionName(entry.section_id)}
                          </td>
                          <td className="p-3">
                            {getSubjectName(entry.subject_id)}
                          </td>
                          <td className="p-3">
                            {getTeacherName(entry.teacher_id)}
                          </td>
                          <td className="p-3">{entry.room || "—"}</td>
                          <td className="p-3">
                            <div className="flex gap-3">
                              <button
                                type="button"
                                onClick={() => editEntry(entry)}
                                className="font-semibold text-blue-700 hover:underline"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setDeleteTarget(entry);
                                  setDeleteError("");
                                  setError("");
                                  setSuccess("");
                                }}
                                className="font-semibold text-red-600 hover:underline"
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>

      {/* ADD / EDIT POPUP */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/60 p-3 sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeModal();
          }}
        >
          <div className="my-auto max-h-[95vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-white px-5 py-4 sm:px-7">
              <div>
                <h2 className="text-xl font-bold text-slate-800">
                  {editingId ? "Edit Timetable Entry" : "Allocate Class Period"}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Confirm the class, section, subject, available teacher, day
                  and time before saving.
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                disabled={saving}
                aria-label="Close"
                className="rounded-lg px-3 py-2 text-2xl leading-none text-slate-500 hover:bg-slate-100"
              >
                ×
              </button>
            </div>

            <form onSubmit={saveEntry} className="space-y-5 p-5 sm:p-7">
              {modalError && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                  <p className="font-semibold">{modalError}</p>
                  {conflictMessage && (
                    <p className="mt-2 leading-6">{conflictMessage}</p>
                  )}
                </div>
              )}

              {conflictMessage && suggestedSlots.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                  <h3 className="font-bold text-amber-900">
                    {suggestionType === "teacher"
                      ? "Available periods for this teacher"
                      : "Available periods for this class and section"}
                  </h3>
                  <p className="mt-1 text-sm text-amber-800">
                    Select an available period to update the day and time.
                  </p>
                  <div className="mt-3 grid max-h-52 gap-2 overflow-y-auto sm:grid-cols-2">
                    {suggestedSlots.slice(0, 40).map((slot) => (
                      <button
                        key={`${slot.day}-${slot.period.start_time}-${slot.period.end_time}`}
                        type="button"
                        onClick={() => chooseSuggestedSlot(slot)}
                        className="rounded-lg border border-amber-200 bg-white px-3 py-2 text-left text-sm font-semibold text-slate-700 hover:border-blue-500 hover:bg-blue-50"
                      >
                        {getDayName(slot.day)} ·{" "}
                        {formatTimeRange(slot.period)}
                        <span className="ml-2 text-xs font-normal text-blue-700">
                          Use this time
                        </span>
                      </button>
                    ))}
                  </div>
                  {suggestedSlots.length > 40 && (
                    <p className="mt-2 text-xs text-amber-800">
                      Showing the first 40 available periods.
                    </p>
                  )}
                </div>
              )}

              {conflictMessage && suggestedSlots.length === 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                  No available period was found among the timetable's
                  currently defined time slots. You can change the day or
                  time manually.
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="mb-2 block text-sm font-semibold text-slate-700">
                    Academic Year *
                  </label>
                  <select
                    required
                    value={form.academic_year_id}
                    onChange={(e) => {
                      setForm({
                        ...form,
                        academic_year_id: e.target.value,
                      });
                      clearConflict();
                    }}
                    className="w-full rounded-lg border border-slate-300 p-3"
                  >
                    <option value="">Select academic year</option>
                    {academicYears.map((year) => (
                      <option key={year.id} value={year.id}>
                        {year.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-slate-700">
                    Class *
                  </label>
                  <select
                    required
                    value={form.class_id}
                    onChange={(e) => {
                      setForm({
                        ...form,
                        class_id: e.target.value,
                        section_id: "",
                      });
                      clearConflict();
                    }}
                    className="w-full rounded-lg border border-slate-300 p-3"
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
                  <label className="mb-2 block text-sm font-semibold text-slate-700">
                    Section
                  </label>
                  <select
                    value={form.section_id}
                    onChange={(e) => {
                      setForm({
                        ...form,
                        section_id: e.target.value,
                      });
                      clearConflict();
                    }}
                    disabled={!form.class_id}
                    className="w-full rounded-lg border border-slate-300 p-3 disabled:bg-slate-100"
                  >
                    <option value="">All sections / No section</option>
                    {selectedClassSections.map((section) => (
                      <option key={section.id} value={section.id}>
                        {section.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-slate-700">
                    Subject *
                  </label>
                  <select
                    required
                    value={form.subject_id}
                    onChange={(e) => {
                      setForm({
                        ...form,
                        subject_id: e.target.value,
                      });
                      clearConflict();
                    }}
                    className="w-full rounded-lg border border-slate-300 p-3"
                  >
                    <option value="">Select subject</option>
                    {subjects.map((subject) => (
                      <option key={subject.id} value={subject.id}>
                        {subject.name}
                        {subject.code ? ` (${subject.code})` : ""}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-xs text-slate-500">
                    Subjects currently available in this institution.
                  </p>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-slate-700">
                    Teacher *
                  </label>
                  <select
                    required
                    value={form.teacher_id}
                    onChange={(e) => {
                      setForm({
                        ...form,
                        teacher_id: e.target.value,
                      });
                      clearConflict();
                    }}
                    className="w-full rounded-lg border border-slate-300 p-3"
                  >
                    <option value="">Select an available teacher</option>
                    {teachers.map((teacher) => {
                      const free = isTeacherFree(
                        teacher.id,
                        Number(form.day_of_week),
                        formPeriod,
                        editingId
                      );

                      return (
                        <option
                          key={teacher.id}
                          value={teacher.id}
                          disabled={!free}
                        >
                          {teacher.full_name} ({teacher.employee_code}) —{" "}
                          {free ? "Available" : "Busy"}
                        </option>
                      );
                    })}
                  </select>
                  {form.teacher_id && (
                    <p
                      className={`mt-1 text-xs font-semibold ${
                        selectedTeacherIsFree
                          ? "text-green-700"
                          : "text-red-600"
                      }`}
                    >
                      {selectedTeacherIsFree
                        ? "This teacher is free during the selected period."
                        : "This teacher already has an allocation during this period."}
                    </p>
                  )}
                  <p className="mt-1 text-xs text-slate-500">
                    {availableTeachersForForm.length} teacher(s) available at
                    the selected time.
                  </p>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-slate-700">
                    Day *
                  </label>
                  <select
                    required
                    value={form.day_of_week}
                    onChange={(e) => {
                      setForm({
                        ...form,
                        day_of_week: e.target.value,
                      });
                      clearConflict();
                    }}
                    className="w-full rounded-lg border border-slate-300 p-3"
                  >
                    {days.map((day) => (
                      <option key={day.value} value={day.value}>
                        {day.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-slate-700">
                    Start Time *
                  </label>
                  <input
                    required
                    type="time"
                    value={form.start_time}
                    onChange={(e) => {
                      setForm({
                        ...form,
                        start_time: e.target.value,
                      });
                      clearConflict();
                    }}
                    className="w-full rounded-lg border border-slate-300 p-3"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-slate-700">
                    End Time *
                  </label>
                  <input
                    required
                    type="time"
                    value={form.end_time}
                    onChange={(e) => {
                      setForm({
                        ...form,
                        end_time: e.target.value,
                      });
                      clearConflict();
                    }}
                    className="w-full rounded-lg border border-slate-300 p-3"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-sm font-semibold text-slate-700">
                    Room / Classroom
                  </label>
                  <input
                    type="text"
                    value={form.room}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        room: e.target.value,
                      })
                    }
                    placeholder="Example: Room 101"
                    className="w-full rounded-lg border border-slate-300 p-3"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-blue-100 bg-blue-50 p-4 text-sm text-blue-900">
                <p className="font-semibold">Before saving</p>
                <p className="mt-1">
                  The system checks whether the selected teacher and class or
                  section are already occupied during this time.
                </p>
              </div>

              <div className="flex flex-wrap justify-end gap-3 border-t pt-5">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={saving}
                  className="rounded-lg border border-slate-300 px-5 py-3 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-blue-700 px-6 py-3 font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving
                    ? "Saving..."
                    : editingId
                      ? "Update Timetable"
                      : "Save Allocation"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION POPUP */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h2 className="text-xl font-bold text-slate-800">
              Delete Timetable Entry?
            </h2>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              Are you sure you want to delete this allocation? The system will
              first check whether scheduled lessons are linked to it.
            </p>

            <div className="mt-4 rounded-lg bg-slate-50 p-4 text-sm text-slate-700">
              <p className="font-semibold">
                {getClassName(deleteTarget.class_id)} –{" "}
                {getSectionName(deleteTarget.section_id)}
              </p>
              <p>{getSubjectName(deleteTarget.subject_id)}</p>
              <p>{getTeacherName(deleteTarget.teacher_id)}</p>
              <p>
                {getDayName(deleteTarget.day_of_week)} ·{" "}
                {timeLabel(deleteTarget.start_time)}–
                {timeLabel(deleteTarget.end_time)}
              </p>
            </div>

            {deleteError && (
              <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                <p className="font-bold">
                  Unable to delete this timetable entry
                </p>
                <p className="mt-2 leading-6">{deleteError}</p>
              </div>
            )}

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  if (deleting) return;
                  setDeleteTarget(null);
                  setDeleteError("");
                }}
                disabled={deleting}
                className="rounded-lg border border-slate-300 px-5 py-2.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={deleting}
                className="rounded-lg bg-red-600 px-5 py-2.5 font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deleting ? "Checking and deleting..." : "Yes, Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
