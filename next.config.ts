import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The canonical agent instructions live in our own AGENTS.md (single source of rules).
  // Prevent `next dev` from injecting its managed block into that file.
  agentRules: false,
};

export default nextConfig;
