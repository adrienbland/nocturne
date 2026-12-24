import { Route, Switch } from "wouter";
import { Accounts } from "../components/budget/Accounts";
import { BankCallback } from "../components/budget/Bank";
import { BankSetup } from "../components/budget/BankSetup";
import { Envelopes } from "../components/budget/Envelopes";
import { Operations } from "../components/budget/Operations";
import { Overview } from "../components/budget/Overview";
import { Recurring } from "../components/budget/Recurring";
import { Reports } from "../components/budget/Reports";
import { SavingsPage } from "../components/budget/Savings";
import { Shared } from "../components/budget/Shared";
import { Sort } from "../components/budget/Sort";
import { Start } from "../components/budget/Start";
import { VaultInk } from "../components/budget/vault/pieces";
import { WhatIf } from "../components/budget/WhatIf";
import { YearPage } from "../components/budget/Year";

export function BudgetPage() {
  return (
    <>
      <VaultInk />
      <Switch>
        <Route path="/budget/operations" component={Operations} />
        <Route path="/budget/envelopes" component={Envelopes} />
        <Route path="/budget/recurring" component={Recurring} />
        <Route path="/budget/accounts" component={Accounts} />
        <Route path="/budget/reports" component={Reports} />
        <Route path="/budget/forecast" component={WhatIf} />
        <Route path="/budget/shared" component={Shared} />
        <Route path="/budget/start" component={Start} />
        <Route path="/budget/savings" component={SavingsPage} />
        <Route path="/budget/sort" component={Sort} />
        <Route path="/budget/year" component={YearPage} />
        <Route path="/budget/bank" component={BankSetup} />
        <Route path="/budget/callback" component={BankCallback} />
        <Route component={Overview} />
      </Switch>
    </>
  );
}
