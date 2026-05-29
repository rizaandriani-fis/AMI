"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  subscribeItems,
  addItem,
  updateItem,
  deleteItem,
  type Item,
} from "@/lib/firestore";

const inputClass =
  "h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none transition-all placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50";
const cardClass =
  "rounded-xl border border-border bg-card text-card-foreground p-6 shadow-sm";

export default function PocPage() {
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 p-6">
      <header>
        <h1 className="text-xl font-semibold">Firebase + Google Drive PoC</h1>
        <p className="text-sm text-muted-foreground">
          Firestore CRUD (client SDK) and Drive upload (server route).
        </p>
      </header>
      <FirestoreCard />
      <DriveCard />
    </main>
  );
}

function FirestoreCard() {
  const [items, setItems] = useState<Item[]>([]);
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => subscribeItems(setItems), []);

  function resetForm() {
    setTitle("");
    setNote("");
    setEditingId(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    setError(null);
    try {
      if (editingId) {
        await updateItem(editingId, { title, note });
      } else {
        await addItem({ title, note });
      }
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Write failed");
    } finally {
      setBusy(false);
    }
  }

  function startEdit(item: Item) {
    setEditingId(item.id);
    setTitle(item.title);
    setNote(item.note);
  }

  async function handleDelete(id: string) {
    setError(null);
    try {
      await deleteItem(id);
      if (editingId === id) resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    }
  }

  return (
    <section className={cardClass}>
      <h2 className="mb-4 text-base font-medium">Firestore CRUD — items</h2>

      <form onSubmit={handleSubmit} className="flex flex-col gap-2">
        <input
          className={inputClass}
          placeholder="Title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <textarea
          className={`${inputClass} h-16 py-1.5`}
          placeholder="Note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <div className="flex gap-2">
          <Button type="submit" size="sm" disabled={busy || !title.trim()}>
            {editingId ? "Save" : "Add"}
          </Button>
          {editingId && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={resetForm}
            >
              Cancel
            </Button>
          )}
        </div>
      </form>

      {error && <p className="mt-2 text-sm text-destructive">{error}</p>}

      <ul className="mt-4 flex flex-col gap-2">
        {items.length === 0 && (
          <li className="text-sm text-muted-foreground">No items yet.</li>
        )}
        {items.map((item) => (
          <li
            key={item.id}
            className="flex items-start justify-between gap-3 rounded-lg border border-border p-3"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{item.title}</p>
              {item.note && (
                <p className="truncate text-sm text-muted-foreground">
                  {item.note}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                {item.createdAt?.toDate().toLocaleString() ?? "saving…"}
              </p>
              {item.driveLink && (
                <a
                  href={item.driveLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-primary underline-offset-4 hover:underline"
                >
                  Open in Drive
                </a>
              )}
            </div>
            <div className="flex shrink-0 gap-1">
              <Button size="sm" variant="outline" onClick={() => startEdit(item)}>
                Edit
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={() => handleDelete(item.id)}
              >
                Delete
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function DriveCard() {
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<{
    id: string;
    webViewLink: string | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleUpload() {
    if (!file) return;
    setUploading(true);
    setError(null);
    setResult(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      // No Content-Type header — the browser sets the multipart boundary.
      const res = await fetch("/api/drive/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Upload failed");

      setResult(data);

      // Tie the two halves together: record the upload in Firestore too.
      try {
        const ref = await addItem({ title: file.name, note: "uploaded to Drive" });
        await updateItem(ref.id, {
          driveFileId: data.id,
          driveLink: data.webViewLink,
        });
      } catch {
        // Non-fatal for the upload demo; ignore Firestore mirror failures.
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  return (
    <section className={cardClass}>
      <h2 className="mb-4 text-base font-medium">Google Drive — upload</h2>

      <div className="flex flex-col gap-3">
        <input
          type="file"
          className="text-sm file:mr-3 file:rounded-lg file:border file:border-border file:bg-background file:px-2.5 file:py-1 file:text-sm hover:file:bg-muted"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
        <div>
          <Button size="sm" onClick={handleUpload} disabled={!file || uploading}>
            {uploading ? "Uploading…" : "Upload to Drive"}
          </Button>
        </div>
      </div>

      {error && <p className="mt-3 text-sm text-destructive">{error}</p>}

      {result && (
        <div className="mt-3 text-sm">
          <p className="text-muted-foreground">
            Uploaded. File id: <code className="text-xs">{result.id}</code>
          </p>
          {result.webViewLink && (
            <a
              href={result.webViewLink}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary underline-offset-4 hover:underline"
            >
              Open in Drive
            </a>
          )}
        </div>
      )}
    </section>
  );
}
