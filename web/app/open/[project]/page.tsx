import { notFound } from "next/navigation";
import { getProject, projects } from "../../../lib/projects";
import Launch from "./Launch";

type Props = { params: Promise<{ project: string }> };
export const dynamicParams = false;
export const generateStaticParams = () =>
  Object.keys(projects).map((project) => ({ project }));
export async function generateMetadata({ params }: Props) {
  const service = getProject((await params).project);
  return {
    title: service?.name,
    description: "Check availability and open the live application.",
  };
}
export default async function Page({ params }: Props) {
  const { project } = await params;
  const service = getProject(project);
  if (!service) notFound();
  return <Launch name={service.name} url={service.url} project={project} />;
}
