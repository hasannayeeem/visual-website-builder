/** Text length limits (SPEC §3.1). Shared by schemas and property-field metadata. */
export const TEXT_LIMITS = {
  headingText: 500,
  bodyText: 10_000,
  buttonLabel: 500,
  url: 2_048,
  alt: 500,
  pageTitle: 200,
  pageDescription: 500,
} as const;
