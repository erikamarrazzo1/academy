import type { GraphQLResolveInfo } from 'graphql';
import type { GraphQLContext } from '../../shared/graphql.ts';
export type Maybe<T> = T | null;
export type InputMaybe<T> = Maybe<T>;
export type RequireFields<T, K extends keyof T> = Omit<T, K> & { [P in K]-?: NonNullable<T[P]> };
/** All built-in and custom scalars, mapped to their actual values */
export type Scalars = {
  ID: { input: string; output: string; }
  String: { input: string; output: string; }
  Boolean: { input: boolean; output: boolean; }
  Int: { input: number; output: number; }
  Float: { input: number; output: number; }
};

export type Course = {
  readonly __typename?: 'Course';
  readonly authorId: Scalars['ID']['output'];
  readonly draft?: Maybe<CourseVersion>;
  readonly id: Scalars['ID']['output'];
  readonly published?: Maybe<CourseVersion>;
};

export type CourseInput = {
  readonly exam?: InputMaybe<ExamInput>;
  readonly modules?: InputMaybe<ReadonlyArray<ModuleInput>>;
  readonly prerequisites?: InputMaybe<ReadonlyArray<Scalars['ID']['input']>>;
  readonly title: Scalars['String']['input'];
};

export type CourseVersion = {
  readonly __typename?: 'CourseVersion';
  readonly exam?: Maybe<Exam>;
  readonly modules: ReadonlyArray<Module>;
  readonly number: Scalars['Int']['output'];
  readonly prerequisites: ReadonlyArray<Scalars['ID']['output']>;
  /** ISO 8601 date, null for a draft. */
  readonly publishedAt?: Maybe<Scalars['String']['output']>;
  readonly title: Scalars['String']['output'];
};

export type Exam = {
  readonly __typename?: 'Exam';
  readonly maxAttempts: Scalars['Int']['output'];
  readonly passingScore: Scalars['Int']['output'];
};

export type ExamInput = {
  readonly maxAttempts: Scalars['Int']['input'];
  readonly passingScore: Scalars['Int']['input'];
};

export type Lesson = {
  readonly __typename?: 'Lesson';
  readonly id: Scalars['ID']['output'];
  readonly title: Scalars['String']['output'];
};

/** Omit the id of a new lesson, repeat it to keep an existing one. */
export type LessonInput = {
  readonly id?: InputMaybe<Scalars['ID']['input']>;
  readonly title: Scalars['String']['input'];
};

export type Module = {
  readonly __typename?: 'Module';
  readonly id: Scalars['ID']['output'];
  readonly lessons: ReadonlyArray<Lesson>;
  readonly title: Scalars['String']['output'];
};

/** Omit the id of a new module, repeat it to keep an existing one. */
export type ModuleInput = {
  readonly id?: InputMaybe<Scalars['ID']['input']>;
  readonly lessons?: InputMaybe<ReadonlyArray<LessonInput>>;
  readonly title: Scalars['String']['input'];
};

export type Mutation = {
  readonly __typename?: 'Mutation';
  readonly createCourse: Course;
  readonly editCourse: Course;
  readonly publishCourse: Course;
};


export type MutationCreateCourseArgs = {
  input: CourseInput;
};


export type MutationEditCourseArgs = {
  id: Scalars['ID']['input'];
  input: CourseInput;
};


export type MutationPublishCourseArgs = {
  id: Scalars['ID']['input'];
};

export type Query = {
  readonly __typename?: 'Query';
  /** The published version is visible to everyone, the draft only to the author. */
  readonly course?: Maybe<Course>;
};


export type QueryCourseArgs = {
  id: Scalars['ID']['input'];
};



export type ResolverTypeWrapper<T> = Promise<T> | T;


export type ResolverWithResolve<TResult, TParent, TContext, TArgs> = {
  resolve: ResolverFn<TResult, TParent, TContext, TArgs>;
};
export type Resolver<TResult, TParent = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>, TArgs = Record<PropertyKey, never>> = ResolverFn<TResult, TParent, TContext, TArgs> | ResolverWithResolve<TResult, TParent, TContext, TArgs>;

export type ResolverFn<TResult, TParent, TContext, TArgs> = (
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo
) => Promise<TResult> | TResult;

export type SubscriptionSubscribeFn<TResult, TParent, TContext, TArgs> = (
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo
) => AsyncIterable<TResult> | Promise<AsyncIterable<TResult>>;

export type SubscriptionResolveFn<TResult, TParent, TContext, TArgs> = (
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo
) => TResult | Promise<TResult>;

export interface SubscriptionSubscriberObject<TResult, TKey extends string, TParent, TContext, TArgs> {
  subscribe: SubscriptionSubscribeFn<{ [key in TKey]: TResult }, TParent, TContext, TArgs>;
  resolve?: SubscriptionResolveFn<TResult, { [key in TKey]: TResult }, TContext, TArgs>;
}

export interface SubscriptionResolverObject<TResult, TParent, TContext, TArgs> {
  subscribe: SubscriptionSubscribeFn<any, TParent, TContext, TArgs>;
  resolve: SubscriptionResolveFn<TResult, any, TContext, TArgs>;
}

export type SubscriptionObject<TResult, TKey extends string, TParent, TContext, TArgs> =
  | SubscriptionSubscriberObject<TResult, TKey, TParent, TContext, TArgs>
  | SubscriptionResolverObject<TResult, TParent, TContext, TArgs>;

export type SubscriptionResolver<TResult, TKey extends string, TParent = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>, TArgs = Record<PropertyKey, never>> =
  | ((...args: any[]) => SubscriptionObject<TResult, TKey, TParent, TContext, TArgs>)
  | SubscriptionObject<TResult, TKey, TParent, TContext, TArgs>;

export type TypeResolveFn<TTypes, TParent = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>> = (
  parent: TParent,
  context: TContext,
  info: GraphQLResolveInfo
) => Maybe<TTypes> | Promise<Maybe<TTypes>>;

export type IsTypeOfResolverFn<T = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>> = (obj: T, context: TContext, info: GraphQLResolveInfo) => boolean | Promise<boolean>;

export type NextResolverFn<T> = () => Promise<T>;

export type DirectiveResolverFn<TResult = Record<PropertyKey, never>, TParent = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>, TArgs = Record<PropertyKey, never>> = (
  next: NextResolverFn<TResult>,
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo
) => TResult | Promise<TResult>;





/** Mapping between all available schema types and the resolvers types */
export type ResolversTypes = {
  Boolean: ResolverTypeWrapper<Scalars['Boolean']['output']>;
  Course: ResolverTypeWrapper<Course>;
  CourseInput: CourseInput;
  CourseVersion: ResolverTypeWrapper<CourseVersion>;
  Exam: ResolverTypeWrapper<Exam>;
  ExamInput: ExamInput;
  ID: ResolverTypeWrapper<Scalars['ID']['output']>;
  Int: ResolverTypeWrapper<Scalars['Int']['output']>;
  Lesson: ResolverTypeWrapper<Lesson>;
  LessonInput: LessonInput;
  Module: ResolverTypeWrapper<Module>;
  ModuleInput: ModuleInput;
  Mutation: ResolverTypeWrapper<Record<PropertyKey, never>>;
  Query: ResolverTypeWrapper<Record<PropertyKey, never>>;
  String: ResolverTypeWrapper<Scalars['String']['output']>;
};

/** Mapping between all available schema types and the resolvers parents */
export type ResolversParentTypes = {
  Boolean: Scalars['Boolean']['output'];
  Course: Course;
  CourseInput: CourseInput;
  CourseVersion: CourseVersion;
  Exam: Exam;
  ExamInput: ExamInput;
  ID: Scalars['ID']['output'];
  Int: Scalars['Int']['output'];
  Lesson: Lesson;
  LessonInput: LessonInput;
  Module: Module;
  ModuleInput: ModuleInput;
  Mutation: Record<PropertyKey, never>;
  Query: Record<PropertyKey, never>;
  String: Scalars['String']['output'];
};

export type CourseResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Course'] = ResolversParentTypes['Course']> = {
  authorId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  draft?: Resolver<Maybe<ResolversTypes['CourseVersion']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  published?: Resolver<Maybe<ResolversTypes['CourseVersion']>, ParentType, ContextType>;
};

export type CourseVersionResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['CourseVersion'] = ResolversParentTypes['CourseVersion']> = {
  exam?: Resolver<Maybe<ResolversTypes['Exam']>, ParentType, ContextType>;
  modules?: Resolver<ReadonlyArray<ResolversTypes['Module']>, ParentType, ContextType>;
  number?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  prerequisites?: Resolver<ReadonlyArray<ResolversTypes['ID']>, ParentType, ContextType>;
  publishedAt?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  title?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type ExamResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Exam'] = ResolversParentTypes['Exam']> = {
  maxAttempts?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  passingScore?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
};

export type LessonResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Lesson'] = ResolversParentTypes['Lesson']> = {
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  title?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type ModuleResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Module'] = ResolversParentTypes['Module']> = {
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  lessons?: Resolver<ReadonlyArray<ResolversTypes['Lesson']>, ParentType, ContextType>;
  title?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
};

export type MutationResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Mutation'] = ResolversParentTypes['Mutation']> = {
  createCourse?: Resolver<ResolversTypes['Course'], ParentType, ContextType, RequireFields<MutationCreateCourseArgs, 'input'>>;
  editCourse?: Resolver<ResolversTypes['Course'], ParentType, ContextType, RequireFields<MutationEditCourseArgs, 'id' | 'input'>>;
  publishCourse?: Resolver<ResolversTypes['Course'], ParentType, ContextType, RequireFields<MutationPublishCourseArgs, 'id'>>;
};

export type QueryResolvers<ContextType = GraphQLContext, ParentType extends ResolversParentTypes['Query'] = ResolversParentTypes['Query']> = {
  course?: Resolver<Maybe<ResolversTypes['Course']>, ParentType, ContextType, RequireFields<QueryCourseArgs, 'id'>>;
};

export type Resolvers<ContextType = GraphQLContext> = {
  Course?: CourseResolvers<ContextType>;
  CourseVersion?: CourseVersionResolvers<ContextType>;
  Exam?: ExamResolvers<ContextType>;
  Lesson?: LessonResolvers<ContextType>;
  Module?: ModuleResolvers<ContextType>;
  Mutation?: MutationResolvers<ContextType>;
  Query?: QueryResolvers<ContextType>;
};

