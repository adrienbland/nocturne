import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { Route, Switch } from "wouter";
import { CommandPalette } from "./components/CommandPalette";
import { DayDrawer, ScratchDrawer } from "./components/Drawers";
import { FocusSheet } from "./components/Focus";
import { Shell } from "./components/Shell";
import { XpLayer } from "./components/XpLayer";
import { api, ApiError, UNAUTHORIZED_EVENT } from "./lib/api";
import { queryClient } from "./lib/queries";
import { Home } from "./pages/Home";
import { Login } from "./pages/Login";
import { BossesPage, ContractsPage, DeadlinesPage, GrimoirePage, HabitsPage, MorePage } from "./pages/Pages";
import { SettingsPage } from "./pages/Settings";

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
      <XpLayer />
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
