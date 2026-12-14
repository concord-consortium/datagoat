// The guided-tour hooks (data-tour ids) in the page, in page order. A tour
// uses the first element with each id, so repeated ids are listed once.
export function tourTargetIds(root: ParentNode = document): string[] {
  const ids = [...root.querySelectorAll<HTMLElement>("[data-tour]")].map(
    (el) => el.dataset.tour ?? "",
  );
  return [...new Set(ids)];
}

// How many elements carry this data-tour id.
export function countTourTarget(id: string, root: ParentNode = document): number {
  return root.querySelectorAll(`[data-tour="${id}"]`).length;
}
