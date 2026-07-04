/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import Link from "next/link";
// types
import type { TPageNavigationTabs } from "@plane/types";
// helpers
import { isLifeOsPlaneMode } from "@/helpers/life-os-navigation.helper";
import { cn } from "@plane/utils";

type TPageTabNavigation = {
  workspaceSlug: string;
  projectId: string;
  pageType: TLifeOsPageNavigationTab;
};

export type TLifeOsPageNavigationTab = TPageNavigationTabs | "attached";

// pages tab options
const pageTabs: { key: TPageNavigationTabs; label: string }[] = [
  {
    key: "public",
    label: "Public",
  },
  {
    key: "private",
    label: "Private",
  },
  {
    key: "archived",
    label: "Archived",
  },
];

export function PageTabNavigation(props: TPageTabNavigation) {
  const { workspaceSlug, projectId, pageType } = props;

  const handleTabClick = (e: React.MouseEvent<HTMLAnchorElement>, tabKey: TLifeOsPageNavigationTab) => {
    if (tabKey === pageType) e.preventDefault();
  };
  const tabs: { key: TLifeOsPageNavigationTab; label: string }[] = isLifeOsPlaneMode
    ? [...pageTabs, { key: "attached", label: "Attached" }]
    : pageTabs;

  return (
    <div className="relative flex h-full items-center">
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={`/${workspaceSlug}/projects/${projectId}/pages?type=${tab.key}`}
          onClick={(e) => handleTabClick(e, tab.key)}
          className="flex h-full flex-col"
        >
          <div
            className={cn(`flex flex-1 items-center justify-center px-4 text-13 font-medium transition-all`, {
              "text-accent-primary": tab.key === pageType,
            })}
          >
            {isLifeOsPlaneMode && tab.key === "public"
              ? "Shared"
              : isLifeOsPlaneMode && tab.key === "private"
                ? "Personal"
                : tab.label}
          </div>
          <div
            className={cn(`w-full rounded-t border-t-2 border-transparent transition-all`, {
              "border-accent-strong": tab.key === pageType,
            })}
          />
        </Link>
      ))}
    </div>
  );
}
