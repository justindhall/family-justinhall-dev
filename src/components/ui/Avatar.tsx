import { LINEAGE_COLORS } from "../../lib/lineage";
import { initials } from "../../lib/names";
import type { Person } from "../../types";

export function Avatar({ person, size = 40 }: { person: Person; size?: number }) {
  const colors = LINEAGE_COLORS[person.lineage];
  const photo =
    person.photoUrl ?? person.media?.find((m) => m.kind === "photo")?.url ?? undefined;

  return (
    <span
      className="avatar"
      style={{
        width: size,
        height: size,
        background: colors.fill,
        color: colors.label,
        fontSize: size * 0.34,
      }}
      aria-hidden
    >
      {photo ? (
        <img src={photo} alt="" width={size} height={size} loading="lazy" />
      ) : (
        initials(person)
      )}
    </span>
  );
}
