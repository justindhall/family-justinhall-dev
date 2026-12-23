import { useMemo, useState } from "react";
import { openQuestions, personById } from "../../data";
import { displayName } from "../../lib/names";
import type { OpenQuestion } from "../../types";

type AskedFilter = "sherry" | "justin" | "records" | null;

export function QuestionsView({
  questionId,
  onSelectPerson,
  onSelectQuestion,
}: {
  questionId?: string;
  onSelectPerson: (id: string) => void;
  onSelectQuestion: (id: string) => void;
}) {
  const [asked, setAsked] = useState<AskedFilter>(null);
  const [showAnswered, setShowAnswered] = useState(true);

  const counts = useMemo(() => {
    const answered = openQuestions.filter((q) => q.status === "answered").length;
    const partly = openQuestions.filter((q) => q.status === "partly-answered").length;
    const open = openQuestions.filter((q) => q.status === "open").length;
    return { answered, partly, open };
  }, []);

  const sorted = useMemo(() => {
    const statusRank = (s: OpenQuestion["status"]) =>
      s === "open" ? 0 : s === "partly-answered" ? 1 : 2;
    return [...openQuestions]
      .filter((q) => {
        if (!showAnswered && q.status === "answered") return false;
        if (asked && !q.askedOf.includes(asked)) return false;
        return true;
      })
      .sort((a, b) => {
        const pa = a.priority ?? 99;
        const pb = b.priority ?? 99;
        if (pa !== pb) return pa - pb;
        return statusRank(a.status) - statusRank(b.status);
      });
  }, [asked, showAnswered]);

  return (
    <div className="questions-view">
      <header>
        <h1>Open Questions</h1>
        <p className="subtitle">
          Some parts of our family story are still missing. If you remember something, tell Justin and we&apos;ll add it
          here.
        </p>
        <p className="progress">
          {counts.answered} answered · {counts.partly} partly answered · {counts.open} still open
        </p>
      </header>

      <div className="filter-chips">
        <button
          type="button"
          className={`chip ${asked === "sherry" ? "is-on" : ""}`}
          onClick={() => setAsked((v) => (v === "sherry" ? null : "sherry"))}
        >
          For Sherry
        </button>
        <button
          type="button"
          className={`chip ${asked === "justin" ? "is-on" : ""}`}
          onClick={() => setAsked((v) => (v === "justin" ? null : "justin"))}
        >
          For Justin
        </button>
        <button
          type="button"
          className={`chip ${asked === "records" ? "is-on" : ""}`}
          onClick={() => setAsked((v) => (v === "records" ? null : "records"))}
        >
          For record research
        </button>
        <button type="button" className={`chip ${showAnswered ? "is-on" : ""}`} onClick={() => setShowAnswered((v) => !v)}>
          Show answered
        </button>
      </div>

      <div className="question-list">
        {sorted.map((q) => (
          <article
            key={q.id}
            id={q.id}
            className={`question-card ${questionId === q.id ? "is-focused" : ""}`}
            onClick={() => onSelectQuestion(q.id)}
          >
            <div className="q-top">
              <StatusPill status={q.status} />
              <span className="asked-of">
                Asked of{" "}
                {q.askedOf
                  .map((a) => (a === "records" ? "record research" : a[0]!.toUpperCase() + a.slice(1)))
                  .join(", ")}
              </span>
            </div>
            <h2>{q.question}</h2>
            <div className="q-people">
              {q.personIds.map((id) => {
                const p = personById.get(id);
                if (!p) return null;
                return (
                  <button
                    key={id}
                    type="button"
                    className="person-chip"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectPerson(id);
                    }}
                  >
                    {displayName(p)}
                  </button>
                );
              })}
            </div>
            {q.answer ? (
              <p className="q-answer">
                <strong>{q.status === "answered" ? "Answer" : "What we know so far"}</strong> {q.answer}
              </p>
            ) : null}
            <p className="q-footer">Know the answer? Share it with Justin.</p>
          </article>
        ))}
      </div>
    </div>
  );
}

function StatusPill({ status }: { status: OpenQuestion["status"] }) {
  if (status === "answered") return <span className="badge verified">Answered</span>;
  if (status === "partly-answered") return <span className="badge probable">Partly answered</span>;
  return (
    <span className="badge open-outline">Open</span>
  );
}
