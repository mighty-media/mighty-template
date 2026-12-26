/**
 * What the app needs from a server. The app only sees these interfaces, so that another sign-in
 * method or backend can be added without touching its screens.
 */
import type { RemoteStore } from "./sync.ts";

export interface User {
  readonly id: string;
  readonly email: string;
}

export interface AccountService {
  /** Signs in and tells who it is. With `register` the account is created first. */
  signIn(email: string, password: string, register?: boolean): Promise<User>;
  signOut(): Promise<void>;
  /** Removes the account and everything the server stored for it. */
  delete(): Promise<void>;
}

export interface Backend {
  readonly account: AccountService;
  readonly sync: RemoteStore;
}
