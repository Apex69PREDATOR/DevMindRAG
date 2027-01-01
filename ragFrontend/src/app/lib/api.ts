export const API_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000").replace(/\/$/, "");

export type User = {
  id: string;
  email: string;
};

export type Repository = {
  id: string;
  owner: string;
  name: string;
  fullName: string;
  status: string;
  chunksCount: number;
  checkpoint: number;
  lastSyncedAt: string | null;
  isPrivate: boolean;
  isStale: boolean;
};

export type RepositoryFreshness = {
  isStale: boolean;
  lastSyncedAt: string | null;
  lastCommitedAt: string | null;
  behindBy: string | null;
  message: string;
};

export type Source = Record<string, unknown>;

export type Message = {
  role: "user" | "assistant";
  text: string;
  sources?: Source[];
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  const body = await response.text();
  const data: unknown = body ? JSON.parse(body) : null;

  if (!response.ok) {
    const message =
      typeof data === "object" && data !== null && "message" in data && typeof data.message === "string"
        ? data.message
        : typeof data === "object" && data !== null && "error" in data && typeof data.error === "string"
          ? data.error
          : `Request failed (${response.status})`;
    throw new ApiError(message, response.status);
  }

  return data as T;
}

export function displayDate(value: string | null) {
  if (!value) return "Not synced yet";
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
}
