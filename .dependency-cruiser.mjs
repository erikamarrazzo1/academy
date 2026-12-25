/** @type {import('dependency-cruiser').IConfiguration} */
export default {
  forbidden: [
    {
      name: 'domain-is-pure',
      comment: 'Domain and types import only each other and the shared types.',
      severity: 'error',
      from: { path: '^src/contexts/([^/]+)/(domain|types)\\.ts$' },
      to: { pathNot: ['^src/contexts/$1/(domain|types)\\.ts$', '^src/shared/types\\.ts$'] },
    },
    {
      name: 'service-points-inward',
      comment:
        'Use cases know the domain, never the repo, the routes, libraries or other contexts.',
      severity: 'error',
      from: { path: '^src/contexts/([^/]+)/service\\.ts$' },
      to: { pathNot: ['^src/contexts/$1/(domain|types)\\.ts$', '^src/shared/types\\.ts$'] },
    },
    {
      name: 'shared-types-are-pure',
      severity: 'error',
      from: { path: '^src/shared/types\\.ts$' },
      to: { path: '.' },
    },
    {
      name: 'context-public-api-only',
      comment: 'A context reaches another one only through its index.ts.',
      severity: 'error',
      from: { path: '^src/contexts/([^/]+)/' },
      to: {
        path: '^src/contexts/',
        pathNot: ['^src/contexts/$1/', '^src/contexts/[^/]+/index\\.ts$'],
      },
    },
    {
      name: 'app-uses-public-api-only',
      comment: 'The composition root wires contexts through their index.ts.',
      severity: 'error',
      from: { path: '^src/app/' },
      to: { path: '^src/contexts/', pathNot: '^src/contexts/[^/]+/index\\.ts$' },
    },
    {
      name: 'shared-knows-no-context',
      severity: 'error',
      from: { path: '^src/shared/' },
      to: { path: '^src/contexts/' },
    },
    {
      name: 'app-is-the-edge',
      comment: 'Nothing depends on the composition root.',
      severity: 'error',
      from: { pathNot: '^src/app/' },
      to: { path: '^src/app/' },
    },
    {
      name: 'libraries-in-adapters-only',
      comment: 'Frameworks, the query builder and any other npm package stay in the adapters.',
      severity: 'error',
      from: {
        pathNot: [
          '^src/shared/(config|database|events|graphql|schemas|server)\\.ts$',
          '^src/contexts/[^/]+/(graphql|graphql\\.generated|repo|routes|schemas|security)\\.ts$',
        ],
      },
      to: { path: 'node_modules/' },
    },
    {
      name: 'no-circular',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'not-to-unresolvable',
      severity: 'error',
      from: {},
      to: { couldNotResolve: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    // Type-only imports count too: a domain type that mentions the ORM is still coupled to it.
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'node', 'types'],
    },
  },
};
