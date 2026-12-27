import { Link } from "react-router";
import Logo from "../Logo";
import BackendWakeSlider from "../BackendWakeSlider";
import "../../styles/Login.css";

/** The centred card used by the password pages. */
export default function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="login-page">
      <div className="right-form-section md:w-full!">
        <div className="form-container">
          <Logo className="login-logo" />
          <BackendWakeSlider />
          {children}
          <div className="signup-link mt-4">
            <Link to="/login">Back to sign in</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
