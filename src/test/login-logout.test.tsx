import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const login = vi.fn();
const logout = vi.fn(async () => {});
const clearNotice = vi.fn();
let notice: string | null = null;
const ADMIN = { user_id: "u1", role: "admin", email: "ronel@seatpass.ph", first_name: "Ronel" };
let profile: typeof ADMIN | null = ADMIN;

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    profile,
    loginCode: null,
    initialized: true,
    loading: false,
    notice,
    clearNotice,
    login,
    logout,
    refreshProfile: vi.fn(),
  }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

beforeEach(() => {
  login.mockReset();
  logout.mockClear();
  clearNotice.mockClear();
  notice = null;
  profile = ADMIN;
});

async function renderLogin() {
  // Signed-out view: the profile above would redirect, so render the page
  // through a route where the redirect target is a marker.
  const { default: LoginPage } = await import("@/pages/LoginPage");
  return render(
    <MemoryRouter initialEntries={["/login"]}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<p>Dashboard</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("sidebar logout", () => {
  async function renderSidebar() {
    const { SidebarContent } = await import("@/components/layout/AdminSidebar");
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<SidebarContent />} />
          <Route path="/login" element={<p>Login screen</p>} />
        </Routes>
      </MemoryRouter>,
    );
  }

  it("asks before logging out", async () => {
    await renderSidebar();
    fireEvent.click(screen.getByRole("button", { name: "Log out" }));
    expect(await screen.findByText("Log out of SeatPass?")).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByText("Log out of SeatPass?")).not.toBeInTheDocument());
    expect(logout).not.toHaveBeenCalled();
  });

  it("logs out and returns to the login page when confirmed", async () => {
    await renderSidebar();
    fireEvent.click(screen.getByRole("button", { name: "Log out" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(Array.from(dialog.querySelectorAll("button")).find((b) => b.textContent === "Log out")!);
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("Login screen")).toBeInTheDocument();
  });
});

describe("login page messages", () => {
  beforeEach(() => {
    profile = null;
  });

  const signIn = () => {
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ops@victory.ph" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "wrong-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  };

  it("says when the email or password is wrong", async () => {
    login.mockRejectedValue({ code: "invalid_credentials", status: 400 });
    await renderLogin();
    signIn();
    expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect email or password");
  });

  it("says when SeatPass can't be reached", async () => {
    login.mockRejectedValue({ name: "AuthRetryableFetchError", status: 0 });
    await renderLogin();
    signIn();
    expect(await screen.findByRole("alert")).toHaveTextContent("Check your internet connection");
  });

  it("explains an expired session", async () => {
    notice = "Your session has expired. Please sign in again.";
    await renderLogin();
    expect(screen.getByRole("status")).toHaveTextContent("Your session has expired");
  });
});
