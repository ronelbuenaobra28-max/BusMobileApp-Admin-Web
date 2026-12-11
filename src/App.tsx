import { Toaster } from "@/components/ui/toast";
import AdminRoutes from "@/routes/AdminRoutes";
import { ErrorBoundary } from "@/components/feedback/ErrorBoundary";

function App() {
  return (
    <div className="h-screen overflow-hidden bg-slate-50 font-sans text-slate-900">
      <ErrorBoundary fullScreen>
        <AdminRoutes />
      </ErrorBoundary>
      <Toaster />
    </div>
  );
}

export default App;
