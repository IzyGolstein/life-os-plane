/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

const disabledValues = new Set(["0", "false", "off"]);

export const isLifeOsPlaneMode = !disabledValues.has((process.env.VITE_LIFE_OS_PLANE_MODE ?? "").toLowerCase());

const LIFE_OS_PROJECT_NAVIGATION_KEYS = new Set(["work_items", "pages"]);
const LIFE_OS_WORKSPACE_NAVIGATION_KEYS = new Set(["projects", "wiki", "chat"]);

const LIFE_OS_PROJECT_LABELS: Record<string, string> = {
  work_items: "Board",
  pages: "Wiki",
};

const LIFE_OS_WORKSPACE_LABELS: Record<string, string> = {
  projects: "Projects",
  wiki: "Wiki",
  chat: "Chat",
};

export const shouldShowLifeOsProjectNavigationItem = (key: string) =>
  !isLifeOsPlaneMode || LIFE_OS_PROJECT_NAVIGATION_KEYS.has(key);

export const shouldShowLifeOsWorkspaceNavigationItem = (key: string) =>
  !isLifeOsPlaneMode || LIFE_OS_WORKSPACE_NAVIGATION_KEYS.has(key);

export const lifeOsProjectNavigationLabel = (key: string, fallback: string) =>
  isLifeOsPlaneMode ? LIFE_OS_PROJECT_LABELS[key] || fallback : fallback;

export const lifeOsWorkspaceNavigationLabel = (key: string, fallback: string) =>
  isLifeOsPlaneMode ? LIFE_OS_WORKSPACE_LABELS[key] || fallback : fallback;
