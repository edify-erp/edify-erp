
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Attachment = {
  id: string;
  file_name: string;
  file_path: string;
  mime_type: string | null;
  file_size: number;
  signed_url?: string | null;
};

type Announcement = {
  id: string;
  institution_id: string;
  title: string;
  message: string;
  audience: string;
  is_published: boolean;
  created_at: string;
  announcement_attachments: Attachment[] | null;
};

type Notification = {
  id: string;
  user_id: string;
  announcement_id: string;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
  announcement: Announcement;
};

type FilterType = "all" | "unread" | "read";

function formatDate(value: string) {
  return new Date(value).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function ParentNotificationsPage() {
  const router = useRouter();

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<FilterType>("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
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

      setCurrentUserId(user.id);

      // Check whether the parent must change their password.
      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("must_change_password")
        .eq("id", user.id)
        .maybeSingle();

      if (profileError) {
        throw profileError;
      }

      if (profile?.must_change_password) {
        router.replace("/change-password");
        return;
      }

      // Confirm that this account has exactly one parent membership.
      const { data: memberships, error: membershipError } = await supabase
        .from("institution_memberships")
        .select("institution_id")
        .eq("user_id", user.id)
        .eq("role", "parent");

      if (membershipError) {
        throw membershipError;
      }

      if (!memberships || memberships.length !== 1) {
        setError(
          "Your parent account could not be verified. Please contact your school administrator."
        );
        setNotifications([]);
        return;
      }

      // Fetch only this parent's published announcements.
      const { data, error: notificationError } = await supabase
        .from("announcement_recipients")
        .select(`
          id,
          user_id,
          announcement_id,
          is_read,
          read_at,
          created_at,
          announcement:announcements!inner (
            id,
            institution_id,
            title,
            message,
            audience,
            is_published,
            created_at,
            announcement_attachments (
              id,
              file_name,
              file_path,
              mime_type,
              file_size
            )
          )
        `)
        .eq("user_id", user.id)
        .eq("announcement.is_published", true)
        .order("created_at", { ascending: false });

      if (notificationError) {
        throw notificationError;
      }

      const rows = (data ?? []) as unknown as {
        id: string;
        user_id: string;
        announcement_id: string;
        is_read: boolean;
        read_at: string | null;
        created_at: string;
        announcement: Announcement | Announcement[];
      }[];

      // Generate secure temporary URLs for private attachments.
      const formatted: Notification[] = await Promise.all(
        rows.map(async (row) => {
          const announcement = Array.isArray(row.announcement)
            ? row.announcement[0]
            : row.announcement;

          const attachments =
            announcement?.announcement_attachments ?? [];

          const secureAttachments = await Promise.all(
            attachments.map(async (attachment) => {
              const { data: signedData, error: signedError } =
                await supabase.storage
                  .from("announcement-attachments")
                  .createSignedUrl(attachment.file_path, 3600);

              if (signedError) {
                console.error(
                  "Unable to create attachment URL:",
                  signedError
                );
              }

              return {
                ...attachment,
                signed_url: signedData?.signedUrl ?? null,
              };
            })
          );

          return {
            id: row.id,
            user_id: row.user_id,
            announcement_id: row.announcement_id,
            is_read: row.is_read,
            read_at: row.read_at,
            created_at: row.created_at,
            announcement: {
              ...announcement,
              announcement_attachments: secureAttachments,
            },
          };
        })
      );

      setNotifications(formatted);
    } catch (err) {
      console.error("Notifications loading error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to load notifications. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const unreadCount = notifications.filter(
    (notification) => !notification.is_read
  ).length;

  const filteredNotifications = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return notifications.filter((notification) => {
      const matchesFilter =
        filter === "all" ||
        (filter === "unread" && !notification.is_read) ||
        (filter === "read" && notification.is_read);

      const matchesSearch =
        !normalizedSearch ||
        notification.announcement.title
          .toLowerCase()
          .includes(normalizedSearch) ||
        notification.announcement.message
          .toLowerCase()
          .includes(normalizedSearch);

      return matchesFilter && matchesSearch;
    });
  }, [notifications, filter, search]);

  const handleOpenNotification = async (
    notification: Notification
  ) => {
    setSelectedId(
      selectedId === notification.id ? null : notification.id
    );

    if (notification.is_read || markingId) return;

    if (!currentUserId) return;

    setMarkingId(notification.id);

    try {
      const readAt = new Date().toISOString();

      const { error: updateError } = await supabase
        .from("announcement_recipients")
        .update({
          is_read: true,
          read_at: readAt,
        })
        .eq("id", notification.id)
        .eq("user_id", currentUserId);

      if (updateError) throw updateError;

      setNotifications((previous) =>
        previous.map((item) =>
          item.id === notification.id
            ? { ...item, is_read: true, read_at: readAt }
            : item
        )
      );
    } catch (err) {
      console.error("Unable to mark notification as read:", err);
      setError(
        "Unable to update notification status. Please try again."
      );
    } finally {
      setMarkingId(null);
    }
  };

  const handleMarkAllRead = async () => {
    if (!currentUserId || unreadCount === 0 || markingAll) return;

    setMarkingAll(true);
    setError("");

    try {
      const readAt = new Date().toISOString();

      const { error: updateError } = await supabase
        .from("announcement_recipients")
        .update({
          is_read: true,
          read_at: readAt,
        })
        .eq("user_id", currentUserId)
        .eq("is_read", false);

      if (updateError) throw updateError;

      setNotifications((previous) =>
        previous.map((item) => ({
          ...item,
          is_read: true,
          read_at: item.read_at ?? readAt,
        }))
      );
    } catch (err) {
      console.error("Unable to mark all notifications as read:", err);
      setError("Unable to mark all notifications as read.");
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Page heading */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href="/parent"
            className="mb-3 inline-flex items-center gap-2 text-sm font-semibold text-green-700 hover:text-green-900"
          >
            <span aria-hidden="true">←</span>
            Back to Dashboard
          </Link>

          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Notifications
          </h1>

          <p className="mt-1 text-sm text-slate-500">
            School announcements and important updates.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadNotifications()}
          disabled={loading}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-50"
        >
          <span aria-hidden="true">↻</span>
          Refresh
        </button>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">
            Total Notifications
          </p>
          <p className="mt-2 text-3xl font-extrabold text-slate-900">
            {notifications.length}
          </p>
        </div>

        <div className="rounded-2xl border border-green-100 bg-green-50 p-5 shadow-sm">
          <p className="text-sm font-medium text-green-700">
            Unread Notifications
          </p>
          <p className="mt-2 text-3xl font-extrabold text-green-800">
            {unreadCount}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm font-medium text-slate-500">
            Read Notifications
          </p>
          <p className="mt-2 text-3xl font-extrabold text-slate-900">
            {notifications.length - unreadCount}
          </p>
        </div>
      </div>

      {/* Notification list */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 p-4 sm:p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                School Updates
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Your announcements and messages.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void handleMarkAllRead()}
              disabled={unreadCount === 0 || markingAll || loading}
              className="inline-flex h-10 items-center justify-center rounded-xl bg-green-700 px-4 text-sm font-semibold text-white transition hover:bg-green-800 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {markingAll ? "Updating..." : "Mark all as read"}
            </button>
          </div>

          <div className="mt-5 flex flex-col gap-3 sm:flex-row">
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search announcements..."
              className="h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-green-500 focus:bg-white focus:ring-2 focus:ring-green-100"
            />

            <div className="flex rounded-xl bg-slate-100 p-1">
              {(
                [
                  ["all", "All"],
                  ["unread", "Unread"],
                  ["read", "Read"],
                ] as [FilterType, string][]
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setFilter(value)}
                  className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
                    filter === value
                      ? "bg-white text-green-800 shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {error && (
          <div className="m-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex min-h-64 flex-col items-center justify-center gap-3 p-8">
            <div className="h-9 w-9 animate-spin rounded-full border-4 border-green-100 border-t-green-700" />
            <p className="text-sm font-medium text-slate-500">
              Loading notifications...
            </p>
          </div>
        ) : filteredNotifications.length === 0 ? (
          <div className="flex min-h-64 flex-col items-center justify-center px-6 py-12 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-green-50 text-3xl">
              🔔
            </div>

            <h3 className="mt-4 text-lg font-bold text-slate-800">
              {notifications.length === 0
                ? "No notifications yet"
                : "No matching notifications"}
            </h3>

            <p className="mt-2 max-w-sm text-sm leading-6 text-slate-500">
              {notifications.length === 0
                ? "School announcements and important updates addressed to you will appear here."
                : "Try another filter or search for a different announcement."}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredNotifications.map((notification) => {
              const announcement = notification.announcement;

              // FIX: Always use an array, even when the database returns null.
              const attachments =
                announcement.announcement_attachments ?? [];

              const isExpanded = selectedId === notification.id;

              return (
                <article
                  key={notification.id}
                  className={`transition ${
                    !notification.is_read
                      ? "bg-green-50/50"
                      : "bg-white"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      void handleOpenNotification(notification)
                    }
                    className="flex w-full items-start gap-3 p-4 text-left transition hover:bg-slate-50 sm:gap-4 sm:p-5"
                  >
                    <div
                      className={`mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-xl ${
                        notification.is_read
                          ? "bg-slate-100"
                          : "bg-green-100"
                      }`}
                    >
                      📢
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-slate-900 sm:text-base">
                          {announcement.title}
                        </h3>

                        {!notification.is_read && (
                          <span className="rounded-full bg-green-100 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-green-800">
                            New
                          </span>
                        )}
                      </div>

                      <p className="mt-1 line-clamp-2 text-sm leading-6 text-slate-600">
                        {announcement.message}
                      </p>

                      <p className="mt-2 text-xs font-medium text-slate-400">
                        {formatDate(notification.created_at)}
                      </p>
                    </div>

                    <span className="mt-2 shrink-0 text-slate-400">
                      {isExpanded ? "▲" : "▼"}
                    </span>
                  </button>

                  {isExpanded && (
                    <div className="border-t border-slate-100 bg-white px-4 py-5 sm:px-5 sm:pl-20">
                      <div className="whitespace-pre-wrap text-sm leading-7 text-slate-700">
                        {announcement.message}
                      </div>

                      {/* Attachments */}
                      {attachments.length > 0 && (
                        <div className="mt-5">
                          <h4 className="mb-3 text-sm font-bold text-slate-800">
                            Attachments
                          </h4>

                          <div className="space-y-2">
                            {attachments.map((attachment) => (
                              <div
                                key={attachment.id}
                                className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center sm:justify-between"
                              >
                                <div className="flex min-w-0 items-center gap-3">
                                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-lg">
                                    📎
                                  </div>

                                  <div className="min-w-0">
                                    <p className="break-all text-sm font-semibold text-slate-800">
                                      {attachment.file_name}
                                    </p>

                                    <p className="mt-1 text-xs text-slate-400">
                                      {formatFileSize(
                                        Number(attachment.file_size)
                                      )}
                                    </p>
                                  </div>
                                </div>

                                {attachment.signed_url ? (
                                  <a
                                    href={attachment.signed_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg bg-green-700 px-4 text-xs font-bold text-white transition hover:bg-green-800"
                                  >
                                    Open File ↗
                                  </a>
                                ) : (
                                  <span className="text-xs font-medium text-red-600">
                                    File unavailable
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                        <p className="text-xs text-slate-400">
                          {notification.read_at
                            ? `Read on ${formatDate(notification.read_at)}`
                            : markingId === notification.id
                              ? "Updating read status..."
                              : "Opened"}
                        </p>

                        <button
                          type="button"
                          onClick={() => setSelectedId(null)}
                          className="text-sm font-semibold text-green-700 hover:text-green-900"
                        >
                          Close
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
