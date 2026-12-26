import { useCallback, useEffect, useRef, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { getSignedInUser, storedSession } from "../../lib/supabase.js";
import { confirmPassword, confirmWithGoogle, deleteMyAccount, exportMyData, saveFile } from "../../lib/accountData.js";
import { signedInRecently } from "../../../supabase/functions/_shared/account-data.js";
import ResponsiveSheet from "../common/ResponsiveSheet";

const CONFIRM_WORD = "DELETE";
const card = "rounded-2xl border p-4";
const heading = "text-sm font-bold text-slate-900 dark:text-slate-100";
const text = "mt-1 text-sm leading-6 text-slate-600 dark:text-slate-300";
const field = "mt-2 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";
const plainButton = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 text-sm font-bold text-slate-800 disabled:opacity-60 dark:border-slate-700 dark:text-slate-100";

function DownloadCard({ userId }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  const download = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const { zip, missing } = await exportMyData(userId);
      saveFile(zip, `hyper-tutor-data-${new Date().toISOString().slice(0, 10)}.zip`);
      setMessage({ text: missing.length ? `Your copy is ready, but ${missing.length} of your files couldn't be included. The READ ME file lists them.` : "Your copy is ready. Look in your downloads." });
    } catch (error) {
      setMessage({ text: error.message, failed: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={`${card} border-slate-200 dark:border-slate-800`}>
      <h3 className={heading}>Download my data</h3>
      <p className={text}>Get one ZIP file with your profile, notes, flashcards, study history, Lumo chats and uploaded files.</p>
      <button type="button" onClick={download} disabled={busy || !userId} className={`mt-4 ${plainButton}`}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
        {busy ? "Collecting your data..." : "Download my data"}
      </button>
      <p role={message?.failed ? "alert" : "status"} className={message ? `mt-3 text-sm ${message.failed ? "text-red-700 dark:text-red-300" : "text-emerald-800 dark:text-emerald-300"}` : "sr-only"}>{message?.text}</p>
    </section>
  );
}

function DeleteDialog({ user, onClose }) {
  const methods = user.app_metadata?.providers ?? [];
  const hasGoogle = methods.includes("google");
  const hasPassword = methods.includes("email") || !hasGoogle;

  const [mustConfirm, setMustConfirm] = useState(() => !signedInRecently(storedSession()?.access_token ?? ""));
  const [password, setPassword] = useState("");
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const busyRef = useRef(false);

  // Closing half-way through would hide what happened.
  const close = useCallback(() => { if (!busyRef.current) onClose(); }, [onClose]);

  const run = async (work) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (problem) {
      if (problem.code === "sign_in_again") setMustConfirm(true);
      setError(problem.message);
      busyRef.current = false;
      setBusy(false);
    }
  };

  const remove = (event) => {
    event.preventDefault();
    run(async () => {
      if (mustConfirm) {
        await confirmPassword(user.email, password);
        setMustConfirm(false);
      }
      await deleteMyAccount(user.id);
    });
  };

  const ready = word.trim().toUpperCase() === CONFIRM_WORD && (!mustConfirm || (hasPassword && password));

  return (
    <ResponsiveSheet isOpen onClose={close} title="Delete your account?" closeOnOverlayClick={false} disableEscapeKey={busy}>
      <form onSubmit={remove} className="space-y-4 text-sm leading-6 text-slate-700 dark:text-slate-200">
        <p>This deletes the account <strong className="break-all">{user.email}</strong> right away. It can&apos;t be undone, by you or by us.</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Your notes, flashcards, study history, streak, XP, Lumo chats and uploaded files are deleted.</li>
          <li>Messages, answers and questions you posted are deleted, with the answers others gave to your questions.</li>
          <li>Your study groups stay for the other members, and one of them becomes the owner. A group with only you in it is deleted.</li>
          <li>Your plan ends, including any paid time left.</li>
        </ul>
        <p>If you want to keep a copy, close this and download your data first.</p>

        {mustConfirm && hasPassword && (
          <label className="block font-semibold">Your password, to check it&apos;s you
            <input type="password" autoComplete="current-password" value={password} disabled={busy} onChange={(event) => setPassword(event.target.value)} className={field} />
          </label>
        )}
        {mustConfirm && hasGoogle && (
          <div>
            <p>{hasPassword ? "Or sign in with Google again" : "Sign in with Google again to check it's you"}, then come back here within 10 minutes: Settings, then Privacy.</p>
            <button type="button" disabled={busy} onClick={() => run(confirmWithGoogle)} className={`mt-2 ${plainButton}`}>Continue with Google</button>
          </div>
        )}
        <label className="block font-semibold">Type {CONFIRM_WORD} to confirm
          <input value={word} disabled={busy} autoComplete="off" autoCapitalize="characters" spellCheck={false} onChange={(event) => setWord(event.target.value)} className={field} />
        </label>

        {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-red-800 dark:bg-red-950/50 dark:text-red-200">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={close} disabled={busy} className={plainButton}>Keep my account</button>
          <button type="submit" disabled={!ready || busy} className="min-h-11 rounded-xl bg-rose-700 px-4 text-sm font-bold text-white hover:bg-rose-800 disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? "Deleting..." : "Delete my account"}
          </button>
        </div>
      </form>
    </ResponsiveSheet>
  );
}

export default function AccountData() {
  const [user, setUser] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const closeDialog = useCallback(() => setDeleting(false), []);

  useEffect(() => {
    getSignedInUser().then(({ data }) => setUser(data.user));
  }, []);

  return (
    <>
      <DownloadCard userId={user?.id} />
      <section className={`${card} border-rose-200 dark:border-rose-900`}>
        <h3 className={heading}>Delete my account</h3>
        <p className={text}>Permanently delete your account and everything in it.</p>
        <button type="button" onClick={() => setDeleting(true)} disabled={!user} className="mt-4 min-h-11 rounded-xl bg-rose-700 px-4 text-sm font-bold text-white hover:bg-rose-800 disabled:opacity-60">Delete my account</button>
      </section>
      {deleting && <DeleteDialog user={user} onClose={closeDialog} />}
    </>
  );
}
