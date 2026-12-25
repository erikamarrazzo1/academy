declare const brand: unique symbol;

export type Brand<T, Name extends string> = T & { readonly [brand]: Name };

export type UserId = Brand<string, 'UserId'>;

export type Role = 'teacher' | 'learner';

export interface CurrentUser {
  readonly id: UserId;
  readonly role: Role;
}

export type Ok<T> = { ok: true; value: T };
export type Err<E> = { ok: false; error: E };

export type Result<T, E> = Ok<T> | Err<E>;

export const ok = <T>(value: T): Ok<T> => ({ ok: true, value });
export const err = <E>(error: E): Err<E> => ({ ok: false, error });

export interface DomainEvent {
  readonly type: string;
  readonly occurredAt: Date;
}

export interface ReceivedEvent {
  id: string;
  occurredAt: Date;
  payload: unknown;
}

export interface EventSubscription {
  type: string;
  handle(event: ReceivedEvent): Promise<void>;
}
