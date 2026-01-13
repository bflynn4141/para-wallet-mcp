/**
 * Para SDK Integration
 *
 * Handles wallet creation, pregeneration, and MPC signing via Para's server SDK.
 */

import type { Wallet, ParaConfig, ChainType } from '../types.js';

export class ParaClient {
  private config: ParaConfig;

  constructor(config: ParaConfig) {
    this.config = config;
  }

  /**
   * Create a new wallet
   */
  async createWallet(options: {
    chainType: ChainType;
    project?: string;
  }): Promise<Wallet> {
    // TODO: Implement using @usecapsule/server-sdk
    throw new Error('Not implemented - requires Para SDK integration');
  }

  /**
   * Create a pregenerated wallet for a user
   */
  async createPregenWallet(options: {
    chainType: ChainType;
    identifier: string;
    identifierType: 'EMAIL' | 'PHONE' | 'CUSTOM_ID';
    project?: string;
  }): Promise<Wallet> {
    // TODO: Implement using @usecapsule/server-sdk
    throw new Error('Not implemented - requires Para SDK integration');
  }

  /**
   * List all wallets
   */
  async listWallets(options?: { project?: string }): Promise<Wallet[]> {
    // TODO: Implement using @usecapsule/server-sdk
    throw new Error('Not implemented - requires Para SDK integration');
  }

  /**
   * Sign a message with MPC
   */
  async signMessage(
    walletId: string,
    message: string
  ): Promise<`0x${string}`> {
    // TODO: Implement using @usecapsule/server-sdk
    throw new Error('Not implemented - requires Para SDK integration');
  }

  /**
   * Sign a transaction with MPC
   */
  async signTransaction(
    walletId: string,
    transaction: unknown
  ): Promise<`0x${string}`> {
    // TODO: Implement using @usecapsule/server-sdk
    throw new Error('Not implemented - requires Para SDK integration');
  }

  /**
   * Get user key share (for 1Password storage)
   */
  async getUserShare(walletId: string): Promise<string> {
    // TODO: Implement using @usecapsule/server-sdk
    throw new Error('Not implemented - requires Para SDK integration');
  }

  /**
   * Set user key share (from 1Password storage)
   */
  async setUserShare(walletId: string, share: string): Promise<void> {
    // TODO: Implement using @usecapsule/server-sdk
    throw new Error('Not implemented - requires Para SDK integration');
  }
}

export function createParaClient(config: ParaConfig): ParaClient {
  return new ParaClient(config);
}
