import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router";
import AuthShell from "../components/auth/AuthShell";
import api from "../services/api";

export default function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const { data } = await api.post("/auth/reset-password", {
        token: params.get("token") ?? "",
        password,
      });
      setMessage(data.message);
      setTimeout(() => navigate("/login"), 2000);
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { message?: string } } })
        .response?.data?.message;
      setMessage(detail ?? "Could not update the password.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthShell>
      <form className="login-form" onSubmit={handleSubmit}>
        <h2 className="form-title">Choose a new password</h2>
        <input
          type="password"
          required
          minLength={6}
          autoComplete="new-password"
          placeholder="New password"
          className="form-input"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <p className="text-xs text-center" style={{ color: "var(--text-dim)" }}>
          At least 6 characters, with upper case, lower case and a digit.
        </p>
        {message && <p className="text-sm text-center" role="status">{message}</p>}
        <button type="submit" className="submit-button" disabled={saving}>
          {saving ? "Saving…" : "Update password"}
        </button>
      </form>
    </AuthShell>
  );
}
