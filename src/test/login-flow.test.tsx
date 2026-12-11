// The real AuthProvider and routes: a failed sign-in must leave the login
// form (and its error message) on screen.
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("maplibre-gl", () => ({ default: {}, setWorkerUrl: vi.fn() }));
vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signInWithPassword: async () => ({ error: { code: "invalid_credentials", status: 400 } }),
      signOut: async () => ({ error: null }),
    },
  },
}));

describe("signing in with a wrong password", () => {
  it("keeps the form and shows the error", async () => {
    const { AuthProvider } = await import("@/contexts/AuthContext");
    const { default: AdminRoutes } = await import("@/routes/AdminRoutes");
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/login"]}>
          <AuthProvider>
            <AdminRoutes />
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    fireEvent.change(await screen.findByLabelText("Email"), { target: { value: "ops@victory.ph" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "not-my-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect email or password");
    expect(screen.getByLabelText("Email")).toHaveValue("ops@victory.ph");
  });
});
