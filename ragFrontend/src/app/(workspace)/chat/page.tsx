"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import Icon from "../../components/Icon";
import CodeMessage from "../../components/CodeMessage";
import { request } from "../../lib/api";
import type { Message, Source } from "../../lib/api";
import { useWorkspace } from "../../workspace/WorkspaceProvider";

type ChatHistoryEntry = {
  question: string;
  answer: string;
  source?: unknown;
};

function toMessages(history: ChatHistoryEntry[]): Message[] {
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

export default function ChatPage() {
  const {
    user,
    repositories,
    selectedRepo,
    selectedRepoId,
    setSelectedRepoId,
    setError,
    setNotice,
    checkFreshness,
    freshnessByRepoId,
    resyncingRepoIds,
    handleRepositoryAction,
  } = useWorkspace();
  const [chatMessages, setChatMessages] = useState<Message[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [checkingFreshness, setCheckingFreshness] = useState(false);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    if (!selectedRepo || selectedRepo.status !== "ingested") {
      setChatMessages([]);
      setChatLoading(false);
      return;
    }
    let active = true;
    setChatLoading(true);
    request<{ chatHistory: ChatHistoryEntry[] }>(`/api/chat/${selectedRepo.id}/history`)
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
  }, [selectedRepo?.id, selectedRepo?.status, setError]);

  useEffect(() => {
    if (!selectedRepo || selectedRepo.status !== "ingested") {
      setCheckingFreshness(false);
      return;
    }
    let active = true;
    setCheckingFreshness(true);
    checkFreshness(selectedRepo.id)
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not check repository freshness.");
      })
      .finally(() => {
        if (active) setCheckingFreshness(false);
      });
    return () => {
      active = false;
    };
  }, [checkFreshness, selectedRepo?.id, selectedRepo?.status, setError]);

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

  const freshness = selectedRepo ? freshnessByRepoId[selectedRepo.id] : undefined;

  return (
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

      {selectedRepo?.status === "ingested" && checkingFreshness && (
        <div className="chat-freshness chat-freshness-checking" role="status"><Icon name="clock" size={17} /> Checking the latest GitHub commit...</div>
      )}
      {selectedRepo?.status === "ingested" && !checkingFreshness && freshness?.isStale && (
        <div className="chat-freshness chat-freshness-warning" role="alert">
          <Icon name="clock" size={18} />
          <div className="chat-freshness-copy">
            <strong>This repo is behind the latest commit. Re-ingestion is recommended.</strong>
            {freshness.lastCommitedAt && <span>Latest GitHub commit: {new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(new Date(freshness.lastCommitedAt))}</span>}
          </div>
          <button className="button button-small button-reingest" disabled={resyncingRepoIds.has(selectedRepo.id)} onClick={() => {
            if (window.confirm(`Re-ingest ${selectedRepo.fullName}? Its current code index will be replaced.`)) {
              void handleRepositoryAction(selectedRepo, "resync");
            }
          }}><Icon name="refresh" size={14} />{resyncingRepoIds.has(selectedRepo.id) ? "Starting..." : "Re-ingest"}</button>
        </div>
      )}
      {selectedRepo?.status === "ingested" && !checkingFreshness && freshness && !freshness.isStale && (
        <div className="chat-freshness chat-freshness-current" role="status"><Icon name="check" size={16} /> This repository is up to date with its latest GitHub commit.</div>
      )}

      <div className="chat-panel">
        {!selectedRepo ? (
          <div className="chat-empty"><span className="empty-icon"><Icon name="chat" size={22} /></span><h2>Choose a repository to begin</h2><p>First connect and index a repository. Then ask how your code works.</p><Link className="button button-secondary" href="/repositories"><Icon name="plus" size={16} /> Add repository</Link></div>
        ) : selectedRepo.status !== "ingested" ? (
          <div className="chat-empty"><span className="empty-icon"><Icon name="clock" size={22} /></span><h2>This repository is still getting ready</h2><p>We will make it available for questions when indexing is complete.</p><span className="status-pill"><i className={`status-dot status-${selectedRepo.status}`} />{selectedRepo.status}</span></div>
        ) : (
          <>
            <div className="chat-toolbar"><span><span className="connection-dot" /> Connected to <strong>{selectedRepo.fullName}</strong></span>{chatMessages.length > 0 && <button className="text-button muted-button" onClick={() => void handleClearHistory()}>Clear history</button>}</div>
            <div className="messages">
              {chatLoading ? <div className="chat-loading"><span className="loader" /> Loading conversation...</div> : chatMessages.length === 0 ? (
                <div className="chat-empty chat-empty-inline"><span className="empty-icon"><Icon name="spark" size={22} /></span><h2>What would you like to understand?</h2><p>Ask about architecture, a function, or how different parts fit together.</p><div className="suggestion-list"><button onClick={() => setQuestion("How is this project structured?")}>How is this project structured?</button><button onClick={() => setQuestion("Where does authentication happen?")}>Where does authentication happen?</button><button onClick={() => setQuestion("What are the main API routes?")}>What are the main API routes?</button></div></div>
              ) : chatMessages.map((message, index) => (
                <CodeMessage
                  key={`${message.role}-${index}`}
                  role={message.role}
                  text={message.text}
                  sources={message.sources}
                  repoFullName={selectedRepo.fullName}
                  userInitial={user?.email.slice(0, 1).toUpperCase() ?? "U"}
                />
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
  );
}
