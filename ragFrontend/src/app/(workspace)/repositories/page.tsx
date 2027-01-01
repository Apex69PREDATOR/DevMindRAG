"use client";

import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import Icon from "../../components/Icon";
import { displayDate, request } from "../../lib/api";
import { useWorkspace } from "../../workspace/WorkspaceProvider";

export default function RepositoriesPage() {
  const router = useRouter();
  const {
    repositories,
    repositoriesLoading,
    setSelectedRepoId,
    setError,
    setNotice,
    loadRepositories,
    handleRepositoryAction,
    handleCheckFreshness,
    freshnessByRepoId,
    checkingFreshnessRepoIds,
    resyncingRepoIds,
  } = useWorkspace();
  const [filter, setFilter] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [repoUrl, setRepoUrl] = useState("");
  const [adding, setAdding] = useState(false);
  const readyCount = repositories.filter((repo) => repo.status === "ingested").length;
  const totalChunks = repositories.reduce((total, repo) => total + (repo.chunksCount || 0), 0);
  const visibleRepos = useMemo(
    () => repositories.filter((repo) => repo.fullName.toLowerCase().includes(filter.toLowerCase())),
    [filter, repositories],
  );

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

  return (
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
          {visibleRepos.map((repo) => {
            const freshness = freshnessByRepoId[repo.id];
            const isStale = freshness?.isStale ?? repo.isStale;
            return (
              <article className="repository-row" key={repo.id}>
                <div className="repo-avatar"><Icon name="repo" size={19} /></div>
                <div className="repo-main">
                  <div className="repo-title"><strong>{repo.name}</strong>{repo.isPrivate && <span className="private-tag"><Icon name="lock" size={12} /> Private</span>}</div>
                  <span className="repo-fullname">{repo.fullName}</span>
                </div>
                <div className="repo-metrics"><span className="status-pill"><i className={`status-dot status-${repo.status}`} />{repo.status === "ingested" ? "Ready" : repo.status === "ingesting" ? "Indexing" : repo.status === "failed" ? "Needs attention" : repo.status}</span><span>{repo.chunksCount.toLocaleString()} chunks</span></div>
                <div className="repo-synced"><span>Last indexed</span><strong>{displayDate(repo.lastSyncedAt)}</strong></div>
                <div className={`repo-freshness ${isStale ? "repo-freshness-stale" : freshness ? "repo-freshness-current" : ""}`} aria-live="polite">
                  <span>{checkingFreshnessRepoIds.has(repo.id) ? "Checking GitHub..." : isStale ? "Re-index recommended" : freshness ? "Up to date" : "Freshness not checked"}</span>
                  {isStale && freshness?.lastCommitedAt && <small>Latest commit {displayDate(freshness.lastCommitedAt)}</small>}
                </div>
                <div className="repo-actions">
                  {repo.status === "ingested" && <button className="button button-small button-dark" onClick={() => { setSelectedRepoId(repo.id); router.push("/chat"); }}><Icon name="chat" size={15} /> Ask</button>}
                  <button className="button button-small button-secondary" disabled={repo.status === "ingesting" || checkingFreshnessRepoIds.has(repo.id)} onClick={() => void handleCheckFreshness(repo)} title="Compare the indexed version with the latest GitHub commit">
                    <Icon name="clock" size={14} />{checkingFreshnessRepoIds.has(repo.id) ? "Checking" : "Check freshness"}
                  </button>
                  <button className="button button-small button-secondary" disabled={repo.status === "ingesting" || resyncingRepoIds.has(repo.id)} title={repo.status === "ingesting" ? "Indexing is already in progress" : "Re-index repository"} onClick={() => {
                    if (window.confirm(`Re-index ${repo.fullName}? Its current code index will be replaced.`)) void handleRepositoryAction(repo, "resync");
                  }}>
                    <Icon name="refresh" size={14} />{repo.status === "ingesting" || resyncingRepoIds.has(repo.id) ? "Indexing" : "Re-index"}
                  </button>
                  <button className="icon-button danger-hover" title="Remove repository" onClick={() => {
                    if (window.confirm(`Remove ${repo.fullName} and its chat history?`)) void handleRepositoryAction(repo, "delete");
                  }}><Icon name="trash" size={16} /></button>
                </div>
              </article>
            );
          })}
        </div>
      )}
      <p className="auto-refresh"><Icon name="refresh" size={13} /> Repository status refreshes automatically while indexing</p>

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
    </>
  );
}
