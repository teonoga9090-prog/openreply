import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";
import { subscribeInstagramAccountToWebhooks } from "@/lib/meta/client";
import { decryptToken } from "@/lib/meta/oauth";
import {
  canManageWorkspace,
  getCurrentWorkspaceContext,
} from "@/lib/workspace-access";

/**
 * Subscribes the workspace's connected accounts to the current webhook fields
 * with the token they already granted, so adding a field does not force
 * everyone through Meta's login again.
 */
export async function POST() {
  const context = await getCurrentWorkspaceContext();
  if (!context) {
    return NextResponse.json(
      { success: false, error: "Unauthorized" },
      { status: 401 }
    );
  }
  if (!canManageWorkspace(context.role)) {
    return NextResponse.json(
      { success: false, error: "Only owners and admins can do this" },
      { status: 403 }
    );
  }

  const accounts = await prisma.instagramAccount.findMany({
    where: {
      workspaceId: context.workspaceId,
      provider: "META",
      accessToken: { not: "" },
    },
    select: {
      id: true,
      username: true,
      instagramId: true,
      accessToken: true,
      metaLogin: true,
    },
  });

  const results: Array<{ username: string; subscribed: boolean; error?: string }> =
    [];
  for (const account of accounts) {
    try {
      const { success } = await subscribeInstagramAccountToWebhooks(
        account.instagramId,
        {
          accessToken: decryptToken(account.accessToken),
          unifiedLogin: account.metaLogin === "UNIFIED",
        }
      );
      const subscribed = Boolean(success);
      if (subscribed) {
        await prisma.instagramAccount.update({
          where: { id: account.id },
          data: { webhookSubscribed: true },
        });
      }
      results.push({ username: account.username, subscribed });
    } catch (err) {
      results.push({
        username: account.username,
        subscribed: false,
        error: err instanceof Error ? err.message : "Unknown error",
      });
    }
  }

  return NextResponse.json({
    success: results.length > 0 && results.every((r) => r.subscribed),
    data: results,
  });
}
