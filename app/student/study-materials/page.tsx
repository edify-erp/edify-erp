
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Download,
  File,
  FileImage,
  FileText,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  CalendarDays,
  Paperclip,
  ExternalLink,
  X,
} from "lucide-react";

import { supabase } from "@/lib/supabase";
import DashboardLayout from "@/app/components/dashboard/DashboardLayout";
import type { DashboardMenuGroup } from "@/app/components/dashboard/DashboardSidebar";

type Student = {
  id: string;
  institution_id: string;
  user_id: string | null;
  full_name: string;
  is_active: boolean;
};

type Announcement = {
  id: string;
  title: string;
  message: string;
  audience: string;
  created_at: string;
};

type Attachment = {
  id: string;
  announcement_id: string;
  file_name: string;
  file_path: string;
  mime_type: string | null;
  file_size: number;
  created_at: string;
};

type Material = {
  announcement: Announcement;
  attachments: Attachment[];
};

const BUCKET_NAME = "announcement-attachments";

const menuGroups: DashboardMenuGroup[] = [
  {
    label: "STUDENT PORTAL",
    items: [
      { label: "Dashboard", href: "/student" },
      { label: "My Profile", href: "/student/profile" },
      { label: "Timetable", href: "/student/timetable" },
      { label: "Attendance", href: "/student/attendance" },
      { label: "Results", href: "/student/results" },
      { label: "Homework", href: "/student/homework" },
      { label: "Study Materials", href: "/student/study-materials" },
      { label: "Online Tests", href: "/student/online-tests" },
      { label: "Academic Calendar", href: "/student/academic-calendar" },
      { label: "Fee Details", href: "/student/fee-details" },
      { label: "Notifications", href: "/student/notifications" },
    ],
  },
];

function formatDate(value: string) {
  if (!value) return "Date unavailable";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "Date unavailable";

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatFileSize(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "Unknown size";

  if (bytes < 1024) return `${bytes} B`;

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileIcon(mimeType: string | null, fileName: string) {
  const type = (mimeType || "").toLowerCase();
  const extension = fileName.split(".").pop()?.toLowerCase() || "";

  if (
    type.includes("image") ||
    ["jpg", "jpeg", "png", "gif", "webp"].includes(extension)
  ) {
    return FileImage;
  }

  if (
    type.includes("pdf") ||
    ["pdf", "doc", "docx", "txt", "ppt", "pptx"].includes(extension)
  ) {
    return FileText;
  }

  return File;
}

function getFileType(fileName: string, mimeType: string | null) {
  const extension = fileName.split(".").pop()?.toUpperCase();

  if (extension && extension !== fileName.toUpperCase()) {
    return extension;
  }

  if (mimeType?.includes("pdf")) return "PDF";
  if (mimeType?.includes("image")) return "IMAGE";

  return "FILE";
}

export default function StudentStudyMaterialsPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [materials, setMaterials] = useState<Material[]>([]);
  const [studentName, setStudentName] = useState("");
  const [institutionName, setInstitutionName] = useState("");

  const loadMaterials = useCallback(async () => {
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
        .eq("role", "college_student");

      if (membershipError) throw membershipError;

      if (!memberships || memberships.length !== 1) {
        throw new Error(
          "Your student account does not have exactly one active institution membership."
        );
      }

      const institutionId = memberships[0].institution_id;

      const { data: student, error: studentError } = await supabase
        .from("students")
        .select("id, institution_id, user_id, full_name, is_active")
        .eq("institution_id", institutionId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (studentError) throw studentError;

      if (!student) {
        throw new Error("Student record not found for your account.");
      }

      if (!student.is_active) {
        throw new Error("Your student account is inactive.");
      }

      setStudentName(student.full_name || "");

      const { data: institution, error: institutionError } = await supabase
        .from("institutions")
        .select("name")
        .eq("id", institutionId)
        .maybeSingle();

      if (institutionError) throw institutionError;

      setInstitutionName(institution?.name || "");

      // Load announcements addressed directly to this student.
      const { data: recipientRows, error: recipientError } = await supabase
        .from("announcement_recipients")
        .select("announcement_id")
        .eq("user_id", user.id)
        .eq("recipient_type", "student");

      if (recipientError) throw recipientError;

      const recipientAnnouncementIds = [
        ...new Set(
          (recipientRows || [])
            .map((row) => row.announcement_id)
            .filter(Boolean)
        ),
      ];

      // Also include published announcements addressed to everyone.
      const { data: announcements, error: announcementError } =
        await supabase
          .from("announcements")
          .select("id, title, message, audience, created_at")
          .eq("institution_id", institutionId)
          .eq("is_published", true)
          .order("created_at", { ascending: false });

      if (announcementError) throw announcementError;

      const visibleAnnouncements = (announcements || []).filter(
        (announcement) =>
          announcement.audience?.toLowerCase() === "everyone" ||
          recipientAnnouncementIds.includes(announcement.id)
      );

      if (visibleAnnouncements.length === 0) {
        setMaterials([]);
        return;
      }

      const announcementIds = visibleAnnouncements.map((item) => item.id);

      const { data: attachments, error: attachmentError } = await supabase
        .from("announcement_attachments")
        .select(
          "id, announcement_id, file_name, file_path, mime_type, file_size, created_at"
        )
        .eq("institution_id", institutionId)
        .in("announcement_id", announcementIds)
        .order("created_at", { ascending: false });

      if (attachmentError) throw attachmentError;

      const groupedMaterials: Material[] = visibleAnnouncements.map(
        (announcement) => ({
          announcement,
          attachments: (attachments || []).filter(
            (attachment) => attachment.announcement_id === announcement.id
          ),
        })
      );

      // Study Materials only displays announcements that have attachments.
      setMaterials(
        groupedMaterials.filter((item) => item.attachments.length > 0)
      );
    } catch (err) {
      console.error("Study Materials loading error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to load study materials. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadMaterials();
  }, [loadMaterials]);

  const filteredMaterials = useMemo(() => {
    const query = search.trim().toLowerCase();

    if (!query) return materials;

    return materials.filter((item) => {
      const announcementMatches =
        item.announcement.title.toLowerCase().includes(query) ||
        item.announcement.message.toLowerCase().includes(query);

      const attachmentMatches = item.attachments.some((attachment) =>
        attachment.file_name.toLowerCase().includes(query)
      );

      return announcementMatches || attachmentMatches;
    });
  }, [materials, search]);

  const totalFiles = materials.reduce(
    (total, item) => total + item.attachments.length,
    0
  );

  const openAttachment = async (attachment: Attachment) => {
    setDownloadingId(attachment.id);
    setError("");

    try {
      const { data, error: signedUrlError } = await supabase.storage
        .from(BUCKET_NAME)
        .createSignedUrl(attachment.file_path, 300);

      if (signedUrlError) throw signedUrlError;

      if (!data?.signedUrl) {
        throw new Error("Could not generate a secure download link.");
      }

      window.open(data.signedUrl, "_blank", "noopener,noreferrer");
    } catch (err) {
      console.error("Attachment download error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to open this attachment."
      );
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <DashboardLayout
      portalLabel="STUDENT PORTAL"
      userName={studentName || "Student"}
      schoolName={institutionName}
      groups={menuGroups}
      theme="student"
      onSignOut={async () => {
        await supabase.auth.signOut();
        router.replace("/login");
      }}
    >
      <div className="mx-auto w-full max-w-7xl space-y-6">
        {/* Page heading */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-sm font-medium text-orange-600">
              <BookOpen size={17} />
              Learning Resources
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Study Materials
            </h1>

            <p className="mt-1 text-sm text-slate-500">
              Access study documents and learning resources shared by your
              institution.
            </p>
          </div>

          <button
            type="button"
            onClick={loadMaterials}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
        </div>

        {/* Summary cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-orange-100 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-slate-500">
                  Available Resources
                </p>
                <p className="mt-2 text-3xl font-bold text-slate-900">
                  {loading ? "—" : materials.length}
                </p>
              </div>

              <div className="rounded-xl bg-orange-50 p-3 text-orange-600">
                <BookOpen size={24} />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-orange-100 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-slate-500">
                  Attached Files
                </p>
                <p className="mt-2 text-3xl font-bold text-slate-900">
                  {loading ? "—" : totalFiles}
                </p>
              </div>

              <div className="rounded-xl bg-orange-50 p-3 text-orange-600">
                <Paperclip size={24} />
              </div>
            </div>
          </div>
        </div>

        {/* Search */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="relative">
            <Search
              size={19}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
            />

            <input
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by title, description or file name..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-11 pr-11 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-orange-400 focus:bg-white focus:ring-4 focus:ring-orange-50"
            />

            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                aria-label="Clear search"
              >
                <X size={17} />
              </button>
            )}
          </div>
        </div>

        {/* Error message */}
        {error && (
          <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            <ShieldAlert size={19} className="mt-0.5 shrink-0" />

            <div>
              <p className="font-semibold">Unable to complete the request</p>
              <p className="mt-1 break-words">{error}</p>
            </div>
          </div>
        )}

        {/* Loading */}
        {loading ? (
          <div className="flex min-h-64 flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
            <Loader2 size={34} className="animate-spin text-orange-500" />
            <p className="mt-4 text-sm font-medium text-slate-600">
              Loading study materials...
            </p>
          </div>
        ) : filteredMaterials.length === 0 ? (
          /* Empty state */
          <div className="flex min-h-72 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <div className="rounded-2xl bg-orange-50 p-5 text-orange-500">
              <BookOpen size={34} />
            </div>

            <h2 className="mt-5 text-lg font-bold text-slate-800">
              {search
                ? "No matching materials found"
                : "No study materials available"}
            </h2>

            <p className="mt-2 max-w-md text-sm leading-6 text-slate-500">
              {search
                ? "Try another search term."
                : "Your institution has not shared any study documents with your account yet. New resources will appear here when they are published."}
            </p>

            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="mt-4 rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-600"
              >
                Clear Search
              </button>
            )}
          </div>
        ) : (
          /* Material cards */
          <div className="space-y-5">
            {filteredMaterials.map((item) => (
              <article
                key={item.announcement.id}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:border-orange-200"
              >
                <div className="border-b border-slate-100 p-5 sm:p-6">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-orange-50 px-3 py-1 text-xs font-semibold text-orange-700">
                        <BookOpen size={13} />
                        Study Resource
                      </div>

                      <h2 className="text-lg font-bold text-slate-900">
                        {item.announcement.title}
                      </h2>

                      {item.announcement.message && (
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">
                          {item.announcement.message}
                        </p>
                      )}

                      <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarDays size={14} />
                          {formatDate(item.announcement.created_at)}
                        </span>

                        <span className="inline-flex items-center gap-1.5">
                          <Paperclip size={14} />
                          {item.attachments.length}{" "}
                          {item.attachments.length === 1
                            ? "attachment"
                            : "attachments"}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="space-y-3 bg-slate-50/70 p-4 sm:p-5">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Attached Documents
                  </p>

                  {item.attachments.map((attachment) => {
                    const Icon = getFileIcon(
                      attachment.mime_type,
                      attachment.file_name
                    );

                    const isDownloading =
                      downloadingId === attachment.id;

                    return (
                      <div
                        key={attachment.id}
                        className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="shrink-0 rounded-xl bg-orange-50 p-3 text-orange-600">
                            <Icon size={22} />
                          </div>

                          <div className="min-w-0">
                            <p className="break-all text-sm font-semibold text-slate-800">
                              {attachment.file_name}
                            </p>

                            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                              <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold">
                                {getFileType(
                                  attachment.file_name,
                                  attachment.mime_type
                                )}
                              </span>

                              <span>
                                {formatFileSize(attachment.file_size)}
                              </span>

                              <span>·</span>

                              <span>
                                {formatDate(attachment.created_at)}
                              </span>
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => openAttachment(attachment)}
                          disabled={isDownloading || downloadingId !== null}
                          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {isDownloading ? (
                            <>
                              <Loader2 size={16} className="animate-spin" />
                              Preparing...
                            </>
                          ) : (
                            <>
                              <Download size={16} />
                              Open / Download
                              <ExternalLink size={14} />
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </article>
            ))}
          </div>
        )}

        <div className="rounded-xl border border-orange-100 bg-orange-50/60 p-4">
          <p className="text-xs leading-5 text-slate-600">
            <span className="font-semibold text-slate-800">
              Secure documents:
            </span>{" "}
            Study files are stored in a private institution storage bucket.
            Download links are temporary and expire automatically.
          </p>
        </div>
      </div>
    </DashboardLayout>
  );
}
