import type { Address, Hex } from 'viem';
import { createSiweMessage } from 'viem/siwe';
import { BackendApiError, requestSiweChallenge, verifySiweLogin } from './backendApi';

/** Runs a wallet-authenticated request; on 401 signs in with SIWE once and retries. */
export async function withSiwe<T>(
  address: Address,
  signMessage: (args: { account: Address; message: string }) => Promise<Hex>,
  request: () => Promise<T>,
): Promise<T> {
  try {
    return await request();
  } catch (error) {
    if (!(error instanceof BackendApiError) || error.status !== 401) throw error;
  }
  const challenge = await requestSiweChallenge(address);
  const message = createSiweMessage({
    address: challenge.address,
    chainId: challenge.chainId,
    domain: challenge.domain,
    expirationTime: new Date(challenge.expirationTime),
    issuedAt: new Date(challenge.issuedAt),
    nonce: challenge.nonce,
    scheme: challenge.scheme,
    uri: challenge.uri,
    version: challenge.version,
  });
  const signature = await signMessage({ account: address, message });
  await verifySiweLogin({ message, signature });
  return request();
}
