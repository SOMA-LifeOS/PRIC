export interface Profile {
  account: string;
  login: string;
  email: string | null;
  emailVerified: boolean;
  nonce: string;
  expires: string;
}
