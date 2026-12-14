import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";

type Session = { access_token: string; user: { id: string } } | null;
let session: Session = null;
let authListener: ((event: string, s: Session) => void) | null = null;

vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session } }),
      onAuthStateChange: (cb: (event: string, s: Session) => void) => {
        authListener = cb;
        return { data: { subscription: { unsubscribe() {} } } };
      },
      signOut: vi.fn(async () => {
        session = null;
      }),
    },
  },
}));

const asUser = (id: string): Session => ({ access_token: `t-${id}`, user: { id } });

let auth: ReturnType<typeof useAuth> | null = null;
function Grab() {
  auth = useAuth();
  return null;
}

function setup() {
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <Grab />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return client;
}

beforeEach(() => {
  session = asUser("company-a-staff");
  auth = null;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ id: session?.user.id, role: "operator" }), { status: 200 })),
  );
});

describe("cached API data between sign-ins", () => {
  it("is wiped on logout so the next person never sees it", async () => {
    const client = setup();
    await waitFor(() => expect(auth?.profile?.user_id).toBe("company-a-staff"));
    client.setQueryData(["partner", "overview"], { month_ticket_sales: 186750 });

    await act(() => auth!.logout());

    expect(client.getQueryData(["partner", "overview"])).toBeUndefined();
    expect(auth?.profile).toBeNull();
  });

  it("is wiped when a different user signs in", async () => {
    const client = setup();
    await waitFor(() => expect(auth?.profile?.user_id).toBe("company-a-staff"));
    client.setQueryData(["partner", "me"], { operator_name: "Company A" });

    session = asUser("company-b-staff");
    act(() => authListener?.("SIGNED_IN", session));

    expect(client.getQueryData(["partner", "me"])).toBeUndefined();
    await waitFor(() => expect(auth?.profile?.user_id).toBe("company-b-staff"));
  });

  it("is kept when the same user's token refreshes", async () => {
    const client = setup();
    await waitFor(() => expect(auth?.profile?.user_id).toBe("company-a-staff"));
    client.setQueryData(["partner", "me"], { operator_name: "Company A" });

    act(() => authListener?.("TOKEN_REFRESHED", asUser("company-a-staff")));

    expect(client.getQueryData(["partner", "me"])).toEqual({ operator_name: "Company A" });
  });
});

describe("authenticator-app step", () => {
  it("asks for two-factor when /me says mfa_required", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith("/api/auth/me")) {
        return new Response(JSON.stringify({ detail: { code: "mfa_required", message: "Two-factor needed" } }), {
          status: 403,
        });
      }
      if (url.endsWith("/api/auth/mfa/status")) {
        return new Response(JSON.stringify({ required: true, verified: false, enrolled: true }), { status: 200 });
      }
      return new Response("{}", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);
    setup();

    await waitFor(() => expect(auth?.mfa).toEqual({ enrolled: true }));
    expect(auth?.profile).toBeNull();
    expect(auth?.loginCode).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/api\/auth\/mfa\/status$/), {
      headers: { Authorization: "Bearer t-company-a-staff" },
    });
    expect(fetchMock).not.toHaveBeenCalledWith(expect.stringMatching(/login-code/), expect.anything());

    await act(() => auth!.logout());
    expect(auth?.mfa).toBeNull();
  });

  it("keeps the emailed code flow for the other 403", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.endsWith("/api/auth/me")
          ? new Response(JSON.stringify({ detail: "Sign-in verification code required" }), { status: 403 })
          : new Response(JSON.stringify({ required: true, verified: false, email_hint: "o***@victory.ph" }), {
              status: 200,
            }),
      ),
    );
    setup();

    await waitFor(() => expect(auth?.loginCode).toEqual({ emailHint: "o***@victory.ph" }));
    expect(auth?.mfa).toBeNull();
  });

  it("clears the step once the session passes two-factor", async () => {
    let aal2 = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith("/api/auth/me")) {
          return aal2
            ? new Response(JSON.stringify({ id: "company-a-staff", role: "operator" }), { status: 200 })
            : new Response(JSON.stringify({ detail: { code: "mfa_required", message: "x" } }), { status: 403 });
        }
        return new Response(JSON.stringify({ required: true, verified: false, enrolled: false }), { status: 200 });
      }),
    );
    setup();
    await waitFor(() => expect(auth?.mfa).toEqual({ enrolled: false }));

    aal2 = true;
    act(() => authListener?.("MFA_CHALLENGE_VERIFIED", asUser("company-a-staff")));

    await waitFor(() => expect(auth?.profile?.user_id).toBe("company-a-staff"));
    expect(auth?.mfa).toBeNull();
  });
});

describe("session ending mid-use", () => {
  it("signs out and explains why when the API reports 401", async () => {
    const { SESSION_EXPIRED_EVENT } = await import("@/lib/errors");
    const client = setup();
    await waitFor(() => expect(auth?.profile?.user_id).toBe("company-a-staff"));
    client.setQueryData(["partner", "overview"], { month_ticket_sales: 1 });

    await act(async () => {
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    });

    await waitFor(() => expect(auth?.profile).toBeNull());
    expect(auth?.notice).toMatch(/session has expired/);
    expect(client.getQueryData(["partner", "overview"])).toBeUndefined();
  });
});
