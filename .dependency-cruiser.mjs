/** @type {import('dependency-cruiser').IConfiguration} */
export default {
  forbidden: [
    {
      name: 'domain-is-pure',
      comment: 'The domain imports only its own context domain and the shared domain.',
      severity: 'error',
      from: { path: '^src/contexts/([^/]+)/domain/' },
      to: { pathNot: ['^src/contexts/$1/domain/', '^src/shared/domain/'] },
    },
    {
      name: 'shared-domain-is-pure',
      comment: 'The shared domain imports nothing but itself.',
      severity: 'error',
      from: { path: '^src/shared/domain/' },
      to: { pathNot: '^src/shared/domain/' },
    },
    {
      name: 'application-points-inward',
      comment: 'Use cases and ports know the domain, never adapters, libraries or other contexts.',
      severity: 'error',
      from: { path: '^src/contexts/([^/]+)/application/' },
      to: {
        pathNot: ['^src/contexts/$1/(domain|application)/', '^src/shared/(domain|application)/'],
      },
    },
    {
      name: 'shared-application-points-inward',
      severity: 'error',
      from: { path: '^src/shared/application/' },
      to: { pathNot: '^src/shared/(domain|application)/' },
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
      name: 'libraries-in-infrastructure-only',
      comment: 'Frameworks, the query builder and any other npm package stay in infrastructure.',
      severity: 'error',
      from: { pathNot: '^src/(shared|contexts/[^/]+)/infrastructure/' },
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
