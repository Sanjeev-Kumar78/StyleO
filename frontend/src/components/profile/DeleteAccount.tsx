import { useState, type FormEvent } from "react";
import api, { clearAccessToken } from "../../services/api";
import { clearOfflineData } from "../../services/offlineCache";
import type { User } from "../../context/AuthContext";

/** The permanent "delete my account" control on the profile page. */
export default function DeleteAccount({ user }: { user: User }) {
  const usesGoogle = user.provider === "google";
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDelete = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.delete("/auth/account", {
        data: usesGoogle ? { username: value } : { password: value },
      });
      clearAccessToken();
      await clearOfflineData();
      window.location.assign("/");
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { message?: string } } })
        .response?.data?.message;
      setError(detail ?? "Could not delete the account. Please try again.");
      setBusy(false);
    }
  };

  return (
    <section className="pr-danger">
      <h2>Delete account</h2>
      <p>
        This permanently removes your account, profile, wardrobe and photos. It
        cannot be undone.
      </p>
      {!open ? (
        <button type="button" className="pr-danger-btn" onClick={() => setOpen(true)}>
          Delete my account
        </button>
      ) : (
        <form onSubmit={handleDelete}>
          <label>
            {usesGoogle
              ? `Type your username (${user.username}) to confirm`
              : "Enter your password to confirm"}
            <input
              type={usesGoogle ? "text" : "password"}
              value={value}
              required
              onChange={(e) => setValue(e.target.value)}
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <button type="submit" className="pr-danger-btn" disabled={busy}>
            {busy ? "Deleting…" : "Permanently delete"}
          </button>
          <button type="button" onClick={() => setOpen(false)} disabled={busy}>
            Cancel
          </button>
        </form>
      )}
    </section>
  );
}
