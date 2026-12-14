import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mfa = {
  listFactors: vi.fn(),
  unenroll: vi.fn(),
  enroll: vi.fn(),
  challengeAndVerify: vi.fn(),
};
const refreshProfile = vi.fn(async () => {});
const logout = vi.fn(async () => {});
const get = vi.fn();
const post = vi.fn();
const toastSuccess = vi.fn();
const toastError = vi.fn();

vi.mock("@/lib/supabase", () => ({ supabase: { auth: { mfa } } }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ refreshProfile, logout, profile: null }),
}));
vi.mock("@/lib/api-client", () => ({
  api: { get: (...args: unknown[]) => get(...args), post: (...args: unknown[]) => post(...args) },
  apiFetchBlob: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: toastSuccess, error: toastError } }));

const QR = "data:image/svg+xml;utf-8,<svg></svg>";

beforeEach(() => {
  Object.values(mfa).forEach((fn) => fn.mockReset());
  refreshProfile.mockClear();
  logout.mockClear();
  get.mockReset();
  post.mockReset();
  toastSuccess.mockClear();
  toastError.mockClear();
});

describe("two-factor sign-in step", () => {
  it("clears a half-finished setup, enrolls once, and turns it on with the code", async () => {
    mfa.listFactors.mockResolvedValue({
      data: {
        all: [{ id: "old", factor_type: "totp", status: "unverified" }],
        totp: [],
        phone: [],
        webauthn: [],
      },
      error: null,
    });
    mfa.unenroll.mockResolvedValue({ data: { id: "old" }, error: null });
    mfa.enroll.mockResolvedValue({
      data: { id: "f1", type: "totp", totp: { qr_code: QR, secret: "JBSWY3DPEHPK3PXP", uri: "otpauth://x" } },
      error: null,
    });
    mfa.challengeAndVerify.mockResolvedValue({ data: {}, error: null });

    const { TwoFactorStep } = await import("@/components/auth/TwoFactorStep");
    render(<TwoFactorStep enrolled={false} />);

    expect(screen.getByText("Set up two-factor sign-in")).toBeInTheDocument();
    const qr = await screen.findByAltText(/QR code/);
    expect(qr).toHaveAttribute("src", QR);
    expect(screen.getByText("JBSW Y3DP EHPK 3PXP")).toBeInTheDocument();
    expect(mfa.unenroll).toHaveBeenCalledWith({ factorId: "old" });
    expect(mfa.enroll).toHaveBeenCalledTimes(1);
    expect(mfa.enroll).toHaveBeenCalledWith({ factorType: "totp", friendlyName: "SeatPass Admin" });

    fireEvent.change(screen.getByLabelText("6-digit code"), { target: { value: "12a34 56" } });
    expect(screen.getByLabelText("6-digit code")).toHaveValue("123456");
    fireEvent.click(screen.getByRole("button", { name: "Turn on and sign in" }));

    await waitFor(() => expect(mfa.challengeAndVerify).toHaveBeenCalledWith({ factorId: "f1", code: "123456" }));
    await waitFor(() => expect(refreshProfile).toHaveBeenCalled());
  });

  it("retries with another name if the friendly name is taken", async () => {
    mfa.listFactors.mockResolvedValue({ data: { all: [], totp: [], phone: [], webauthn: [] }, error: null });
    mfa.enroll
      .mockResolvedValueOnce({ data: null, error: { code: "mfa_factor_name_conflict", status: 422, message: "taken" } })
      .mockResolvedValueOnce({
        data: { id: "f2", type: "totp", totp: { qr_code: QR, secret: "ABCDEFGH", uri: "otpauth://x" } },
        error: null,
      });

    const { TwoFactorStep } = await import("@/components/auth/TwoFactorStep");
    render(<TwoFactorStep enrolled={false} />);

    expect(await screen.findByAltText(/QR code/)).toBeInTheDocument();
    expect(mfa.enroll).toHaveBeenCalledTimes(2);
    expect(mfa.enroll.mock.calls[1][0].friendlyName).toMatch(/^SeatPass Admin \w+/);
  });

  it("explains a wrong code and clears the box", async () => {
    mfa.listFactors.mockResolvedValue({
      data: {
        all: [{ id: "f1", factor_type: "totp", status: "verified" }],
        totp: [{ id: "f1", factor_type: "totp", status: "verified" }],
        phone: [],
        webauthn: [],
      },
      error: null,
    });
    mfa.challengeAndVerify.mockResolvedValue({
      data: null,
      error: { code: "mfa_verification_failed", status: 422, message: "Invalid TOTP code entered" },
    });

    const { TwoFactorStep } = await import("@/components/auth/TwoFactorStep");
    render(<TwoFactorStep enrolled />);

    expect(screen.getByText("Enter the code from your authenticator app")).toBeInTheDocument();
    const input = await screen.findByLabelText("6-digit code");
    expect(screen.getByText(/Lost your phone\? Ask a SeatPass admin/)).toBeInTheDocument();
    expect(mfa.enroll).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "111111" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That code didn't work. Check the time on your phone is set automatically, then try the newest code.",
    );
    expect(mfa.challengeAndVerify).toHaveBeenCalledWith({ factorId: "f1", code: "111111" });
    expect(screen.getByLabelText("6-digit code")).toHaveValue("");
    expect(refreshProfile).not.toHaveBeenCalled();
  });

  it("asks them to wait when rate limited", async () => {
    mfa.listFactors.mockResolvedValue({
      data: { all: [], totp: [{ id: "f1", factor_type: "totp", status: "verified" }], phone: [], webauthn: [] },
      error: null,
    });
    mfa.challengeAndVerify.mockResolvedValue({
      data: null,
      error: { code: "over_request_rate_limit", status: 429, message: "Too many" },
    });

    const { TwoFactorStep } = await import("@/components/auth/TwoFactorStep");
    render(<TwoFactorStep enrolled />);
    fireEvent.change(await screen.findByLabelText("6-digit code"), { target: { value: "222222" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify and sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Too many attempts\. Wait a minute/);
  });

  it("lets them switch account", async () => {
    mfa.listFactors.mockResolvedValue({
      data: { all: [], totp: [{ id: "f1", factor_type: "totp", status: "verified" }], phone: [], webauthn: [] },
      error: null,
    });
    const { TwoFactorStep } = await import("@/components/auth/TwoFactorStep");
    render(<TwoFactorStep enrolled />);
    fireEvent.click(screen.getByRole("button", { name: "Use another account" }));
    expect(logout).toHaveBeenCalled();
  });
});

describe("reset two-factor (admin)", () => {
  async function renderUser(role: string) {
    get.mockResolvedValue({
      id: "u9",
      email: "ops@victory.ph",
      first_name: "Vic",
      last_name: "Staff",
      contact_number: null,
      role,
      birthdate: null,
      gender: null,
      verification_id_type: null,
      verification_status: null,
      consent_given: true,
      terms_version: null,
      created_at: "2026-10-23T00:00:00Z",
    });
    const { default: UserDetailPage } = await import("@/pages/UserDetailPage");
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/users/u9"]}>
          <Routes>
            <Route path="/users/:id" element={<UserDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByText("Vic Staff");
  }

  it("asks for confirmation, then calls the reset endpoint", async () => {
    post.mockResolvedValue({ removed: 1 });
    await renderUser("operator");

    fireEvent.click(screen.getByRole("button", { name: "Reset two-factor" }));
    expect(await screen.findByText("Reset two-factor for ops@victory.ph?")).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();

    const dialog = screen.getByRole("alertdialog");
    fireEvent.click(Array.from(dialog.querySelectorAll("button")).find((b) => b.textContent === "Reset two-factor")!);

    await waitFor(() => expect(post).toHaveBeenCalledWith("/api/admin/users/u9/mfa/reset", {}));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("Two-factor reset"));
  });

  it("keeps the dialog open and explains a failure", async () => {
    post.mockRejectedValue(Object.assign(new Error("Service Unavailable"), { status: 503 }));
    await renderUser("admin");

    fireEvent.click(screen.getByRole("button", { name: "Reset two-factor" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(Array.from(dialog.querySelectorAll("button")).find((b) => b.textContent === "Reset two-factor")!);

    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(toastError.mock.calls[0][0]).toMatch(/^Couldn't reset two-factor\./);
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("isn't offered for passenger accounts", async () => {
    await renderUser("passenger");
    expect(screen.queryByRole("button", { name: "Reset two-factor" })).not.toBeInTheDocument();
  });
});
