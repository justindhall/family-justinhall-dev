import { useIsMobile } from "../../hooks/useMediaQuery";
import type { ViewId } from "../../types";

type NavIconName = "tree" | "time" | "place" | "docs" | "book";

const ITEMS: { id: ViewId; label: string; short: string; icon: NavIconName }[] = [
  { id: "tree", label: "Tree", short: "Tree", icon: "tree" },
  { id: "timeline", label: "Timeline", short: "Timeline", icon: "time" },
  { id: "places", label: "Places", short: "Places", icon: "place" },
  { id: "documents", label: "Documents", short: "Documents", icon: "docs" },
  { id: "summary", label: "Stories", short: "Stories", icon: "book" },
];

export function BottomNav({
  active,
  onChange,
}: {
  active: ViewId;
  onChange: (view: ViewId) => void;
}) {
  const mobile = useIsMobile();

  if (mobile) {
    return (
      <nav className="mobile-tab-bar no-print" aria-label="Primary">
        {ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={active === item.id ? "is-active" : undefined}
            aria-current={active === item.id ? "page" : undefined}
            onClick={() => onChange(item.id)}
          >
            <NavIcon name={item.icon} />
            <span>{item.short}</span>
          </button>
        ))}
      </nav>
    );
  }

  return (
    <nav className="bottom-nav no-print" aria-label="Primary">
      {ITEMS.map((item) => (
        <button
          key={item.id}
          type="button"
          className={active === item.id ? "is-active" : undefined}
          aria-current={active === item.id ? "page" : undefined}
          onClick={() => onChange(item.id)}
        >
          {item.label}
        </button>
      ))}
    </nav>
  );
}

function NavIcon({ name }: { name: NavIconName }) {
  switch (name) {
    case "tree":
      return (
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden>
          <path d="M10 17V9M10 9 5 4.5M10 9l5-4.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="5" cy="4" r="1.6" fill="currentColor" />
          <circle cx="15" cy="4" r="1.6" fill="currentColor" />
          <circle cx="10" cy="9" r="1.6" fill="currentColor" />
        </svg>
      );
    case "time":
      return (
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden>
          <circle cx="10" cy="10" r="6.5" stroke="currentColor" strokeWidth="1.4" />
          <path d="M10 6.5V10l2.5 1.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );
    case "place":
      return (
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden>
          <path
            d="M10 17s5-4.2 5-8a5 5 0 1 0-10 0c0 3.8 5 8 5 8Z"
            stroke="currentColor"
            strokeWidth="1.4"
          />
          <circle cx="10" cy="9" r="1.6" fill="currentColor" />
        </svg>
      );
    case "docs":
      return (
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden>
          <path d="M6 3.5h6.2L16 7.2V16.5H6V3.5Z" stroke="currentColor" strokeWidth="1.4" />
          <path d="M12.2 3.5V7.2H16" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      );
    case "book":
      return (
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden>
          <path
            d="M4 4.5h5.5A2.5 2.5 0 0 1 12 7v9H6.5A2.5 2.5 0 0 0 4 18.5v-14Z"
            stroke="currentColor"
            strokeWidth="1.4"
          />
          <path
            d="M16 4.5h-5.5A2.5 2.5 0 0 0 8 7v9h5.5A2.5 2.5 0 0 1 16 18.5v-14Z"
            stroke="currentColor"
            strokeWidth="1.4"
          />
        </svg>
      );
    default: {
      const _exhaustive: never = name;
      return _exhaustive;
    }
  }
}
