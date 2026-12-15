import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useEffect } from "react";
import { Route, Switch } from "wouter";
import { CommandPalette } from "./components/CommandPalette";
import { DayDrawer, ScratchDrawer } from "./components/Drawers";
import { NotificationsDrawer } from "./components/School";
import { FocusSheet } from "./components/Focus";
import { Shell } from "./components/Shell";
import { UpdatePrompt } from "./components/UpdatePrompt";
import { AskHost, ContextMenuHost, Toaster } from "./components/ContextMenu";
import { Reminders } from "./components/Reminders";
import { XpLayer } from "./components/XpLayer";
import { api, ApiError, UNAUTHORIZED_EVENT } from "./lib/api";
import { queryClient } from "./lib/queries";
import { Home } from "./pages/Home";
import { Login } from "./pages/Login";
import { BossesPage, ContractsPage, DeadlinesPage, GrimoirePage, HabitsPage, MorePage } from "./pages/Pages";
import { SettingsPage } from "./pages/Settings";

// The library pulls in the PDF, Markdown and maths renderers: load it on demand.
const CoursesPage = lazy(() => import("./pages/Courses").then((m) => ({ default: m.CoursesPage })));
const TimelinePage = lazy(() => import("./pages/Timeline").then((m) => ({ default: m.TimelinePage })));
const ExamsPage = lazy(() => import("./pages/Exams").then((m) => ({ default: m.ExamsPage })));
const RevisionPage = lazy(() => import("./pages/Revision").then((m) => ({ default: m.RevisionPage })));
const ServerPage = lazy(() => import("./pages/Server").then((m) => ({ default: m.ServerPage })));
const CodePage = lazy(() => import("./pages/Code").then((m) => ({ default: m.CodePage })));
const CodeWorkspace = lazy(() => import("./pages/Code").then((m) => ({ default: m.CodeWorkspace })));
const UnitPage = lazy(() => import("./pages/Courses").then((m) => ({ default: m.UnitPage })));

function Gate() {
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () => api<{ authenticated: boolean }>("/api/auth/me"),
    retry: (n, e) => !(e instanceof ApiError && e.status === 401) && n < 2,
    staleTime: Infinity,
  });

  useEffect(() => {
    const h = () => queryClient.setQueryData(["me"], null);
    window.addEventListener(UNAUTHORIZED_EVENT, h);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, h);
  }, []);

  const refresh = () => {
    queryClient.removeQueries();
    void me.refetch();
  };

  if (me.isLoading) return null;
  if (!me.data) return <Login onSuccess={refresh} />;

  return (
    <>
      <Shell>
        <Switch>
          <Route path="/" component={Home} />
          <Route path="/contracts" component={ContractsPage} />
          <Route path="/deadlines" component={DeadlinesPage} />
          <Route path="/bosses" component={BossesPage} />
          <Route path="/courses">
            {() => (
              <Suspense fallback={null}>
                <CoursesPage />
              </Suspense>
            )}
          </Route>
          <Route path="/courses/:id">
            {(p: { id: string }) => (
              <Suspense fallback={null}>
                <UnitPage key={p.id} id={p.id} />
              </Suspense>
            )}
          </Route>
          <Route path="/timeline">
            {() => (
              <Suspense fallback={null}>
                <TimelinePage />
              </Suspense>
            )}
          </Route>
          <Route path="/exams">
            {() => (
              <Suspense fallback={null}>
                <ExamsPage />
              </Suspense>
            )}
          </Route>
          <Route path="/revision">
            {() => (
              <Suspense fallback={null}>
                <RevisionPage />
              </Suspense>
            )}
          </Route>
          <Route path="/server">
            {() => (
              <Suspense fallback={null}>
                <ServerPage />
              </Suspense>
            )}
          </Route>
          <Route path="/code">
            {() => (
              <Suspense fallback={null}>
                <CodePage />
              </Suspense>
            )}
          </Route>
          <Route path="/code/:id">
            {(p: { id: string }) => (
              <Suspense fallback={null}>
                <CodeWorkspace key={p.id} id={p.id} />
              </Suspense>
            )}
          </Route>
          <Route path="/habits" component={HabitsPage} />
          <Route path="/grimoire" component={GrimoirePage} />
          <Route path="/more" component={MorePage} />
          <Route path="/settings">{() => <SettingsPage onLogout={() => queryClient.setQueryData(["me"], null)} />}</Route>
          <Route>{() => <Home />}</Route>
        </Switch>
      </Shell>
      <CommandPalette />
      <FocusSheet />
      <DayDrawer />
      <ScratchDrawer />
      <NotificationsDrawer />
      <XpLayer />
      <UpdatePrompt />
      <ContextMenuHost />
      <AskHost />
      <Toaster />
      <Reminders />
    </>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Gate />
    </QueryClientProvider>
  );
}
