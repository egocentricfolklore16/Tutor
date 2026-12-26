import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import supabase from "../../lib/supabase";
import { mapAuthError } from "../../lib/authErrors";
import { validateNewPassword } from "../../lib/passwordRecovery.js";

const fieldClass = "w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5 pr-12 text-sm text-slate-900 outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-4 focus:ring-emerald-100";

function ResetPassword({ onDone }) {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [visible, setVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();
    const problem = validateNewPassword(password, confirmation);
    if (problem) {
      setError(problem);
      return;
    }

    setSaving(true);
    setError("");
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError(
          updateError.code === "same_password"
            ? "Your new password must be different from your current one."
            : mapAuthError(updateError).message
        );
        return;
      }
      onDone();
    } catch (err) {
      setError(mapAuthError(err).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-emerald-50 via-white to-cyan-50 px-6 py-12">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-xl shadow-emerald-900/5 sm:p-8">
        <img src="/owl/lumo-pointing-small.webp" alt="" className="mx-auto h-14 w-14 object-contain" />
        <h1 className="mt-4 text-center text-2xl font-black tracking-tight text-slate-950">Choose a new password</h1>
        <p className="mt-2 text-center text-sm text-slate-600">Use at least 8 characters.</p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="new-password" className="mb-2 block text-sm font-semibold text-slate-700">New password</label>
            <div className="relative">
              <input id="new-password" type={visible ? "text" : "password"} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} className={fieldClass} required />
              <button type="button" onClick={() => setVisible((value) => !value)} aria-label={visible ? "Hide passwords" : "Show passwords"} className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-slate-500 hover:text-slate-800">
                {visible ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>
          <div>
            <label htmlFor="confirm-new-password" className="mb-2 block text-sm font-semibold text-slate-700">Confirm new password</label>
            <input id="confirm-new-password" type={visible ? "text" : "password"} autoComplete="new-password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} className={fieldClass} required />
          </div>
          {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-700">{error}</p>}
          <button type="submit" disabled={saving} className="min-h-12 w-full rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-60">
            {saving ? "Saving..." : "Save new password"}
          </button>
        </form>
      </div>
    </main>
  );
}

export default ResetPassword;
