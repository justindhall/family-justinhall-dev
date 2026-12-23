import { useIsMobile } from "../../hooks/useMediaQuery";

export function TopBar({
  onSearch,
  onExport,
  onPrint,
  showPrint,
}: {
  onSearch: () => void;
  onExport: () => void;
  onPrint?: () => void;
  showPrint?: boolean;
}) {
  const mobile = useIsMobile();

  if (mobile) {
    return (
      <header className="top-bar mobile no-print">
        <div className="title-pill">Hall Family Tree</div>
        <div className="top-actions">
          <button type="button" className="icon-btn" aria-label="Search" onClick={onSearch}>
            <SearchIcon />
          </button>
          <details className="more-menu">
            <summary className="icon-btn" aria-label="More">
              <MoreIcon />
            </summary>
            <div className="more-panel" role="menu">
              <button type="button" role="menuitem" onClick={onExport}>
                Export GEDCOM (.ged)
                <span className="more-caption">For genealogy apps</span>
              </button>
              {showPrint && onPrint ? (
                <button type="button" role="menuitem" onClick={onPrint}>
                  Print Family Gazette
                </button>
              ) : null}
            </div>
          </details>
        </div>
      </header>
    );
  }

  return (
    <header className="top-bar desktop no-print">
      <div className="title-pill">Hall Family Tree</div>
      <div className="top-actions">
        <button type="button" className="pill search-trigger" onClick={onSearch}>
          Search
          <kbd>⌘K</kbd>
        </button>
        <button
          type="button"
          className="pill"
          aria-label="Export GEDCOM (.ged)"
          title="Export GEDCOM (.ged)"
          onClick={onExport}
        >
          <DownloadIcon />
          Export GEDCOM
        </button>
      </div>
    </header>
  );
}

function SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden>
      <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M12.2 12.2 15.5 15.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function MoreIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
      <circle cx="4" cy="9" r="1.4" fill="currentColor" />
      <circle cx="9" cy="9" r="1.4" fill="currentColor" />
      <circle cx="14" cy="9" r="1.4" fill="currentColor" />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path
        d="M8 2.5v7.2M8 9.7 5.4 7.1M8 9.7l2.6-2.6M3 12.5h10"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
