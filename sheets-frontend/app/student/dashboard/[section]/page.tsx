import WorkspaceApp from "@/app/components/workspace/WorkspaceApp";
import { StudentAbsenceGate } from "@/app/components/workspace/StudentAbsenceGate";
export default async function Page({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  return (
    <>
      <WorkspaceApp expectedRole="student" section={section} />
      {section !== "absences" && <StudentAbsenceGate />}
    </>
  );
}
