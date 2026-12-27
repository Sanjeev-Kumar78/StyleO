import {
  Route,
  Routes,
  Navigate,
  Outlet,
  useLocation,
  BrowserRouter,
} from "react-router";
import HomePage from "./pages/HomePage";
import Login from "./pages/Login";
import AboutPage from "./pages/AboutPage";
import Signup from "./pages/Signup";
import ContactPage from "./pages/ContactPage";
import Dashboard from "./pages/Dashboard";
import UploadItem from "./pages/UploadItem";
import ProfilePage from "./pages/ProfilePage";
import Recommendations from "./pages/Recommendations";
import { useAuth } from "./hooks/useAuth";
import ProtectedNavBar from "./components/Protected_NavBar";
import NavBar from "./components/NavBar";
import Wardrobe from "./pages/Wardrobe";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import { getAccessToken } from "./services/api";
import { hasOfflineData } from "./services/offlineCache";
import { Analytics } from "@vercel/analytics/react";
import { BackendStatusProvider } from "./context/BackendStatusContext";
import { useEffect } from "react";
import { applySeo } from "./seo";

function ProtectedRoute() {
  const { user, loading } = useAuth();
  if (loading) return null;
  // A saved copy lets the installed app open before the server has woken.
  return user || getAccessToken() || hasOfflineData() ? (
    <Outlet />
  ) : (
    <Navigate to="/login" replace={true} />
  );
}

const AppContent: React.FC = () => {
  const { user, loading } = useAuth();
  const location = useLocation();
  const isAuthenticated = Boolean(user || getAccessToken());
  const showNavBar = ![
    "/login",
    "/signup",
    "/forgot-password",
    "/reset-password",
  ].includes(location.pathname);

  useEffect(() => {
    applySeo(location.pathname);
  }, [location.pathname]);

  return (
    <>
      {showNavBar &&
        (isAuthenticated ? <ProtectedNavBar /> : !loading ? <NavBar /> : null)}

      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/" element={<HomePage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/contact" element={<ContactPage />} />
        {/* Routes accessible after logged in */}
        <Route element={<ProtectedRoute />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/item/new" element={<UploadItem />} />
          <Route path="/closet" element={<Wardrobe />} />
          <Route path="/outfits" element={<Recommendations />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace={true} />} />
      </Routes>
    </>
  );
};

const App: React.FC = () => {
  return (
    <BrowserRouter>
      <BackendStatusProvider>
        <AppContent />
        <Analytics />
      </BackendStatusProvider>
    </BrowserRouter>
  );
};

export default App;
