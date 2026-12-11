export type ParticipantStats = {
  userId: number;
  name: string;
  isActive: boolean;
  cameraOn: boolean;
  currentJoinTime: Date | null;
  firstJoinTime: Date | null;
  lastLeaveTime: Date | null;
  totalActiveSeconds: number;
  engagementSum: number;
  gazeSum: number;
  postureSum: number;
  samples: number;
  deepSamples: number;
  flushedSeconds: number;
  heartbeatCount: number;
};

export type MeetingSession = {
  meetingId: string;
  hostId: number;
  startTime: Date;
  endTime?: Date;
  participants: Map<number, ParticipantStats>;
};

const meetings = new Map<string, MeetingSession>();
export const endingMeetings = new Set<string>();
const recentlyEndedMeetings = new Map<string, number>();

export function markMeetingEnded(meetingId: string | number) {
  recentlyEndedMeetings.set(String(meetingId), Date.now());
}

export function clearMeetingEnded(meetingId: string | number) {
  recentlyEndedMeetings.delete(String(meetingId));
}

export function isMeetingRecentlyEnded(
  meetingId: string | number,
  ttlMs = 120_000
): boolean {
  const key = String(meetingId);
  const ts = recentlyEndedMeetings.get(key);
  if (!ts) return false;
  if (Date.now() - ts > ttlMs) {
    recentlyEndedMeetings.delete(key);
    return false;
  }
  return true;
}

export function createMeeting(meetingId: string | number, hostId: number) {
  const key = String(meetingId);
  const existing = meetings.get(key);
  if (existing) {
    if (hostId && !existing.hostId) {
      existing.hostId = hostId;
    }
    return existing;
  }
  const session: MeetingSession = {
    meetingId: key,
    hostId,
    startTime: new Date(),
    participants: new Map(),
  };
  meetings.set(key, session);
  return session;
}

export function getMeeting(meetingId: string | number) {
  return meetings.get(String(meetingId));
}

export function endMeeting(meetingId: string | number) {
  meetings.delete(String(meetingId));
}
