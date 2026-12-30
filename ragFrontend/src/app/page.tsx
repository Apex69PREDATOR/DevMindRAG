"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";

const API_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000").replace(/\/$/, "");

type User = {
  id: string;
  email: string;
};

type Repository = {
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

type RepositoryFreshness = {
  isStale: boolean;
  lastSyncedAt: string | null;
  lastCommitedAt: string | null;
  behindBy: string | null;
  message: string;
};

type Source = Record<string, unknown>;

type Message = {
  role: "user" | "assistant";
  text: string;
  sources?: Source[];
};

const CODE_KEYWORDS = new Set([
  "async", "await", "break", "case", "catch", "class", "const", "continue", "def", "do", "else", "enum",
  "export", "extends", "fn", "for", "from", "func", "function", "if", "implements", "import", "in",
  "interface", "let", "match", "new", "package", "private", "protected", "public", "return", "static",
  "struct", "switch", "throw", "try", "type", "use", "var", "while", "yield",
]);

function CodeBlock({ code, language }: { code: string; language: string }) {
  const [copyLabel, setCopyLabel] = useState("Copy");
  const tokens: Array<{ text: string; kind: string }> = [];
  const tokenPattern = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\b(true|false|null|undefined|None|nil|True|False)\b|\b(\d+(?:\.\d+)?)\b|([A-Za-z_$][\w$]*)(?=\s*\()|([A-Za-z_$][\w$]*)/g;
  let lastIndex = 0;

  for (const match of code.matchAll(tokenPattern)) {
    const index = match.index ?? 0;
    if (index > lastIndex) tokens.push({ text: code.slice(lastIndex, index), kind: "" });
    const text = match[0];
    let kind = "";
    if (match[1]) kind = "code-comment";
    else if (match[2]) kind = "code-string";
    else if (match[3]) kind = "code-literal";
    else if (match[4]) kind = "code-number";
    else if (match[5]) kind = "code-function";
    else if (match[6] && CODE_KEYWORDS.has(text)) kind = "code-keyword";
    tokens.push({ text, kind });
    lastIndex = index + text.length;
  }
  if (lastIndex < code.length) tokens.push({ text: code.slice(lastIndex), kind: "" });

  const lines: Array<Array<React.ReactNode>> = [[]];
  tokens.forEach((token, tokenIndex) => {
    token.text.split("\n").forEach((part, partIndex, parts) => {
      if (part) {
        lines[lines.length - 1].push(
          token.kind
            ? <span className={token.kind} key={`${tokenIndex}-${partIndex}`}>{part}</span>
            : part,
        );
      }
      if (partIndex < parts.length - 1) lines.push([]);
    });
  });

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setCopyLabel("Copied");
      window.setTimeout(() => setCopyLabel("Copy"), 1500);
    } catch {
      setCopyLabel("Copy failed");
      window.setTimeout(() => setCopyLabel("Copy"), 2000);
    }
  }

  return (
    <div className="code-block">
      <div className="code-toolbar">
        <span className="code-language">{language || "code"}</span>
        <button className="code-copy" type="button" onClick={() => void copyCode()}>{copyLabel}</button>
      </div>
      <pre className="code-pre"><code>{lines.map((parts, index) => (
        <span className="code-line" key={index}><span className="code-line-number">{index + 1}</span><span className="code-line-content">{parts.length ? parts : "\u00a0"}</span></span>
      ))}</code></pre>
    </div>
  );
}

function MessageText({ text }: { text: string }) {
  const segments: Array<{ type: "prose" | "code"; text: string; language?: string }> = [];
  const fencePattern = /```([^\r\n`]*)\r?\n([\s\S]*?)(?:```|$)/g;
  let lastIndex = 0;

  for (const match of text.matchAll(fencePattern)) {
    const index = match.index ?? 0;
    if (index > lastIndex) segments.push({ type: "prose", text: text.slice(lastIndex, index) });
    segments.push({ type: "code", language: match[1].trim(), text: match[2].replace(/\n$/, "") });
    lastIndex = index + match[0].length;
  }
  if (lastIndex < text.length || segments.length === 0) {
    segments.push({ type: "prose", text: text.slice(lastIndex) });
  }

  return (
    <div className="message-text">
      {segments.map((segment, index) => {
        if (segment.type === "code") {
          return <CodeBlock code={segment.text} language={segment.language ?? ""} key={`code-${index}`} />;
        }
        const parts = segment.text.split(/(`[^`\n]+`)/g);
        return (
          <p key={`prose-${index}`}>{parts.map((part, partIndex) => (
            part.startsWith("`") && part.endsWith("`")
              ? <code className="inline-code" key={partIndex}>{part.slice(1, -1)}</code>
              : part
          ))}</p>
        );
      })}
    </div>
  );
}

class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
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

function Icon({
  name,
  size = 18,
}: {
  name: string;
  size?: number;
}) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };

  switch (name) {
    case "grid":
      return <svg {...common}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>;
    case "repo":
      return <svg {...common}><circle cx="6" cy="6" r="3" /><path d="M6 9v12m0-7h8a4 4 0 0 0 4-4V9" /><circle cx="18" cy="6" r="3" /></svg>;
    case "chat":
      return <svg {...common}><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z" /></svg>;
    case "plus":
      return <svg {...common}><path d="M12 5v14m-7-7h14" /></svg>;
    case "search":
      return <svg {...common}><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>;
    case "arrow":
      return <svg {...common}><path d="M5 12h14m-7-7 7 7-7 7" /></svg>;
    case "github":
      return <svg {...common} fill="currentColor" stroke="none"><path d="M12 .9a11.2 11.2 0 0 0-3.54 21.82c.56.1.77-.24.77-.54v-2.1c-3.13.68-3.79-1.33-3.79-1.33-.51-1.3-1.25-1.65-1.25-1.65-1.02-.7.08-.68.08-.68 1.12.08 1.71 1.15 1.71 1.15 1 .1.79 2.4 3.59 1.68.1-.73.39-1.22.7-1.5-2.5-.29-5.13-1.25-5.13-5.56 0-1.23.44-2.24 1.16-3.03-.12-.29-.5-1.44.11-2.99 0 0 .95-.3 3.08 1.16a10.7 10.7 0 0 1 5.61 0c2.13-1.46 3.08-1.16 3.08-1.16.61 1.55.23 2.7.11 2.99.72.79 1.16 1.8 1.16 3.03 0 4.32-2.63 5.27-5.14 5.55.4.35.75 1.03.75 2.08v3.08c0 .3.2.65.78.54A11.2 11.2 0 0 0 12 .9Z" /></svg>;
    case "lock":
      return <svg {...common}><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>;
    case "refresh":
      return <svg {...common}><path d="M20 7v5h-5M4 17v-5h5" /><path d="M5.5 9a7 7 0 0 1 11.6-2.6L20 12M4 12l2.9 5.6A7 7 0 0 0 18.5 15" /></svg>;
    case "trash":
      return <svg {...common}><path d="M3 6h18m-2 0-.9 14H5.9L5 6m4 0V4h6v2m-5 4v6m4-6v6" /></svg>;
    case "spark":
      return <svg {...common}><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Zm7 12 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z" /></svg>;
    case "check":
      return <svg {...common}><path d="m5 12 4 4L19 6" /></svg>;
    case "clock":
      return <svg {...common}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>;
    default:
      return <svg {...common}><circle cx="12" cy="12" r="9" /></svg>;
  }
}

function displayDate(value: string | null) {
  if (!value) return "Not synced yet";
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
}

function sourceTitle(source: Source, index: number) {
  let title = `Source ${index + 1}`;
  for (const key of ["filePath", "path", "file", "name", "source"]) {
    if (typeof source[key] === "string") {
      title = source[key] as string;
      break;
    }
  }
  const lines = source.lines;
  if (typeof lines === "object" && lines !== null && "start" in lines && "end" in lines &&
      typeof lines.start === "number" && typeof lines.end === "number") {
    return `${title} · L${lines.start}-${lines.end}`;
  }
  return title;
}

function sourceGithubUrl(repoFullName: string, source: Source) {
  const [owner, repo, ...extraRepoParts] = repoFullName.split("/");
  const file = source.file;
  if (
    extraRepoParts.length > 0 ||
    !/^[A-Za-z0-9_.-]+$/.test(owner) ||
    !/^[A-Za-z0-9_.-]+$/.test(repo) ||
    typeof file !== "string" ||
    file.startsWith("/") ||
    file.includes("\\")
  ) {
    return null;
  }

  const pathParts = file.split("/");
  if (pathParts.some((part) => !part || part === "." || part === ".." || /[\u0000-\u001f]/.test(part))) {
    return null;
  }

  const lines = source.lines;
  let lineFragment = "";
  if (
    typeof lines === "object" &&
    lines !== null &&
    "start" in lines &&
    typeof lines.start === "number" &&
    Number.isInteger(lines.start) &&
    lines.start > 0
  ) {
    const end = "end" in lines && typeof lines.end === "number" &&
      Number.isInteger(lines.end) && lines.end >= lines.start
      ? lines.end
      : lines.start;
    lineFragment = `#L${lines.start}${end > lines.start ? `-L${end}` : ""}`;
  }

  const encodedPath = pathParts.map((part) => encodeURIComponent(part)).join("/");
  return `https://github.com/${owner}/${repo}/blob/HEAD/${encodedPath}${lineFragment}`;
}

function toMessages(history: Array<{ question: string; answer: string; source?: unknown }>): Message[] {
  return history.flatMap((entry) => {
    const sources = Array.isArray(entry.source)
      ? entry.source.filter((source): source is Source => typeof source === "object" && source !== null)
      : [];
    return [
      { role: "user" as const, text: entry.question },
      { role: "assistant" as const, text: entry.answer, sources },
    ];
  });
}

export default function Home() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [repositories, setRepositories] = useState<Repository[]>([]);
  const [repositoriesLoading, setRepositoriesLoading] = useState(false);
  const [resyncingRepoIds, setResyncingRepoIds] = useState<Set<string>>(() => new Set());
  const [freshnessByRepoId, setFreshnessByRepoId] = useState<Record<string, RepositoryFreshness>>({});
  const [checkingFreshnessRepoIds, setCheckingFreshnessRepoIds] = useState<Set<string>>(() => new Set());
  const [checkingChatFreshness, setCheckingChatFreshness] = useState(false);
  const [activeView, setActiveView] = useState<"repositories" | "chat">("repositories");
  const [selectedRepoId, setSelectedRepoId] = useState("");
  const [filter, setFilter] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [repoUrl, setRepoUrl] = useState("");
  const [adding, setAdding] = useState(false);
  const [chatMessages, setChatMessages] = useState<Message[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const selectedRepo = repositories.find((repo) => repo.id === selectedRepoId) ?? null;
  const readyCount = repositories.filter((repo) => repo.status === "ingested").length;
  const totalChunks = repositories.reduce((total, repo) => total + (repo.chunksCount || 0), 0);
  const chatRepoId = selectedRepo?.id;
  const chatRepoStatus = selectedRepo?.status;
  const selectedRepoFreshness = selectedRepo ? freshnessByRepoId[selectedRepo.id] : undefined;
  const visibleRepos = useMemo(
    () => repositories.filter((repo) => repo.fullName.toLowerCase().includes(filter.toLowerCase())),
    [filter, repositories],
  );

  useEffect(() => {
    let active = true;
    request<{ user: User }>("/api/auth/me")
      .then(({ user: currentUser }) => {
        if (active) setUser(currentUser);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        if (!(cause instanceof ApiError && cause.status === 401)) {
          setError(cause instanceof Error ? cause.message : "Could not connect to the API.");
        }
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const loadRepositories = useCallback(async () => {
    const result = await request<{ repos: Repository[] }>("/api/repo/");
    setRepositories(result.repos);
    setSelectedRepoId((current) => current || result.repos[0]?.id || "");
  }, []);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const load = async () => {
      try {
        const result = await request<{ repos: Repository[] }>("/api/repo/");
        if (!active) return;
        setRepositories(result.repos);
        setSelectedRepoId((current) => current || result.repos[0]?.id || "");
        setRepositoriesLoading(false);
      } catch (cause) {
        if (!active) return;
        setError(cause instanceof Error ? cause.message : "Could not load repositories.");
        setRepositoriesLoading(false);
      }
    };
    setRepositoriesLoading(true);
    void load();
    const interval = window.setInterval(() => void load(), 5000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [user]);

  useEffect(() => {
    if (activeView !== "chat" || !selectedRepo || selectedRepo.status !== "ingested") {
      setChatMessages([]);
      setChatLoading(false);
      return;
    }
    let active = true;
    setChatLoading(true);
    request<{ chatHistory: Array<{ question: string; answer: string; source?: unknown }> }>(
      `/api/chat/${chatRepoId}/history`,
    )
      .then(({ chatHistory }) => {
        if (active) setChatMessages(toMessages(chatHistory));
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load chat history.");
      })
      .finally(() => {
        if (active) setChatLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeView, chatRepoId, chatRepoStatus]);

  useEffect(() => {
    if (activeView !== "chat" || !chatRepoId || chatRepoStatus !== "ingested") {
      setCheckingChatFreshness(false);
      return;
    }

    let active = true;
    setCheckingChatFreshness(true);
    request<RepositoryFreshness>(`/api/repo/${chatRepoId}/staleness`)
      .then((result) => {
        if (!active) return;
        setFreshnessByRepoId((current) => ({ ...current, [chatRepoId]: result }));
        setRepositories((current) => current.map((repo) =>
          repo.id === chatRepoId ? { ...repo, isStale: result.isStale } : repo,
        ));
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Could not check repository freshness.");
        }
      })
      .finally(() => {
        if (active) setCheckingChatFreshness(false);
      });

    return () => {
      active = false;
    };
  }, [activeView, chatRepoId, chatRepoStatus]);

  async function handleAddRepository(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAdding(true);
    setError("");
    try {
      const result = await request<{ id: string; message: string }>("/api/repo/ingest", {
        method: "POST",
        body: JSON.stringify({ repoUrl: repoUrl.trim() }),
      });
      setNotice(result.message);
      setRepoUrl("");
      setAddOpen(false);
      await loadRepositories();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not add that repository.");
    } finally {
      setAdding(false);
    }
  }

  async function handleAsk(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedRepo || !question.trim() || asking) return;
    const submittedQuestion = question.trim();
    setQuestion("");
    setChatMessages((current) => [...current, { role: "user", text: submittedQuestion }]);
    setAsking(true);
    setError("");
    try {
      const result = await request<{ answer: string; sources: Source[] }>("/api/chat/", {
        method: "POST",
        body: JSON.stringify({ repoId: selectedRepo.id, question: submittedQuestion }),
      });
      setChatMessages((current) => [...current, {
        role: "assistant",
        text: result.answer,
        sources: result.sources,
      }]);
    } catch (cause) {
      setChatMessages((current) => current.filter((message, index) => !(message.role === "user" && index === current.length - 1)));
      setQuestion(submittedQuestion);
      setError(cause instanceof Error ? cause.message : "Could not get an answer.");
    } finally {
      setAsking(false);
    }
  }

  async function handleLogout() {
    try {
      await request("/api/auth/logout", { method: "GET" });
      setUser(null);
      setRepositories([]);
      setActiveView("repositories");
      setNotice("You have been signed out.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not sign out.");
    }
  }

  async function handleRepositoryAction(repo: Repository, action: "delete" | "resync") {
    if (action === "resync" && (repo.status === "ingesting" || resyncingRepoIds.has(repo.id))) return;
    setError("");
    if (action === "resync") {
      setResyncingRepoIds((current) => new Set(current).add(repo.id));
      setFreshnessByRepoId((current) => {
        const next = { ...current };
        delete next[repo.id];
        return next;
      });
    }
    try {
      if (action === "delete") {
        await request(`/api/repo/${repo.id}`, { method: "DELETE" });
        setNotice(`${repo.fullName} was removed.`);
      } else {
        const result = await request<{ message: string }>(`/api/repo/${repo.id}/resync`, { method: "PUT" });
        setNotice(result.message);
      }
      await loadRepositories();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : `Could not ${action} repository.`);
    } finally {
      if (action === "resync") {
        setResyncingRepoIds((current) => {
          const next = new Set(current);
          next.delete(repo.id);
          return next;
        });
      }
    }
  }

  async function handleCheckFreshness(repo: Repository) {
    if (repo.status === "ingesting" || checkingFreshnessRepoIds.has(repo.id)) return;
    setError("");
    setCheckingFreshnessRepoIds((current) => new Set(current).add(repo.id));
    try {
      const result = await request<RepositoryFreshness>(`/api/repo/${repo.id}/staleness`);
      setFreshnessByRepoId((current) => ({ ...current, [repo.id]: result }));
      setRepositories((current) => current.map((item) =>
        item.id === repo.id ? { ...item, isStale: result.isStale } : item,
      ));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : `Could not check ${repo.fullName} freshness.`);
    } finally {
      setCheckingFreshnessRepoIds((current) => {
        const next = new Set(current);
        next.delete(repo.id);
        return next;
      });
    }
  }

  async function handleClearHistory() {
    if (!selectedRepo) return;
    try {
      await request(`/api/chat/${selectedRepo.id}/history`, { method: "DELETE" });
      setChatMessages([]);
      setNotice("Chat history cleared.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not clear chat history.");
    }
  }

  if (authLoading) {
    return <main className="loading-screen"><span className="loader" />Connecting to DevMind</main>;
  }

  if (!user) {
    return (
      <main className="welcome-screen">
        <div className="welcome-glow" />
        <div className="welcome-card">
          <div className="brand-mark brand-mark-large"><Icon name="spark" size={23} /></div>
          <p className="eyebrow">YOUR CODE, WITH CONTEXT</p>
          <h1>Meet your codebase<br /><span>where it is.</span></h1>
          <p className="welcome-copy">Connect a GitHub repository and ask real questions. DevMind finds answers in your code, with sources you can verify.</p>
          {error && <div className="alert alert-error">{error}</div>}
          <a className="button button-primary button-wide" href={`${API_URL}/api/auth/github`}>
            <Icon name="github" size={19} /> Continue with GitHub
          </a>
          <div className="trust-note"><Icon name="lock" size={15} /> Your private repositories stay yours</div>
          <div className="welcome-foot"><span>Index your code</span><i /> <span>Ask anything</span><i /> <span>See the source</span></div>
        </div>
        <span className="welcome-version">DEVMIND · PRIVATE BETA</span>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#" onClick={(event) => { event.preventDefault(); setActiveView("repositories"); }}>
          <span className="brand-mark"><Icon name="spark" size={20} /></span>
          <span>devmind<span className="brand-period">.</span></span>
        </a>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="nav-list" aria-label="Main navigation">
          <button className={`nav-item ${activeView === "repositories" ? "nav-item-active" : ""}`} onClick={() => setActiveView("repositories")}>
            <Icon name="grid" /> Overview
          </button>
          <button className={`nav-item ${activeView === "chat" ? "nav-item-active" : ""}`} onClick={() => setActiveView("chat")}>
            <Icon name="chat" /> Ask your code
            <span className="nav-count">{readyCount}</span>
          </button>
          <button className={`nav-item ${activeView === "repositories" ? "nav-item-subtle" : ""}`} onClick={() => setActiveView("repositories")}>
            <Icon name="repo" /> Repositories
          </button>
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-tip">
            <div className="tip-icon"><Icon name="spark" size={17} /></div>
            <strong>Grounded answers</strong>
            <p>Every response links back to the code that informed it.</p>
          </div>
          <button className="profile-button" onClick={handleLogout} title="Sign out">
            <span className="avatar">{user.email.slice(0, 1).toUpperCase()}</span>
            <span className="profile-info"><strong>{user.email.split("@")[0]}</strong><small>{user.email}</small></span>
            <span className="profile-menu">···</span>
          </button>
        </div>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div className="breadcrumbs"><span>Workspace</span><span className="crumb-slash">/</span><strong>{activeView === "chat" ? "Ask your code" : "Overview"}</strong></div>
          <div className="topbar-right"><span className="connection-dot" /> API connected <span className="topbar-divider" /><span className="topbar-date">{new Intl.DateTimeFormat("en", { weekday: "short", month: "short", day: "numeric" }).format(new Date())}</span></div>
        </header>

        <div className="content">
          {error && <div className="alert alert-error" role="alert"><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError("")}>×</button></div>}
          {notice && <div className="alert alert-success" role="status"><Icon name="check" size={16} /><span>{notice}</span><button aria-label="Dismiss message" onClick={() => setNotice("")}>×</button></div>}

          {activeView === "repositories" ? (
            <>
              <div className="page-heading">
                <div>
                  <p className="eyebrow">YOUR WORKSPACE</p>
                  <h1>Understand your code.</h1>
                  <p className="page-subtitle">A little more context makes a big difference.</p>
                </div>
                <button className="button button-primary" onClick={() => setAddOpen(true)}><Icon name="plus" size={17} /> Add repository</button>
              </div>

              <div className="welcome-banner">
                <div className="banner-art"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="banner-core"><Icon name="spark" size={24} /></div><span className="orbit-node node-one" /><span className="orbit-node node-two" /><span className="orbit-node node-three" /></div>
                <div className="banner-copy">
                  <span className="banner-kicker">A BETTER WAY TO EXPLORE</span>
                  <h2>Your codebase has answers.</h2>
                  <p>Index a repository, then ask questions in plain English. Get clear explanations grounded in your actual source files.</p>
                  <button className="text-button" onClick={() => setAddOpen(true)}>Connect your first repo <Icon name="arrow" size={15} /></button>
                </div>
                <span className="banner-number">01 <i /> 03</span>
              </div>

              <div className="stats-grid">
                <article className="stat-card"><span className="stat-icon mint"><Icon name="repo" /></span><div><span className="stat-label">Repositories</span><strong>{repositories.length}</strong><small>connected to your workspace</small></div></article>
                <article className="stat-card"><span className="stat-icon violet"><Icon name="check" /></span><div><span className="stat-label">Ready to explore</span><strong>{readyCount}</strong><small>successfully indexed</small></div></article>
                <article className="stat-card"><span className="stat-icon peach"><Icon name="spark" /></span><div><span className="stat-label">Code chunks</span><strong>{totalChunks.toLocaleString()}</strong><small>available for answers</small></div></article>
              </div>

              <div className="section-heading">
                <div><h2>Your repositories</h2><p>Manage your indexed code and jump into a conversation.</p></div>
                <label className="search-box"><Icon name="search" size={16} /><input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Find a repository" aria-label="Find a repository" /></label>
              </div>

              {repositoriesLoading && repositories.length === 0 ? (
                <div className="empty-panel"><span className="loader" /><p>Loading your repositories...</p></div>
              ) : visibleRepos.length === 0 ? (
                <div className="empty-panel">
                  <span className="empty-icon"><Icon name={filter ? "search" : "repo"} size={22} /></span>
                  <h3>{filter ? "No repositories match" : "Your workspace is ready"}</h3>
                  <p>{filter ? "Try another repository name." : "Connect a GitHub repository to start asking questions about your code."}</p>
                  {!filter && <button className="button button-secondary" onClick={() => setAddOpen(true)}><Icon name="plus" size={16} /> Connect a repository</button>}
                </div>
              ) : (
                <div className="repository-list">
                  {visibleRepos.map((repo) => (
                    <article className="repository-row" key={repo.id}>
                      <div className="repo-avatar"><Icon name="repo" size={19} /></div>
                      <div className="repo-main">
                        <div className="repo-title"><strong>{repo.name}</strong>{repo.isPrivate && <span className="private-tag"><Icon name="lock" size={12} /> Private</span>}</div>
                        <span className="repo-fullname">{repo.fullName}</span>
                      </div>
                      <div className="repo-metrics"><span className="status-pill"><i className={`status-dot status-${repo.status}`} />{repo.status === "ingested" ? "Ready" : repo.status === "ingesting" ? "Indexing" : repo.status === "failed" ? "Needs attention" : repo.status}</span><span>{repo.chunksCount.toLocaleString()} chunks</span></div>
                      <div className="repo-synced"><span>Last indexed</span><strong>{displayDate(repo.lastSyncedAt)}</strong></div>
                      {(() => {
                        const freshness = freshnessByRepoId[repo.id];
                        const isStale = freshness?.isStale ?? repo.isStale;
                        return (
                          <div className={`repo-freshness ${isStale ? "repo-freshness-stale" : freshness ? "repo-freshness-current" : ""}`} aria-live="polite">
                            <span>{checkingFreshnessRepoIds.has(repo.id) ? "Checking GitHub..." : isStale ? "Re-index recommended" : freshness ? "Up to date" : "Freshness not checked"}</span>
                            {isStale && freshness?.lastCommitedAt && <small>Latest commit {displayDate(freshness.lastCommitedAt)}</small>}
                          </div>
                        );
                      })()}
                      <div className="repo-actions">
                        {repo.status === "ingested" && <button className="button button-small button-dark" onClick={() => { setSelectedRepoId(repo.id); setActiveView("chat"); }}><Icon name="chat" size={15} /> Ask</button>}
                        <button
                          className="button button-small button-secondary"
                          disabled={repo.status === "ingesting" || checkingFreshnessRepoIds.has(repo.id)}
                          onClick={() => void handleCheckFreshness(repo)}
                          title="Compare the indexed version with the latest GitHub commit"
                        >
                          <Icon name="clock" size={14} />{checkingFreshnessRepoIds.has(repo.id) ? "Checking" : "Check freshness"}
                        </button>
                        <button
                          className="button button-small button-secondary"
                          disabled={repo.status === "ingesting" || resyncingRepoIds.has(repo.id)}
                          title={repo.status === "ingesting" ? "Indexing is already in progress" : "Re-index repository"}
                          onClick={() => {
                            if (window.confirm(`Re-index ${repo.fullName}? Its current code index will be replaced.`)) {
                              void handleRepositoryAction(repo, "resync");
                            }
                          }}
                        >
                          <Icon name="refresh" size={14} />{repo.status === "ingesting" || resyncingRepoIds.has(repo.id) ? "Indexing" : "Re-index"}
                        </button>
                        <button className="icon-button danger-hover" title="Remove repository" onClick={() => { if (window.confirm(`Remove ${repo.fullName} and its chat history?`)) void handleRepositoryAction(repo, "delete"); }}><Icon name="trash" size={16} /></button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
              <p className="auto-refresh"><Icon name="refresh" size={13} /> Repository status refreshes automatically while indexing</p>
            </>
          ) : (
            <div className="chat-page">
              <div className="chat-heading">
                <div><p className="eyebrow">CODEBASE ASSISTANT</p><h1>Ask your code.</h1><p className="page-subtitle">Get answers grounded in your repository, not guesswork.</p></div>
                <div className="repo-picker-wrap">
                  <label htmlFor="repo-picker">ASKING ABOUT</label>
                  <select id="repo-picker" value={selectedRepoId} onChange={(event) => setSelectedRepoId(event.target.value)}>
                    <option value="">Choose a repository</option>
                    {repositories.map((repo) => <option key={repo.id} value={repo.id} disabled={repo.status !== "ingested"}>{repo.fullName}{repo.status !== "ingested" ? ` · ${repo.status}` : ""}</option>)}
                  </select>
                </div>
              </div>
              {selectedRepo?.status === "ingested" && checkingChatFreshness && (
                <div className="chat-freshness chat-freshness-checking" role="status">
                  <Icon name="clock" size={17} /> Checking the latest GitHub commit...
                </div>
              )}
              {selectedRepo?.status === "ingested" && !checkingChatFreshness && selectedRepoFreshness?.isStale && (
                <div className="chat-freshness chat-freshness-warning" role="alert">
                  <Icon name="clock" size={18} />
                  <div className="chat-freshness-copy">
                    <strong>This repo is behind the latest commit. Re-ingestion is recommended.</strong>
                    {selectedRepoFreshness.lastCommitedAt && <span>Latest GitHub commit: {displayDate(selectedRepoFreshness.lastCommitedAt)}</span>}
                  </div>
                  <button
                    className="button button-small button-reingest"
                    disabled={resyncingRepoIds.has(selectedRepo.id)}
                    onClick={() => {
                      if (window.confirm(`Re-ingest ${selectedRepo.fullName}? Its current code index will be replaced.`)) {
                        void handleRepositoryAction(selectedRepo, "resync");
                      }
                    }}
                  >
                    <Icon name="refresh" size={14} />{resyncingRepoIds.has(selectedRepo.id) ? "Starting..." : "Re-ingest"}
                  </button>
                </div>
              )}
              {selectedRepo?.status === "ingested" && !checkingChatFreshness && selectedRepoFreshness && !selectedRepoFreshness.isStale && (
                <div className="chat-freshness chat-freshness-current" role="status">
                  <Icon name="check" size={16} /> This repository is up to date with its latest GitHub commit.
                </div>
              )}
              <div className="chat-panel">
                {!selectedRepo ? (
                  <div className="chat-empty"><span className="empty-icon"><Icon name="chat" size={22} /></span><h2>Choose a repository to begin</h2><p>First connect and index a repository. Then ask how your code works.</p><button className="button button-secondary" onClick={() => setAddOpen(true)}><Icon name="plus" size={16} /> Add repository</button></div>
                ) : selectedRepo.status !== "ingested" ? (
                  <div className="chat-empty"><span className="empty-icon"><Icon name="clock" size={22} /></span><h2>This repository is still getting ready</h2><p>We will make it available for questions when indexing is complete.</p><span className="status-pill"><i className={`status-dot status-${selectedRepo.status}`} />{selectedRepo.status}</span></div>
                ) : (
                  <>
                    <div className="chat-toolbar"><span><span className="connection-dot" /> Connected to <strong>{selectedRepo.fullName}</strong></span>{chatMessages.length > 0 && <button className="text-button muted-button" onClick={() => void handleClearHistory()}>Clear history</button>}</div>
                    <div className="messages">
                      {chatLoading ? <div className="chat-loading"><span className="loader" /> Loading conversation...</div> : chatMessages.length === 0 ? (
                        <div className="chat-empty chat-empty-inline"><span className="empty-icon"><Icon name="spark" size={22} /></span><h2>What would you like to understand?</h2><p>Ask about architecture, a function, or how different parts fit together.</p><div className="suggestion-list"><button onClick={() => setQuestion("How is this project structured?")}>How is this project structured?</button><button onClick={() => setQuestion("Where does authentication happen?")}>Where does authentication happen?</button><button onClick={() => setQuestion("What are the main API routes?")}>What are the main API routes?</button></div></div>
                      ) : chatMessages.map((message, index) => (
                        <article className={`message message-${message.role}`} key={`${message.role}-${index}`}>
                          <span className={`message-avatar ${message.role === "assistant" ? "assistant-avatar" : ""}`}>{message.role === "assistant" ? <Icon name="spark" size={16} /> : user.email.slice(0, 1).toUpperCase()}</span>
                          <div className="message-content"><span className="message-author">{message.role === "assistant" ? "DevMind" : "You"}</span><MessageText text={message.text} />
                            {!!message.sources?.length && <div className="source-list"><span className="source-label">SOURCES</span>{message.sources.map((source, sourceIndex) => {
                              const title = sourceTitle(source, sourceIndex);
                              const href = selectedRepo ? sourceGithubUrl(selectedRepo.fullName, source) : null;
                              return href
                                ? <a className="source-chip" href={href} target="_blank" rel="noopener noreferrer" key={`${title}-${sourceIndex}`} title={`Open ${title} on GitHub`}><Icon name="repo" size={12} />{title}</a>
                                : <span className="source-chip" key={`${title}-${sourceIndex}`}><Icon name="repo" size={12} />{title}</span>;
                            })}</div>}
                          </div>
                        </article>
                      ))}
                      {asking && <div className="typing-indicator"><span className="message-avatar assistant-avatar"><Icon name="spark" size={16} /></span><span className="typing-dots"><i /><i /><i /></span><span>Searching your code...</span></div>}
                    </div>
                    <form className="question-form" onSubmit={handleAsk}>
                      <textarea value={question} onChange={(event) => setQuestion(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} placeholder={`Ask anything about ${selectedRepo.name}...`} rows={2} disabled={asking} />
                      <div className="question-form-bottom"><span><kbd>Enter</kbd> to ask · <kbd>Shift + Enter</kbd> for a new line</span><button className="button button-primary button-send" type="submit" disabled={asking || !question.trim()}>{asking ? "Thinking..." : "Ask DevMind"} <Icon name="arrow" size={15} /></button></div>
                    </form>
                  </>
                )}
              </div>
              <p className="chat-footnote"><Icon name="lock" size={13} /> Responses are generated from indexed repository code and may need verification.</p>
            </div>
          )}
        </div>
      </section>

      {addOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setAddOpen(false); }}>
          <section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
            <button className="modal-close" aria-label="Close dialog" onClick={() => setAddOpen(false)}>×</button>
            <span className="modal-icon"><Icon name="repo" size={20} /></span>
            <p className="eyebrow">NEW REPOSITORY</p>
            <h2 id="modal-title">Bring your code into context.</h2>
            <p className="modal-copy">Paste a GitHub repository URL. DevMind will index the code so you can ask questions about it.</p>
            <form onSubmit={handleAddRepository}>
              <label className="field-label" htmlFor="repo-url">GITHUB REPOSITORY URL</label>
              <input id="repo-url" className="text-input" type="url" required pattern="https://github\.com/.+/.+" placeholder="https://github.com/owner/repository" value={repoUrl} onChange={(event) => setRepoUrl(event.target.value)} autoFocus />
              <p className="field-help"><Icon name="lock" size={13} /> Private repositories are supported through your GitHub connection.</p>
              <button className="button button-primary button-wide" type="submit" disabled={adding}>{adding ? <><span className="button-spinner" /> Starting indexing...</> : <><Icon name="plus" size={16} /> Connect repository</>}</button>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}
