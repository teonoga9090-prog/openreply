import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  sendDirectMessageWithLinkButton,
  subscribeInstagramAccountToWebhooks,
} from "@/lib/meta/client";

const buttons = [{ title: "See how it's made", url: "https://x.test/r/a" }];
let bodies: Array<Record<string, never>> = [];

beforeEach(() => {
  bodies = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify({ success: true }), { status: 200 });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function payloadFor(text: string) {
  await sendDirectMessageWithLinkButton("t", "1", "2", text, buttons);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (bodies[0] as any).message.attachment.payload;
}

describe("picture card", () => {
  it("sends a card for a two-line message", async () => {
    vi.stubEnv("DM_CARD_IMAGE_URL", "https://x.test/card.jpg");
    const payload = await payloadFor("Title\nSubtitle");
    expect(payload.template_type).toBe("generic");
    expect(payload.elements[0]).toMatchObject({
      title: "Title",
      subtitle: "Subtitle",
      image_url: "https://x.test/card.jpg",
    });
    expect(payload.elements[0].buttons[0].url).toBe("https://x.test/r/a");
  });
  it("keeps the button template without a picture", async () => {
    vi.stubEnv("DM_CARD_IMAGE_URL", "");
    expect((await payloadFor("Title\nSubtitle")).template_type).toBe("button");
  });
  it("keeps the button template for one-line or long text", async () => {
    vi.stubEnv("DM_CARD_IMAGE_URL", "https://x.test/card.jpg");
    expect((await payloadFor("One line")).template_type).toBe("button");
    bodies = [];
    const long = `Title\n${"a".repeat(81)}`;
    expect((await payloadFor(long)).template_type).toBe("button");
  });
  it("subscribes to button taps", async () => {
    await subscribeInstagramAccountToWebhooks("1", "t");
    expect(bodies[0].subscribed_fields).toContain("messaging_postbacks");
  });
});
