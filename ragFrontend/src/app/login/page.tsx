"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Icon from "../components/Icon";
import { API_URL, ApiError, request } from "../lib/api";
import type { User } from "../lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [checkingSession, setCheckingSession] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    request<{ user: User }>("/api/auth/me")
      .then(() => {
        if (active) router.replace("/repositories");
      })
      .catch((cause: unknown) => {
        if (!active) return;
        if (!(cause instanceof ApiError && cause.status === 401)) {
          setError(cause instanceof Error ? cause.message : "Could not connect to the API.");
        }
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  if (checkingSession) {
    return <main className="loading-screen"><span className="loader" />Checking your session</main>;
  }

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
