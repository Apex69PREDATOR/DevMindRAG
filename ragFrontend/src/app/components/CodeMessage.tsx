"use client";

import { useState } from "react";
import type { Source } from "../lib/api";
import Icon from "./Icon";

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

export function MessageText({ text }: { text: string }) {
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

export function sourceTitle(source: Source, index: number) {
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

export function sourceGithubUrl(repoFullName: string, source: Source) {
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

export default function CodeMessage({
  role,
  text,
  sources,
  repoFullName,
  userInitial,
}: {
  role: "user" | "assistant";
  text: string;
  sources?: Source[];
  repoFullName?: string;
  userInitial: string;
}) {
  return (
    <article className={`message message-${role}`}>
      <span className={`message-avatar ${role === "assistant" ? "assistant-avatar" : ""}`}>
        {role === "assistant" ? <Icon name="spark" size={16} /> : userInitial}
      </span>
      <div className="message-content">
        <span className="message-author">{role === "assistant" ? "DevMind" : "You"}</span>
        <MessageText text={text} />
        {!!sources?.length && (
          <div className="source-list">
            <span className="source-label">SOURCES</span>
            {sources.map((source, sourceIndex) => {
              const title = sourceTitle(source, sourceIndex);
              const href = repoFullName ? sourceGithubUrl(repoFullName, source) : null;
              return href
                ? <a className="source-chip" href={href} target="_blank" rel="noopener noreferrer" key={`${title}-${sourceIndex}`} title={`Open ${title} on GitHub`}><Icon name="repo" size={12} />{title}</a>
                : <span className="source-chip" key={`${title}-${sourceIndex}`}><Icon name="repo" size={12} />{title}</span>;
            })}
          </div>
        )}
      </div>
    </article>
  );
}
