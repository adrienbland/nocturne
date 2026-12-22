import { useLocation } from "wouter";
import { ProjectList } from "../components/forge/ProjectList";
import { ProjectPage } from "../components/forge/ProjectPage";

export function ProjectsPage() {
  const [loc] = useLocation();
  const name = decodeURIComponent(loc.split("/")[2] ?? "");
  return name ? <ProjectPage key={name} name={name} /> : <ProjectList />;
}
