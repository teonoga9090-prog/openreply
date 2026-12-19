import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  context: vi.fn(),
  findMany: vi.fn(),
  update: vi.fn(),
  subscribe: vi.fn(),
}));
vi.mock("@/lib/db/client", () => ({
  prisma: { instagramAccount: { findMany: m.findMany, update: m.update } },
}));
vi.mock("@/lib/meta/client", () => ({
  subscribeInstagramAccountToWebhooks: m.subscribe,
}));
vi.mock("@/lib/meta/oauth", () => ({ decryptToken: (v: string) => `plain-${v}` }));
vi.mock("@/lib/workspace-access", () => ({
  getCurrentWorkspaceContext: m.context,
  canManageWorkspace: (role: string) => role === "OWNER",
}));

import { POST } from "@/app/api/instagram/resubscribe/route";

describe("resubscribe", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.context.mockResolvedValue({ workspaceId: "w1", role: "OWNER" });
    m.findMany.mockResolvedValue([
      { id: "a1", username: "u", instagramId: "ig1", accessToken: "t", metaLogin: "UNIFIED" },
    ]);
  });

  it("refuses visitors and plain members", async () => {
    m.context.mockResolvedValueOnce(null);
    expect((await POST()).status).toBe(401);
    m.context.mockResolvedValueOnce({ workspaceId: "w1", role: "MEMBER" });
    expect((await POST()).status).toBe(403);
    expect(m.subscribe).not.toHaveBeenCalled();
  });

  it("subscribes only this workspace's accounts with the stored token", async () => {
    m.subscribe.mockResolvedValue({ success: true });
    expect((await (await POST()).json()).success).toBe(true);
    expect(m.findMany.mock.calls[0][0].where.workspaceId).toBe("w1");
    expect(m.subscribe).toHaveBeenCalledWith("ig1", {
      accessToken: "plain-t",
      unifiedLogin: true,
    });
    expect(m.update).toHaveBeenCalledOnce();
  });

  it("reports Meta's error", async () => {
    m.subscribe.mockRejectedValue(new Error("nope"));
    const body = await (await POST()).json();
    expect(body).toMatchObject({ success: false, data: [{ error: "nope" }] });
    expect(m.update).not.toHaveBeenCalled();
  });
});
