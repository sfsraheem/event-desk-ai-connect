import type { NextConfig } from 'next';

const config: NextConfig = {
  // This folder is the whole project, even when a parent folder has its own lockfile.
  turbopack: { root: import.meta.dirname },
  // Keeps `next dev` from writing an AGENTS.md into the repo.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default config;
