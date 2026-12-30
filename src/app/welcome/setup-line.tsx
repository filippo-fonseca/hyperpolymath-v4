"use client";

import { useOrigin } from "@/components/ui/origin";
import { Copy } from "@/components/ui/copy";

export function SetupLine() {
  return <Copy text={`claude mcp add --transport http hyperpolymath ${useOrigin()}/api/mcp`} />;
}
