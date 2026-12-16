
"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { supabase } from "@/lib/supabase";

type Audience = "everyone" | "teachers" | "parents" | "students";
type RecipientType = "teacher" | "parent" | "student";

type Announcement = {
  id: string;
  title: string;
  message: string;
  audience: Audience;
  created_at: string;
  is_published: boolean;
};

type Attachment = {
  id: string;
  announcement_id: string;
  file_name: string;
  file_path: string;
  mime_type: string | null;
  file_size: number;
  download_url?: string;
};

type AnnouncementStats = {
  total: number;
  read: number;
};

const BUCKET = "announcement-attachments";
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_FILES = 10;

const ALLOWED_TYPES = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "image/jpeg",
  "image/png",
  "image/webp",
];

const audienceLabels: Record<Audience, string> = {
  everyone: "Everyone",
  teachers: "Teachers",
  parents: "Parents",
  students: "Students",
};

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
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileIcon(fileName: string) {
  const extension = fileName.split(".").pop()?.toLowerCase();

  if (extension === "pdf") return "📕";
  if (["doc", "docx"].includes(extension ?? "")) return "📘";
  if (["xls", "xlsx"].includes(extension ?? "")) return "📗";
  if (["jpg", "jpeg", "png", "webp"].includes(extension ?? "")) {
    return "🖼️";
  }

  return "📎";
}

function safeFileName(fileName: string) {
  return fileName
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(-120);
}

export default function NotificationsPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [uploadProgress, setUploadProgress] = useState("");

  const [institutionId, setInstitutionId] = useState("");
  const [institutionName, setInstitutionName] = useState("");

  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [audience, setAudience] = useState<Audience>("everyone");
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);

  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [stats, setStats] = useState<Record<string, AnnouncementStats>>({});
  const [attachments, setAttachments] = useState<
    Record<string, Attachment[]>
  >({});

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadAnnouncements = useCallback(
    async (currentInstitutionId: string) => {
      const { data, error: announcementError } = await supabase
        .from("announcements")
        .select("id, title, message, audience, created_at, is_published")
        .eq("institution_id", currentInstitutionId)
        .order("created_at", { ascending: false });

      if (announcementError) throw announcementError;

      const rows = (data ?? []) as Announcement[];
      setAnnouncements(rows);

      if (rows.length === 0) {
        setStats({});
        setAttachments({});
        return;
      }

      const ids = rows.map((item) => item.id);

      const { data: recipientRows, error: recipientError } = await supabase
        .from("announcement_recipients")
        .select("announcement_id, is_read")
        .in("announcement_id", ids);

      if (recipientError) throw recipientError;

      const nextStats: Record<string, AnnouncementStats> = {};

      rows.forEach((item) => {
        nextStats[item.id] = { total: 0, read: 0 };
      });

      (recipientRows ?? []).forEach((recipient) => {
        const itemStats = nextStats[recipient.announcement_id];

        if (itemStats) {
          itemStats.total += 1;
          if (recipient.is_read) itemStats.read += 1;
        }
      });

      setStats(nextStats);

      const { data: attachmentRows, error: attachmentError } = await supabase
        .from("announcement_attachments")
        .select(
          "id, announcement_id, file_name, file_path, mime_type, file_size"
        )
        .in("announcement_id", ids)
        .order("created_at", { ascending: true });

      if (attachmentError) throw attachmentError;

      const nextAttachments: Record<string, Attachment[]> = {};

      for (const row of (attachmentRows ?? []) as Attachment[]) {
        const { data: signedData, error: signedError } = await supabase.storage
          .from(BUCKET)
          .createSignedUrl(row.file_path, 60 * 60);

        nextAttachments[row.announcement_id] ??= [];

        nextAttachments[row.announcement_id].push({
          ...row,
          download_url: signedError ? undefined : signedData?.signedUrl,
        });
      }

      setAttachments(nextAttachments);
    },
    []
  );

  useEffect(() => {
    let active = true;

    async function initialize() {
      try {
        setLoading(true);
        setError("");

        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError || !user) {
          router.replace("/login");
          return;
        }

        const { data: memberships, error: membershipError } = await supabase
          .from("institution_memberships")
          .select("institution_id")
          .eq("user_id", user.id)
          .eq("role", "institution_admin")
          .limit(2);

        if (membershipError) throw membershipError;

        if (!memberships || memberships.length !== 1) {
          throw new Error(
            "Your account must have exactly one institution administrator membership."
          );
        }

        const currentInstitutionId = memberships[0].institution_id;

        const { data: institution, error: institutionError } = await supabase
          .from("institutions")
          .select("name")
          .eq("id", currentInstitutionId)
          .single();

        if (institutionError) throw institutionError;

        if (!active) return;

        setInstitutionId(currentInstitutionId);
        setInstitutionName(institution.name);

        await loadAnnouncements(currentInstitutionId);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load notifications."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    initialize();

    return () => {
      active = false;
    };
  }, [router, loadAnnouncements]);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  };

  const handleFileSelection = (fileList: FileList | null) => {
    if (!fileList) return;

    setError("");
    setSuccess("");

    const incoming = Array.from(fileList);
    const combined = [...selectedFiles];

    for (const file of incoming) {
      if (!ALLOWED_TYPES.includes(file.type)) {
        setError(
          `${file.name}: Unsupported file type. Select PDF, Word, Excel, JPG, PNG, or WEBP.`
        );
        continue;
      }

      if (file.size > MAX_FILE_SIZE) {
        setError(`${file.name}: Maximum file size is 10 MB.`);
        continue;
      }

      if (
        combined.some(
          (existing) =>
            existing.name === file.name &&
            existing.size === file.size &&
            existing.lastModified === file.lastModified
        )
      ) {
        continue;
      }

      if (combined.length >= MAX_FILES) {
        setError(`You can attach a maximum of ${MAX_FILES} files.`);
        break;
      }

      combined.push(file);
    }

    setSelectedFiles(combined);

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const removeSelectedFile = (index: number) => {
    setSelectedFiles((current) =>
      current.filter((_, fileIndex) => fileIndex !== index)
    );
  };

  async function getRecipients(
    selectedAudience: Audience,
    currentInstitutionId: string
  ) {
    const recipients = new Map<string, RecipientType>();

    if (
      selectedAudience === "everyone" ||
      selectedAudience === "teachers"
    ) {
      const { data, error: staffError } = await supabase
        .from("staff")
        .select("user_id")
        .eq("institution_id", currentInstitutionId)
        .eq("is_active", true)
        .not("user_id", "is", null);

      if (staffError) throw staffError;

      (data ?? []).forEach((item) => {
        if (item.user_id && !recipients.has(item.user_id)) {
          recipients.set(item.user_id, "teacher");
        }
      });
    }

    if (
      selectedAudience === "everyone" ||
      selectedAudience === "students"
    ) {
      const { data, error: studentError } = await supabase
        .from("students")
        .select("user_id")
        .eq("institution_id", currentInstitutionId)
        .eq("is_active", true)
        .eq("is_withdrawn", false)
        .not("user_id", "is", null);

      if (studentError) throw studentError;

      (data ?? []).forEach((item) => {
        if (item.user_id && !recipients.has(item.user_id)) {
          recipients.set(item.user_id, "student");
        }
      });
    }

    if (
      selectedAudience === "everyone" ||
      selectedAudience === "parents"
    ) {
      const { data, error: guardianError } = await supabase
        .from("guardians")
        .select("user_id")
        .eq("institution_id", currentInstitutionId)
        .not("user_id", "is", null);

      if (guardianError) throw guardianError;

      (data ?? []).forEach((item) => {
        if (item.user_id && !recipients.has(item.user_id)) {
          recipients.set(item.user_id, "parent");
        }
      });
    }

    return Array.from(recipients.entries()).map(
      ([user_id, recipient_type]) => ({
        user_id,
        recipient_type,
      })
    );
  }

  async function uploadAttachments(
    announcementId: string,
    currentInstitutionId: string,
    userId: string
  ) {
    const uploadedPaths: string[] = [];
    const metadataRecords = [];

    for (let index = 0; index < selectedFiles.length; index++) {
      const file = selectedFiles[index];

      setUploadProgress(
        `Uploading attachment ${index + 1} of ${selectedFiles.length}...`
      );

      const path = `${currentInstitutionId}/${announcementId}/${crypto.randomUUID()}-${safeFileName(file.name)}`;

      const { error: uploadError } = await supabase.storage
        .from(BUCKET)
        .upload(path, file, {
          cacheControl: "3600",
          contentType: file.type,
          upsert: false,
        });

      if (uploadError) {
        await supabase.storage.from(BUCKET).remove(uploadedPaths);
        throw uploadError;
      }

      uploadedPaths.push(path);

      metadataRecords.push({
        announcement_id: announcementId,
        institution_id: currentInstitutionId,
        file_name: file.name,
        file_path: path,
        mime_type: file.type,
        file_size: file.size,
        uploaded_by: userId,
      });
    }

    if (metadataRecords.length > 0) {
      const { error: metadataError } = await supabase
        .from("announcement_attachments")
        .insert(metadataRecords);

      if (metadataError) {
        await supabase.storage.from(BUCKET).remove(uploadedPaths);
        throw metadataError;
      }
    }

    return uploadedPaths;
  }

  const handleSend = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    setError("");
    setSuccess("");

    if (!title.trim() || !message.trim()) {
      setError("Please enter both the announcement title and message.");
      return;
    }

    if (!institutionId) {
      setError("Institution information is not available.");
      return;
    }

    try {
      setSending(true);
      setUploadProgress("");

      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        throw new Error("Your session has expired. Please sign in again.");
      }

      const recipients = await getRecipients(audience, institutionId);

      if (recipients.length === 0) {
        throw new Error(
          "No linked active accounts were found for this audience. Please check the account setup."
        );
      }

      const { data: announcement, error: insertError } = await supabase
        .from("announcements")
        .insert({
          institution_id: institutionId,
          title: title.trim(),
          message: message.trim(),
          audience,
          created_by: user.id,
        })
        .select("id")
        .single();

      if (insertError) throw insertError;

      try {
        await uploadAttachments(announcement.id, institutionId, user.id);

        setUploadProgress("Delivering announcement...");

        const recipientRecords = recipients.map((recipient) => ({
          announcement_id: announcement.id,
          user_id: recipient.user_id,
          recipient_type: recipient.recipient_type,
        }));

        const { error: deliveryError } = await supabase
          .from("announcement_recipients")
          .insert(recipientRecords);

        if (deliveryError) throw deliveryError;
      } catch (deliveryOrUploadError) {
        await supabase
          .from("announcements")
          .delete()
          .eq("id", announcement.id);

        throw deliveryOrUploadError;
      }

      const recipientCount = recipients.length;
      const fileCount = selectedFiles.length;

      setTitle("");
      setMessage("");
      setAudience("everyone");
      setSelectedFiles([]);
      setUploadProgress("");

      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

      setSuccess(
        `Announcement sent successfully to ${recipientCount} account(s). ${fileCount} attachment(s) uploaded.`
      );

      await loadAnnouncements(institutionId);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to send the announcement."
      );
    } finally {
      setSending(false);
      setUploadProgress("");
    }
  };

  const handleDelete = async (announcementId: string) => {
    const confirmed = window.confirm(
      "Are you sure you want to delete this announcement and its attachments?"
    );

    if (!confirmed) return;

    try {
      setError("");
      setSuccess("");

      const { data: fileRows, error: fileError } = await supabase
        .from("announcement_attachments")
        .select("file_path")
        .eq("announcement_id", announcementId);

      if (fileError) throw fileError;

      const paths = (fileRows ?? []).map((item) => item.file_path);

      if (paths.length > 0) {
        const { error: storageError } = await supabase.storage
          .from(BUCKET)
          .remove(paths);

        if (storageError) throw storageError;
      }

      const { error: deleteError } = await supabase
        .from("announcements")
        .delete()
        .eq("id", announcementId)
        .eq("institution_id", institutionId);

      if (deleteError) throw deleteError;

      setSuccess("Announcement and its attachments deleted successfully.");

      await loadAnnouncements(institutionId);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to delete the announcement."
      );
    }
  };

  const totalAnnouncements = announcements.length;

  const totalRecipients = Object.values(stats).reduce(
    (sum, item) => sum + item.total,
    0
  );

  const totalRead = Object.values(stats).reduce(
    (sum, item) => sum + item.read,
    0
  );

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-blue-100 border-t-blue-600" />
          <p className="mt-4 text-sm text-slate-500">
            Loading notifications...
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4 sm:px-8">
        <Image
          src="/edify-logo.png"
          alt="Edify"
          width={160}
          height={55}
          priority
          className="h-12 w-auto object-contain"
        />

        <button
          onClick={handleSignOut}
          className="rounded-lg bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700"
        >
          Sign Out
        </button>
      </header>

      <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
        <Link
          href="/admin"
          className="inline-flex items-center gap-2 text-sm font-semibold text-blue-600 hover:text-blue-800"
        >
          <span>←</span>
          Back to Dashboard
        </Link>

        <div className="mt-6">
          <h1 className="text-2xl font-bold text-slate-800">
            Notifications & Announcements
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Communicate important updates with teachers, parents, and students.
          </p>
          {institutionName && (
            <p className="mt-1 text-xs font-medium text-slate-400">
              {institutionName}
            </p>
          )}
        </div>

        {error && (
          <div className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {success && (
          <div className="mt-6 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
            {success}
          </div>
        )}

        {/* Summary */}
        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Total Announcements</p>
            <p className="mt-2 text-3xl font-bold text-slate-800">
              {totalAnnouncements}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Total Recipients</p>
            <p className="mt-2 text-3xl font-bold text-blue-600">
              {totalRecipients}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Read Notifications</p>
            <p className="mt-2 text-3xl font-bold text-green-600">
              {totalRead}
            </p>
          </div>
        </div>

        {/* Create Announcement */}
        <section className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-6 py-5">
            <h2 className="text-lg font-bold text-slate-800">
              Create Announcement
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Write an important message, attach files, and select recipients.
            </p>
          </div>

          <form onSubmit={handleSend} className="space-y-5 p-6">
            <div>
              <label
                htmlFor="announcement-title"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Announcement Title
              </label>
              <input
                id="announcement-title"
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={150}
                placeholder="Enter announcement title"
                className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                required
              />
            </div>

            <div>
              <label
                htmlFor="announcement-message"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Message
              </label>
              <textarea
                id="announcement-message"
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                rows={5}
                maxLength={5000}
                placeholder="Write your announcement here..."
                className="w-full resize-y rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                required
              />
              <p className="mt-1 text-right text-xs text-slate-400">
                {message.length}/5000 characters
              </p>
            </div>

            {/* Attachments */}
            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-700">
                Attach Files
              </label>

              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  handleFileSelection(event.dataTransfer.files);
                }}
                className="cursor-pointer rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-5 py-8 text-center transition hover:border-blue-400 hover:bg-blue-50"
              >
                <div className="text-3xl">📎</div>
                <p className="mt-3 text-sm font-semibold text-slate-700">
                  Click to browse or drag and drop files here
                </p>
                <p className="mt-2 text-xs text-slate-500">
                  PDF, Word, Excel, JPG, PNG and WEBP
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Maximum 10 MB per file · Up to 10 files
                </p>

                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp"
                  onChange={(event) =>
                    handleFileSelection(event.target.files)
                  }
                  className="hidden"
                />
              </div>

              {selectedFiles.length > 0 && (
                <div className="mt-4 space-y-2">
                  <p className="text-sm font-semibold text-slate-700">
                    Selected files ({selectedFiles.length})
                  </p>

                  {selectedFiles.map((file, index) => (
                    <div
                      key={`${file.name}-${file.lastModified}-${index}`}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="text-xl">
                          {getFileIcon(file.name)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-700">
                            {file.name}
                          </p>
                          <p className="text-xs text-slate-400">
                            {formatFileSize(file.size)}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => removeSelectedFile(index)}
                        disabled={sending}
                        className="shrink-0 rounded-lg px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Audience */}
            <div>
              <label className="mb-3 block text-sm font-semibold text-slate-700">
                Select Recipients
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {(
                  [
                    ["everyone", "Everyone", "All linked accounts"],
                    ["teachers", "Teachers", "Teaching and staff accounts"],
                    ["parents", "Parents", "Guardian accounts"],
                    ["students", "Students", "Student accounts"],
                  ] as [Audience, string, string][]
                ).map(([value, label, description]) => (
                  <button
                    key={value}
                    type="button"
                    disabled={sending}
                    onClick={() => setAudience(value)}
                    className={`rounded-xl border p-4 text-left transition ${
                      audience === value
                        ? "border-blue-500 bg-blue-50 ring-2 ring-blue-100"
                        : "border-slate-200 bg-white hover:border-blue-300"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-slate-800">
                        {label}
                      </span>
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                          audience === value
                            ? "border-blue-600 bg-blue-600 text-white"
                            : "border-slate-300"
                        }`}
                      >
                        {audience === value && (
                          <span className="text-xs">✓</span>
                        )}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-slate-500">
                      {description}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-slate-500">
                Only accounts linked to this institution will receive the
                announcement.
              </p>

              <button
                type="submit"
                disabled={sending}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-7 py-3 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {sending
                  ? uploadProgress || "Sending..."
                  : "Send Announcement"}
                {!sending && <span>→</span>}
              </button>
            </div>
          </form>
        </section>

        {/* Announcement History */}
        <section className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-2 border-b border-slate-100 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-800">
                Announcement History
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                View previously sent announcements, attachments, and read
                status.
              </p>
            </div>

            <button
              type="button"
              onClick={() =>
                loadAnnouncements(institutionId).catch((err) =>
                  setError(
                    err instanceof Error
                      ? err.message
                      : "Unable to refresh announcements."
                  )
                )
              }
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Refresh
            </button>
          </div>

          {announcements.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-blue-50 text-blue-600">
                <span className="text-3xl">🔔</span>
              </div>
              <h3 className="mt-5 text-base font-bold text-slate-800">
                No Announcements Yet
              </h3>
              <p className="mt-2 text-sm text-slate-500">
                Your announcements will appear here after you send your first
                message.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {announcements.map((item) => {
                const itemStats = stats[item.id] ?? {
                  total: 0,
                  read: 0,
                };

                const itemAttachments = attachments[item.id] ?? [];

                return (
                  <div
                    key={item.id}
                    className="flex flex-col gap-4 px-6 py-5"
                  >
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-bold text-slate-800">
                            {item.title}
                          </h3>
                          <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                            {audienceLabels[item.audience]}
                          </span>
                        </div>

                        <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-600">
                          {item.message}
                        </p>

                        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-400">
                          <span>{formatDate(item.created_at)}</span>
                          <span>{itemStats.total} recipient(s)</span>
                          <span className="font-medium text-green-600">
                            {itemStats.read} read
                          </span>
                          <span>
                            {Math.max(
                              itemStats.total - itemStats.read,
                              0
                            )} unread
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDelete(item.id)}
                        className="shrink-0 self-start rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-600 transition hover:bg-red-50"
                      >
                        Delete
                      </button>
                    </div>

                    {itemAttachments.length > 0 && (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                        <p className="mb-3 text-sm font-semibold text-slate-700">
                          Attachments ({itemAttachments.length})
                        </p>

                        <div className="space-y-2">
                          {itemAttachments.map((file) => (
                            <div
                              key={file.id}
                              className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-3"
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                <span className="text-xl">
                                  {getFileIcon(file.file_name)}
                                </span>
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-medium text-slate-700">
                                    {file.file_name}
                                  </p>
                                  <p className="text-xs text-slate-400">
                                    {formatFileSize(file.file_size)}
                                  </p>
                                </div>
                              </div>

                              {file.download_url ? (
                                <a
                                  href={file.download_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="shrink-0 rounded-lg bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                                >
                                  Download
                                </a>
                              ) : (
                                <span className="shrink-0 text-xs text-red-500">
                                  Link unavailable
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
