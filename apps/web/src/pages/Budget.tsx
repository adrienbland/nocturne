import { Route, Switch } from "wouter";
import { Accounts } from "../components/budget/Accounts";
import { BankCallback } from "../components/budget/Bank";
import { Envelopes } from "../components/budget/Envelopes";
import { Operations } from "../components/budget/Operations";
import { Overview } from "../components/budget/Overview";
import { Recurring } from "../components/budget/Recurring";

export function BudgetPage() {
  return (
    <Switch>
      <Route path="/budget/operations" component={Operations} />
      <Route path="/budget/envelopes" component={Envelopes} />
      <Route path="/budget/recurring" component={Recurring} />
      <Route path="/budget/accounts" component={Accounts} />
      <Route path="/budget/callback" component={BankCallback} />
      <Route component={Overview} />
    </Switch>
  );
}
