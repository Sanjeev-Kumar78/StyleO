import { useEffect, useState } from "react";
import api from "../services/api";

/** Optional auth features the server has configured. */
export default function useAuthFeatures() {
  const [passwordReset, setPasswordReset] = useState(false);

  useEffect(() => {
    let mounted = true;
    api
      .get("/auth/features")
      .then(({ data }) => {
        if (mounted) setPasswordReset(Boolean(data?.password_reset));
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  return { passwordReset };
}
