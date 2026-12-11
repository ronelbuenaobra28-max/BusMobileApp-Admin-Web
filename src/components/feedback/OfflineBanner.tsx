import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";

/** A thin bar while the browser reports no internet connection, so failed
 *  saves and empty pages have an obvious explanation. */
export function OfflineBanner() {
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  if (online) return null;
  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 bg-amber-100 px-4 py-2 text-sm font-medium text-amber-900"
    >
      <WifiOff className="h-4 w-4" aria-hidden />
      You're offline. Changes won't be saved until your connection is back.
    </div>
  );
}
