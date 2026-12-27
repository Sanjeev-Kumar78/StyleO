import { useState, type FormEvent } from "react";
import AuthShell from "../components/auth/AuthShell";
import api from "../services/api";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSending(true);
    setMessage(null);
    try {
      const { data } = await api.post("/auth/forgot-password", { email });
      setMessage(data.message);
    } catch {
      setMessage("We could not send the link right now. Please try again later.");
    } finally {
      setSending(false);
    }
  };

  return (
    <AuthShell>
      <form className="login-form" onSubmit={handleSubmit}>
        <h2 className="form-title">Reset your password</h2>
        <input
          type="email"
          required
          placeholder="Email"
          className="form-input"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        {message && <p className="text-sm text-center" role="status">{message}</p>}
        <button type="submit" className="submit-button" disabled={sending}>
          {sending ? "Sending…" : "Email me a link"}
        </button>
      </form>
    </AuthShell>
  );
}
