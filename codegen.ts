import type { CodegenConfig } from '@graphql-codegen/cli';

const generateFor = (context: string): CodegenConfig['generates'] => ({
  [`src/contexts/${context}/graphql.generated.ts`]: {
    schema: ['src/shared/schema.graphql', `src/contexts/${context}/schema.graphql`],
    plugins: ['typescript', 'typescript-resolvers'],
  },
});

const config: CodegenConfig = {
  generates: {
    ...generateFor('catalog'),
    ...generateFor('enrollments'),
    ...generateFor('certification'),
  },
  config: {
    contextType: '../../shared/graphql.ts#GraphQLContext',
    scalars: { ID: 'string' },
    useTypeImports: true,
    immutableTypes: true,
  },
};

export default config;
