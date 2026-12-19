// Deterministic verbatim legal/technical clause splitter.
// Every output is verified by SHA-256 Verbatim Text Lock before returning; fails closed to a single root node.
import type { ClauseNode } from "../contracts";
import { verifyClausePreservation } from "./verbatim-guard";

const SPLIT_PATTERNS: Array<{ re: RegExp; connector: string }> = [
  { re: /;\s+(?=and\b|or\b|however\b|provided\b|[A-Za-z])/gi, connector: "semicolon" },
  { re: /,\s+(?=provided that\b)/gi, connector: "proviso" },
  { re: /,\s+(?=unless\b|except\b)/gi, connector: "exception" },
  { re: /,\s+(?=including\b|such as\b)/gi, connector: "inclusion" },
  { re: /,\s+(?=which\b|whose\b|whereby\b)/gi, connector: "modifier" },
  { re: /,\s+(?=requiring\b|establishing\b|amending\b|modifying\b)/gi, connector: "action" },
  { re: /,\s+(?=under\b|pursuant to\b|in accordance with\b)/gi, connector: "authority" },
  { re: /(?<=\.)\s+(?=[A-Z])/g, connector: "sentence" },
];

function splitBySentences(text: string): string[] {
  const parts: string[] = [];
  let start = 0;
  const re = /(?<=[.!?])\s+(?=[A-Z"“])/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    const seg = text.slice(start, match.index).trim();
    // Avoid splitting common abbreviations like "U.S.C." or "No." or "Inc."
    if (/(?:U\.S\.C|CFR|Inc|Ltd|Dr|Mr|Ms|No|Sec|Vol|e\.g|i\.e)\.$/i.test(seg)) {
      continue;
    }
    if (seg.length >= 25) {
      parts.push(seg);
      start = match.index + match[0].length;
    }
  }
  const tail = text.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function splitLongSentence(sentence: string, baseIdx: number): ClauseNode[] {
  if (sentence.length < 130) {
    return [{ id: `c-${baseIdx}`, text: sentence, depth: 0, connector: null }];
  }

  let segments: Array<{ text: string; connector: string | null }> = [
    { text: sentence, connector: null },
  ];

  for (const { re, connector } of SPLIT_PATTERNS) {
    if (connector === "sentence") continue;
    const next: Array<{ text: string; connector: string | null }> = [];
    for (const seg of segments) {
      if (seg.text.length < 115) {
        next.push(seg);
        continue;
      }
      re.lastIndex = 0;
      const matches: number[] = [];
      let m: RegExpExecArray | null;
      while ((m = re.exec(seg.text)) !== null) {
        if (m.index >= 40 && seg.text.length - m.index >= 35) {
          matches.push(m.index + m[0].length);
        }
      }
      if (matches.length === 0) {
        next.push(seg);
        continue;
      }
      let cursor = 0;
      matches.forEach((pos, idx) => {
        const piece = seg.text.slice(cursor, pos).trim();
        if (piece) {
          next.push({ text: piece, connector: idx === 0 ? seg.connector : connector });
        }
        cursor = pos;
      });
      const tail = seg.text.slice(cursor).trim();
      if (tail) next.push({ text: tail, connector });
    }
    segments = next;
  }

  return segments.map((s, idx) => ({
    id: `c-${baseIdx}-${idx}`,
    text: s.text,
    depth: idx === 0 ? 0 : s.connector === "proviso" || s.connector === "exception" ? 2 : 1,
    connector: idx === 0 ? null : s.connector,
  }));
}

export function splitIntoClauses(originalText: string): ClauseNode[] {
  const trimmed = originalText.trim();
  if (!trimmed) return [];

  const sentences = splitBySentences(trimmed);
  const nodes: ClauseNode[] = [];
  sentences.forEach((sentence, sIdx) => {
    nodes.push(...splitLongSentence(sentence, sIdx));
  });

  // Fail closed: if ANY single token shifted, return the untouched original paragraph.
  const check = verifyClausePreservation(originalText, nodes);
  if (!check.valid) {
    return [{ id: "c-root-0", text: trimmed, depth: 0, connector: null }];
  }
  return nodes;
}

export function averageClauseWords(nodes: ClauseNode[]): number {
  if (nodes.length === 0) return 0;
  const totalWords = nodes.reduce(
    (sum, n) => sum + n.text.trim().split(/\s+/).filter(Boolean).length,
    0
  );
  return Math.round((totalWords / nodes.length) * 10) / 10;
}
