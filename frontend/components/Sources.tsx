import type { Source } from "@/lib/types";

// Where a check's rule is published, with its words quoted, so anyone can open the reference behind a result.
// Folded by default under a check (one line, one click to open); shown open on the program page.
export default function Sources({ list, open = false }: { list?: Source[]; open?: boolean }) {
  if (!list?.length) return null;
  const items = (
    <ul>
      {list.map((s, i) => (
        <li key={i}>
          {s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer">{s.label}</a> : <span>{s.label}</span>}
          {s.quote && <q>{s.quote}</q>}
        </li>
      ))}
    </ul>
  );
  if (open) return <div className="sources">{items}</div>;
  return (
    <details className="sources">
      <summary>Source: {list[0].label}{list.length > 1 ? ` and ${list.length - 1} more` : ""}</summary>
      {items}
    </details>
  );
}
