import WorkspaceApp from "@/app/components/workspace/WorkspaceApp";
export default async function Page({
  params,
}: {
  params: Promise<{ section?: string[] }>;
}) {
  const { section } = await params;
  return (
    <WorkspaceApp
      expectedRole="super_admin"
      section={section?.join("/") || "overview"}
    />
  );
}
