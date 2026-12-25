import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, type ComponentType } from "react";
import { Route, Switch } from "wouter";
import { CommandPalette } from "./components/CommandPalette";
import { DayDrawer, ScratchDrawer } from "./components/Drawers";
import { openable, type Openable } from "./components/Openable";
import { NotificationsDrawer } from "./components/School";
import { FocusSheet } from "./components/Focus";
import { Shell } from "./components/Shell";
import { UpdatePrompt } from "./components/UpdatePrompt";
import { AskHost, ContextMenuHost, Toaster } from "./components/ContextMenu";
import { LightMoments } from "./components/lights/Moments";
import { Reminders } from "./components/Reminders";
import { Realm } from "./components/realm/Realm";
import { XpLayer } from "./components/XpLayer";
import { announce, here, startAhead } from "./lib/ahead";
import { api, ApiError, UNAUTHORIZED_EVENT } from "./lib/api";
import { queryClient } from "./lib/queries";
import { Home } from "./pages/Home";
import { Login } from "./pages/Login";
import { MorePage } from "./pages/Pages";
import { ContractsPage, DeadlinesPage, HabitsPage } from "./pages/Today";

// Heavy pages (PDF, maths, editors, charts) are loaded on demand, a little before they are asked for.
const page = openable;
const Lost = page(() => import("./components/realm/secrets/LostPage"), "LostPage");
const CodeWorkspace = lazy(() => import("./pages/Code").then((m) => ({ default: m.CodeWorkspace })));
const SharedPage = lazy(() => import("./pages/Shared").then((m) => ({ default: m.SharedPage })));
const PlayPage = lazy(() => import("./pages/Play").then((m) => ({ default: m.PlayPage })));
const UnitPage = lazy(() => import("./pages/Courses").then((m) => ({ default: m.UnitPage })));

/** A page that has pages below it ("/budget/*") reads the rest of the address itself. */
const ROUTES: [string, ComponentType][] = [
  ["/", Home],
  ["/contracts", ContractsPage],
  ["/deadlines", DeadlinesPage],
  ["/habits", HabitsPage],
  ["/grimoire", page(() => import("./pages/Grimoire"), "GrimoirePage")],
  ["/bosses", page(() => import("./pages/Bosses"), "BossesPage")],
  ["/more", MorePage],
  ["/timeline", page(() => import("./pages/Timeline"), "TimelinePage")],
  ["/courses", page(() => import("./pages/Courses"), "CoursesPage")],
  ["/exams", page(() => import("./pages/Exams"), "ExamsPage")],
  ["/revision", page(() => import("./pages/Revision"), "RevisionPage")],
  ["/budget/*?", page(() => import("./pages/Budget"), "BudgetPage")],
  ["/projects/*?", page(() => import("./pages/Projects"), "ProjectsPage")],
  ["/git", page(() => import("./pages/Smithy"), "GitPage")],
  ["/github", page(() => import("./pages/Smithy"), "GitHubPage")],
  ["/code", page(() => import("./pages/Code"), "CodePage")],
  ["/journal", page(() => import("./pages/Journal"), "JournalPage")],
  ["/server/*?", page(() => import("./pages/Server"), "ServerPage")],
  ["/lights", page(() => import("./pages/Lights"), "LightsPage")],
  ["/languages/*?", page(() => import("./pages/Languages"), "LanguagesPage")],
  ["/typing", page(() => import("./pages/Typing"), "TypingPage")],
  ["/simulations/*?", page(() => import("./pages/Simulations"), "SimulationsPage")],
  ["/models", page(() => import("./pages/Models"), "ModelsPage")],
  ["/sanctuary", page(() => import("./pages/Sanctuary"), "SanctuaryPage")],
  ["/relics", page(() => import("./pages/Relics"), "RelicsPage")],
  ["/constellation", page(() => import("./pages/Constellation"), "ConstellationPage")],
  ["/settings", page(() => import("./pages/Settings"), "SettingsPage")],
  ["/games", page(() => import("./pages/Games"), "GamesPage")],
];
for (const [path, Page] of ROUTES) if ("load" in Page) announce(path, (Page as Openable).load);
announce("/courses/:id", () => import("./pages/Courses"));
here();
/** The little moon of index.html has watched long enough. */
const day = () => document.getElementById("dawn")?.remove();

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

  const inside = !!me.data;
  useEffect(() => void (inside && startAhead()), [inside]);

  const refresh = () => {
    queryClient.removeQueries();
    void me.refetch();
  };

  useEffect(() => void (me.isLoading || day()), [me.isLoading]);

  if (me.isLoading) return null;
  if (!me.data) return <Login onSuccess={refresh} />;

  return (
    <>
      <Shell>
        <Switch>
          {ROUTES.map(([path, component]) => (
            <Route key={path} path={path} component={component} />
          ))}
          <Route path="/courses/:id">
            {(p: { id: string }) => (
              <Suspense fallback={null}>
                <UnitPage key={p.id} id={p.id} />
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
          <Route component={Lost} />
        </Switch>
      </Shell>
      <CommandPalette />
      <FocusSheet />
      <DayDrawer />
      <ScratchDrawer />
      <NotificationsDrawer />
      <XpLayer />
      <Realm />
      <LightMoments />
      <UpdatePrompt />
      <ContextMenuHost />
      <AskHost />
      <Toaster />
      <Reminders />
    </>
  );
}

export function App() {
  // The public pages have no session to wait for.
  useEffect(() => void (/^\/(s|play)\//.test(location.pathname) && day()), []);
  return (
    <QueryClientProvider client={queryClient}>
      <Switch>
        <Route path="/s/:id">
          {(p: { id: string }) => (
            <Suspense fallback={null}>
              <SharedPage id={p.id} />
            </Suspense>
          )}
        </Route>
        <Route path="/play/:token">
          {(p: { token: string }) => (
            <Suspense fallback={null}>
              <PlayPage token={p.token} />
            </Suspense>
          )}
        </Route>
        <Route>{() => <Gate />}</Route>
      </Switch>
    </QueryClientProvider>
  );
}
