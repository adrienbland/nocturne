import { Route, Switch } from "wouter";
import { Gallery } from "../components/lab/Gallery";
import { isWorld } from "../components/lab/sim/core";
import { World } from "../components/lab/World";

export function SimulationsPage() {
  return (
    <Switch>
      <Route path="/simulations/:id">{({ id }: { id: string }) => (isWorld(id) ? <World key={id} world={id} /> : <Gallery />)}</Route>
      <Route component={Gallery} />
    </Switch>
  );
}
