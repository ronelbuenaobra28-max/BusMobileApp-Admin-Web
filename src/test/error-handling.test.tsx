import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { friendlyError, signInErrorMessage, NETWORK_ERROR_MESSAGE } from "@/lib/errors";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ErrorBoundary } from "@/components/feedback/ErrorBoundary";
import { OfflineBanner } from "@/components/feedback/OfflineBanner";
import NotFoundPage from "@/pages/NotFoundPage";

const apiError = (status: number, message = "") => Object.assign(new Error(message), { status });

describe("friendly error messages", () => {
  it("explains each kind of failure", () => {
    expect(friendlyError(apiError(0, NETWORK_ERROR_MESSAGE), "Couldn't save bus")).toBe(
      `Couldn't save bus. ${NETWORK_ERROR_MESSAGE}`,
    );
    expect(friendlyError(apiError(401), "Couldn't save bus")).toMatch(/session has expired/);
    expect(friendlyError(apiError(403), "Couldn't save bus")).toMatch(/permission/);
    expect(friendlyError(apiError(404, "Not Found"), "Couldn't save bus")).toMatch(/deleted/);
    expect(friendlyError(apiError(429), "Couldn't save bus")).toMatch(/Too many requests/);
    expect(friendlyError(apiError(502, "Bad Gateway"), "Couldn't save bus")).toMatch(/on our side/);
  });

  it("keeps the server's reason for a rejected change", () => {
    expect(friendlyError(apiError(422, "Available seats (50) cannot exceed the bus capacity (45)"), "Couldn't update trip")).toBe(
      "Couldn't update trip: Available seats (50) cannot exceed the bus capacity (45)",
    );
    expect(friendlyError(apiError(400, "Bad Request"), "Couldn't save bus")).toBe("Couldn't save bus. Please try again.");
  });
});

describe("sign-in messages", () => {
  it("tells the user what went wrong", () => {
    expect(signInErrorMessage({ code: "invalid_credentials", status: 400 })).toMatch(/Incorrect email or password/);
    expect(signInErrorMessage({ code: "email_not_confirmed", status: 400 })).toMatch(/hasn't been confirmed/);
    expect(signInErrorMessage({ code: "user_banned", status: 400 })).toMatch(/suspended/);
    expect(signInErrorMessage({ code: "over_request_rate_limit", status: 429 })).toMatch(/Too many sign-in attempts/);
    expect(signInErrorMessage({ name: "AuthRetryableFetchError", status: 0 })).toBe(NETWORK_ERROR_MESSAGE);
    expect(signInErrorMessage({ status: 503 })).toMatch(/unavailable right now/);
  });
});

describe("confirm dialog", () => {
  it("stays open with the action's busy state until it finishes", async () => {
    let finish: () => void = () => {};
    const onOpenChange = vi.fn();
    const onConfirm = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    render(
      <ConfirmDialog open onOpenChange={onOpenChange} title="Log out?" confirmLabel="Log out" onConfirm={onConfirm} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Log out" }));
    expect(await screen.findByRole("button", { name: "Please wait..." })).toBeDisabled();
    expect(onOpenChange).not.toHaveBeenCalled();
    await act(async () => finish());
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it("stays open when the action fails", async () => {
    const onOpenChange = vi.fn();
    render(
      <ConfirmDialog
        open
        onOpenChange={onOpenChange}
        title="Delete?"
        confirmLabel="Delete"
        onConfirm={() => Promise.reject(new Error("nope"))}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Delete" })).toBeEnabled());
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});

describe("crash screen", () => {
  beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}));
  afterEach(() => vi.restoreAllMocks());

  it("replaces a crashed page with a way out", () => {
    function Broken(): JSX.Element {
      throw new Error("boom");
    }
    render(
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>,
    );
    expect(screen.getByText("This page ran into a problem")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Reload page/ })).toBeInTheDocument();
  });
});

describe("offline banner", () => {
  it("appears while offline and goes away when back online", () => {
    const onLine = vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    render(<OfflineBanner />);
    expect(screen.queryByText(/You're offline/)).not.toBeInTheDocument();
    onLine.mockReturnValue(false);
    act(() => void window.dispatchEvent(new Event("offline")));
    expect(screen.getByText(/You're offline/)).toBeInTheDocument();
    onLine.mockReturnValue(true);
    act(() => void window.dispatchEvent(new Event("online")));
    expect(screen.queryByText(/You're offline/)).not.toBeInTheDocument();
    onLine.mockRestore();
  });
});

describe("unknown addresses", () => {
  it("show a page-not-found screen", () => {
    render(
      <MemoryRouter initialEntries={["/no-such-page"]}>
        <Routes>
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText("Page not found")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Go back/ })).toBeInTheDocument();
  });
});
