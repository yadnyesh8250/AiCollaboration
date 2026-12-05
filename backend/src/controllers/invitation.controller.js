import crypto from "crypto";
import prisma from "../config/db.js";
import { logAction } from "../services/audit.service.js";
import { sendNotification } from "../services/notification.service.js";

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/workspaces/:workspaceId/invites
// Generate an invite token for a workspace
// ─────────────────────────────────────────────────────────────────────────────
export const createInvite = async (req, res) => {
  try {
    const { workspaceId } = req.params;
    const { email, role = "MEMBER" } = req.body;

    // Checking workspace membership (injected by requireWorkspaceRole)
    if (!req.workspaceMember || !["OWNER", "ADMIN"].includes(req.workspaceMember.role)) {
      return res.status(403).json({ success: false, message: "Only Workspace Owners and Admins can invite users." });
    }

    const cleanEmail = email ? email.trim().toLowerCase() : "*";

    // If a specific email is provided, check if user is already a member
    if (cleanEmail !== "*") {
      const existingUser = await prisma.user.findUnique({ where: { email: cleanEmail } });
      if (existingUser) {
        const existingMember = await prisma.workspaceMember.findUnique({
          where: {
            userId_workspaceId: {
              userId: existingUser.id,
              workspaceId,
            }
          }
        });
        if (existingMember) {
          return res.status(400).json({ success: false, message: "User is already a member of this workspace." });
        }
      }
    }

    // Generate secure 32-byte hex token
    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7); // 7 days from now

    const invite = await prisma.workspaceInvite.create({
      data: {
        workspaceId,
        email: cleanEmail,
        role: ["OWNER", "ADMIN", "MEMBER", "VIEWER"].includes(role) ? role : "MEMBER",
        token,
        invitedById: req.user.id,
        expiresAt,
      }
    });

    await logAction({
      actorId: req.user.id,
      workspaceId,
      action: "USER_INVITED",
      entityType: "INVITATION",
      entityId: invite.id,
      metadata: { email: cleanEmail, role }
    });

    return res.status(201).json({
      success: true,
      inviteToken: token,
      role: invite.role,
      expiresAt: invite.expiresAt,
      message: "Invite generated successfully."
    });
  } catch (err) {
    console.error("[createInvite]", err);
    return res.status(500).json({ success: false, message: "Internal server error." });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/invites/accept
// Accept an invite token
// ─────────────────────────────────────────────────────────────────────────────
export const acceptInvite = async (req, res) => {
  try {
    let { token } = req.body;

    if (!token) {
      return res.status(400).json({ success: false, message: "Invite token is required." });
    }

    // Sanitize token: handle full URLs like http://localhost:5173/invites/accept?token=XYZ
    token = String(token).trim();
    if (token.includes("token=")) {
      const parts = token.split("token=");
      token = parts[1].split("&")[0].trim();
    }

    const invite = await prisma.workspaceInvite.findUnique({
      where: { token },
      include: {
        workspace: {
          include: {
            channels: { where: { type: "PUBLIC" } }
          }
        }
      }
    });

    if (!invite) {
      return res.status(404).json({ success: false, message: "Invalid invite token. Please verify your link or token string." });
    }

    // If user is already a member of this workspace, resolve smoothly
    const alreadyMember = await prisma.workspaceMember.findUnique({
      where: {
        userId_workspaceId: {
          userId: req.user.id,
          workspaceId: invite.workspaceId
        }
      }
    });

    if (alreadyMember) {
      return res.status(200).json({
        success: true,
        alreadyMember: true,
        workspaceId: invite.workspaceId,
        workspaceName: invite.workspace.name,
        message: "You are already a member of this workspace."
      });
    }

    if (invite.status !== "PENDING") {
      return res.status(400).json({ success: false, message: `This invitation has already been ${invite.status.toLowerCase()}.` });
    }

    if (new Date() > invite.expiresAt) {
      await prisma.workspaceInvite.update({
        where: { id: invite.id },
        data: { status: "EXPIRED" }
      });
      return res.status(400).json({ success: false, message: "This invitation has expired." });
    }

    const workspace = invite.workspace;
    if (!workspace) {
      return res.status(404).json({ success: false, message: "Workspace not found." });
    }

    // Auto-link user to the parent organization
    await prisma.organizationMember.upsert({
      where: {
        userId_organizationId: {
          userId: req.user.id,
          organizationId: workspace.organizationId
        }
      },
      update: {},
      create: {
        userId: req.user.id,
        organizationId: workspace.organizationId,
        role: invite.role === "OWNER" || invite.role === "ADMIN" ? "ADMIN" : "MEMBER"
      }
    });

    // Create the workspace membership
    const member = await prisma.workspaceMember.create({
      data: {
        userId: req.user.id,
        workspaceId: invite.workspaceId,
        role: invite.role,
      }
    });

    // Auto-join public channels (e.g. #general)
    if (workspace.channels && workspace.channels.length > 0) {
      for (const ch of workspace.channels) {
        await prisma.channelMember.upsert({
          where: { channelId_userId: { channelId: ch.id, userId: req.user.id } },
          update: {},
          create: { channelId: ch.id, userId: req.user.id, role: "MEMBER" }
        }).catch(() => {});
      }
    }

    // Mark invite as ACCEPTED
    await prisma.workspaceInvite.update({
      where: { id: invite.id },
      data: { status: "ACCEPTED" }
    });

    await logAction({
      actorId: req.user.id,
      workspaceId: invite.workspaceId,
      action: "INVITE_ACCEPTED",
      entityType: "MEMBER",
      entityId: member.id,
      metadata: { acceptedByEmail: req.user.email, role: invite.role }
    });

    // Notify the inviter if notification service available
    if (invite.invitedById && invite.invitedById !== req.user.id) {
      await sendNotification({
        recipientId: invite.invitedById,
        actorId: req.user.id,
        type: "INVITE_ACCEPTED",
        payload: { workspaceId: invite.workspaceId, email: req.user.email, workspaceName: workspace.name }
      }).catch(() => {});
    }

    // Broadcast to workspace room
    if (req.io) {
      req.io.to(`workspace:${invite.workspaceId}`).emit("memberJoined", {
        userId: req.user.id,
        workspaceId: invite.workspaceId,
        role: invite.role
      });
    }

    return res.status(200).json({
      success: true,
      workspaceId: invite.workspaceId,
      workspaceName: workspace.name,
      role: invite.role,
      message: `Successfully joined ${workspace.name}!`
    });
  } catch (err) {
    if (err.code === "P2002") {
      return res.status(200).json({
        success: true,
        alreadyMember: true,
        message: "You are already a member of this workspace."
      });
    }
    console.error("[acceptInvite]", err);
    return res.status(500).json({ success: false, message: "Internal server error during invite acceptance." });
  }
};

export const listPendingInvites = async (req, res) => {
  try {
    const invites = await prisma.workspaceInvite.findMany({
      where: {
        OR: [
          { email: req.user.email.toLowerCase() },
          { email: "*" }
        ],
        status: "PENDING",
        expiresAt: { gt: new Date() }
      },
      include: {
        workspace: {
          select: {
            id: true,
            name: true,
            organization: { select: { name: true } }
          }
        },
        invitedBy: {
          select: { username: true }
        }
      }
    });

    return res.json({ success: true, invites });
  } catch (err) {
    console.error("[listPendingInvites]", err);
    return res.status(500).json({ success: false, message: "Internal server error." });
  }
};

export const declineInvite = async (req, res) => {
  try {
    let { token } = req.body;

    if (!token) {
      return res.status(400).json({ success: false, message: "Token is required." });
    }

    token = String(token).trim();
    if (token.includes("token=")) {
      const parts = token.split("token=");
      token = parts[1].split("&")[0].trim();
    }

    const invite = await prisma.workspaceInvite.findUnique({
      where: { token }
    });

    if (!invite) {
      return res.status(404).json({ success: false, message: "Invitation not found." });
    }

    if (invite.status !== "PENDING") {
      return res.status(400).json({ success: false, message: `Invite is already ${invite.status.toLowerCase()}.` });
    }

    await prisma.workspaceInvite.update({
      where: { id: invite.id },
      data: { status: "DECLINED" }
    });

    return res.json({ success: true, message: "Invitation declined successfully." });
  } catch (err) {
    console.error("[declineInvite]", err);
    return res.status(500).json({ success: false, message: "Internal server error." });
  }
};
