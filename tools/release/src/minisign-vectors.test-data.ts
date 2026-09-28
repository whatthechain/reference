// Produced by the real minisign 0.12 (docker image jedisct1/minisign) during development, to pin
// interoperability without Docker. THROWAWAY TEST KEYS: never used for a release.
//
//   minisign -G -W -p theirs.pub -s theirs-plain.key            (unencrypted secret key)
//   printf 'pw1\npw1\n' | minisign -G -p enc.pub -s enc.key     (scrypt-encrypted, password pw1)
//   minisign -S -s theirs-plain.key -m data.bin -t 'from minisign'

export const DATA = 'hello bundle\n';

export const PUBLIC_KEY = `untrusted comment: minisign public key 7E49B32099C93941
RWRBOcmZILNJfsyEhhs2ESVkahCP0AfwyaIgCh9TlOO95uv5lruvJpXI
`;

export const SECRET_KEY_UNENCRYPTED = `untrusted comment: minisign encrypted secret key
RWQAAEIyAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQTnJmSCzSX5/nfl0UYA276KDKvtdpQkim/xa91K6y4YQmV9jCBkvhsyEhhs2ESVkahCP0AfwyaIgCh9TlOO95uv5lruvJpXIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=
`;

export const SIGNATURE = `untrusted comment: signature from minisign secret key
RURBOcmZILNJftmZLNrdy3EXRypYOk1LkIEP9TJIkc1InN0e9mFDqYh1c8siswMlurVrhvgKW2g0EGrlRyBGKcfjmhFqyez1uQY=
trusted comment: from minisign
wLY1WcW1JouKrcNWPf7Sw2ShhcXQT8/RyQVUFkFlNGaMBseehYBlQU6Exn98GKrpz+MJA0uyTwP/Lt6LTnnABQ==
`;

export const ENCRYPTED_PASSWORD = 'pw1';

export const ENCRYPTED_PUBLIC_KEY = `untrusted comment: minisign public key 11AB7EA8B0A301DA
RWTaAaOwqH6rEeCvPNjgXB6R7Wvch1bxPDOjsN0dCNFeMDkRliVDpJv2
`;

/** Encrypted with minisign's default (sensitive) scrypt limits: N = 2^20, about 1 GiB. */
export const SECRET_KEY_ENCRYPTED = `untrusted comment: minisign encrypted secret key
RWRTY0IyxD+XQX0ceAVA4epZwjNazM6DR/LyRq7M6rWm0WHV6K0AAAACAAAAAAAAAEAAAAAANZwYZwFF4hz1eGElL6KTJRNthUNarpxys0Al3Z5AJZD8+ipP+OSBmzajSx00TNOJ1UHj3uQTD91itctHppjvLB1Bju3YfraHkdMsyhd4Q5/5r7rdo9oRpTS3Hxz4Irto5kILUV/QOO0=
`;
