import type { ReactNode } from "react";
import { ScreenContent } from "../../components/ui/ScreenContent";

export interface ThreadScreenFrameProps {
  readonly children: ReactNode;
  readonly header?: ReactNode;
}

export function ThreadScreenFrame({ children, header }: ThreadScreenFrameProps) {
  return (
    <>
      {header}
      <ScreenContent surface="canvas">{children}</ScreenContent>
    </>
  );
}
