import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

// Skeleton placeholder — UI implementation intentionally deferred to Phase 1.
function AppSkeleton() {
  return (
    <main style={{ padding: "2rem" }}>
      <h1>NOCTURNE</h1>
      <p>Skeleton initialized. Ready for Phase 1 UI implementation.</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AppSkeleton />
  </StrictMode>
);
