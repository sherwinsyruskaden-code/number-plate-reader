export type Status = "confirmed" | "uncertain" | "unreadable";
export type Job = {
  id: string;
  name: string;
  created: string;
  seconds: number;
  width: number;
  height: number;
  fps: number;
  bytes: number;
  sha256: string;
  status: string;
  progress: number;
  count: number;
  revision: number;
  elapsed: number | null;
  finished: string | null;
  model: string | null;
  error?: string;
};
export type Reading = {
  frame: number;
  raw: string;
  ocr: number;
  detector: number;
  box: number[];
  glyphs?: number[] | null;
};
export type Hit = {
  id: number;
  job_id: string;
  vehicle_id: number | null;
  track: number;
  plate: string | null;
  status: Status;
  confidence: number | null;
  agree: number;
  reads: number;
  first_ms: number;
  last_ms: number;
  name: string;
  created: string;
  fps: number;
  reviewed: boolean;
};
export type Decision = {
  id: number;
  sighting_id: number;
  before_text: string | null;
  after_text: string | null;
  before_status: string;
  after_status: string;
  reviewer: string;
  reason: string;
  created: string;
};
export type Candidate = {
  text: string;
  frames?: number;
  count?: number;
  score: number;
  valid: boolean;
};
export type Detail = Hit & {
  evidence: Reading[];
  detector_mean: number | null;
  valid_format: boolean;
  history: Decision[];
  machine: {
    plate: string | null;
    status: Status;
    checks: { passed: boolean; rule: string }[];
  };
  reason: string;
  support: number[];
  candidates: Candidate[];
};
export type Track = Hit & {
  evidence: Reading[];
  reason: string;
  full_path: boolean;
  path: number[][];
};
export type Vehicle = {
  id: number;
  plate: string;
  count: number;
  videos: number;
  first: string;
  latest: string;
};
export type Quality = {
  frame: number;
  width: number;
  height: number;
  sharpness: number;
  brightness: number;
  contrast: number;
  edge_cut: boolean;
  flags: string[];
};
export type Analytics = {
  sightings: number;
  reads: number;
  reviewed: number;
  vehicles: number;
  status: Record<Status, number>;
  ocr_bins: number[];
  detector_bins: number[];
  days: ({ day: string } & Record<Status, number>)[];
  failures: { reason: string; count: number }[];
  videos: {
    id: string;
    name: string;
    counts: Partial<Record<Status, number>>;
    reads: number;
    seconds?: number;
    elapsed?: number | null;
  }[];
};
export type Health = {
  database: boolean;
  worker: boolean;
  gpu: {
    name: string;
    temperature: number;
    used: number;
    total: number;
  } | null;
  disk_free: number;
  disk_total: number;
  model: string | null;
};
