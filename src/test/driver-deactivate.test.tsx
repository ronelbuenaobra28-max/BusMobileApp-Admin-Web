import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import DriverDetailPage from "@/pages/DriverDetailPage";

const removeDriver = vi.fn();

vi.mock("@/lib/api-hooks", () => ({
  useDrivers: () => ({
    data: [{ id: "drv-1", full_name: "Juan Dela Cruz", status: "available", license_no: "DL-1", user_id: "u-1" }],
    isLoading: false,
  }),
  useTrips: () => ({ data: [] }),
  useRoutes: () => ({ data: [] }),
  useRemoveDriver: () => ({ mutateAsync: removeDriver, isPending: false }),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/drivers/drv-1"]}>
      <Routes>
        <Route path="/drivers/:id" element={<DriverDetailPage />} />
        <Route path="/drivers" element={<p>Drivers list</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Driver deactivation", () => {
  beforeEach(() => removeDriver.mockReset());

  it("asks before deactivating, and Cancel does nothing", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Deactivate" }));
    expect(await screen.findByText("Deactivate this driver?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByText("Deactivate this driver?")).toBeNull());
    expect(removeDriver).not.toHaveBeenCalled();
  });

  it("deactivates only after confirming", async () => {
    removeDriver.mockResolvedValue(undefined);
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Deactivate" }));
    await screen.findByText("Deactivate this driver?");
    const buttons = screen.getAllByRole("button", { name: "Deactivate" });
    fireEvent.click(buttons[buttons.length - 1]);
    await waitFor(() => expect(removeDriver).toHaveBeenCalledWith("drv-1"));
    expect(await screen.findByText("Drivers list")).toBeTruthy();
  });
});
