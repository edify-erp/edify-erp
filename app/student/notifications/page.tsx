
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bell,
  Check,
  CheckCheck,
  Clock,
  Download,
  FileText,
  Loader2,
  Search,
  X,
} from "lucide-react";
import DashboardLayout from "@/app/components/dashboard/DashboardLayout";
import type { DashboardMenuGroup } from "@/app/components/dashboard/DashboardSidebar";
import { supabase } from "@/lib/supabase";

type Announcement = {
  id: string;
  institution_id: string;
  title: string;
  message: string;
  audience: string;
  is_published: boolean;
  created_at: string;
};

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
  file_size: number | null;
};

type NotificationItem = {
  announcement: Announcement;
  recipient: Recipient;
  attachments: Attachment[];
};

type Student = {
  id: string;
  institution_id: string;
  full_name: string;
};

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
  return new Date(value).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatFileSize(bytes: number | null) {
  if (!bytes || bytes <= 0) return "File";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function StudentNotificationsPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [student, setStudent] = useState<Student | null>(null);
  const [userName, setUserName] = useState("Student");
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [filter, setFilter] = useState<"all" | "unread" | "read">("all");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<NotificationItem | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [openingFileId, setOpeningFileId] = useState<string | null>(null);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    window.location.href = "/login";
  }, []);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        window.location.href = "/login";
        return;
      }

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("full_name, must_change_password")
        .eq("id", user.id)
        .maybeSingle();

      if (profileError) throw profileError;

      if (profile?.must_change_password) {
        window.location.href = "/change-password";
        return;
      }

      setUserName(profile?.full_name || user.email || "Student");

      const { data: memberships, error: membershipError } = await supabase
        .from("institution_memberships")
        .select("institution_id, role")
        .eq("user_id", user.id)
        .eq("role", "college_student");

      if (membershipError) throw membershipError;

      if (!memberships || memberships.length !== 1) {
        throw new Error("Your student account does not have exactly one valid institution membership.");
      }

      const institutionId = memberships[0].institution_id;

      const { data: studentData, error: studentError } = await supabase
        .from("students")
        .select("id, institution_id, full_name, is_active")
        .eq("institution_id", institutionId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (studentError) throw studentError;

      if (!studentData || !studentData.is_active) {
        throw new Error("Your active student record could not be found.");
      }

      setStudent({
        id: studentData.id,
        institution_id: studentData.institution_id,
        full_name: studentData.full_name,
      });

      const { data: recipientRows, error: recipientError } = await supabase
        .from("announcement_recipients")
        .select("id, announcement_id, user_id, recipient_type, is_read, read_at, created_at")
        .eq("user_id", user.id)
        .eq("recipient_type", "student")
        .order("created_at", { ascending: false });

      if (recipientError) throw recipientError;

      const recipients = (recipientRows || []) as Recipient[];

      if (recipients.length === 0) {
        setNotifications([]);
        setLoading(false);
        return;
      }

      const announcementIds = [
        ...new Set(recipients.map((recipient) => recipient.announcement_id)),
      ];

      const { data: announcementRows, error: announcementError } = await supabase
        .from("announcements")
        .select("id, institution_id, title, message, audience, is_published, created_at")
        .eq("institution_id", institutionId)
        .eq("is_published", true)
        .in("id", announcementIds)
        .order("created_at", { ascending: false });

      if (announcementError) throw announcementError;

      const announcements = (announcementRows || []) as Announcement[];

      if (announcements.length === 0) {
        setNotifications([]);
        setLoading(false);
        return;
      }

      const visibleIds = announcements.map((announcement) => announcement.id);

      const { data: attachmentRows, error: attachmentError } = await supabase
        .from("announcement_attachments")
        .select("id, announcement_id, institution_id, file_name, file_path, mime_type, file_size")
        .eq("institution_id", institutionId)
        .in("announcement_id", visibleIds);

      if (attachmentError) throw attachmentError;

      const attachmentList = (attachmentRows || []) as Attachment[];

      const items: NotificationItem[] = recipients
        .filter((recipient) => visibleIds.includes(recipient.announcement_id))
        .map((recipient) => {
          const announcement = announcements.find(
            (item) => item.id === recipient.announcement_id
          )!;

          return {
            announcement,
            recipient,
            attachments: attachmentList.filter(
              (attachment) => attachment.announcement_id === announcement.id
            ),
          };
        });

      setNotifications(items);
    } catch (err) {
      console.error("Student notifications error:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load notifications. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const unreadCount = useMemo(
    () => notifications.filter((item) => !item.recipient.is_read).length,
    [notifications]
  );

  const readCount = notifications.length - unreadCount;

  const filteredNotifications = useMemo(() => {
    const term = search.trim().toLowerCase();

    return notifications.filter((item) => {
      const isRead = item.recipient.is_read;

      if (filter === "unread" && isRead) return false;
      if (filter === "read" && !isRead) return false;

      if (!term) return true;

      return (
        item.announcement.title.toLowerCase().includes(term) ||
        item.announcement.message.toLowerCase().includes(term) ||
        item.attachments.some((file) =>
          file.file_name.toLowerCase().includes(term)
        )
      );
    });
  }, [notifications, filter, search]);

  const markAsRead = async (item: NotificationItem) => {
    if (item.recipient.is_read) return;

    setUpdatingId(item.recipient.id);

    try {
      const readAt = new Date().toISOString();

      const { data, error: updateError } = await supabase
        .from("announcement_recipients")
        .update({ is_read: true, read_at: readAt })
        .eq("id", item.recipient.id)
        .eq("user_id", item.recipient.user_id)
        .select("id, is_read, read_at")
        .maybeSingle();

      if (updateError) throw updateError;

      if (!data) {
        throw new Error("Could not update this notification. Please check your access.");
      }

      setNotifications((current) =>
        current.map((notification) =>
          notification.recipient.id === item.recipient.id
            ? {
                ...notification,
                recipient: {
                  ...notification.recipient,
                  is_read: true,
                  read_at: readAt,
                },
              }
            : notification
        )
      );

      setSelected((current) =>
        current?.recipient.id === item.recipient.id
          ? {
              ...current,
              recipient: {
                ...current.recipient,
                is_read: true,
                read_at: readAt,
              },
            }
          : current
      );
    } catch (err) {
      console.error("Mark notification as read error:", err);
      alert(
        err instanceof Error
          ? err.message
          : "Unable to mark notification as read."
      );
    } finally {
      setUpdatingId(null);
    }
  };

  const openNotification = async (item: NotificationItem) => {
    setSelected(item);

    if (!item.recipient.is_read) {
      await markAsRead(item);
    }
  };

  const openAttachment = async (attachment: Attachment) => {
    setOpeningFileId(attachment.id);

    try {
      const { data, error: storageError } = await supabase.storage
        .from("announcement-attachments")
        .createSignedUrl(attachment.file_path, 300);

      if (storageError) throw storageError;
      if (!data?.signedUrl) throw new Error("Unable to generate the file link.");

      window.open(data.signedUrl, "_blank", "noopener,noreferrer");
    } catch (err) {
      console.error("Open announcement attachment error:", err);
      alert(
        err instanceof Error
          ? err.message
          : "Unable to open this attachment."
      );
    } finally {
      setOpeningFileId(null);
    }
  };

  const markAllAsRead = async () => {
    const unread = notifications.filter((item) => !item.recipient.is_read);
    if (unread.length === 0) return;

    setUpdatingId("all");

    try {
      const readAt = new Date().toISOString();
      const ids = unread.map((item) => item.recipient.id);

      const { data, error: updateError } = await supabase
        .from("announcement_recipients")
        .update({ is_read: true, read_at: readAt })
        .eq("user_id", (await supabase.auth.getUser()).data.user?.id || "")
        .in("id", ids)
        .select("id");

      if (updateError) throw updateError;

      const updatedIds = new Set((data || []).map((row) => row.id));

      setNotifications((current) =>
        current.map((item) =>
          updatedIds.has(item.recipient.id)
            ? {
                ...item,
                recipient: {
                  ...item.recipient,
                  is_read: true,
                  read_at: readAt,
                },
              }
            : item
        )
      );

      setSelected((current) =>
        current && updatedIds.has(current.recipient.id)
          ? {
              ...current,
              recipient: {
                ...current.recipient,
                is_read: true,
                read_at: readAt,
              },
            }
          : current
      );
    } catch (err) {
      console.error("Mark all notifications as read error:", err);
      alert(
        err instanceof Error
          ? err.message
          : "Unable to mark notifications as read."
      );
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <DashboardLayout
      portalLabel="STUDENT PORTAL"
      userName={userName}
      groups={menuGroups}
      onSignOut={signOut}
      theme="student"
    >
      <div className="mx-auto w-full max-w-7xl space-y-6 pb-10">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-orange-100 text-orange-700">
                <Bell size={22} />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                  Notifications
                </h1>
                <p className="text-sm text-slate-500">
                  School announcements and important updates
                </p>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={markAllAsRead}
            disabled={unreadCount === 0 || updatingId === "all"}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-orange-200 bg-white px-4 py-2.5 text-sm font-semibold text-orange-700 transition hover:bg-orange-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {updatingId === "all" ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <CheckCheck size={16} />
            )}
            Mark all as read
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">Total notifications</p>
            <p className="mt-2 text-3xl font-bold text-slate-900">
              {notifications.length}
            </p>
            <p className="mt-1 text-xs text-slate-400">All published updates</p>
          </div>

          <div className="rounded-2xl border border-orange-200 bg-orange-50/60 p-5 shadow-sm">
            <p className="text-sm font-medium text-orange-700">Unread</p>
            <p className="mt-2 text-3xl font-bold text-orange-700">
              {unreadCount}
            </p>
            <p className="mt-1 text-xs text-orange-600">Require your attention</p>
          </div>

          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5 shadow-sm">
            <p className="text-sm font-medium text-emerald-700">Read</p>
            <p className="mt-2 text-3xl font-bold text-emerald-700">
              {readCount}
            </p>
            <p className="mt-1 text-xs text-emerald-600">Already viewed</p>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative w-full lg:max-w-md">
              <Search
                size={18}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search notifications..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-4 text-sm outline-none transition focus:border-orange-400 focus:bg-white focus:ring-2 focus:ring-orange-100"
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
                  className={`rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                    filter === value
                      ? "bg-orange-600 text-white shadow-sm"
                      : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {label}
                  {value === "unread" && unreadCount > 0 && (
                    <span className="ml-2 rounded-full bg-white/20 px-2 py-0.5 text-xs">
                      {unreadCount}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex min-h-64 items-center justify-center rounded-2xl border border-slate-200 bg-white">
            <div className="text-center">
              <Loader2 className="mx-auto animate-spin text-orange-600" size={30} />
              <p className="mt-3 text-sm text-slate-500">
                Loading notifications...
              </p>
            </div>
          </div>
        ) : filteredNotifications.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
              <Bell size={25} />
            </div>
            <h2 className="mt-4 text-lg font-bold text-slate-800">
              {search || filter !== "all"
                ? "No matching notifications"
                : "You're all caught up"}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {search || filter !== "all"
                ? "Try changing your search or filter."
                : "New school announcements will appear here."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {filteredNotifications.map((item) => {
              const isUnread = !item.recipient.is_read;

              return (
                <button
                  key={item.recipient.id}
                  type="button"
                  onClick={() => void openNotification(item)}
                  className={`w-full rounded-2xl border p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${
                    isUnread
                      ? "border-orange-200 bg-orange-50/40"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  <div className="flex items-start gap-4">
                    <div
                      className={`mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                        isUnread
                          ? "bg-orange-100 text-orange-700"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      <Bell size={20} />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-bold text-slate-900">
                          {item.announcement.title}
                        </h3>
                        {isUnread ? (
                          <span className="rounded-full bg-orange-100 px-2.5 py-1 text-xs font-semibold text-orange-700">
                            Unread
                          </span>
                        ) : (
                          <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                            Read
                          </span>
                        )}
                      </div>

                      <p className="mt-2 line-clamp-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">
                        {item.announcement.message}
                      </p>

                      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1.5">
                          <Clock size={13} />
                          {formatDate(item.announcement.created_at)}
                        </span>
                        {item.attachments.length > 0 && (
                          <span className="inline-flex items-center gap-1.5">
                            <FileText size={13} />
                            {item.attachments.length} attachment
                            {item.attachments.length === 1 ? "" : "s"}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="hidden shrink-0 sm:block">
                      {isUnread ? (
                        <span className="mt-2 block h-2.5 w-2.5 rounded-full bg-orange-500" />
                      ) : (
                        <Check size={17} className="mt-1 text-emerald-600" />
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {selected && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm"
            onClick={() => setSelected(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="notification-title"
              className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="sticky top-0 flex items-start justify-between gap-4 border-b border-slate-200 bg-white p-5">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-orange-700">
                    <Bell size={20} />
                  </div>
                  <div>
                    <h2
                      id="notification-title"
                      className="text-lg font-bold text-slate-900"
                    >
                      {selected.announcement.title}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      {formatDate(selected.announcement.created_at)}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  aria-label="Close notification"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="space-y-6 p-5">
                <div className="whitespace-pre-wrap break-words text-sm leading-7 text-slate-700">
                  {selected.announcement.message}
                </div>

                {selected.attachments.length > 0 && (
                  <div>
                    <h3 className="mb-3 text-sm font-bold text-slate-900">
                      Attachments
                    </h3>
                    <div className="space-y-2">
                      {selected.attachments.map((attachment) => (
                        <div
                          key={attachment.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                              <FileText size={19} />
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-800">
                                {attachment.file_name}
                              </p>
                              <p className="text-xs text-slate-500">
                                {formatFileSize(attachment.file_size)}
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => void openAttachment(attachment)}
                            disabled={openingFileId === attachment.id}
                            className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-orange-600 px-3 py-2 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
                          >
                            {openingFileId === attachment.id ? (
                              <Loader2 size={14} className="animate-spin" />
                            ) : (
                              <Download size={14} />
                            )}
                            Open
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                  <span className="text-xs text-slate-500">
                    {selected.recipient.is_read
                      ? `Read${selected.recipient.read_at ? ` on ${formatDate(selected.recipient.read_at)}` : ""}`
                      : "Marked as unread"}
                  </span>

                  <button
                    type="button"
                    onClick={() => setSelected(null)}
                    className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
