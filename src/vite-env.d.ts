/// <reference types="vite/client" />

interface AppGitReleaseEntry {
  hash: string;
  date: string;
  subject: string;
}

declare const __APP_BUILD_VERSION__: string | undefined;
declare const __APP_GIT_RELEASE_LOG__: AppGitReleaseEntry[] | undefined;
