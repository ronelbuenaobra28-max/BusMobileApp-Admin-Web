import { useNavigate } from "react-router-dom";
import { ArrowLeft, Compass, Home } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Shown for an address that doesn't exist, inside the signed-in shell. */
export default function NotFoundPage({ home = "/" }: { home?: string }) {
  const navigate = useNavigate();
  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="max-w-md text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary-50">
          <Compass className="h-6 w-6 text-primary-700" />
        </div>
        <h1 className="text-lg font-semibold text-slate-900">Page not found</h1>
        <p className="mt-2 text-sm text-slate-600">
          This address doesn't match any page. The link may be old, or the item may have been removed.
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <Button variant="outline" className="bg-white" onClick={() => navigate(-1)}>
            <ArrowLeft className="mr-2 h-4 w-4" /> Go back
          </Button>
          <Button onClick={() => navigate(home)}>
            <Home className="mr-2 h-4 w-4" /> Go to start
          </Button>
        </div>
      </div>
    </div>
  );
}
