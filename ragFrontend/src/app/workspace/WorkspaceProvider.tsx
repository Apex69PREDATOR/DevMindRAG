"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { ApiError, request } from "../lib/api";
import type { Repository, RepositoryFreshness, User } from "../lib/api";
import Icon from "../components/Icon";

type WorkspaceValue = {
  user: User | null;
  authLoading: boolean;
  repositories: Repository[];
  repositoriesLoading: boolean;
  selectedRepoId: string;
  selectedRepo: Repository | null;
  readyCount: number;
  error: string;
  notice: string;
  setError: (message: string) => void;
  setNotice: (message: string) => void;
  setSelectedRepoId: (id: string) => void;
  loadRepositories: () => Promise<void>;
  handleLogout: () => Promise<void>;
  handleRepositoryAction: (repo: Repository, action: "delete" | "resync") => Promise<void>;
  handleCheckFreshness: (repo: Repository) => Promise<void>;
  checkFreshness: (repoId: string) => Promise<RepositoryFreshness>;
  freshnessByRepoId: Record<string, RepositoryFreshness>;
  checkingFreshnessRepoIds: Set<string>;
  resyncingRepoIds: Set<string>;
};

const WorkspaceContext = createContext<WorkspaceValue | null>(null);

export function useWorkspace() {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error("useWorkspace must be used within a WorkspaceProvider.");
  return context;
}

function WorkspaceGuard({ children }: { children: ReactNode }) {
  const { authLoading, user } = useWorkspace();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!authLoading && !user) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [authLoading, pathname, router, user]);

  if (authLoading || !user) {
    return <main className="loading-screen"><span className="loader" />Checking your session</main>;
  }
  return children;
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [repositories, setRepositories] = useState<Repository[]>([]);
  const [repositoriesLoading, setRepositoriesLoading] = useState(false);
  const [selectedRepoId, setSelectedRepoIdState] = useState("");
  const [freshnessByRepoId, setFreshnessByRepoId] = useState<Record<string, RepositoryFreshness>>({});
  const [checkingFreshnessRepoIds, setCheckingFreshnessRepoIds] = useState<Set<string>>(() => new Set());
  const [resyncingRepoIds, setResyncingRepoIds] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const router = useRouter();

  const selectedRepo = repositories.find((repo) => repo.id === selectedRepoId) ?? null;
  const readyCount = repositories.filter((repo) => repo.status === "ingested").length;

  const setSelectedRepoId = useCallback((id: string) => {
    setSelectedRepoIdState(id);
  }, []);

  const loadRepositories = useCallback(async () => {
    const result = await request<{ repos: Repository[] }>("/api/repo/");
    setRepositories(result.repos);
    setSelectedRepoIdState((current) => current || result.repos[0]?.id || "");
  }, []);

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

  useEffect(() => {
    if (!user) return;
    let active = true;
    const load = async () => {
      try {
        const result = await request<{ repos: Repository[] }>("/api/repo/");
        if (!active) return;
        setRepositories(result.repos);
        setSelectedRepoIdState((current) =>
          current && result.repos.some((repo) => repo.id === current)
            ? current
            : result.repos[0]?.id || "",
        );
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

  const checkFreshness = useCallback(async (repoId: string) => {
    const result = await request<RepositoryFreshness>(`/api/repo/${repoId}/staleness`);
    setFreshnessByRepoId((current) => ({ ...current, [repoId]: result }));
    setRepositories((current) => current.map((repo) =>
      repo.id === repoId ? { ...repo, isStale: result.isStale } : repo,
    ));
    return result;
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await request("/api/auth/logout", { method: "GET" });
      setUser(null);
      setRepositories([]);
      setSelectedRepoIdState("");
      setNotice("You have been signed out.");
      router.replace("/login");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not sign out.");
    }
  }, [router]);

  const handleRepositoryAction = useCallback(async (repo: Repository, action: "delete" | "resync") => {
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
  }, [loadRepositories, resyncingRepoIds]);

  const handleCheckFreshness = useCallback(async (repo: Repository) => {
    if (repo.status === "ingesting" || checkingFreshnessRepoIds.has(repo.id)) return;
    setError("");
    setCheckingFreshnessRepoIds((current) => new Set(current).add(repo.id));
    try {
      await checkFreshness(repo.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : `Could not check ${repo.fullName} freshness.`);
    } finally {
      setCheckingFreshnessRepoIds((current) => {
        const next = new Set(current);
        next.delete(repo.id);
        return next;
      });
    }
  }, [checkFreshness, checkingFreshnessRepoIds]);

  const value: WorkspaceValue = {
    user,
    authLoading,
    repositories,
    repositoriesLoading,
    selectedRepoId,
    selectedRepo,
    readyCount,
    error,
    notice,
    setError,
    setNotice,
    setSelectedRepoId,
    loadRepositories,
    handleLogout,
    handleRepositoryAction,
    handleCheckFreshness,
    checkFreshness,
    freshnessByRepoId,
    checkingFreshnessRepoIds,
    resyncingRepoIds,
  };

  return (
    <WorkspaceContext.Provider value={value}>
      <WorkspaceGuard>{children}</WorkspaceGuard>
    </WorkspaceContext.Provider>
  );
}

export function WorkspaceFrame({ children }: { children: ReactNode }) {
  const {
    user, readyCount, error, notice, setError, setNotice, handleLogout,
  } = useWorkspace();
  const pathname = usePathname();
  const pageName = pathname === "/chat" ? "Ask your code" : "Overview";

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <Link className="brand" href="/repositories">
          <span className="brand-mark"><Icon name="spark" size={20} /></span>
          <span>devmind<span className="brand-period">.</span></span>
        </Link>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="nav-list" aria-label="Main navigation">
          <Link className={`nav-item ${pathname === "/repositories" ? "nav-item-active" : ""}`} href="/repositories"><Icon name="grid" /> Overview</Link>
          <Link className={`nav-item ${pathname === "/chat" ? "nav-item-active" : ""}`} href="/chat"><Icon name="chat" /> Ask your code<span className="nav-count">{readyCount}</span></Link>
          <Link className={`nav-item ${pathname === "/repositories" ? "nav-item-subtle" : ""}`} href="/repositories"><Icon name="repo" /> Repositories</Link>
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-tip">
            <div className="tip-icon"><Icon name="spark" size={17} /></div>
            <strong>Grounded answers</strong>
            <p>Every response links back to the code that informed it.</p>
          </div>
          <button className="profile-button" onClick={() => void handleLogout()} title="Sign out">
            <span className="avatar">{user?.email.slice(0, 1).toUpperCase()}</span>
            <span className="profile-info"><strong>{user?.email.split("@")[0]}</strong><small>{user?.email}</small></span>
            <span className="profile-menu">···</span>
          </button>
        </div>
      </aside>
      <section className="workspace">
        <header className="topbar">
          <div className="breadcrumbs"><span>Workspace</span><span className="crumb-slash">/</span><strong>{pageName}</strong></div>
          <div className="topbar-right"><span className="connection-dot" /> API connected <span className="topbar-divider" /><span className="topbar-date">{new Intl.DateTimeFormat("en", { weekday: "short", month: "short", day: "numeric" }).format(new Date())}</span></div>
        </header>
        <div className="content">
          {error && <div className="alert alert-error" role="alert"><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError("")}>×</button></div>}
          {notice && <div className="alert alert-success" role="status"><Icon name="check" size={16} /><span>{notice}</span><button aria-label="Dismiss message" onClick={() => setNotice("")}>×</button></div>}
          {children}
        </div>
      </section>
    </main>
  );
}
