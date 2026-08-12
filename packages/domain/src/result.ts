// Result<E, T> - errors as values. Domain code returns these instead of throwing.
// Error type first (E), success second (T), per the project convention.
export type Ok<T> = { readonly ok: true; readonly value: T };
export type Err<E> = { readonly ok: false; readonly error: E };
export type Result<E, T> = Ok<T> | Err<E>;

export const ok = <T>(value: T): Ok<T> => ({ ok: true, value });
export const err = <E>(error: E): Err<E> => ({ ok: false, error });

export const isOk = <E, T>(r: Result<E, T>): r is Ok<T> => r.ok;
export const isErr = <E, T>(r: Result<E, T>): r is Err<E> => !r.ok;

export const map = <E, T, U>(r: Result<E, T>, f: (value: T) => U): Result<E, U> =>
  r.ok ? ok(f(r.value)) : r;

export const mapErr = <E, F, T>(r: Result<E, T>, f: (error: E) => F): Result<F, T> =>
  r.ok ? r : err(f(r.error));

export const andThen = <E, T, U>(r: Result<E, T>, f: (value: T) => Result<E, U>): Result<E, U> =>
  r.ok ? f(r.value) : r;

export const unwrapOr = <E, T>(r: Result<E, T>, fallback: T): T => (r.ok ? r.value : fallback);
