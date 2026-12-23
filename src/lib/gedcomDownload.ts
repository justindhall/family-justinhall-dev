export async function downloadGedcom(): Promise<boolean> {
  try {
    const res = await fetch(new URL("hall-family-tree.ged", window.location.href).toString());
    if (!res.ok) throw new Error("missing");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "hall-family-tree.ged";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return true;
  } catch {
    return false;
  }
}
