export interface BejanjangTicketClaims {
  sub: string;
  guest: boolean;
  name?: string;
}

export interface BejanjangTicketSignerPort {
  sign(claims: BejanjangTicketClaims): Promise<string>;
}
