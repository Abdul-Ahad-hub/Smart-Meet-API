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
