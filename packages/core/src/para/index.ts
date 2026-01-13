/**
 * Para SDK Integration
 *
 * Handles wallet creation, pregeneration, and MPC signing via Para's server SDK.
 *
 * Key concepts:
 * - Para uses MPC (Multi-Party Computation) for key management
 * - "User Share" is the portion of the key that the user controls (stored in 1Password)
 * - "Pregen Wallets" are wallets created before the user signs up
 */

import { Capsule, Environment, WalletType } from '@usecapsule/server-sdk';
import type { Wallet as CapsuleWallet } from '@usecapsule/server-sdk';
import type { Wallet, ParaConfig, ChainType } from '../types.js';

// Map our chain types to Capsule wallet types
const CHAIN_TYPE_MAP: Record<ChainType, WalletType> = {
  EVM: WalletType.EVM,
  SOLANA: WalletType.SOLANA,
  COSMOS: WalletType.COSMOS,
};

// Convert Capsule wallet to our Wallet type
// Type guard for successful signature response
function isSuccessfulSignature(result: { signature?: string; pendingTransactionId?: string }): result is { signature: string } {
  return 'signature' in result && typeof result.signature === 'string';
}

function capsuleWalletToWallet(w: CapsuleWallet, project?: string): Wallet {
  return {
    id: w.id,
    address: w.address || '',
    chainType: (w.type as ChainType) || 'EVM',
    project,
    createdAt: w.createdAt ? new Date(w.createdAt) : new Date(),
    isPregenerated: w.isPregen || false,
    isClaimed: !w.isPregen,
  };
}

export class ParaClient {
  private capsule: Capsule;
  private config: ParaConfig;
  private initialized = false;

  constructor(config: ParaConfig) {
    this.config = config;

    // Initialize Capsule with environment and API key
    const env =
      config.environment === 'PROD' ? Environment.PROD : Environment.BETA;

    this.capsule = new Capsule(env, config.apiKey, {
      // Use session storage for server-side (no persistent localStorage)
      useSessionStorage: true,
    });
  }

  /**
   * Initialize the Capsule client
   * Must be called before any other operations
   */
  async init(): Promise<void> {
    if (this.initialized) return;

    await this.capsule.init();
    this.initialized = true;
  }

  /**
   * Ensure the client is initialized
   */
  private async ensureInit(): Promise<void> {
    if (!this.initialized) {
      await this.init();
    }
  }

  /**
   * Create a new wallet
   *
   * @param options.chainType - Type of blockchain (EVM, SOLANA, COSMOS)
   * @param options.project - Optional project tag for organization
   * @returns The created wallet
   */
  async createWallet(options: {
    chainType: ChainType;
    project?: string;
  }): Promise<Wallet> {
    await this.ensureInit();

    const walletType = CHAIN_TYPE_MAP[options.chainType];
    if (!walletType) {
      throw new Error(`Unsupported chain type: ${options.chainType}`);
    }

    // Create wallet (skipDistribute=false to get recovery share)
    const [capsuleWallet] = await this.capsule.createWallet(
      walletType,
      false // Don't skip distribute - we want the recovery share
    );

    return capsuleWalletToWallet(capsuleWallet, options.project);
  }

  /**
   * Create a pregenerated wallet for a user
   *
   * Pregen wallets can be created before the user signs up, then claimed later.
   * This is perfect for per-project wallets in Claude Code.
   *
   * @param options.chainType - Type of blockchain
   * @param options.identifier - User identifier (email, phone, or custom ID)
   * @param options.identifierType - Type of identifier
   * @param options.project - Optional project tag
   * @returns The created wallet
   */
  async createPregenWallet(options: {
    chainType: ChainType;
    identifier: string;
    identifierType: 'EMAIL' | 'PHONE' | 'CUSTOM_ID';
    project?: string;
  }): Promise<Wallet> {
    await this.ensureInit();

    const walletType = CHAIN_TYPE_MAP[options.chainType];
    if (!walletType) {
      throw new Error(`Unsupported chain type: ${options.chainType}`);
    }

    const capsuleWallet = await this.capsule.createWalletPreGen(
      walletType,
      options.identifier,
      options.identifierType
    );

    return capsuleWalletToWallet(capsuleWallet, options.project);
  }

  /**
   * List all wallets
   *
   * @param options.project - Optional filter by project tag
   * @returns Array of wallets
   */
  async listWallets(options?: { project?: string }): Promise<Wallet[]> {
    await this.ensureInit();

    const capsuleWallets = this.capsule.getWallets();
    const wallets = Object.values(capsuleWallets).map((w) =>
      capsuleWalletToWallet(w)
    );

    // Filter by project if specified
    if (options?.project) {
      return wallets.filter((w) => w.project === options.project);
    }

    return wallets;
  }

  /**
   * Fetch wallets from the server
   *
   * This refreshes the wallet list from Para's servers
   */
  async fetchWallets(): Promise<Wallet[]> {
    await this.ensureInit();

    const walletEntities = await this.capsule.fetchWallets();
    return walletEntities.map((w) =>
      capsuleWalletToWallet({
        id: w.id,
        // Convert null to undefined for all nullable fields
        address: w.address ?? undefined,
        type: (w.type as WalletType) ?? undefined,
        isPregen: w.isPregen ?? undefined,
        createdAt: w.createdAt ?? undefined,
        signer: '', // Not needed for listing
      })
    );
  }

  /**
   * Get a specific wallet by ID
   */
  async getWallet(walletId: string): Promise<Wallet | null> {
    await this.ensureInit();

    const capsuleWallets = this.capsule.getWallets();
    const capsuleWallet = capsuleWallets[walletId];

    if (!capsuleWallet) {
      return null;
    }

    return capsuleWalletToWallet(capsuleWallet);
  }

  /**
   * Sign a message with MPC
   *
   * @param walletId - ID of the wallet to sign with
   * @param message - Message to sign (will be converted to base64)
   * @returns Signature as hex string
   */
  async signMessage(
    walletId: string,
    message: string
  ): Promise<`0x${string}`> {
    await this.ensureInit();

    // Convert message to base64
    const messageBase64 = Buffer.from(message).toString('base64');

    const result = await this.capsule.signMessage(
      walletId,
      messageBase64,
      60000 // 60 second timeout
    );

    // Check if signing was successful or denied
    if (!isSuccessfulSignature(result)) {
      throw new Error(
        `Signing was denied. Review at: ${(result as { transactionReviewUrl?: string }).transactionReviewUrl || 'N/A'}`
      );
    }

    // Return signature as hex
    return `0x${result.signature}` as `0x${string}`;
  }

  /**
   * Sign a transaction with MPC
   *
   * @param walletId - ID of the wallet to sign with
   * @param rlpEncodedTx - RLP encoded transaction as hex string
   * @param chainId - Chain ID
   * @returns Signature as hex string
   */
  async signTransaction(
    walletId: string,
    rlpEncodedTx: string,
    chainId: number
  ): Promise<`0x${string}`> {
    await this.ensureInit();

    // Convert hex to base64
    const txHex = rlpEncodedTx.startsWith('0x')
      ? rlpEncodedTx.slice(2)
      : rlpEncodedTx;
    const txBase64 = Buffer.from(txHex, 'hex').toString('base64');

    const result = await this.capsule.signTransaction(
      walletId,
      txBase64,
      chainId.toString(),
      60000 // 60 second timeout
    );

    // Check if signing was successful or denied
    if (!isSuccessfulSignature(result)) {
      throw new Error(
        `Transaction signing was denied. Review at: ${(result as { transactionReviewUrl?: string }).transactionReviewUrl || 'N/A'}`
      );
    }

    return `0x${result.signature}` as `0x${string}`;
  }

  /**
   * Get user key share (for 1Password storage)
   *
   * This returns the base64-encoded key shard that the user controls.
   * Store this in 1Password for backup and portability.
   */
  getUserShare(): string | null {
    return this.capsule.getUserShare();
  }

  /**
   * Set user key share (from 1Password storage)
   *
   * This restores the key shard from 1Password, enabling signing operations.
   *
   * @param share - Base64-encoded key share from 1Password
   */
  async setUserShare(share: string): Promise<void> {
    await this.ensureInit();
    await this.capsule.setUserShare(share);
  }

  /**
   * Check if a pregen wallet exists for an identifier
   */
  async hasPregenWallet(
    identifier: string,
    identifierType: 'EMAIL' | 'PHONE' | 'CUSTOM_ID' = 'CUSTOM_ID'
  ): Promise<boolean> {
    await this.ensureInit();
    return this.capsule.hasPregenWallet(identifier, identifierType);
  }

  /**
   * Claim pregenerated wallets
   *
   * Call this after user authentication to transfer ownership
   */
  async claimPregenWallets(
    identifier: string,
    identifierType: 'EMAIL' | 'PHONE' | 'CUSTOM_ID' = 'CUSTOM_ID'
  ): Promise<string | undefined> {
    await this.ensureInit();
    return this.capsule.claimPregenWallets(identifier, identifierType);
  }

  /**
   * Export session for later restoration
   *
   * Useful for persisting state across CLI invocations
   */
  exportSession(): string {
    return this.capsule.exportSession();
  }

  /**
   * Import a previously exported session
   */
  async importSession(sessionData: string): Promise<void> {
    await this.ensureInit();
    await this.capsule.importSession(sessionData);
  }

  /**
   * Check if fully logged in with wallets available
   */
  async isReady(): Promise<boolean> {
    await this.ensureInit();
    return this.capsule.isFullyLoggedIn();
  }

  /**
   * Logout and clear session
   */
  async logout(): Promise<void> {
    await this.capsule.logout();
  }
}

/**
 * Create a new Para client
 */
export function createParaClient(config: ParaConfig): ParaClient {
  return new ParaClient(config);
}

/**
 * Create Para client from environment variables
 */
export function createParaClientFromEnv(): ParaClient {
  const apiKey = process.env.PARA_API_KEY;
  const environment = process.env.PARA_ENVIRONMENT as 'BETA' | 'PROD';

  if (!apiKey) {
    throw new Error('PARA_API_KEY environment variable is required');
  }

  return createParaClient({
    apiKey,
    environment: environment || 'BETA',
  });
}
