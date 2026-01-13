/**
 * 1Password CLI Integration
 *
 * Handles secure storage of Para MPC key shards in 1Password.
 */

import { exec } from 'child_process';
import { promisify } from 'util';
import type { OnePasswordConfig, Wallet } from '../types.js';

const execAsync = promisify(exec);

export class OnePasswordClient {
  private config: OnePasswordConfig;

  constructor(config: OnePasswordConfig) {
    this.config = config;
  }

  /**
   * Check if 1Password CLI is installed and authenticated
   */
  async checkStatus(): Promise<{
    installed: boolean;
    authenticated: boolean;
    vaultExists: boolean;
  }> {
    try {
      // Check if op CLI is installed
      await execAsync('which op');

      // Check authentication
      const { stdout } = await execAsync('op account list --format=json');
      const accounts = JSON.parse(stdout);
      const authenticated = accounts.length > 0;

      // Check if vault exists
      let vaultExists = false;
      if (authenticated) {
        try {
          await execAsync(`op vault get "${this.config.vaultName}" --format=json`);
          vaultExists = true;
        } catch {
          vaultExists = false;
        }
      }

      return { installed: true, authenticated, vaultExists };
    } catch {
      return { installed: false, authenticated: false, vaultExists: false };
    }
  }

  /**
   * Initialize 1Password vault for Para wallets
   */
  async initVault(): Promise<void> {
    const status = await this.checkStatus();

    if (!status.installed) {
      throw new Error(
        '1Password CLI (op) is not installed. Install from: https://1password.com/downloads/command-line/'
      );
    }

    if (!status.authenticated) {
      throw new Error(
        '1Password CLI is not authenticated. Run: op signin'
      );
    }

    if (!status.vaultExists) {
      await execAsync(`op vault create "${this.config.vaultName}"`);
    }
  }

  /**
   * Store a wallet's key shard in 1Password
   */
  async storeKeyShare(wallet: Wallet, keyShare: string): Promise<void> {
    const itemTitle = `para-wallet-${wallet.project || 'default'}-${wallet.chainType.toLowerCase()}`;

    // Create a secure note with wallet metadata and key share
    const fields = [
      `wallet_id=${wallet.id}`,
      `address=${wallet.address}`,
      `chain_type=${wallet.chainType}`,
      `project=${wallet.project || 'default'}`,
      `created_at=${wallet.createdAt.toISOString()}`,
    ].join(',');

    await execAsync(
      `op item create --category="Secure Note" --title="${itemTitle}" --vault="${this.config.vaultName}" ${fields} notesPlain="${keyShare}"`
    );
  }

  /**
   * Retrieve a wallet's key shard from 1Password
   */
  async getKeyShare(walletId: string): Promise<string> {
    // Find item by wallet_id field
    const { stdout } = await execAsync(
      `op item list --vault="${this.config.vaultName}" --format=json`
    );
    const items = JSON.parse(stdout);

    for (const item of items) {
      const { stdout: itemData } = await execAsync(
        `op item get "${item.id}" --format=json`
      );
      const fullItem = JSON.parse(itemData);

      // Check if this item matches the wallet ID
      const walletIdField = fullItem.fields?.find(
        (f: { label: string }) => f.label === 'wallet_id'
      );

      if (walletIdField?.value === walletId) {
        // Get the secure note content (key share)
        const notesField = fullItem.fields?.find(
          (f: { id: string }) => f.id === 'notesPlain'
        );
        if (notesField?.value) {
          return notesField.value;
        }
      }
    }

    throw new Error(`Key share not found for wallet: ${walletId}`);
  }

  /**
   * List all stored wallets
   */
  async listStoredWallets(): Promise<
    Array<{
      walletId: string;
      address: string;
      chainType: string;
      project: string;
    }>
  > {
    const { stdout } = await execAsync(
      `op item list --vault="${this.config.vaultName}" --format=json`
    );
    const items = JSON.parse(stdout);

    const wallets = [];
    for (const item of items) {
      if (item.title.startsWith('para-wallet-')) {
        const { stdout: itemData } = await execAsync(
          `op item get "${item.id}" --format=json`
        );
        const fullItem = JSON.parse(itemData);

        const getField = (label: string) =>
          fullItem.fields?.find((f: { label: string }) => f.label === label)
            ?.value;

        wallets.push({
          walletId: getField('wallet_id') || '',
          address: getField('address') || '',
          chainType: getField('chain_type') || '',
          project: getField('project') || 'default',
        });
      }
    }

    return wallets;
  }
}

export function createOnePasswordClient(
  config: OnePasswordConfig
): OnePasswordClient {
  return new OnePasswordClient(config);
}
