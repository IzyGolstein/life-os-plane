/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { Outlet } from "react-router";
// components
import { AppHeader } from "@/components/core/app-header";
import { ContentWrapper } from "@/components/core/content-wrapper";
import { Header } from "@plane/ui";

function LifeOsWikiHeader() {
  return (
    <Header>
      <Header.LeftItem>
        <div className="flex flex-col">
          <h1 className="text-15 font-semibold text-primary">Wiki</h1>
          <p className="text-12 text-secondary">Projects, notes, answers, and ideas from Life OS Markdown.</p>
        </div>
      </Header.LeftItem>
    </Header>
  );
}

export default function LifeOsWikiLayout() {
  return (
    <>
      <AppHeader header={<LifeOsWikiHeader />} />
      <ContentWrapper>
        <Outlet />
      </ContentWrapper>
    </>
  );
}
