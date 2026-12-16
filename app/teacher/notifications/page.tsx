
"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

const BUCKET = "announcement-attachments";

type Recipient = {
  id: string;
  announcement_id: string;
  user_id: string;
  recipient_type: string;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
};

type Attachment = {
  id: string;
  announcement_id: string;
  institution_id: string;
  file_name: string;
  file_path: string;
  mime_type: string | null;
  file_size: number;
  created_at: string;
};

type Announcement = {
  id: string;
  institution_id: string;
  title: string;
  message: string;
  audience: string;
  is_published: boolean;
  created_by: string;
  created_at: string;
  updated_at: string;
  recipient_id: string;
  is_read: boolean;
  read_at: string | null;
  attachments: Attachment[];
};

function formatDate(value: string | null) {
  if (!value) return "Date not available";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "Date not available";

  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileIcon(mimeType: string | null, fileName: string) {
  const name = fileName.toLowerCase();

  if (mimeType?.includes("pdf") || name.endsWith(".pdf")) return "PDF";
  if (mimeType?.startsWith("image/")) return "IMG";
  if (name.endsWith(".doc") || name.endsWith(".docx")) return "DOC";
  if (name.endsWith(".xls") || name.endsWith(".xlsx")) return "XLS";

  return "FILE";
}

export default function TeacherNotificationsPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [openingAttachment, setOpeningAttachment] = useState<string | null>(
    null
  );

  const [teacherName, setTeacherName] = useState("Teacher");
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "unread" | "read">("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      setSuccess("");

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
        throw new Error("Teacher institution membership was not found.");
      }

      const institutionId = membership.institution_id;

      const { data: staff, error: staffError } = await supabase
        .from("staff")
        .select("id,full_name,is_active")
        .eq("institution_id", institutionId)
        .eq("user_id", user.id)
        .eq("is_active", true)
        .maybeSingle();

      if (staffError) throw staffError;

      if (!staff) {
        throw new Error(
          "Your active teacher profile could not be found. Please contact your administrator."
        );
      }

      setTeacherName(
        staff.full_name || profile?.full_name || "Teacher"
      );

      // Fetch only announcement recipient records belonging to this teacher.
      const { data: recipientRows, error: recipientError } = await supabase
        .from("announcement_recipients")
        .select(
          "id,announcement_id,user_id,recipient_type,is_read,read_at,created_at"
        )
        .eq("user_id", user.id)
        .eq("recipient_type", "teacher")
        .order("created_at", { ascending: false });

      if (recipientError) throw recipientError;

      const recipients = (recipientRows || []) as Recipient[];

      if (recipients.length === 0) {
        setAnnouncements([]);
        return;
      }

      const announcementIds = [
        ...new Set(recipients.map((item) => item.announcement_id)),
      ];

      const { data: announcementRows, error: announcementError } =
        await supabase
          .from("announcements")
          .select(
            "id,institution_id,title,message,audience,is_published,created_by,created_at,updated_at"
          )
          .eq("institution_id", institutionId)
          .eq("is_published", true)
          .in("id", announcementIds)
          .order("created_at", { ascending: false });

      if (announcementError) throw announcementError;

      const publishedAnnouncements = announcementRows || [];

      if (publishedAnnouncements.length === 0) {
        setAnnouncements([]);
        return;
      }

      const publishedIds = publishedAnnouncements.map((item) => item.id);

      const { data: attachmentRows, error: attachmentError } = await supabase
        .from("announcement_attachments")
        .select(
          "id,announcement_id,institution_id,file_name,file_path,mime_type,file_size,created_at"
        )
        .eq("institution_id", institutionId)
        .in("announcement_id", publishedIds)
        .order("created_at", { ascending: true });

      if (attachmentError) throw attachmentError;

      const mappedAnnouncements: Announcement[] =
        publishedAnnouncements.map((item) => {
          const recipient = recipients.find(
            (row) => row.announcement_id === item.id
          );

          return {
            ...item,
            recipient_id: recipient?.id || "",
            is_read: recipient?.is_read ?? false,
            read_at: recipient?.read_at ?? null,
            attachments: ((attachmentRows || []) as Attachment[]).filter(
              (attachment) => attachment.announcement_id === item.id
            ),
          };
        });

      setAnnouncements(mappedAnnouncements);
    } catch (err: unknown) {
      console.error("Teacher Notifications load error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to load Teacher Notifications."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredAnnouncements = useMemo(() => {
    const query = search.trim().toLowerCase();

    return announcements.filter((item) => {
      const matchesSearch =
        !query ||
        item.title.toLowerCase().includes(query) ||
        item.message.toLowerCase().includes(query) ||
        item.audience.toLowerCase().includes(query);

      const matchesFilter =
        filter === "all" ||
        (filter === "unread" && !item.is_read) ||
        (filter === "read" && item.is_read);

      return matchesSearch && matchesFilter;
    });
  }, [announcements, search, filter]);

  const unreadCount = announcements.filter(
    (item) => !item.is_read
  ).length;

  const readCount = announcements.filter(
    (item) => item.is_read
  ).length;

  const totalAttachments = announcements.reduce(
    (total, item) => total + item.attachments.length,
    0
  );

  async function markAsRead(item: Announcement) {
    if (item.is_read || markingId) return;

    try {
      setError("");
      setSuccess("");
      setMarkingId(item.id);

      const readAt = new Date().toISOString();

      const { error: updateError } = await supabase
        .from("announcement_recipients")
        .update({
          is_read: true,
          read_at: readAt,
        })
        .eq("id", item.recipient_id)
        .eq("user_id", (await supabase.auth.getUser()).data.user?.id);

      if (updateError) throw updateError;

      setAnnouncements((previous) =>
        previous.map((announcement) =>
          announcement.id === item.id
            ? {
                ...announcement,
                is_read: true,
                read_at: readAt,
              }
            : announcement
        )
      );

      setSuccess("Announcement marked as read.");
    } catch (err: unknown) {
      console.error("Mark announcement as read error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to update announcement read status."
      );
    } finally {
      setMarkingId(null);
    }
  }

  async function openAttachment(attachment: Attachment) {
    try {
      setError("");
      setOpeningAttachment(attachment.id);

      const { data, error: signedUrlError } = await supabase.storage
        .from(BUCKET)
        .createSignedUrl(attachment.file_path, 60);

      if (signedUrlError) throw signedUrlError;

      window.open(data.signedUrl, "_blank", "noopener,noreferrer");
    } catch (err: unknown) {
      console.error("Announcement attachment error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to open this attachment."
      );
    } finally {
      setOpeningAttachment(null);
    }
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          <p className="mt-4 text-sm font-medium text-slate-600">
            Loading Notifications...
          </p>
        </div>
      </div>
    );
  }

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

          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Notifications & Announcements
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              View important announcements shared by your institution.
            </p>
          </div>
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

        <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Teacher
              </p>
              <h2 className="mt-1 text-xl font-bold text-slate-900">
                {teacherName}
              </h2>
            </div>

            <div className="grid grid-cols-3 gap-3 sm:min-w-[420px]">
              <div className="rounded-xl bg-blue-50 px-3 py-3">
                <p className="text-xs font-semibold text-blue-600">
                  Total
                </p>
                <p className="mt-1 text-2xl font-bold text-blue-900">
                  {announcements.length}
                </p>
              </div>

              <div className="rounded-xl bg-amber-50 px-3 py-3">
                <p className="text-xs font-semibold text-amber-700">
                  Unread
                </p>
                <p className="mt-1 text-2xl font-bold text-amber-900">
                  {unreadCount}
                </p>
              </div>

              <div className="rounded-xl bg-green-50 px-3 py-3">
                <p className="text-xs font-semibold text-green-700">
                  Read
                </p>
                <p className="mt-1 text-2xl font-bold text-green-900">
                  {readCount}
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative flex-1">
              <input
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search announcements..."
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["all", "All"],
                  ["unread", "Unread"],
                  ["read", "Read"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setFilter(value)}
                  className={`rounded-lg px-4 py-2.5 text-sm font-semibold transition ${
                    filter === value
                      ? "bg-blue-600 text-white"
                      : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {label}
                </button>
              ))}

              <button
                type="button"
                onClick={loadData}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
              >
                Refresh
              </button>
            </div>
          </div>
        </section>

        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Your Announcements
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {filteredAnnouncements.length} announcement
              {filteredAnnouncements.length === 1 ? "" : "s"} found
              {" · "}
              {totalAttachments} attachment
              {totalAttachments === 1 ? "" : "s"}
            </p>
          </div>
        </div>

        {filteredAnnouncements.length === 0 ? (
          <section className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-14 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-blue-50 text-2xl">
              <span aria-hidden="true">🔔</span>
            </div>

            <h3 className="mt-4 text-lg font-bold text-slate-900">
              {announcements.length === 0
                ? "No Announcements Yet"
                : "No Matching Announcements"}
            </h3>

            <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
              {announcements.length === 0
                ? "Announcements shared with you by your institution will appear here."
                : "Try changing your search or selecting a different filter."}
            </p>

            {announcements.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setFilter("all");
                }}
                className="mt-5 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Clear Filters
              </button>
            )}
          </section>
        ) : (
          <div className="space-y-4">
            {filteredAnnouncements.map((item) => {
              const expanded = expandedId === item.id;

              return (
                <article
                  key={item.id}
                  className={`overflow-hidden rounded-2xl border bg-white shadow-sm transition ${
                    item.is_read
                      ? "border-slate-200"
                      : "border-blue-200"
                  }`}
                >
                  <div className="p-5 sm:p-6">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="mb-3 flex flex-wrap items-center gap-2">
                          {item.is_read ? (
                            <span className="rounded-full bg-green-50 px-3 py-1 text-xs font-semibold text-green-700">
                              Read
                            </span>
                          ) : (
                            <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                              Unread
                            </span>
                          )}

                          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold capitalize text-slate-600">
                            {item.audience}
                          </span>
                        </div>

                        <h3 className="text-lg font-bold text-slate-900">
                          {item.title}
                        </h3>

                        <p className="mt-2 text-xs text-slate-500">
                          Published: {formatDate(item.created_at)}
                        </p>

                        <p
                          className={`mt-4 whitespace-pre-wrap break-words text-sm leading-7 text-slate-600 ${
                            expanded ? "" : "line-clamp-3"
                          }`}
                        >
                          {item.message}
                        </p>

                        {item.message.length > 220 && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedId(expanded ? null : item.id)
                            }
                            className="mt-2 text-sm font-semibold text-blue-600 hover:text-blue-800"
                          >
                            {expanded ? "Show less" : "Read full announcement"}
                          </button>
                        )}
                      </div>

                      {!item.is_read && (
                        <button
                          type="button"
                          disabled={markingId === item.id}
                          onClick={() => markAsRead(item)}
                          className="shrink-0 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {markingId === item.id
                            ? "Updating..."
                            : "Mark as Read"}
                        </button>
                      )}
                    </div>

                    {item.attachments.length > 0 && (
                      <div className="mt-5 border-t border-slate-100 pt-5">
                        <h4 className="mb-3 text-sm font-semibold text-slate-800">
                          Attachments ({item.attachments.length})
                        </h4>

                        <div className="grid gap-3 sm:grid-cols-2">
                          {item.attachments.map((attachment) => (
                            <div
                              key={attachment.id}
                              className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3"
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-100 text-xs font-bold text-blue-700">
                                  {getFileIcon(
                                    attachment.mime_type,
                                    attachment.file_name
                                  )}
                                </div>

                                <div className="min-w-0">
                                  <p className="truncate text-sm font-semibold text-slate-800">
                                    {attachment.file_name}
                                  </p>
                                  <p className="mt-1 text-xs text-slate-500">
                                    {formatFileSize(
                                      Number(attachment.file_size)
                                    )}
                                  </p>
                                </div>
                              </div>

                              <button
                                type="button"
                                disabled={
                                  openingAttachment === attachment.id
                                }
                                onClick={() => openAttachment(attachment)}
                                className="shrink-0 rounded-lg border border-blue-200 bg-white px-3 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-50 disabled:opacity-60"
                              >
                                {openingAttachment === attachment.id
                                  ? "Opening..."
                                  : "Download"}
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {item.is_read && item.read_at && (
                      <p className="mt-4 text-xs text-slate-400">
                        Read on {formatDate(item.read_at)}
                      </p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <div className="mt-8 flex justify-center">
          <p className="text-xs text-slate-400">
            Edify · Teacher Notifications
          </p>
        </div>
      </main>
    </div>
  );
}
