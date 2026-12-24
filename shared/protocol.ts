// Messages exchanged between the browser and the room. Everything here is data: no runtime dependencies.

export const REACTIONS = ["fire", "love", "wow", "laugh", "encore"] as const;
export type ReactionKind = (typeof REACTIONS)[number];

export const BADGE_COUNT = 12;
export const MAX_SCREENS = 20;
/** A badge number or, when the person has a photo, "badge|ROOM/person?version". */
export type Face = number | string;

export type Phase = "idle" | "calling" | "singing" | "voting";
export type Video = { id: string; title: string; channel: string };
export type Volumes = { voice: number; music: number };

/** Where the leading screen is in the video, stamped with room time. */
export type Clock = { key: number; position: number; duration: number; at: number; playing: boolean; stalled: boolean };

export type SongView = Video & {
  key: number; owner: string; name: string; faces: Face[]; round: number; partner: string | null; invited: string | null;
  /** Index of the stage dare the singer drew, if any. */
  dare: number | null;
};
export type PersonView = {
  id: string; name: string; badge: number; face: Face; present: boolean; songs: number; average: number | null;
};
/** `applause` counts the reactions the audience sent during the song; `encore` says that at least half of it asked for one more. */
export type Performance = Video & { name: string; people: string[]; faces: Face[]; score: number | null; applause: number; encore: boolean };
export type Result = { name: string; people: string[]; faces: Face[]; title: string; score: number | null; applause: number; encore: boolean };

export type PartyView = {
  code: string; phase: Phase; paused: boolean; remainingMs: number;
  current: SongView | null; queue: SongView[]; result: Result | null; history: Performance[];
  performed: number; ended: boolean; lights: string[]; votes: number; voters: number;
  /** Who has already voted in this round; never what they voted. */
  voted: string[];
  myVote: number | null; me: string | null; host: string | null; people: PersonView[];
};
export type RoomState = PartyView & {
  t: "state"; canSearch: boolean; volumes: Volumes;
  /** Whether phones on the same network can find this stage without the code. */
  discoverable: boolean;
  leader: boolean; mics: string[]; voices: { cid: string; badge: number }[]; singerHere: boolean;
  clock: Clock | null; listeners?: { cid: string; mine: boolean }[];
};

// The same shapes as the DOM types, which the Worker does not have.
export type IceServer = { urls: string | string[]; username?: string; credential?: string };
export type SessionDescription = { type: "offer" | "answer" | "pranswer" | "rollback"; sdp?: string };
export type IceCandidate = { candidate?: string; sdpMid?: string | null; sdpMLineIndex?: number | null; usernameFragment?: string | null };

export type SignalData = {
  n: number; fromMic?: boolean; near?: boolean; captureMs?: number;
  offer?: SessionDescription; answer?: SessionDescription; candidate?: IceCandidate;
};
/** How the voice reaches a screen: inside the home network, straight across the internet, or through a relay. */
export const ROUTES = ["home", "direct", "relay"] as const;
export type Route = (typeof ROUTES)[number];
export type Hearing = { mine: boolean; level: number; playing: boolean; delay: number; loss: number; cuts: number; route: Route | null };
/** A stage a phone on the same network may join. */
export type NearbyStage = { code: string; host: string | null; people: number };

export type ClientMessage =
  | { t: "ping"; t0: number }
  | { t: "tv"; token: string }
  | { t: "screen"; screen: string }
  | { t: "join"; token: string; name: string; screen: string | null; badge?: number }
  | { t: "ended" | "failed" | "remove" | "promote"; key: number }
  | ({ t: "clock" } & Clock)
  | { t: "signal"; to: string; data: SignalData }
  | ({ t: "hearing"; from: string } & Omit<Hearing, "mine">)
  | { t: "report"; info: unknown }
  | { t: "start" | "skip" | "endParty" | "leave" | "dare" }
  | { t: "pause" | "mic" | "light" | "discoverable"; on: boolean }
  | { t: "passHost" | "kick"; id: string }
  | { t: "volume"; voice?: number; music?: number }
  | { t: "watch"; screen: string | null }
  | { t: "profile"; name: string; badge?: number }
  | { t: "invite"; key: number; id: string | null }
  | { t: "respond"; key: number; accept: boolean }
  | { t: "vote"; score: number }
  | { t: "add"; link: string }
  | { t: "search"; q: string }
  | { t: "react"; kind: ReactionKind };

export type ServerMessage =
  | { t: "pong"; t0: number; now: number }
  | { t: "hello"; ice: IceServer[] }
  | RoomState
  | ({ t: "clock" } & Clock)
  | { t: "signal"; from: string; data: SignalData }
  | ({ t: "hearing" } & Hearing)
  | { t: "reaction"; kind: ReactionKind; name: string; badge: number }
  | { t: "error"; message: string }
  | { t: "added" }
  | { t: "results"; list: Video[] }
  | { t: "noRoom" }
  | { t: "removed" };

/** A shared TV ("tv") or an extra screen ("c-…") that a person can stand in front of. */
export const SHARED_SCREEN = /^(tv|c-\w{4,12})$/;
export const EXTRA_SCREEN = /^c-\w{4,12}$/;
export const ROOM_CODE = /^[A-Z0-9]{5}$/;
