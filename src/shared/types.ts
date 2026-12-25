declare const brand: unique symbol;

export type Brand<T, Name extends string> = T & { readonly [brand]: Name };

export type UserId = Brand<string, 'UserId'>;

export type Ok<T> = { readonly ok: true; readonly value: T };
export type Err<E> = { readonly ok: false; readonly error: E };

export type Result<T, E> = Ok<T> | Err<E>;

export const ok = <T>(value: T): Ok<T> => ({ ok: true, value });
export const err = <E>(error: E): Err<E> => ({ ok: false, error });

export interface DomainEvent {
  readonly type: string;
  readonly occurredAt: Date;
}

export interface ReceivedEvent {
  readonly id: string;
  readonly occurredAt: Date;
  readonly payload: unknown;
}

export interface EventSubscription {
  readonly type: string;
  handle(event: ReceivedEvent): Promise<void>;
}
