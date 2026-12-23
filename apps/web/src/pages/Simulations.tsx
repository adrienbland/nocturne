import { Route, Switch, useSearch } from "wouter";
import { Gallery } from "../components/lab/Gallery";
import { isWorld } from "../components/lab/sim/core";
import { World } from "../components/lab/World";

export function SimulationsPage() {
  // A challenge, a comparison and a saved brain are fresh starts: nothing is carried from one to the other.
  const search = useSearch();
  return (
    <Switch>
      <Route path="/simulations/:id">{({ id }: { id: string }) => (isWorld(id) ? <World key={id + search} world={id} /> : <Gallery />)}</Route>
      <Route component={Gallery} />
    </Switch>
  );
}
