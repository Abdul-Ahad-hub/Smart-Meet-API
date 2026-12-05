import express from "express";
import { StreamClient } from "@stream-io/node-sdk";
//@ts-ignore
import { OrganizationDbRepo } from "../../Infrastructure/Database/OrganizationRepo/organization.js";
//@ts-ignore
import { ApplicationError } from "../../BusinessLogic/ErrorHandling/appErrors.js";
//@ts-ignore
import { verifyUser } from "../MiddleWares/jwtAuthMiddleware.js";
//@ts-ignore
import { MeetingService } from "../../BusinessLogic/meetings/meetingService.js";
//@ts-ignore
import { MeetingDbRepo } from "../../Infrastructure/Database/Meeting/meetingRepo.js";
//@ts-ignore
import { userDbRepo } from "../../Infrastructure/Database/userRepo.ts/userDb.js";
import type { MeetingDTOs, MeetingParticipantDto } from "../../Domain/DTOs/MeetingDTOs/meetingDTOs.js";
//@ts-ignore
import {
  createMeeting as createSession,
  getMeeting as getSession,
  endMeeting as deleteSession,
  endingMeetings,
  type ParticipantStats,
} from "../MeetingSession/session.js";

import multer from "multer";
import FormData from "form-data";
import axios from "axios";

const MeetingRoute = express.Router();

const organRepo = new OrganizationDbRepo();
const meetingRepo = new MeetingDbRepo();
const userRepo = new userDbRepo();
const meetingService = new MeetingService(organRepo, meetingRepo);

const apiKey = process.env.STREAM_API_KEY;
const apiSecret = process.env.STREAM_API_SECRET;

if (!apiKey || !apiSecret) {
  throw new Error("Stream API key or secret missing");
}

const serverClient = new StreamClient(apiKey, apiSecret);

const getCvModuleUrl = () =>
  (process.env.CV_MODULE_LINK || "").trim().replace(/\/+$/, "");

const parseBool = (val: unknown, fallback = false): boolean => {
  if (val === undefined || val === null) return fallback;
  return val === true || val === "true";
};

function computeParticipantSnapshot(
  meetingIdNum: number,
  p: ParticipantStats,
  base: {
    totalActiveSeconds: number;
    avgAttention: number;
    avgGaze: number;
    avgFace: number;
    firstJoinTime: Date | null;
  } | null,
  leaveTime: Date | null
): MeetingParticipantDto {
  const curAttention = p.samples > 0 ? p.postureSum / p.samples : 0;
  const curGaze = p.samples > 0 ? p.gazeSum / p.samples : 0;
  const curFace = p.deepSamples > 0 ? p.engagementSum / p.deepSamples : 0;

  const prevSec = base?.totalActiveSeconds ?? 0;
  const newSec = p.totalActiveSeconds;
  const totalSec = prevSec + newSec;

  let avgAttention = base?.avgAttention ?? 0;
  let avgGaze = base?.avgGaze ?? 0;
  if (p.samples > 0) {
    if (prevSec > 0 && ((base?.avgAttention ?? 0) > 0 || (base?.avgGaze ?? 0) > 0)) {
      const w1 = totalSec > 0 ? prevSec / totalSec : 0.5;
      const w2 = totalSec > 0 ? newSec / totalSec : 0.5;
      avgAttention = (base?.avgAttention ?? 0) * w1 + curAttention * w2;
      avgGaze = (base?.avgGaze ?? 0) * w1 + curGaze * w2;
    } else {
      avgAttention = curAttention;
      avgGaze = curGaze;
    }
  }

  let avgFace = base?.avgFace ?? 0;
  if (p.deepSamples > 0) {
    if ((base?.avgFace ?? 0) > 0) {
      const w1 = totalSec > 0 ? prevSec / totalSec : 0.5;
      const w2 = totalSec > 0 ? newSec / totalSec : 0.5;
      avgFace = (base?.avgFace ?? 0) * w1 + curFace * w2;
    } else {
      avgFace = curFace;
    }
  }

  return {
    id: meetingIdNum,
    meetingId: meetingIdNum,
    userId: p.userId,
    totalActiveSeconds: totalSec,
    avgAttention,
    avgGaze,
    avgFace,
    firstJoinTime: base?.firstJoinTime ?? p.firstJoinTime ?? p.currentJoinTime,
    lastLeaveTime: leaveTime,
  };
}

// Track DB baseline for each active visit so snapshots are idempotent
const participantBaselines = new Map<
  string,
  {
    totalActiveSeconds: number;
    avgAttention: number;
    avgGaze: number;
    avgFace: number;
    firstJoinTime: Date | null;
  }
>();

const baselineKey = (meetingId: string | number, userId: number) =>
  `${String(meetingId)}:${userId}`;

async function ensureSessionAndParticipant(meetingIdRaw: string | number, userId: number) {
  const meetingIdNum = Number(meetingIdRaw);
  if (Number.isNaN(meetingIdNum)) return null;

  let session = getSession(meetingIdNum);
  if (!session) {
    const dbMeeting = await meetingRepo.getMeetingByid(meetingIdNum);
    if (!dbMeeting) return null;
    session = createSession(meetingIdNum, dbMeeting.hostId);
  }

  let participant = session.participants.get(userId);
  if (!participant) {
    const dbUser = await userRepo.getUserbyId(userId);
    const dbRecord = await meetingRepo.getParticipantRecord(meetingIdNum, userId);
    if (dbRecord) {
      participantBaselines.set(baselineKey(meetingIdNum, userId), {
        totalActiveSeconds: dbRecord.totalActiveSeconds,
        avgAttention: dbRecord.avgAttention,
        avgGaze: dbRecord.avgGaze,
        avgFace: dbRecord.avgFace,
        firstJoinTime: dbRecord.firstJoinTime,
      });
    }
    const now = new Date();
    participant = {
      userId,
      name: dbUser?.name ?? `User ${userId}`,
      isActive: true,
      cameraOn: true,
      currentJoinTime: now,
      firstJoinTime: dbRecord?.firstJoinTime ?? now,
      lastLeaveTime: null,
      totalActiveSeconds: 0,
      engagementSum: 0,
      gazeSum: 0,
      postureSum: 0,
      samples: 0,
      deepSamples: 0,
      flushedSeconds: 0,
    };
    session.participants.set(userId, participant);
  }

  return { session, participant, meetingIdNum };
}

MeetingRoute.post("/CreateMeeting", verifyUser, async (req: any, res) => {
  try {
    const meeting = req.body;
    const durationNum = Number(meeting.meetingDuration);

    const meetingCreated: MeetingDTOs = {
      id: 0,
      name: String(meeting.name || "").trim(),
      description: meeting.description ?? null,
      organizationId: Number(meeting.organizationId),
      startTime: new Date(meeting.startTime),
      daily: parseBool(meeting.daily, false),
      EnableEngagement: parseBool(meeting.EnableEngagement, true),
      weekly: parseBool(meeting.weekly, false),
      hostId: Number(req.user.id),
      meetingDuration: !Number.isNaN(durationNum) && durationNum > 0 ? durationNum : 30,
      meetingLink: String(meeting.meetingLink || ""),
      Engagment: 0,
    };

    if (!meetingCreated.name) {
      return res.status(400).json({ message: "Meeting name is required" });
    }
    if (Number.isNaN(meetingCreated.organizationId)) {
      return res.status(400).json({ message: "Valid organizationId is required" });
    }

    const created = await meetingService.createMeeting(meetingCreated);
    return res.status(201).json(created);
  } catch (error) {
    console.error("CreateMeeting error:", error);
    if (error instanceof ApplicationError) {
      return res.status(error.status).json({ message: error.message });
    }
    return res.status(500).json({ message: "Internal Server Error" });
  }
});

MeetingRoute.put("/UpdateMeeting", verifyUser, async (req: any, res) => {
  try {
    const meeting = req.body;
    if (!meeting?.id) {
      return res.status(400).json({ message: "Meeting id is required" });
    }
    const updated = await meetingService.updateMeeting(meeting, Number(req.user.id));
    return res.status(200).json(updated);
  } catch (error) {
    console.error("UpdateMeeting error:", error);
    if (error instanceof ApplicationError) {
      return res.status(error.status).json({ message: error.message });
    }
    return res.status(500).json({ message: "Internal Server Error" });
  }
});

MeetingRoute.delete("/DeleteMeeting/:meetingID", verifyUser, async (req: any, res) => {
  try {
    const meetingId = Number(req.params.meetingID);
    await meetingService.cancelMeeting(req.user.id, meetingId);
    return res.status(204).send();
  } catch (error) {
    if (error instanceof ApplicationError) {
      return res.status(error.status).json({ message: error.message });
    }
    return res.status(500).json({ message: "Internal Server Error" });
  }
});

MeetingRoute.post("/JoinMeeting", verifyUser, async (req: any, res) => {
  try {
    const { meetingId } = req.body;
    if (!meetingId) {
      return res.status(400).json({ message: "Meeting ID missing" });
    }

    const meetingIdNum = Number(meetingId);
    if (Number.isNaN(meetingIdNum)) {
      return res.status(400).json({ message: "Invalid meeting ID" });
    }

    const authUserId = Number(req.user.id);
    const dbUser = await userRepo.getUserbyId(authUserId);
    if (!dbUser) {
      return res.status(404).json({ message: "User not found" });
    }

    const dbMeeting = await meetingRepo.getMeetingByid(meetingIdNum);
    if (!dbMeeting) {
      return res.status(404).json({ message: "Meeting not found" });
    }

    const isHost = dbMeeting.hostId === dbUser.id;
    if (!isHost) {
      const orgAccess = await organRepo.getOrganizationByHostOrMember(
        dbUser.id,
        dbMeeting.organizationId
      );
      if (!orgAccess) {
        return res
          .status(403)
          .json({ message: "You do not have permission to join this meeting" });
      }
    }

    const cleanImage =
      dbUser.ImagePath &&
      dbUser.ImagePath.trim() &&
      /^https?:\/\//i.test(dbUser.ImagePath.trim())
        ? dbUser.ImagePath.trim()
        : undefined;

    await serverClient.upsertUsers([
      {
        id: String(dbUser.id),
        role: "user",
        name: dbUser.name,
        ...(cleanImage ? { image: cleanImage } : {}),
      },
    ]);

    // Ensure the call exists server-side with host as creator and member roles scoped to this call
    try {
      const call = serverClient.video.call("default", String(meetingIdNum));
      await call.getOrCreate({
        data: {
          created_by_id: String(dbMeeting.hostId),
          members: [
            {
              user_id: String(dbUser.id),
              role: isHost ? "admin" : "user",
            },
          ],
        },
      });
    } catch (callErr) {
      console.warn("Stream call.getOrCreate warning:", callErr);
    }

    const session = createSession(meetingIdNum, dbMeeting.hostId);
    const now = new Date();

    // Load DB baseline if user is rejoining after an earlier leave or server restart
    const dbRecord = await meetingRepo.ensureParticipantJoined(
      meetingIdNum,
      dbUser.id,
      now
    );
    participantBaselines.set(baselineKey(meetingIdNum, dbUser.id), {
      totalActiveSeconds: dbRecord.totalActiveSeconds,
      avgAttention: dbRecord.avgAttention,
      avgGaze: dbRecord.avgGaze,
      avgFace: dbRecord.avgFace,
      firstJoinTime: dbRecord.firstJoinTime,
    });

    const existingInMem = session.participants.get(dbUser.id);
    session.participants.set(dbUser.id, {
      userId: dbUser.id,
      name: dbUser.name,
      isActive: true,
      cameraOn: true,
      currentJoinTime: now,
      firstJoinTime: existingInMem?.firstJoinTime ?? dbRecord.firstJoinTime ?? now,
      lastLeaveTime: null,
      totalActiveSeconds: existingInMem?.totalActiveSeconds ?? 0,
      engagementSum: existingInMem?.engagementSum ?? 0,
      gazeSum: existingInMem?.gazeSum ?? 0,
      postureSum: existingInMem?.postureSum ?? 0,
      samples: existingInMem?.samples ?? 0,
      deepSamples: existingInMem?.deepSamples ?? 0,
      flushedSeconds: existingInMem?.flushedSeconds ?? 0,
    });

    const token = serverClient.generateUserToken({
      user_id: String(dbUser.id),
      validity_in_seconds: 4 * 60 * 60,
      iat: Math.floor(Date.now() / 1000) - 60,
    });

    return res.status(200).json({
      token,
      user: {
        id: String(dbUser.id),
        name: dbUser.name,
        ImagePath: dbUser.ImagePath ?? null,
        role: isHost ? "Host" : "Participant",
        isHost,
      },
    });
  } catch (error) {
    console.error("JoinMeeting error:", error);
    return res.status(500).json({ message: "Failed to join meeting" });
  }
});

MeetingRoute.post("/metrics", verifyUser, async (req: any, res) => {
  try {
    const { meetingId, attention, posture, window } = req.body;
    const authUserId = Number(req.user.id);
    if (!meetingId || Number.isNaN(authUserId)) {
      return res.status(400).json({ message: "Missing required fields" });
    }

    const ensured = await ensureSessionAndParticipant(meetingId, authUserId);
    if (!ensured) {
      return res.status(404).json({ message: "Meeting not found" });
    }

    const { participant, meetingIdNum } = ensured;
    if (!participant.isActive || !participant.cameraOn) {
      return res.send({ ignored: true });
    }

    const rawWindow = Number(window);
    const windowSec =
      Number.isFinite(rawWindow) && rawWindow > 0 && rawWindow <= 60 ? rawWindow : 5;
    const attNum = Number(attention);
    const posNum = Number(posture);
    const safeAttention = Number.isFinite(attNum) ? Math.min(100, Math.max(0, attNum)) : 0;
    const safePosture = Number.isFinite(posNum) ? Math.min(100, Math.max(0, posNum)) : 0;

    participant.totalActiveSeconds += windowSec;
    participant.gazeSum += safeAttention;
    participant.postureSum += safePosture;
    participant.samples += 1;

    // Periodic checkpoint every 6 samples (~30s) so crashes/tab-closes never lose reports
    if (participant.samples % 6 === 0) {
      const base = participantBaselines.get(baselineKey(meetingIdNum, authUserId)) ?? null;
      const snapshot = computeParticipantSnapshot(
        meetingIdNum,
        participant,
        base,
        new Date()
      );
      await meetingRepo.upsertParticipantSnapshot(snapshot).catch((err) => {
        console.warn("Checkpoint snapshot failed:", err);
      });
    }

    return res.send({ ok: true });
  } catch (error) {
    console.error("Metrics error:", error);
    return res.status(500).json({ message: "Failed to update metrics" });
  }
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 70,
  },
});

MeetingRoute.post(
  "/upload",
  verifyUser,
  upload.array("frames", 70),
  async (req: any, res) => {
    try {
      const files = req.files as Express.Multer.File[];
      const meetingId = req.body?.meeting_id;
      const userId = String(req.user.id);

      if (!files?.length || !meetingId) {
        return res.status(400).json({ message: "Missing frames or meeting_id" });
      }

      const cvUrl = getCvModuleUrl();
      if (!cvUrl) {
        return res.status(200).json({
          skipped: true,
          message: "CV module URL not configured",
        });
      }

      const form = new FormData();
      form.append("user_id", userId);
      form.append("meeting_id", String(meetingId));

      files.forEach((file, i) => {
        form.append("frames", file.buffer, {
          filename: `frame_${String(i).padStart(4, "0")}.jpg`,
          contentType: "image/jpeg",
        });
      });

      const cvResponse = await axios.post(`${cvUrl}/upload`, form, {
        headers: form.getHeaders(),
        maxBodyLength: Infinity,
        timeout: 15000,
      });

      return res.status(200).json(cvResponse.data);
    } catch (error: any) {
      console.error("Upload error:", error?.message || error);
      return res.status(502).json({ message: "CV service unavailable" });
    }
  }
);

MeetingRoute.post("/camera-off", verifyUser, async (req: any, res) => {
  try {
    const { meetingId } = req.body;
    const authUserId = Number(req.user.id);
    if (!meetingId || Number.isNaN(authUserId)) {
      return res.status(400).json({ message: "Missing required fields" });
    }
    const ensured = await ensureSessionAndParticipant(meetingId, authUserId);
    if (!ensured) {
      return res.status(404).json({ message: "Meeting not found" });
    }
    ensured.participant.cameraOn = false;
    return res.send({ ok: true });
  } catch (error) {
    console.error("Camera-off error:", error);
    return res.status(500).json({ message: "Failed to update camera state" });
  }
});

MeetingRoute.post("/camera-on", verifyUser, async (req: any, res) => {
  try {
    const { meetingId } = req.body;
    const authUserId = Number(req.user.id);
    if (!meetingId || Number.isNaN(authUserId)) {
      return res.status(400).json({ message: "Missing required fields" });
    }
    const ensured = await ensureSessionAndParticipant(meetingId, authUserId);
    if (!ensured) {
      return res.status(404).json({ message: "Meeting not found" });
    }
    ensured.participant.cameraOn = true;
    return res.send({ ok: true });
  } catch (error) {
    console.error("Camera-on error:", error);
    return res.status(500).json({ message: "Failed to update camera state" });
  }
});

MeetingRoute.post("/leave", verifyUser, async (req: any, res) => {
  try {
    const { meetingId } = req.body;
    const authUserId = Number(req.user.id);

    if (!meetingId || Number.isNaN(authUserId)) {
      return res.status(400).json({ message: "Missing required fields" });
    }

    const ensured = await ensureSessionAndParticipant(meetingId, authUserId);
    if (!ensured) {
      return res.status(404).json({ message: "Meeting not found" });
    }

    const { participant, meetingIdNum } = ensured;
    const leaveTime = new Date();
    participant.isActive = false;
    participant.lastLeaveTime = leaveTime;

    const base = participantBaselines.get(baselineKey(meetingIdNum, authUserId)) ?? null;
    const snapshot = computeParticipantSnapshot(
      meetingIdNum,
      participant,
      base,
      leaveTime
    );
    await meetingRepo.upsertParticipantSnapshot(snapshot);
    await meetingRepo.updateMeetingEngagement(meetingIdNum);

    return res.send({ ok: true });
  } catch (error) {
    console.error("Leave error:", error);
    return res.status(500).json({ message: "Failed to leave meeting" });
  }
});

MeetingRoute.post("/end", verifyUser, async (req: any, res) => {
  const { meetingId } = req.body;
  const meetingIdNum = Number(meetingId);
  const key = String(meetingIdNum);

  try {
    if (!meetingId || Number.isNaN(meetingIdNum)) {
      return res.status(400).json({ ok: false, message: "Valid meetingId required" });
    }

    const dbMeeting = await meetingRepo.getMeetingByid(meetingIdNum);
    if (!dbMeeting) {
      return res.status(404).json({ ok: false, message: "Meeting not found" });
    }

    if (dbMeeting.hostId !== Number(req.user.id)) {
      return res.status(403).json({ ok: false, message: "Only the host can end the meeting" });
    }

    if (endingMeetings.has(key)) {
      return res.status(200).json({ ok: true, message: "Meeting is already ending" });
    }
    endingMeetings.add(key);

    const session = getSession(meetingIdNum);
    const meetingEndTime = new Date();
    const failures: number[] = [];

    if (session) {
      for (const participant of session.participants.values()) {
        const base =
          participantBaselines.get(baselineKey(meetingIdNum, participant.userId)) ?? null;
        const leaveTime = participant.isActive
          ? meetingEndTime
          : participant.lastLeaveTime ?? meetingEndTime;

        const snapshot = computeParticipantSnapshot(
          meetingIdNum,
          participant,
          base,
          leaveTime
        );

        try {
          await meetingRepo.upsertParticipantSnapshot(snapshot);
          participantBaselines.delete(baselineKey(meetingIdNum, participant.userId));
        } catch (err) {
          console.error(`Failed to save participant ${participant.userId}:`, err);
          failures.push(participant.userId);
        }
      }

      if (failures.length > 0) {
        return res.status(500).json({
          ok: false,
          message: `Failed to save stats for participants: ${failures.join(", ")}`,
        });
      }

      deleteSession(meetingIdNum);
    }

    await meetingRepo.updateMeetingEngagement(meetingIdNum);

    try {
      await serverClient.video.call("default", String(meetingIdNum)).end();
    } catch (streamErr) {
      console.warn("Stream call.end warning:", streamErr);
    }

    return res.status(200).json({ ok: true, message: "Meeting ended and stats finalized" });
  } catch (error) {
    console.error("End meeting error:", error);
    if (error instanceof ApplicationError) {
      return res.status(error.status).json({ message: error.message });
    }
    return res.status(500).json({ message: "Failed to end meeting" });
  } finally {
    endingMeetings.delete(key);
  }
});

MeetingRoute.post("/ProcessResults", async (req, res) => {
  try {
    const { All_result } = req.body;

    if (!All_result || !Array.isArray(All_result)) {
      return res.status(400).json({ message: "Missing or invalid All_result" });
    }

    for (const item of All_result) {
      const { user_id, meeting_id, result } = item || {};
      if (user_id === undefined || meeting_id === undefined || typeof result !== "string") {
        continue;
      }

      const normalized = result.trim().toLowerCase();
      let engagementValue: number | null = null;
      if (normalized === "engaged") {
        engagementValue = 66;
      } else if (normalized === "highly-engaged" || normalized === "highly engaged") {
        engagementValue = 99;
      } else if (normalized === "not-engaged" || normalized === "not engaged") {
        engagementValue = 33;
      }

      // Skip null / No-Face / unrecognized classifications without diluting deepSamples
      if (engagementValue === null) continue;

      const meetingIdNum = Number(meeting_id);
      const userIdNum = Number(user_id);
      if (Number.isNaN(meetingIdNum) || Number.isNaN(userIdNum)) continue;

      const meeting = getSession(meetingIdNum);
      if (meeting) {
        const participant = meeting.participants.get(userIdNum);
        if (!participant) continue;
        participant.engagementSum += engagementValue;
        participant.deepSamples += 1;
      } else {
        // Meeting already ended — persist late CV callback directly into DB
        await meetingRepo.updateParticipantFaceScore(
          meetingIdNum,
          userIdNum,
          engagementValue
        );
        await meetingRepo.updateMeetingEngagement(meetingIdNum);
      }
    }

    return res.status(200).json({ message: "Results processed successfully" });
  } catch (error) {
    console.error("ProcessResults error:", error);
    return res.status(500).json({ message: "Failed to process results" });
  }
});

export default MeetingRoute;
