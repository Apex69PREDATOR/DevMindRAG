import type { ReactNode } from "react";
import { WorkspaceFrame, WorkspaceProvider } from "../workspace/WorkspaceProvider";

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return (
    <WorkspaceProvider>
      <WorkspaceFrame>{children}</WorkspaceFrame>
    </WorkspaceProvider>
  );
}
