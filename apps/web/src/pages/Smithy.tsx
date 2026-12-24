import { GitHubView } from "../components/server/GitHub";
import { GitView } from "../components/server/Git";

/** Git and GitHub: each view writes its own head, that of the page or of the repository in hand. */
export const GitPage = () => <GitView />;
export const GitHubPage = () => <GitHubView />;
